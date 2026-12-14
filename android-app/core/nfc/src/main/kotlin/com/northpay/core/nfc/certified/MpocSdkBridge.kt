package com.northpay.core.nfc.certified

import com.northpay.core.model.CardScheme
import com.northpay.core.model.KernelCardResult
import com.northpay.core.nfc.kernel.CvmRequirement
import com.northpay.core.nfc.kernel.KernelDescriptor
import com.northpay.core.nfc.kernel.KernelEvent
import com.northpay.core.nfc.kernel.KernelOutcome
import com.northpay.core.nfc.kernel.KernelTransactionRequest
import com.northpay.core.nfc.kernel.PinEntry
import com.northpay.core.nfc.kernel.PinResult
import com.northpay.core.nfc.kernel.ReaderAvailability
import com.northpay.core.nfc.kernel.SoftPosKernelAdapter

/**
 * PRODUCTION HOOK: the seam where a PCI MPoC-certified SDK plugs in (e.g. a Visa / Mastercard /
 * UnionPay / TakaPay kernel bundle from the acquirer's SoftPOS vendor).
 *
 * Implement this with the vendor SDK. The vendor SDK owns the NFC reader, kernel processing, PIN-on-glass
 * and attestation of its own runtime; the bridge only maps its callbacks to NorthPay types. See
 * docs/MPOC_INTEGRATION_GUIDE.md (Phase 5).
 */
interface MpocSdkBridge {
    val vendor: String
    val sdkVersion: String
    val schemes: Set<CardScheme>

    fun isReady(): ReaderAvailability

    /** Run one contactless transaction inside the SDK; map its events/outcome. */
    suspend fun transact(request: KernelTransactionRequest, onEvent: (KernelEvent) -> Unit): SdkOutcome

    /** Ask the SDK's PIN CVM component for an online PIN; returns ciphertext only. */
    suspend fun captureOnlinePin(card: KernelCardResult): PinResult

    /** Rebuild the SDK's outbound payload with the encrypted PIN block. */
    suspend fun attachPin(card: KernelCardResult, pin: PinResult.Captured): KernelCardResult

    sealed interface SdkOutcome {
        data class Approved(val card: KernelCardResult, val pinRequired: Boolean) : SdkOutcome
        data class Other(val outcome: KernelOutcome) : SdkOutcome
    }
}

/** [SoftPosKernelAdapter] over a certified SDK. */
class MpocSdkKernelAdapter(private val sdk: MpocSdkBridge) : SoftPosKernelAdapter {
    override val descriptor = KernelDescriptor(
        id = "mpoc:${sdk.vendor}",
        vendor = sdk.vendor,
        version = sdk.sdkVersion,
        certified = true,
        supportedSchemes = sdk.schemes,
    )

    override fun availability() = sdk.isReady()

    /** The SDK's certified PIN component takes the PIN; the app never draws a keypad. */
    override val pinEntry = PinEntry.KERNEL

    override suspend fun captureOnlinePin(card: KernelCardResult): PinResult = sdk.captureOnlinePin(card)

    override suspend fun readCard(request: KernelTransactionRequest, onEvent: (KernelEvent) -> Unit): KernelOutcome =
        when (val o = sdk.transact(request, onEvent)) {
            is MpocSdkBridge.SdkOutcome.Approved -> KernelOutcome.OnlineRequest(o.card, if (o.pinRequired) CvmRequirement.ONLINE_PIN else CvmRequirement.NONE)
            is MpocSdkBridge.SdkOutcome.Other -> o.outcome
        }

    override suspend fun completeOnlinePin(card: KernelCardResult, pin: PinResult.Captured) = sdk.attachPin(card, pin)
}

/**
 * Bound in release builds until a vendor SDK is integrated: it reports itself certified (so the
 * policy check passes) but can never read a card, so a release build cannot silently fall back to
 * the sandbox kernel.
 */
class NotIntegratedMpocSdk : MpocSdkBridge {
    override val vendor = "not-integrated"
    override val sdkVersion = "0"
    override val schemes = emptySet<CardScheme>()
    override fun isReady() = ReaderAvailability.NFC_UNSUPPORTED
    override suspend fun transact(request: KernelTransactionRequest, onEvent: (KernelEvent) -> Unit): MpocSdkBridge.SdkOutcome =
        error("No PCI MPoC SDK integrated. See docs/MPOC_INTEGRATION_GUIDE.md")
    override suspend fun captureOnlinePin(card: KernelCardResult): PinResult = PinResult.Cancelled
    override suspend fun attachPin(card: KernelCardResult, pin: PinResult.Captured) = error("No PCI MPoC SDK integrated")
}
