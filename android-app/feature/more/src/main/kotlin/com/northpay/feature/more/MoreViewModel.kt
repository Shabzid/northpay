package com.northpay.feature.more

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.northpay.core.commerce.BusinessMode
import com.northpay.core.common.AppInfo
import com.northpay.core.data.AppSettings
import com.northpay.core.data.SettingsRepository
import com.northpay.core.model.TerminalConfig
import com.northpay.core.network.ApiException
import com.northpay.core.network.NorthPayApi
import com.northpay.core.network.TerminalCredentials
import com.northpay.core.nfc.kernel.ReaderAvailability
import com.northpay.core.nfc.kernel.SoftPosKernelAdapter
import com.northpay.core.security.integrity.DeviceIntegrityGuard
import com.northpay.core.security.integrity.IntegrityFinding
import com.northpay.core.security.integrity.IntegrityReport
import com.northpay.core.ui.component.UiError
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.IOException
import javax.inject.Inject

sealed interface AcquirerStatus {
    data object Checking : AcquirerStatus
    data object Connected : AcquirerStatus
    data class Failed(val error: UiError) : AcquirerStatus
}

enum class HealthLevel { OK, WARN, BAD, CHECKING }

data class HealthUi(
    val nfc: ReaderAvailability? = null,
    val integrity: IntegrityReport? = null,
    val acquirer: AcquirerStatus = AcquirerStatus.Checking,
    val kernelName: String = "",
    val kernelCertified: Boolean = false,
) {
    val nfcLevel get() = when (nfc) {
        null -> HealthLevel.CHECKING
        ReaderAvailability.READY -> HealthLevel.OK
        ReaderAvailability.SIMULATED_ONLY, ReaderAvailability.NFC_DISABLED -> HealthLevel.WARN
        ReaderAvailability.NFC_UNSUPPORTED -> HealthLevel.BAD
    }
    val integrityLevel get() = when (integrity?.verdict) {
        null -> HealthLevel.CHECKING
        IntegrityReport.Verdict.ALLOW -> HealthLevel.OK
        IntegrityReport.Verdict.WARN -> HealthLevel.WARN
        IntegrityReport.Verdict.BLOCK -> HealthLevel.BAD
    }
    val acquirerLevel get() = when (acquirer) {
        AcquirerStatus.Checking -> HealthLevel.CHECKING
        AcquirerStatus.Connected -> HealthLevel.OK
        is AcquirerStatus.Failed -> HealthLevel.BAD
    }
    /** Finding categories in a stable order, for "2 warnings: debugger, emulator". */
    val findingCategories: List<IntegrityFinding.Category> get() = integrity?.findings.orEmpty().map { it.category }.distinct().sorted()
}

data class MoreUiState(
    val settings: AppSettings = AppSettings(),
    val config: TerminalConfig? = null,
    val versionName: String = "",
    val sandbox: Boolean = false,
    val devTools: Boolean = false,
    val health: HealthUi = HealthUi(),
)

sealed interface MoreEvent {
    data class SetMode(val mode: BusinessMode) : MoreEvent
    data class SetVatDefault(val on: Boolean) : MoreEvent
    data class SetDevBar(val on: Boolean) : MoreEvent
    /** The passcode array is wiped after it is hashed. */
    data class EnableStaffLock(val passcode: CharArray) : MoreEvent
    data object DisableStaffLock : MoreEvent
    data object LockNow : MoreEvent
    data object RecheckHealth : MoreEvent
}

@HiltViewModel
class MoreViewModel @Inject constructor(
    private val settings: SettingsRepository,
    private val credentials: TerminalCredentials,
    private val api: NorthPayApi,
    private val kernel: SoftPosKernelAdapter,
    private val integrity: DeviceIntegrityGuard,
    private val appInfo: AppInfo,
) : ViewModel() {
    private val health = MutableStateFlow(HealthUi(kernelName = kernel.descriptor.vendor, kernelCertified = kernel.descriptor.certified))

    val state: StateFlow<MoreUiState> = combine(settings.settings, credentials.config, health) { s, c, h ->
        MoreUiState(s, c, appInfo.versionName, appInfo.sandbox, appInfo.devTools, h)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), MoreUiState(versionName = appInfo.versionName, sandbox = appInfo.sandbox, devTools = appInfo.devTools))

    init {
        checkHealth()
    }

    fun onEvent(e: MoreEvent) {
        when (e) {
            is MoreEvent.SetMode -> settings.setBusinessMode(e.mode)
            is MoreEvent.SetVatDefault -> settings.setVatByDefault(e.on)
            is MoreEvent.SetDevBar -> settings.setDevBarVisible(e.on)
            is MoreEvent.EnableStaffLock -> try { settings.enableStaffLock(e.passcode) } finally { e.passcode.fill('\u0000') }
            MoreEvent.DisableStaffLock -> settings.disableStaffLock()
            MoreEvent.LockNow -> settings.lock()
            MoreEvent.RecheckHealth -> checkHealth()
        }
    }

    private fun checkHealth() {
        health.value = health.value.copy(nfc = null, integrity = null, acquirer = AcquirerStatus.Checking)
        viewModelScope.launch {
            val nfc = kernel.availability()
            val report = withContext(Dispatchers.Default) { integrity.evaluate() }
            health.value = health.value.copy(nfc = nfc, integrity = report)
            val acquirer = try {
                credentials.updateConfig(api.me())
                AcquirerStatus.Connected
            } catch (e: ApiException) {
                AcquirerStatus.Failed(UiError.Api(e.code, e.detail))
            } catch (e: IOException) {
                AcquirerStatus.Failed(UiError.Network)
            }
            health.value = health.value.copy(acquirer = acquirer)
        }
    }
}
