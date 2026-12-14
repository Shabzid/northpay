package com.northpay.core.nfc.emv

import com.northpay.core.model.CardScheme

/** A payment application offered by the card in its PPSE directory. */
data class CandidateApplication(val aid: String, val label: String?, val priority: Int, val scheme: CardScheme)

/** The application the terminal selected (EMV Book B, "Final Selection"). */
data class SelectedApplication(val aid: String, val label: String?, val scheme: CardScheme, val hasPdol: Boolean)

sealed interface SelectionResult {
    data class Selected(val application: SelectedApplication) : SelectionResult
    /** PPSE absent or no mutually supported AID: "use another interface / card". */
    data object NoSupportedApplication : SelectionResult
}

/**
 * EMV contactless application selection (EMV Book B): SELECT PPSE, build the candidate list from the
 * directory entries, order by Application Priority Indicator, SELECT each candidate until one answers.
 *
 * This is the ONLY card interaction the sandbox performs: PPSE and FCI responses carry public scheme
 * data (AIDs, labels), never cardholder data. GPO / READ RECORD are a certified kernel's job.
 */
class ApplicationSelector(private val supportedSchemes: Set<CardScheme>) {

    suspend fun select(channel: ApduChannel): SelectionResult {
        val candidates = readPpse(channel)
        for (candidate in candidates) {
            val r = ResponseApdu(channel.transceive(Apdu.selectByName(candidate.aid.hexToBytes())))
            if (!r.isSuccess) continue // 6A82 etc.: application blocked / absent, try the next one
            val fci = Tlv.parse(r.data).firstOrNull { it.tag == EmvTags.FCI_TEMPLATE } ?: continue
            val dfName = fci.find(EmvTags.DF_NAME)?.value?.toHex() ?: candidate.aid
            if (!dfName.startsWith(candidate.aid)) continue
            return SelectionResult.Selected(
                SelectedApplication(
                    aid = dfName,
                    label = fci.find(EmvTags.APPLICATION_LABEL)?.text() ?: candidate.label,
                    scheme = candidate.scheme,
                    hasPdol = fci.find(EmvTags.PDOL) != null,
                ),
            )
        }
        return SelectionResult.NoSupportedApplication
    }

    suspend fun readPpse(channel: ApduChannel): List<CandidateApplication> {
        val r = ResponseApdu(channel.transceive(Apdu.selectPpse()))
        if (!r.isSuccess) return emptyList()
        val fci = Tlv.parse(r.data).firstOrNull { it.tag == EmvTags.FCI_TEMPLATE } ?: return emptyList()
        return fci.findAll(EmvTags.DIRECTORY_ENTRY)
            .mapNotNull { entry ->
                val aid = entry.find(EmvTags.AID)?.value?.toHex() ?: return@mapNotNull null
                if (aid.length !in 10..32) return@mapNotNull null
                val scheme = KnownAids.schemeFor(aid)
                if (scheme == CardScheme.UNKNOWN || scheme !in supportedSchemes) return@mapNotNull null
                val priority = entry.find(EmvTags.PRIORITY_INDICATOR)?.value?.firstOrNull()?.toInt()?.and(0x0F) ?: 0
                CandidateApplication(aid, entry.find(EmvTags.APPLICATION_LABEL)?.text(), priority, scheme)
            }
            // Priority 1 is highest; 0 / absent means "no priority" and sorts last. Stable for ties.
            .sortedBy { if (it.priority == 0) Int.MAX_VALUE else it.priority }
    }
}

/**
 * Enforces the sandbox boundary mechanically: only SELECT may reach the card. Anything that could
 * return cardholder data (GPO, READ RECORD, GET DATA, GENERATE AC...) throws before it is sent.
 */
class SelectOnlyChannel(private val delegate: ApduChannel) : ApduChannel {
    override suspend fun transceive(command: ByteArray): ByteArray {
        val ins = Apdu.ins(command)
        if (ins != Apdu.INS_SELECT) throw SecurityException("Sandbox kernel may only SELECT; INS 0x${Integer.toHexString(ins)} blocked")
        return delegate.transceive(command)
    }
}
