package com.northpay.core.security.integrity

import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import android.os.Debug
import android.provider.Settings
import java.io.File

class AndroidSystemProbe(context: Context) : SystemProbe {
    private val app = context.applicationContext

    override fun fileExists(path: String) = runCatching { File(path).exists() }.getOrDefault(false)

    @SuppressLint("PrivateApi")
    override fun systemProperty(name: String): String? = runCatching {
        Class.forName("android.os.SystemProperties").getMethod("get", String::class.java).invoke(null, name) as String
    }.getOrNull()?.takeIf { it.isNotEmpty() }

    override fun buildTags(): String? = Build.TAGS
    override fun buildFingerprint(): String = Build.FINGERPRINT
    override fun buildModel(): String = Build.MODEL
    override fun buildManufacturer(): String = Build.MANUFACTURER
    override fun buildProduct(): String = Build.PRODUCT
    override fun buildHardware(): String = Build.HARDWARE

    // Package visibility (API 30+): the queried packages are declared in the app manifest <queries>.
    override fun isPackageInstalled(packageName: String) = try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            app.packageManager.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
        } else {
            @Suppress("DEPRECATION") app.packageManager.getPackageInfo(packageName, 0)
        }
        true
    } catch (_: PackageManager.NameNotFoundException) {
        false
    }

    override fun isDebuggerConnected() = Debug.isDebuggerConnected() || Debug.waitingForDebugger()

    override fun tracerPid(): Int = runCatching {
        File("/proc/self/status").useLines { lines ->
            lines.firstOrNull { it.startsWith("TracerPid:") }?.substringAfter(':')?.trim()?.toInt() ?: 0
        }
    }.getOrDefault(0)

    override fun isAppDebuggable() = app.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0

    override fun isAdbEnabled() = Settings.Global.getInt(app.contentResolver, Settings.Global.ADB_ENABLED, 0) == 1
}
