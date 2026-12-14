package com.northpay.core.network

import com.northpay.core.security.signing.RequestSigning
import okhttp3.Interceptor
import okhttp3.Response
import okio.Buffer

/**
 * Adds `Authorization: Bearer` and the device signature headers to every `/v1/terminal/` request.
 * The signature covers the exact bytes sent, so the body is read from the request itself.
 */
class SigningInterceptor(
    private val signing: RequestSigning,
    private val tokenProvider: () -> String?,
) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        if (!request.url.encodedPath.startsWith(TERMINAL_PREFIX)) return chain.proceed(request)
        val token = tokenProvider() ?: throw ApiException(401, SessionCodes.UNAUTHORIZED, "Terminal is not activated")
        val body = request.body?.let { b -> Buffer().also(b::writeTo).readByteArray() } ?: ByteArray(0)
        val pathWithQuery = request.url.encodedPath + (request.url.encodedQuery?.let { "?$it" } ?: "")
        val headers = signing.sign(request.method, pathWithQuery, body)
        return chain.proceed(
            request.newBuilder()
                .header("Authorization", "Bearer $token")
                .apply { headers.asMap().forEach { (k, v) -> header(k, v) } }
                .build(),
        )
    }

    companion object {
        const val TERMINAL_PREFIX = "/v1/terminal/"
    }
}
