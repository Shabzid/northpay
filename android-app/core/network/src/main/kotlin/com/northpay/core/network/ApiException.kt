package com.northpay.core.network

import java.io.IOException

/** The backend answered with an error envelope. [code] is the machine code (e.g. TERMINAL_KILLED). */
class ApiException(val httpStatus: Int, val code: String, val detail: String) : IOException("$code: $detail") {
    val isClientError get() = httpStatus in 400..499
}

/** Codes that end the terminal's session: credentials are wiped and the app shows why. */
object SessionCodes {
    const val TERMINAL_KILLED = "TERMINAL_KILLED"
    const val TERMINAL_INACTIVE = "TERMINAL_INACTIVE"
    const val DEVICE_MISMATCH = "DEVICE_MISMATCH"
    const val MERCHANT_NOT_ACTIVE = "MERCHANT_NOT_ACTIVE"
    const val ATTESTATION_REQUIRED = "ATTESTATION_REQUIRED"
    const val ATTESTATION_FAILED = "ATTESTATION_FAILED"
    const val UNAUTHORIZED = "UNAUTHORIZED"
}
