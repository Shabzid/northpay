package com.northpay.core.model

import kotlinx.serialization.Serializable

@Serializable
data class MerchantInfo(
    val id: String,
    val mid: String,
    val tradeName: String,
    val city: String,
    val mcc: String,
    /** Contactless CVM limit: above this the cardholder must verify (PIN-on-glass or CDCVM). */
    val cvmLimitPoisha: Long,
)

@Serializable
data class CurrencyInfo(val code: String, val numeric: String, val symbol: String)

/** `GET /v1/terminal/me` */
@Serializable
data class TerminalConfig(
    val terminalId: String,
    val tid: String,
    val status: TerminalStatus,
    val batchNumber: Int,
    val attestationStatus: AttestationStatus,
    val merchant: MerchantInfo,
    val currency: CurrencyInfo,
    val qrTtlSeconds: Int,
)

/** `POST /v1/terminals/activation/otp` */
@Serializable
data class ActivationOtpRequest(val activationCode: String)

@Serializable
data class ActivationOtpResponse(
    val tid: String,
    val maskedMobile: String,
    val otpExpiresInSeconds: Int,
    val attestationNonce: String,
)

/** `POST /v1/terminals/activation` */
@Serializable
data class TerminalActivationRequest(
    val activationCode: String,
    val otp: String,
    val deviceModel: String,
    val osVersion: String,
    val appVersion: String,
    /** Base64 SPKI of the hardware-backed Keystore signing key. */
    val devicePublicKey: String,
    /** Play Integrity token (verified server-side only). */
    val integrityToken: String,
)

@Serializable
data class ActivationResponse(val token: String, val terminal: TerminalConfig)

@Serializable
data class NonceResponse(val nonce: String)

@Serializable
data class AttestationSubmitRequest(val integrityToken: String)

@Serializable
data class AttestationResponse(val status: AttestationStatus, val reasons: List<String> = emptyList(), val validUntil: String)
