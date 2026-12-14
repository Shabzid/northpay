package com.northpay.feature.pos

import android.content.Intent
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Backspace
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.WarningAmber
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Devices
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewParameter
import androidx.compose.ui.tooling.preview.PreviewParameterProvider
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.northpay.core.designsystem.component.AmountDisplay
import com.northpay.core.designsystem.component.NpButton
import com.northpay.core.designsystem.component.NpButtonStyle
import com.northpay.core.designsystem.component.localDigits
import com.northpay.core.designsystem.preview.NpPreviews
import com.northpay.core.designsystem.theme.NorthPayTheme
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpType
import com.northpay.core.designsystem.theme.isExpandedWidth
import com.northpay.core.nfc.kernel.ReaderAvailability
import com.northpay.core.ui.R as UiR
import com.northpay.core.ui.component.UiError
import com.northpay.core.ui.component.declineMessage
import com.northpay.core.ui.component.text
import com.northpay.core.ui.security.SecureScreen
import com.northpay.core.ui.security.rejectObscuredTouches

@Composable
fun TapToPayRoute(onCancel: () -> Unit, onApproved: (saleComplete: Boolean) -> Unit, onSwitchToQr: () -> Unit, viewModel: TapToPayViewModel = hiltViewModel()) {
    val screen by viewModel.state.collectAsStateWithLifecycle()
    SecureScreen() // FLAG_SECURE + overlays hidden while the takeover (and PIN pad) is up
    BackHandler { viewModel.cancel() }
    LaunchedEffect(viewModel) {
        viewModel.effect.collect {
            when (it) {
                is PaymentEffect.Done -> onApproved(it.saleComplete)
                PaymentEffect.Cancelled -> onCancel()
                PaymentEffect.SwitchToQr -> onSwitchToQr()
            }
        }
    }
    TapToPayScreen(
        screen,
        onCancel = viewModel::cancel,
        onTryAgain = viewModel::tryAgain,
        onSwitchToQr = viewModel::switchToQr,
        onConfirmDuplicate = viewModel::confirmDuplicate,
        onPinDigit = viewModel::pinDigit,
        onPinClear = viewModel::pinClear,
        onPinSubmit = viewModel::pinSubmit,
        onDev = viewModel::dev,
    )
}

/** Full-screen, dark, FLAG_SECURE takeover. Emerald on approval. */
@Composable
fun TapToPayScreen(
    screen: TapToPayScreen,
    onCancel: () -> Unit = {},
    onTryAgain: () -> Unit = {},
    onSwitchToQr: () -> Unit = {},
    onConfirmDuplicate: () -> Unit = {},
    onPinDigit: (Int) -> Unit = {},
    onPinClear: () -> Unit = {},
    onPinSubmit: () -> Unit = {},
    onDev: (DevAction) -> Unit = {},
) {
    val ui = screen.ui
    val haptics = LocalHapticFeedback.current
    val approved = ui is TapToPayUiState.Approved
    val bg by animateColorAsState(if (approved) NpColors.Emerald else NpColors.Takeover, tween(280), label = "bg")
    LaunchedEffect(ui is TapToPayUiState.Reading) {
        if (ui is TapToPayUiState.Reading) haptics.performHapticFeedback(HapticFeedbackType.LongPress)
    }
    val busy = ui is TapToPayUiState.Authorizing || approved

    Box(Modifier.fillMaxSize().background(bg)) {
        Column(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing)) {
            // Top: Cancel · sandbox badge
            Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.heightIn(min = 48.dp).clip(RoundedCornerShape(8.dp)).clickable(enabled = !busy, role = Role.Button, onClick = onCancel).padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
                    Text(stringResource(R.string.tap_cancel), style = NpType.Label, color = if (busy) Color.White.copy(alpha = 0.35f) else Color.White)
                }
                Spacer(Modifier.weight(1f))
                if (screen.sandbox) {
                    Text(
                        stringResource(UiR.string.sandbox_badge), Modifier.border(1.dp, NpColors.Amber, RoundedCornerShape(4.dp)).padding(horizontal = 6.dp, vertical = 2.dp),
                        style = NpType.Caption, color = NpColors.Amber,
                    )
                    Spacer(Modifier.size(12.dp))
                }
            }
            // Amount + merchant
            Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                AmountDisplay(screen.amountPoisha, color = Color.White)
                if (screen.merchantName.isNotEmpty()) Text(screen.merchantName, style = NpType.Body, color = if (approved) Color.White.copy(alpha = 0.85f) else NpColors.TakeoverInkSecondary)
            }
            // Body
            AnimatedContent(
                targetState = ui,
                contentKey = { it::class },
                transitionSpec = { fadeIn(tween(180)) togetherWith fadeOut(tween(120)) },
                modifier = Modifier.weight(1f).fillMaxWidth(),
                label = "tap-state",
            ) { s ->
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    when (s) {
                        is TapToPayUiState.ReadyToTap -> ReadyBody(s.reader, fast = false)
                        TapToPayUiState.Reading -> ReadyBody(ReaderAvailability.READY, fast = true)
                        is TapToPayUiState.PinRequired -> PinBody(s, onPinDigit, onPinClear, onPinSubmit)
                        TapToPayUiState.Authorizing -> AuthorizingBody()
                        is TapToPayUiState.Approved -> ApprovedBody(s)
                        is TapToPayUiState.Declined -> DeclinedBody(s.kind, onTryAgain, onSwitchToQr, onCancel)
                        is TapToPayUiState.ReadError -> ReadErrorBody(s.reason, onTryAgain, onSwitchToQr)
                        is TapToPayUiState.DuplicateTap -> DuplicateBody(s, onConfirmDuplicate, onCancel)
                    }
                }
            }
            if (screen.devBar && !approved) DevBar(onDev, enabled = !busy && ui !is TapToPayUiState.PinRequired)
        }
    }
}

