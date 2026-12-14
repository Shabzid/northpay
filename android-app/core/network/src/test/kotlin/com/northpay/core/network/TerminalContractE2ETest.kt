package com.northpay.core.network

import com.northpay.core.common.ids.IdempotencyKeys
import com.northpay.core.common.money.Poisha
import com.northpay.core.common.pci.CardDataGuard
import com.northpay.core.model.CreateSaleRequest
import com.northpay.core.model.CvmMethod
import com.northpay.core.model.NorthPayJson
import com.northpay.core.model.PaymentRail
import com.northpay.core.model.RefundRequest
import com.northpay.core.model.TerminalActivationRequest
import com.northpay.core.model.TxnState
import com.northpay.core.nfc.kernel.CvmRequirement
import com.northpay.core.nfc.kernel.KernelTransactionRequest
import com.northpay.core.nfc.kernel.PinResult
import com.northpay.core.nfc.sandbox.MockEmvNfcAdapter
import com.northpay.core.nfc.sandbox.SandboxPinPad
import com.northpay.core.nfc.sandbox.SimulatedTapSource
import com.northpay.core.nfc.sandbox.TestCard
import com.northpay.core.nfc.session.NfcSessionManager
import com.northpay.core.nfc.session.NfcSessionResult
import com.northpay.core.security.integrity.IntegrityReport
import com.northpay.core.security.integrity.SandboxPlayIntegrityProvider
import com.northpay.core.security.signing.RequestSigning
import com.northpay.core.security.signing.SoftwareDeviceSigner
import com.northpay.core.security.tls.TlsPinningConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.junit.Assume.assumeTrue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue

/**
 * End-to-end contract test: the app's real client stack (signing, integrity token, sandbox kernel, NFC
 * session manager, gateway) against a running backend. Skipped unless NORTHPAY_E2E_URL is set:
 *
 *   NORTHPAY_E2E_URL=http://localhost:4000 ./gradlew :core:network:testDebugUnitTest --tests '*E2E*'
 *
 * Needs the seeded sandbox backend (SANDBOX_FIXED_OTP=123456, admin admin@northpay.local).
 */
class TerminalContractE2ETest {
    private val baseUrl = System.getenv("NORTHPAY_E2E_URL")
    private val http = OkHttpClient()
    private val jsonType = "application/json".toMediaType()

    private fun rawPost(path: String, body: String, token: String? = null): JsonObject {
        val req = Request.Builder().url(baseUrl!!.trimEnd('/') + path).post(body.toRequestBody(jsonType))
            .apply { token?.let { header("Authorization", "Bearer $it") } }.build()
        http.newCall(req).execute().use { r ->
            val text = r.body.string()
            check(r.isSuccessful) { "POST $path -> ${r.code}: $text" }
            return NorthPayJson.parseToJsonElement(text).jsonObject
        }
    }

    private fun rawGet(path: String, token: String): kotlinx.serialization.json.JsonElement {
        val req = Request.Builder().url(baseUrl!!.trimEnd('/') + path).header("Authorization", "Bearer $token").build()
        http.newCall(req).execute().use { r -> check(r.isSuccessful) { "GET $path -> ${r.code}" }; return NorthPayJson.parseToJsonElement(r.body.string()) }
    }

