package com.northpay.core.ui.component

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Contactless
import androidx.compose.material.icons.filled.Payments
import androidx.compose.material.icons.filled.QrCode2
import androidx.compose.material.icons.automirrored.filled.Undo
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import com.northpay.core.designsystem.component.NpTone
import com.northpay.core.model.PaymentMethod
import com.northpay.core.model.PaymentRail
import com.northpay.core.model.TransactionDto
import com.northpay.core.model.TxnState
import com.northpay.core.model.TxnType
import com.northpay.core.ui.R

/**
 * Where a sale is in its life: Authorized (held, not captured), Clearing (captured, waiting for the
 * settlement batch), Settled (in a payout). Terminal failures map to Declined / Voided / Refunded.
 */
enum class Lifecycle(val tone: NpTone) {
    AUTHORIZED(NpTone.Pending),
    CLEARING(NpTone.Pending),
    SETTLED(NpTone.Success),
    PARTIALLY_REFUNDED(NpTone.Neutral),
    REFUNDED(NpTone.Neutral),
    VOIDED(NpTone.Danger),
    DECLINED(NpTone.Danger),
    PENDING(NpTone.Info),
    FAILED(NpTone.Danger),
    REVERSED(NpTone.Neutral),
    CASH(NpTone.Success),
}

fun TransactionDto.lifecycle(): Lifecycle = if (rail == PaymentRail.CASH && state == TxnState.CAPTURED && refundedAmountPoisha == 0L) Lifecycle.CASH else when (state) {
    TxnState.INITIATED -> Lifecycle.PENDING
    TxnState.AUTHORIZED -> Lifecycle.AUTHORIZED
    TxnState.CAPTURED -> when {
        refundedAmountPoisha > 0 -> Lifecycle.PARTIALLY_REFUNDED
        settlementId != null -> Lifecycle.SETTLED
        else -> Lifecycle.CLEARING
    }
    TxnState.REFUNDED -> Lifecycle.REFUNDED
    TxnState.VOIDED -> Lifecycle.VOIDED
    TxnState.FAILED -> if (responseCode != null && responseCode != "00") Lifecycle.DECLINED else Lifecycle.FAILED
}

@Composable
fun Lifecycle.label(): String = stringResource(
    when (this) {
        Lifecycle.AUTHORIZED -> R.string.status_authorized
        Lifecycle.CLEARING -> R.string.status_clearing
        Lifecycle.SETTLED -> R.string.status_settled
        Lifecycle.PARTIALLY_REFUNDED -> R.string.status_partially_refunded
        Lifecycle.REFUNDED -> R.string.status_refunded
        Lifecycle.VOIDED -> R.string.status_voided
        Lifecycle.DECLINED -> R.string.status_declined
        Lifecycle.PENDING -> R.string.status_pending
        Lifecycle.FAILED -> R.string.status_failed
        Lifecycle.REVERSED -> R.string.status_reversed
        Lifecycle.CASH -> R.string.status_cash
    },
)

fun TransactionDto.methodIcon(): ImageVector = when {
    type == TxnType.REFUND -> Icons.AutoMirrored.Filled.Undo
    rail == PaymentRail.BANGLA_QR -> Icons.Filled.QrCode2
    rail == PaymentRail.CASH -> Icons.Filled.Payments
    else -> Icons.Filled.Contactless
}

val CashIcon: ImageVector get() = Icons.Filled.Payments

/**
 * "Visa •••• 4242", "Apple Pay • Visa •••• 4242", "TakaPay (NPSB) •••• 1029", "Bangla QR · bKash",
 * "Payment link", "Cash". Never more than the last 4.
 */
@Composable
fun TransactionDto.methodLabel(): String = when {
    rail == PaymentRail.CASH -> stringResource(R.string.method_cash)
    paymentMethod == PaymentMethod.PAYMENT_LINK -> stringResource(R.string.method_payment_link) + (qrPayerInstitution?.let { " · $it" } ?: "")
    rail == PaymentRail.BANGLA_QR -> stringResource(R.string.method_bangla_qr) + (qrPayerInstitution?.let { " · $it" } ?: "")
    else -> cardLabel(scheme?.name, walletType?.name, panLast4 ?: maskedPan?.takeLast(4))
}

fun cardLabel(scheme: String?, wallet: String?, last4: String?): String {
    val brand = when (scheme) {
        "VISA" -> "Visa"
        "MASTERCARD" -> "Mastercard"
        "UNIONPAY" -> "UnionPay"
        "TAKAPAY" -> "TakaPay (NPSB)"
        "AMEX" -> "Amex"
        else -> "Card"
    }
    val w = when (wallet) {
        "GOOGLE_PAY" -> "Google Pay • "
        "APPLE_PAY" -> "Apple Pay • "
        "SAMSUNG_PAY" -> "Samsung Pay • "
        else -> ""
    }
    return w + brand + (last4?.let { " •••• $it" } ?: "")
}

@Composable
fun declineMessage(responseCode: String?): String = stringResource(
    when (responseCode) {
        "05" -> R.string.decline_05
        "51" -> R.string.decline_51
        "54" -> R.string.decline_54
        "55" -> R.string.decline_55
        "59" -> R.string.decline_59
        else -> R.string.decline_other
    },
)