@Composable
private fun ReadyBody(reader: ReaderAvailability, fast: Boolean) {
    val context = LocalContext.current
    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(24.dp).semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }) {
        ContactlessTarget(fast = fast, size = if (isExpandedWidth()) 300.dp else 240.dp)
        Spacer(Modifier.height(24.dp))
        Text(stringResource(if (fast) R.string.tap_reading else R.string.tap_prompt), style = NpType.Title, color = Color.White, textAlign = TextAlign.Center)
        Spacer(Modifier.height(6.dp))
        when (reader) {
            ReaderAvailability.NFC_DISABLED -> {
                Text(stringResource(R.string.tap_nfc_off), style = NpType.Body, color = NpColors.Amber, textAlign = TextAlign.Center)
                Spacer(Modifier.height(12.dp))
                NpButton(stringResource(R.string.tap_open_settings), { context.startActivity(Intent(Settings.ACTION_NFC_SETTINGS)) }, style = NpButtonStyle.OnDark, fillWidth = false)
            }
            ReaderAvailability.SIMULATED_ONLY, ReaderAvailability.NFC_UNSUPPORTED ->
                Text(stringResource(R.string.tap_simulated_only), style = NpType.BodySmall, color = NpColors.TakeoverInkSecondary, textAlign = TextAlign.Center)
            ReaderAvailability.READY ->
                if (!fast) Text(stringResource(R.string.tap_prompt_sub), style = NpType.BodySmall, color = NpColors.TakeoverInkSecondary, textAlign = TextAlign.Center)
        }
    }
}

@Composable
private fun AuthorizingBody() {
    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }) {
        CircularProgressIndicator(Modifier.size(64.dp), color = Color.White, trackColor = NpColors.TakeoverHairline, strokeWidth = 4.dp)
        Spacer(Modifier.height(24.dp))
        Text(stringResource(R.string.tap_authorizing), style = NpType.Section, color = Color.White)
    }
}

@Composable
private fun ApprovedBody(s: TapToPayUiState.Approved) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Assertive }) {
        AnimatedCheck()
        Spacer(Modifier.height(24.dp))
        Text(stringResource(R.string.tap_approved), style = NpType.Title.copy(fontSize = NpType.Title.fontSize * 1.3f), color = Color.White)
        Spacer(Modifier.height(4.dp))
        Text(s.methodLabel, style = NpType.Body.copy(fontFeatureSettings = "tnum"), color = Color.White.copy(alpha = 0.9f))
    }
}

