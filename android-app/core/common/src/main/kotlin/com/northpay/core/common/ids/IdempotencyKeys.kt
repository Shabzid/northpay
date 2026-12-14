package com.northpay.core.common.ids

import java.security.SecureRandom

/**
 * Client-generated idempotency keys (backend: 16-128 chars of [A-Za-z0-9_-]).
 * One key per payment attempt: a retried request after a network failure re-uses the SAME key so
 * the backend returns the original result instead of charging twice.
 */
object IdempotencyKeys {
    private val random = SecureRandom()
    private const val ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"

    fun random(length: Int = 24): String = buildString(length) {
        repeat(length) { append(ALPHABET[random.nextInt(ALPHABET.length)]) }
    }

    fun newKey(prefix: String = "np"): String = "${prefix}_${random(32)}"

    private val VALID = Regex("^[A-Za-z0-9_-]{16,128}$")
    fun isValid(key: String) = VALID.matches(key)
}
