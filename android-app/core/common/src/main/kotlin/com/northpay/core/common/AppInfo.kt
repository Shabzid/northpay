package com.northpay.core.common

/** Build facts the feature modules need, provided by :app. */
data class AppInfo(
    val packageName: String,
    val versionName: String,
    val deviceModel: String,
    val osVersion: String,
    /** Sandbox build: sandbox kernel, sandbox integrity tokens, simulated taps. */
    val sandbox: Boolean,
    /** Debug build: shows the Sandbox Dev Bar (simulate approve / PIN / decline / read error). */
    val devTools: Boolean = false,
)
