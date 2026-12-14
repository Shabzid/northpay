package com.northpay.core.nfc

import com.northpay.core.common.money.Poisha
import com.northpay.core.model.CardScheme
import com.northpay.core.model.CvmMethod
import com.northpay.core.model.KernelCardResult
import com.northpay.core.nfc.kernel.CvmRequirement
import com.northpay.core.nfc.kernel.EndReason
import com.northpay.core.nfc.kernel.KernelDescriptor
import com.northpay.core.nfc.kernel.KernelEvent
import com.northpay.core.nfc.kernel.KernelOutcome
import com.northpay.core.nfc.kernel.KernelTransactionRequest
import com.northpay.core.nfc.kernel.PinResult
import com.northpay.core.nfc.kernel.ReaderAvailability
import com.northpay.core.nfc.kernel.SoftPosKernelAdapter
import com.northpay.core.nfc.kernel.TryAgainReason
import com.northpay.core.nfc.session.FailureReason
import com.northpay.core.nfc.session.NfcSessionConfig
import com.northpay.core.nfc.session.NfcSessionManager
import com.northpay.core.nfc.session.NfcSessionResult
import com.northpay.core.nfc.session.NfcSessionState
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertTrue

class NfcSessionManagerTest {
    private fun card(token: String = "tok_aaaaaaaaaaaaaaaa") = KernelCardResult(
        scheme = CardScheme.VISA, maskedPan = "476173******0119", panToken = token, aid = "A0000000031010",
        tvr = "0000000000", cvm = CvmMethod.NO_CVM, encryptedEmvBlob = "sandbox.x",
    )

    private val request = KernelTransactionRequest(Poisha(150_000), Poisha(500_000), merchantCategoryCode = "5411", terminalId = "NP000001")

    /** Kernel whose outcomes are scripted; each read optionally waits [readDelayMs] (time until a card is presented). */
    private class FakeKernel(
        var availability: ReaderAvailability = ReaderAvailability.READY,
        val script: ArrayDeque<suspend () -> KernelOutcome> = ArrayDeque(),
    ) : SoftPosKernelAdapter {
        var reads = 0
        var active = 0
        override val descriptor = KernelDescriptor("fake", "test", "1", certified = false, supportedSchemes = setOf(CardScheme.VISA))
        override fun availability() = availability
        override suspend fun readCard(request: KernelTransactionRequest, onEvent: (KernelEvent) -> Unit): KernelOutcome {
            reads++
            active++
            try {
                onEvent(KernelEvent.WaitingForCard)
                val next = script.removeFirstOrNull() ?: return awaitCancellation()
                return next().also { onEvent(KernelEvent.CardDetected) }
            } finally {
                active-- // the reader is always disarmed
            }
        }
        override suspend fun completeOnlinePin(card: KernelCardResult, pin: PinResult.Captured) = card
    }

    private fun TestScope.manager(kernel: FakeKernel, config: NfcSessionConfig = NfcSessionConfig()) =
        NfcSessionManager(kernel, config, clock = { testScheduler.currentTime })

    @Test fun `successful read publishes CardRead`() = runTest {
        val k = FakeKernel(script = ArrayDeque(listOf({ delay(2_000); KernelOutcome.OnlineRequest(card(), CvmRequirement.NONE) })))
        val m = manager(k)
        val r = m.read(request)
        assertEquals(NfcSessionResult.Success(card(), CvmRequirement.NONE), r)
        assertEquals(NfcSessionState.CardRead(card(), CvmRequirement.NONE), m.state.value)
        assertEquals(0, k.active)
    }

    @Test fun `times out when no card is presented and disarms the reader`() = runTest {
        val k = FakeKernel()
        val m = manager(k, NfcSessionConfig(cardTimeoutMs = 30_000))
        val r = async { m.read(request) }
        advanceTimeBy(29_999); runCurrent()
        assertIs<NfcSessionState.WaitingForCard>(m.state.value)
        advanceTimeBy(2)
        assertEquals(NfcSessionResult.Failure(NfcSessionState.TimedOut), r.await())
        assertEquals(0, k.active)
    }

    @Test fun `retries after try-again and keeps the original deadline`() = runTest {
        val k = FakeKernel(script = ArrayDeque(listOf(
            { delay(10_000); KernelOutcome.TryAgain(TryAgainReason.CARD_REMOVED) },
            { delay(10_000); KernelOutcome.TryAgain(TryAgainReason.MULTIPLE_CARDS) },
            { delay(10_000); KernelOutcome.OnlineRequest(card(), CvmRequirement.ONLINE_PIN) },
        )))
        val m = manager(k)
        val states = mutableListOf<NfcSessionState>()
        val job = launch { m.state.collect { states += it } }
        assertEquals(NfcSessionResult.Success(card(), CvmRequirement.ONLINE_PIN), m.read(request))
        job.cancel()
        assertEquals(3, k.reads)
        val again = states.filterIsInstance<NfcSessionState.PresentCardAgain>()
        assertEquals(listOf(2, 3), again.map { it.attempt })
        assertTrue(again.all { it.deadlineAtMs == 60_000L })
    }

