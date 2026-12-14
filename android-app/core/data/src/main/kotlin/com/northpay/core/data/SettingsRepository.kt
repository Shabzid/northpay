package com.northpay.core.data

import android.content.SharedPreferences
import com.northpay.core.commerce.BusinessMode
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.security.MessageDigest
import java.security.SecureRandom

data class AppSettings(
    val businessMode: BusinessMode = BusinessMode.RETAIL,
    val staffLockEnabled: Boolean = false,
    val devBarVisible: Boolean = true,
    val vatByDefault: Boolean = false,
)

/** Non-secret device preferences. The staff passcode is stored only as a salted SHA-256. */
class SettingsRepository(private val prefs: SharedPreferences) {
    private val _settings = MutableStateFlow(load())
    val settings: StateFlow<AppSettings> = _settings.asStateFlow()

    private val _locked = MutableStateFlow(_settings.value.staffLockEnabled)
    val locked: StateFlow<Boolean> = _locked.asStateFlow()

    fun setBusinessMode(mode: BusinessMode) = edit { putString(K_MODE, mode.name) }
    fun setDevBarVisible(visible: Boolean) = edit { putBoolean(K_DEVBAR, visible) }
    fun setVatByDefault(enabled: Boolean) = edit { putBoolean(K_VAT, enabled) }

    fun enableStaffLock(passcode: CharArray) {
        require(passcode.size in 4..8 && passcode.all { it in '0'..'9' })
        val salt = ByteArray(16).also(SecureRandom()::nextBytes)
        val hash = hash(salt, passcode)
        passcode.fill('\u0000')
        edit { putBoolean(K_LOCK, true).putString(K_SALT, salt.hex()).putString(K_HASH, hash) }
    }

    fun disableStaffLock() {
        edit { putBoolean(K_LOCK, false).remove(K_SALT).remove(K_HASH) }
        _locked.value = false
    }

    fun lock() {
        if (_settings.value.staffLockEnabled) _locked.value = true
    }

    fun unlock(passcode: CharArray): Boolean {
        val salt = prefs.getString(K_SALT, null)?.unhex()
        val stored = prefs.getString(K_HASH, null)
        val ok = salt != null && stored != null && MessageDigest.isEqual(hash(salt, passcode).toByteArray(), stored.toByteArray())
        passcode.fill('\u0000')
        if (ok) _locked.value = false
        return ok
    }

    private fun edit(block: SharedPreferences.Editor.() -> SharedPreferences.Editor) {
        prefs.edit().block().apply()
        _settings.value = load()
    }

    private fun load() = AppSettings(
        businessMode = prefs.getString(K_MODE, null)?.let { runCatching { BusinessMode.valueOf(it) }.getOrNull() } ?: BusinessMode.RETAIL,
        staffLockEnabled = prefs.getBoolean(K_LOCK, false),
        devBarVisible = prefs.getBoolean(K_DEVBAR, true),
        vatByDefault = prefs.getBoolean(K_VAT, false),
    )

    private fun hash(salt: ByteArray, passcode: CharArray): String {
        val md = MessageDigest.getInstance("SHA-256")
        md.update(salt)
        passcode.forEach { md.update(it.code.toByte()) }
        return md.digest().hex()
    }

    private fun ByteArray.hex() = joinToString("") { "%02x".format(it) }
    private fun String.unhex() = chunked(2).map { it.toInt(16).toByte() }.toByteArray()

    private companion object {
        const val K_MODE = "business_mode"
        const val K_LOCK = "staff_lock"
        const val K_SALT = "staff_lock_salt"
        const val K_HASH = "staff_lock_hash"
        const val K_DEVBAR = "dev_bar"
        const val K_VAT = "vat_default"
    }
}
