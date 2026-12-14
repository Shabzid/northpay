package com.northpay.feature.pos

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.TimerOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.northpay.core.designsystem.component.AmountDisplay
import com.northpay.core.designsystem.component.HorizontalHairline
import com.northpay.core.designsystem.component.NpButton
import com.northpay.core.designsystem.component.NpButtonStyle
import com.northpay.core.designsystem.component.NpCard
import com.northpay.core.designsystem.component.NpNavIcon
import com.northpay.core.designsystem.component.NpStatusBadge
import com.northpay.core.designsystem.component.NpTone
import com.northpay.core.designsystem.component.NpTopBar
import com.northpay.core.designsystem.component.localDigits
import com.northpay.core.designsystem.preview.NpPreviews
import com.northpay.core.designsystem.theme.NorthPayTheme
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpSpacing
import com.northpay.core.designsystem.theme.NpType
import com.northpay.core.ui.component.QrCode
import com.northpay.core.ui.component.text
import com.northpay.core.ui.security.SecureScreen
import kotlinx.coroutines.delay

@Composable
fun BanglaQrRoute(onCancel: () -> Unit, onApproved: (saleComplete: Boolean) -> Unit, viewModel: BanglaQrViewModel = hiltViewModel()) {
    val screen by viewModel.state.collectAsStateWithLifecycle()
    SecureScreen()
    BackHandler { viewModel.cancel() }
    LaunchedEffect(viewModel) {
        viewModel.effect.collect {
            when (it) {
                is PaymentEffect.Done -> onApproved(it.saleComplete)
                PaymentEffect.Cancelled -> onCancel()
                PaymentEffect.SwitchToQr -> Unit
            }
        }
    }
    BanglaQrScreen(screen, onClose = viewModel::cancel, onRetry = viewModel::start, onSimulatePay = viewModel::simulateCustomerPayment)
}

@Composable
fun BanglaQrScreen(screen: BanglaQrScreen, onClose: () -> Unit = {}, onRetry: () -> Unit = {}, onSimulatePay: () -> Unit = {}) {
    val ui = screen.ui
    Column(Modifier.fillMaxSize().background(NpColors.SurfaceSecondary)) {
        NpTopBar(stringResource(R.string.qr_title), navigation = NpNavIcon.Close, onNavigate = onClose)
        Column(
            Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(NpSpacing.screen),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            NpCard(Modifier.widthIn(max = 420.dp).fillMaxWidth(), padding = 0.dp) {
                // Header strip: Bangla QR mark + merchant
                Column(Modifier.fillMaxWidth().padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(stringResource(R.string.qr_scan_to_pay), style = NpType.Caption, color = NpColors.InkSecondary)
                    Spacer(Modifier.height(4.dp))
                    Text(screen.merchantName, style = NpType.Section, textAlign = TextAlign.Center)
                    if (screen.mid.isNotEmpty()) Text("MID ${screen.mid}", style = NpType.Caption.copy(fontFeatureSettings = "tnum"), color = NpColors.InkSecondary)
                    Spacer(Modifier.height(12.dp))
                    AmountDisplay(screen.amountPoisha, style = NpType.DisplayAmountCompact)
                }
                HorizontalHairline()
                Box(Modifier.fillMaxWidth().padding(20.dp), contentAlignment = Alignment.Center) {
                    when (ui) {
                        BanglaQrUiState.Creating -> Box(Modifier.size(260.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = NpColors.Cobalt) }
                        is BanglaQrUiState.Waiting -> QrCode(ui.payload, stringResource(R.string.qr_title), size = 260.dp)
                        is BanglaQrUiState.Approved -> Box(Modifier.size(260.dp), contentAlignment = Alignment.Center) { AnimatedCheck(color = NpColors.Surface, modifier = Modifier.clip(CircleShape).background(NpColors.Emerald).padding(8.dp)) }
                        BanglaQrUiState.Expired -> Placeholder(Icons.Filled.TimerOff, stringResource(R.string.qr_expired), NpColors.Amber)
                        is BanglaQrUiState.Failed -> Placeholder(Icons.Filled.ErrorOutline, ui.error?.text() ?: stringResource(R.string.qr_failed), NpColors.Crimson)
                    }
                }
                HorizontalHairline()
                Column(Modifier.fillMaxWidth().padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    StatusPill(ui)
                    if (ui is BanglaQrUiState.Waiting) {
                        Countdown(ui.expiresAtMs)
                        TsiPill(ui.tsi)
                    }
                    if (screen.amountPoisha <= QR_INCENTIVE_MAX_POISHA) {
                        Text(stringResource(R.string.qr_incentive_hint), style = NpType.Caption, color = NpColors.Emerald, textAlign = TextAlign.Center)
                    }
                    Text(stringResource(R.string.qr_accepted), style = NpType.Caption, color = NpColors.InkSecondary, textAlign = TextAlign.Center)
                }
            }
            if (ui is BanglaQrUiState.Expired || ui is BanglaQrUiState.Failed) {
                Spacer(Modifier.height(16.dp))
                NpButton(stringResource(R.string.qr_new), onRetry, Modifier.widthIn(max = 420.dp))
            }
        }
        if (screen.devBar && ui is BanglaQrUiState.Waiting) {
            Column(Modifier.fillMaxWidth().background(NpColors.Takeover).padding(12.dp)) {
                Text(stringResource(R.string.dev_bar_title), style = NpType.Caption, color = NpColors.Amber)
                Spacer(Modifier.height(6.dp))
                NpButton(stringResource(R.string.dev_qr_pay), onSimulatePay, style = NpButtonStyle.OnDark)
            }
        }
    }
}

