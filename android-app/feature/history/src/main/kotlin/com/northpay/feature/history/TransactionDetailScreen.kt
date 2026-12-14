package com.northpay.feature.history

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.northpay.core.common.money.BdtFormatter
import com.northpay.core.common.time.DhakaTime
import com.northpay.core.data.CashSale
import com.northpay.core.designsystem.component.NpButton
import com.northpay.core.designsystem.component.NpButtonStyle
import com.northpay.core.designsystem.component.NpChip
import com.northpay.core.designsystem.component.NpNavIcon
import com.northpay.core.designsystem.component.NpStatusBadge
import com.northpay.core.designsystem.component.NpTextButton
import com.northpay.core.designsystem.component.NpTextField
import com.northpay.core.designsystem.component.NpTone
import com.northpay.core.designsystem.component.NpTopBar
import com.northpay.core.designsystem.component.bdt
import com.northpay.core.designsystem.component.localDigits
import com.northpay.core.designsystem.preview.NpPreviews
import com.northpay.core.designsystem.theme.LocalAppLanguage
import com.northpay.core.designsystem.theme.NorthPayTheme
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpSpacing
import com.northpay.core.designsystem.theme.NpType
import com.northpay.core.model.CvmMethod
import com.northpay.core.model.PaymentRail
import com.northpay.core.model.ReceiptChannel
import com.northpay.core.model.TransactionDto
import com.northpay.core.model.TxnState
import com.northpay.core.model.TxnType
import com.northpay.core.ui.component.ErrorText
import com.northpay.core.ui.component.Lifecycle
import com.northpay.core.ui.component.declineMessage
import com.northpay.core.ui.component.label
import com.northpay.core.ui.component.lifecycle
import com.northpay.core.ui.component.methodLabel
import com.northpay.core.ui.component.text
import java.time.Instant
import java.time.LocalDate
import com.northpay.core.ui.R as UiR

@Composable
fun TransactionDetailRoute(id: String, onBack: () -> Unit, viewModel: TransactionDetailViewModel = hiltViewModel(key = "txn_$id")) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val locale = LocalAppLanguage.current.tag
    TransactionDetailScreen(
        state = state,
        onBack = onBack,
        onVoid = viewModel::void,
        onRefund = viewModel::refund,
        onResend = { channel, to -> viewModel.resend(channel, to, locale) },
        onRetryLoad = viewModel::load,
        onClearNotice = viewModel::clearNotice,
    )
}

private enum class Dialog { VOID, REFUND, RESEND }

@Composable
fun TransactionDetailScreen(
    state: TransactionDetailUiState,
    onBack: () -> Unit,
    onVoid: () -> Unit,
    onRefund: (Long) -> Unit,
    onResend: (ReceiptChannel, String) -> Unit,
    onRetryLoad: () -> Unit = {},
    onClearNotice: () -> Unit = {},
) {
    var dialog by rememberSaveable { mutableStateOf<Dialog?>(null) }
    Column(Modifier.fillMaxSize().background(NpColors.SurfaceSecondary)) {
        NpTopBar(stringResource(R.string.txn_detail_title), navigation = NpNavIcon.Back, onNavigate = onBack)
        Column(
            Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(NpSpacing.screen),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            when {
                state.loading -> Box(Modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = NpColors.Cobalt) }
                state.txn != null -> ReceiptPaper(Modifier.widthIn(max = 480.dp)) { TxnPaper(state.txn, state) }
                state.cash != null -> ReceiptPaper(Modifier.widthIn(max = 480.dp)) { CashPaper(state.cash, state) }
                else -> NpButton(stringResource(UiR.string.action_retry), onRetryLoad, style = NpButtonStyle.Outline, fillWidth = false)
            }
            state.notice?.let {
                Spacer(Modifier.height(NpSpacing.md))
                NpStatusBadge(
                    stringResource(
                        when (it) {
                            DetailNotice.VOIDED -> R.string.txn_done_void
                            DetailNotice.REFUNDED -> R.string.txn_done_refund
                            DetailNotice.SENT -> R.string.txn_sent
                        },
                    ),
                    NpTone.Success,
                )
            }
            state.error?.let {
                Spacer(Modifier.height(NpSpacing.md))
                ErrorText(it.text(), Modifier.widthIn(max = 480.dp).fillMaxWidth())
            }
            if (state.cash != null) {
                Spacer(Modifier.height(NpSpacing.sm))
                Text(stringResource(R.string.txn_cash_note), style = NpType.Caption, color = NpColors.InkSecondary, textAlign = TextAlign.Center)
            }
        }
        if (state.canVoid || state.canRefund || state.canResend) {
            Column(
                Modifier.fillMaxWidth().background(NpColors.Surface).navigationBarsPadding().padding(NpSpacing.screen),
                verticalArrangement = Arrangement.spacedBy(NpSpacing.xs),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                val m = Modifier.widthIn(max = 480.dp)
                if (state.canRefund) NpButton(stringResource(R.string.txn_issue_refund), { onClearNotice(); dialog = Dialog.REFUND }, m, style = NpButtonStyle.Secondary, loading = state.busy == DetailAction.REFUND)
                if (state.canVoid) NpButton(stringResource(R.string.txn_void), { onClearNotice(); dialog = Dialog.VOID }, m, style = NpButtonStyle.Outline, loading = state.busy == DetailAction.VOID)
                if (state.canResend) NpButton(stringResource(R.string.txn_resend), { onClearNotice(); dialog = Dialog.RESEND }, m, style = NpButtonStyle.Outline, icon = Icons.AutoMirrored.Outlined.Send, loading = state.busy == DetailAction.RESEND)
            }
        }
    }
    when (dialog) {
        Dialog.VOID -> ConfirmVoidDialog(bdt(state.txn?.amountPoisha ?: 0), onDismiss = { dialog = null }, onConfirm = { dialog = null; onVoid() })
        Dialog.REFUND -> RefundDialog(state.refundablePoisha, onDismiss = { dialog = null }, onConfirm = { dialog = null; onRefund(it) })
        Dialog.RESEND -> ResendDialog(onDismiss = { dialog = null }, onSend = { c, to -> dialog = null; onResend(c, to) })
        null -> Unit
    }
}

