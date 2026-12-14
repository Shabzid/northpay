package com.northpay.core.common.money

class MoneyFormatException(message: String) : IllegalArgumentException(message)

/**
 * Bangladeshi Taka formatting, identical to `formatBdt` in packages/shared-types:
 * 10000000 poisha -> "৳1,00,000.00" (en) or "৳১,০০,০০০.০০" (bn).
 */
object BdtFormatter {
    private const val BANGLA_ZERO = '০'

    /** Group an integer digit string the South-Asian way: 1,00,00,000. */
    fun groupBangladeshi(digits: String): String {
        if (digits.length <= 3) return digits
        val last3 = digits.takeLast(3)
        val rest = digits.dropLast(3)
        val grouped = StringBuilder()
        rest.forEachIndexed { i, c ->
            if (i > 0 && (rest.length - i) % 2 == 0) grouped.append(',')
            grouped.append(c)
        }
        return "$grouped,$last3"
    }

    fun toBanglaDigits(s: String): String = buildString(s.length) {
        for (c in s) append(if (c in '0'..'9') BANGLA_ZERO + (c - '0') else c)
    }

    fun toLatinDigits(s: String): String = buildString(s.length) {
        for (c in s) append(if (c in BANGLA_ZERO..(BANGLA_ZERO + 9)) '0' + (c - BANGLA_ZERO) else c)
    }

    fun format(amount: Poisha, language: AppLanguage = AppLanguage.EN, symbol: Boolean = true): String {
        val v = amount.value
        val abs = if (v == Long.MIN_VALUE) throw MoneyFormatException("Amount out of range") else kotlin.math.abs(v)
        var out = "${groupBangladeshi((abs / 100).toString())}.${(abs % 100).toString().padStart(2, '0')}"
        if (language == AppLanguage.BN) out = toBanglaDigits(out)
        return (if (v < 0) "-" else "") + (if (symbol) BDT_SYMBOL else "") + out
    }

    /** Plain decimal with no grouping, as used in EMVCo QR tag 54: "1500.00". */
    fun toDecimalString(amount: Poisha): String {
        val abs = kotlin.math.abs(amount.value)
        return (if (amount.value < 0) "-" else "") + "${abs / 100}.${(abs % 100).toString().padStart(2, '0')}"
    }

    private val AMOUNT = Regex("""^(-)?(\d+)(?:\.(\d{1,2}))?$""")

    /** Parse "1500", "1,00,000.50", "৳ 12.5" or Bangla numerals into poisha without float math. */
    fun parse(input: String): Poisha {
        val cleaned = toLatinDigits(input).replace(Regex("""[৳,\s]"""), "").removePrefix("BDT")
        val m = AMOUNT.matchEntire(cleaned) ?: throw MoneyFormatException("Invalid BDT amount: \"$input\"")
        val whole = m.groupValues[2]
        if (whole.length > 15) throw MoneyFormatException("Amount too large")
        val value = whole.toLong() * 100 + m.groupValues[3].padEnd(2, '0').toLong()
        return Poisha(if (m.groupValues[1].isNotEmpty()) -value else value)
    }
}
