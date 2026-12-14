package com.northpay.core.security.window

import android.app.Activity
import android.os.Build
import android.view.MotionEvent
import android.view.WindowManager

/**
 * Screen-level protections for payment and PIN screens:
 *  - FLAG_SECURE: no screenshots, screen recording, casting or recents thumbnails;
 *  - hide other apps' overlay windows (API 31+), the main tapjacking / PIN-capture vector;
 *  - touches delivered while another window obscures ours are dropped (filterTouchesWhenObscured).
 */
object WindowSecurity {

    /** Applied once in MainActivity.onCreate: every screen filters obscured touches. */
    fun enableTapjackingProtection(activity: Activity) {
        activity.window.decorView.filterTouchesWhenObscured = true
    }

    /** Turn on for payment / PIN screens; reference-counted so nested secure screens compose. */
    fun setSecure(activity: Activity, secure: Boolean) {
        val count = (activity.window.decorView.getTag(TAG_KEY) as? Int ?: 0) + if (secure) 1 else -1
        activity.window.decorView.setTag(TAG_KEY, count.coerceAtLeast(0))
        if (count > 0) {
            activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) activity.window.setHideOverlayWindows(true)
        } else {
            activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) activity.window.setHideOverlayWindows(false)
        }
    }

    /** True if [event] arrived while another app's window covered (part of) ours. */
    fun isObscured(event: MotionEvent): Boolean =
        event.flags and (MotionEvent.FLAG_WINDOW_IS_OBSCURED or MotionEvent.FLAG_WINDOW_IS_PARTIALLY_OBSCURED) != 0

    private val TAG_KEY = com.northpay.core.security.R.id.northpay_secure_window_count
}
