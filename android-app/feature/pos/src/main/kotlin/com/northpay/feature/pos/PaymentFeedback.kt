package com.northpay.feature.pos

import android.content.Context
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

/** Audio + haptic confirmation: the cashier often is not looking at the screen when the card is read. */
interface PaymentFeedback {
    fun cardRead()
    fun approved()
    fun declined()
}

class AndroidPaymentFeedback(context: Context) : PaymentFeedback {
    private val app = context.applicationContext
    private val tones by lazy { runCatching { ToneGenerator(AudioManager.STREAM_NOTIFICATION, 90) }.getOrNull() }
    private val vibrator: Vibrator? by lazy {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) app.getSystemService(VibratorManager::class.java)?.defaultVibrator
        else @Suppress("DEPRECATION") app.getSystemService(Vibrator::class.java)
    }

    override fun cardRead() {
        tones?.startTone(ToneGenerator.TONE_PROP_BEEP, 120)
        vibrate(longArrayOf(0, 40))
    }

    /** Rising two-note chime + a firm double pulse. */
    override fun approved() {
        tones?.startTone(ToneGenerator.TONE_PROP_ACK, 300)
        vibrate(longArrayOf(0, 60, 80, 60))
    }

    override fun declined() {
        tones?.startTone(ToneGenerator.TONE_PROP_NACK, 400)
        vibrate(longArrayOf(0, 250))
    }

    private fun vibrate(pattern: LongArray) {
        runCatching { vibrator?.vibrate(VibrationEffect.createWaveform(pattern, -1)) }
    }
}
