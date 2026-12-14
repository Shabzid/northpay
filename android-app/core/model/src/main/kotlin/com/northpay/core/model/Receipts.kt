package com.northpay.core.model

import kotlinx.serialization.Serializable

/** Backend `ReceiptData`: PCI-safe by construction (masked PAN only). */
@Serializable
data class ReceiptData(
    val receiptNo: String,
    val type: TxnType,
    val status: TxnState,
    val merchantName: String,
    val merchantCity: String,
    val mid: String,
    val tid: String,
    val dateTime: String,
    val amount: String,
    val amountPoisha: Long,
    val rail: PaymentRail,
    val scheme: CardScheme? = null,
    val walletType: WalletType? = null,
    val maskedPan: String? = null,
    val aid: String? = null,
    val applicationLabel: String? = null,
    val tvr: String? = null,
    val cvm: CvmMethod? = null,
    val rrn: String? = null,
    val authCode: String? = null,
    val stan: String? = null,
    val batchNumber: Int? = null,
    val payerInstitution: String? = null,
    /** Signed public URL; encoded in the receipt QR. */
    val publicUrl: String,
)

@Serializable
data class ReceiptShare(val receipt: ReceiptData, val text: String)

@Serializable
data class SendReceiptRequest(val channel: ReceiptChannel, val to: String, val locale: String = "en")
