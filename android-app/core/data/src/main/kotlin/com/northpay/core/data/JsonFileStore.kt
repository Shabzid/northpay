package com.northpay.core.data

import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.Json
import java.io.File

/**
 * Small JSON document on app-private storage, written atomically (temp file + rename) so a crash
 * mid-write can't corrupt it. Holds merchant data only (catalogue, cash sales): never card data.
 */
class JsonFileStore<T>(private val file: File, private val serializer: KSerializer<T>) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    fun read(): T? = runCatching { if (file.exists()) json.decodeFromString(serializer, file.readText()) else null }.getOrNull()

    @Synchronized
    fun write(value: T) {
        file.parentFile?.mkdirs()
        val tmp = File(file.parentFile, file.name + ".tmp")
        tmp.writeText(json.encodeToString(serializer, value))
        if (!tmp.renameTo(file)) {
            file.delete()
            tmp.renameTo(file)
        }
    }
}
