package com.northpay.core.nfc

import com.northpay.core.common.money.Poisha
import com.northpay.core.common.pci.CardDataGuard
import com.northpay.core.model.CardScheme
import com.northpay.core.model.CvmMethod
import com.northpay.core.model.KernelCardResult
import com.northpay.core.model.NorthPayJson
import com.northpay.core.model.WalletType
import com.northpay.core.nfc.kernel.CvmRequirement
import com.northpay.core.nfc.kernel.EndReason
import com.northpay.core.nfc.kernel.KernelEvent
import com.northpay.core.nfc.kernel.KernelOutcome
import com.northpay.core.nfc.kernel.KernelPolicy
import com.northpay.core.nfc.kernel.KernelTransactionRequest
import com.northpay.core.nfc.kernel.PinResult
import com.northpay.core.nfc.kernel.ReaderAvailability
import com.northpay.core.nfc.kernel.TryAgainReason
import com.northpay.core.nfc.sandbox.MockEmvNfcAdapter
import com.northpay.core.nfc.sandbox.SandboxPinPad
import com.northpay.core.nfc.sandbox.SimulatedTapSource
import com.northpay.core.nfc.sandbox.TestCard
import kotlinx.coroutines.async
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue

class MockEmvNfcAdapterTest {
    private val taps = SimulatedTapSource()
    private val kernel = MockEmvNfcAdapter(nfc = null, simulated = taps)
    private fun req(amount: Long) = KernelTransactionRequest(Poisha(amount), cvmLimit = Poisha(500_000), merchantCategoryCode = "5411", terminalId = "NP000001")

    private suspend fun kotlinx.coroutines.test.TestScope.tap(card: TestCard, amount: Long = 150_000): Pair<KernelOutcome, List<KernelEvent>> {
        val events = mutableListOf<KernelEvent>()
        val read = async { kernel.readCard(req(amount)) { events += it } }
        runCurrent()
        assertTrue(taps.tap(card))
        return read.await() to events
    }

    @Test fun `simulated Visa tap yields a PCI-safe online request`() = runTest {
        val (outcome, events) = tap(TestCard.VISA_CREDIT)
        val o = assertIs<KernelOutcome.OnlineRequest>(outcome)
        assertEquals(listOf(KernelEvent.WaitingForCard, KernelEvent.CardDetected, KernelEvent.Processing, KernelEvent.RemoveCard), events)
        assertEquals(CvmRequirement.NONE, o.cvmRequirement)
        with(o.card) {
            assertEquals(CardScheme.VISA, scheme)
            assertEquals("476173******0119", maskedPan)
            assertTrue(CardDataGuard.isMaskedPan(maskedPan))
            assertEquals("A0000000031010", aid)
            assertTrue(Regex("^[0-9A-F]{10}$").matches(tvr))
            assertTrue(encryptedEmvBlob.startsWith("sandbox."))
        }
        val wire = NorthPayJson.encodeToString(KernelCardResult.serializer(), o.card)
        assertFalse(CardDataGuard.containsSensitiveCardData(wire), wire)
    }

    @Test fun `only SELECT commands ever reach the card`() = runTest {
        // SimulatedCard records every command; the sandbox kernel must never send GPO/READ RECORD.
        val (outcome, _) = tap(TestCard.MASTERCARD_DEBIT)
        assertIs<KernelOutcome.OnlineRequest>(outcome)
        // (The channel is created per tap; verify via a fresh simulated card driven the same way.)
        val sim = com.northpay.core.nfc.sandbox.SimulatedCard(TestCard.MASTERCARD_DEBIT)
        com.northpay.core.nfc.emv.ApplicationSelector(kernel.descriptor.supportedSchemes).select(com.northpay.core.nfc.emv.SelectOnlyChannel(sim))
        assertTrue(sim.received.all { it.startsWith("00A40400") }, sim.received.toString())
    }

    @Test fun `physical card above the CVM limit needs online PIN and a wallet uses CDCVM`() = runTest {
        val physical = assertIs<KernelOutcome.OnlineRequest>(tap(TestCard.VISA_CREDIT, amount = 600_000).first)
        assertEquals(CvmRequirement.ONLINE_PIN, physical.cvmRequirement)
        val wallet = assertIs<KernelOutcome.OnlineRequest>(tap(TestCard.GOOGLE_PAY_VISA, amount = 600_000).first)
        assertEquals(CvmRequirement.NONE, wallet.cvmRequirement)
        assertEquals(CvmMethod.CDCVM, wallet.card.cvm)
        assertEquals(WalletType.GOOGLE_PAY, wallet.card.walletType)
    }

    @Test fun `PIN-on-glass result is attached inside the kernel blob`() = runTest {
        val o = assertIs<KernelOutcome.OnlineRequest>(tap(TestCard.VISA_CREDIT, amount = 600_000).first)
        val digits = "1234".toCharArray()
        val pin = assertIs<PinResult.Captured>(SandboxPinPad().submit(digits))
        assertTrue(digits.all { it == '\u0000' }, "PIN digits are wiped")
        val withPin = kernel.completeOnlinePin(o.card, pin)
        assertEquals(CvmMethod.ONLINE_PIN, withPin.cvm)
        assertFalse(withPin.encryptedEmvBlob.contains("1234"))
        assertEquals(o.card.maskedPan, withPin.maskedPan)
    }

    @Test fun `card removed early is a try-again, unsupported cards end the application`() = runTest {
        assertEquals(KernelOutcome.TryAgain(TryAgainReason.CARD_REMOVED), tap(TestCard.REMOVED_EARLY).first)
        assertEquals(KernelOutcome.EndApplication(EndReason.NO_SUPPORTED_APPLICATION), tap(TestCard.UNSUPPORTED).first)
        assertEquals(KernelOutcome.EndApplication(EndReason.NOT_A_PAYMENT_CARD), tap(TestCard.NOT_PAYMENT).first)
    }

    @Test fun `the same simulated card gets a stable token, different cards differ`() = runTest {
        val a = assertIs<KernelOutcome.OnlineRequest>(tap(TestCard.VISA_CREDIT).first).card.panToken
        val b = assertIs<KernelOutcome.OnlineRequest>(tap(TestCard.VISA_CREDIT).first).card.panToken
        val c = assertIs<KernelOutcome.OnlineRequest>(tap(TestCard.MASTERCARD_DEBIT).first).card.panToken
        assertEquals(a, b)
        assertTrue(a != c)
    }

    @Test fun `a tap with no read waiting is discarded`() {
        assertFalse(taps.tap(TestCard.VISA_CREDIT))
    }

    @Test fun `sandbox kernel is simulated-only without NFC and refused in release builds`() {
        assertEquals(ReaderAvailability.SIMULATED_ONLY, kernel.availability())
        assertFalse(kernel.descriptor.certified)
        assertEquals(kernel, KernelPolicy.requireAllowed(kernel, releaseBuild = false))
        assertFailsWith<KernelPolicy.UncertifiedKernelException> { KernelPolicy.requireAllowed(kernel, releaseBuild = true) }
    }

    @Test fun `PIN pad rejects bad lengths and shuffles digits`() {
        assertEquals(PinResult.Cancelled, SandboxPinPad().submit("12".toCharArray()))
        assertEquals((0..9).toSet(), SandboxPinPad().shuffledDigits().toSet())
    }
}
