package com.northpay.core.security.signing

import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/**
 * Terminal request signing, the client half of backend/src/auth/device-signature.ts:
 *
 *   canonical = METHOD \n PATH(+query) \n TIMESTAMP \n NONCE \n hex(SHA-256(raw body))
 *
 * sent as `x-np-timestamp`, `x-np-nonce` (single use, 16+ chars) and `x-np-signature` (base64 DER).
 * A stolen bearer token is useless without the hardware-bound key.
 */
class RequestSigning(private val signer: DeviceSigner, private val clock: () -> Long = System::currentTimeMillis) {
    private val random = SecureRandom()

    data class Headers(val timestamp: String, val nonce: String, val signature: String) {
        fun asMap() = mapOf(HEADER_TIMESTAMP to timestamp, HEADER_NONCE to nonce, HEADER_SIGNATURE to signature)
    }

    fun sign(method: String, pathWithQuery: String, body: ByteArray): Headers {
        val ts = clock().toString()
        val nonce = newNonce()
        val sig = signer.sign(canonical(method, pathWithQuery, ts, nonce, body).toByteArray(Charsets.UTF_8))
        return Headers(ts, nonce, Base64.getEncoder().encodeToString(sig))
    }

    private fun newNonce(): String {
        val b = ByteArray(18).also(random::nextBytes)
        return Base64.getUrlEncoder().withoutPadding().encodeToString(b) // 24 chars
    }

    companion object {
        const val HEADER_TIMESTAMP = "x-np-timestamp"
        const val HEADER_NONCE = "x-np-nonce"
        const val HEADER_SIGNATURE = "x-np-signature"

        fun canonical(method: String, pathWithQuery: String, timestamp: String, nonce: String, body: ByteArray): String =
            listOf(method.uppercase(), pathWithQuery, timestamp, nonce, sha256Hex(body)).joinToString("\n")

        fun sha256Hex(data: ByteArray): String =
            MessageDigest.getInstance("SHA-256").digest(data).joinToString("") { "%02x".format(it) }
    }
}
