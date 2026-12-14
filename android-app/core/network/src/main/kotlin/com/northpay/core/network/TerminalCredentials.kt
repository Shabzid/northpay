package com.northpay.core.network

import com.northpay.core.model.NorthPayJson
import com.northpay.core.model.TerminalConfig
import com.northpay.core.security.crypto.SecureTokenStore
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** The activated terminal's bearer token and last known config, encrypted at rest. */
class TerminalCredentials(private val store: SecureTokenStore) {
    private val _config = MutableStateFlow(load())
    val config: StateFlow<TerminalConfig?> = _config.asStateFlow()

    val token: String? get() = store.get(KEY_TOKEN)
    val isActivated get() = token != null

    fun save(token: String, config: TerminalConfig) {
        store.put(KEY_TOKEN, token)
        updateConfig(config)
    }

    fun updateConfig(config: TerminalConfig) {
        store.put(KEY_CONFIG, NorthPayJson.encodeToString(TerminalConfig.serializer(), config))
        _config.value = config
    }

    fun clear() {
        store.clear()
        _config.value = null
    }

    private fun load(): TerminalConfig? = store.get(KEY_CONFIG)?.let {
        runCatching { NorthPayJson.decodeFromString(TerminalConfig.serializer(), it) }.getOrNull()
    }

    private companion object {
        const val KEY_TOKEN = "terminal_token"
        const val KEY_CONFIG = "terminal_config"
    }
}
