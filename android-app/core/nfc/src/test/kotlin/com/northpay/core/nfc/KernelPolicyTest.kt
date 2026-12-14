package com.northpay.core.nfc

import com.northpay.core.model.CardScheme
import com.northpay.core.model.CvmMethod
import com.northpay.core.model.KernelCardResult
import com.northpay.core.nfc.certified.MpocSdkBridge
import com.northpay.core.nfc.certified.MpocSdkKernelAdapter
import com.northpay.core.nfc.certified.NotIntegratedMpocSdk
import com.northpay.core.nfc.kernel.KernelDescriptor
import com.northpay.core.nfc.kernel.KernelEvent
import com.northpay.core.nfc.kernel.KernelOutcome
import com.northpay.core.nfc.kernel.KernelPolicy
import com.northpay.core.nfc.kernel.KernelTransactionRequest
import com.northpay.core.nfc.kernel.PinEntry
import com.northpay.core.nfc.kernel.PinResult
import com.northpay.core.nfc.kernel.ReaderAvailability
import com.northpay.core.nfc.kernel.SoftPosKernelAdapter
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertSame

class KernelPolicyTest {
    private val card = KernelCardResult(
        scheme = CardScheme.VISA, maskedPan = "476173******0119", panToken = "tok_aaaaaaaaaaaaaaaa", aid = "A0000000031010",
        tvr = "0000000000", cvm = CvmMethod.NO_CVM, encryptedEmvBlob = "sdk.x",
    )

    /** A kernel claiming certification but leaving PIN entry to the app, as a careless integration might. */
    private class CertifiedButAppPin : SoftPosKernelAdapter {
        override val descriptor = KernelDescriptor("bad", "x", "1", certified = true, supportedSchemes = emptySet())
        override fun availability() = ReaderAvailability.READY
        override suspend fun readCard(request: KernelTransactionRequest, onEvent: (KernelEvent) -> Unit): KernelOutcome = error("unused")
        override suspend fun completeOnlinePin(card: KernelCardResult, pin: PinResult.Captured) = card
    }

    private class RecordingSdk : MpocSdkBridge {
        var pinRequests = 0
        override val vendor = "test"
        override val sdkVersion = "1"
        override val schemes = setOf(CardScheme.VISA)
        override fun isReady() = ReaderAvailability.READY
        override suspend fun transact(request: KernelTransactionRequest, onEvent: (KernelEvent) -> Unit) = error("unused")
        override suspend fun captureOnlinePin(card: KernelCardResult): PinResult = PinResult.Captured("sdk-cipher").also { pinRequests++ }
        override suspend fun attachPin(card: KernelCardResult, pin: PinResult.Captured) = card.copy(cvm = CvmMethod.ONLINE_PIN)
    }

    @Test
    fun releaseRefusesAKernelThatLetsTheAppTakeThePin() {
        assertFailsWith<KernelPolicy.UncertifiedKernelException> { KernelPolicy.requireAllowed(CertifiedButAppPin(), releaseBuild = true) }
        // Debug builds may use the sandbox pad.
        val k = CertifiedButAppPin()
        assertSame(k, KernelPolicy.requireAllowed(k, releaseBuild = false))
    }

    @Test
    fun certifiedSdkAdapterOwnsPinEntryAndPassesRelease() = runTest {
        val sdk = RecordingSdk()
        val adapter = MpocSdkKernelAdapter(sdk)
        assertEquals(PinEntry.KERNEL, adapter.pinEntry)
        assertSame(adapter, KernelPolicy.requireAllowed(adapter, releaseBuild = true))
        assertEquals(PinResult.Captured("sdk-cipher"), adapter.captureOnlinePin(card))
        assertEquals(1, sdk.pinRequests)
    }

    @Test
    fun notIntegratedSdkPassesPolicyButCannotReadCards() {
        val adapter = KernelPolicy.requireAllowed(MpocSdkKernelAdapter(NotIntegratedMpocSdk()), releaseBuild = true)
        assertEquals(ReaderAvailability.NFC_UNSUPPORTED, adapter.availability())
    }
}