/** White receipt paper with a torn (zig-zag) bottom edge, sitting on the gray page. */
@Composable
private fun ReceiptPaper(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Column(
        modifier
            .fillMaxWidth()
            .drawBehind {
                val tooth = 8.dp.toPx()
                val bottom = size.height - tooth
                drawRect(NpColors.Surface, size = size.copy(height = bottom))
                val path = Path().apply {
                    moveTo(0f, bottom)
                    var x = 0f
                    while (x < size.width) {
                        lineTo(x + tooth / 2, bottom + tooth)
                        lineTo((x + tooth).coerceAtMost(size.width), bottom)
                        x += tooth
                    }
                    lineTo(size.width, bottom - 1)
                    lineTo(0f, bottom - 1)
                    close()
                }
                drawPath(path, NpColors.Surface)
                drawLine(NpColors.Hairline, Offset(0f, 0f), Offset(size.width, 0f), 1.dp.toPx())
            }
            .padding(start = NpSpacing.lg, end = NpSpacing.lg, top = NpSpacing.lg, bottom = NpSpacing.lg + 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) { content() }
}

@Composable
private fun PaperHeader(merchant: String, total: Long, at: Instant, badge: @Composable () -> Unit) {
    Text(merchant.ifBlank { "NorthPay" }, style = NpType.BodyStrong, textAlign = TextAlign.Center)
    Text(localDigits(DhakaTime.display(at)), style = NpType.Caption, color = NpColors.InkSecondary)
    Spacer(Modifier.height(NpSpacing.md))
    Text(bdt(total), style = NpType.DisplayAmountCompact)
    Spacer(Modifier.height(NpSpacing.xs))
    badge()
    Spacer(Modifier.height(NpSpacing.md))
    DashedRule()
}

@Composable
private fun DashedRule() {
    Box(
        Modifier.fillMaxWidth().height(1.dp).drawBehind {
            val dash = 4.dp.toPx()
            var x = 0f
            while (x < size.width) {
                drawLine(NpColors.Hairline, Offset(x, 0f), Offset((x + dash).coerceAtMost(size.width), 0f), 1.dp.toPx())
                x += dash * 2
            }
        },
    )
}

@Composable
private fun PaperLine(label: String, value: String?, mono: Boolean = false) {
    if (value.isNullOrBlank()) return
    Row(Modifier.fillMaxWidth().padding(vertical = 5.dp), verticalAlignment = Alignment.Top) {
        Text(label, Modifier.weight(1f), style = NpType.BodySmall, color = NpColors.InkSecondary)
        Text(value, style = if (mono) NpType.Mono else NpType.BodySmall, textAlign = TextAlign.End, fontFamily = if (mono) FontFamily.Monospace else null)
    }
}

@Composable
private fun TxnPaper(t: TransactionDto, state: TransactionDetailUiState) {
    val lc = t.lifecycle()
    val at = HistoryEntry.Remote(t).at
    PaperHeader(state.merchantName, t.amountPoisha, at) { NpStatusBadge(lc.label(), lc.tone) }
    if (lc == Lifecycle.DECLINED) {
        Spacer(Modifier.height(NpSpacing.sm))
        Text(declineMessage(t.responseCode), style = NpType.BodySmall, color = NpColors.Crimson, textAlign = TextAlign.Center)
    }
    Spacer(Modifier.height(NpSpacing.sm))
    PaperLine(stringResource(R.string.paper_type), stringResource(if (t.type == TxnType.REFUND) R.string.paper_refund else R.string.paper_sale))
    PaperLine(stringResource(R.string.paper_method), t.methodLabel())
    if (t.rail == PaymentRail.CONTACTLESS) {
        PaperLine(stringResource(R.string.paper_card), t.maskedPan, mono = true)
        PaperLine(stringResource(R.string.paper_app_label), t.applicationLabel)
        PaperLine(stringResource(R.string.paper_aid), t.aid, mono = true)
        PaperLine(stringResource(R.string.paper_tvr), t.tvr, mono = true)
        PaperLine(stringResource(R.string.paper_cvm), t.cvm?.let { cvmLabel(it) })
    } else {
        PaperLine(stringResource(R.string.paper_payer), t.qrPayerInstitution)
        PaperLine(stringResource(R.string.paper_reference), t.qrReference, mono = true)
    }
    PaperLine(stringResource(R.string.paper_rrn), t.rrn, mono = true)
    PaperLine(stringResource(R.string.paper_auth), t.authCode, mono = true)
    PaperLine(stringResource(R.string.paper_stan), t.stan, mono = true)
    PaperLine(stringResource(R.string.paper_response), t.responseCode, mono = true)
    PaperLine(stringResource(R.string.paper_batch), t.batchNumber?.let { localDigits(it.toString()) })
    PaperLine(stringResource(UiR.string.label_tid), state.tid.ifBlank { null }, mono = true)
    PaperLine(stringResource(UiR.string.label_mid), state.mid.ifBlank { null }, mono = true)
    Spacer(Modifier.height(NpSpacing.xs))
    DashedRule()
    Spacer(Modifier.height(NpSpacing.xs))
    if (t.refundedAmountPoisha > 0) PaperLine(stringResource(R.string.paper_refunded), "−" + bdt(t.refundedAmountPoisha))
    Row(Modifier.fillMaxWidth().padding(top = 4.dp)) {
        Text(stringResource(R.string.paper_total), Modifier.weight(1f), style = NpType.BodyStrong)
        Text(bdt(t.amountPoisha), style = NpType.Amount)
    }
}

@Composable
private fun CashPaper(sale: CashSale, state: TransactionDetailUiState) {
    PaperHeader(state.merchantName, sale.amountPoisha, Instant.ofEpochMilli(sale.atEpochMs)) {
        if (sale.refunded) NpStatusBadge(Lifecycle.REFUNDED.label(), NpTone.Neutral) else NpStatusBadge(Lifecycle.CASH.label(), NpTone.Success)
    }
    Spacer(Modifier.height(NpSpacing.sm))
    PaperLine(stringResource(R.string.paper_method), stringResource(UiR.string.method_cash))
    PaperLine(stringResource(R.string.paper_tendered), bdt(sale.tenderedPoisha))
    PaperLine(stringResource(R.string.paper_change), bdt(sale.changePoisha))
    PaperLine(stringResource(R.string.paper_reference), sale.id.removePrefix(TransactionDetailViewModel.CASH_PREFIX).take(10).uppercase(), mono = true)
    PaperLine(stringResource(UiR.string.label_tid), state.tid.ifBlank { null }, mono = true)
    Spacer(Modifier.height(NpSpacing.xs))
    DashedRule()
    Row(Modifier.fillMaxWidth().padding(top = 8.dp)) {
        Text(stringResource(R.string.paper_total), Modifier.weight(1f), style = NpType.BodyStrong)
        Text(bdt(sale.amountPoisha), style = NpType.Amount)
    }
}

private fun cvmLabel(cvm: CvmMethod) = when (cvm) {
    CvmMethod.NO_CVM -> "No CVM"
    CvmMethod.ONLINE_PIN -> "PIN"
    CvmMethod.CDCVM -> "Device (CDCVM)"
    CvmMethod.SIGNATURE -> "Signature"
}

@Composable
private fun ConfirmVoidDialog(amount: String, onDismiss: () -> Unit, onConfirm: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = NpColors.Surface,
        shape = RoundedCornerShape(12.dp),
        title = { Text(stringResource(R.string.txn_void_confirm_title), style = NpType.Section) },
        text = { Text(stringResource(R.string.txn_void_confirm_body, amount), style = NpType.Body) },
        confirmButton = { NpButton(stringResource(R.string.txn_void), onConfirm, style = NpButtonStyle.Danger, fillWidth = false) },
        dismissButton = { NpTextButton(stringResource(UiR.string.action_cancel), onDismiss) },
    )
}

