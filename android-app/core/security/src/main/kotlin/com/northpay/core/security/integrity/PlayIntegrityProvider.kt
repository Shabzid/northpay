package com.northpay.core.security.integrity

import android.content.Context
import com.google.android.play.core.integrity.IntegrityManagerFactory
import com.google.android.play.core.integrity.IntegrityTokenRequest
import com.northpay.core.model.IntegrityVerdict
import com.northpay.core.model.NorthPayJson
import kotlinx.coroutines.suspendCancellableCoroutine
import java.util.Base64
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Obtains an opaque Play Integrity token for a server-issued nonce. Never decodes it on-device. */
interface PlayIntegrityProvider {
    suspend fun requestToken(nonce: String, localReport: IntegrityReport): String
}

/**
 * Production: Play Integrity "classic" request, so the server nonce is embedded in the verdict
 * (`requestDetails.nonce`) and the backend can prove freshness and single use.
 */
class GooglePlayIntegrityProvider(context: Context, private val cloudProjectNumber: Long) : PlayIntegrityProvider {
    private val manager = IntegrityManagerFactory.create(context.applicationContext)

    override suspend fun requestToken(nonce: String, localReport: IntegrityReport): String = suspendCancellableCoroutine { cont ->
        val request = IntegrityTokenRequest.builder().setNonce(nonce).setCloudProjectNumber(cloudProjectNumber).build()
        manager.requestIntegrityToken(request)
            .addOnSuccessListener { cont.resume(it.token()) }
            .addOnFailureListener { cont.resumeWithException(it) }
    }
}

/**
 * Sandbox: builds a `sandbox.<base64url(verdict JSON)>` token that the backend's SandboxIntegrityVerifier
 * decodes. It reflects the LOCAL checks honestly (a rooted device gets no device-integrity label, so the
 * backend rejects it) and labels the app UNRECOGNIZED_VERSION, which only a sandbox backend accepts.
 */
class SandboxPlayIntegrityProvider(
    private val packageName: String,
    private val clock: () -> Long = System::currentTimeMillis,
) : PlayIntegrityProvider {
    override suspend fun requestToken(nonce: String, localReport: IntegrityReport): String = token(nonce, localReport)

    fun token(nonce: String, localReport: IntegrityReport): String {
        val verdict = IntegrityVerdict(
            requestDetails = IntegrityVerdict.RequestDetails(packageName, nonce, clock().toString()),
            appIntegrity = IntegrityVerdict.AppIntegrity("UNRECOGNIZED_VERSION", packageName),
            deviceIntegrity = IntegrityVerdict.DeviceIntegrity(
                if (localReport.deviceCompromised) emptyList() else listOf("MEETS_DEVICE_INTEGRITY"),
            ),
            environmentDetails = IntegrityVerdict.EnvironmentDetails(playProtectVerdict = "NO_ISSUES"),
        )
        val json = NorthPayJson.encodeToString(IntegrityVerdict.serializer(), verdict)
        return "sandbox." + Base64.getUrlEncoder().withoutPadding().encodeToString(json.toByteArray())
    }
}
