package com.northpay.core.commerce

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

class KeypadEntryTest {
    @Test
    fun digitsShiftInFromTheRight() {
        var e = KeypadEntry()
        listOf(1, 2, 5, 0, 0, 0).forEach { e = e.digit(it) }
        assertEquals(125_000, e.poisha) // ৳ 1,250.00
        assertEquals(12_500, e.backspace().poisha)
        assertTrue(e.clear().isZero)
    }

    @Test
    fun leadingZerosAndOverflowAreIgnored() {
        val zero = KeypadEntry()
        assertSame(zero, zero.digit(0))
        val full = KeypadEntry(poisha = 99_999_999, max = 100_000_000)
        assertSame(full, full.digit(9))
    }
}

class CartTest {
    private val cart = Cart()
        .addItem("cha", "Masala Cha", 3_000, id = "l1")
        .addItem("cha", "Masala Cha", 3_000, id = "ignored")
        .addCustomAmount(10_000, "Custom amount", id = "l2")

    @Test
    fun sameItemMergesIntoOneLine() {
        assertEquals(2, cart.lines.size)
        assertEquals(2, cart.quantityOf("cha"))
        assertEquals(CartTotals(subtotal = 16_000, discount = 0, vat = 0, total = 16_000, itemCount = 3), cart.totals())
    }

    @Test
    fun steppersAndRemove() {
        assertEquals(3, cart.increment("l1").quantityOf("cha"))
        assertEquals(1, cart.decrement("l1").quantityOf("cha"))
        assertEquals(0, cart.decrement("l1").decrement("l1").quantityOf("cha"))
        val emptied = cart.withDiscount(Discount.Fixed(500)).remove("l1").remove("l2")
        assertTrue(emptied.isEmpty)
        assertNull(emptied.discount)
    }

    @Test
    fun percentDiscountThenVatRoundHalfUp() {
        // 160.00 - 12.5% = 140.00; VAT 15% = 21.00
        val t = cart.withDiscount(Discount.Percent(1_250)).withVat(true).totals()
        assertEquals(2_000, t.discount)
        assertEquals(2_100, t.vat)
        assertEquals(16_100, t.total)
        // 0.99 * 15% = 0.1485 -> 0.15
        assertEquals(15, Cart().addCustomAmount(99, "x").withVat(true).totals().vat)
    }

    @Test
    fun fixedDiscountIsCappedAtSubtotal() {
        val t = cart.withDiscount(Discount.Fixed(1_000_000)).totals()
        assertEquals(16_000, t.discount)
        assertEquals(0, t.total)
        assertTrue(!t.isChargeable)
    }

    @Test
    fun customZeroAmountIsIgnoredAndInvalidLinesRejected() {
        assertSame(cart, cart.addCustomAmount(0, "x"))
        assertFailsWith<IllegalArgumentException> { CartLine("x", name = "x", unitPoisha = 0) }
        assertFailsWith<IllegalArgumentException> { Discount.Percent(0) }
    }
}

class TenderTest {
    @Test
    fun quickCashTenders() {
        assertEquals(listOf(12_500L, 50_000L, 100_000L, 200_000L), CashTender.quickTenders(12_500))
        assertEquals(listOf(234_500L, 250_000L, 300_000L, 500_000L), CashTender.quickTenders(234_500))
        assertEquals(listOf(50_000L, 100_000L, 200_000L, 500_000L), CashTender.quickTenders(50_000))
        assertTrue(CashTender.quickTenders(0).isEmpty())
    }

    @Test
    fun changeDue() {
        assertEquals(37_500, CashTender.changeDue(12_500, 50_000))
        assertEquals(0, CashTender.changeDue(12_500, 12_500))
        assertNull(CashTender.changeDue(12_500, 10_000))
    }

    @Test
    fun splitTenderLedger() {
        var l = TenderLedger(totalPoisha = 125_000)
        assertTrue(l.isValidSplit(50_000))
        assertTrue(!l.isValidSplit(125_000))
        l = l.record(TenderPayment(TenderMethod.CASH, 50_000, "c1", "Cash"))
        assertEquals(75_000, l.remainingPoisha)
        assertTrue(l.isSplit && !l.isComplete)
        assertFailsWith<IllegalArgumentException> { l.record(TenderPayment(TenderMethod.TAP_TO_PAY, 80_000, "t1", "Visa")) }
        l = l.record(TenderPayment(TenderMethod.TAP_TO_PAY, 75_000, "t1", "Visa •••• 4242"))
        assertTrue(l.isComplete)
    }

    @Test
    fun catalogItem() {
        assertEquals("MC", SampleCatalog.items.first().initials)
        assertTrue(SampleCatalog.items.first().matches("cha"))
        assertTrue(SampleCatalog.items.first().matches("café"))
    }
}
