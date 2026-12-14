package com.northpay.core.network

import com.northpay.core.security.signing.RequestSigning
import com.northpay.core.security.tls.TlsPinningConfig
import okhttp3.CertificatePinner
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

object HttpClientFactory {
    /**
     * Payment calls must not hang: the acquirer switch times out at ~30 s, so the read timeout leaves a
     * margin. Redirects are refused (a redirect would bypass the signature's path binding). No HTTP
     * logging interceptor is installed: request bodies are never logged.
     */
    fun create(signing: RequestSigning, tokenProvider: () -> String?, pinning: TlsPinningConfig): OkHttpClient =
        OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(45, TimeUnit.SECONDS)
            .writeTimeout(15, TimeUnit.SECONDS)
            .callTimeout(60, TimeUnit.SECONDS)
            .followRedirects(false)
            .followSslRedirects(false)
            .retryOnConnectionFailure(false) // retries are explicit and idempotency-keyed (PaymentGateway)
            .addInterceptor(SigningInterceptor(signing, tokenProvider))
            .apply {
                if (pinning.isEnabled) {
                    certificatePinner(
                        CertificatePinner.Builder().apply { pinning.pins.forEach { (host, pins) -> add(host, *pins.toTypedArray()) } }.build(),
                    )
                }
            }
            .build()
}
