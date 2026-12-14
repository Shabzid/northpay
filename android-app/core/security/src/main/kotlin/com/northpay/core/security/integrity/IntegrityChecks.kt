package com.northpay.core.security.integrity

/** A local signal that the device or app may be compromised. */
enum class IntegrityFinding(val category: Category) {
    SU_BINARY(Category.ROOT),
    ROOT_MANAGEMENT_APP(Category.ROOT),
    TEST_KEYS_BUILD(Category.ROOT),
    INSECURE_SYSTEM_PROPS(Category.ROOT),
    BOOTLOADER_UNLOCKED(Category.BOOTLOADER),
    VERIFIED_BOOT_NOT_GREEN(Category.BOOTLOADER),
    DEBUGGER_ATTACHED(Category.DEBUGGER),
    PROCESS_TRACED(Category.DEBUGGER),
    APP_DEBUGGABLE(Category.DEBUGGER),
    ADB_ENABLED(Category.DEBUGGER),
    EMULATOR(Category.EMULATOR),
    HOOKING_FRAMEWORK(Category.ROOT);

    enum class Category { ROOT, BOOTLOADER, DEBUGGER, EMULATOR }
}

/**
 * Heuristic device checks. None of these is proof on its own (root can be hidden), which is why the
 * backend's server-side Play Integrity verdict is the real gate; these catch the common cases early
 * and give the merchant a clear message.
 */
class IntegrityChecks(private val probe: SystemProbe) {

    fun run(): Set<IntegrityFinding> = buildSet {
        addAll(root())
        addAll(bootloader())
        addAll(debugger())
        if (isEmulator()) add(IntegrityFinding.EMULATOR)
    }

    fun root(): Set<IntegrityFinding> = buildSet {
        if (SU_PATHS.any(probe::fileExists)) add(IntegrityFinding.SU_BINARY)
        if (ROOT_APPS.any(probe::isPackageInstalled)) add(IntegrityFinding.ROOT_MANAGEMENT_APP)
        if (HOOK_APPS.any(probe::isPackageInstalled) || HOOK_PATHS.any(probe::fileExists)) add(IntegrityFinding.HOOKING_FRAMEWORK)
        if (probe.buildTags()?.contains("test-keys") == true) add(IntegrityFinding.TEST_KEYS_BUILD)
        if (probe.systemProperty("ro.debuggable") == "1" || probe.systemProperty("ro.secure") == "0") add(IntegrityFinding.INSECURE_SYSTEM_PROPS)
    }

    fun bootloader(): Set<IntegrityFinding> = buildSet {
        if (probe.systemProperty("ro.boot.flash.locked") == "0" ||
            probe.systemProperty("ro.boot.vbmeta.device_state") == "unlocked"
        ) add(IntegrityFinding.BOOTLOADER_UNLOCKED)
        val state = probe.systemProperty("ro.boot.verifiedbootstate")
        if (!state.isNullOrEmpty() && state != "green") add(IntegrityFinding.VERIFIED_BOOT_NOT_GREEN)
    }

    fun debugger(): Set<IntegrityFinding> = buildSet {
        if (probe.isDebuggerConnected()) add(IntegrityFinding.DEBUGGER_ATTACHED)
        if (probe.tracerPid() != 0) add(IntegrityFinding.PROCESS_TRACED)
        if (probe.isAppDebuggable()) add(IntegrityFinding.APP_DEBUGGABLE)
        if (probe.isAdbEnabled()) add(IntegrityFinding.ADB_ENABLED)
    }

    fun isEmulator(): Boolean {
        val fp = probe.buildFingerprint()
        val model = probe.buildModel()
        val product = probe.buildProduct()
        val hw = probe.buildHardware()
        return fp.startsWith("generic") || fp.contains("emulator") || fp.contains("/sdk_gphone") ||
            model.contains("Emulator") || model.contains("Android SDK built for") || model.startsWith("sdk_gphone") ||
            probe.buildManufacturer().contains("Genymotion") ||
            product.startsWith("sdk") || product.contains("emulator") || product.contains("simulator") ||
            hw == "goldfish" || hw == "ranchu" || hw.contains("vbox") ||
            probe.systemProperty("ro.kernel.qemu") == "1" ||
            EMULATOR_FILES.any(probe::fileExists)
    }

    companion object {
        val SU_PATHS = listOf(
            "/system/bin/su", "/system/xbin/su", "/sbin/su", "/system/su", "/vendor/bin/su",
            "/su/bin/su", "/data/local/su", "/data/local/bin/su", "/data/local/xbin/su", "/system/sbin/su",
            "/debug_ramdisk/su", "/sbin/.magisk",
        )
        val ROOT_APPS = listOf(
            "com.topjohnwu.magisk", "eu.chainfire.supersu", "com.noshufou.android.su", "com.koushikdutta.superuser",
            "me.weishu.kernelsu", "com.thirdparty.superuser", "com.kingroot.kinguser",
        )
        val HOOK_APPS = listOf("de.robv.android.xposed.installer", "org.lsposed.manager", "com.saurik.substrate")
        val HOOK_PATHS = listOf("/data/local/tmp/frida-server", "/data/local/tmp/re.frida.server", "/system/framework/XposedBridge.jar")
        val EMULATOR_FILES = listOf("/dev/qemu_pipe", "/dev/socket/qemud", "/system/lib/libc_malloc_debug_qemu.so")
    }
}
