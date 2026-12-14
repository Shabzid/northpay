package com.northpay.core.nfc.kernel

import com.northpay.core.common.money.Poisha
import com.northpay.core.model.CardScheme
import com.northpay.core.model.KernelCardResult

/**
 * The PCI MPoC boundary.
 *
 * Everything that touches cardholder data (RF protocol, GPO / READ RECORD, ODA, ARQC generation,
 * PIN encryption) lives BEHIND this interface, inside a certified MPoC SDK in production. What comes
 * out is only [KernelCardResult]: masked PAN, an irreversible token, AID, TVR, CVM and an opaque
 * encrypted blob for the acquirer. App code never sees a PAN, Track 2, expiry, CVV or PIN.
 *
 * Implementations:
 *  - [com.northpay.core.nfc.sandbox.MockEmvNfcAdapter]: sandbox/debug only; SELECT-only card access.
 *  - [com.northpay.core.nfc.certified.MpocSdkKernelAdapter]: wraps a certified vendor SDK
 *    (Visa / Mastercard / UnionPay / TakaPay kernels) through [com.northpay.core.nfc.certified.MpocSdkBridge].
 */
interface SoftPosKernelAdapter {
    val descriptor: KernelDescriptor

    fun availability(): ReaderAvailability

    /**
     * Arm the reader, wait for ONE card, run the contactless flow and disarm the reader.
     * Cancel the calling coroutine to abort; the reader must be disarmed on every exit path.
     */
    suspend fun readCard(request: KernelTransactionRequest, onEvent: (KernelEvent) -> Unit): KernelOutcome

    /**
     * Who shows the PIN-on-glass keypad. A certified kernel owns PIN entry ([PinEntry.KERNEL]): the app then
     * calls [captureOnlinePin] and must not draw a keypad of its own. Only the sandbox kernel lets the app
     * show its stand-in pad, and [KernelPolicy] refuses that in a release build.
     */
    val pinEntry: PinEntry get() = PinEntry.APP_SANDBOX_PAD

    /** Run the kernel's own certified PIN entry. Called only when [pinEntry] is [PinEntry.KERNEL]. */
    suspend fun captureOnlinePin(card: KernelCardResult): PinResult = PinResult.Cancelled

    /**
     * Attach an online PIN captured by the PIN-on-glass component to the kernel result. The encrypted PIN
     * goes inside the kernel's encrypted blob; the returned card reports `cvm = ONLINE_PIN`.
     */
    suspend fun completeOnlinePin(card: KernelCardResult, pin: PinResult.Captured): KernelCardResult
}

data class KernelDescriptor(
    val id: String,
    val vendor: String,
    val version: String,
    /** True only for a PCI MPoC-certified kernel. Release builds refuse anything else. */
    val certified: Boolean,
    val supportedSchemes: Set<CardScheme>,
)

/** Where the online PIN is entered. */
enum class PinEntry {
    /** The app's [com.northpay.core.nfc.sandbox.SandboxPinPad]: sandbox and debug builds only. */
    APP_SANDBOX_PAD,

    /** The certified SDK's isolated PIN component. Required in release builds. */
    KERNEL,
}

enum class ReaderAvailability { READY, NFC_DISABLED, NFC_UNSUPPORTED, SIMULATED_ONLY }

enum class KernelTransactionType { PURCHASE, REFUND }

data class KernelTransactionRequest(
    val amount: Poisha,
    /** Contactless CVM required limit (merchant config from the backend). */
    val cvmLimit: Poisha,
    val type: KernelTransactionType = KernelTransactionType.PURCHASE,
    val currencyNumeric: String = "050",
    val merchantCategoryCode: String,
    val terminalId: String,
)

sealed interface KernelEvent {
    data object WaitingForCard : KernelEvent
    data object CardDetected : KernelEvent
    data object Processing : KernelEvent
    /** All card data read: the cardholder can remove the card (EMV "Card Read OK"). */
    data object RemoveCard : KernelEvent
}

/** What the cardholder must still do after the card was read. */
enum class CvmRequirement {
    /** Below the CVM limit, or verified on the consumer device (CDCVM). */
    NONE,
    /** Above the limit on a physical card: online PIN through PIN-on-glass. */
    ONLINE_PIN,
}

sealed interface KernelOutcome {
    /** Card read; send to the acquirer for online authorisation (after the CVM step if required). */
    data class OnlineRequest(val card: KernelCardResult, val cvmRequirement: CvmRequirement) : KernelOutcome

    /** EMV "Try Again": present the card again (removed too early, collision, RF error). */
    data class TryAgain(val reason: TryAgainReason) : KernelOutcome

    /** EMV "End Application": this card cannot be used for this transaction. */
    data class EndApplication(val reason: EndReason) : KernelOutcome

    /** Offline decline by the card or kernel. */
    data class Declined(val reason: String) : KernelOutcome
}

enum class TryAgainReason { CARD_REMOVED, MULTIPLE_CARDS, COMMUNICATION_ERROR }

enum class EndReason { NO_SUPPORTED_APPLICATION, NOT_A_PAYMENT_CARD, KERNEL_ERROR }

/** Result of the PIN-on-glass step. The PIN itself never leaves the PIN component in clear. */
sealed interface PinResult {
    /** [encryptedPinData] is opaque ciphertext produced inside the certified PIN component. */
    data class Captured(val encryptedPinData: String) : PinResult
    data object Cancelled : PinResult
    data object TimedOut : PinResult
}
