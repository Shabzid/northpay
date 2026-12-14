package com.northpay.feature.onboarding

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Contactless
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.northpay.core.designsystem.component.NpButton
import com.northpay.core.designsystem.component.NpButtonStyle
import com.northpay.core.designsystem.component.NpIconTile
import com.northpay.core.designsystem.component.NpStatusBadge
import com.northpay.core.designsystem.component.NpTextButton
import com.northpay.core.designsystem.component.NpTextField
import com.northpay.core.designsystem.component.NpTone
import com.northpay.core.designsystem.component.localDigits
import com.northpay.core.designsystem.preview.NpPreviews
import com.northpay.core.designsystem.theme.NorthPayTheme
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpSpacing
import com.northpay.core.designsystem.theme.NpType
import com.northpay.core.model.ActivationOtpResponse
import com.northpay.core.ui.component.ErrorText
import com.northpay.core.ui.component.text
import com.northpay.core.ui.security.SecureScreen

@Composable
fun ActivationRoute(onActivated: () -> Unit, viewModel: ActivationViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    LaunchedEffect(state.activated) { if (state.activated) onActivated() }
    SecureScreen() // OTP entry
    ActivationScreen(
        state = state,
        onCode = viewModel::setCode,
        onOtp = viewModel::setOtp,
        onSendOtp = viewModel::sendOtp,
        onActivate = viewModel::activate,
        onChangeCode = viewModel::changeCode,
    )
}

@Composable
fun ActivationScreen(
    state: ActivationUiState,
    onCode: (String) -> Unit,
    onOtp: (String) -> Unit,
    onSendOtp: () -> Unit,
    onActivate: () -> Unit,
    onChangeCode: () -> Unit,
) {
    Box(Modifier.fillMaxSize().background(NpColors.Surface).imePadding(), contentAlignment = Alignment.TopCenter) {
        Column(
            Modifier.widthIn(max = 480.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(NpSpacing.lg),
            verticalArrangement = Arrangement.spacedBy(NpSpacing.sm),
        ) {
            Spacer(Modifier.height(NpSpacing.xl))
            NpIconTile(Icons.Filled.Contactless, size = 56.dp, tint = NpColors.Surface, background = NpColors.Cobalt)
            Spacer(Modifier.height(NpSpacing.xs))
            if (state.sandbox) NpStatusBadge("SANDBOX", NpTone.Pending, dot = false)
            when (state.step) {
                ActivationStep.CODE -> {
                    Text(stringResource(R.string.act_welcome), style = NpType.Title)
                    Text(stringResource(R.string.act_welcome_body), style = NpType.Body, color = NpColors.InkSecondary)
                    Spacer(Modifier.height(NpSpacing.xs))
                    NpTextField(state.code, onCode, label = stringResource(R.string.act_code), placeholder = stringResource(R.string.act_code_hint), keyboardType = KeyboardType.Ascii, tabular = true)
                    state.error?.let { ErrorText(it.text(), Modifier.fillMaxWidth()) }
                    NpButton(stringResource(R.string.act_send_otp), onSendOtp, enabled = state.canSendOtp, loading = state.busy)
                }
                ActivationStep.OTP -> {
                    val c = state.challenge
                    Text(stringResource(R.string.act_otp_title), style = NpType.Title)
                    if (c != null) Text(stringResource(R.string.act_otp_body, localDigits(c.maskedMobile), c.tid), style = NpType.Body, color = NpColors.InkSecondary)
                    Spacer(Modifier.height(NpSpacing.xs))
                    NpTextField(
                        state.otp, onOtp,
                        label = stringResource(R.string.act_otp),
                        keyboardType = KeyboardType.NumberPassword,
                        supporting = if (state.sandbox) stringResource(R.string.act_sandbox_hint) else null,
                        tabular = true,
                    )
                    state.error?.let { ErrorText(it.text(), Modifier.fillMaxWidth()) }
                    NpButton(
                        if (state.busy) stringResource(R.string.act_securing) else stringResource(R.string.act_activate),
                        onActivate, enabled = state.canActivate, loading = state.busy,
                    )
                    if (state.resendInSeconds > 0) {
                        Text(stringResource(R.string.act_resend_in, localDigits(state.resendInSeconds.toString())), style = NpType.BodySmall, color = NpColors.InkSecondary, modifier = Modifier.align(Alignment.CenterHorizontally))
                    } else {
                        NpButton(stringResource(R.string.act_resend), onSendOtp, style = NpButtonStyle.Outline, enabled = !state.busy)
                    }
                    NpTextButton(stringResource(R.string.act_change_code), onChangeCode, Modifier.align(Alignment.CenterHorizontally), enabled = !state.busy)
                }
            }
            Spacer(Modifier.height(NpSpacing.lg))
            Text(stringResource(R.string.act_footer), style = NpType.Caption, color = NpColors.InkSecondary, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
        }
    }
}

@NpPreviews
@Composable
private fun ActivationCodePreview() = NorthPayTheme {
    ActivationScreen(ActivationUiState(code = "ACT-7K2M-9QXD", sandbox = true), {}, {}, {}, {}, {})
}

@NpPreviews
@Composable
private fun ActivationOtpPreview() = NorthPayTheme {
    ActivationScreen(
        ActivationUiState(step = ActivationStep.OTP, code = "ACT-7K2M-9QXD", otp = "1234", challenge = ActivationOtpResponse("NP000101", "+88017•••••678", 300, "n"), resendInSeconds = 24, sandbox = true),
        {}, {}, {}, {}, {},
    )
}
