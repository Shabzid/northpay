package com.northpay.core.common.money

/**
 * Money is ALWAYS an integer number of poisha (1 BDT = 100 poisha). Never Float/Double.
 * Mirrors `Poisha` in packages/shared-types so values cross the API unchanged.
 */
@JvmInline
value class Poisha(val value: Long) : Comparable<Poisha> {
    operator fun plus(other: Poisha) = Poisha(Math.addExact(value, other.value))
    operator fun minus(other: Poisha) = Poisha(Math.subtractExact(value, other.value))
    override fun compareTo(other: Poisha) = value.compareTo(other.value)
    val isPositive get() = value > 0

    companion object {
        val ZERO = Poisha(0)
        /** ৳10,00,000.00: backend `MAX_TXN_POISHA`. */
        val MAX_TRANSACTION = Poisha(100_000_000)
        fun ofTaka(taka: Long) = Poisha(Math.multiplyExact(taka, 100L))
    }
}

/** ISO 4217 numeric code for BDT (EMV tag 5F2A, EMVCo QR tag 53). */
const val BDT_NUMERIC_CODE = "050"
const val BDT_SYMBOL = "৳"
