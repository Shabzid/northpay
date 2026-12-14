package com.northpay.core.data

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import java.io.File
import java.util.UUID

@Serializable
data class CashSale(
    val id: String,
    val amountPoisha: Long,
    val tenderedPoisha: Long,
    val changePoisha: Long,
    val atEpochMs: Long,
    val note: String = "",
    val refunded: Boolean = false,
    /** Backend transaction id once mirrored to the CASH rail (amount only; no customer data exists for cash). */
    val syncedTxnId: String? = null,
    val refundSynced: Boolean = false,
) {
    val needsSync: Boolean get() = syncedTxnId == null || (refunded && !refundSynced)
}

/**
 * Cash sales are recorded on the device first, so the counter keeps working offline. No money moves through the
 * acquirer; [com.northpay.softpos.sync.CashSync] mirrors each sale (and its refund) to the backend's CASH rail
 * so the merchant portal reports total takings. They appear in Transactions next to card and QR sales.
 */
class CashLedger(file: File, private val clock: () -> Long = System::currentTimeMillis) {
    private val store = JsonFileStore(file, ListSerializer(CashSale.serializer()))
    private val _sales = MutableStateFlow(store.read().orEmpty())
    val sales: StateFlow<List<CashSale>> = _sales.asStateFlow()

    fun record(amountPoisha: Long, tenderedPoisha: Long, note: String = ""): CashSale {
        require(amountPoisha > 0 && tenderedPoisha >= amountPoisha)
        val sale = CashSale("cash_" + UUID.randomUUID().toString().replace("-", "").take(20), amountPoisha, tenderedPoisha, tenderedPoisha - amountPoisha, clock(), note)
        _sales.update { (listOf(sale) + it).take(MAX_KEPT).also(store::write) }
        return sale
    }

    fun get(id: String): CashSale? = _sales.value.firstOrNull { it.id == id }

    fun markRefunded(id: String) = _sales.update { list -> list.map { if (it.id == id) it.copy(refunded = true) else it }.also(store::write) }

    fun markSynced(id: String, txnId: String) = _sales.update { list -> list.map { if (it.id == id) it.copy(syncedTxnId = txnId) else it }.also(store::write) }

    fun markRefundSynced(id: String) = _sales.update { list -> list.map { if (it.id == id) it.copy(refundSynced = true) else it }.also(store::write) }

    companion object {
        const val MAX_KEPT = 2_000
    }
}
