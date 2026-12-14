package com.northpay.feature.pos

import com.northpay.core.nfc.kernel.ReaderAvailability
import com.northpay.core.ui.component.UiError

/**
 * Everything the Tap to Pay takeover can show. One sealed hierarchy, rendered by one screen, so
 * every transition (and every preview) is explicit.
 */
sealed interface TapToPayUiState {
    /** Reader armed: gentle rings, "Hold card or phone here". */
    data class ReadyToTap(val reader: ReaderAvailability = ReaderAvailability.READY) : TapToPayUiState

    /** Card in the field: fast ripple, "Keep holding…", haptic pulse. */
    data object Reading : TapToPayUiState

    /**
     * Above the CVM limit with a physical card: PIN-on-glass. Only the digit COUNT reaches the UI;
     * digits stay in the view model's CharArray and are wiped on submit / cancel.
     */
    data class PinRequired(val keypad: List<Int>, val entered: Int) : TapToPayUiState {
        val canSubmit get() = entered in 4..12
    }

    /** Waiting for the issuer: spinner, "Authorizing with bank…". */
    data object Authorizing : TapToPayUiState

    /** Full emerald takeover, check animation, chime; auto-advances to the receipt. */
    data class Approved(val methodLabel: String) : TapToPayUiState

    /** The issuer (or NorthPay) said no. */
    data class Declined(val kind: DeclineKind) : TapToPayUiState

    /** The card couldn't be read. [readerArmed]: the reader is still waiting, the customer can just tap again. */
    data class ReadError(val reason: ReadErrorReason, val readerArmed: Boolean = false) : TapToPayUiState

    /** The same card just paid the same amount: confirm before charging again. */
    data class DuplicateTap(val methodLabel: String) : TapToPayUiState
}

sealed interface DeclineKind {
    data class Issuer(val responseCode: String?) : DeclineKind
    data class Error(val error: UiError) : DeclineKind
    /** Network failed after the request may have reached the switch: check history before charging again. */
    data object Unconfirmed : DeclineKind
}

enum class ReadErrorReason { CARD_MOVED, MULTIPLE_CARDS, COMMUNICATION, NOT_SUPPORTED, NOT_A_PAYMENT_CARD, TIMED_OUT, NFC_OFF, PIN_CANCELLED, GENERIC }

/** Screen model: the state plus the facts the header and Dev Bar need. */
data class TapToPayScreen(
    val amountPoisha: Long,
    val merchantName: String,
    val sandbox: Boolean,
    val devBar: Boolean,
    val ui: TapToPayUiState,
)

sealed interface PaymentEffect {
    /** Payment recorded. [saleComplete] false = split tender, more to pay. */
    data class Done(val saleComplete: Boolean) : PaymentEffect
    data object Cancelled : PaymentEffect
    data object SwitchToQr : PaymentEffect
}
