package com.northpay.feature.pos

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.northpay.core.commerce.TenderMethod
import com.northpay.core.commerce.TenderPayment
import com.northpay.core.common.AppInfo
import com.northpay.core.common.ids.IdempotencyKeys
import com.northpay.core.common.money.Poisha
import com.northpay.core.data.SaleRepository
import com.northpay.core.data.SettingsRepository
import com.northpay.core.model.CreateSaleRequest
import com.northpay.core.model.KernelCardResult
import com.northpay.core.model.PaymentRail
import com.northpay.core.model.TxnState
import com.northpay.core.network.ApiException
import com.northpay.core.network.Payments
import com.northpay.core.network.SubmitResult
import com.northpay.core.network.TerminalCredentials
import com.northpay.core.nfc.kernel.CvmRequirement
import com.northpay.core.nfc.kernel.KernelTransactionRequest
import com.northpay.core.nfc.kernel.PinEntry
import com.northpay.core.nfc.kernel.PinResult
import com.northpay.core.nfc.kernel.SoftPosKernelAdapter
import com.northpay.core.nfc.kernel.TryAgainReason
import com.northpay.core.nfc.sandbox.SandboxPinPad
import com.northpay.core.nfc.sandbox.SimulatedTapSource
import com.northpay.core.nfc.sandbox.TestCard
import com.northpay.core.nfc.session.FailureReason
import com.northpay.core.nfc.session.NfcSessionManager
import com.northpay.core.nfc.session.NfcSessionResult
import com.northpay.core.nfc.session.NfcSessionState
import com.northpay.core.ui.component.UiError
import com.northpay.core.ui.component.cardLabel
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.IOException
import javax.inject.Inject

/** Sandbox Dev Bar actions: each drives the real kernel → backend path with a sandbox test card. */
/** Sandbox Dev Bar buttons (spec §6): each drives one card / wallet / outcome through the real kernel → backend path. */
enum class DevAction(val card: TestCard) {
    VISA(TestCard.VISA_CREDIT),
    MASTERCARD(TestCard.MASTERCARD_DEBIT),
    TAKAPAY(TestCard.TAKAPAY_DEBIT),
    UNIONPAY(TestCard.UNIONPAY_DEBIT),
    APPLE_PAY(TestCard.APPLE_PAY_VISA),
    GOOGLE_PAY(TestCard.GOOGLE_PAY_MASTERCARD),
    SAMSUNG_PAY(TestCard.SAMSUNG_PAY_MASTERCARD),
    REQUIRE_PIN(TestCard.PIN_REQUIRED_VISA),
    DECLINE(TestCard.DECLINED_INSUFFICIENT_FUNDS),
    READ_ERROR(TestCard.REMOVED_EARLY),
}

