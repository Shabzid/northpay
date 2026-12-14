package com.northpay.feature.receipts

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.QrCode2
import androidx.compose.material.icons.outlined.Sms
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.northpay.core.commerce.Customer
import com.northpay.core.commerce.TenderMethod
import com.northpay.core.commerce.TenderPayment
import com.northpay.core.common.money.AppLanguage
import com.northpay.core.designsystem.component.HorizontalHairline
import com.northpay.core.designsystem.component.NpButton
import com.northpay.core.designsystem.component.NpCard
import com.northpay.core.designsystem.component.NpIconTile
import com.northpay.core.designsystem.component.NpListRow
import com.northpay.core.designsystem.component.NpTextButton
import com.northpay.core.designsystem.component.NpTextField
import com.northpay.core.designsystem.component.bdt
import com.northpay.core.designsystem.component.formatBdt
import com.northpay.core.designsystem.preview.NpPreviews
import com.northpay.core.designsystem.theme.LocalAppLanguage
import com.northpay.core.designsystem.theme.NorthPayTheme
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpSpacing
import com.northpay.core.designsystem.theme.NpType
import com.northpay.core.model.ReceiptChannel
import com.northpay.core.ui.component.QrCode
import com.northpay.core.ui.component.text
import com.northpay.core.ui.R as UiR

@Composable
fun ReceiptRoute(onNewSale: () -> Unit, viewModel: ReceiptViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val language = LocalAppLanguage.current
    val locale = if (language == AppLanguage.BN) "bn" else "en"
    val context = LocalContext.current
    LaunchedEffect(locale) { viewModel.loadReceiptLink(locale) }
    val newSale = { viewModel.newSale(); onNewSale() }
    BackHandler(onBack = newSale)

    val cash = state.payments.firstOrNull { it.method == TenderMethod.CASH }
    val cashText = cash?.let {
        stringResource(
            R.string.receipt_cash_text, state.merchantName, formatBdt(it.amountPoisha, language),
            formatBdt(it.tenderedPoisha ?: it.amountPoisha, language), formatBdt(it.changePoisha ?: 0, language), it.reference,
        )
    }
    ReceiptScreen(
        state,
        onNewSale = newSale,
        onSend = { channel, to ->
            if (state.isCashOnly && cashText != null) {
                if (ReceiptIntents.share(context, channel, to, cashText)) viewModel.markShared(channel, to)
            } else {
                viewModel.send(channel, to, locale)
            }
        },
    )
}

@Composable
fun ReceiptScreen(state: ReceiptUiState, onNewSale: () -> Unit, onSend: (ReceiptChannel, String) -> Unit) {
    var expanded by rememberSaveable { mutableStateOf<ReceiptChannel?>(null) }
    var showQr by rememberSaveable { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().background(NpColors.Surface)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Spacer(Modifier.weight(1f))
            NpTextButton(stringResource(R.string.receipt_new_sale), onNewSale)
        }
        Column(
            Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = NpSpacing.screen),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Column(Modifier.widthIn(max = 560.dp).fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.size(72.dp).clip(CircleShape).background(NpColors.EmeraldTint), contentAlignment = Alignment.Center) {
                    Icon(Icons.Filled.Check, null, Modifier.size(40.dp), tint = NpColors.Emerald)
                }
                Spacer(Modifier.height(16.dp))
                Text(stringResource(R.string.receipt_paid, bdt(state.totalPoisha)), style = NpType.Title.copy(fontFeatureSettings = "tnum"), textAlign = TextAlign.Center)
                Spacer(Modifier.height(4.dp))
                Text(
                    if (state.payments.size > 1) stringResource(R.string.receipt_split) else state.primary?.label.orEmpty(),
                    style = NpType.Body.copy(fontFeatureSettings = "tnum"), color = NpColors.InkSecondary,
                )
                if (state.changePoisha > 0) {
                    Spacer(Modifier.height(8.dp))
                    Text(stringResource(R.string.receipt_change, bdt(state.changePoisha)), style = NpType.AmountLarge, color = NpColors.Emerald)
                }
                if (state.payments.size > 1) {
                    Spacer(Modifier.height(16.dp))
                    NpCard(Modifier.fillMaxWidth(), padding = 0.dp) {
                        state.payments.forEachIndexed { i, p ->
                            NpListRow(p.label, trailing = { Text(bdt(p.amountPoisha), style = NpType.Amount) }, divider = i < state.payments.lastIndex)
                        }
                    }
                }

                Spacer(Modifier.height(32.dp))
                Text(stringResource(R.string.receipt_question), style = NpType.Section, modifier = Modifier.fillMaxWidth())
                Spacer(Modifier.height(12.dp))
                NpCard(Modifier.fillMaxWidth(), padding = 0.dp) {
                    ChannelRow(ReceiptChannel.WHATSAPP, Icons.AutoMirrored.Outlined.Chat, R.string.receipt_whatsapp, state, expanded, { expanded = it }, onSend)
                    ChannelRow(ReceiptChannel.SMS, Icons.Outlined.Sms, R.string.receipt_sms, state, expanded, { expanded = it }, onSend)
                    ChannelRow(ReceiptChannel.EMAIL, Icons.Outlined.Email, R.string.receipt_email, state, expanded, { expanded = it }, onSend)
                    NpListRow(
                        title = stringResource(R.string.receipt_show_qr),
                        subtitle = if (state.isCashOnly) stringResource(R.string.receipt_qr_unavailable) else null,
                        leading = { NpIconTile(Icons.Outlined.QrCode2) },
                        onClick = { showQr = true }, enabled = state.publicUrl != null, chevron = true, divider = false,
                    )
                }
                state.error?.let {
                    Spacer(Modifier.height(8.dp))
                    Text(stringResource(R.string.receipt_send_failed, it.text()), style = NpType.BodySmall, color = NpColors.Crimson)
                }
                Spacer(Modifier.height(16.dp))
                NpTextButton(stringResource(R.string.receipt_none), onNewSale, color = NpColors.InkSecondary)
                Spacer(Modifier.height(24.dp))
            }
        }
    }

    if (showQr && state.publicUrl != null) {
        AlertDialog(
            onDismissRequest = { showQr = false },
            containerColor = NpColors.Surface,
            shape = RoundedCornerShape(12.dp),
            title = { Text(stringResource(R.string.receipt_show_qr), style = NpType.Section) },
            text = {
                Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
                    QrCode(state.publicUrl, stringResource(R.string.receipt_show_qr), size = 240.dp)
                    Spacer(Modifier.height(8.dp))
                    Text(stringResource(R.string.receipt_qr_hint), style = NpType.BodySmall, color = NpColors.InkSecondary, textAlign = TextAlign.Center)
                }
            },
            confirmButton = { NpTextButton(stringResource(UiR.string.action_done), { showQr = false }) },
        )
    }
}

