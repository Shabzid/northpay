package com.northpay.feature.history

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.automirrored.outlined.ReceiptLong
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.northpay.core.common.time.DhakaTime
import com.northpay.core.data.CashSale
import com.northpay.core.designsystem.component.HorizontalHairline
import com.northpay.core.designsystem.component.NpButton
import com.northpay.core.designsystem.component.NpButtonStyle
import com.northpay.core.designsystem.component.NpChip
import com.northpay.core.designsystem.component.NpChipRow
import com.northpay.core.designsystem.component.NpIconTile
import com.northpay.core.designsystem.component.NpListRow
import com.northpay.core.designsystem.component.NpPill
import com.northpay.core.designsystem.component.NpSearchField
import com.northpay.core.designsystem.component.NpSectionHeader
import com.northpay.core.designsystem.component.NpStatusBadge
import com.northpay.core.designsystem.component.NpTextButton
import com.northpay.core.designsystem.component.NpTone
import com.northpay.core.designsystem.component.NpTopBar
import com.northpay.core.designsystem.component.VerticalHairline
import com.northpay.core.designsystem.component.bdt
import com.northpay.core.designsystem.component.localDigits
import com.northpay.core.designsystem.preview.NpPreviews
import com.northpay.core.designsystem.theme.LocalAppLanguage
import com.northpay.core.designsystem.theme.NorthPayTheme
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpSpacing
import com.northpay.core.designsystem.theme.NpType
import com.northpay.core.designsystem.theme.isExpandedWidth
import com.northpay.core.model.CountAmount
import com.northpay.core.model.TxnType
import com.northpay.core.ui.component.CashIcon
import com.northpay.core.ui.component.ErrorText
import com.northpay.core.ui.component.Lifecycle
import com.northpay.core.ui.component.label
import com.northpay.core.ui.component.lifecycle
import com.northpay.core.ui.component.methodIcon
import com.northpay.core.ui.component.methodLabel
import com.northpay.core.ui.component.text
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

@Composable
fun TransactionsRoute(onOpen: (String) -> Unit, viewModel: TransactionsViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    TransactionsScreen(state, viewModel::onEvent, onOpen)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TransactionsScreen(state: TransactionsUiState, onEvent: (TransactionsEvent) -> Unit, onOpen: (String) -> Unit) {
    val wide = isExpandedWidth()
    Column(Modifier.fillMaxSize().background(NpColors.Surface)) {
        NpTopBar(stringResource(R.string.txn_title)) {
            NpTextButton(stringResource(R.string.txn_close_batch), { onEvent(TransactionsEvent.OpenEod) })
        }
        PullToRefreshBox(isRefreshing = state.loading && state.groups.isNotEmpty(), onRefresh = { onEvent(TransactionsEvent.Refresh) }, modifier = Modifier.fillMaxSize()) {
            LazyColumn(
                Modifier.fillMaxSize().let { if (wide) it.padding(horizontal = 0.dp) else it },
                contentPadding = PaddingValues(bottom = NpSpacing.xl),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                item(key = "summary") { SummaryStrip(state.summary, Modifier.widthIn(max = 840.dp)) }
                item(key = "search") {
                    Column(Modifier.widthIn(max = 840.dp).fillMaxWidth()) {
                        NpSearchField(state.query, { onEvent(TransactionsEvent.Query(it)) }, stringResource(R.string.txn_search), Modifier.padding(horizontal = NpSpacing.screen, vertical = NpSpacing.xs))
                        NpChipRow(Modifier.padding(bottom = NpSpacing.xs)) {
                            HistoryFilter.entries.forEach { f ->
                                NpChip(f.label(), selected = state.filter == f, onClick = { onEvent(TransactionsEvent.Filter(f)) })
                            }
                        }
                        HorizontalHairline()
                    }
                }
                state.error?.let { e ->
                    item(key = "error") { ErrorText(e.text(), Modifier.widthIn(max = 840.dp).fillMaxWidth().padding(NpSpacing.screen)) }
                }
                when {
                    state.loading && state.groups.isEmpty() -> item(key = "loading") {
                        Box(Modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = NpColors.Cobalt) }
                    }
                    state.isEmpty -> item(key = "empty") { EmptyState() }
                }
                state.groups.forEach { group ->
                    item(key = "h_${group.date}") {
                        NpSectionHeader(dateLabel(group.date, state.today), Modifier.widthIn(max = 840.dp).background(NpColors.SurfaceSecondary)) {
                            Text(bdt(group.entries.sumOf { if (it is HistoryEntry.Remote && it.txn.type == TxnType.REFUND) -it.amountPoisha else it.amountPoisha }), style = NpType.Caption, color = NpColors.InkSecondary)
                        }
                    }
                    items(group.entries, key = { it.id }) { entry -> HistoryRow(entry, onClick = { onOpen(entry.id) }, modifier = Modifier.widthIn(max = 840.dp)) }
                }
                if (state.canLoadMore && state.groups.isNotEmpty()) {
                    item(key = "more") {
                        NpButton(stringResource(R.string.txn_load_more), { onEvent(TransactionsEvent.LoadMore) }, Modifier.widthIn(max = 840.dp).padding(NpSpacing.screen), style = NpButtonStyle.Outline, loading = state.loadingMore)
                    }
                }
            }
        }
    }
    state.eod?.let { EodDialog(it, onEvent) }
}

