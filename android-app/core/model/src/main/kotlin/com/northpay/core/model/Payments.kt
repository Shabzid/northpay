package com.northpay.core.model

import kotlinx.serialization.Serializable

/**
 * EMV data the kernel is allowed to release outside the PCI MPoC boundary (backend `KernelCardResult`,
 * a strict object: any extra field is rejected). There is deliberately NO field for PAN, Track 2,
 * expiry, CVV or PIN block.
 */
@Serializable
data class KernelCardResult(
    val scheme: CardScheme,
    val walletType: WalletType? = null,
    /** First-6/last-4, e.g. 476173******0119. */
    val maskedPan: String,
    /** Kernel-generated irreversible token, used for refund matching. */
    val panToken: String,
    val aid: String,
    val applicationLabel: String? = null,
    /** Terminal Verification Results (EMV tag 95), 10 hex chars. */
    val tvr: String,
    val cvm: CvmMethod,
    /** Opaque, kernel-encrypted online authorisation data (tag 55 / ARQC), forwarded as-is. */
    val encryptedEmvBlob: String,
)

/** `POST /v1/terminal/sales`. `card` is set for CONTACTLESS and absent for BANGLA_QR. */
@Serializable
data class CreateSaleRequest(
    val rail: PaymentRail,
    val amountPoisha: Long,
    val idempotencyKey: String,
    val card: KernelCardResult? = null,
) {
    init {
        require((rail == PaymentRail.CONTACTLESS) == (card != null)) { "card is required for CONTACTLESS and forbidden for BANGLA_QR" }
    }
}

@Serializable
data class SaleResponse(val transaction: TransactionDto, val replayed: Boolean)

/** Public transaction shape (backend `txnDto`: no request hash, no PAN token). */
@Serializable
data class TransactionDto(
    val id: String,
    val type: TxnType,
    val rail: PaymentRail,
    val state: TxnState,
    val merchantId: String,
    val terminalId: String,
    val idempotencyKey: String,
    val amountPoisha: Long,
    val currency: String = "050",
    val stan: String? = null,
    val rrn: String? = null,
    val authCode: String? = null,
    val responseCode: String? = null,
    val batchNumber: Int? = null,
    val scheme: CardScheme? = null,
    val walletType: WalletType? = null,
    val maskedPan: String? = null,
    val panLast4: String? = null,
    val aid: String? = null,
    val applicationLabel: String? = null,
    val tvr: String? = null,
    val cvm: CvmMethod? = null,
    val qrPayload: String? = null,
    val qrReference: String? = null,
    val qrExpiresAt: String? = null,
    val qrPayerInstitution: String? = null,
    val originalTransactionId: String? = null,
    val refundedAmountPoisha: Long = 0,
    val mdrBps: Int? = null,
    val feePoisha: Long? = null,
    val vatPoisha: Long? = null,
    val netPoisha: Long? = null,
    val failureReason: String? = null,
    val initiatedAt: String,
    val capturedAt: String? = null,
    val voidedAt: String? = null,
    val refundedAt: String? = null,
    val failedAt: String? = null,
    /** Set once the sale is in a settlement (payout) batch. */
    val settlementId: String? = null,
    val settlementCycle: SettlementCycle? = null,
) {
    val isFinal get() = state != TxnState.INITIATED && state != TxnState.AUTHORIZED
    val refundablePoisha get() = if (type == TxnType.SALE && state == TxnState.CAPTURED || state == TxnState.REFUNDED) amountPoisha - refundedAmountPoisha else 0
}

@Serializable
data class TransactionPage(val items: List<TransactionDto>, val nextCursor: String? = null)

@Serializable
data class VoidRequest(val transactionId: String, val idempotencyKey: String, val reason: String? = null)

@Serializable
data class RefundRequest(
    val originalTransactionId: String,
    val amountPoisha: Long,
    val idempotencyKey: String,
    val reason: String? = null,
)

@Serializable
data class CountAmount(val count: Int, val amountPoisha: Long)

/** `GET /v1/terminal/batch`: the open batch for the end-of-day screen. */
@Serializable
data class BatchSummary(
    val tid: String,
    val batchNumber: Int,
    val sales: CountAmount,
    val refunds: CountAmount,
    val voids: CountAmount,
    val failed: CountAmount,
    val byRail: Map<PaymentRail, CountAmount>,
    val netAmountPoisha: Long,
)

@Serializable
data class CloseBatchResponse(val closed: BatchSummary, val nextBatchNumber: Int)
