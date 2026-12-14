package com.northpay.core.ui.security

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.view.MotionEvent
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInteropFilter
import androidx.compose.ui.platform.LocalContext
import com.northpay.core.security.window.WindowSecurity

/**
 * Marks the current screen as a payment / PIN screen while it is in composition: FLAG_SECURE (no
 * screenshots, recording or recents preview) and, on Android 12+, other apps' overlays are hidden.
 */
@Composable
fun SecureScreen() {
    val activity = LocalContext.current.findActivity() ?: return
    DisposableEffect(activity) {
        WindowSecurity.setSecure(activity, true)
        onDispose { WindowSecurity.setSecure(activity, false) }
    }
}

/**
 * Drops touches that arrive while another window covers (part of) the screen: a tapjacking overlay
 * cannot click "Charge" or harvest PIN taps. Complements `filterTouchesWhenObscured` on the root view.
 */
@OptIn(ExperimentalComposeUiApi::class)
fun Modifier.rejectObscuredTouches(): Modifier = pointerInteropFilter { event: MotionEvent -> WindowSecurity.isObscured(event) }

tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}
