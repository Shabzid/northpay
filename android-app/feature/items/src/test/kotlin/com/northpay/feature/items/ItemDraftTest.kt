package com.northpay.feature.items

import com.northpay.core.commerce.CatalogItem
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ItemDraftTest {
    @Test
    fun `price parses taka with decimals and Bangla digits`() {
        assertEquals(18_550L, ItemDraft(name = "Oil", priceText = "185.50").pricePoisha)
        assertEquals(3_000L, ItemDraft(name = "Cha", priceText = "৩০").pricePoisha)
        assertNull(ItemDraft(name = "Free", priceText = "0").pricePoisha)
        assertNull(ItemDraft(name = "Bad", priceText = "abc").pricePoisha)
    }

    @Test
    fun `needs a name and a positive price`() {
        assertTrue(ItemDraft(name = "Cha", priceText = "30").isValid)
        assertFalse(ItemDraft(name = "  ", priceText = "30").isValid)
        assertFalse(ItemDraft(name = "Cha", priceText = "").isValid)
    }

    @Test
    fun `editing round-trips an item`() {
        val item = CatalogItem("x", "Masala Cha", 3_000, "Café", 2, null, favorite = true)
        val d = ItemDraft.of(item)
        assertEquals("30.00", d.priceText)
        assertEquals(item.pricePoisha, d.pricePoisha)
        assertTrue(d.favorite)
        assertFalse(d.isNew)
    }
}
