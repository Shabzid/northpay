package com.northpay.core.nfc.session

import com.northpay.core.common.log.SecureLog
import com.northpay.core.common.money.Poisha
import com.northpay.core.model.KernelCardResult
import com.northpay.core.nfc.kernel.CvmRequirement
import com.northpay.core.nfc.kernel.EndReason
import com.northpay.core.nfc.kernel.KernelEvent
import com.northpay.core.nfc.kernel.KernelOutcome
import com.northpay.core.nfc.kernel.KernelTransactionRequest
import com.northpay.core.nfc.kernel.ReaderAvailability
import com.northpay.core.nfc.kernel.SoftPosKernelAdapter
import com.northpay.core.nfc.kernel.TryAgainReason
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withTimeoutOrNull

data class NfcSessionConfig(
    /** How long the tap zone waits for a card before giving up. */
    val cardTimeoutMs: Long = 60_000,
    /** EMV "Try Again" outcomes tolerated before the session fails. */
    val maxRetries: Int = 3,
    /** The same card for the same amount within this window is treated as an accidental double tap. */
    val duplicateWindowMs: Long = 20_000,
)

sealed interface NfcSessionState {
    data object Idle : NfcSessionState
    data class Unavailable(val availability: ReaderAvailability) : NfcSessionState
    data class WaitingForCard(val attempt: Int, val deadlineAtMs: Long) : NfcSessionState
    data object Reading : NfcSessionState
    data class PresentCardAgain(val reason: TryAgainReason, val attempt: Int, val deadlineAtMs: Long) : NfcSessionState
    data class CardRead(val card: KernelCardResult, val cvmRequirement: CvmRequirement) : NfcSessionState
    data class DuplicateTap(val card: KernelCardResult, val previousAtMs: Long) : NfcSessionState
    data class Failed(val reason: FailureReason, val retryable: Boolean) : NfcSessionState
    data object TimedOut : NfcSessionState
    data object Cancelled : NfcSessionState
}

enum class FailureReason { TOO_MANY_RETRIES, CARD_NOT_SUPPORTED, DECLINED_BY_CARD, KERNEL_ERROR }

/** Terminal result of one [NfcSessionManager.read] call (same information as the final state). */
sealed interface NfcSessionResult {
    data class Success(val card: KernelCardResult, val cvmRequirement: CvmRequirement) : NfcSessionResult
    data class Duplicate(val card: KernelCardResult, val previousAtMs: Long) : NfcSessionResult
    data class Failure(val state: NfcSessionState) : NfcSessionResult
    /** A session is already running: a second tap/start never starts a parallel read. */
    data object Busy : NfcSessionResult
}

/**
 * Owns the lifecycle of one card read around a [SoftPosKernelAdapter]:
 *  - detection: arms the kernel and publishes [state] for the animated tap zone;
 *  - timeout: gives up after [NfcSessionConfig.cardTimeoutMs] (the deadline survives retries);
 *  - retry: EMV "Try Again" outcomes re-arm the reader up to [NfcSessionConfig.maxRetries] times;
 *  - duplicate-tap prevention: one read at a time (single flight), and the same card + amount
 *    within [NfcSessionConfig.duplicateWindowMs] of a successful read is flagged, not re-submitted;
 *  - clean recovery: every exit path (success, failure, timeout, cancel, crash) leaves a terminal
 *    state and the kernel has disarmed the reader; [reset] returns to [NfcSessionState.Idle].
 */
