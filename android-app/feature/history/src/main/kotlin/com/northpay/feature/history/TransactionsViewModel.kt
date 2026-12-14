package com.northpay.feature.history

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.northpay.core.common.time.DhakaTime
import com.northpay.core.data.CashLedger
import com.northpay.core.model.BatchSummary
import com.northpay.core.model.CloseBatchResponse
import com.northpay.core.model.TransactionDto
import com.northpay.core.network.ApiException
import com.northpay.core.network.NorthPayApi
import com.northpay.core.ui.component.UiError
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.IOException
import java.time.LocalDate
import javax.inject.Inject

data class EodUiState(
    val loading: Boolean = true,
    val batch: BatchSummary? = null,
    val cashTodayPoisha: Long = 0,
    val cashTodayCount: Int = 0,
    val closing: Boolean = false,
    val closed: CloseBatchResponse? = null,
    val error: UiError? = null,
)

data class TransactionsUiState(
    val today: LocalDate = LocalDate.now(DhakaTime.ZONE),
    val summary: SalesSummary = SalesSummary(),
    val query: String = "",
    val filter: HistoryFilter = HistoryFilter.ALL,
    val groups: List<HistoryGroup> = emptyList(),
    val loading: Boolean = true,
    val loadingMore: Boolean = false,
    val canLoadMore: Boolean = false,
    val error: UiError? = null,
    val eod: EodUiState? = null,
) {
    val isEmpty get() = !loading && groups.isEmpty()
}

sealed interface TransactionsEvent {
    data class Query(val text: String) : TransactionsEvent
    data class Filter(val filter: HistoryFilter) : TransactionsEvent
    data object Refresh : TransactionsEvent
    data object LoadMore : TransactionsEvent
    data object OpenEod : TransactionsEvent
    data object CloseBatch : TransactionsEvent
    data object DismissEod : TransactionsEvent
}

private data class Loaded(
    val remote: List<TransactionDto> = emptyList(),
    val cursor: String? = null,
    val today: List<TransactionDto> = emptyList(),
    val loading: Boolean = true,
    val loadingMore: Boolean = false,
    val error: UiError? = null,
)

private data class Controls(val query: String = "", val filter: HistoryFilter = HistoryFilter.ALL, val eod: EodUiState? = null)

/**
 * Transactions tab. Card and QR history pages in from the backend; cash sales come from the device's
 * own ledger (the backend never sees cash) and are merged in by time.
 */
@HiltViewModel
class TransactionsViewModel @Inject constructor(
    private val api: NorthPayApi,
    private val cash: CashLedger,
) : ViewModel() {
    private val loaded = MutableStateFlow(Loaded())
    private val controls = MutableStateFlow(Controls())

    val state: StateFlow<TransactionsUiState> = combine(loaded, controls, cash.sales) { l, c, cashSales ->
        val today = LocalDate.now(DhakaTime.ZONE)
        val remote = History.dedupeCash(l.remote, cashSales)
        val todayRemote = History.dedupeCash(l.today, cashSales)
        val entries = History.merge(remote.map(HistoryEntry::Remote), cashSales.map(HistoryEntry::Cash))
        TransactionsUiState(
            today = today,
            summary = History.summary(todayRemote, cashSales, remote + todayRemote, today),
            query = c.query,
            filter = c.filter,
            groups = History.group(entries, c.filter, c.query),
            loading = l.loading,
            loadingMore = l.loadingMore,
            canLoadMore = l.cursor != null,
            error = l.error,
            eod = c.eod,
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), TransactionsUiState())

    init {
        refresh()
    }

    fun onEvent(event: TransactionsEvent) {
        when (event) {
            is TransactionsEvent.Query -> controls.update { it.copy(query = event.text) }
            is TransactionsEvent.Filter -> controls.update { it.copy(filter = event.filter) }
            TransactionsEvent.Refresh -> refresh()
            TransactionsEvent.LoadMore -> loadMore()
            TransactionsEvent.OpenEod -> openEod()
            TransactionsEvent.CloseBatch -> closeBatch()
            TransactionsEvent.DismissEod -> controls.update { it.copy(eod = null) }
        }
    }

    private fun refresh() {
        loaded.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            try {
                val startOfToday = LocalDate.now(DhakaTime.ZONE).atStartOfDay(DhakaTime.ZONE).toInstant().toString()
                val page = async { api.transactions(limit = PAGE) }
                val today = async { api.transactions(limit = 200, from = startOfToday) }
                val p = page.await()
                loaded.value = Loaded(remote = p.items, cursor = p.nextCursor, today = today.await().items, loading = false)
            } catch (e: IOException) {
                loaded.update { it.copy(loading = false, error = e.toUi()) }
            }
        }
    }

    private fun loadMore() {
        val cursor = loaded.value.cursor ?: return
        if (loaded.value.loadingMore) return
        loaded.update { it.copy(loadingMore = true) }
        viewModelScope.launch {
            try {
                val p = api.transactions(limit = PAGE, cursor = cursor)
                loaded.update { l -> l.copy(remote = (l.remote + p.items).distinctBy { it.id }, cursor = p.nextCursor, loadingMore = false) }
            } catch (e: IOException) {
                loaded.update { it.copy(loadingMore = false, error = e.toUi()) }
            }
        }
    }

    private fun openEod() {
        val today = LocalDate.now(DhakaTime.ZONE)
        val cashToday = cash.sales.value.filter { !it.refunded && java.time.Instant.ofEpochMilli(it.atEpochMs).atZone(DhakaTime.ZONE).toLocalDate() == today }
        controls.update { it.copy(eod = EodUiState(cashTodayPoisha = cashToday.sumOf { s -> s.amountPoisha }, cashTodayCount = cashToday.size)) }
        viewModelScope.launch {
            val result = runCatching { api.batch() }
            controls.update { c ->
                c.copy(eod = c.eod?.copy(loading = false, batch = result.getOrNull(), error = (result.exceptionOrNull() as? IOException)?.toUi()))
            }
        }
    }

    private fun closeBatch() {
        val eod = controls.value.eod ?: return
        if (eod.closing || eod.closed != null) return
        controls.update { it.copy(eod = eod.copy(closing = true, error = null)) }
        viewModelScope.launch {
            val result = runCatching { api.closeBatch() }
            controls.update { c ->
                c.copy(eod = c.eod?.copy(closing = false, closed = result.getOrNull(), error = (result.exceptionOrNull() as? IOException)?.toUi()))
            }
            if (result.isSuccess) refresh()
        }
    }

    private companion object {
        const val PAGE = 50
    }
}

internal fun IOException.toUi(): UiError = if (this is ApiException) UiError.Api(code, detail) else UiError.Network
