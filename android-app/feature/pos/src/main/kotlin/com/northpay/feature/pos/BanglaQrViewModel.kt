package com.northpay.feature.pos

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.northpay.core.commerce.TenderMethod
import com.northpay.core.commerce.TenderPayment
import com.northpay.core.common.AppInfo
import com.northpay.core.common.ids.IdempotencyKeys
import com.northpay.core.data.SaleRepository
import com.northpay.core.data.SettingsRepository
import com.northpay.core.model.CreateSaleRequest
import com.northpay.core.model.PaymentRail
import com.northpay.core.model.TransactionDto
import com.northpay.core.model.TxnState
import com.northpay.core.network.NorthPayApi
import com.northpay.core.network.Payments
import com.northpay.core.network.SubmitResult
import com.northpay.core.network.TerminalCredentials
import com.northpay.core.ui.component.UiError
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
import java.time.Instant
import javax.inject.Inject

sealed interface BanglaQrUiState {
    data object Creating : BanglaQrUiState
    /** QR on screen. [expiresAtMs] drives the countdown. */
    data class Waiting(val payload: String, val reference: String, val expiresAtMs: Long, val tsi: TsiPoll? = null) : BanglaQrUiState
    data class Approved(val payer: String?) : BanglaQrUiState
    data object Expired : BanglaQrUiState
    data class Failed(val error: UiError?) : BanglaQrUiState
}

/** Latest NPSB Transaction Status Inquiry answer, polled while the QR is on screen. */
data class TsiPoll(val status: String, val checkedAtMs: Long, val polls: Int)

data class BanglaQrScreen(val amountPoisha: Long, val merchantName: String, val mid: String, val devBar: Boolean, val ui: BanglaQrUiState)

@HiltViewModel
class BanglaQrViewModel @Inject constructor(
    private val payments: Payments,
    private val api: NorthPayApi,
    private val credentials: TerminalCredentials,
    private val sale: SaleRepository,
    private val feedback: PaymentFeedback,
    settings: SettingsRepository,
    app: AppInfo,
) : ViewModel() {
    private val amount = sale.nextCharge.value
    private val config = credentials.config.value

    private val _state = MutableStateFlow(
        BanglaQrScreen(amount, config?.merchant?.tradeName.orEmpty(), config?.merchant?.mid.orEmpty(), app.devTools && settings.settings.value.devBarVisible, BanglaQrUiState.Creating),
    )
    val state: StateFlow<BanglaQrScreen> = _state.asStateFlow()

    private val effects = Channel<PaymentEffect>(Channel.BUFFERED)
    val effect = effects.receiveAsFlow()
    private var job: Job? = null

    init { start() }

    private fun show(ui: BanglaQrUiState) = _state.update { it.copy(ui = ui) }

    fun start() {
        if (amount <= 0) return
        job?.cancel()
        show(BanglaQrUiState.Creating)
        job = viewModelScope.launch {
            val created = when (val r = payments.sale(CreateSaleRequest(PaymentRail.BANGLA_QR, amount, IdempotencyKeys.newKey()))) {
                is SubmitResult.Done -> r.value.transaction
                is SubmitResult.Rejected -> return@launch show(BanglaQrUiState.Failed(r.error.toUi()))
                is SubmitResult.Unknown -> return@launch show(BanglaQrUiState.Failed(UiError.Network))
            }
            val payload = created.qrPayload
            if (created.state != TxnState.INITIATED || payload == null) return@launch show(BanglaQrUiState.Failed(null))
            val ttl = config?.qrTtlSeconds ?: 300
            val expires = created.qrExpiresAt?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() } ?: (System.currentTimeMillis() + ttl * 1_000L)
            show(BanglaQrUiState.Waiting(payload, created.qrReference.orEmpty(), expires))
            val tsiJob = launch { pollTsi(created.id) }
            val final = try {
                payments.awaitQrResult(created.id, timeoutMs = (expires - System.currentTimeMillis()).coerceAtLeast(5_000))
            } catch (e: IOException) {
                return@launch show(BanglaQrUiState.Failed(e.toUi()))
            } finally {
                tsiJob.cancel()
            }
            finish(final)
        }
    }

    private suspend fun finish(t: TransactionDto) {
        when (t.state) {
            TxnState.CAPTURED, TxnState.AUTHORIZED -> {
                feedback.approved()
                val label = "Bangla QR" + (t.qrPayerInstitution?.let { " · $it" } ?: "")
                val ledger = sale.record(TenderPayment(TenderMethod.BANGLA_QR, amount, t.id, label, atEpochMs = System.currentTimeMillis()))
                show(BanglaQrUiState.Approved(t.qrPayerInstitution))
                delay(1_400)
                effects.send(PaymentEffect.Done(ledger.isComplete))
            }
            TxnState.INITIATED -> { feedback.declined(); show(BanglaQrUiState.Expired) }
            else -> { feedback.declined(); show(BanglaQrUiState.Failed(null)) }
        }
    }

    /** Shows the switch's own view of the payment (TSI) next to the push result, as NPSB requires a status check. */
    private suspend fun pollTsi(id: String) {
        var polls = 0
        while (true) {
            delay(TSI_INTERVAL_MS)
            val r = runCatching { api.tsi(id) }.getOrNull() ?: continue
            polls++
            _state.update { s -> (s.ui as? BanglaQrUiState.Waiting)?.let { s.copy(ui = it.copy(tsi = TsiPoll(r.status, System.currentTimeMillis(), polls))) } ?: s }
        }
    }

    /** Sandbox only: what the customer's bKash app does after scanning. */
    fun simulateCustomerPayment() {
        val w = _state.value.ui as? BanglaQrUiState.Waiting ?: return
        if (!_state.value.devBar) return
        viewModelScope.launch { runCatching { api.sandboxPayQr(w.reference) } }
    }

    fun cancel() {
        if (_state.value.ui is BanglaQrUiState.Approved) return
        job?.cancel()
        effects.trySend(PaymentEffect.Cancelled)
    }

    private companion object {
        const val TSI_INTERVAL_MS = 3_000L
    }
}
