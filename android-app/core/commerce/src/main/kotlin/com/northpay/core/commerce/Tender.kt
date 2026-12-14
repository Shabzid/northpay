package com.northpay.core.commerce

import kotlinx.serialization.Serializable

enum class TenderMethod { TAP_TO_PAY, BANGLA_QR, CASH }

/** One payment toward a sale. A sale paid by split tender has several. */
@Serializable
data class TenderPayment(
    val method: TenderMethod,
    val amountPoisha: Long,
    /** Backend transaction id (card / QR), or the local cash ledger id. */
    val reference: String,
    /** "Visa •••• 4242", "Bangla QR · bKash", "Cash". */
    val label: String,
    val tenderedPoisha: Long? = null,
    val changePoisha: Long? = null,
    val atEpochMs: Long = 0,
)

/**
 * Tracks what has been paid against a sale's total. Each tender is a separate, independently
 * authorised transaction, so a decline on the second card leaves the first payment intact.
 */
data class TenderLedger(val totalPoisha: Long, val payments: List<TenderPayment> = emptyList()) {
    val paidPoisha: Long get() = payments.sumOf { it.amountPoisha }
    val remainingPoisha: Long get() = (totalPoisha - paidPoisha).coerceAtLeast(0)
    val isComplete: Boolean get() = totalPoisha > 0 && remainingPoisha == 0L
    val isSplit: Boolean get() = payments.size > 1 || (payments.isNotEmpty() && !isComplete)

    fun record(payment: TenderPayment): TenderLedger {
        require(payment.amountPoisha in 1..remainingPoisha) { "payment exceeds remaining balance" }
        return copy(payments = payments + payment)
    }

    /** A split portion must be positive and leave something for the next tender. */
    fun isValidSplit(portion: Long): Boolean = portion in 1 until remainingPoisha
}

object CashTender {
    /** ৳500, ৳1,000, ৳2,000: the notes cashiers are handed most often. */
    private val COMMON_NOTES = listOf(50_000L, 100_000L, 200_000L)

    /**
     * Quick-tender chips: "Exact" first, then common notes that cover [due]. For larger sales the
     * next round ৳500 / ৳1,000 / ৳5,000 amounts above [due].
     */
    fun quickTenders(due: Long): List<Long> {
        if (due <= 0) return emptyList()
        val notes = COMMON_NOTES.filter { it > due }
        val extra = if (notes.size >= 3) emptyList() else listOf(50_000L, 100_000L, 500_000L).map { roundUpTo(due + 1, it) }
        return (listOf(due) + notes + extra).distinct().sorted().take(4)
    }

    fun changeDue(due: Long, tendered: Long): Long? = if (tendered < due) null else tendered - due

    private fun roundUpTo(value: Long, step: Long) = ((value + step - 1) / step) * step
}
