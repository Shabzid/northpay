package com.northpay.core.nfc.sandbox

import com.northpay.core.nfc.emv.Apdu
import com.northpay.core.nfc.emv.ApduChannel
import com.northpay.core.nfc.emv.CardLostException
import com.northpay.core.nfc.emv.EmvTags
import com.northpay.core.nfc.emv.Tlv
import com.northpay.core.nfc.emv.hexToBytes
import com.northpay.core.nfc.emv.toHex

/**
 * An in-memory contactless card that answers SELECT PPSE / SELECT AID like a real one, built from a
 * [TestCard]. Anything else gets 6D00 (instruction not supported): it holds no cardholder data.
 */
class SimulatedCard(val card: TestCard) : ApduChannel {
    private var commands = 0
    val received = mutableListOf<String>()

    override suspend fun transceive(command: ByteArray): ByteArray {
        received += command.toHex()
        commands++
        if (card.behaviour == TestCard.Behaviour.REMOVED_AFTER_PPSE && commands > 1) throw CardLostException()
        if (Apdu.ins(command) != Apdu.INS_SELECT || command.size < 5) return SW_INS_NOT_SUPPORTED
        val name = command.copyOfRange(5, 5 + (command[4].toInt() and 0xFF))
        return when {
            name.contentEquals(Apdu.PPSE_NAME) -> if (card.behaviour == TestCard.Behaviour.NO_PPSE) SW_FILE_NOT_FOUND else ppse()
            card.aid.isNotEmpty() && name.toHex() == card.aid -> aidFci()
            else -> SW_FILE_NOT_FOUND
        }
    }

    private fun ppse(): ByteArray {
        val entry = Tlv.encode(
            EmvTags.DIRECTORY_ENTRY,
            Tlv.encode(EmvTags.AID, card.aid.hexToBytes()),
            Tlv.encode(EmvTags.APPLICATION_LABEL, card.label.toByteArray(Charsets.ISO_8859_1)),
            Tlv.encode(EmvTags.PRIORITY_INDICATOR, byteArrayOf(0x01)),
        )
        val fci = Tlv.encode(
            EmvTags.FCI_TEMPLATE,
            Tlv.encode(EmvTags.DF_NAME, Apdu.PPSE_NAME),
            Tlv.encode(EmvTags.FCI_PROPRIETARY, Tlv.encode(EmvTags.FCI_ISSUER_DISCRETIONARY, entry)),
        )
        return fci + SW_OK
    }

    private fun aidFci(): ByteArray {
        val fci = Tlv.encode(
            EmvTags.FCI_TEMPLATE,
            Tlv.encode(EmvTags.DF_NAME, card.aid.hexToBytes()),
            Tlv.encode(
                EmvTags.FCI_PROPRIETARY,
                Tlv.encode(EmvTags.APPLICATION_LABEL, card.label.toByteArray(Charsets.ISO_8859_1)),
                Tlv.encode(EmvTags.PRIORITY_INDICATOR, byteArrayOf(0x01)),
                // PDOL: TTQ(4) amount(6) UN(4): what a real qVSDC / PayPass card would request next.
                Tlv.encode(EmvTags.PDOL, "9F66049F02069F3704".hexToBytes()),
            ),
        )
        return fci + SW_OK
    }

    private companion object {
        val SW_OK = byteArrayOf(0x90.toByte(), 0x00)
        val SW_FILE_NOT_FOUND = byteArrayOf(0x6A, 0x82.toByte())
        val SW_INS_NOT_SUPPORTED = byteArrayOf(0x6D, 0x00)
    }
}
