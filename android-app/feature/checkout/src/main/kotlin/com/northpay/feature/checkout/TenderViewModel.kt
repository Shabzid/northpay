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
import dagger.hilt.android.lifecycle.HiltViewModel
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
) {
    val isSplitPortion get() = chargePoisha in 1 until remainingPoisha
    val canTender get() = chargePoisha > 0
}

@HiltViewModel
class TenderViewModel @Inject constructor(
    private val sale: SaleRepository,
    private val kernel: SoftPosKernelAdapter,
) : ViewModel() {
    private val reader = MutableStateFlow(kernel.availability())

    val state: StateFlow<TenderUiState> = combine(sale.ledger, sale.nextCharge, reader) { l, next, r ->
        TenderUiState(l?.totalPoisha ?: 0, l?.paidPoisha ?: 0, l?.remainingPoisha ?: 0, next, l?.payments.orEmpty(), r)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), TenderUiState())

    fun refreshReader() { reader.value = kernel.availability() }

    fun split(portion: Long): Boolean = sale.split(portion)

    fun clearSplit() = sale.clearSplit()

    /** Back from Select Payment Type: unlocks the cart unless a split payment was already taken. */
    fun back() = sale.cancelTender()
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
