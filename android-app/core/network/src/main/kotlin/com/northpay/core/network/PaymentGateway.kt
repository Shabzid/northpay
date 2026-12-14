package com.northpay.core.network

import com.northpay.core.model.CreateSaleRequest
import com.northpay.core.model.RefundRequest
import com.northpay.core.model.SaleResponse
import com.northpay.core.model.TransactionDto
import com.northpay.core.model.TxnState
import com.northpay.core.model.VoidRequest
import kotlinx.coroutines.delay
import java.io.IOException

/** Result of submitting a payment instruction. */
sealed interface SubmitResult<out T> {
    data class Done<T>(val value: T) : SubmitResult<T>
    data class Rejected(val error: ApiException) : SubmitResult<Nothing>
    /**
     * The request may or may not have reached the switch and every retry failed. The backend's reconciler
     * reverses anything left pending, and the idempotency key lets the app check later; the cashier must
     * not simply charge again.
     */
    data class Unknown(val idempotencyKey: String, val cause: IOException) : SubmitResult<Nothing>
}

/** Money-moving operations, as seen by the POS / history screens (faked in their tests). */
interface Payments {
    suspend fun sale(req: CreateSaleRequest): SubmitResult<SaleResponse>
    suspend fun refund(req: RefundRequest): SubmitResult<SaleResponse>
    suspend fun void(req: VoidRequest): SubmitResult<TransactionDto>
    suspend fun awaitQrResult(transactionId: String, timeoutMs: Long, intervalMs: Long = 2_000, onUpdate: (TransactionDto) -> Unit = {}): TransactionDto
}

/**
 * Submits money-moving requests with idempotent retries: a timeout or dropped connection is retried with
 * the SAME idempotency key, so the backend either replays the original result or processes it once.
 */
class PaymentGateway(
    private val api: NorthPayApi,
    private val backoffMs: List<Long> = listOf(1_000, 2_000, 4_000),
) : Payments {
    override suspend fun sale(req: CreateSaleRequest): SubmitResult<SaleResponse> = withRetries(req.idempotencyKey) { api.createSale(req) }

    override suspend fun refund(req: RefundRequest): SubmitResult<SaleResponse> = withRetries(req.idempotencyKey) { api.refund(req) }

    override suspend fun void(req: VoidRequest): SubmitResult<TransactionDto> = withRetries(req.idempotencyKey) { api.void(req) }

    /**
     * Polls a Bangla QR sale until the customer pays, it fails, or [timeoutMs] elapses. Each GET also
     * makes the backend run an NPSB Transaction Status Inquiry for pending QR sales.
     */
    override suspend fun awaitQrResult(transactionId: String, timeoutMs: Long, intervalMs: Long, onUpdate: (TransactionDto) -> Unit): TransactionDto {
        var waited = 0L
        while (true) {
            val t = try {
                api.transaction(transactionId)
            } catch (e: ApiException) {
                throw e
            } catch (e: IOException) {
                null // transient: keep polling
            }
            if (t != null) {
                onUpdate(t)
                if (t.state != TxnState.INITIATED || waited >= timeoutMs) return t
            } else if (waited >= timeoutMs) {
                return api.transaction(transactionId)
            }
            delay(intervalMs)
            waited += intervalMs
        }
    }

    private suspend fun <T> withRetries(key: String, block: suspend () -> T): SubmitResult<T> {
        var last: IOException? = null
        for (attempt in 0..backoffMs.size) {
            try {
                return SubmitResult.Done(block())
            } catch (e: ApiException) {
                if (e.httpStatus < 500) return SubmitResult.Rejected(e)
                last = e // 5xx: the switch or DB hiccuped; the key makes a retry safe
            } catch (e: IOException) {
                last = e
            }
            if (attempt < backoffMs.size) delay(backoffMs[attempt])
        }
        return SubmitResult.Unknown(key, last ?: IOException("unknown"))
    }
}
