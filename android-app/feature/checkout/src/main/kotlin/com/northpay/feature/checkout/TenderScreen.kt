package com.northpay.feature.checkout

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Contactless
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.Payments
import androidx.compose.material.icons.outlined.QrCode2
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
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.northpay.core.commerce.TenderMethod
import com.northpay.core.commerce.TenderPayment
import com.northpay.core.common.money.BdtFormatter
import com.northpay.core.designsystem.component.AmountDisplay
import com.northpay.core.designsystem.component.HorizontalHairline
import com.northpay.core.designsystem.component.NpBrandBadge
import com.northpay.core.designsystem.component.NpCard
import com.northpay.core.designsystem.component.NpIconTile
import com.northpay.core.designsystem.component.NpListRow
import com.northpay.core.designsystem.component.NpNavIcon
import com.northpay.core.designsystem.component.NpSectionHeader
import com.northpay.core.designsystem.component.NpStatusBadge
import com.northpay.core.designsystem.component.NpTextButton
import com.northpay.core.designsystem.component.NpTextField
import com.northpay.core.designsystem.component.NpTone
import com.northpay.core.designsystem.component.NpTopBar
import com.northpay.core.designsystem.component.bdt
import com.northpay.core.designsystem.preview.NpPreviews
import com.northpay.core.designsystem.theme.NorthPayTheme
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpSpacing
import com.northpay.core.designsystem.theme.NpType
import com.northpay.core.nfc.kernel.ReaderAvailability
import com.northpay.core.ui.R as UiR

@Composable
fun TenderRoute(onBack: () -> Unit, onTapToPay: () -> Unit, onBanglaQr: () -> Unit, onCash: () -> Unit, viewModel: TenderViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { viewModel.refreshReader() }
    androidx.activity.compose.BackHandler { viewModel.back(); onBack() }
    TenderScreen(
        state,
        onBack = { viewModel.back(); onBack() },
        onTapToPay = onTapToPay, onBanglaQr = onBanglaQr, onCash = onCash,
        onSplit = viewModel::split, onClearSplit = viewModel::clearSplit,
    )
}

@Composable
fun TenderScreen(
    state: TenderUiState,
    onBack: () -> Unit,
    onTapToPay: () -> Unit,
    onBanglaQr: () -> Unit,
    onCash: () -> Unit,
    onSplit: (Long) -> Boolean,
    onClearSplit: () -> Unit,
) {
    var splitOpen by rememberSaveable { mutableStateOf(false) }
    var linkInfo by rememberSaveable { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().background(NpColors.Surface)) {
        NpTopBar(
            title = stringResource(R.string.tender_title),
            navigation = NpNavIcon.Back,
            onNavigate = onBack,
            actions = { NpTextButton(stringResource(R.string.tender_split), { splitOpen = true }, enabled = state.remainingPoisha > 1) },
        )
        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = NpSpacing.screen).widthIn(max = 640.dp).align(Alignment.CenterHorizontally),
        ) {
            // Header: what is due now
            Column(Modifier.fillMaxWidth().padding(vertical = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(stringResource(if (state.isSplitPortion) R.string.tender_charging_now else R.string.tender_total_due), style = NpType.BodySmall, color = NpColors.InkSecondary)
                AmountDisplay(state.chargePoisha)
                if (state.paidPoisha > 0 || state.isSplitPortion) {
                    Spacer(Modifier.height(4.dp))
                    Text(stringResource(R.string.tender_paid_of, bdt(state.paidPoisha), bdt(state.totalPoisha)), style = NpType.BodySmall.copy(fontFeatureSettings = "tnum"), color = NpColors.InkSecondary)
                }
                if (state.isSplitPortion) NpTextButton(stringResource(R.string.tender_split_reset), onClearSplit)
            }

            TapHeroCard(state.reader, enabled = state.canTender, onClick = onTapToPay)
            Spacer(Modifier.height(8.dp))
            NpSectionHeader(stringResource(R.string.tender_other), Modifier.padding(horizontal = 0.dp))
            NpCard(padding = 0.dp) {
                NpListRow(
                    title = stringResource(R.string.tender_qr_title),
                    subtitle = stringResource(R.string.tender_qr_subtitle),
                    leading = { NpIconTile(Icons.Outlined.QrCode2) },
                    trailing = { NpStatusBadge(stringResource(R.string.tender_instant), NpTone.Success) },
                    onClick = onBanglaQr, enabled = state.canTender, chevron = true,
                )
                NpListRow(
                    title = stringResource(R.string.tender_cash_title),
                    subtitle = stringResource(R.string.tender_cash_subtitle),
                    leading = { NpIconTile(Icons.Outlined.Payments) },
                    onClick = onCash, enabled = state.canTender, chevron = true,
                )
                NpListRow(
                    title = stringResource(R.string.tender_link_title),
                    subtitle = stringResource(R.string.tender_link_subtitle),
                    leading = { NpIconTile(Icons.Outlined.Link, tint = NpColors.InkDisabled) },
                    trailing = { NpStatusBadge(stringResource(R.string.tender_link_unavailable), NpTone.Neutral, dot = false) },
                    onClick = { linkInfo = true }, divider = false,
                )
            }

            if (state.payments.isNotEmpty()) {
                NpSectionHeader(stringResource(R.string.tender_payments_taken), Modifier.padding(top = 8.dp))
                NpCard(padding = 0.dp) {
                    state.payments.forEachIndexed { i, p ->
                        NpListRow(
                            title = p.label,
                            leading = { Icon(Icons.Filled.CheckCircle, null, tint = NpColors.Emerald) },
                            trailing = { Text(bdt(p.amountPoisha), style = NpType.Amount) },
                            divider = i < state.payments.lastIndex,
                        )
                    }
                }
            }
            Spacer(Modifier.height(24.dp))
        }
    }

    if (splitOpen) SplitDialog(state.remainingPoisha, onDismiss = { splitOpen = false }) { portion -> if (onSplit(portion)) splitOpen = false }
    if (linkInfo) {
        AlertDialog(
            onDismissRequest = { linkInfo = false },
            containerColor = NpColors.Surface,
            shape = RoundedCornerShape(12.dp),
            title = { Text(stringResource(R.string.tender_link_title), style = NpType.Section) },
            text = { Text(stringResource(R.string.tender_link_explain), style = NpType.Body) },
            confirmButton = { NpTextButton(stringResource(UiR.string.action_close), { linkInfo = false }) },
        )
    }
}