@Composable
private fun HistoryFilter.label() = stringResource(
    when (this) {
        HistoryFilter.ALL -> R.string.txn_filter_all
        HistoryFilter.VISA -> R.string.txn_filter_visa
        HistoryFilter.MASTERCARD -> R.string.txn_filter_mastercard
        HistoryFilter.TAKAPAY -> R.string.txn_filter_takapay
        HistoryFilter.UNIONPAY -> R.string.txn_filter_unionpay
        HistoryFilter.WALLETS -> R.string.txn_filter_wallets
        HistoryFilter.QR -> R.string.txn_filter_qr
        HistoryFilter.CASH -> R.string.txn_filter_cash
        HistoryFilter.REFUNDS -> R.string.txn_filter_refunds
    },
)

@Composable
internal fun dateLabel(date: LocalDate, today: LocalDate): String = when (date) {
    today -> stringResource(R.string.txn_today)
    today.minusDays(1) -> stringResource(R.string.txn_yesterday)
    else -> localDigits(DateTimeFormatter.ofPattern("EEE, d MMM yyyy", Locale.forLanguageTag(LocalAppLanguage.current.tag)).format(date))
}

@Composable
private fun SummaryStrip(summary: SalesSummary, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth().padding(NpSpacing.screen)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(stringResource(R.string.txn_today_sales), style = NpType.Caption, color = NpColors.InkSecondary)
                Text(bdt(summary.todaySalesPoisha), style = NpType.AmountLarge)
            }
            VerticalHairline(Modifier.height(44.dp))
            Column(Modifier.padding(start = NpSpacing.md).widthIn(min = 96.dp)) {
                Text(stringResource(R.string.txn_count), style = NpType.Caption, color = NpColors.InkSecondary)
                Text(localDigits(summary.todayCount.toString()), style = NpType.AmountLarge)
            }
        }
        Spacer(Modifier.height(NpSpacing.sm))
        NpPill(
            if (summary.pendingSettlementPoisha > 0) stringResource(R.string.txn_next_settlement, bdt(summary.pendingSettlementPoisha)) else stringResource(R.string.txn_all_settled),
            icon = Icons.Outlined.CalendarToday,
        )
    }
}

@Composable
private fun HistoryRow(entry: HistoryEntry, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val time = localDigits(DhakaTime.time(entry.at))
    when (entry) {
        is HistoryEntry.Remote -> {
            val t = entry.txn
            val refund = t.type == TxnType.REFUND
            val lc = t.lifecycle()
            NpListRow(
                title = t.methodLabel(),
                subtitle = time,
                modifier = modifier,
                leading = { NpIconTile(t.methodIcon()) },
                trailing = {
                    Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            (if (refund) "−" else "") + bdt(t.amountPoisha),
                            style = NpType.Amount,
                            color = when (lc) {
                                Lifecycle.DECLINED, Lifecycle.FAILED, Lifecycle.VOIDED -> NpColors.InkDisabled
                                else -> NpColors.Ink
                            },
                        )
                        NpStatusBadge(lc.label(), lc.tone)
                    }
                },
                onClick = onClick,
            )
        }
        is HistoryEntry.Cash -> CashRow(entry.sale, time, onClick, modifier)
    }
}

@Composable
private fun CashRow(sale: CashSale, time: String, onClick: () -> Unit, modifier: Modifier) {
    NpListRow(
        title = stringResource(com.northpay.core.ui.R.string.method_cash),
        subtitle = time,
        modifier = modifier,
        leading = { NpIconTile(CashIcon) },
        trailing = {
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(bdt(sale.amountPoisha), style = NpType.Amount, color = if (sale.refunded) NpColors.InkDisabled else NpColors.Ink)
                if (sale.refunded) NpStatusBadge(Lifecycle.REFUNDED.label(), NpTone.Neutral) else NpStatusBadge(Lifecycle.CASH.label(), NpTone.Success)
            }
        },
        onClick = onClick,
    )
}

