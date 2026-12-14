package com.northpay.core.common

import com.northpay.core.common.ids.IdempotencyKeys
import com.northpay.core.common.log.SecureLog
import com.northpay.core.common.pci.CardDataGuard
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class CardDataGuardTest {
    @Test fun `masked PAN format`() {
        assertTrue(CardDataGuard.isMaskedPan("476173******0119"))
        assertFalse(CardDataGuard.isMaskedPan("4761739001010119"))
        assertFalse(CardDataGuard.isMaskedPan("4761******"))
    }

    @Test fun `detects Luhn-valid PANs and Track 2, not merchant ids`() {
        assertTrue(CardDataGuard.containsSensitiveCardData("card 4111111111111111 ok"))
        assertTrue(CardDataGuard.containsSensitiveCardData("4111111111111111=29121011000"))
        assertFalse(CardDataGuard.containsSensitiveCardData("MID NP0000000000001"))
        assertFalse(CardDataGuard.containsSensitiveCardData("ts 1765699200000")) // epoch millis, not Luhn
    }

    @Test fun `redacts before anything reaches the log sink`() {
        val written = mutableListOf<String>()
        SecureLog.sink = SecureLog.Sink { _, _, msg, err -> written += msg; err?.message?.let(written::add) }
        try {
            SecureLog.e("t", "declined 4111111111111111", IllegalStateException("body 4111111111111111"))
        } finally {
            SecureLog.sink = SecureLog.Sink.NONE
        }
        assertEquals(listOf("declined [REDACTED_PAN]", "IllegalStateException: body [REDACTED_PAN]"), written)
    }

    @Test fun `forbidden field names mirror the backend list`() {
        listOf("pan", "cardNumber", "track2", "track2EquivalentData", "cvv", "pinBlock", "pin", "expiryDate")
            .forEach { assertTrue(CardDataGuard.isForbiddenField(it), it) }
        listOf("maskedPan", "panToken", "panLast4", "aid", "tvr").forEach { assertFalse(CardDataGuard.isForbiddenField(it), it) }
    }

    @Test fun `idempotency keys satisfy the backend schema`() {
        repeat(50) { assertTrue(IdempotencyKeys.isValid(IdempotencyKeys.newKey())) }
    }
}
