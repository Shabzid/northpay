package com.northpay.core.security.signing

import com.northpay.core.security.crypto.AndroidKeystore
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.PublicKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.Base64

/** The device-binding key: an EC P-256 key whose private half never leaves secure hardware. */
interface DeviceSigner {
    /** Base64 X.509 SubjectPublicKeyInfo (what the backend stores as `devicePublicKey`). */
    fun publicKeySpki(): String

    /** ECDSA-SHA256, DER-encoded. */
    fun sign(data: ByteArray): ByteArray

    /** Destroy the key (terminal reset / kill switch). */
    fun destroy()
}

class KeystoreDeviceSigner(private val alias: String = "northpay_device_binding") : DeviceSigner {
    override fun publicKeySpki(): String {
        val key = AndroidKeystore.ecSigningKey(alias)
        val cert = AndroidKeystore.keyStore().getCertificate(alias) ?: error("No certificate for $alias ($key)")
        return Base64.getEncoder().encodeToString(cert.publicKey.encoded)
    }

    override fun sign(data: ByteArray): ByteArray =
        Signature.getInstance("SHA256withECDSA").run {
            initSign(AndroidKeystore.ecSigningKey(alias))
            update(data)
            sign()
        }

    override fun destroy() { AndroidKeystore.delete(alias) }
}

/** Software key for JVM tests and the end-to-end contract test. Never used in the app. */
class SoftwareDeviceSigner : DeviceSigner {
    private val pair = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
    val publicKey: PublicKey get() = pair.public
    private val privateKey: PrivateKey get() = pair.private

    override fun publicKeySpki(): String = Base64.getEncoder().encodeToString(pair.public.encoded)
    override fun sign(data: ByteArray): ByteArray = Signature.getInstance("SHA256withECDSA").run { initSign(privateKey); update(data); sign() }
    override fun destroy() = Unit
}