    @Test fun `activate, tap, QR, refund, receipt, batch close and kill switch against the real backend`() = runBlocking {
        assumeTrue("set NORTHPAY_E2E_URL to run", baseUrl != null)
        withContext(Dispatchers.IO) {
            // Acquirer ops issues a fresh terminal for the seeded approved merchant.
            // Two-step admin sign-in; the sandbox fixed code (SANDBOX_FIXED_OTP) stands in for the authenticator.
            val mfaToken = rawPost("/v1/auth/admin/login", """{"email":"admin@northpay.local","password":"NorthPay#Sandbox1"}""")["mfaToken"]!!.jsonPrimitive.content
            val admin = rawPost("/v1/auth/admin/mfa/verify", """{"mfaToken":"$mfaToken","code":"123456"}""")["token"]!!.jsonPrimitive.content
            val merchant = rawGet("/v1/admin/merchants?status=APPROVED", admin).jsonArray.first { it.jsonObject["mid"]!!.jsonPrimitive.content == "NP0000000000001" }.jsonObject
            val issued = rawPost("/v1/admin/merchants/${merchant["id"]!!.jsonPrimitive.content}/terminals", """{"label":"E2E Kotlin client"}""", admin)
            val activationCode = issued["activationCode"]!!.jsonPrimitive.content

            // The app's own stack.
            var token: String? = null
            val signer = SoftwareDeviceSigner()
            val api = NorthPayApi(baseUrl!!, HttpClientFactory.create(RequestSigning(signer), { token }, TlsPinningConfig.DISABLED))
            val integrity = SandboxPlayIntegrityProvider("com.northpay.softpos")
            val clean = IntegrityReport(emptySet(), emptySet())

            val otp = api.requestActivationOtp(activationCode)
            val activation = api.activate(
                TerminalActivationRequest(
                    activationCode = activationCode, otp = "123456", deviceModel = "E2E JVM", osVersion = "test", appVersion = "e2e",
                    devicePublicKey = signer.publicKeySpki(), integrityToken = integrity.requestToken(otp.attestationNonce, clean),
                ),
            )
            token = activation.token
            val me = api.me()
            assertEquals(otp.tid, me.tid)
            println("E2E: activated ${me.tid} for ${me.merchant.tradeName}")

            // Periodic re-attestation.
            assertEquals("PASS", api.attest(integrity.requestToken(api.attestationNonce(), clean)).status.name)

            // Contactless: simulated Visa tap through the sandbox kernel + NFC session manager, above the CVM limit -> PIN-on-glass.
            val taps = SimulatedTapSource()
            val kernel = MockEmvNfcAdapter(nfc = null, simulated = taps)
            val session = NfcSessionManager(kernel)
            val amount = Poisha(me.merchant.cvmLimitPoisha + 1_000_00)
            val read = async { session.read(KernelTransactionRequest(amount, Poisha(me.merchant.cvmLimitPoisha), merchantCategoryCode = me.merchant.mcc, terminalId = me.tid)) }
            while (!taps.isWaiting) delay(10)
            assertTrue(taps.tap(TestCard.VISA_CREDIT))
            val success = assertIs<NfcSessionResult.Success>(read.await())
            assertEquals(CvmRequirement.ONLINE_PIN, success.cvmRequirement)
            val card = kernel.completeOnlinePin(success.card, SandboxPinPad().submit("2468".toCharArray()) as PinResult.Captured)
            assertEquals(CvmMethod.ONLINE_PIN, card.cvm)

            val gateway = PaymentGateway(api)
            val saleReq = CreateSaleRequest(PaymentRail.CONTACTLESS, amount.value, IdempotencyKeys.newKey(), card)
            val sale = assertIs<SubmitResult.Done<com.northpay.core.model.SaleResponse>>(gateway.sale(saleReq)).value
            assertEquals(TxnState.CAPTURED, sale.transaction.state)
            assertEquals("476173******0119", sale.transaction.maskedPan)
            println("E2E: card sale ${sale.transaction.rrn} auth ${sale.transaction.authCode}")

            // Same idempotency key -> replay, no second charge.
            val replay = assertIs<SubmitResult.Done<com.northpay.core.model.SaleResponse>>(gateway.sale(saleReq)).value
            assertTrue(replay.replayed)
            assertEquals(sale.transaction.id, replay.transaction.id)

            // Bangla QR: create, customer pays from bKash (sandbox), app polls to CAPTURED.
            val qr = assertIs<SubmitResult.Done<com.northpay.core.model.SaleResponse>>(
                gateway.sale(CreateSaleRequest(PaymentRail.BANGLA_QR, 2_500_00, IdempotencyKeys.newKey())),
            ).value.transaction
            assertTrue(qr.qrPayload!!.startsWith("000201"))
            rawPost("/v1/sandbox/qr/${qr.qrReference}/pay", """{"payerInstitution":"bKash"}""")
            val paid = gateway.awaitQrResult(qr.id, timeoutMs = 20_000, intervalMs = 500)
            assertEquals(TxnState.CAPTURED, paid.state)
            println("E2E: QR paid via ${paid.qrPayerInstitution}")

            // Partial refund of the card sale.
            val refund = assertIs<SubmitResult.Done<com.northpay.core.model.SaleResponse>>(
                gateway.refund(RefundRequest(sale.transaction.id, 200_00, IdempotencyKeys.newKey(), "E2E partial refund")),
            ).value.transaction
            assertEquals(TxnState.CAPTURED, refund.state)

            // Receipt: masked PAN only, bilingual text.
            val receipt = api.receipt(sale.transaction.id, "bn")
            assertEquals("476173******0119", receipt.receipt.maskedPan)
            assertFalse(CardDataGuard.containsSensitiveCardData(receipt.text))

            // End of day.
            val batch = api.batch()
            assertEquals(2, batch.sales.count)
            val closed = api.closeBatch()
            assertEquals(batch.batchNumber + 1, closed.nextBatchNumber)

            // Kill switch: the next signed call fails and the app gets a session-ended event.
            rawPost("/v1/admin/terminals/${me.terminalId}/kill", """{"reason":"E2E kill switch"}""", admin)
            val event = async { api.sessionEvents.first() }
            val killed = runCatching { api.me() }.exceptionOrNull()
            assertEquals(SessionCodes.TERMINAL_KILLED, assertIs<ApiException>(killed).code)
            assertEquals(SessionCodes.TERMINAL_KILLED, assertIs<SessionEvent.Ended>(event.await()).code)
            println("E2E: kill switch honoured")
        }
    }
}
