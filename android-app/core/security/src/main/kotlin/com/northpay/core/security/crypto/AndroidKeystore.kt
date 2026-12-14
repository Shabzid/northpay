package com.northpay.core.security.crypto

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.security.keystore.StrongBoxUnavailableException
import com.northpay.core.common.log.SecureLog
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.spec.ECGenParameterSpec
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * Hardware-backed keys in the Android Keystore. Key material never enters app memory: StrongBox when
 * the device has one, otherwise the TEE. Keys are bound to this app and wiped on uninstall.
 */
object AndroidKeystore {
    private const val PROVIDER = "AndroidKeyStore"
    private const val TAG = "Keystore"

    fun keyStore(): KeyStore = KeyStore.getInstance(PROVIDER).apply { load(null) }

    /** AES-256-GCM key for encrypting stored tokens. */
    fun aesKey(alias: String): SecretKey {
        (keyStore().getKey(alias, null) as? SecretKey)?.let { return it }
        return withStrongBoxFallback { strongBox ->
            KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, PROVIDER).apply {
                init(
                    KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                        .setKeySize(256)
                        .setRandomizedEncryptionRequired(true)
                        .setIsStrongBoxBacked(strongBox)
                        .build(),
                )
            }.generateKey()
        }
    }

    /** EC P-256 signing key for device binding (terminal request signatures). */
    fun ecSigningKey(alias: String): PrivateKey {
        (keyStore().getKey(alias, null) as? PrivateKey)?.let { return it }
        return withStrongBoxFallback { strongBox ->
            KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, PROVIDER).apply {
                initialize(
                    KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN)
                        .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
                        .setDigests(KeyProperties.DIGEST_SHA256)
                        .setIsStrongBoxBacked(strongBox)
                        .build(),
                )
            }.generateKeyPair().private
        }
    }

    fun delete(alias: String) = runCatching { keyStore().deleteEntry(alias) }

    private fun <T> withStrongBoxFallback(generate: (strongBox: Boolean) -> T): T =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            try {
                generate(true)
            } catch (e: StrongBoxUnavailableException) {
                SecureLog.i(TAG, "StrongBox unavailable, using TEE")
                generate(false)
            }
        } else {
            generate(false)
        }
}

/** [AesGcmAead] over a Keystore key: the Keystore generates the IV itself. */
class KeystoreAead(alias: String) : AesGcmAead({ AndroidKeystore.aesKey(alias) }) {
    override fun newIvSpec(): javax.crypto.spec.GCMParameterSpec? = null
}