@Composable
private fun StatusPill(ui: BanglaQrUiState) {
    val pulse = rememberInfiniteTransition(label = "pulse").animateFloat(1f, 0.35f, infiniteRepeatable(tween(700), RepeatMode.Reverse), label = "a")
    val still = LocalInspectionMode.current
    Box(Modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
        when (ui) {
            BanglaQrUiState.Creating -> NpStatusBadge(stringResource(R.string.qr_creating), NpTone.Neutral)
            is BanglaQrUiState.Waiting -> NpStatusBadge(stringResource(R.string.qr_waiting), NpTone.Pending, modifier = Modifier.alpha(if (still) 1f else 0.65f + 0.35f * pulse.value))
            is BanglaQrUiState.Approved -> NpStatusBadge(ui.payer?.let { stringResource(R.string.qr_paid_via, it) } ?: stringResource(R.string.qr_paid), NpTone.Success)
            BanglaQrUiState.Expired -> NpStatusBadge(stringResource(R.string.qr_expired_short), NpTone.Pending)
            is BanglaQrUiState.Failed -> NpStatusBadge(stringResource(R.string.qr_failed), NpTone.Danger)
        }
    }
}

/** Bangla Bank P2M incentive: Bangla QR payments up to 2,000 BDT. */
private const val QR_INCENTIVE_MAX_POISHA = 200_000L

@Composable
private fun TsiPill(tsi: TsiPoll?) {
    val time = tsi?.let { java.time.Instant.ofEpochMilli(it.checkedAtMs).atZone(com.northpay.core.common.time.DhakaTime.ZONE).toLocalTime().withNano(0).toString() }
    val text = if (tsi == null) stringResource(R.string.qr_tsi_starting) else stringResource(R.string.qr_tsi_status, tsi.status, localDigits(time.orEmpty()))
    NpStatusBadge(text, if (tsi?.status == "PAID") NpTone.Success else NpTone.Neutral)
}

@Composable
private fun Countdown(expiresAtMs: Long) {
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(expiresAtMs) { while (true) { now = System.currentTimeMillis(); delay(1_000) } }
    val left = ((expiresAtMs - now) / 1_000).coerceAtLeast(0)
    Text(stringResource(R.string.qr_expires_in, localDigits("%d:%02d".format(left / 60, left % 60))), style = NpType.Caption.copy(fontFeatureSettings = "tnum"), color = NpColors.InkSecondary)
}

@Composable
private fun Placeholder(icon: androidx.compose.ui.graphics.vector.ImageVector, text: String, tint: androidx.compose.ui.graphics.Color) {
    Column(Modifier.size(260.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        Icon(icon, null, Modifier.size(48.dp), tint = tint)
        Spacer(Modifier.height(12.dp))
        Text(text, style = NpType.Body, textAlign = TextAlign.Center, color = NpColors.Ink)
    }
}

private const val SAMPLE_QR = "00020101021226360014bd.gov.bb.npsb0114NP000000000000152045411530305054071250.005802BD5916Dhaka Fresh Mart6005Dhaka6304ABCD"

@NpPreviews
@Composable
private fun QrWaitingPreview() = NorthPayTheme {
    BanglaQrScreen(BanglaQrScreen(125_000, "Dhaka Fresh Mart", "NP0000000000001", devBar = true, BanglaQrUiState.Waiting(SAMPLE_QR, "ref", System.currentTimeMillis() + 272_000)))
}

@NpPreviews
@Composable
private fun QrApprovedPreview() = NorthPayTheme {
    BanglaQrScreen(BanglaQrScreen(125_000, "Dhaka Fresh Mart", "NP0000000000001", devBar = false, BanglaQrUiState.Approved("bKash")))
}

