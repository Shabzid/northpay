package com.northpay.core.nfc.sandbox

import com.northpay.core.model.CardScheme
import com.northpay.core.model.CvmMethod
import com.northpay.core.model.KernelCardResult
import com.northpay.core.model.NorthPayJson
import com.northpay.core.nfc.emv.ApplicationSelector
import com.northpay.core.nfc.emv.CardLostException
import com.northpay.core.nfc.emv.SelectOnlyChannel
import com.northpay.core.nfc.emv.SelectionResult
import com.northpay.core.nfc.emv.toHex
import com.northpay.core.nfc.kernel.CvmRequirement
import com.northpay.core.nfc.kernel.EndReason
import com.northpay.core.nfc.kernel.KernelDescriptor
import com.northpay.core.nfc.kernel.KernelEvent
import com.northpay.core.nfc.kernel.KernelOutcome
import com.northpay.core.nfc.kernel.KernelTransactionRequest
import com.northpay.core.nfc.kernel.PinResult
import com.northpay.core.nfc.kernel.ReaderAvailability
import com.northpay.core.nfc.kernel.SoftPosKernelAdapter
import com.northpay.core.nfc.kernel.TryAgainReason
import com.northpay.core.nfc.reader.NfcTagSource
import kotlinx.coroutines.selects.select
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.IOException
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/**
 * SANDBOX ONLY. A stand-in for a certified kernel so the whole payment flow can be built and tested
 * before an MPoC SDK is licensed. It is deliberately incapable of reading cardholder data:
 *
 *  - Real cards (via [NfcTagSource], `NfcAdapter.enableReaderMode` + `IsoDep`): it performs EMV
 *    application selection only: SELECT PPSE and SELECT AID, through [SelectOnlyChannel], which blocks
 *    GPO / READ RECORD at the byte level. From that it learns the scheme and label, nothing else.
 *  - Simulated cards ([SimulatedTapSource]): canned PPSE/FCI responses from [TestCard].
 *
 * The masked PAN is synthesised from the scheme's TEST BIN, and the "encrypted" EMV blob is a
 * `sandbox.` envelope the sandbox acquirer accepts. [KernelDescriptor.certified] is false, so
 * [com.northpay.core.nfc.kernel.KernelPolicy] refuses this adapter in release builds.
 */
