package com.northpay.feature.history

import com.northpay.core.common.time.DhakaTime
import com.northpay.core.data.CashSale
import com.northpay.core.model.PaymentRail
import com.northpay.core.model.TxnState
import com.northpay.core.model.TxnType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class HistoryTest {
    private val today = LocalDate.of(2026, 12, 14)
    private val entries = PreviewData.entries(today)

    @Test
    fun `filters split by rail, refunds and cash`() {
        fun ids(f: HistoryFilter) = History.group(entries, f, "").flatMap { it.entries }.map { it.id }.toSet()
        assertEquals(setOf("t1", "t3", "t5", "t6"), ids(HistoryFilter.TAP))
        assertEquals(setOf("t2"), ids(HistoryFilter.QR))
        assertEquals(setOf("cash_1"), ids(HistoryFilter.CASH))
        assertEquals(setOf("t4"), ids(HistoryFilter.REFUNDS))
        assertEquals(entries.size, ids(HistoryFilter.ALL).size)
    }

    @Test
    fun `groups by Dhaka date, newest first`() {
        val groups = History.group(entries, HistoryFilter.ALL, "")
        assertEquals(listOf(today, today.minusDays(1), today.minusDays(3)), groups.map { it.date })
        assertEquals(listOf("t1", "t2", "cash_1", "t3"), groups.first().entries.map { it.id })
    }

    @Test
    fun `search matches last 4, rrn and amount`() {
        assertEquals(listOf("t3"), History.group(entries, HistoryFilter.ALL, "7788").flatMap { it.entries }.map { it.id })
        assertEquals(listOf("t1"), History.group(entries, HistoryFilter.ALL, "1,250").flatMap { it.entries }.map { it.id })
        assertTrue(History.matches(entries.first(), "434512"))
        assertFalse(History.matches(entries.first(), "9999"))
    }

    @Test
    fun `summary counts captured sales net of refunds plus cash, and T+1 card sales as pending`() {
        val txns = entries.filterIsInstance<HistoryEntry.Remote>().map { it.txn } +
            PreviewData.txn("t7", 50_000, today, 9, 0, refunded = 10_000)
        val cash = listOf(
            CashSale("cash_1", 18_500, 20_000, 1_500, today.atTime(12, 40).atZone(DhakaTime.ZONE).toInstant().toEpochMilli()),
            CashSale("cash_2", 9_000, 9_000, 0, today.atTime(12, 41).atZone(DhakaTime.ZONE).toInstant().toEpochMilli(), refunded = true),
        )
        val s = History.summary(txns, cash, txns, today)
        // t1 125000 + t2 48000 + t7 (50000 - 10000) + cash 18500; declined t3 and the refund row don't count.
        assertEquals(125_000 + 48_000 + 40_000 + 18_500L, s.todaySalesPoisha)
        assertEquals(4, s.todayCount)
        // Unsettled card sales: t1 and t7 (t5 is settled, t2 is QR / instant).
        assertEquals(125_000 + 40_000L, s.pendingSettlementPoisha)
    }

    @Test
    fun `void only before settlement, refund only on captured sales`() {
        val sale = PreviewData.txn("a", 1000, today, 10, 0)
        assertTrue(History.canVoid(sale))
        assertFalse(History.canVoid(sale.copy(settlementId = "s")))
        assertFalse(History.canVoid(sale.copy(type = TxnType.REFUND)))
        assertTrue(History.canRefund(sale))
        assertFalse(History.canRefund(sale.copy(state = TxnState.FAILED)))
        assertFalse(History.canRefund(sale.copy(rail = PaymentRail.BANGLA_QR, state = TxnState.VOIDED)))
    }
}
