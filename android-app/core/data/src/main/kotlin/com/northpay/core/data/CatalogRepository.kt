package com.northpay.core.data

import com.northpay.core.commerce.CatalogItem
import com.northpay.core.commerce.SampleCatalog
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer
import java.io.File
import java.util.UUID

/** An item as the backend item library holds it, already mapped to device units. */
data class RemoteCatalogItem(val remoteId: String, val name: String, val pricePoisha: Long, val category: String?, val swatch: Int, val favorite: Boolean)

/**
 * The merchant's item library. Seeded with [SampleCatalog] on first run, then kept in step with the backend
 * library the portal edits: local edits are marked dirty and pushed; deletes of synced items leave a tombstone.
 */
class CatalogRepository(file: File) {
    private val store = JsonFileStore(file, ListSerializer(CatalogItem.serializer()))
    private val tombstoneStore = JsonFileStore(File(file.parentFile, file.nameWithoutExtension + "_deleted.json"), ListSerializer(String.serializer()))
    private val _tombstones = MutableStateFlow(tombstoneStore.read().orEmpty().toSet())

    /** Backend ids deleted on this device and not yet deleted on the backend. */
    val tombstones: Set<String> get() = _tombstones.value
    private val _items = MutableStateFlow(store.read() ?: SampleCatalog.items.also(store::write))
    val items: StateFlow<List<CatalogItem>> = _items.asStateFlow()

    val categories: List<String> get() = _items.value.map { it.category }.distinct().sorted()

    fun upsert(item: CatalogItem) = mutate { list ->
        val i = list.indexOfFirst { it.id == item.id }
        if (i >= 0) list.toMutableList().also { it[i] = item.copy(remoteId = item.remoteId ?: list[i].remoteId, dirty = true) } else list + item.copy(dirty = true)
    }

    fun create(name: String, pricePoisha: Long, category: String, swatch: Int, imageUri: String?): CatalogItem =
        CatalogItem(UUID.randomUUID().toString(), name.trim(), pricePoisha, category.trim().ifEmpty { "General" }, swatch, imageUri).also(::upsert)

    fun delete(id: String) = mutate { list ->
        list.firstOrNull { it.id == id }?.remoteId?.let { r -> _tombstones.update { (it + r).also { t -> tombstoneStore.write(t.toList()) } } }
        list.filterNot { it.id == id }
    }

    fun toggleFavorite(id: String) = mutate { list -> list.map { if (it.id == id) it.copy(favorite = !it.favorite, dirty = true) else it } }

    // ── sync ──

    /** Items to push: changed here and not an untouched sample. */
    fun pendingPush(): List<CatalogItem> = _items.value.filter { it.dirty && !(it.remoteId == null && it.id.startsWith(SAMPLE_PREFIX)) }

    fun markPushed(id: String, remoteId: String) = mutate { list -> list.map { if (it.id == id) it.copy(remoteId = remoteId, dirty = false) else it } }

    fun clearTombstone(remoteId: String) = _tombstones.update { (it - remoteId).also { t -> tombstoneStore.write(t.toList()) } }

    /**
     * Applies the backend library. Local unsynced edits win until pushed; items deleted elsewhere disappear;
     * new ones appear. Once the merchant has a backend library, the never-synced sample items are dropped.
     */
    fun applyRemote(remote: List<RemoteCatalogItem>) = mutate { list ->
        val byRemote = remote.associateBy { it.remoteId }
        val kept = list.mapNotNull { local ->
            val r = local.remoteId?.let(byRemote::get)
            when {
                local.remoteId == null -> local.takeUnless { remote.isNotEmpty() && it.id.startsWith(SAMPLE_PREFIX) }
                local.dirty -> local
                r == null -> null
                else -> local.copy(name = r.name, pricePoisha = r.pricePoisha, category = r.category ?: local.category, swatch = r.swatch, favorite = r.favorite)
            }
        }
        val known = kept.mapNotNullTo(HashSet()) { it.remoteId }
        val added = remote.filter { it.remoteId !in known && it.remoteId !in tombstones }.map {
            CatalogItem("r_" + it.remoteId, it.name, it.pricePoisha, it.category ?: "General", it.swatch, null, it.favorite, it.remoteId, dirty = false)
        }
        kept + added
    }

    private companion object {
        const val SAMPLE_PREFIX = "seed-"
    }

    private fun mutate(f: (List<CatalogItem>) -> List<CatalogItem>) {
        _items.update { f(it).also(store::write) }
    }
}
