package com.northpay.core.nfc.sandbox

import com.northpay.core.nfc.kernel.PinResult
import java.security.SecureRandom
import java.util.Base64

/**
 * Sandbox stand-in for the certified PIN-on-glass component.
 *
 * Real MPoC PIN entry encrypts each digit inside the SDK's isolated component (randomised keypad,
 * secure display, attestation-bound keys); the app only ever receives ciphertext. Here the digits are
 * checked for length and then WIPED: nothing derived from them leaves this object, the result is a
 * random reference. The keypad layout is shuffled for the PIN screen, as MPoC requires.
 */
class SandboxPinPad(private val random: SecureRandom = SecureRandom()) {

    fun shuffledDigits(): List<Int> = (0..9).shuffled(random)

    /** Consumes and zeroes [digits]. */
    fun submit(digits: CharArray): PinResult {
        try {
            if (digits.size !in 4..12 || digits.any { it !in '0'..'9' }) return PinResult.Cancelled
            val ref = ByteArray(16).also(random::nextBytes)
            return PinResult.Captured("sbxpin." + Base64.getUrlEncoder().withoutPadding().encodeToString(ref))
        } finally {
            digits.fill('\u0000')
        }
    }
}
