package com.northpay.core.common.log

import com.northpay.core.common.pci.CardDataGuard

/**
 * The only logger app code may use. Every message passes through [CardDataGuard.redact], so even a
 * programming mistake cannot write a PAN or Track 2 to logcat. Release builds install [Sink.NONE].
 */
object SecureLog {
    fun interface Sink {
        fun write(level: Level, tag: String, message: String, error: Throwable?)

        companion object {
            val NONE = Sink { _, _, _, _ -> }
        }
    }

    enum class Level { DEBUG, INFO, WARN, ERROR }

    @Volatile
    var sink: Sink = Sink.NONE

    fun d(tag: String, message: String) = log(Level.DEBUG, tag, message, null)
    fun i(tag: String, message: String) = log(Level.INFO, tag, message, null)
    fun w(tag: String, message: String, error: Throwable? = null) = log(Level.WARN, tag, message, error)
    fun e(tag: String, message: String, error: Throwable? = null) = log(Level.ERROR, tag, message, error)

    private fun log(level: Level, tag: String, message: String, error: Throwable?) {
        // Throwable messages can carry request bodies: log only the type, never the message.
        val safeError = error?.let { RedactedThrowable(it) }
        sink.write(level, tag, CardDataGuard.redact(message), safeError)
    }

    /** Wraps a throwable, keeping its class and stack trace but redacting its message. */
    class RedactedThrowable(cause: Throwable) : Throwable(
        "${cause::class.java.simpleName}: ${cause.message?.let(CardDataGuard::redact) ?: ""}",
    ) {
        init { stackTrace = cause.stackTrace }
    }
}
