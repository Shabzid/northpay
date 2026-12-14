package com.northpay.feature.history

import com.northpay.core.common.time.DhakaTime
import com.northpay.core.data.CashSale
import com.northpay.core.model.CardScheme
import com.northpay.core.model.CvmMethod
import com.northpay.core.model.PaymentRail
import com.northpay.core.model.SettlementCycle
import com.northpay.core.model.TransactionDto
import com.northpay.core.model.TxnState
import com.northpay.core.model.TxnType
import com.northpay.core.model.WalletType
import java.time.LocalDate

/** Sample rows for @Preview only. Masked data only, as the backend would return it. */
internal object PreviewData {
    private fun at(date: LocalDate, h: Int, m: Int) = date.atTime(h, m).atZone(DhakaTime.ZONE).toInstant()

    fun txn(
        id: String,
        amount: Long,
        date: LocalDate,
        h: Int,
        m: Int,
        rail: PaymentRail = PaymentRail.CONTACTLESS,
        type: TxnType = TxnType.SALE,
        state: TxnState = TxnState.CAPTURED,
        scheme: CardScheme? = CardScheme.VISA,
        wallet: WalletType? = null,
        last4: String? = "4242",
        settled: Boolean = false,
        responseCode: String? = "00",
        refunded: Long = 0,
    ) = TransactionDto(
        id = id, type = type, rail = rail, state = state, merchantId = "m1", terminalId = "t1", idempotencyKey = "np_$id",
        amountPoisha = amount, stan = "000184", rrn = "434512000184", authCode = if (responseCode == "00") "A1B2C3" else null,
        responseCode = responseCode, batchNumber = 12,
        scheme = scheme.takeIf { rail == PaymentRail.CONTACTLESS }, walletType = wallet,
        maskedPan = last4?.let { "476173******$it" }.takeIf { rail == PaymentRail.CONTACTLESS }, panLast4 = last4.takeIf { rail == PaymentRail.CONTACTLESS },
        aid = "A0000000031010".takeIf { rail == PaymentRail.CONTACTLESS }, applicationLabel = "VISA DEBIT".takeIf { rail == PaymentRail.CONTACTLESS },
        tvr = "0000008000".takeIf { rail == PaymentRail.CONTACTLESS }, cvm = CvmMethod.NO_CVM.takeIf { rail == PaymentRail.CONTACTLESS },
        qrReference = "NPQR8F2K1".takeIf { rail == PaymentRail.BANGLA_QR }, qrPayerInstitution = "bKash".takeIf { rail == PaymentRail.BANGLA_QR },
        refundedAmountPoisha = refunded,
        initiatedAt = at(date, h, m).toString(), capturedAt = at(date, h, m).toString(),
        settlementId = if (settled) "stl_1" else null,
        settlementCycle = if (rail == PaymentRail.BANGLA_QR) SettlementCycle.IMMEDIATE else SettlementCycle.T_PLUS_1,
    )

    fun entries(today: LocalDate): List<HistoryEntry> = listOf(
        HistoryEntry.Remote(txn("t1", 125_000, today, 14, 32)),
        HistoryEntry.Remote(txn("t2", 48_000, today, 13, 5, rail = PaymentRail.BANGLA_QR, settled = true)),
        HistoryEntry.Cash(CashSale("cash_1", 18_500, 20_000, 1_500, at(today, 12, 40).toEpochMilli())),
        HistoryEntry.Remote(txn("t3", 72_000, today, 11, 18, scheme = CardScheme.MASTERCARD, wallet = WalletType.GOOGLE_PAY, last4 = "7788", state = TxnState.FAILED, responseCode = "51")),
        HistoryEntry.Remote(txn("t4", 25_000, today.minusDays(1), 19, 2, type = TxnType.REFUND, last4 = "0119")),
        HistoryEntry.Remote(txn("t5", 310_000, today.minusDays(1), 16, 44, scheme = CardScheme.TAKAPAY, last4 = "9031", settled = true)),
        HistoryEntry.Remote(txn("t6", 9_000, today.minusDays(3), 10, 15, state = TxnState.VOIDED)),
        HistoryEntry.Remote(txn("t8", 54_000, today.minusDays(3), 9, 40, scheme = CardScheme.UNIONPAY, last4 = "6210")),
    )
}
