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
    fun catalogSyncMergesBothWays() {
        val repo = CatalogRepository(tmp.newFile("cat2.json").also { it.delete() })
        // Untouched samples never push; a merchant's own item does.
        val mine = repo.create("Rui Fish 1kg", 45_000, "Grocery", 2, null)
        assertEquals(listOf(mine.id), repo.pendingPush().map { it.id })
        repo.markPushed(mine.id, "ci_1")
        assertTrue(repo.pendingPush().isEmpty())
        // An edit keeps the backend id and is pushed again.
        repo.upsert(mine.copy(name = "Rui Fish 1 kg", remoteId = null))
        assertEquals("ci_1", repo.pendingPush().single().remoteId)
        repo.markPushed(mine.id, "ci_1")

        // The portal renamed ours and added one: samples go, remote wins for clean items.
        repo.applyRemote(listOf(
            RemoteCatalogItem("ci_1", "Rui Maach", 46_000, "Fish", 3, true),
            RemoteCatalogItem("ci_2", "Hilsa", 120_000, null, 0, false),
        ))
        val items = repo.items.value
        assertEquals(setOf("ci_1", "ci_2"), items.map { it.remoteId }.toSet())
        assertEquals("Rui Maach", items.first { it.remoteId == "ci_1" }.name)
        assertEquals("General", items.first { it.remoteId == "ci_2" }.category)

        // Deleted here: tombstoned, and a later pull does not bring it back.
        repo.delete(items.first { it.remoteId == "ci_2" }.id)
        assertEquals(setOf("ci_2"), repo.tombstones)
        repo.applyRemote(listOf(RemoteCatalogItem("ci_1", "Rui Maach", 46_000, "Fish", 3, true), RemoteCatalogItem("ci_2", "Hilsa", 120_000, null, 0, false)))
        assertTrue(repo.items.value.none { it.remoteId == "ci_2" })
        repo.clearTombstone("ci_2")
        // Deleted on the portal: gone here.
        repo.applyRemote(emptyList())
        assertTrue(repo.items.value.none { it.remoteId == "ci_1" })
    }

    @Test
    fun cashLedgerTracksSync() {
        val ledger = CashLedger(tmp.newFile("cash3.json").also { it.delete() }) { 42L }
        val sale = ledger.record(10_000, 10_000)
        assertTrue(ledger.get(sale.id)!!.needsSync)
        ledger.markSynced(sale.id, "txn_1")
        assertFalse(ledger.get(sale.id)!!.needsSync)
        ledger.markRefunded(sale.id)
        assertTrue(ledger.get(sale.id)!!.needsSync)
        ledger.markRefundSynced(sale.id)
        assertFalse(CashLedger(tmp.root.resolve("cash3.json")).get(sale.id)!!.needsSync)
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
