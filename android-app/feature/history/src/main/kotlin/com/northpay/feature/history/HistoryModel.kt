package com.northpay.feature.history

import com.northpay.core.common.time.DhakaTime
import com.northpay.core.data.CashSale
import com.northpay.core.model.CardScheme
import com.northpay.core.model.PaymentRail
import com.northpay.core.model.SettlementCycle
import com.northpay.core.model.TransactionDto
import com.northpay.core.model.TxnState
import com.northpay.core.model.TxnType
import java.time.Instant
import java.time.LocalDate

/** One row of the Transactions list: a backend card / QR transaction, or a cash sale kept on the device. */
sealed interface HistoryEntry {
    val id: String
    val amountPoisha: Long
    val at: Instant

    data class Remote(val txn: TransactionDto) : HistoryEntry {
        override val id get() = txn.id
        override val amountPoisha get() = txn.amountPoisha
        override val at: Instant = runCatching { DhakaTime.parse(txn.capturedAt ?: txn.initiatedAt) }.getOrDefault(Instant.EPOCH)
    }

    data class Cash(val sale: CashSale) : HistoryEntry {
        override val id get() = sale.id
        override val amountPoisha get() = sale.amountPoisha
        override val at: Instant get() = Instant.ofEpochMilli(sale.atEpochMs)
    }
}

/** The spec's chip row (§6): All, each card scheme, Wallets, Bangla QR, Cash; plus Refunds. */
enum class HistoryFilter { ALL, VISA, MASTERCARD, TAKAPAY, UNIONPAY, WALLETS, QR, CASH, REFUNDS }

/** A day of transactions under one header. `date` is the Asia/Dhaka business date. */
data class HistoryGroup(val date: LocalDate, val entries: List<HistoryEntry>)

data class SalesSummary(
    val todaySalesPoisha: Long = 0,
    val todayCount: Int = 0,
    /** Captured card sales not yet in a payout: paid out T+1. QR settles instantly, cash never. */
    val pendingSettlementPoisha: Long = 0,
)

object History {
    fun matches(entry: HistoryEntry, filter: HistoryFilter): Boolean = when (entry) {
        is HistoryEntry.Cash -> filter == HistoryFilter.ALL || filter == HistoryFilter.CASH
        is HistoryEntry.Remote -> {
            val t = entry.txn
            val sale = t.type == TxnType.SALE
            val card = sale && t.rail == PaymentRail.CONTACTLESS
            fun scheme(s: CardScheme) = card && t.walletType == null && t.scheme == s
            when (filter) {
                HistoryFilter.ALL -> true
                HistoryFilter.VISA -> scheme(CardScheme.VISA)
                HistoryFilter.MASTERCARD -> scheme(CardScheme.MASTERCARD)
                HistoryFilter.TAKAPAY -> scheme(CardScheme.TAKAPAY)
                HistoryFilter.UNIONPAY -> scheme(CardScheme.UNIONPAY)
                HistoryFilter.WALLETS -> card && t.walletType != null
                HistoryFilter.QR -> sale && t.rail == PaymentRail.BANGLA_QR
                HistoryFilter.CASH -> sale && t.rail == PaymentRail.CASH
                HistoryFilter.REFUNDS -> t.type == TxnType.REFUND
            }
        }
    }

    /**
     * Cash sales are kept on the device and also mirrored to the backend (idempotency key = local id), so the
     * same sale can arrive twice. The local copy wins: it carries the tendered / change detail.
     */
    fun dedupeCash(remote: List<TransactionDto>, cash: List<CashSale>): List<TransactionDto> {
        val local = cash.mapTo(HashSet()) { it.id }
        val synced = cash.mapNotNullTo(HashSet()) { it.syncedTxnId }
        return remote.filterNot { it.rail == PaymentRail.CASH && (it.idempotencyKey in local || it.id in synced || it.originalTransactionId in synced) }
    }

    /**
     * Free-text search over what a cashier can read off a customer's card or SMS: last 4, RRN, auth code,
     * the amount ("250", "250.00", "1,250") and the transaction id.
     */
    fun matches(entry: HistoryEntry, query: String): Boolean {
        val q = query.trim().lowercase()
        if (q.isEmpty()) return true
        val digitsOnly = q.replace(",", "").replace("৳", "").trim()
        val amount = entry.amountPoisha
        val amountTexts = listOf((amount / 100).toString(), "%d.%02d".format(amount / 100, amount % 100))
        if (digitsOnly.isNotEmpty() && amountTexts.any { it == digitsOnly }) return true
        val fields = when (entry) {
            is HistoryEntry.Cash -> listOf(entry.sale.id, entry.sale.note)
            is HistoryEntry.Remote -> with(entry.txn) { listOfNotNull(id, panLast4, maskedPan?.takeLast(4), rrn, authCode, qrReference, qrPayerInstitution, stan) }
        }
        return fields.any { it.lowercase().contains(q) }
    }

    fun group(entries: List<HistoryEntry>, filter: HistoryFilter, query: String): List<HistoryGroup> =
        entries.asSequence()
            .filter { matches(it, filter) && matches(it, query) }
            .sortedByDescending { it.at }
            .groupBy { it.at.atZone(DhakaTime.ZONE).toLocalDate() }
            .map { (date, list) -> HistoryGroup(date, list) }

    /** Merges a newer page into what is shown, newest first, without duplicates. */
    fun merge(existing: List<HistoryEntry>, incoming: List<HistoryEntry>): List<HistoryEntry> =
        (incoming + existing).distinctBy { it.id }.sortedByDescending { it.at }

    fun isSale(t: TransactionDto) = t.type == TxnType.SALE && (t.state == TxnState.CAPTURED || t.state == TxnState.REFUNDED)

    /** Today's takings: captured card / QR sales net of refunds, plus cash sales not given back. */
    fun summary(today: List<TransactionDto>, cash: List<CashSale>, pendingFrom: List<TransactionDto>, date: LocalDate): SalesSummary {
        val onDate = { i: Instant -> i.atZone(DhakaTime.ZONE).toLocalDate() == date }
        val sales = today.filter { isSale(it) && onDate(HistoryEntry.Remote(it).at) }
        val cashToday = cash.filter { !it.refunded && onDate(Instant.ofEpochMilli(it.atEpochMs)) }
        val pending = pendingFrom.filter {
            it.type == TxnType.SALE && it.state == TxnState.CAPTURED && it.settlementId == null &&
                (it.settlementCycle ?: if (it.rail == PaymentRail.BANGLA_QR) SettlementCycle.IMMEDIATE else SettlementCycle.T_PLUS_1) == SettlementCycle.T_PLUS_1
        }
        return SalesSummary(
            todaySalesPoisha = sales.sumOf { it.amountPoisha - it.refundedAmountPoisha } + cashToday.sumOf { it.amountPoisha },
            todayCount = sales.size + cashToday.size,
            pendingSettlementPoisha = pending.sumOf { it.amountPoisha - it.refundedAmountPoisha },
        )
    }

    /** A sale can be voided until it is captured into a settlement; after that it needs a refund. */
    fun canVoid(t: TransactionDto) = t.type == TxnType.SALE && t.settlementId == null && t.refundedAmountPoisha == 0L &&
        (t.state == TxnState.CAPTURED || t.state == TxnState.AUTHORIZED)

    fun canRefund(t: TransactionDto) = t.refundablePoisha > 0
}
