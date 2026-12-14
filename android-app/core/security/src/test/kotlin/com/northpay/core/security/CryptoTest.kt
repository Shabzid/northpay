package com.northpay.core.security

import com.northpay.core.security.crypto.AesGcmAead
import com.northpay.core.security.crypto.KeyValueBackend
import com.northpay.core.security.crypto.SecureTokenStore
import com.northpay.core.security.signing.RequestSigning
import com.northpay.core.security.signing.SoftwareDeviceSigner
import com.northpay.core.security.tls.TlsPinningConfig
import java.security.KeyFactory
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import java.util.Base64
import javax.crypto.KeyGenerator
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class CryptoTest {
    private class MapBackend : KeyValueBackend {
        val map = mutableMapOf<String, String>()
        override fun get(key: String) = map[key]
        override fun put(key: String, value: String?) { if (value == null) map.remove(key) else map[key] = value }
        override fun clear() = map.clear()
    }

    private val key = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()

    @Test fun `token store encrypts at rest and round-trips`() {
        val backend = MapBackend()
        val store = SecureTokenStore(backend, AesGcmAead { key })
        store.put("jwt", "eyJhbGciOiJIUzI1NiJ9.secret")
        assertFalse(backend.map.getValue("jwt").contains("secret"))
        assertEquals("eyJhbGciOiJIUzI1NiJ9.secret", store.get("jwt"))
        store.put("jwt", null)
        assertNull(store.get("jwt"))
    }

    @Test fun `ciphertexts cannot be swapped between entries and tampering drops the value`() {
        val backend = MapBackend()
        val store = SecureTokenStore(backend, AesGcmAead { key })
        store.put("a", "alpha"); store.put("b", "beta")
        backend.map["a"] = backend.map.getValue("b")
        assertNull(store.get("a"), "AAD binds ciphertext to its entry")
        assertNull(backend.map["a"], "undecryptable value is removed")
    }

    @Test fun `a lost key (e g reset lock screen) forces re-activation instead of crashing`() {
        val backend = MapBackend()
        SecureTokenStore(backend, AesGcmAead { key }).put("jwt", "x")
        val other = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
        assertNull(SecureTokenStore(backend, AesGcmAead { other }).get("jwt"))
    }

    @Test fun `request signature verifies with the registered SPKI over the backend canonical string`() {
        val signer = SoftwareDeviceSigner()
        val body = """{"rail":"BANGLA_QR","amountPoisha":250000,"idempotencyKey":"np_abcdefghijklmnop"}""".toByteArray()
        val h = RequestSigning(signer) { 1_765_699_200_000 }.sign("post", "/v1/terminal/sales", body)
        assertEquals("1765699200000", h.timestamp)
        assertTrue(h.nonce.length >= 16)

        val canonical = RequestSigning.canonical("POST", "/v1/terminal/sales", h.timestamp, h.nonce, body)
        assertEquals("POST\n/v1/terminal/sales\n1765699200000\n${h.nonce}\n${RequestSigning.sha256Hex(body)}", canonical)

        // Verify exactly as the backend does: SPKI from base64, SHA256withECDSA, DER signature.
        val pub = KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(Base64.getDecoder().decode(signer.publicKeySpki())))
        val ok = Signature.getInstance("SHA256withECDSA").run { initVerify(pub); update(canonical.toByteArray()); verify(Base64.getDecoder().decode(h.signature)) }
        assertTrue(ok)
    }

    @Test fun `sha256 of an empty body matches the well-known digest`() {
        assertEquals("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", RequestSigning.sha256Hex(ByteArray(0)))
    }

    @Test fun `pinning config requires a backup pin and well-formed digests`() {
        val pin = "sha256/" + Base64.getEncoder().encodeToString(ByteArray(32) { 1 })
        val backup = "sha256/" + Base64.getEncoder().encodeToString(ByteArray(32) { 2 })
        assertEquals(listOf(pin, backup), TlsPinningConfig.parse("api.northpay.example=$pin,$backup").pins["api.northpay.example"])
        assertFailsWith<IllegalArgumentException> { TlsPinningConfig.parse("api.northpay.example=$pin") }
        assertFailsWith<IllegalArgumentException> { TlsPinningConfig.parse("api.northpay.example=sha256/short,$backup") }
        assertFalse(TlsPinningConfig.DISABLED.isEnabled)
    }
}