    @Test fun `gives up after too many retries`() = runTest {
        val k = FakeKernel(script = ArrayDeque(List(10) { { KernelOutcome.TryAgain(TryAgainReason.COMMUNICATION_ERROR) } }))
        val r = manager(k, NfcSessionConfig(maxRetries = 2)).read(request)
        assertEquals(NfcSessionResult.Failure(NfcSessionState.Failed(FailureReason.TOO_MANY_RETRIES, retryable = true)), r)
        assertEquals(3, k.reads)
    }

    @Test fun `deadline also bounds the retries`() = runTest {
        val k = FakeKernel(script = ArrayDeque(List(10) { { delay(25_000); KernelOutcome.TryAgain(TryAgainReason.CARD_REMOVED) } }))
        assertEquals(NfcSessionResult.Failure(NfcSessionState.TimedOut), manager(k).read(request))
        assertEquals(3, k.reads)
    }

    @Test fun `same card and amount within the window is a duplicate tap`() = runTest {
        val k = FakeKernel(script = ArrayDeque(List(4) { { KernelOutcome.OnlineRequest(card(), CvmRequirement.NONE) } }))
        val m = manager(k, NfcSessionConfig(duplicateWindowMs = 20_000))
        assertIs<NfcSessionResult.Success>(m.read(request))
        advanceTimeBy(5_000)
        val dup = assertIs<NfcSessionResult.Duplicate>(m.read(request))
        assertEquals(0L, dup.previousAtMs)
        assertIs<NfcSessionState.DuplicateTap>(m.state.value)
        // Different amount is a new sale, not a duplicate.
        assertIs<NfcSessionResult.Success>(m.read(request.copy(amount = Poisha(99_00))))
        // After the window expires the same card/amount is allowed again.
        advanceTimeBy(30_000)
        assertIs<NfcSessionResult.Success>(m.read(request))
    }

    @Test fun `a second start while reading is rejected as busy`() = runTest {
        val k = FakeKernel()
        val m = manager(k)
        val first = async { m.read(request) }
        runCurrent()
        assertEquals(NfcSessionResult.Busy, m.read(request))
        assertEquals(1, k.reads)
        first.cancel()
    }

    @Test fun `cancel leaves Cancelled, disarms, and reset returns to Idle`() = runTest {
        val k = FakeKernel()
        val m = manager(k)
        val job = launch { m.read(request) }
        runCurrent()
        job.cancel(); job.join()
        assertEquals(NfcSessionState.Cancelled, m.state.value)
        assertEquals(0, k.active)
        m.reset()
        assertEquals(NfcSessionState.Idle, m.state.value)
    }

    @Test fun `kernel crash recovers to a retryable failure and the next read works`() = runTest {
        val gate = CompletableDeferred<Unit>()
        val k = FakeKernel(script = ArrayDeque(listOf(
            { error("kernel exploded") },
            { gate.complete(Unit); KernelOutcome.OnlineRequest(card(), CvmRequirement.NONE) },
        )))
        val m = manager(k)
        assertEquals(NfcSessionResult.Failure(NfcSessionState.Failed(FailureReason.KERNEL_ERROR, true)), m.read(request))
        m.reset()
        assertIs<NfcSessionResult.Success>(m.read(request))
        assertTrue(gate.isCompleted)
    }

    @Test fun `end application and offline decline`() = runTest {
        val k = FakeKernel(script = ArrayDeque(listOf(
            { KernelOutcome.EndApplication(EndReason.NO_SUPPORTED_APPLICATION) },
            { KernelOutcome.Declined("offline") },
        )))
        val m = manager(k)
        assertEquals(NfcSessionResult.Failure(NfcSessionState.Failed(FailureReason.CARD_NOT_SUPPORTED, true)), m.read(request))
        assertEquals(NfcSessionResult.Failure(NfcSessionState.Failed(FailureReason.DECLINED_BY_CARD, false)), m.read(request))
    }

    @Test fun `NFC off is reported without arming the reader`() = runTest {
        val k = FakeKernel(availability = ReaderAvailability.NFC_DISABLED)
        assertEquals(NfcSessionResult.Failure(NfcSessionState.Unavailable(ReaderAvailability.NFC_DISABLED)), manager(k).read(request))
        assertEquals(0, k.reads)
    }
}