@Composable
private fun RefundDialog(maxPoisha: Long, onDismiss: () -> Unit, onConfirm: (Long) -> Unit) {
    var text by rememberSaveable { mutableStateOf(BdtFormatter.toDecimalString(com.northpay.core.common.money.Poisha(maxPoisha))) }
    val amount = runCatching { BdtFormatter.parse(text).value }.getOrNull()
    val valid = amount != null && amount in 1..maxPoisha
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = NpColors.Surface,
        shape = RoundedCornerShape(12.dp),
        title = { Text(stringResource(R.string.txn_refund_title), style = NpType.Section) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(NpSpacing.xs)) {
                Text(stringResource(R.string.txn_refund_body, bdt(maxPoisha)), style = NpType.Body)
                NpTextField(
                    text,
                    { text = it.take(14) },
                    label = stringResource(R.string.txn_refund_amount),
                    prefix = "৳ ",
                    keyboardType = KeyboardType.Decimal,
                    isError = !valid && text.isNotEmpty(),
                    supporting = if (!valid && text.isNotEmpty()) stringResource(R.string.txn_refund_invalid, bdt(maxPoisha)) else null,
                    tabular = true,
                )
            }
        },
        confirmButton = {
            NpButton(stringResource(R.string.txn_refund_action, bdt(amount ?: 0)), { amount?.let(onConfirm) }, enabled = valid, fillWidth = false)
        },
        dismissButton = { NpTextButton(stringResource(UiR.string.action_cancel), onDismiss) },
    )
}

