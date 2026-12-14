package com.northpay.core.security.crypto

import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Authenticated encryption. [aad] binds the ciphertext to its purpose (e.g. the preference key). */
interface Aead {
    fun encrypt(plaintext: ByteArray, aad: ByteArray): ByteArray
    fun decrypt(ciphertext: ByteArray, aad: ByteArray): ByteArray
}

/**
 * AES-256-GCM with a random 96-bit IV. Output: version(1) | iv(12) | ciphertext+tag.
 * Same layout as the backend's field encryption (lib/crypto.ts).
 */
open class AesGcmAead(private val keyProvider: () -> SecretKey) : Aead {
    private val random = SecureRandom()

    override fun encrypt(plaintext: ByteArray, aad: ByteArray): ByteArray {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        val spec = newIvSpec()
        if (spec == null) cipher.init(Cipher.ENCRYPT_MODE, keyProvider()) else cipher.init(Cipher.ENCRYPT_MODE, keyProvider(), spec)
        cipher.updateAAD(aad)
        val iv = cipher.iv
        check(iv.size == IV_BYTES) { "Unexpected IV length" }
        return byteArrayOf(VERSION) + iv + cipher.doFinal(plaintext)
    }

    override fun decrypt(ciphertext: ByteArray, aad: ByteArray): ByteArray {
        require(ciphertext.size > 1 + IV_BYTES + 16 && ciphertext[0] == VERSION) { "Unsupported ciphertext" }
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, keyProvider(), GCMParameterSpec(128, ciphertext, 1, IV_BYTES))
        cipher.updateAAD(aad)
        return cipher.doFinal(ciphertext, 1 + IV_BYTES, ciphertext.size - 1 - IV_BYTES)
    }

    /** Software keys need an explicit IV; Keystore keys generate their own (randomized encryption). */
    protected open fun newIvSpec(): GCMParameterSpec? = GCMParameterSpec(128, ByteArray(IV_BYTES).also(random::nextBytes))

    companion object {
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val IV_BYTES = 12
        const val VERSION: Byte = 1
    }
}