@Composable
private fun OutcomeColumn(icon: androidx.compose.ui.graphics.vector.ImageVector, tint: Color, title: String, body: String, actions: @Composable () -> Unit) {
    Column(
        Modifier.widthIn(max = 440.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(24.dp).semantics(mergeDescendants = false) { liveRegion = LiveRegionMode.Assertive },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(Modifier.size(88.dp).clip(CircleShape).background(tint.copy(alpha = 0.18f)), contentAlignment = Alignment.Center) {
            Icon(icon, null, Modifier.size(48.dp), tint = tint)
        }
        Spacer(Modifier.height(20.dp))
        Text(title, style = NpType.Title, color = Color.White, textAlign = TextAlign.Center)
        Spacer(Modifier.height(8.dp))
        Text(body, style = NpType.Body, color = NpColors.TakeoverInkSecondary, textAlign = TextAlign.Center)
        Spacer(Modifier.height(28.dp))
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { actions() }
    }
}

@Composable
private fun DeclinedBody(kind: DeclineKind, onTryAgain: () -> Unit, onSwitchToQr: () -> Unit, onDone: () -> Unit) {
    when (kind) {
        DeclineKind.Unconfirmed -> OutcomeColumn(Icons.Filled.WarningAmber, NpColors.Amber, stringResource(R.string.tap_unconfirmed_title), stringResource(R.string.tap_unconfirmed_body)) {
            NpButton(stringResource(R.string.tap_check_transactions), onDone, style = NpButtonStyle.OnDark)
        }
        is DeclineKind.Issuer -> OutcomeColumn(Icons.Filled.Close, NpColors.Crimson, stringResource(R.string.tap_declined), declineMessage(kind.responseCode)) {
            NpButton(stringResource(R.string.tap_try_again), onTryAgain, style = NpButtonStyle.OnDark)
            NpButton(stringResource(R.string.tap_switch_qr), onSwitchToQr, style = NpButtonStyle.Secondary)
        }
        is DeclineKind.Error -> OutcomeColumn(Icons.Filled.ErrorOutline, NpColors.Crimson, stringResource(R.string.tap_declined), kind.error.text()) {
            NpButton(stringResource(R.string.tap_try_again), onTryAgain, style = NpButtonStyle.OnDark)
            NpButton(stringResource(R.string.tap_switch_qr), onSwitchToQr, style = NpButtonStyle.Secondary)
        }
    }
}

@Composable
private fun ReadErrorBody(reason: ReadErrorReason, onTryAgain: () -> Unit, onSwitchToQr: () -> Unit) {
    val text = stringResource(
        when (reason) {
            ReadErrorReason.CARD_MOVED -> R.string.reason_card_moved
            ReadErrorReason.MULTIPLE_CARDS -> R.string.reason_multiple_cards
            ReadErrorReason.COMMUNICATION -> R.string.reason_communication
            ReadErrorReason.NOT_SUPPORTED -> R.string.reason_not_supported
            ReadErrorReason.NOT_A_PAYMENT_CARD -> R.string.reason_not_payment
            ReadErrorReason.TIMED_OUT -> R.string.reason_timed_out
            ReadErrorReason.NFC_OFF -> R.string.reason_nfc_off
            ReadErrorReason.PIN_CANCELLED -> R.string.reason_pin_cancelled
            ReadErrorReason.GENERIC -> R.string.reason_generic
        },
    )
    OutcomeColumn(Icons.Filled.WarningAmber, NpColors.Amber, stringResource(R.string.tap_read_error), text) {
        NpButton(stringResource(R.string.tap_try_again), onTryAgain, style = NpButtonStyle.OnDark)
        NpButton(stringResource(R.string.tap_switch_qr), onSwitchToQr, style = NpButtonStyle.Secondary)
    }
}

@Composable
private fun DuplicateBody(s: TapToPayUiState.DuplicateTap, onConfirm: () -> Unit, onCancel: () -> Unit) {
    OutcomeColumn(Icons.Filled.WarningAmber, NpColors.Amber, stringResource(R.string.tap_duplicate_title), stringResource(R.string.tap_duplicate_body, s.methodLabel)) {
        NpButton(stringResource(R.string.tap_duplicate_confirm), onConfirm, style = NpButtonStyle.OnDark)
        NpButton(stringResource(UiR.string.action_cancel), onCancel, style = NpButtonStyle.Secondary)
    }
}

/**
 * Randomised PIN-on-glass: digits shuffled every time, only dots shown, touches rejected while any
 * overlay covers the window. A certified MPoC SDK replaces this with its own attested PIN screen.
 */
@Composable
private fun PinBody(s: TapToPayUiState.PinRequired, onDigit: (Int) -> Unit, onClear: () -> Unit, onSubmit: () -> Unit) {
    val haptics = LocalHapticFeedback.current
    val dotsDescription = stringResource(R.string.pin_digits, localDigits(s.entered.toString()))
    Column(Modifier.fillMaxSize().widthIn(max = 480.dp).padding(horizontal = 20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Spacer(Modifier.height(8.dp))
        Text(stringResource(R.string.pin_title), style = NpType.Section, color = Color.White, textAlign = TextAlign.Center)
        Text(stringResource(R.string.pin_hint), style = NpType.BodySmall, color = NpColors.TakeoverInkSecondary, textAlign = TextAlign.Center)
        Spacer(Modifier.height(16.dp))
        Row(Modifier.heightIn(min = 24.dp).semantics { contentDescription = dotsDescription }, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            repeat(maxOf(4, s.entered)) { i ->
                Box(Modifier.size(14.dp).clip(CircleShape).background(if (i < s.entered) Color.White else NpColors.TakeoverHairline))
            }
        }
        Spacer(Modifier.height(16.dp))
        val rows = listOf(s.keypad.subList(0, 3), s.keypad.subList(3, 6), s.keypad.subList(6, 9))
        Column(Modifier.weight(1f).fillMaxWidth().rejectObscuredTouches().border(1.dp, NpColors.TakeoverHairline, RoundedCornerShape(8.dp)).clip(RoundedCornerShape(8.dp))) {
            rows.forEachIndexed { r, row ->
                if (r > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(NpColors.TakeoverHairline))
                Row(Modifier.weight(1f).fillMaxWidth()) {
                    row.forEachIndexed { c, d ->
                        if (c > 0) Box(Modifier.fillMaxHeight().width(1.dp).background(NpColors.TakeoverHairline))
                        PinKey(localDigits(d.toString()), Modifier.weight(1f)) { haptics.performHapticFeedback(HapticFeedbackType.KeyboardTap); onDigit(d) }
                    }
                }
            }
            Box(Modifier.fillMaxWidth().height(1.dp).background(NpColors.TakeoverHairline))
            Row(Modifier.weight(1f).fillMaxWidth()) {
                PinKey(stringResource(R.string.pin_clear), Modifier.weight(1f), small = true, icon = Icons.AutoMirrored.Filled.Backspace, onClick = onClear)
                Box(Modifier.fillMaxHeight().width(1.dp).background(NpColors.TakeoverHairline))
                PinKey(localDigits(s.keypad[9].toString()), Modifier.weight(1f)) { haptics.performHapticFeedback(HapticFeedbackType.KeyboardTap); onDigit(s.keypad[9]) }
                Box(Modifier.fillMaxHeight().width(1.dp).background(NpColors.TakeoverHairline))
                PinKey(stringResource(R.string.pin_ok), Modifier.weight(1f).background(if (s.canSubmit) NpColors.Cobalt else Color.Transparent), small = true, enabled = s.canSubmit, onClick = onSubmit)
            }
        }
        Spacer(Modifier.height(8.dp))
        Text(stringResource(R.string.pin_sandbox), style = NpType.Caption, color = NpColors.TakeoverInkSecondary, textAlign = TextAlign.Center)
        Spacer(Modifier.height(8.dp))
    }
}

@Composable
private fun PinKey(label: String, modifier: Modifier, small: Boolean = false, enabled: Boolean = true, icon: androidx.compose.ui.graphics.vector.ImageVector? = null, onClick: () -> Unit) {
    Box(modifier.fillMaxHeight().clickable(enabled = enabled, role = Role.Button, onClick = onClick).semantics { contentDescription = label }, contentAlignment = Alignment.Center) {
        if (icon != null) Icon(icon, null, tint = Color.White)
        else Text(label, style = if (small) NpType.Label else NpType.Keypad, color = if (enabled) Color.White else Color.White.copy(alpha = 0.35f))
    }
}

/** Debug builds only: one tap drives each outcome through the real kernel → backend path. */
@Composable
private fun DevBar(onDev: (DevAction) -> Unit, enabled: Boolean) {
    Column(Modifier.fillMaxWidth().background(Color.Black.copy(alpha = 0.35f)).padding(horizontal = 12.dp, vertical = 8.dp)) {
        Text(stringResource(R.string.dev_bar_title), style = NpType.Caption, color = NpColors.Amber)
        Spacer(Modifier.height(6.dp))
        // Two rows of five: the seven rails / wallets, then the three failure paths.
        DevAction.entries.chunked(5).forEachIndexed { row, actions ->
          if (row > 0) Spacer(Modifier.height(6.dp))
          Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            actions.forEach { action ->
                val label = when (action) {
                    DevAction.VISA -> R.string.dev_visa
                    DevAction.MASTERCARD -> R.string.dev_mastercard
                    DevAction.TAKAPAY -> R.string.dev_takapay
                    DevAction.UNIONPAY -> R.string.dev_unionpay
                    DevAction.APPLE_PAY -> R.string.dev_apple_pay
                    DevAction.GOOGLE_PAY -> R.string.dev_google_pay
                    DevAction.SAMSUNG_PAY -> R.string.dev_samsung_pay
                    DevAction.REQUIRE_PIN -> R.string.dev_pin
                    DevAction.DECLINE -> R.string.dev_decline
                    DevAction.READ_ERROR -> R.string.dev_read_error
                }
                Box(
                    Modifier.weight(1f).heightIn(min = 44.dp).clip(RoundedCornerShape(8.dp)).border(1.dp, NpColors.TakeoverHairline, RoundedCornerShape(8.dp))
                        .clickable(enabled = enabled, role = Role.Button) { onDev(action) }.padding(horizontal = 4.dp),
                    contentAlignment = Alignment.Center,
                ) { Text(stringResource(label), style = NpType.Caption, color = if (enabled) Color.White else Color.White.copy(alpha = 0.4f), textAlign = TextAlign.Center, maxLines = 2) }
            }
          }
        }
    }
}

// ── Previews: one per state (the "preview toggle"), phone + tablet × EN + BN for the hero states ──
class TapToPayStateProvider : PreviewParameterProvider<TapToPayUiState> {
    override val values = sequenceOf(
        TapToPayUiState.ReadyToTap(),
        TapToPayUiState.Reading,
        TapToPayUiState.PinRequired(listOf(7, 2, 9, 0, 4, 1, 8, 3, 6, 5), 3),
        TapToPayUiState.Authorizing,
        TapToPayUiState.Approved("Visa •••• 4242"),
        TapToPayUiState.Declined(DeclineKind.Issuer("51")),
        TapToPayUiState.Declined(DeclineKind.Error(UiError.Network)),
        TapToPayUiState.Declined(DeclineKind.Unconfirmed),
        TapToPayUiState.ReadError(ReadErrorReason.CARD_MOVED),
        TapToPayUiState.ReadyToTap(ReaderAvailability.NFC_DISABLED),
        TapToPayUiState.DuplicateTap("Mastercard •••• 4111"),
    )
}

private fun previewScreen(ui: TapToPayUiState) = TapToPayScreen(125_000, "Dhaka Fresh Mart", sandbox = true, devBar = true, ui = ui)

@Preview(name = "Tap to Pay states", device = Devices.PIXEL_7, showBackground = true)
@Composable
private fun TapStatesPreview(@PreviewParameter(TapToPayStateProvider::class) ui: TapToPayUiState) = NorthPayTheme { TapToPayScreen(previewScreen(ui)) }

@Preview(name = "Tap to Pay states · বাংলা", device = Devices.PIXEL_7, locale = "bn", showBackground = true)
@Composable
private fun TapStatesBnPreview(@PreviewParameter(TapToPayStateProvider::class) ui: TapToPayUiState) = NorthPayTheme { TapToPayScreen(previewScreen(ui)) }

@NpPreviews
@Composable
private fun TapReadyPreview() = NorthPayTheme { TapToPayScreen(previewScreen(TapToPayUiState.ReadyToTap())) }

@NpPreviews
@Composable
private fun TapApprovedPreview() = NorthPayTheme { TapToPayScreen(previewScreen(TapToPayUiState.Approved("Visa •••• 4242"))) }

@NpPreviews
@Composable
private fun TapPinPreview() = NorthPayTheme { TapToPayScreen(previewScreen(TapToPayUiState.PinRequired(listOf(7, 2, 9, 0, 4, 1, 8, 3, 6, 5), 2))) }
