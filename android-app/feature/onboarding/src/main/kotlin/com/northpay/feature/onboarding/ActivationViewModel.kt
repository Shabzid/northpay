package com.northpay.feature.onboarding

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.northpay.core.common.AppInfo
import com.northpay.core.model.ActivationOtpResponse
import com.northpay.core.model.TerminalActivationRequest
import com.northpay.core.network.ApiException
import com.northpay.core.network.NorthPayApi
import com.northpay.core.network.TerminalCredentials
import com.northpay.core.security.integrity.DeviceIntegrityGuard
import com.northpay.core.security.signing.DeviceSigner
import com.northpay.core.ui.component.UiError
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.IOException
import javax.inject.Inject

enum class ActivationStep { CODE, OTP }

data class ActivationUiState(
    val step: ActivationStep = ActivationStep.CODE,
    val code: String = "",
    val otp: String = "",
    val challenge: ActivationOtpResponse? = null,
    val busy: Boolean = false,
    val resendInSeconds: Int = 0,
    val error: UiError? = null,
    val sandbox: Boolean = false,
    val activated: Boolean = false,
) {
    val canSendOtp get() = code.trim().length >= 6 && !busy
    val canActivate get() = otp.length == 6 && !busy
}

/**
 * Terminal activation: activation code → OTP to the merchant's mobile → bind this device. The
 * Keystore public key and a Play Integrity token (nonce from the OTP step) go to the backend, which
 * returns the terminal token; every later request is signed with that hardware key.
 */
@HiltViewModel
class ActivationViewModel @Inject constructor(
    private val api: NorthPayApi,
    private val credentials: TerminalCredentials,
    private val signer: DeviceSigner,
    private val integrity: DeviceIntegrityGuard,
    private val appInfo: AppInfo,
) : ViewModel() {
    private val _state = MutableStateFlow(ActivationUiState(sandbox = appInfo.sandbox))
    val state: StateFlow<ActivationUiState> = _state.asStateFlow()

    fun setCode(text: String) = _state.update { it.copy(code = text.uppercase().filter { c -> c.isLetterOrDigit() || c == '-' }.take(32), error = null) }

    fun setOtp(text: String) = _state.update { it.copy(otp = text.filter(Char::isDigit).take(6), error = null) }

    fun sendOtp() {
        val s = _state.value
        if (s.busy || s.code.isBlank()) return
        _state.update { it.copy(busy = true, error = null) }
        viewModelScope.launch {
            try {
                val challenge = api.requestActivationOtp(s.code.trim())
                _state.update { it.copy(busy = false, step = ActivationStep.OTP, challenge = challenge, otp = "") }
                startResendTimer()
            } catch (e: IOException) {
                _state.update { it.copy(busy = false, error = e.toUi()) }
            }
        }
    }

    fun activate() {
        val s = _state.value
        val challenge = s.challenge ?: return
        if (!s.canActivate) return
        _state.update { it.copy(busy = true, error = null) }
        viewModelScope.launch {
            try {
                val token = integrity.attestationToken(challenge.attestationNonce)
                val publicKey = withContext(Dispatchers.Default) { signer.publicKeySpki() }
                val result = api.activate(
                    TerminalActivationRequest(
                        activationCode = s.code.trim(),
                        otp = s.otp,
                        deviceModel = appInfo.deviceModel,
                        osVersion = appInfo.osVersion,
                        appVersion = appInfo.versionName,
                        devicePublicKey = publicKey,
                        integrityToken = token,
                    ),
                )
                credentials.save(result.token, result.terminal)
                _state.update { it.copy(busy = false, activated = true, otp = "") }
            } catch (e: IOException) {
                _state.update { it.copy(busy = false, error = e.toUi(), otp = "") }
            } catch (e: IllegalStateException) {
                // Integrity provider refused (e.g. blocking finding on a release build).
                _state.update { it.copy(busy = false, error = UiError.Api("INTEGRITY", e.message.orEmpty()), otp = "") }
            }
        }
    }

    fun changeCode() = _state.update { ActivationUiState(code = it.code, sandbox = it.sandbox) }

    private fun startResendTimer() {
        viewModelScope.launch {
            for (left in RESEND_SECONDS downTo 0) {
                _state.update { it.copy(resendInSeconds = left) }
                if (left > 0) delay(1_000)
            }
        }
    }

    private fun IOException.toUi(): UiError = if (this is ApiException) UiError.Api(code, detail) else UiError.Network

    private companion object {
        const val RESEND_SECONDS = 30
    }
}
