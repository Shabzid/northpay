package com.northpay.core.security

import com.northpay.core.model.IntegrityVerdict
import com.northpay.core.model.NorthPayJson
import com.northpay.core.security.integrity.DeviceIntegrityGuard
import com.northpay.core.security.integrity.IntegrityChecks
import com.northpay.core.security.integrity.IntegrityFinding
import com.northpay.core.security.integrity.IntegrityPolicy
import com.northpay.core.security.integrity.IntegrityReport
import com.northpay.core.security.integrity.SandboxPlayIntegrityProvider
import com.northpay.core.security.integrity.SystemProbe
import kotlinx.coroutines.test.runTest
import java.util.Base64
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** A clean Pixel unless a test says otherwise. */
class FakeProbe(
    var files: Set<String> = emptySet(),
    var props: Map<String, String> = mapOf("ro.boot.verifiedbootstate" to "green", "ro.boot.flash.locked" to "1"),
    var tags: String = "release-keys",
    var fingerprint: String = "google/husky/husky:15/AP4A/123:user/release-keys",
    var model: String = "Pixel 8 Pro",
    var product: String = "husky",
    var hardware: String = "husky",
    var packages: Set<String> = emptySet(),
    var debugger: Boolean = false,
    var tracer: Int = 0,
    var debuggable: Boolean = false,
    var adb: Boolean = false,
) : SystemProbe {
    override fun fileExists(path: String) = path in files
    override fun systemProperty(name: String) = props[name]
    override fun buildTags() = tags
    override fun buildFingerprint() = fingerprint
    override fun buildModel() = model
    override fun buildManufacturer() = "Google"
    override fun buildProduct() = product
    override fun buildHardware() = hardware
    override fun isPackageInstalled(packageName: String) = packageName in packages
    override fun isDebuggerConnected() = debugger
    override fun tracerPid() = tracer
    override fun isAppDebuggable() = debuggable
    override fun isAdbEnabled() = adb
}

class IntegrityTest {
    private fun guard(probe: FakeProbe, policy: IntegrityPolicy = IntegrityPolicy.PRODUCTION) =
        DeviceIntegrityGuard(IntegrityChecks(probe), policy, SandboxPlayIntegrityProvider("com.northpay.softpos") { 1_000L })

    @Test fun `clean production device is allowed`() {
        val r = guard(FakeProbe()).evaluate()
        assertEquals(IntegrityReport.Verdict.ALLOW, r.verdict)
    }

    @Test fun `root signals block`() {
        assertEquals(setOf(IntegrityFinding.SU_BINARY), IntegrityChecks(FakeProbe(files = setOf("/system/xbin/su"))).root())
        assertEquals(setOf(IntegrityFinding.ROOT_MANAGEMENT_APP), IntegrityChecks(FakeProbe(packages = setOf("com.topjohnwu.magisk"))).root())
        assertEquals(setOf(IntegrityFinding.TEST_KEYS_BUILD), IntegrityChecks(FakeProbe(tags = "test-keys")).root())
        assertEquals(setOf(IntegrityFinding.HOOKING_FRAMEWORK), IntegrityChecks(FakeProbe(files = setOf("/data/local/tmp/frida-server"))).root())
        assertEquals(IntegrityReport.Verdict.BLOCK, guard(FakeProbe(files = setOf("/sbin/su"))).evaluate().verdict)
    }

    @Test fun `unlocked bootloader and non-green verified boot block`() {
        val probe = FakeProbe(props = mapOf("ro.boot.flash.locked" to "0", "ro.boot.verifiedbootstate" to "orange"))
        assertEquals(setOf(IntegrityFinding.BOOTLOADER_UNLOCKED, IntegrityFinding.VERIFIED_BOOT_NOT_GREEN), IntegrityChecks(probe).bootloader())
        assertEquals(IntegrityReport.Verdict.BLOCK, guard(probe, IntegrityPolicy.SANDBOX).evaluate().verdict)
    }

    @Test fun `debugger and emulator block in production but only warn in sandbox`() {
        val dev = FakeProbe(debugger = true, tracer = 4242, debuggable = true, adb = true,
            fingerprint = "google/sdk_gphone64_x86_64/emu64x:15/AE3A/1:userdebug/dev-keys", model = "sdk_gphone64_x86_64", product = "sdk_gphone64_x86_64", hardware = "ranchu")
        val checks = IntegrityChecks(dev)
        assertEquals(setOf(IntegrityFinding.DEBUGGER_ATTACHED, IntegrityFinding.PROCESS_TRACED, IntegrityFinding.APP_DEBUGGABLE, IntegrityFinding.ADB_ENABLED), checks.debugger())
        assertTrue(checks.isEmulator())
        assertEquals(IntegrityReport.Verdict.BLOCK, guard(dev).evaluate().verdict)
        val sandbox = guard(dev, IntegrityPolicy.SANDBOX).evaluate()
        assertEquals(IntegrityReport.Verdict.WARN, sandbox.verdict)
        assertTrue(IntegrityFinding.EMULATOR in sandbox.findings)
    }

    @Test fun `sandbox integrity token matches the backend sandbox verifier format`() = runTest {
        val token = guard(FakeProbe()).attestationToken("ABCDEFGHIJKLMNOPQRSTUVWXYZ012345")
        assertTrue(token.startsWith("sandbox."))
        val verdict = NorthPayJson.decodeFromString(IntegrityVerdict.serializer(), String(Base64.getUrlDecoder().decode(token.removePrefix("sandbox."))))
        assertEquals("ABCDEFGHIJKLMNOPQRSTUVWXYZ012345", verdict.requestDetails.nonce)
        assertEquals("com.northpay.softpos", verdict.requestDetails.requestPackageName)
        assertEquals("1000", verdict.requestDetails.timestampMillis)
        assertEquals(listOf("MEETS_DEVICE_INTEGRITY"), verdict.deviceIntegrity.deviceRecognitionVerdict)
    }

    @Test fun `a rooted device gets no device-integrity label so the backend rejects it`() = runTest {
        val token = guard(FakeProbe(files = setOf("/system/bin/su")), IntegrityPolicy.SANDBOX).attestationToken("n".repeat(32))
        val verdict = NorthPayJson.decodeFromString(IntegrityVerdict.serializer(), String(Base64.getUrlDecoder().decode(token.removePrefix("sandbox."))))
        assertEquals(emptyList(), verdict.deviceIntegrity.deviceRecognitionVerdict)
    }
}
