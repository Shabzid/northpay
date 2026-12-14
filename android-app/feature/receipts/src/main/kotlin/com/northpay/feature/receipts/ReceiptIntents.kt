package com.northpay.feature.receipts

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import com.northpay.core.model.ReceiptChannel

/** Device-side receipt sharing (cash sales): opens WhatsApp / Messages / Mail with the text filled in. */
object ReceiptIntents {
    fun share(context: Context, channel: ReceiptChannel, to: String, text: String): Boolean {
        val intent = when (channel) {
            ReceiptChannel.WHATSAPP -> Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/${to.removePrefix("+")}?text=" + Uri.encode(text)))
            ReceiptChannel.SMS -> Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:$to")).putExtra("sms_body", text)
            ReceiptChannel.EMAIL -> Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:" + Uri.encode(to)))
                .putExtra(Intent.EXTRA_SUBJECT, text.lineSequence().firstOrNull().orEmpty())
                .putExtra(Intent.EXTRA_TEXT, text)
        }.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try {
            context.startActivity(intent)
            true
        } catch (e: ActivityNotFoundException) {
            false
        }
    }
}
