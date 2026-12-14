package com.northpay.core.commerce

import com.northpay.core.common.money.Poisha
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.util.UUID

@Serializable
data class CartLine(
    val id: String,
    /** Catalogue item, or null for a custom keypad amount. */
    val itemId: String? = null,
    val name: String,
    val unitPoisha: Long,
    val quantity: Int = 1,
    val swatch: Int = 0,
) {
    init {
        require(unitPoisha > 0) { "unit price must be positive" }
        require(quantity >= 1) { "quantity must be at least 1" }
    }
    val lineTotal: Long get() = Math.multiplyExact(unitPoisha, quantity.toLong())
}

@Serializable
sealed interface Discount {
    /** Basis points: 1000 = 10%. */
    @Serializable @SerialName("percent")
    data class Percent(val bps: Int) : Discount { init { require(bps in 1..10_000) } }

    @Serializable @SerialName("fixed")
    data class Fixed(val poisha: Long) : Discount { init { require(poisha > 0) } }
}

@Serializable
data class Customer(val name: String? = null, val mobile: String? = null, val email: String? = null)

data class CartTotals(
    val subtotal: Long,
    val discount: Long,
    val vat: Long,
    val total: Long,
    val itemCount: Int,
) {
    val isChargeable get() = total in 1..Poisha.MAX_TRANSACTION.value
    val exceedsLimit get() = total > Poisha.MAX_TRANSACTION.value
}

/**
 * The current sale. Immutable: every operation returns a new cart. Totals are computed, never
 * stored, so they can't drift from the lines.
 *
 * VAT is exclusive (added on top of the discounted subtotal) at [vatRateBps], 15% standard rate in
 * Bangladesh, rounded half-up to the poisha.
 */
@Serializable
data class Cart(
    val lines: List<CartLine> = emptyList(),
    val discount: Discount? = null,
    val vatEnabled: Boolean = false,
    val vatRateBps: Int = STANDARD_VAT_BPS,
    val customer: Customer? = null,
    val note: String = "",
) {
    val isEmpty get() = lines.isEmpty()

    fun totals(): CartTotals {
        val subtotal = lines.fold(0L) { acc, l -> Math.addExact(acc, l.lineTotal) }
        val discount = when (val d = discount) {
            null -> 0L
            is Discount.Percent -> roundHalfUp(subtotal * d.bps, 10_000)
            is Discount.Fixed -> d.poisha
        }.coerceAtMost(subtotal)
        val taxable = subtotal - discount
        val vat = if (vatEnabled) roundHalfUp(taxable * vatRateBps, 10_000) else 0L
        return CartTotals(subtotal, discount, vat, taxable + vat, lines.sumOf { it.quantity })
    }

    /** Keypad "+": a custom amount becomes its own line. */
    fun addCustomAmount(poisha: Long, name: String, id: String = newId()): Cart =
        if (poisha <= 0) this else copy(lines = lines + CartLine(id = id, name = name, unitPoisha = poisha))

    /** A catalogue item: bumps the quantity of an existing line for the same item. */
    fun addItem(itemId: String, name: String, unitPoisha: Long, swatch: Int = 0, id: String = newId()): Cart {
        val existing = lines.indexOfFirst { it.itemId == itemId && it.unitPoisha == unitPoisha }
        return if (existing >= 0) {
            copy(lines = lines.toMutableList().also { it[existing] = it[existing].copy(quantity = it[existing].quantity + 1) })
        } else {
            copy(lines = lines + CartLine(id = id, itemId = itemId, name = name, unitPoisha = unitPoisha, swatch = swatch))
        }
    }

    fun quantityOf(itemId: String): Int = lines.filter { it.itemId == itemId }.sumOf { it.quantity }

    fun increment(lineId: String): Cart = mapLine(lineId) { it.copy(quantity = it.quantity + 1) }

    /** Decrementing the last unit removes the line. */
    fun decrement(lineId: String): Cart {
        val line = lines.firstOrNull { it.id == lineId } ?: return this
        return if (line.quantity <= 1) remove(lineId) else mapLine(lineId) { it.copy(quantity = it.quantity - 1) }
    }

    fun remove(lineId: String): Cart = copy(lines = lines.filterNot { it.id == lineId }).let { if (it.lines.isEmpty()) it.copy(discount = null) else it }

    fun withDiscount(discount: Discount?): Cart = copy(discount = discount)

    fun withVat(enabled: Boolean): Cart = copy(vatEnabled = enabled)

    fun withCustomer(customer: Customer?): Cart = copy(customer = customer)

    fun withNote(note: String): Cart = copy(note = note.take(120))

    private fun mapLine(id: String, f: (CartLine) -> CartLine) = copy(lines = lines.map { if (it.id == id) f(it) else it })

    companion object {
        const val STANDARD_VAT_BPS = 1500
        fun newId(): String = UUID.randomUUID().toString()
    }
}

internal fun roundHalfUp(numerator: Long, denominator: Long): Long = Math.floorDiv(Math.addExact(numerator, denominator / 2), denominator)
