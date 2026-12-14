package com.northpay.core.nfc.emv

class TlvParseException(message: String) : IllegalArgumentException(message)

/** One BER-TLV object as used by EMV (Book 3, Annex B). Constructed objects carry their children. */
class Tlv(val tag: Int, val value: ByteArray, val children: List<Tlv>) {
    val tagHex: String get() = Integer.toHexString(tag).uppercase().let { if (it.length % 2 == 1) "0$it" else it }

    /** Depth-first search for [tag] in this object and its descendants. */
    fun find(tag: Int): Tlv? = if (this.tag == tag) this else children.firstNotNullOfOrNull { it.find(tag) }

    fun findAll(tag: Int): List<Tlv> = (if (this.tag == tag) listOf(this) else emptyList()) + children.flatMap { it.findAll(tag) }

    fun text(): String = String(value, Charsets.ISO_8859_1).trim()

    override fun toString() = "Tlv($tagHex, ${value.size}b)"

    companion object {
        private fun isConstructed(firstTagByte: Int) = firstTagByte and 0x20 != 0

        fun parse(bytes: ByteArray): List<Tlv> = parse(bytes, 0, bytes.size, depth = 0)

        fun parseOne(bytes: ByteArray): Tlv = parse(bytes).singleOrNull() ?: throw TlvParseException("Expected exactly one TLV object")

        private fun parse(b: ByteArray, from: Int, to: Int, depth: Int): List<Tlv> {
            if (depth > 8) throw TlvParseException("TLV nesting too deep")
            val out = mutableListOf<Tlv>()
            var i = from
            while (i < to) {
                val first = b[i].toInt() and 0xFF
                // 0x00 / 0xFF padding between objects is allowed by EMV.
                if (first == 0x00 || first == 0xFF) { i++; continue }
                var tag = first
                i++
                if (first and 0x1F == 0x1F) {
                    do {
                        if (i >= to) throw TlvParseException("Truncated tag")
                        val next = b[i].toInt() and 0xFF
                        tag = (tag shl 8) or next
                        i++
                        if (tag ushr 24 != 0) throw TlvParseException("Tag too long")
                    } while (next and 0x80 != 0)
                }
                if (i >= to) throw TlvParseException("Missing length")
                var len = b[i].toInt() and 0xFF
                i++
                if (len and 0x80 != 0) {
                    val n = len and 0x7F
                    if (n == 0 || n > 3 || i + n > to) throw TlvParseException("Bad length encoding")
                    len = 0
                    repeat(n) { len = (len shl 8) or (b[i].toInt() and 0xFF); i++ }
                }
                if (i + len > to) throw TlvParseException("Value overruns buffer (tag ${Integer.toHexString(tag)})")
                val value = b.copyOfRange(i, i + len)
                val children = if (isConstructed(first)) parse(b, i, i + len, depth + 1) else emptyList()
                out += Tlv(tag, value, children)
                i += len
            }
            return out
        }

        /** Encode a TLV (used by the sandbox card simulator and tests). */
        fun encode(tag: Int, value: ByteArray): ByteArray {
            val tagBytes = when {
                tag > 0xFFFF -> byteArrayOf((tag ushr 16).toByte(), (tag ushr 8).toByte(), tag.toByte())
                tag > 0xFF -> byteArrayOf((tag ushr 8).toByte(), tag.toByte())
                else -> byteArrayOf(tag.toByte())
            }
            val len = value.size
            val lenBytes = when {
                len < 0x80 -> byteArrayOf(len.toByte())
                len <= 0xFF -> byteArrayOf(0x81.toByte(), len.toByte())
                else -> byteArrayOf(0x82.toByte(), (len ushr 8).toByte(), len.toByte())
            }
            return tagBytes + lenBytes + value
        }

        fun encode(tag: Int, vararg children: ByteArray): ByteArray =
            encode(tag, children.fold(ByteArray(0)) { acc, c -> acc + c })
    }
}

/** EMV tags used by application selection. */
object EmvTags {
    const val FCI_TEMPLATE = 0x6F
    const val DF_NAME = 0x84
    const val FCI_PROPRIETARY = 0xA5
    const val FCI_ISSUER_DISCRETIONARY = 0xBF0C
    const val DIRECTORY_ENTRY = 0x61
    const val AID = 0x4F
    const val APPLICATION_LABEL = 0x50
    const val PRIORITY_INDICATOR = 0x87
    const val PDOL = 0x9F38
    const val KERNEL_IDENTIFIER = 0x9F2A
    const val LANGUAGE_PREFERENCE = 0x5F2D
}