@HiltViewModel
class TapToPayViewModel @Inject constructor(
    private val session: NfcSessionManager,
    private val kernel: SoftPosKernelAdapter,
    private val payments: Payments,
    private val credentials: TerminalCredentials,
    private val feedback: PaymentFeedback,
    private val simulatedTaps: SimulatedTapSource,
    private val sale: SaleRepository,
    settings: SettingsRepository,
    private val app: AppInfo,
) : ViewModel() {
    private val amount = Poisha(sale.nextCharge.value)
    private val config get() = credentials.config.value

    private val _state = MutableStateFlow(
        TapToPayScreen(
            amountPoisha = amount.value,
            merchantName = config?.merchant?.tradeName.orEmpty(),
            sandbox = app.sandbox,
            devBar = app.devTools && settings.settings.value.devBarVisible,
            ui = TapToPayUiState.ReadyToTap(kernel.availability()),
        ),
    )
    val state: StateFlow<TapToPayScreen> = _state.asStateFlow()

    private val effects = Channel<PaymentEffect>(Channel.BUFFERED)
    val effect = effects.receiveAsFlow()

    private val pinPad = SandboxPinPad()
    private var pinDigits = CharArray(0)
    private var pinCard: KernelCardResult? = null
    private var duplicateCard: KernelCardResult? = null
    private var job: Job? = null
    private var reading = false

    init {
        viewModelScope.launch {
            session.state.collect { s -> if (reading) mapSession(s)?.let(::show) }
        }
        start()
    }

    private fun show(ui: TapToPayUiState) = _state.update { it.copy(ui = ui) }

    /** Arms the reader for a new read (first tap, or Try Again). */
    fun start() {
        if (amount.value <= 0) return
        job?.cancel()
        wipePin()
        session.reset()
        reading = true
        show(TapToPayUiState.ReadyToTap(kernel.availability()))
        job = viewModelScope.launch { readAndAuthorize() }
    }

    private suspend fun readAndAuthorize() {
        val cfg = config
        val request = KernelTransactionRequest(
            amount = amount,
            cvmLimit = Poisha(cfg?.merchant?.cvmLimitPoisha ?: 0),
            merchantCategoryCode = cfg?.merchant?.mcc ?: "0000",
            terminalId = cfg?.tid.orEmpty(),
        )
        val result = session.read(request)
        reading = false
        when (result) {
            is NfcSessionResult.Success -> {
                feedback.cardRead()
                if (result.cvmRequirement == CvmRequirement.ONLINE_PIN) requestPin(result.card) else authorize(result.card)
            }
            is NfcSessionResult.Duplicate -> {
                duplicateCard = result.card
                show(TapToPayUiState.DuplicateTap(result.card.label()))
            }
            is NfcSessionResult.Failure -> when (val s = result.state) {
                NfcSessionState.Cancelled -> Unit
                else -> {
                    feedback.declined()
                    show(TapToPayUiState.ReadError(failureReason(s)))
                }
            }
            NfcSessionResult.Busy -> Unit
        }
    }

    private fun mapSession(s: NfcSessionState): TapToPayUiState? = when (s) {
        is NfcSessionState.WaitingForCard -> TapToPayUiState.ReadyToTap(kernel.availability())
        NfcSessionState.Reading -> TapToPayUiState.Reading
        is NfcSessionState.PresentCardAgain -> TapToPayUiState.ReadError(
            when (s.reason) {
                TryAgainReason.CARD_REMOVED -> ReadErrorReason.CARD_MOVED
                TryAgainReason.MULTIPLE_CARDS -> ReadErrorReason.MULTIPLE_CARDS
                TryAgainReason.COMMUNICATION_ERROR -> ReadErrorReason.COMMUNICATION
            },
            readerArmed = true,
        )
        is NfcSessionState.Unavailable -> TapToPayUiState.ReadError(ReadErrorReason.NFC_OFF)
        else -> null // terminal states are handled from the session result
    }

    private fun failureReason(s: NfcSessionState): ReadErrorReason = when (s) {
        NfcSessionState.TimedOut -> ReadErrorReason.TIMED_OUT
        is NfcSessionState.Unavailable -> ReadErrorReason.NFC_OFF
        is NfcSessionState.Failed -> when (s.reason) {
            FailureReason.TOO_MANY_RETRIES -> ReadErrorReason.CARD_MOVED
            FailureReason.CARD_NOT_SUPPORTED -> ReadErrorReason.NOT_SUPPORTED
            FailureReason.DECLINED_BY_CARD -> ReadErrorReason.NOT_A_PAYMENT_CARD
            FailureReason.KERNEL_ERROR -> ReadErrorReason.GENERIC
        }
        else -> ReadErrorReason.GENERIC
    }

    private suspend fun authorize(card: KernelCardResult) {
        show(TapToPayUiState.Authorizing)
        val key = IdempotencyKeys.newKey()
        when (val r = payments.sale(CreateSaleRequest(PaymentRail.CONTACTLESS, amount.value, key, card))) {
            is SubmitResult.Done -> {
                val t = r.value.transaction
                if (t.state == TxnState.CAPTURED || t.state == TxnState.AUTHORIZED) approved(t.id, card.label())
                else declined(DeclineKind.Issuer(t.responseCode))
            }
            is SubmitResult.Rejected -> declined(DeclineKind.Error(r.error.toUi()))
            is SubmitResult.Unknown -> declined(DeclineKind.Unconfirmed)
        }
    }

    private suspend fun approved(transactionId: String, label: String) {
        feedback.approved()
        val ledger = sale.record(TenderPayment(TenderMethod.TAP_TO_PAY, amount.value, transactionId, label, atEpochMs = System.currentTimeMillis()))
        show(TapToPayUiState.Approved(label))
        delay(APPROVED_HOLD_MS)
        effects.send(PaymentEffect.Done(ledger.isComplete))
    }

    private fun declined(kind: DeclineKind) {
        feedback.declined()
        show(TapToPayUiState.Declined(kind))
    }

    // ── PIN-on-glass (sandbox pad; a certified MPoC SDK supplies its own PIN screen) ──
    /**
     * A certified kernel shows its own PIN screen and hands back ciphertext; only the sandbox kernel uses
     * the in-app stand-in pad below.
     */
    private suspend fun requestPin(card: KernelCardResult) {
        if (kernel.pinEntry != PinEntry.KERNEL) return startPin(card)
        show(TapToPayUiState.Authorizing)
        when (val result = kernel.captureOnlinePin(card)) {
            is PinResult.Captured -> authorize(kernel.completeOnlinePin(card, result))
            else -> show(TapToPayUiState.ReadError(ReadErrorReason.PIN_CANCELLED))
        }
    }

    private fun startPin(card: KernelCardResult) {
        wipePin()
        pinCard = card
        show(TapToPayUiState.PinRequired(pinPad.shuffledDigits(), 0))
    }

    fun pinDigit(d: Int) {
        val st = _state.value.ui as? TapToPayUiState.PinRequired ?: return
        if (pinDigits.size >= 12 || d !in 0..9) return
        val next = pinDigits.copyOf(pinDigits.size + 1).also { it[it.size - 1] = '0' + d }
        wipePin(keepCard = true)
        pinDigits = next
        show(st.copy(entered = pinDigits.size))
    }

    fun pinClear() {
        val st = _state.value.ui as? TapToPayUiState.PinRequired ?: return
        wipePin(keepCard = true)
        show(st.copy(entered = 0))
    }

    fun pinSubmit() {
        val st = _state.value.ui as? TapToPayUiState.PinRequired ?: return
        val card = pinCard ?: return
        if (!st.canSubmit) return
        val digits = pinDigits
        pinDigits = CharArray(0)
        val result = pinPad.submit(digits) // zeroes `digits`
        pinCard = null
        job = viewModelScope.launch {
            when (result) {
                is PinResult.Captured -> authorize(kernel.completeOnlinePin(card, result))
                else -> show(TapToPayUiState.ReadError(ReadErrorReason.PIN_CANCELLED))
            }
        }
    }

    private fun wipePin(keepCard: Boolean = false) {
        pinDigits.fill('\u0000')
        pinDigits = CharArray(0)
        if (!keepCard) pinCard = null
    }

    // ── duplicates, retry, cancel ──
    fun confirmDuplicate() {
        val card = duplicateCard ?: return
        duplicateCard = null
        session.clearDuplicateHistory()
        job = viewModelScope.launch { authorize(card) }
    }

    /** Try Again: if the reader is still armed just go back to the tap prompt, else re-arm it. */
    fun tryAgain() {
        val ui = _state.value.ui
        if (ui is TapToPayUiState.ReadError && ui.readerArmed && session.isActive) show(TapToPayUiState.ReadyToTap(kernel.availability())) else start()
    }

    fun cancel() {
        if (_state.value.ui is TapToPayUiState.Authorizing || _state.value.ui is TapToPayUiState.Approved) return // never abandon an in-flight auth
        stop()
        effects.trySend(PaymentEffect.Cancelled)
    }

    fun switchToQr() {
        if (_state.value.ui is TapToPayUiState.Authorizing || _state.value.ui is TapToPayUiState.Approved) return
        stop()
        effects.trySend(PaymentEffect.SwitchToQr)
    }

    private fun stop() {
        reading = false
        job?.cancel()
        wipePin()
        session.reset()
    }

    // ── Sandbox Dev Bar ──
    fun dev(action: DevAction) {
        if (!_state.value.devBar) return
        val card = action.card
        viewModelScope.launch {
            if (!simulatedTaps.isWaiting) {
                val ui = _state.value.ui
                if (ui is TapToPayUiState.Authorizing || ui is TapToPayUiState.Approved || ui is TapToPayUiState.PinRequired) return@launch
                start()
                repeat(20) { if (!simulatedTaps.isWaiting) delay(25) }
            }
            simulatedTaps.tap(card)
        }
    }

    override fun onCleared() {
        stop()
        super.onCleared()
    }

    private fun KernelCardResult.label() = cardLabel(scheme.name, walletType?.name, maskedPan.takeLast(4))

    private companion object {
        const val APPROVED_HOLD_MS = 1_600L
    }
}

internal fun IOException.toUi(): UiError = if (this is ApiException) UiError.Api(code, detail) else UiError.Network