@Composable
private fun ResendDialog(onDismiss: () -> Unit, onSend: (ReceiptChannel, String) -> Unit) {
    var channel by rememberSaveable { mutableStateOf(ReceiptChannel.SMS) }
    var to by rememberSaveable { mutableStateOf("") }
    val phone = channel != ReceiptChannel.EMAIL
    val valid = if (phone) to.matches(Regex("1[3-9]\\d{8}")) else to.matches(Regex("[^@\\s]+@[^@\\s]+\\.[^@\\s]+"))
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = NpColors.Surface,
        shape = RoundedCornerShape(12.dp),
        title = { Text(stringResource(R.string.txn_resend_title), style = NpType.Section) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(NpSpacing.sm)) {
                Row(horizontalArrangement = Arrangement.spacedBy(NpSpacing.xs)) {
                    listOf(ReceiptChannel.SMS to "SMS", ReceiptChannel.WHATSAPP to "WhatsApp", ReceiptChannel.EMAIL to "Email").forEach { (c, label) ->
                        NpChip(label, selected = channel == c, onClick = { channel = c; to = "" })
                    }
                }
                NpTextField(
                    to,
                    { to = if (phone) it.filter(Char::isDigit).removePrefix("0").take(10) else it.trim().take(120) },
                    label = stringResource(R.string.txn_resend_to),
                    prefix = if (phone) "+880 " else null,
                    keyboardType = if (phone) KeyboardType.Phone else KeyboardType.Email,
                    tabular = phone,
                )
            }
        },
        confirmButton = {
            NpButton(stringResource(R.string.txn_resend), { onSend(channel, if (phone) "+880$to" else to) }, enabled = valid, fillWidth = false)
        },
        dismissButton = { NpTextButton(stringResource(UiR.string.action_cancel), onDismiss) },
    )
}

@NpPreviews
@Composable
private fun DetailCardPreview() = NorthPayTheme {
    val t = PreviewData.txn("t1", 125_000, LocalDate.now(DhakaTime.ZONE), 14, 32)
    TransactionDetailScreen(
        TransactionDetailUiState(loading = false, txn = t, merchantName = "Dhaka Fresh Mart", mid = "NP0000000000001", tid = "NP000101"),
        onBack = {}, onVoid = {}, onRefund = {}, onResend = { _, _ -> },
    )
}

@NpPreviews
@Composable
private fun DetailDeclinedPreview() = NorthPayTheme {
    val t = PreviewData.txn("t3", 72_000, LocalDate.now(DhakaTime.ZONE), 11, 18, state = TxnState.FAILED, responseCode = "51")
    TransactionDetailScreen(
        TransactionDetailUiState(loading = false, txn = t, merchantName = "Dhaka Fresh Mart", mid = "NP0000000000001", tid = "NP000101"),
        onBack = {}, onVoid = {}, onRefund = {}, onResend = { _, _ -> },
    )
}

@NpPreviews
@Composable
private fun DetailCashPreview() = NorthPayTheme {
    TransactionDetailScreen(
        TransactionDetailUiState(loading = false, cash = CashSale("cash_8f2k1a9c3d", 18_500, 20_000, 1_500, System.currentTimeMillis()), merchantName = "Dhaka Fresh Mart", tid = "NP000101"),
        onBack = {}, onVoid = {}, onRefund = {}, onResend = { _, _ -> },
    )
}
