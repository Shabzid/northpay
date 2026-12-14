package com.northpay.feature.receipts

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.northpay.core.commerce.Customer
import com.northpay.core.commerce.TenderMethod
import com.northpay.core.commerce.TenderPayment
import com.northpay.core.data.SaleRepository
import com.northpay.core.model.ReceiptChannel
import com.northpay.core.model.SendReceiptRequest
import com.northpay.core.network.ApiException
import com.northpay.core.network.NorthPayApi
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

data class ReceiptUiState(
    val totalPoisha: Long = 0,
    val payments: List<TenderPayment> = emptyList(),
    val merchantName: String = "",
    val customer: Customer? = null,
    /** Signed public receipt URL (card / QR sales), for the QR receipt. */
    val publicUrl: String? = null,
    val sending: ReceiptChannel? = null,
    val sentTo: Map<ReceiptChannel, String> = emptyMap(),
    val error: UiError? = null,
) {
    val primary: TenderPayment? get() = payments.lastOrNull()
    /** Backend transactions in this sale (card / QR); cash-only sales have none. */
    val backendIds: List<String> get() = payments.filter { it.method != TenderMethod.CASH }.map { it.reference }
    val isCashOnly get() = payments.isNotEmpty() && backendIds.isEmpty()
    val changePoisha: Long get() = payments.sumOf { it.changePoisha ?: 0 }
}

/**
 * Receipt delivery. Card and Bangla QR receipts are rendered and sent by the backend (SMS / WhatsApp /
 * email) so they carry the acquirer fields and a signed link; cash-only sales, which the backend
 * never saw, are shared from the device through the customer's chosen app.
 */
@HiltViewModel
class ReceiptViewModel @Inject constructor(
    private val sale: SaleRepository,
    private val api: NorthPayApi,
    credentials: TerminalCredentials,
) : ViewModel() {
    private val _state = MutableStateFlow(
        ReceiptUiState(
            totalPoisha = sale.ledger.value?.totalPoisha ?: sale.lastPayment.value?.amountPoisha ?: 0,
            payments = sale.ledger.value?.payments ?: listOfNotNull(sale.lastPayment.value),
            merchantName = credentials.config.value?.merchant?.tradeName.orEmpty(),
            customer = sale.cart.value.customer,
        ),
    )
    val state: StateFlow<ReceiptUiState> = _state.asStateFlow()

    fun loadReceiptLink(locale: String) {
        val id = _state.value.backendIds.lastOrNull() ?: return
        if (_state.value.publicUrl != null) return
        viewModelScope.launch {
            runCatching { api.receipt(id, locale) }.onSuccess { r -> _state.update { it.copy(publicUrl = r.receipt.publicUrl) } }
        }
    }

    /** Sends every card / QR receipt in the sale through the backend. */
    fun send(channel: ReceiptChannel, to: String, locale: String) {
        val ids = _state.value.backendIds
        if (ids.isEmpty() || _state.value.sending != null) return
        _state.update { it.copy(sending = channel, error = null) }
        viewModelScope.launch {
            val error = try {
                ids.forEach { api.sendReceipt(it, SendReceiptRequest(channel, to, locale)) }
                null
            } catch (e: ApiException) {
                UiError.Api(e.code, e.detail)
            } catch (e: IOException) {
                UiError.Network
            }
            _state.update { s -> s.copy(sending = null, error = error, sentTo = if (error == null) s.sentTo + (channel to to) else s.sentTo) }
        }
    }

    /** A cash receipt was handed to another app (we can't know if it was actually sent). */
    fun markShared(channel: ReceiptChannel, to: String) = _state.update { it.copy(sentTo = it.sentTo + (channel to to)) }

    fun newSale() = sale.startNewSale()
}
