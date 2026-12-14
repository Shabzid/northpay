package com.northpay.core.nfc.reader

import android.app.Activity
import android.content.Context
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.nfc.TagLostException
import android.nfc.tech.IsoDep
import android.os.Bundle
import com.northpay.core.common.log.SecureLog
import com.northpay.core.nfc.emv.ApduChannel
import com.northpay.core.nfc.emv.CardLostException
import com.northpay.core.nfc.emv.toHex
import com.northpay.core.nfc.kernel.ReaderAvailability
import com.northpay.core.nfc.sandbox.PresentedCard
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.io.IOException
import java.lang.ref.WeakReference
import java.security.MessageDigest
import kotlin.coroutines.resume

/**
 * Reads cards with `NfcAdapter.enableReaderMode`, which (unlike foreground dispatch) gives the app
 * exclusive use of the RF field and suppresses Android's own NDEF handling and sounds.
 *
 * Reader mode needs a resumed Activity: MainActivity calls [attach] in onResume and [detach] in onPause.
 */
class ReaderModeTagSource(context: Context) : NfcTagSource {
    private val adapter: NfcAdapter? = NfcAdapter.getDefaultAdapter(context.applicationContext)
    @Volatile private var activity: WeakReference<Activity>? = null

    fun attach(activity: Activity) { this.activity = WeakReference(activity) }
    fun detach(activity: Activity) {
        if (this.activity?.get() === activity) {
            runCatching { adapter?.disableReaderMode(activity) }
            this.activity = null
        }
    }

    override fun availability(): ReaderAvailability = when {
        adapter == null -> ReaderAvailability.NFC_UNSUPPORTED
        !adapter.isEnabled -> ReaderAvailability.NFC_DISABLED
        else -> ReaderAvailability.READY
    }

    override suspend fun awaitTag(): PresentedCard.Physical = suspendCancellableCoroutine { cont ->
        val nfc = adapter
        val host = activity?.get()
        if (nfc == null || host == null) {
            cont.cancel(IllegalStateException(if (nfc == null) "No NFC adapter" else "No resumed activity for reader mode"))
            return@suspendCancellableCoroutine
        }
        val callback = NfcAdapter.ReaderCallback { tag: Tag ->
            val isoDep = IsoDep.get(tag)
            if (isoDep == null) {
                SecureLog.i(TAG, "Ignoring non ISO-DEP tag")
                return@ReaderCallback // keep waiting: not a contactless payment card
            }
            try {
                isoDep.connect()
                isoDep.timeout = TRANSCEIVE_TIMEOUT_MS
            } catch (e: IOException) {
                SecureLog.w(TAG, "IsoDep connect failed", e)
                return@ReaderCallback
            }
            val uidHash = MessageDigest.getInstance("SHA-256").digest(tag.id).toHex().take(16)
            if (cont.isActive) cont.resume(PresentedCard.Physical(IsoDepChannel(isoDep), uidHash)) else runCatching { isoDep.close() }
            host.runOnUiThread { runCatching { nfc.disableReaderMode(host) } } // one card per read: stop polling
        }
        val extras = Bundle().apply { putInt(NfcAdapter.EXTRA_READER_PRESENCE_CHECK_DELAY, PRESENCE_CHECK_DELAY_MS) }
        host.runOnUiThread { if (cont.isActive) nfc.enableReaderMode(host, callback, READER_FLAGS, extras) }
        cont.invokeOnCancellation { host.runOnUiThread { runCatching { nfc.disableReaderMode(host) } } }
    }

    companion object {
        private const val TAG = "ReaderMode"
        private const val TRANSCEIVE_TIMEOUT_MS = 5_000
        private const val PRESENCE_CHECK_DELAY_MS = 250

        /** NFC-A + NFC-B (all EMV contactless cards and phone wallets), no NDEF probing, no system beep. */
        const val READER_FLAGS = NfcAdapter.FLAG_READER_NFC_A or
            NfcAdapter.FLAG_READER_NFC_B or
            NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK or
            NfcAdapter.FLAG_READER_NO_PLATFORM_SOUNDS
    }
}

/** [ApduChannel] over a connected [IsoDep]. Blocking I/O runs on Dispatchers.IO. */
class IsoDepChannel(private val isoDep: IsoDep) : ApduChannel, AutoCloseable {
    override suspend fun transceive(command: ByteArray): ByteArray = withContext(Dispatchers.IO) {
        try {
            isoDep.transceive(command)
        } catch (e: TagLostException) {
            throw CardLostException()
        } catch (e: SecurityException) {
            throw CardLostException("Tag out of date")
        }
    }

    override fun close() { runCatching { isoDep.close() } }
}