@Composable
private fun EmptyState() {
    Column(Modifier.fillMaxWidth().padding(48.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        NpIconTile(Icons.AutoMirrored.Outlined.ReceiptLong, size = 56.dp, tint = NpColors.InkSecondary)
        Spacer(Modifier.height(NpSpacing.md))
        Text(stringResource(R.string.txn_empty), style = NpType.Body, color = NpColors.InkSecondary, textAlign = TextAlign.Center)
    }
}

@Composable
private fun EodDialog(eod: EodUiState, onEvent: (TransactionsEvent) -> Unit) {
    AlertDialog(
        onDismissRequest = { if (!eod.closing) onEvent(TransactionsEvent.DismissEod) },
        containerColor = NpColors.Surface,
        shape = RoundedCornerShape(12.dp),
        title = {
            Text(stringResource(R.string.eod_title, localDigits((eod.closed?.closed ?: eod.batch)?.batchNumber?.toString() ?: "–")), style = NpType.Section)
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(NpSpacing.xs)) {
                val b = eod.closed?.closed ?: eod.batch
                when {
                    eod.loading -> Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = NpColors.Cobalt) }
                    b != null -> {
                        EodLine(stringResource(R.string.eod_sales), b.sales)
                        EodLine(stringResource(R.string.eod_refunds), b.refunds)
                        EodLine(stringResource(R.string.eod_voids), b.voids)
                        HorizontalHairline()
                        Row(Modifier.fillMaxWidth()) {
                            Text(stringResource(R.string.eod_net), Modifier.weight(1f), style = NpType.BodyStrong)
                            Text(bdt(b.netAmountPoisha), style = NpType.Amount)
                        }
                    }
                }
                Row(Modifier.fillMaxWidth()) {
                    Text(stringResource(R.string.eod_cash), Modifier.weight(1f), style = NpType.BodySmall, color = NpColors.InkSecondary)
                    Text(stringResource(R.string.eod_count_amount, localDigits(eod.cashTodayCount.toString()), bdt(eod.cashTodayPoisha)), style = NpType.BodySmall, color = NpColors.InkSecondary)
                }
                eod.closed?.let {
                    NpStatusBadge(stringResource(R.string.eod_closed, localDigits(it.closed.batchNumber.toString()), localDigits(it.nextBatchNumber.toString())), NpTone.Success, dot = false)
                }
                eod.error?.let { ErrorText(it.text()) }
            }
        },
        confirmButton = {
            if (eod.closed == null) {
                NpButton(stringResource(R.string.eod_close), { onEvent(TransactionsEvent.CloseBatch) }, fillWidth = false, enabled = eod.batch != null, loading = eod.closing)
            } else {
                NpButton(stringResource(com.northpay.core.ui.R.string.action_done), { onEvent(TransactionsEvent.DismissEod) }, fillWidth = false)
            }
        },
        dismissButton = {
            if (eod.closed == null) NpTextButton(stringResource(com.northpay.core.ui.R.string.action_cancel), { onEvent(TransactionsEvent.DismissEod) }, enabled = !eod.closing)
        },
    )
}

@Composable
private fun EodLine(label: String, ca: CountAmount) {
    Row(Modifier.fillMaxWidth()) {
        Text(label, Modifier.weight(1f), style = NpType.Body)
        Text(stringResource(R.string.eod_count_amount, localDigits(ca.count.toString()), bdt(ca.amountPoisha)), style = NpType.Amount)
    }
}

@NpPreviews
@Composable
private fun TransactionsPreview() = NorthPayTheme {
    val today = LocalDate.now(DhakaTime.ZONE)
    val entries = PreviewData.entries(today)
    TransactionsScreen(
        TransactionsUiState(
            today = today,
            summary = SalesSummary(todaySalesPoisha = 1_245_000, todayCount = 18, pendingSettlementPoisha = 980_000),
            groups = History.group(entries, HistoryFilter.ALL, ""),
            loading = false,
            canLoadMore = true,
        ),
        onEvent = {},
        onOpen = {},
    )
}

@NpPreviews
@Composable
private fun TransactionsEmptyPreview() = NorthPayTheme {
    TransactionsScreen(TransactionsUiState(loading = false), onEvent = {}, onOpen = {})
}