@Composable
private fun ChannelRow(
    channel: ReceiptChannel,
    icon: ImageVector,
    label: Int,
    state: ReceiptUiState,
    expanded: ReceiptChannel?,
    onExpand: (ReceiptChannel?) -> Unit,
    onSend: (ReceiptChannel, String) -> Unit,
) {
    val sent = state.sentTo[channel]
    val email = channel == ReceiptChannel.EMAIL
    var value by rememberSaveable(channel) {
        mutableStateOf(if (email) state.customer?.email.orEmpty() else state.customer?.mobile?.removePrefix("+880").orEmpty())
    }
    val valid = if (email) value.matches(Regex("[^@\\s]+@[^@\\s]+\\.[^@\\s]+")) else value.matches(Regex("1[3-9]\\d{8}"))
    val destination = if (email) value else "+880$value"
    Column {
        NpListRow(
            title = stringResource(label),
            subtitle = sent?.let { stringResource(R.string.receipt_sent_to, it) },
            leading = { NpIconTile(icon) },
            trailing = if (sent != null) { { Icon(Icons.Filled.CheckCircle, null, tint = NpColors.Emerald) } } else null,
            onClick = { onExpand(if (expanded == channel) null else channel) },
            divider = expanded != channel,
        )
        AnimatedVisibility(expanded == channel) {
            Column(Modifier.padding(horizontal = NpSpacing.screen).padding(bottom = 12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    NpTextField(
                        value,
                        { value = if (email) it.trim().take(120) else it.filter(Char::isDigit).removePrefix("0").removePrefix("880").take(10) },
                        label = stringResource(if (email) R.string.receipt_email_address else R.string.receipt_mobile),
                        prefix = if (email) null else "+880 ",
                        keyboardType = if (email) KeyboardType.Email else KeyboardType.Phone,
                        modifier = Modifier.weight(1f),
                        tabular = !email,
                    )
                    NpButton(stringResource(R.string.receipt_send), { onSend(channel, destination); onExpand(null) }, enabled = valid, loading = state.sending == channel, fillWidth = false)
                }
            }
        }
        if (expanded == channel) HorizontalHairline()
    }
}

@NpPreviews
@Composable
private fun ReceiptPreview() = NorthPayTheme {
    ReceiptScreen(
        ReceiptUiState(125_000, listOf(TenderPayment(TenderMethod.TAP_TO_PAY, 125_000, "t", "Visa •••• 4242")), "Dhaka Fresh Mart", Customer(mobile = "+8801712345678"), publicUrl = "https://r.northpay.bd/x", sentTo = mapOf(ReceiptChannel.SMS to "+8801712345678")),
        {}, { _, _ -> },
    )
}

@NpPreviews
@Composable
private fun ReceiptSplitCashPreview() = NorthPayTheme {
    ReceiptScreen(
        ReceiptUiState(
            125_000,
            listOf(TenderPayment(TenderMethod.CASH, 50_000, "c", "Cash", 100_000, 50_000), TenderPayment(TenderMethod.BANGLA_QR, 75_000, "q", "Bangla QR · bKash")),
            "Dhaka Fresh Mart",
        ),
        {}, { _, _ -> },
    )
}
