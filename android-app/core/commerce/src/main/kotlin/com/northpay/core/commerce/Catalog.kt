package com.northpay.core.commerce

import kotlinx.serialization.Serializable

@Serializable
data class CatalogItem(
    val id: String,
    val name: String,
    val pricePoisha: Long,
    val category: String,
    val swatch: Int = 0,
    /** content:// URI of a merchant photo, if any. */
    val imageUri: String? = null,
    val favorite: Boolean = false,
    /** Id of the same item in the backend item library (shared with the portal); null until first pushed. */
    val remoteId: String? = null,
    /** Changed on this device since the last push. */
    val dirty: Boolean = true,
) {
    init {
        require(name.isNotBlank()) { "name required" }
        require(pricePoisha > 0) { "price must be positive" }
    }

    /** Two letters for the tile when there is no photo: "Masala Cha" -> "MC". */
    val initials: String get() = name.trim().split(Regex("\\s+")).take(2).joinToString("") { it.take(1) }.uppercase()

    fun matches(query: String): Boolean = query.isBlank() || name.contains(query.trim(), ignoreCase = true) || category.contains(query.trim(), ignoreCase = true)
}

/**
 * How the counter works. It decides which checkout tab opens first: a keypad for quick sales and services,
 * the item grid for retail and cafés.
 */
enum class BusinessMode {
    QUICK_SALE, RETAIL, CAFE_RESTAURANT, SERVICES;

    val opensLibrary: Boolean get() = this == RETAIL || this == CAFE_RESTAURANT
}

/** Hex of each item tile swatch, in index order (matches the design-system palette), for the portal. */
object SwatchHex {
    val all = listOf("#DCE9FF", "#DDF3E4", "#FFE9D6", "#FFDCE0", "#EDE3FF", "#FFF4C7", "#D9F2F2", "#EBEBEB")

    fun of(index: Int): String = all[index.coerceIn(all.indices)]

    fun indexOf(hex: String?): Int = all.indexOfFirst { it.equals(hex?.trim(), ignoreCase = true) }.coerceAtLeast(0)
}

/** Sample catalogue for a new sandbox terminal, so Library is never empty on first run. */
object SampleCatalog {
    val items = listOf(
        CatalogItem("seed-masala-cha", "Masala Cha", 3_000, "Café", 2, favorite = true),
        CatalogItem("seed-coffee", "Cold Coffee", 18_000, "Café", 6, favorite = true),
        CatalogItem("seed-singara", "Singara", 1_500, "Snacks", 2),
        CatalogItem("seed-fuchka", "Fuchka (8 pcs)", 8_000, "Snacks", 3, favorite = true),
        CatalogItem("seed-tehari", "Beef Tehari", 25_000, "Meals", 3),
        CatalogItem("seed-khichuri", "Bhuna Khichuri", 22_000, "Meals", 5),
        CatalogItem("seed-lassi", "Sweet Lassi", 9_000, "Café", 0),
        CatalogItem("seed-water", "Mineral Water 500ml", 2_000, "Grocery", 6),
        CatalogItem("seed-rice", "Miniket Rice 5kg", 42_000, "Grocery", 5),
        CatalogItem("seed-oil", "Soybean Oil 1L", 18_500, "Grocery", 1, favorite = true),
        CatalogItem("seed-dal", "Masur Dal 1kg", 13_500, "Grocery", 4),
        CatalogItem("seed-haircut", "Haircut", 30_000, "Services", 7),
    )
}
