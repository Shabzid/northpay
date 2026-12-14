package com.northpay.core.nfc

import com.northpay.core.model.CardScheme
import com.northpay.core.nfc.emv.ApduChannel
import com.northpay.core.nfc.emv.ApplicationSelector
import com.northpay.core.nfc.emv.EmvTags
import com.northpay.core.nfc.emv.KnownAids
import com.northpay.core.nfc.emv.SelectOnlyChannel
import com.northpay.core.nfc.emv.SelectionResult
import com.northpay.core.nfc.emv.Tlv
import com.northpay.core.nfc.emv.TlvParseException
import com.northpay.core.nfc.emv.hexToBytes
import com.northpay.core.nfc.emv.toHex
import com.northpay.core.nfc.sandbox.SimulatedCard
import com.northpay.core.nfc.sandbox.TestCard
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs
import kotlin.test.assertTrue

class EmvTest {
    private val all = setOf(CardScheme.VISA, CardScheme.MASTERCARD, CardScheme.UNIONPAY, CardScheme.TAKAPAY, CardScheme.AMEX)

    @Test fun `parses nested BER-TLV with multi-byte tags and long lengths`() {
        val fci = "6F1A840E325041592E5359532E4444463031A508BF0C05610350015A".hexToBytes()
        // 61 03 has a truncated child (50 01 5A is fine), check structure
        val root = Tlv.parseOne(fci)
        assertEquals(EmvTags.FCI_TEMPLATE, root.tag)
        assertEquals("2PAY.SYS.DDF01", root.find(EmvTags.DF_NAME)!!.text())
        assertEquals("BF0C", root.find(EmvTags.FCI_ISSUER_DISCRETIONARY)!!.tagHex)
        val long = Tlv.encode(0x9F38, ByteArray(200) { 1 })
        assertEquals(200, Tlv.parseOne(long).value.size)
        assertEquals("9F3881C8", long.copyOfRange(0, 4).toHex())
    }

    @Test fun `rejects malformed TLV`() {
        assertFailsWith<TlvParseException> { Tlv.parse("6F05840101".hexToBytes()) }
        assertFailsWith<TlvParseException> { Tlv.parse("9F".hexToBytes()) }
    }

    @Test fun `maps AIDs to schemes`() {
        assertEquals(CardScheme.VISA, KnownAids.schemeFor("A0000000031010"))
        assertEquals(CardScheme.MASTERCARD, KnownAids.schemeFor("a0000000041010"))
        assertEquals(CardScheme.UNIONPAY, KnownAids.schemeFor("A000000333010101"))
        assertEquals(CardScheme.UNKNOWN, KnownAids.schemeFor("A0000001523010"))
    }

    @Test fun `selects the application of every supported test card`() = runTest {
        for (card in listOf(TestCard.VISA_CREDIT, TestCard.MASTERCARD_DEBIT, TestCard.UNIONPAY_DEBIT, TestCard.TAKAPAY_DEBIT, TestCard.AMEX)) {
            val r = ApplicationSelector(all).select(SimulatedCard(card))
            val app = assertIs<SelectionResult.Selected>(r, card.name).application
            assertEquals(card.aid, app.aid)
            assertEquals(card.scheme, app.scheme)
            assertEquals(card.label, app.label)
            assertTrue(app.hasPdol)
        }
    }

    @Test fun `unsupported scheme or no PPSE ends the application`() = runTest {
        assertEquals(SelectionResult.NoSupportedApplication, ApplicationSelector(all).select(SimulatedCard(TestCard.UNSUPPORTED)))
        assertEquals(SelectionResult.NoSupportedApplication, ApplicationSelector(all).select(SimulatedCard(TestCard.NOT_PAYMENT)))
        // Merchant not enabled for Amex: the Amex card is not a candidate.
        assertEquals(SelectionResult.NoSupportedApplication, ApplicationSelector(all - CardScheme.AMEX).select(SimulatedCard(TestCard.AMEX)))
    }

    @Test fun `orders candidates by priority and falls back when an AID is absent`() = runTest {
        fun entry(aid: String, prio: Int) = Tlv.encode(EmvTags.DIRECTORY_ENTRY, Tlv.encode(EmvTags.AID, aid.hexToBytes()), Tlv.encode(EmvTags.PRIORITY_INDICATOR, byteArrayOf(prio.toByte())))
        val ppse = Tlv.encode(EmvTags.FCI_TEMPLATE, Tlv.encode(EmvTags.FCI_PROPRIETARY, Tlv.encode(EmvTags.FCI_ISSUER_DISCRETIONARY,
            entry("A0000000041010", 2), entry("A0000000031010", 1), entry("A000000333010101", 0))))
        val selected = mutableListOf<String>()
        val card = object : ApduChannel {
            override suspend fun transceive(command: ByteArray): ByteArray {
                val name = command.copyOfRange(5, 5 + command[4]).toHex()
                selected += name
                return when (name) {
                    "325041592E5359532E4444463031" -> ppse + byteArrayOf(0x90.toByte(), 0)
                    "A0000000041010" -> Tlv.encode(EmvTags.FCI_TEMPLATE, Tlv.encode(EmvTags.DF_NAME, name.hexToBytes())) + byteArrayOf(0x90.toByte(), 0)
                    else -> byteArrayOf(0x6A, 0x82.toByte()) // Visa app blocked
                }
            }
        }
        val sel = ApplicationSelector(all)
        assertEquals(listOf("A0000000031010", "A0000000041010", "A000000333010101"), sel.readPpse(card).map { it.aid })
        selected.clear()
        val r = assertIs<SelectionResult.Selected>(sel.select(card))
        assertEquals(CardScheme.MASTERCARD, r.application.scheme)
        assertEquals(listOf("325041592E5359532E4444463031", "A0000000031010", "A0000000041010"), selected)
    }

    @Test fun `select-only channel blocks commands that return cardholder data`() = runTest {
        val ch = SelectOnlyChannel(SimulatedCard(TestCard.VISA_CREDIT))
        for (apdu in listOf("80A8000002830000", "00B2010C00", "80CA9F1700", "80AE8000")) {
            assertFailsWith<SecurityException>(apdu) { ch.transceive(apdu.hexToBytes()) }
        }
    }
}
