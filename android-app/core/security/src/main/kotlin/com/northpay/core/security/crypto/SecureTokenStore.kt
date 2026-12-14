package com.northpay.core.security.crypto

import android.content.Context
import java.util.Base64

/** Minimal key-value persistence, so the encryption layer is testable without Android. */
interface KeyValueBackend {
    fun get(key: String): String?
    fun put(key: String, value: String?)
    fun clear()
}

class SharedPreferencesBackend(context: Context, name: String) : KeyValueBackend {
    private val prefs = context.applicationContext.getSharedPreferences(name, Context.MODE_PRIVATE)
    override fun get(key: String): String? = prefs.getString(key, null)
    override fun put(key: String, value: String?) {
        prefs.edit().apply { if (value == null) remove(key) else putString(key, value) }.apply()
    }
    override fun clear() = prefs.edit().clear().apply()
}

/**
 * Secrets at rest (terminal JWT, terminal id): AES-GCM with a Keystore key, the entry name as AAD so
 * ciphertexts cannot be swapped between entries. A value that fails to decrypt (key invalidated, e.g.
 * after a lock-screen reset or a restore onto another device) is dropped, forcing re-activation.
 */
class SecureTokenStore(private val backend: KeyValueBackend, private val aead: Aead) {

    fun put(key: String, value: String?) {
        if (value == null) return backend.put(key, null)
        val ct = aead.encrypt(value.toByteArray(Charsets.UTF_8), key.toByteArray())
        backend.put(key, Base64.getEncoder().encodeToString(ct))
    }

    fun get(key: String): String? {
        val stored = backend.get(key) ?: return null
        return try {
            String(aead.decrypt(Base64.getDecoder().decode(stored), key.toByteArray()), Charsets.UTF_8)
        } catch (e: Exception) {
            backend.put(key, null)
            null
        }
    }

    fun clear() = backend.clear()
}
