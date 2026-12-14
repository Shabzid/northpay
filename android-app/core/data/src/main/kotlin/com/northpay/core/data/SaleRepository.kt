package com.northpay.core.data

import com.northpay.core.commerce.Cart
import com.northpay.core.commerce.TenderLedger
import com.northpay.core.commerce.TenderPayment
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * The sale in progress, shared by Checkout, Tender, Tap to Pay / Bangla QR and Receipt.
 *
 * Checkout edits the [cart]; [beginTender] freezes its total into a [TenderLedger]; each approved
 * payment is [record]ed; once the ledger is complete the receipt shows [lastPayment] and
 * [startNewSale] clears everything.
 */
class SaleRepository {
    private val _cart = MutableStateFlow(Cart())
    val cart: StateFlow<Cart> = _cart.asStateFlow()

    private val _ledger = MutableStateFlow<TenderLedger?>(null)
    val ledger: StateFlow<TenderLedger?> = _ledger.asStateFlow()

    /** Amount the next tender will charge: the remaining balance, or a split portion of it. */
    private val _nextCharge = MutableStateFlow(0L)
    val nextCharge: StateFlow<Long> = _nextCharge.asStateFlow()

    private val _lastPayment = MutableStateFlow<TenderPayment?>(null)
    val lastPayment: StateFlow<TenderPayment?> = _lastPayment.asStateFlow()

    fun updateCart(f: (Cart) -> Cart) {
        if (_ledger.value?.payments?.isNotEmpty() == true) return // locked once a payment is taken
        _cart.update(f)
    }

    /** Freezes the cart total. Returns false when there is nothing to charge. */
    fun beginTender(): Boolean {
        val existing = _ledger.value
        if (existing != null && existing.payments.isNotEmpty()) return true
        val total = _cart.value.totals()
        if (!total.isChargeable) return false
        _ledger.value = TenderLedger(total.total)
        _nextCharge.value = total.total
        return true
    }

    /** Abandons tender before any payment (Back from Select Payment Type). */
    fun cancelTender() {
        if (_ledger.value?.payments.isNullOrEmpty()) {
            _ledger.value = null
            _nextCharge.value = 0
        }
    }

    fun split(portion: Long): Boolean {
        val l = _ledger.value ?: return false
        if (!l.isValidSplit(portion)) return false
        _nextCharge.value = portion
        return true
    }

    fun clearSplit() {
        _ledger.value?.let { _nextCharge.value = it.remainingPoisha }
    }

    fun record(payment: TenderPayment): TenderLedger {
        val l = checkNotNull(_ledger.value) { "no tender in progress" }.record(payment)
        _ledger.value = l
        _nextCharge.value = l.remainingPoisha
        _lastPayment.value = payment
        return l
    }

    fun startNewSale() {
        _cart.value = Cart()
        _ledger.value = null
        _nextCharge.value = 0
        _lastPayment.value = null
    }
}
