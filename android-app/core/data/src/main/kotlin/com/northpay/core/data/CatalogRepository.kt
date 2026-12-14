package com.northpay.core.data

import com.northpay.core.commerce.CatalogItem
import com.northpay.core.commerce.SampleCatalog
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.builtins.ListSerializer
import java.io.File
import java.util.UUID

/** The merchant's item library. Seeded with [SampleCatalog] on first run. */
class CatalogRepository(file: File) {
    private val store = JsonFileStore(file, ListSerializer(CatalogItem.serializer()))
    private val _items = MutableStateFlow(store.read() ?: SampleCatalog.items.also(store::write))
    val items: StateFlow<List<CatalogItem>> = _items.asStateFlow()

    val categories: List<String> get() = _items.value.map { it.category }.distinct().sorted()

    fun upsert(item: CatalogItem) = mutate { list ->
        val i = list.indexOfFirst { it.id == item.id }
        if (i >= 0) list.toMutableList().also { it[i] = item } else list + item
    }

    fun create(name: String, pricePoisha: Long, category: String, swatch: Int, imageUri: String?): CatalogItem =
        CatalogItem(UUID.randomUUID().toString(), name.trim(), pricePoisha, category.trim().ifEmpty { "General" }, swatch, imageUri).also(::upsert)

    fun delete(id: String) = mutate { list -> list.filterNot { it.id == id } }

    fun toggleFavorite(id: String) = mutate { list -> list.map { if (it.id == id) it.copy(favorite = !it.favorite) else it } }

    private fun mutate(f: (List<CatalogItem>) -> List<CatalogItem>) {
        _items.update { f(it).also(store::write) }
    }
}
