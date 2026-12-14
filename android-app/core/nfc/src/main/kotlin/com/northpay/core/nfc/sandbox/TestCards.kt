package com.northpay.core.nfc.sandbox

import com.northpay.core.model.CardScheme
import com.northpay.core.model.WalletType
import com.northpay.core.nfc.emv.KnownAids

/**
 * Sandbox test cards for simulated taps (emulators, demos, automated tests).
 *
 * These are NOT card numbers: a profile only has the public AID / label a card would announce in its
 * PPSE, a scheme test BIN and the last 4 digits shown on receipts. There is no full PAN to leak.
 */
enum class TestCard(
    val displayName: String,
    val aid: String,
    val label: String,
    val scheme: CardScheme,
    val testBin: String,
    val last4: String,
    val wallet: WalletType? = null,
    val behaviour: Behaviour = Behaviour.NORMAL,
    /** Sandbox only: forces cardholder verification (online PIN) whatever the amount. */
    val forcePin: Boolean = false,
    /**
     * Sandbox only: an ISO 8583 response code the sandbox acquirer returns for this card, carried in
     * the `sandbox.` EMV envelope. The production switch never sees a sandbox envelope.
     */
    val sandboxResponseCode: String? = null,
) {
    VISA_CREDIT("Visa credit", "A0000000031010", "VISA CREDIT", CardScheme.VISA, "476173", "0119"),
    MASTERCARD_DEBIT("Mastercard debit", "A0000000041010", "DEBIT MASTERCARD", CardScheme.MASTERCARD, "541333", "4111"),
    UNIONPAY_DEBIT("UnionPay debit", "A000000333010101", "UnionPay Debit", CardScheme.UNIONPAY, "622126", "8888"),
    TAKAPAY_DEBIT("TakaPay debit", KnownAids.TAKAPAY_PLACEHOLDER_RID + "0101", "TAKAPAY", CardScheme.TAKAPAY, "999901", "1029"),
    AMEX("American Express", "A000000025010801", "AMERICAN EXPRESS", CardScheme.AMEX, "374245", "1001"),
    GOOGLE_PAY_VISA("Google Pay (Visa)", "A0000000031010", "VISA", CardScheme.VISA, "476173", "7788", WalletType.GOOGLE_PAY),
    GOOGLE_PAY_MASTERCARD("Google Pay (Mastercard)", "A0000000041010", "MASTERCARD", CardScheme.MASTERCARD, "541333", "3344", WalletType.GOOGLE_PAY),
    SAMSUNG_PAY_MASTERCARD("Samsung Pay (Mastercard)", "A0000000041010", "MASTERCARD", CardScheme.MASTERCARD, "541333", "6612", WalletType.SAMSUNG_PAY),
    APPLE_PAY_VISA("Apple Pay (Visa)", "A0000000031010", "VISA", CardScheme.VISA, "476173", "4242", WalletType.APPLE_PAY),

    /** Dev Bar "Require PIN": always asks for online PIN. */
    PIN_REQUIRED_VISA("Visa (PIN required)", "A0000000031010", "VISA DEBIT", CardScheme.VISA, "476173", "0042", forcePin = true),
    /** Dev Bar "Decline": the issuer answers 51 Insufficient funds. */
    DECLINED_INSUFFICIENT_FUNDS("Visa (insufficient funds)", "A0000000031010", "VISA DEBIT", CardScheme.VISA, "476173", "0051", sandboxResponseCode = "51"),

    /** Leaves the field after PPSE: exercises the EMV "Try Again" path. */
    REMOVED_EARLY("Card removed too early", "A0000000031010", "VISA CREDIT", CardScheme.VISA, "476173", "0119", behaviour = Behaviour.REMOVED_AFTER_PPSE),
    /** Offers only an AID no supported scheme owns. */
    UNSUPPORTED("Unsupported card", "A0000001523010", "DISCOVER", CardScheme.UNKNOWN, "601100", "0004", behaviour = Behaviour.NORMAL),
    /** A transit / access card with no PPSE. */
    NOT_PAYMENT("Not a payment card", "", "", CardScheme.UNKNOWN, "000000", "0000", behaviour = Behaviour.NO_PPSE);

    enum class Behaviour { NORMAL, REMOVED_AFTER_PPSE, NO_PPSE }

    val maskedPan: String get() = testBin + "******" + last4

    companion object {
        /** Cards shown in the "simulate tap" picker. */
        val PICKER = listOf(VISA_CREDIT, MASTERCARD_DEBIT, UNIONPAY_DEBIT, TAKAPAY_DEBIT, AMEX, GOOGLE_PAY_VISA, SAMSUNG_PAY_MASTERCARD, APPLE_PAY_VISA, PIN_REQUIRED_VISA, DECLINED_INSUFFICIENT_FUNDS, REMOVED_EARLY, UNSUPPORTED)
    }
}
