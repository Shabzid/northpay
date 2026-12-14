package com.northpay.softpos.sync

import android.util.Log
import com.northpay.core.commerce.CatalogItem
import com.northpay.core.commerce.SwatchHex
import com.northpay.core.data.CashLedger
import com.northpay.core.data.CatalogRepository
import com.northpay.core.data.RemoteCatalogItem
import com.northpay.core.model.CashSaleRequest
import com.northpay.core.model.CatalogItemInput
import com.northpay.core.model.RefundRequest
import com.northpay.core.network.ApiException
import com.northpay.core.network.NorthPayApi
import com.northpay.core.network.TerminalCredentials
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Keeps the device's offline-first data in step with the backend so the merchant portal sees everything:
 *  - cash sales (and cash refunds) are mirrored to the CASH rail, idempotent on the local cash id;
 *  - the item library is pushed (local edits, deletes) and pulled (portal edits).
 * Runs whenever local data changes and every few minutes; failures just wait for the next round.
 * Cash carries an amount only: there is no card data on this path.
 */
@Singleton
class BackOfficeSync @Inject constructor(
    private val api: NorthPayApi,
    private val cash: CashLedger,
    private val catalog: CatalogRepository,
    private val credentials: TerminalCredentials,
) {
    private val lock = Mutex()

    @OptIn(kotlinx.coroutines.FlowPreview::class)
    fun start(scope: CoroutineScope) {
        scope.launch {
            merge(cash.sales.map { }, catalog.items.map { }).debounce(DEBOUNCE_MS).collect { runOnce() }
        }
        scope.launch {
            while (true) {
                delay(PERIOD_MS)
                runOnce()
            }
        }
    }

    suspend fun runOnce() {
        if (!credentials.isActivated) return
        lock.withLock {
            runCatching { syncCash() }.onFailure { Log.w(TAG, "cash sync deferred: ${it.javaClass.simpleName}") }
            runCatching { syncCatalog() }.onFailure { Log.w(TAG, "item sync deferred: ${it.javaClass.simpleName}") }
        }
    }

    private suspend fun syncCash() {
        for (sale in cash.sales.value.filter { it.needsSync }.sortedBy { it.atEpochMs }) {
            val txnId = sale.syncedTxnId ?: api.createCashSale(CashSaleRequest(sale.amountPoisha, sale.id, sale.tenderedPoisha)).transaction.id
                .also { cash.markSynced(sale.id, it) }
            if (sale.refunded && !sale.refundSynced) {
                api.refund(RefundRequest(txnId, sale.amountPoisha, "rf_" + sale.id, "Cash returned at counter"))
                cash.markRefundSynced(sale.id)
            }
        }
    }

    private suspend fun syncCatalog() {
        for (remoteId in catalog.tombstones) {
            try {
                api.deleteItem(remoteId)
            } catch (e: ApiException) {
                if (e.httpStatus != 404) throw e
            }
            catalog.clearTombstone(remoteId)
        }
        for (item in catalog.pendingPush()) {
            val input = item.toInput()
            val pushed = item.remoteId?.let { id ->
                try {
                    api.updateItem(id, input)
                } catch (e: ApiException) {
                    if (e.httpStatus == 404) null else throw e
                }
            } ?: api.createItem(input)
            catalog.markPushed(item.id, pushed.id)
        }
        catalog.applyRemote(
            api.items().map { RemoteCatalogItem(it.id, it.nameEn, it.pricePaisa, it.category, SwatchHex.indexOf(it.tileColorHex), it.isFavorite) },
        )
    }

    private fun CatalogItem.toInput() = CatalogItemInput(
        nameEn = name,
        pricePaisa = pricePoisha,
        category = category,
        tileColorHex = SwatchHex.of(swatch),
        isFavorite = favorite,
    )

    private companion object {
        const val TAG = "BackOfficeSync"
        const val DEBOUNCE_MS = 2_000L
        const val PERIOD_MS = 5 * 60_000L
    }
}
