package com.northpay.core.nfc.emv

private const val DIGITS = "0123456789ABCDEF"

fun ByteArray.toHex(): String = buildString(size * 2) {
    for (b in this@toHex) {
        val v = b.toInt() and 0xFF
        append(DIGITS[v ushr 4]).append(DIGITS[v and 0x0F])
    }
}

fun String.hexToBytes(): ByteArray {
    val s = filterNot { it.isWhitespace() }
    require(s.length % 2 == 0) { "Odd-length hex string" }
    return ByteArray(s.length / 2) { i ->
        val hi = Character.digit(s[i * 2], 16)
        val lo = Character.digit(s[i * 2 + 1], 16)
        require(hi >= 0 && lo >= 0) { "Invalid hex" }
        ((hi shl 4) or lo).toByte()
    }
}