class NfcSessionManager(
    private val kernel: SoftPosKernelAdapter,
    private val config: NfcSessionConfig = NfcSessionConfig(),
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private val _state = MutableStateFlow<NfcSessionState>(NfcSessionState.Idle)
    val state: StateFlow<NfcSessionState> = _state.asStateFlow()

    private val singleFlight = Mutex()
    private val recentReads = ArrayDeque<RecentRead>()

    private data class RecentRead(val panToken: String, val amount: Poisha, val atMs: Long)

    val isActive get() = singleFlight.isLocked

    suspend fun read(request: KernelTransactionRequest): NfcSessionResult {
        if (!singleFlight.tryLock()) return NfcSessionResult.Busy
        try {
            return runSession(request)
        } finally {
            singleFlight.unlock()
        }
    }

    /** Back to Idle after the UI has consumed a terminal state. No-op while a read is running. */
    fun reset() {
        if (!isActive) _state.value = NfcSessionState.Idle
    }

    /** Forget recent reads (e.g. after the merchant confirms an intentional second payment). */
    fun clearDuplicateHistory() = synchronized(recentReads) { recentReads.clear() }

    private suspend fun runSession(request: KernelTransactionRequest): NfcSessionResult {
        val availability = kernel.availability()
        if (availability == ReaderAvailability.NFC_DISABLED || availability == ReaderAvailability.NFC_UNSUPPORTED) {
            return fail(NfcSessionState.Unavailable(availability))
        }
        val deadline = clock() + config.cardTimeoutMs
        var attempt = 1
        _state.value = NfcSessionState.WaitingForCard(attempt, deadline)
        try {
            while (true) {
                val remaining = deadline - clock()
                val outcome = if (remaining <= 0) null else withTimeoutOrNull(remaining) {
                    kernel.readCard(request) { event -> onKernelEvent(event) }
                }
                when (outcome) {
                    null -> return fail(NfcSessionState.TimedOut)
                    is KernelOutcome.OnlineRequest -> return succeed(request, outcome)
                    is KernelOutcome.TryAgain -> {
                        if (attempt > config.maxRetries) return fail(NfcSessionState.Failed(FailureReason.TOO_MANY_RETRIES, retryable = true))
                        attempt++
                        _state.value = NfcSessionState.PresentCardAgain(outcome.reason, attempt, deadline)
                    }
                    is KernelOutcome.EndApplication -> return fail(
                        NfcSessionState.Failed(
                            if (outcome.reason == EndReason.KERNEL_ERROR) FailureReason.KERNEL_ERROR else FailureReason.CARD_NOT_SUPPORTED,
                            retryable = true,
                        ),
                    )
                    is KernelOutcome.Declined -> return fail(NfcSessionState.Failed(FailureReason.DECLINED_BY_CARD, retryable = false))
                }
            }
        } catch (e: CancellationException) {
            _state.value = NfcSessionState.Cancelled
            throw e
        } catch (e: Exception) {
            SecureLog.e(TAG, "Kernel failure", e)
            return fail(NfcSessionState.Failed(FailureReason.KERNEL_ERROR, retryable = true))
        }
    }

    private fun onKernelEvent(event: KernelEvent) {
        if (event == KernelEvent.CardDetected || event == KernelEvent.Processing) _state.value = NfcSessionState.Reading
    }

    private fun succeed(request: KernelTransactionRequest, outcome: KernelOutcome.OnlineRequest): NfcSessionResult {
        val now = clock()
        val previous = synchronized(recentReads) {
            while (recentReads.isNotEmpty() && now - recentReads.first().atMs > config.duplicateWindowMs) recentReads.removeFirst()
            recentReads.lastOrNull { it.panToken == outcome.card.panToken && it.amount == request.amount }
                .also { if (it == null) recentReads.addLast(RecentRead(outcome.card.panToken, request.amount, now)) }
        }
        if (previous != null) {
            _state.value = NfcSessionState.DuplicateTap(outcome.card, previous.atMs)
            return NfcSessionResult.Duplicate(outcome.card, previous.atMs)
        }
        _state.value = NfcSessionState.CardRead(outcome.card, outcome.cvmRequirement)
        return NfcSessionResult.Success(outcome.card, outcome.cvmRequirement)
    }

    private fun fail(state: NfcSessionState): NfcSessionResult {
        _state.value = state
        return NfcSessionResult.Failure(state)
    }

    private companion object {
        const val TAG = "NfcSession"
    }
}
