package com.northpay.feature.items

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.northpay.core.commerce.CatalogItem
import com.northpay.core.common.money.BdtFormatter
import com.northpay.core.common.money.Poisha
import com.northpay.core.data.CatalogRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import javax.inject.Inject

/** What the Create / Edit Item sheet holds while the merchant types. Price is text so "12." can be typed. */
data class ItemDraft(
    val id: String? = null,
    val name: String = "",
    val priceText: String = "",
    val category: String = "",
    val swatch: Int = 0,
    val imageUri: String? = null,
    val favorite: Boolean = false,
) {
    val isNew get() = id == null
    val pricePoisha: Long? get() = runCatching { BdtFormatter.parse(priceText).value }.getOrNull()?.takeIf { it > 0 }
    val nameValid get() = name.isNotBlank()
    val priceValid get() = pricePoisha != null
    val isValid get() = nameValid && priceValid

    companion object {
        fun of(item: CatalogItem) = ItemDraft(
            id = item.id,
            name = item.name,
            priceText = BdtFormatter.toDecimalString(Poisha(item.pricePoisha)),
            category = item.category,
            swatch = item.swatch,
            imageUri = item.imageUri,
            favorite = item.favorite,
        )
    }
}

data class ItemsUiState(
    val query: String = "",
    val items: List<CatalogItem> = emptyList(),
    val total: Int = 0,
    val categories: List<String> = emptyList(),
    val draft: ItemDraft? = null,
)

sealed interface ItemsEvent {
    data class Query(val text: String) : ItemsEvent
    data object Create : ItemsEvent
    data class Edit(val item: CatalogItem) : ItemsEvent
    data class UpdateDraft(val draft: ItemDraft) : ItemsEvent
    /** [defaultCategory] is the localized "General", used when the category is left empty. */
    data class Save(val defaultCategory: String) : ItemsEvent
    data object Delete : ItemsEvent
    data object DismissEditor : ItemsEvent
    data class ToggleFavorite(val id: String) : ItemsEvent
}

@HiltViewModel
class ItemsViewModel @Inject constructor(private val catalog: CatalogRepository) : ViewModel() {
    private val query = MutableStateFlow("")
    private val draft = MutableStateFlow<ItemDraft?>(null)

    val state: StateFlow<ItemsUiState> = combine(catalog.items, query, draft) { items, q, d ->
        ItemsUiState(
            query = q,
            items = items.filter { it.matches(q) }.sortedWith(compareBy({ it.category.lowercase() }, { it.name.lowercase() })),
            total = items.size,
            categories = items.map { it.category }.distinct().sorted(),
            draft = d,
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), ItemsUiState())

    /** Default category for a new item: whatever the merchant last filed things under. */
    private var lastCategory: String? = null

    fun onEvent(event: ItemsEvent) {
        when (event) {
            is ItemsEvent.Query -> query.value = event.text
            ItemsEvent.Create -> draft.value = ItemDraft(category = lastCategory.orEmpty(), swatch = catalog.items.value.size % SWATCHES)
            is ItemsEvent.Edit -> draft.value = ItemDraft.of(event.item)
            is ItemsEvent.UpdateDraft -> draft.value = event.draft
            is ItemsEvent.Save -> save(event.defaultCategory)
            ItemsEvent.Delete -> draft.value?.id?.let { catalog.delete(it); draft.value = null }
            ItemsEvent.DismissEditor -> draft.value = null
            is ItemsEvent.ToggleFavorite -> catalog.toggleFavorite(event.id)
        }
    }

    private fun save(defaultCategory: String) {
        val d = draft.value ?: return
        val price = d.pricePoisha ?: return
        if (!d.nameValid) return
        val category = d.category.trim().ifEmpty { defaultCategory }
        if (d.id == null) {
            catalog.create(d.name.trim(), price, category, d.swatch, d.imageUri)
        } else {
            catalog.upsert(CatalogItem(d.id, d.name.trim(), price, category, d.swatch, d.imageUri, d.favorite))
        }
        lastCategory = category
        draft.update { null }
    }

    companion object {
        const val SWATCHES = 8
    }
}
