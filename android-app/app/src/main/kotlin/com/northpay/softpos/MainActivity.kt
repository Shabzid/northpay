package com.northpay.softpos

import android.os.Bundle
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import com.northpay.core.designsystem.theme.NorthPayTheme
import com.northpay.core.nfc.reader.ReaderModeTagSource
import com.northpay.core.security.window.WindowSecurity
import com.northpay.softpos.ui.NorthPayRoot
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject

/**
 * Single activity. AppCompat so per-app language (English / বাংলা) works back to Android 10.
 * Tapjacking protection is on for the whole window; payment and PIN screens additionally set
 * FLAG_SECURE while they are shown (see SecureScreen).
 */
@AndroidEntryPoint
class MainActivity : AppCompatActivity() {
    @Inject lateinit var readerMode: ReaderModeTagSource

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.light(android.graphics.Color.WHITE, android.graphics.Color.WHITE),
        )
        super.onCreate(savedInstanceState)
        WindowSecurity.enableTapjackingProtection(this)
        setContent { NorthPayTheme { NorthPayRoot() } }
    }

    override fun onResume() {
        super.onResume()
        readerMode.attach(this)
    }

    override fun onPause() {
        readerMode.detach(this)
        super.onPause()
    }
}
