package com.northpay.core.common

import com.northpay.core.common.money.AppLanguage
import com.northpay.core.common.money.BdtFormatter
import com.northpay.core.common.money.MoneyFormatException
import com.northpay.core.common.money.Poisha
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class BdtFormatterTest {
    @Test fun `groups the Bangladeshi way`() {
        assertEquals("999", BdtFormatter.groupBangladeshi("999"))
        assertEquals("1,000", BdtFormatter.groupBangladeshi("1000"))
        assertEquals("1,00,000", BdtFormatter.groupBangladeshi("100000"))
        assertEquals("12,34,56,789", BdtFormatter.groupBangladeshi("123456789"))
    }

    @Test fun `formats like shared-types formatBdt`() {
        assertEquals("৳1,00,000.00", BdtFormatter.format(Poisha(10_000_000)))
        assertEquals("৳১,০০,০০০.০০", BdtFormatter.format(Poisha(10_000_000), AppLanguage.BN))
        assertEquals("৳0.05", BdtFormatter.format(Poisha(5)))
        assertEquals("-৳1,477.57", BdtFormatter.format(Poisha(-147_757)))
        assertEquals("1,500.00", BdtFormatter.format(Poisha(150_000), symbol = false))
    }

    @Test fun `decimal string for QR tag 54`() {
        assertEquals("1500.00", BdtFormatter.toDecimalString(Poisha(150_000)))
        assertEquals("0.07", BdtFormatter.toDecimalString(Poisha(7)))
    }

    @Test fun `parses without floating point`() {
        assertEquals(Poisha(10_000_050), BdtFormatter.parse("1,00,000.50"))
        assertEquals(Poisha(1_250), BdtFormatter.parse("৳ 12.5"))
        assertEquals(Poisha(150_000), BdtFormatter.parse("১৫০০"))
        assertEquals(Poisha(29), BdtFormatter.parse("0.29")) // 0.29 * 100 != 29 in binary floating point
        assertFailsWith<MoneyFormatException> { BdtFormatter.parse("12.345") }
        assertFailsWith<MoneyFormatException> { BdtFormatter.parse("abc") }
    }

    @Test fun `digit conversion round-trips`() {
        assertEquals("০১২৩৪৫৬৭৮৯", BdtFormatter.toBanglaDigits("0123456789"))
        assertEquals("0123456789", BdtFormatter.toLatinDigits("০১২৩৪৫৬৭৮৯"))
    }
}
