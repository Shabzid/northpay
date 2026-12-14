package com.northpay.core.designsystem.component

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import com.northpay.core.common.money.AppLanguage
import com.northpay.core.common.money.BDT_SYMBOL
import com.northpay.core.common.money.BdtFormatter
import com.northpay.core.common.money.Poisha
import com.northpay.core.designsystem.theme.LocalAppLanguage
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpType

/** "৳ 1,25,000.00" (Latin digits) or "৳ ১,২৫,০০০.০০" (Bangla). Negative amounts get a true minus. */
fun formatBdt(poisha: Long, language: AppLanguage): String {
    val body = BdtFormatter.format(Poisha(kotlin.math.abs(poisha)), language, symbol = false)
    return (if (poisha < 0) "−" else "") + BDT_SYMBOL + " " + body
}

@Composable
@ReadOnlyComposable
fun bdt(poisha: Long): String = formatBdt(poisha, LocalAppLanguage.current)

@Composable
@ReadOnlyComposable
fun bdt(poisha: Poisha): String = formatBdt(poisha.value, LocalAppLanguage.current)

/** Digits in the current UI language (counts, PIN lengths, times). */
@Composable
@ReadOnlyComposable
fun localDigits(s: String): String = if (LocalAppLanguage.current == AppLanguage.BN) BdtFormatter.toBanglaDigits(s) else s

/** Big centred amount used by Checkout and the payment takeovers. */
@Composable
fun AmountDisplay(
    poisha: Long,
    modifier: Modifier = Modifier,
    style: TextStyle = NpType.DisplayAmount,
    color: Color = NpColors.Ink,
    animate: Boolean = false,
) {
    val text = bdt(poisha)
    if (!animate) {
        Text(text, modifier.fillMaxWidth(), style = style, color = color, textAlign = TextAlign.Center, maxLines = 1, overflow = TextOverflow.Visible, softWrap = false)
    } else {
        AnimatedContent(text, modifier.fillMaxWidth(), transitionSpec = { fadeIn(tween(90)) togetherWith fadeOut(tween(90)) }, label = "amount") { t ->
            Text(t, Modifier.fillMaxWidth(), style = style, color = color, textAlign = TextAlign.Center, maxLines = 1, softWrap = false)
        }
    }
}
