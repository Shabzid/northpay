package com.northpay.core.commerce

import com.northpay.core.common.money.Poisha

/**
 * Register-style amount entry: digits shift in from the right, so typing 1 2 5 0 0 0 reads
 * ৳ 1,250.00. Entry never exceeds [max]: a digit that would overflow is ignored (and the UI can
 * buzz), rather than silently truncating what the cashier typed.
 */
data class KeypadEntry(val poisha: Long = 0, val max: Long = Poisha.MAX_TRANSACTION.value) {
    val isZero get() = poisha == 0L

    /** Returns the same instance when the digit was rejected. */
    fun digit(d: Int): KeypadEntry {
        require(d in 0..9)
        if (poisha == 0L && d == 0) return this
        val next = poisha * 10 + d
        return if (next > max) this else copy(poisha = next)
    }

    fun backspace(): KeypadEntry = copy(poisha = poisha / 10)

    fun clear(): KeypadEntry = copy(poisha = 0)
}
