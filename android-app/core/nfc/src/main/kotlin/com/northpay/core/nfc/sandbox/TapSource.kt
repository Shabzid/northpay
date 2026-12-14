package com.northpay.core.nfc.sandbox

import com.northpay.core.nfc.emv.ApduChannel
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.first

/** A card presented to the sandbox kernel: a real NFC tag or a simulated test card. */
sealed interface PresentedCard {
    val channel: ApduChannel

    /** A real ISO-DEP tag. [uidHash] is a hash of the RF UID (many wallets randomise it per tap). */
    class Physical(override val channel: ApduChannel, val uidHash: String) : PresentedCard
    class Simulated(val card: TestCard) : PresentedCard {
        override val channel: ApduChannel = SimulatedCard(card)
    }
}

/**
 * Simulated taps for emulators and demos. The POS screen's "Simulate tap" picker calls [tap]; the
 * sandbox kernel consumes it as if the card had entered the RF field. Only the latest tap is kept, and
 * taps made while no read is waiting are discarded, so a stale tap can never pay a later sale.
 */
class SimulatedTapSource {
    private val taps = MutableSharedFlow<TestCard>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)

    val isWaiting get() = taps.subscriptionCount.value > 0

    fun tap(card: TestCard): Boolean = isWaiting && taps.tryEmit(card)

    suspend fun awaitTap(): PresentedCard.Simulated = PresentedCard.Simulated(taps.first())
}
