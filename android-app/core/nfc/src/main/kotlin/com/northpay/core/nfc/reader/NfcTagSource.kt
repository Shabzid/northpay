package com.northpay.core.nfc.reader

import com.northpay.core.nfc.kernel.ReaderAvailability
import com.northpay.core.nfc.sandbox.PresentedCard

/** Supplies ISO-DEP cards from the phone's NFC controller. */
interface NfcTagSource {
    fun availability(): ReaderAvailability

    /** Enable reader mode, suspend until an ISO-DEP tag is connected, then disable reader mode. */
    suspend fun awaitTag(): PresentedCard.Physical
}
