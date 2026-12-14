package com.northpay.feature.history

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.northpay.core.common.ids.IdempotencyKeys
import com.northpay.core.data.CashLedger
import com.northpay.core.data.CashSale
import com.northpay.core.model.ReceiptChannel
import com.northpay.core.model.RefundRequest
import com.northpay.core.model.SendReceiptRequest
import com.northpay.core.model.TransactionDto
import com.northpay.core.model.VoidRequest
import com.northpay.core.network.ApiException
import com.northpay.core.network.NorthPayApi
import com.northpay.core.network.Payments
import com.northpay.core.network.SubmitResult
import com.northpay.core.network.TerminalCredentials
import com.northpay.core.ui.component.UiError
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.IOException
import javax.inject.Inject

enum class DetailAction { VOID, REFUND, RESEND }

enum class DetailNotice { VOIDED, REFUNDED, SENT }

data class TransactionDetailUiState(
    val loading: Boolean = true,
    val txn: TransactionDto? = null,
    val cash: CashSale? = null,
    val merchantName: String = "",
    val mid: String = "",
    val tid: String = "",
    val busy: DetailAction? = null,
    val notice: DetailNotice? = null,
    val error: UiError? = null,
    /** The instruction may have reached the switch; don't let the cashier fire it again blindly. */
    val unconfirmed: Boolean = false,
) {
    val canVoid get() = txn?.let(History::canVoid) == true
    val canRefund get() = txn?.let(History::canRefund) == true || (cash != null && !cash.refunded)
    val canResend get() = txn != null
    val refundablePoisha get() = txn?.refundablePoisha ?: cash?.takeIf { !it.refunded }?.amountPoisha ?: 0
}

/**
 * One transaction on receipt paper, with Void / Refund / Resend. Void and refund go through [Payments],
 * which retries timeouts under the SAME idempotency key, so a flaky network never double-refunds.
 * Cash sales (ids starting `cash_`) live only on the device: a cash refund is money from the drawer.
 */
@HiltViewModel
class TransactionDetailViewModel @Inject constructor(
    savedState: SavedStateHandle,
    private val api: NorthPayApi,
    private val payments: Payments,
    private val cashLedger: CashLedger,
    credentials: TerminalCredentials,
) : ViewModel() {
    private val id: String = checkNotNull(savedState["id"]) { "transaction id missing" }
    private val config = credentials.config.value
    private val _state = MutableStateFlow(
        TransactionDetailUiState(merchantName = config?.merchant?.tradeName.orEmpty(), mid = config?.merchant?.mid.orEmpty(), tid = config?.tid.orEmpty()),
    )
    val state: StateFlow<TransactionDetailUiState> = _state.asStateFlow()

    /** Keys survive retries of the same action so a resubmission after "Unknown" replays, not repeats. */
    private var voidKey: String? = null
    private var refundKey: Pair<Long, String>? = null

    init {
        load()
    }

    fun load() {
        if (id.startsWith(CASH_PREFIX)) {
            _state.update { it.copy(loading = false, cash = cashLedger.get(id)) }
            return
        }
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            try {
                val t = api.transaction(id)
                _state.update { it.copy(loading = false, txn = t) }
            } catch (e: IOException) {
                _state.update { it.copy(loading = false, error = e.toUi()) }
            }
        }
    }

    fun void() {
        val t = _state.value.txn ?: return
        if (_state.value.busy != null || !History.canVoid(t)) return
        val key = voidKey ?: IdempotencyKeys.newKey().also { voidKey = it }
        _state.update { it.copy(busy = DetailAction.VOID, error = null, notice = null) }
        viewModelScope.launch {
            when (val r = payments.void(VoidRequest(t.id, key))) {
                is SubmitResult.Done -> {
                    voidKey = null
                    _state.update { it.copy(busy = null, txn = r.value, notice = DetailNotice.VOIDED, unconfirmed = false) }
                }
                is SubmitResult.Rejected -> _state.update { it.copy(busy = null, error = UiError.Api(r.error.code, r.error.detail)) }
                is SubmitResult.Unknown -> _state.update { it.copy(busy = null, error = UiError.Network, unconfirmed = true) }
            }
        }
    }

    fun refund(amountPoisha: Long) {
        val s = _state.value
        if (s.busy != null || amountPoisha <= 0 || amountPoisha > s.refundablePoisha) return
        s.cash?.let { sale ->
            cashLedger.markRefunded(sale.id)
            _state.update { it.copy(cash = cashLedger.get(sale.id), notice = DetailNotice.REFUNDED) }
            return
        }
        val t = s.txn ?: return
        val key = refundKey?.takeIf { it.first == amountPoisha }?.second ?: IdempotencyKeys.newKey().also { refundKey = amountPoisha to it }
        _state.update { it.copy(busy = DetailAction.REFUND, error = null, notice = null) }
        viewModelScope.launch {
            when (val r = payments.refund(RefundRequest(t.id, amountPoisha, key))) {
                is SubmitResult.Done -> {
                    refundKey = null
                    val fresh = runCatching { api.transaction(t.id) }.getOrNull()
                    _state.update { it.copy(busy = null, txn = fresh ?: it.txn, notice = DetailNotice.REFUNDED, unconfirmed = false) }
                }
                is SubmitResult.Rejected -> _state.update { it.copy(busy = null, error = UiError.Api(r.error.code, r.error.detail)) }
                is SubmitResult.Unknown -> _state.update { it.copy(busy = null, error = UiError.Network, unconfirmed = true) }
            }
        }
    }

    fun resend(channel: ReceiptChannel, to: String, locale: String) {
        val t = _state.value.txn ?: return
        if (_state.value.busy != null) return
        _state.update { it.copy(busy = DetailAction.RESEND, error = null, notice = null) }
        viewModelScope.launch {
            try {
                api.sendReceipt(t.id, SendReceiptRequest(channel, to, locale))
                _state.update { it.copy(busy = null, notice = DetailNotice.SENT) }
            } catch (e: ApiException) {
                _state.update { it.copy(busy = null, error = UiError.Api(e.code, e.detail)) }
            } catch (e: IOException) {
                _state.update { it.copy(busy = null, error = UiError.Network) }
            }
        }
    }

    fun clearNotice() = _state.update { it.copy(notice = null, error = null) }

    companion object {
        const val CASH_PREFIX = "cash_"
    }
}
