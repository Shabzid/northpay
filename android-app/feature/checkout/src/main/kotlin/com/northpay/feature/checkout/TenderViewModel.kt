package com.northpay.feature.checkout

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.northpay.core.commerce.CashTender
import com.northpay.core.commerce.TenderMethod
import com.northpay.core.commerce.TenderPayment
import com.northpay.core.data.CashLedger
import com.northpay.core.data.SaleRepository
import com.northpay.core.nfc.kernel.ReaderAvailability
import com.northpay.core.nfc.kernel.SoftPosKernelAdapter
import com.northpay.core.common.AppInfo
import com.northpay.core.common.ids.IdempotencyKeys
import com.northpay.core.model.PaymentLinkRequest
import com.northpay.core.network.ApiException
import com.northpay.core.network.NorthPayApi
import com.northpay.core.security.integrity.DeviceIntegrityGuard
import com.northpay.core.security.integrity.IntegrityReport
import com.northpay.core.ui.component.UiError
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.IOException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import javax.inject.Inject

data class TenderUiState(
    val totalPoisha: Long = 0,
    val paidPoisha: Long = 0,
    val remainingPoisha: Long = 0,
    /** What the next payment type will charge (a split portion, or the whole balance). */
    val chargePoisha: Long = 0,
    val payments: List<TenderPayment> = emptyList(),
    val reader: ReaderAvailability = ReaderAvailability.READY,
    val link: LinkUi = LinkUi.Idle,
    /** Local root / debugger / emulator findings. WARN shows a banner; BLOCK is enforced on the Tap screen and by the backend. */
    val integrity: IntegrityReport.Verdict = IntegrityReport.Verdict.ALLOW,
    val devTools: Boolean = false,
) {
    val isSplitPortion get() = chargePoisha in 1 until remainingPoisha
    val canTender get() = chargePoisha > 0
}

/** A hosted payment page (`/pay/<reference>`) for a customer who is not at the counter. */
sealed interface LinkUi {
    data object Idle : LinkUi
    data object Creating : LinkUi
    /** Shared and waiting; [status] is the latest NPSB TSI answer (PENDING / PAID / EXPIRED / FAILED). */
    data class Ready(val url: String, val transactionId: String, val reference: String, val amountPoisha: Long, val status: String = "PENDING") : LinkUi
    data class Failed(val error: UiError) : LinkUi
}

sealed interface TenderEffect {
    data class Paid(val saleComplete: Boolean) : TenderEffect
}

@HiltViewModel
class TenderViewModel @Inject constructor(
    private val sale: SaleRepository,
    private val kernel: SoftPosKernelAdapter,
    private val api: NorthPayApi,
    integrityGuard: DeviceIntegrityGuard,
    app: AppInfo,
) : ViewModel() {
    private val reader = MutableStateFlow(kernel.availability())
    private val link = MutableStateFlow<LinkUi>(LinkUi.Idle)
    private val integrity = runCatching { integrityGuard.evaluate().verdict }.getOrDefault(IntegrityReport.Verdict.ALLOW)
    private val devTools = app.devTools
    private val effects = Channel<TenderEffect>(Channel.BUFFERED)
    val effect = effects.receiveAsFlow()
    private var linkJob: Job? = null

    val state: StateFlow<TenderUiState> = combine(sale.ledger, sale.nextCharge, reader, link) { l, next, r, lk ->
        TenderUiState(l?.totalPoisha ?: 0, l?.paidPoisha ?: 0, l?.remainingPoisha ?: 0, next, l?.payments.orEmpty(), r, lk, integrity, devTools)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), TenderUiState())

    fun refreshReader() { reader.value = kernel.availability() }

    /** Creates the link for what is due now, then polls TSI until the customer pays (or it expires). */
    fun createLink(note: String? = null) {
        val amount = sale.nextCharge.value
        if (amount <= 0 || link.value is LinkUi.Creating) return
        linkJob?.cancel()
        link.value = LinkUi.Creating
        linkJob = viewModelScope.launch {
            val created = try {
                api.createPaymentLink(PaymentLinkRequest(amount, IdempotencyKeys.newKey(), note))
            } catch (e: IOException) {
                link.value = LinkUi.Failed(if (e is ApiException) UiError.Api(e.code, e.detail) else UiError.Network)
                return@launch
            }
            val t = created.transaction
            var ready = LinkUi.Ready(created.url, t.id, t.qrReference.orEmpty(), amount)
            link.value = ready
            while (true) {
                delay(LINK_POLL_MS)
                val tsi = runCatching { api.tsi(t.id) }.getOrNull() ?: continue
                ready = ready.copy(status = tsi.status)
                link.value = ready
                when (tsi.status) {
                    "PAID" -> {
                        val label = "Payment link" + (tsi.payerInstitution?.let { " · $it" } ?: "")
                        val ledger = sale.record(TenderPayment(TenderMethod.BANGLA_QR, amount, t.id, label, atEpochMs = System.currentTimeMillis()))
                        link.value = LinkUi.Idle
                        effects.send(TenderEffect.Paid(ledger.isComplete))
                        return@launch
                    }
                    "EXPIRED", "FAILED" -> return@launch
                }
            }
        }
    }

    fun dismissLink() {
        linkJob?.cancel()
        link.value = LinkUi.Idle
    }

    /** Sandbox only: the customer opens the link and pays from their bank / MFS app. */
    fun simulateLinkPayment() {
        val ready = link.value as? LinkUi.Ready ?: return
        if (!devTools) return
        viewModelScope.launch { runCatching { api.sandboxPayQr(ready.reference) } }
    }

    fun split(portion: Long): Boolean = sale.split(portion)

    fun clearSplit() = sale.clearSplit()

    /** Back from Select Payment Type: unlocks the cart unless a split payment was already taken. */
    fun back() {
        dismissLink()
        sale.cancelTender()
    }

    private companion object {
        const val LINK_POLL_MS = 3_000L
    }
}

data class CashUiState(
    val duePoisha: Long = 0,
    val tenderedPoisha: Long? = null,
    val quick: List<Long> = emptyList(),
) {
    val changePoisha: Long? get() = tenderedPoisha?.let { CashTender.changeDue(duePoisha, it) }
    val shortPoisha: Long get() = tenderedPoisha?.let { (duePoisha - it).coerceAtLeast(0) } ?: 0
    val canComplete get() = duePoisha > 0 && changePoisha != null
}

sealed interface CashEffect {
    data class Paid(val saleComplete: Boolean) : CashEffect
}

@HiltViewModel
class CashViewModel @Inject constructor(
    private val sale: SaleRepository,
    private val ledger: CashLedger,
) : ViewModel() {
    private val tendered = MutableStateFlow<Long?>(null)
    private val effects = Channel<CashEffect>(Channel.BUFFERED)
    val effect = effects.receiveAsFlow()

    val state: StateFlow<CashUiState> = combine(sale.nextCharge, tendered) { due, t ->
        CashUiState(due, t, CashTender.quickTenders(due))
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), CashUiState(sale.nextCharge.value, null, CashTender.quickTenders(sale.nextCharge.value)))

    fun setTendered(poisha: Long?) { tendered.value = poisha }

    fun complete(label: String) {
        val s = state.value
        val t = s.tenderedPoisha ?: return
        if (!s.canComplete) return
        val cash = ledger.record(s.duePoisha, t, sale.cart.value.note)
        val l = sale.record(TenderPayment(TenderMethod.CASH, s.duePoisha, cash.id, label, t, cash.changePoisha, cash.atEpochMs))
        effects.trySend(CashEffect.Paid(l.isComplete))
    }
}
