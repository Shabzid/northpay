package com.northpay.core.network

import com.northpay.core.model.CreateSaleRequest
import com.northpay.core.model.PaymentRail
import com.northpay.core.model.TxnState
import com.northpay.core.security.signing.RequestSigning
import com.northpay.core.security.signing.SoftwareDeviceSigner
import com.northpay.core.security.tls.TlsPinningConfig
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import java.security.Signature
import java.util.Base64
import java.util.concurrent.TimeUnit
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

class NorthPayApiTest {
    private val server = MockWebServer()
    private val signer = SoftwareDeviceSigner()
    private var token: String? = "jwt-123"
    private lateinit var api: NorthPayApi

    @BeforeTest fun setUp() {
        server.start()
        val client = HttpClientFactory.create(RequestSigning(signer), { token }, TlsPinningConfig.DISABLED)
            .newBuilder().readTimeout(2, TimeUnit.SECONDS).callTimeout(3, TimeUnit.SECONDS).build()
        api = NorthPayApi(server.url("/").toString(), client)
    }

    @AfterTest fun tearDown() = server.close()

    private fun json(code: Int, body: String) = MockResponse.Builder().code(code).addHeader("content-type", "application/json").body(body).build()

    private val txn = """{"id":"11111111-1111-4111-8111-111111111111","type":"SALE","rail":"BANGLA_QR","state":"INITIATED","merchantId":"m","terminalId":"t",
        "idempotencyKey":"np_abcdefghijklmnop","amountPoisha":250000,"qrPayload":"000201","qrReference":"R1","initiatedAt":"2026-12-14T05:00:00.000Z"}"""

    @Test fun `terminal calls carry a bearer token and a signature the backend can verify`() = runTest {
        server.enqueue(json(201, """{"transaction":$txn,"replayed":false}"""))
        val r = api.createSale(CreateSaleRequest(PaymentRail.BANGLA_QR, 250_000, "np_abcdefghijklmnop"))
        assertEquals(TxnState.INITIATED, r.transaction.state)

        val req = server.takeRequest()
        assertEquals("Bearer jwt-123", req.headers["Authorization"])
        val body = req.body!!.utf8()
        val canonical = RequestSigning.canonical("POST", req.url.encodedPath, req.headers["x-np-timestamp"]!!, req.headers["x-np-nonce"]!!, body.toByteArray())
        val ok = Signature.getInstance("SHA256withECDSA").run {
            initVerify(signer.publicKey); update(canonical.toByteArray()); verify(Base64.getDecoder().decode(req.headers["x-np-signature"]))
        }
        assertTrue(ok, "signature over method/path/timestamp/nonce/body hash")
    }

    @Test fun `query strings are part of the signed path`() = runTest {
        server.enqueue(json(200, """{"items":[],"nextCursor":null}"""))
        api.transactions(limit = 20, state = TxnState.CAPTURED)
        val req = server.takeRequest()
        val path = req.url.encodedPath + "?" + req.url.encodedQuery
        assertEquals("/v1/terminal/transactions?limit=20&state=CAPTURED", path)
        val canonical = RequestSigning.canonical("GET", path, req.headers["x-np-timestamp"]!!, req.headers["x-np-nonce"]!!, ByteArray(0))
        assertTrue(Signature.getInstance("SHA256withECDSA").run { initVerify(signer.publicKey); update(canonical.toByteArray()); verify(Base64.getDecoder().decode(req.headers["x-np-signature"])) })
    }

    @Test fun `public activation calls are not signed`() = runTest {
        server.enqueue(json(200, """{"tid":"NP000001","maskedMobile":"+88017*****001","otpExpiresInSeconds":300,"attestationNonce":"n"}"""))
        api.requestActivationOtp("DEMO2026")
        val req = server.takeRequest()
        assertNull(req.headers["Authorization"])
        assertNull(req.headers["x-np-signature"])
    }

    @Test fun `bodyless POSTs send an empty JSON object`() = runTest {
        server.enqueue(json(200, """{"nonce":"abc"}"""))
        assertEquals("abc", api.attestationNonce())
        assertEquals("{}", server.takeRequest().body!!.utf8())
    }

    @Test fun `a kill-switch error surfaces as a session event`() = runTest {
        server.enqueue(json(403, """{"error":{"code":"TERMINAL_KILLED","message":"This terminal has been disabled by the acquirer"}}"""))
        val event = async { api.sessionEvents.first() }
        testScheduler.runCurrent()
        val e = assertFailsWith<ApiException> { api.me() }
        assertEquals(403, e.httpStatus)
        assertEquals(SessionEvent.Ended("TERMINAL_KILLED", "This terminal has been disabled by the acquirer"), event.await())
    }

    @Test fun `no token means no network call`() = runTest {
        token = null
        assertEquals(SessionCodes.UNAUTHORIZED, assertFailsWith<ApiException> { api.me() }.code)
        assertEquals(0, server.requestCount)
    }

    @Test fun `gateway retries timeouts and 5xx with the same idempotency key, never 4xx`() = runTest {
        val gateway = PaymentGateway(api, backoffMs = listOf(1, 1, 1))
        server.enqueue(MockResponse.Builder().bodyDelay(5, TimeUnit.SECONDS).body("{}").build()) // read timeout
        server.enqueue(json(503, """{"error":{"code":"ACQUIRER_UNAVAILABLE","message":"switch down"}}"""))
        server.enqueue(json(200, """{"transaction":$txn,"replayed":true}"""))
        val r = gateway.sale(CreateSaleRequest(PaymentRail.BANGLA_QR, 250_000, "np_abcdefghijklmnop"))
        assertTrue(assertIs<SubmitResult.Done<*>>(r).value.let { (it as com.northpay.core.model.SaleResponse).replayed })
        val keys = (1..3).map { server.takeRequest().body!!.utf8() }.map { Regex("\"idempotencyKey\":\"([^\"]+)\"").find(it)!!.groupValues[1] }
        assertEquals(List(3) { "np_abcdefghijklmnop" }, keys)

        server.enqueue(json(422, """{"error":{"code":"IDEMPOTENCY_KEY_REUSED","message":"different body"}}"""))
        val rejected = gateway.sale(CreateSaleRequest(PaymentRail.BANGLA_QR, 1, "np_abcdefghijklmnop"))
        assertEquals("IDEMPOTENCY_KEY_REUSED", assertIs<SubmitResult.Rejected>(rejected).error.code)
        assertEquals(4, server.requestCount)
    }

    @Test fun `gateway reports an unknown outcome after exhausting retries`() = runTest {
        val gateway = PaymentGateway(api, backoffMs = listOf(1))
        repeat(2) { server.enqueue(json(502, "bad gateway")) }
        assertEquals("np_abcdefghijklmnop", assertIs<SubmitResult.Unknown>(gateway.sale(CreateSaleRequest(PaymentRail.BANGLA_QR, 1, "np_abcdefghijklmnop"))).idempotencyKey)
    }

    @Test fun `QR polling stops when the customer pays`() = runTest {
        server.enqueue(json(200, txn))
        server.enqueue(json(200, txn.replace("\"INITIATED\"", "\"CAPTURED\"")))
        val seen = mutableListOf<TxnState>()
        val t = PaymentGateway(api).awaitQrResult("11111111-1111-4111-8111-111111111111", timeoutMs = 60_000, intervalMs = 10) { seen += it.state }
        assertEquals(TxnState.CAPTURED, t.state)
        assertEquals(listOf(TxnState.INITIATED, TxnState.CAPTURED), seen)
    }
}