/** The big "Tap to Pay on Phone" card: contactless mark, scheme word marks, reader status. */
@Composable
private fun TapHeroCard(reader: ReaderAvailability, enabled: Boolean, onClick: () -> Unit) {
    NpCard(onClick = if (enabled) onClick else null, modifier = Modifier.fillMaxWidth(), padding = 20.dp) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(56.dp).clip(CircleShape).background(NpColors.Cobalt), contentAlignment = Alignment.Center) {
                Icon(Icons.Filled.Contactless, null, Modifier.size(32.dp), tint = NpColors.Surface)
            }
            Spacer(Modifier.size(16.dp))
            Column(Modifier.weight(1f)) {
                Text(stringResource(R.string.tender_tap_title), style = NpType.Section)
                Text(stringResource(R.string.tender_tap_subtitle), style = NpType.BodySmall, color = NpColors.InkSecondary)
            }
        }
        Spacer(Modifier.height(16.dp))
        @OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf("VISA", "Mastercard", "TakaPay", "UnionPay", "G Pay", "Apple Pay", "Samsung Pay").forEach { NpBrandBadge(it) }
        }
        val note = when (reader) {
            ReaderAvailability.NFC_DISABLED -> R.string.tender_nfc_off
            ReaderAvailability.SIMULATED_ONLY, ReaderAvailability.NFC_UNSUPPORTED -> R.string.tender_nfc_simulated
            ReaderAvailability.READY -> null
        }
        if (note != null) {
            Spacer(Modifier.height(12.dp))
            HorizontalHairline()
            Spacer(Modifier.height(12.dp))
            Text(stringResource(note), style = NpType.BodySmall, color = if (reader == ReaderAvailability.NFC_DISABLED) NpColors.Amber else NpColors.InkSecondary)
        }
    }
}

@Composable
private fun SplitDialog(remaining: Long, onDismiss: () -> Unit, onApply: (Long) -> Unit) {
    var text by rememberSaveable { mutableStateOf("") }
    val portion = runCatching { BdtFormatter.parse(text).value }.getOrNull()
    val valid = portion != null && portion in 1 until remaining
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = NpColors.Surface,
        shape = RoundedCornerShape(12.dp),
        title = { Text(stringResource(R.string.tender_split_title), style = NpType.Section) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(stringResource(R.string.tender_split_hint), style = NpType.BodySmall, color = NpColors.InkSecondary)
                NpTextField(
                    text, { text = it.filter { c -> c.isDigit() || c == '.' || c in '০'..'৯' }.take(12) },
                    label = stringResource(R.string.tender_split_amount), prefix = "৳ ", keyboardType = KeyboardType.Decimal,
                    isError = text.isNotEmpty() && !valid,
                    supporting = if (text.isNotEmpty() && !valid) stringResource(R.string.tender_split_invalid, bdt(remaining)) else null,
                    tabular = true,
                )
            }
        },
        confirmButton = { NpTextButton(stringResource(R.string.tender_split_apply), { portion?.let(onApply) }, enabled = valid) },
        dismissButton = { NpTextButton(stringResource(UiR.string.action_cancel), onDismiss, color = NpColors.InkSecondary) },
    )
}

@NpPreviews
@Composable
private fun TenderPreview() = NorthPayTheme {
    TenderScreen(TenderUiState(125_000, 0, 125_000, 125_000), {}, {}, {}, {}, { true }, {})
}

@NpPreviews
@Composable
private fun TenderSplitPreview() = NorthPayTheme {
    TenderScreen(
        TenderUiState(125_000, 50_000, 75_000, 75_000, listOf(TenderPayment(TenderMethod.CASH, 50_000, "c", "Cash")), ReaderAvailability.NFC_DISABLED),
        {}, {}, {}, {}, { true }, {},
    )
}
