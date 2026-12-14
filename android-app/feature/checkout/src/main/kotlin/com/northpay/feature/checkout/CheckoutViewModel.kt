package com.northpay.feature.checkout

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.northpay.core.commerce.Cart
import com.northpay.core.commerce.CartTotals
import com.northpay.core.commerce.CatalogItem
import com.northpay.core.commerce.Customer
import com.northpay.core.commerce.Discount
import com.northpay.core.commerce.KeypadEntry
import com.northpay.core.data.CatalogRepository
import com.northpay.core.data.SaleRepository
import com.northpay.core.data.SettingsRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import javax.inject.Inject

enum class CheckoutTab { KEYPAD, LIBRARY }

/** Library filter: everything, favourites, or one category. */
sealed interface LibraryFilter {
    data object All : LibraryFilter
    data object Favorites : LibraryFilter
    data class Category(val name: String) : LibraryFilter
}

data class CheckoutUiState(
    val tab: CheckoutTab = CheckoutTab.KEYPAD,
    val entry: KeypadEntry = KeypadEntry(),
    val note: String = "",
    val cart: Cart = Cart(),
    /** What Charge will take: the cart plus whatever is still on the keypad. */
    val chargeTotals: CartTotals = Cart().totals(),
    val query: String = "",
    val filter: LibraryFilter = LibraryFilter.All,
    val categories: List<String> = emptyList(),
    val items: List<CatalogItem> = emptyList(),
) {
    val itemCount get() = cart.totals().itemCount
    val canCharge get() = chargeTotals.isChargeable
}

sealed interface CheckoutEvent {
    data class Digit(val d: Int) : CheckoutEvent
    data object Clear : CheckoutEvent
    /** Keypad "+": the amount on the keypad becomes a sale line. */
    data object AddToSale : CheckoutEvent
    data class Note(val text: String) : CheckoutEvent
    data class SelectTab(val tab: CheckoutTab) : CheckoutEvent
    data class Query(val text: String) : CheckoutEvent
    data class Filter(val filter: LibraryFilter) : CheckoutEvent
    data class AddItem(val item: CatalogItem) : CheckoutEvent
    data class Increment(val lineId: String) : CheckoutEvent
    data class Decrement(val lineId: String) : CheckoutEvent
    data class Remove(val lineId: String) : CheckoutEvent
    data class SetDiscount(val discount: Discount?) : CheckoutEvent
    data class SetVat(val enabled: Boolean) : CheckoutEvent
    data class SetCustomer(val customer: Customer?) : CheckoutEvent
    data object ClearSale : CheckoutEvent
    data object Charge : CheckoutEvent
}

sealed interface CheckoutEffect {
    data object OpenTender : CheckoutEffect
    /** The keypad refused a digit (amount cap): buzz. */
    data object Rejected : CheckoutEffect
}

@HiltViewModel
class CheckoutViewModel @Inject constructor(
    private val sale: SaleRepository,
    catalog: CatalogRepository,
    settings: SettingsRepository,
) : ViewModel() {
    private val local = MutableStateFlow(CheckoutUiState())
    private val effects = Channel<CheckoutEffect>(Channel.BUFFERED)
    val effect = effects.receiveAsFlow()

    val state: StateFlow<CheckoutUiState> = combine(local, sale.cart, catalog.items) { l, cart, items ->
        val pending = if (l.entry.isZero) cart else cart.addCustomAmount(l.entry.poisha, "", id = "pending")
        l.copy(
            cart = cart,
            chargeTotals = pending.totals(),
            categories = items.map { it.category }.distinct().sorted(),
            items = items.filter { item ->
                item.matches(l.query) && when (val f = l.filter) {
                    LibraryFilter.All -> true
                    LibraryFilter.Favorites -> item.favorite
                    is LibraryFilter.Category -> item.category == f.name
                }
            },
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), local.value)

    init {
        if (settings.settings.value.vatByDefault && sale.cart.value.isEmpty) sale.updateCart { it.withVat(true) }
        // Business mode picks the opening tab: item grid for retail / café, keypad for quick sale / services.
        if (settings.settings.value.businessMode.opensLibrary) local.update { it.copy(tab = CheckoutTab.LIBRARY) }
    }

    /** Default name for a keypad line when the cashier left no note (resolved by the UI). */
    var customAmountLabel: String = "Custom amount"

    fun onEvent(e: CheckoutEvent) {
        when (e) {
            is CheckoutEvent.Digit -> {
                val before = local.value.entry
                val after = before.digit(e.d)
                if (after === before && !(before.isZero && e.d == 0)) effects.trySend(CheckoutEffect.Rejected)
                local.update { it.copy(entry = after) }
            }
            CheckoutEvent.Clear -> local.update { it.copy(entry = it.entry.clear()) }
            CheckoutEvent.AddToSale -> commitEntry()
            is CheckoutEvent.Note -> local.update { it.copy(note = e.text.take(60)) }
            is CheckoutEvent.SelectTab -> local.update { it.copy(tab = e.tab) }
            is CheckoutEvent.Query -> local.update { it.copy(query = e.text) }
            is CheckoutEvent.Filter -> local.update { it.copy(filter = e.filter) }
            is CheckoutEvent.AddItem -> sale.updateCart { it.addItem(e.item.id, e.item.name, e.item.pricePoisha, e.item.swatch) }
            is CheckoutEvent.Increment -> sale.updateCart { it.increment(e.lineId) }
            is CheckoutEvent.Decrement -> sale.updateCart { it.decrement(e.lineId) }
            is CheckoutEvent.Remove -> sale.updateCart { it.remove(e.lineId) }
            is CheckoutEvent.SetDiscount -> sale.updateCart { it.withDiscount(e.discount) }
            is CheckoutEvent.SetVat -> sale.updateCart { it.withVat(e.enabled) }
            is CheckoutEvent.SetCustomer -> sale.updateCart { it.withCustomer(e.customer) }
            CheckoutEvent.ClearSale -> {
                sale.startNewSale()
                local.update { it.copy(entry = KeypadEntry(), note = "") }
            }
            CheckoutEvent.Charge -> {
                commitEntry()
                if (sale.beginTender()) effects.trySend(CheckoutEffect.OpenTender)
            }
        }
    }

    private fun commitEntry() {
        val l = local.value
        if (l.entry.isZero) return
        sale.updateCart { it.addCustomAmount(l.entry.poisha, l.note.trim().ifEmpty { customAmountLabel }) }
        local.update { it.copy(entry = KeypadEntry(), note = "") }
    }
}
