package com.northpay.core.nfc.emv

import com.northpay.core.model.CardScheme

/**
 * Registered Application Provider IDs (first 5 bytes of an AID) for the schemes accepted in Bangladesh.
 *
 * TAKAPAY: Bangladesh's domestic card scheme (operated with NPSB / Bangladesh Bank). Its RID is not
 * published here; the value below is a clearly-proprietary `F0...` placeholder used ONLY by the
 * sandbox simulator. Replace it with the official AID from the scheme before certification.
 */
object KnownAids {
    const val TAKAPAY_PLACEHOLDER_RID = "F04E50544B"

    private val RID_TO_SCHEME = mapOf(
        "A000000003" to CardScheme.VISA,
        "A000000004" to CardScheme.MASTERCARD,
        "A000000333" to CardScheme.UNIONPAY,
        "A000000025" to CardScheme.AMEX,
        TAKAPAY_PLACEHOLDER_RID to CardScheme.TAKAPAY,
    )

    fun schemeFor(aidHex: String): CardScheme =
        RID_TO_SCHEME[aidHex.uppercase().take(10)] ?: CardScheme.UNKNOWN

    fun isSupported(aidHex: String, supported: Set<CardScheme>) = schemeFor(aidHex).let { it != CardScheme.UNKNOWN && it in supported }
}
