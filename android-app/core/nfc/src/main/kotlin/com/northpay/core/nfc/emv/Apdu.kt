package com.northpay.core.nfc.emv

import java.io.IOException

/** ISO 7816-4 command APDUs needed for contactless application selection. */
object Apdu {
    const val INS_SELECT = 0xA4

    /** "2PAY.SYS.DDF01": the Proximity Payment System Environment. */
    val PPSE_NAME: ByteArray = "2PAY.SYS.DDF01".toByteArray(Charsets.US_ASCII)

    fun selectByName(name: ByteArray): ByteArray =
        byteArrayOf(0x00, INS_SELECT.toByte(), 0x04, 0x00, name.size.toByte()) + name + byteArrayOf(0x00)

    fun selectPpse() = selectByName(PPSE_NAME)

    fun ins(command: ByteArray): Int = if (command.size >= 2) command[1].toInt() and 0xFF else -1
}

/** A response APDU split into data and status word. */
class ResponseApdu(raw: ByteArray) {
    init {
        if (raw.size < 2) throw IOException("Response APDU shorter than a status word")
    }
    val data: ByteArray = raw.copyOfRange(0, raw.size - 2)
    val sw: Int = ((raw[raw.size - 2].toInt() and 0xFF) shl 8) or (raw[raw.size - 1].toInt() and 0xFF)
    val isSuccess get() = sw == SW_OK

    companion object {
        const val SW_OK = 0x9000
        const val SW_FILE_NOT_FOUND = 0x6A82
        const val SW_FUNCTION_NOT_SUPPORTED = 0x6A81
        const val SW_CONDITIONS_NOT_SATISFIED = 0x6985
    }
}

/**
 * Half-duplex APDU link to a card. Implemented by [com.northpay.core.nfc.reader.IsoDepChannel] on real
 * hardware and by the sandbox card simulator on emulators / in tests.
 */
interface ApduChannel {
    /** @throws IOException if the card leaves the field or the link fails. */
    suspend fun transceive(command: ByteArray): ByteArray
}

/** Thrown when the card is removed / the RF link drops mid-transaction (EMV "try again"). */
class CardLostException(message: String = "Card removed from the field") : IOException(message)
