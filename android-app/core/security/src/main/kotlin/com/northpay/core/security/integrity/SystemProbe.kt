package com.northpay.core.security.integrity

/** Everything the local integrity checks read from the OS, behind an interface so they are unit-testable. */
interface SystemProbe {
    fun fileExists(path: String): Boolean
    fun systemProperty(name: String): String?
    fun buildTags(): String?
    fun buildFingerprint(): String
    fun buildModel(): String
    fun buildManufacturer(): String
    fun buildProduct(): String
    fun buildHardware(): String
    fun isPackageInstalled(packageName: String): Boolean
    fun isDebuggerConnected(): Boolean
    /** `TracerPid` from /proc/self/status (non-zero when ptrace-attached, e.g. by gdb or frida). */
    fun tracerPid(): Int
    fun isAppDebuggable(): Boolean
    fun isAdbEnabled(): Boolean
}
