package com.northpay.core.network

import com.northpay.core.model.ActivationOtpRequest
import com.northpay.core.model.ActivationOtpResponse
import com.northpay.core.model.ActivationResponse
import com.northpay.core.model.ApiErrorEnvelope
import com.northpay.core.model.AttestationResponse
import com.northpay.core.model.AttestationSubmitRequest
import com.northpay.core.model.BatchSummary
import com.northpay.core.model.CashSaleRequest
import com.northpay.core.model.CatalogItemDto
import com.northpay.core.model.CatalogItemInput
import com.northpay.core.model.CloseBatchResponse
import com.northpay.core.model.CreateSaleRequest
import com.northpay.core.model.MerchantRegistrationRequest
import com.northpay.core.model.MerchantRegistrationResponse
import com.northpay.core.model.NonceResponse
import com.northpay.core.model.NorthPayJson
import com.northpay.core.model.PaymentLinkRequest
import com.northpay.core.model.PaymentLinkResponse
import com.northpay.core.model.ReceiptShare
import com.northpay.core.model.RefundRequest
import com.northpay.core.model.SaleResponse
import com.northpay.core.model.SendReceiptRequest
import com.northpay.core.model.TerminalActivationRequest
import com.northpay.core.model.TerminalConfig
import com.northpay.core.model.TransactionDto
import com.northpay.core.model.TransactionPage
import com.northpay.core.model.TsiResponse
import com.northpay.core.model.TxnState
import com.northpay.core.model.VoidRequest
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonElement
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import java.io.IOException
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Session-ending conditions reported by the backend, observed by the app shell. */
sealed interface SessionEvent {
    data class Ended(val code: String, val message: String) : SessionEvent
    data object AttestationRequired : SessionEvent
}

/**
 * Typed client for the NorthPay backend. `/v1/terminal/` calls are device-signed by
 * [SigningInterceptor]; the public activation / onboarding calls are not.
 */
class NorthPayApi(baseUrl: String, private val client: OkHttpClient) {
    private val base: HttpUrl = baseUrl.trimEnd('/').toHttpUrl()
    private val _events = MutableSharedFlow<SessionEvent>(extraBufferCapacity = 8)
    val sessionEvents: SharedFlow<SessionEvent> = _events

    // ── public ──
    suspend fun registerMerchant(req: MerchantRegistrationRequest) =
        post("/v1/onboarding/merchants", req, MerchantRegistrationRequest.serializer(), MerchantRegistrationResponse.serializer())

    suspend fun requestActivationOtp(activationCode: String) =
        post("/v1/terminals/activation/otp", ActivationOtpRequest(activationCode), ActivationOtpRequest.serializer(), ActivationOtpResponse.serializer())

    suspend fun activate(req: TerminalActivationRequest) =
        post("/v1/terminals/activation", req, TerminalActivationRequest.serializer(), ActivationResponse.serializer())

    // ── terminal (signed) ──
    suspend fun me(): TerminalConfig = get("/v1/terminal/me", TerminalConfig.serializer())

    suspend fun attestationNonce(): String = postEmpty("/v1/terminal/attestation/nonce", NonceResponse.serializer()).nonce

    suspend fun attest(integrityToken: String) =
        post("/v1/terminal/attestation", AttestationSubmitRequest(integrityToken), AttestationSubmitRequest.serializer(), AttestationResponse.serializer())

    suspend fun createSale(req: CreateSaleRequest) = post("/v1/terminal/sales", req, CreateSaleRequest.serializer(), SaleResponse.serializer())

    suspend fun transaction(id: String) = get("/v1/terminal/transactions/$id", TransactionDto.serializer())

    suspend fun transactions(limit: Int = 50, cursor: String? = null, state: TxnState? = null, from: String? = null) =
        get(
            "/v1/terminal/transactions",
            TransactionPage.serializer(),
            listOfNotNull("limit" to limit.toString(), cursor?.let { "cursor" to it }, state?.let { "state" to it.name }, from?.let { "from" to it }),
        )

    suspend fun void(req: VoidRequest) = post("/v1/terminal/voids", req, VoidRequest.serializer(), TransactionDto.serializer())

    suspend fun refund(req: RefundRequest) = post("/v1/terminal/refunds", req, RefundRequest.serializer(), SaleResponse.serializer())

    suspend fun batch() = get("/v1/terminal/batch", BatchSummary.serializer())

    suspend fun closeBatch() = postEmpty("/v1/terminal/batch/close", CloseBatchResponse.serializer())

    suspend fun receipt(transactionId: String, locale: String) =
        get("/v1/terminal/transactions/$transactionId/receipt", ReceiptShare.serializer(), listOf("locale" to locale))

    suspend fun sendReceipt(transactionId: String, req: SendReceiptRequest) =
        post("/v1/terminal/transactions/$transactionId/receipt", req, SendReceiptRequest.serializer(), JsonElement.serializer())

