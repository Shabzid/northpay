package com.northpay.core.security.integrity

import com.northpay.core.security.integrity.IntegrityFinding.Category

/** What the app does about each category of finding. */
data class IntegrityPolicy(
    val blockRoot: Boolean = true,
    val blockBootloaderUnlocked: Boolean = true,
    val blockDebugger: Boolean = true,
    val blockEmulator: Boolean = true,
) {
    companion object {
        /** Release builds: any finding blocks payments. */
        val PRODUCTION = IntegrityPolicy()

        /** Sandbox/debug builds: developers use emulators and debuggers, so those only warn. */
        val SANDBOX = IntegrityPolicy(blockDebugger = false, blockEmulator = false)
    }

    fun blocks(category: Category) = when (category) {
        Category.ROOT -> blockRoot
        Category.BOOTLOADER -> blockBootloaderUnlocked
        Category.DEBUGGER -> blockDebugger
        Category.EMULATOR -> blockEmulator
    }
}

data class IntegrityReport(val findings: Set<IntegrityFinding>, val blocking: Set<IntegrityFinding>) {
    val verdict: Verdict get() = when {
        blocking.isNotEmpty() -> Verdict.BLOCK
        findings.isNotEmpty() -> Verdict.WARN
        else -> Verdict.ALLOW
    }

    /** True if the OS integrity itself is in doubt (what a server-side MEETS_DEVICE_INTEGRITY would catch). */
    val deviceCompromised get() = findings.any { it.category == Category.ROOT || it.category == Category.BOOTLOADER }

    enum class Verdict { ALLOW, WARN, BLOCK }
}

/**
 * Front door for device integrity:
 *  1. [evaluate]: local root / bootloader / debugger / emulator heuristics under an [IntegrityPolicy].
 *     BLOCK disables the payment screens on-device.
 *  2. [attestationToken]: a Play Integrity token bound to a server nonce. The verdict is decoded and
 *     judged by the backend only; the backend refuses payments from terminals without a passing,
 *     fresh attestation, whatever the app decides locally.
 *
 * Tapjacking and screen-capture protection live in [com.northpay.core.security.window.WindowSecurity].
 */
class DeviceIntegrityGuard(
    private val checks: IntegrityChecks,
    private val policy: IntegrityPolicy,
    private val integrity: PlayIntegrityProvider,
) {
    fun evaluate(): IntegrityReport {
        val findings = checks.run()
        return IntegrityReport(findings, findings.filterTo(mutableSetOf()) { policy.blocks(it.category) })
    }

    suspend fun attestationToken(serverNonce: String): String = integrity.requestToken(serverNonce, evaluate())
}