class MockEmvNfcAdapter(
    private val nfc: NfcTagSource?,
    private val simulated: SimulatedTapSource,
    private val random: SecureRandom = SecureRandom(),
) : SoftPosKernelAdapter {

    override val descriptor = KernelDescriptor(
        id = "northpay-sandbox-kernel",
        vendor = "NorthPay (sandbox)",
        version = "1.0.0",
        certified = false,
        supportedSchemes = setOf(CardScheme.VISA, CardScheme.MASTERCARD, CardScheme.UNIONPAY, CardScheme.TAKAPAY, CardScheme.AMEX),
    )

    private val selector = ApplicationSelector(descriptor.supportedSchemes)

    override fun availability(): ReaderAvailability = when (val a = nfc?.availability()) {
        null, ReaderAvailability.NFC_UNSUPPORTED -> ReaderAvailability.SIMULATED_ONLY
        else -> a // READY, or NFC_DISABLED (simulated taps still work; the UI prompts to enable NFC)
    }

    override suspend fun readCard(request: KernelTransactionRequest, onEvent: (KernelEvent) -> Unit): KernelOutcome {
        onEvent(KernelEvent.WaitingForCard)
        val presented = awaitCard()
        onEvent(KernelEvent.CardDetected)
        try {
            onEvent(KernelEvent.Processing)
            val selection = selector.select(SelectOnlyChannel(presented.channel))
            val app = when (selection) {
                is SelectionResult.Selected -> selection.application
                SelectionResult.NoSupportedApplication ->
                    return KernelOutcome.EndApplication(
                        if (presented is PresentedCard.Simulated && presented.card == TestCard.NOT_PAYMENT) EndReason.NOT_A_PAYMENT_CARD else EndReason.NO_SUPPORTED_APPLICATION,
                    )
            }
            onEvent(KernelEvent.RemoveCard)

            val test = (presented as? PresentedCard.Simulated)?.card
            val wallet = test?.wallet
            val aboveLimit = request.amount > request.cvmLimit || test?.forcePin == true
            val (cvm, requirement) = when {
                !aboveLimit -> CvmMethod.NO_CVM to CvmRequirement.NONE
                wallet != null -> CvmMethod.CDCVM to CvmRequirement.NONE // verified on the phone/watch
                else -> CvmMethod.NO_CVM to CvmRequirement.ONLINE_PIN // becomes ONLINE_PIN once captured
            }
            val bin = test?.testBin ?: SANDBOX_BINS.getValue(app.scheme)
            val last4 = test?.last4 ?: digits4((presented as PresentedCard.Physical).uidHash)
            val fingerprint = when (presented) {
                is PresentedCard.Simulated -> "sim:${presented.card.name}"
                is PresentedCard.Physical -> "nfc:${presented.uidHash}:${app.aid}"
            }
            val un = hex(4)
            val arqc = hex(8)
            val card = KernelCardResult(
                scheme = app.scheme,
                walletType = wallet,
                maskedPan = "$bin******$last4",
                panToken = "sbx_" + sha256(fingerprint).take(40),
                aid = app.aid,
                applicationLabel = app.label?.take(16),
                tvr = "0000000000",
                cvm = cvm,
                encryptedEmvBlob = blob(SandboxEmvData(aid = app.aid, amountPoisha = request.amount.value, currency = request.currencyNumeric, cvm = cvm.name, un = un, atc = hex(2), arqc = arqc, sbxRc = test?.sandboxResponseCode)),
                arqc = arqc,
                unpredictableNumber = un,
            )
            return KernelOutcome.OnlineRequest(card, requirement)
        } catch (e: CardLostException) {
            return KernelOutcome.TryAgain(TryAgainReason.CARD_REMOVED)
        } catch (e: IOException) {
            return KernelOutcome.TryAgain(TryAgainReason.COMMUNICATION_ERROR)
        } finally {
            (presented.channel as? AutoCloseable)?.runCatching { close() }
        }
    }

    override suspend fun completeOnlinePin(card: KernelCardResult, pin: PinResult.Captured): KernelCardResult {
        val data = Json.decodeFromString(SandboxEmvData.serializer(), String(Base64.getUrlDecoder().decode(card.encryptedEmvBlob.removePrefix(BLOB_PREFIX))))
        return card.copy(cvm = CvmMethod.ONLINE_PIN, encryptedEmvBlob = blob(data.copy(cvm = CvmMethod.ONLINE_PIN.name, pinRef = pin.encryptedPinData)))
    }

    /** First of: a real tag in the RF field, or a simulated tap. The loser is cancelled (reader disarmed). */
    private suspend fun awaitCard(): PresentedCard = coroutineScope {
        val sim = async { simulated.awaitTap() }
        val real = nfc?.takeIf { it.availability() == ReaderAvailability.READY }?.let { src -> async { src.awaitTag() } }
        val winner: PresentedCard = if (real == null) sim.await() else select {
            sim.onAwait { it }
            real.onAwait { it }
        }
        sim.cancel()
        real?.cancel()
        winner
    }

    /** Opaque stand-in for the kernel's encrypted tag-55 data. Contains no cardholder data. */
    @Serializable
    private data class SandboxEmvData(
        val v: Int = 1,
        val aid: String,
        val amountPoisha: Long,
        val currency: String,
        val cvm: String,
        val un: String,
        val atc: String,
        val arqc: String,
        val pinRef: String? = null,
        /** Sandbox acquirer instruction (see TestCard.sandboxResponseCode). */
        val sbxRc: String? = null,
    )

    private fun blob(data: SandboxEmvData) =
        BLOB_PREFIX + Base64.getUrlEncoder().withoutPadding().encodeToString(NorthPayJson.encodeToString(SandboxEmvData.serializer(), data).toByteArray())

    private fun hex(bytes: Int) = ByteArray(bytes).also(random::nextBytes).toHex()

    companion object {
        const val BLOB_PREFIX = "sandbox."

        /** Scheme test BINs for synthesised masked PANs on real-card sandbox taps. */
        private val SANDBOX_BINS = mapOf(
            CardScheme.VISA to "476173",
            CardScheme.MASTERCARD to "541333",
            CardScheme.UNIONPAY to "622126",
            CardScheme.TAKAPAY to "999901",
            CardScheme.AMEX to "374245",
            CardScheme.UNKNOWN to "000000",
        )

        private fun sha256(s: String) = MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).toHex().lowercase()

        private fun digits4(seed: String) = (sha256(seed).take(8).toLong(16) % 10_000).toString().padStart(4, '0')
    }
}
