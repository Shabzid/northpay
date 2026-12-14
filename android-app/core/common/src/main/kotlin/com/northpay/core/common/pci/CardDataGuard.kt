package com.northpay.core.common.pci

/**
 * PCI MPoC boundary helpers, mirroring packages/shared-types/src/pci.ts.
 *
 * The app never receives a full PAN, Track 2 or CVV from the kernel; these checks are a second line
 * of defence so that nothing card-like is ever logged, persisted or sent to the backend.
 */
object CardDataGuard {
    /** First-6 / last-4 masked PAN, e.g. 476173******0119. */
    private val MASKED_PAN = Regex("""^\d{0,6}\*{3,13}\d{4}$""")

    // Digit runs not glued to letters/digits, so identifiers such as MIDs (NP + 13 digits) are not flagged.
    private val PAN_CANDIDATE = Regex("""(?<![\dA-Za-z])\d{13,19}(?![\dA-Za-z])""")
    private val TRACK2_CANDIDATE = Regex("""(?<![\dA-Za-z])\d{13,19}[=D]\d{4}\d{3}""", RegexOption.IGNORE_CASE)

    /** Field names that must never appear in persisted models, API payloads or logs. */
    /** Same list as FORBIDDEN_CARD_FIELD_PATTERNS in shared-types (the backend rejects these names). */
    private val FORBIDDEN_FIELDS = listOf(
        "^pan$", "^(full|clear|plain|raw)_?pan$", "^card_?number$", "^primary_?account_?number$",
        "track_?[12]", "^cvv2?$", "^cvc2?$", "^cid$", "pin_?block", "^pin$", "^expiry|^exp_?date|^expiration",
    ).map { Regex(it, RegexOption.IGNORE_CASE) }

    fun isMaskedPan(s: String): Boolean = s.length in 13..19 && MASKED_PAN.matches(s)

    fun isForbiddenField(name: String): Boolean = FORBIDDEN_FIELDS.any { it.containsMatchIn(name) }

    fun luhnValid(digits: String): Boolean {
        var sum = 0
        var double = false
        for (i in digits.indices.reversed()) {
            var d = digits[i] - '0'
            if (d !in 0..9) return false
            if (double) { d *= 2; if (d > 9) d -= 9 }
            sum += d
            double = !double
        }
        return sum % 10 == 0
    }

    /** True if [text] contains something that looks like a Luhn-valid PAN or Track 2 data. */
    fun containsSensitiveCardData(text: String): Boolean =
        TRACK2_CANDIDATE.containsMatchIn(text) || PAN_CANDIDATE.findAll(text).any { luhnValid(it.value) }

    /** Replace PAN / Track 2 lookalikes with a placeholder. Used by the app logger. */
    fun redact(text: String): String = TRACK2_CANDIDATE.replace(text, "[REDACTED_TRACK2]").let { t ->
        PAN_CANDIDATE.replace(t) { m -> if (luhnValid(m.value)) "[REDACTED_PAN]" else m.value }
    }
}