    /** Mirrors a cash sale recorded on the device. Idempotent on the local cash id. */
    suspend fun createCashSale(req: CashSaleRequest) = post("/v1/terminal/cash-sales", req, CashSaleRequest.serializer(), SaleResponse.serializer())

    /** Creates a shareable hosted payment page (Bangla QR underneath) for remote customers. */
    suspend fun createPaymentLink(req: PaymentLinkRequest) =
        post("/v1/terminal/payment-links", req, PaymentLinkRequest.serializer(), PaymentLinkResponse.serializer())

    /** NPSB Transaction Status Inquiry for a pending Bangla QR / payment link. */
    suspend fun tsi(transactionId: String) = get("/v1/terminal/transactions/$transactionId/tsi", TsiResponse.serializer())

    suspend fun items(): List<CatalogItemDto> = get("/v1/terminal/items", ListSerializer(CatalogItemDto.serializer()))

    suspend fun createItem(input: CatalogItemInput) = post("/v1/terminal/items", input, CatalogItemInput.serializer(), CatalogItemDto.serializer())

    suspend fun updateItem(id: String, input: CatalogItemInput) =
        send("PUT", "/v1/terminal/items/$id", NorthPayJson.encodeToString(CatalogItemInput.serializer(), input), CatalogItemDto.serializer())

    suspend fun deleteItem(id: String) { send("DELETE", "/v1/terminal/items/$id", null, JsonElement.serializer()) }

    /** SANDBOX ONLY: simulate the customer paying a Bangla QR from their bank / MFS app. */
    suspend fun sandboxPayQr(reference: String, payerInstitution: String = "bKash") =
        postRaw("/v1/sandbox/qr/$reference/pay", """{"payerInstitution":"$payerInstitution"}""", JsonElement.serializer())

    // ── plumbing ──
    private suspend fun <T> get(path: String, out: KSerializer<T>, query: List<Pair<String, String>> = emptyList()): T {
        val url = base.newBuilder().encodedPath(path).apply { query.forEach { (k, v) -> addQueryParameter(k, v) } }.build()
        return call(Request.Builder().url(url).get().build(), out)
    }

    private suspend fun <I, T> post(path: String, body: I, input: KSerializer<I>, out: KSerializer<T>): T =
        postRaw(path, NorthPayJson.encodeToString(input, body), out)

    /** Bodyless POSTs send `{}` so the JSON parser and the signature (hash of "{}") agree. */
    private suspend fun <T> postEmpty(path: String, out: KSerializer<T>): T = postRaw(path, "{}", out)

    private suspend fun <T> postRaw(path: String, json: String, out: KSerializer<T>): T {
        val url = base.newBuilder().encodedPath(path).build()
        return call(Request.Builder().url(url).post(json.toByteArray().toRequestBody(JSON)).build(), out)
    }

    private suspend fun <T> send(method: String, path: String, json: String?, out: KSerializer<T>): T {
        val url = base.newBuilder().encodedPath(path).build()
        return call(Request.Builder().url(url).method(method, json?.toByteArray()?.toRequestBody(JSON)).build(), out)
    }

    private suspend fun <T> call(request: Request, out: KSerializer<T>): T {
        val response = client.newCall(request).await()
        response.use {
            val text = it.body.string()
            if (!it.isSuccessful) throw toApiException(it.code, text)
            return NorthPayJson.decodeFromString(out, text)
        }
    }

    private fun toApiException(status: Int, text: String): ApiException {
        val err = runCatching { NorthPayJson.decodeFromString(ApiErrorEnvelope.serializer(), text).error }.getOrNull()
        val e = ApiException(status, err?.code ?: "HTTP_$status", err?.message ?: "HTTP $status")
        when (e.code) {
            SessionCodes.ATTESTATION_REQUIRED, SessionCodes.ATTESTATION_FAILED -> _events.tryEmit(SessionEvent.AttestationRequired)
            SessionCodes.TERMINAL_KILLED, SessionCodes.TERMINAL_INACTIVE, SessionCodes.DEVICE_MISMATCH, SessionCodes.MERCHANT_NOT_ACTIVE ->
                _events.tryEmit(SessionEvent.Ended(e.code, err?.message ?: e.code))
        }
        return e
    }

    private companion object {
        val JSON = "application/json".toMediaType()
    }
}

internal suspend fun Call.await(): Response = suspendCancellableCoroutine { cont ->
    enqueue(object : Callback {
        override fun onResponse(call: Call, response: Response) = cont.resume(response) { _, r, _ -> r.close() }
        override fun onFailure(call: Call, e: IOException) { if (!cont.isCancelled) cont.resumeWithException(e) }
    })
    cont.invokeOnCancellation { runCatching { cancel() } }
}
