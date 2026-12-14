package com.northpay.core.data

import com.northpay.core.commerce.TenderMethod
import com.northpay.core.commerce.TenderPayment
import org.junit.Rule
import org.junit.rules.TemporaryFolder
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DataTest {
    @get:Rule val tmp = TemporaryFolder()

    @Test
    fun catalogSeedsAndPersists() {
        val f = tmp.newFile("catalog.json").also { it.delete() }
        val repo = CatalogRepository(f)
        assertTrue(repo.items.value.isNotEmpty())
        val created = repo.create("  Rui Fish 1kg ", 45_000, "Grocery", 2, null)
        assertEquals("Rui Fish 1kg", created.name)
        assertEquals(created, CatalogRepository(f).items.value.last())
        repo.delete(created.id)
        assertTrue(CatalogRepository(f).items.value.none { it.id == created.id })
    }

    @Test
    fun cashLedgerRecordsChange() {
        val ledger = CashLedger(tmp.newFile("cash.json").also { it.delete() }) { 42L }
        val sale = ledger.record(12_500, 50_000)
        assertEquals(37_500, sale.changePoisha)
        assertEquals(sale, ledger.get(sale.id))
        assertEquals(listOf(sale), CashLedger(tmp.root.resolve("cash.json")).sales.value)
    }

    @Test
    fun saleRepositorySplitFlow() {
        val repo = SaleRepository()
        assertFalse(repo.beginTender()) // empty cart
        repo.updateCart { it.addCustomAmount(125_000, "Custom") }
        assertTrue(repo.beginTender())
        assertEquals(125_000, repo.nextCharge.value)
        assertTrue(repo.split(50_000))
        assertEquals(50_000, repo.nextCharge.value)
        repo.record(TenderPayment(TenderMethod.CASH, 50_000, "c1", "Cash"))
        assertEquals(75_000, repo.nextCharge.value)
        repo.updateCart { it.addCustomAmount(1, "ignored: cart is locked") }
        assertEquals(1, repo.cart.value.lines.size)
        repo.cancelTender() // no-op once paid
        assertEquals(75_000, repo.ledger.value!!.remainingPoisha)
        repo.record(TenderPayment(TenderMethod.TAP_TO_PAY, 75_000, "t1", "Visa"))
        assertTrue(repo.ledger.value!!.isComplete)
        repo.startNewSale()
        assertNull(repo.ledger.value)
        assertTrue(repo.cart.value.isEmpty)
    }
}
