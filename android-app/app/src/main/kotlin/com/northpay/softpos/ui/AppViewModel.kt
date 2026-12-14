package com.northpay.softpos.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.northpay.core.data.SaleRepository
import com.northpay.core.data.SettingsRepository
import com.northpay.core.network.NorthPayApi
import com.northpay.core.network.SessionEvent
import com.northpay.core.network.TerminalCredentials
import com.northpay.core.security.integrity.DeviceIntegrityGuard
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class AppViewModel @Inject constructor(
    private val credentials: TerminalCredentials,
    private val settings: SettingsRepository,
    private val api: NorthPayApi,
    private val integrity: DeviceIntegrityGuard,
    private val sale: SaleRepository,
) : ViewModel() {
    val activated: StateFlow<Boolean> = credentials.config.map { it != null }.stateIn(viewModelScope, SharingStarted.Eagerly, credentials.config.value != null)
    val locked: StateFlow<Boolean> = settings.locked

    /** The backend ended this terminal's session (killed / suspended / device mismatch). */
    private val _ended = MutableStateFlow<String?>(null)
    val ended: StateFlow<String?> = _ended.asStateFlow()

    init {
        viewModelScope.launch {
            api.sessionEvents.collect { e ->
                when (e) {
                    is SessionEvent.Ended -> {
                        credentials.clear()
                        sale.startNewSale()
                        _ended.value = e.code
                    }
                    SessionEvent.AttestationRequired -> reattest()
                }
            }
        }
        // Refresh the terminal's config on launch (batch number, limits); failures are fine offline.
        if (credentials.config.value != null) viewModelScope.launch { runCatching { credentials.updateConfig(api.me()) } }
    }

    private suspend fun reattest() {
        runCatching { api.attest(integrity.attestationToken(api.attestationNonce())) }
    }

    fun dismissEnded() { _ended.value = null }

    fun unlock(passcode: CharArray) = settings.unlock(passcode)
}
