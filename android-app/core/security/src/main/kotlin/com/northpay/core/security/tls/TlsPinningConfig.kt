package com.northpay.core.security.tls

/**
 * Certificate pinning for the NorthPay API. Pins are base64 SHA-256 of the server's
 * SubjectPublicKeyInfo ("sha256/..."), the format OkHttp's CertificatePinner and Android's
 * network_security_config both use.
 *
 * Rules enforced here so a bad config fails at startup, not in the field:
 *  - at least TWO pins per host (current key + a backup key held offline), so a key rotation
 *    cannot brick the terminal fleet;
 *  - pins are well-formed 32-byte SHA-256 digests.
 */
data class TlsPinningConfig(val pins: Map<String, List<String>>) {
    init {
        pins.forEach { (host, list) ->
            require(host.isNotBlank() && !host.contains('/')) { "Invalid pinned host '$host'" }
            require(list.size >= 2) { "Host $host needs a primary and a backup pin" }
            list.forEach { require(isValidPin(it)) { "Malformed pin for $host: $it" } }
        }
    }

    val isEnabled get() = pins.isNotEmpty()

    companion object {
        /** Sandbox talks to a local backend over plain HTTP (debug network_security_config only). */
        val DISABLED = TlsPinningConfig(emptyMap())

        fun isValidPin(pin: String): Boolean {
            if (!pin.startsWith("sha256/")) return false
            return runCatching { java.util.Base64.getDecoder().decode(pin.removePrefix("sha256/")).size == 32 }.getOrDefault(false)
        }

        /** Parse "host=sha256/AAA,sha256/BBB;host2=..." (from BuildConfig). */
        fun parse(spec: String): TlsPinningConfig = TlsPinningConfig(
            spec.split(';').map(String::trim).filter(String::isNotEmpty).associate { entry ->
                val (host, pins) = entry.split('=', limit = 2).also { require(it.size == 2) { "Bad pin entry '$entry'" } }
                host.trim() to pins.split(',').map(String::trim).filter(String::isNotEmpty)
            },
        )
    }
}
