package com.northpay.core.model

import kotlinx.serialization.Serializable

/**
 * Play Integrity verdict shape (subset used by the backend's `evaluateVerdict`). On-device this type is
 * only used to BUILD sandbox tokens. A real verdict is decoded and judged on the server, never here.
 */
@Serializable
data class IntegrityVerdict(
    val requestDetails: RequestDetails,
    val appIntegrity: AppIntegrity,
    val deviceIntegrity: DeviceIntegrity,
    val environmentDetails: EnvironmentDetails? = null,
) {
    @Serializable data class RequestDetails(val requestPackageName: String, val nonce: String, val timestampMillis: String)
    @Serializable data class AppIntegrity(val appRecognitionVerdict: String, val packageName: String? = null)
    @Serializable data class DeviceIntegrity(val deviceRecognitionVerdict: List<String>)
    @Serializable data class EnvironmentDetails(val playProtectVerdict: String? = null, val appAccessRiskVerdict: AppAccessRisk? = null)
    @Serializable data class AppAccessRisk(val appsDetected: List<String>)
}
