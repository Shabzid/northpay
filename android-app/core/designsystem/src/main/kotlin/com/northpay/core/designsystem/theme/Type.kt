package com.northpay.core.designsystem.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/**
 * Roboto (the platform sans) for Latin script; Android falls back to Noto Sans Bengali for Bangla.
 * Every number a cashier compares (amounts, keypad, list rows) uses tabular figures so columns and
 * the live amount don't jitter as digits change.
 */
object NpType {
    private val family = FontFamily.SansSerif
    private const val TNUM = "tnum"

    val DisplayAmount = TextStyle(fontFamily = family, fontWeight = FontWeight.Bold, fontSize = 52.sp, lineHeight = 60.sp, fontFeatureSettings = TNUM, letterSpacing = (-0.5).sp)
    val DisplayAmountCompact = DisplayAmount.copy(fontSize = 40.sp, lineHeight = 48.sp)
    val Keypad = TextStyle(fontFamily = family, fontWeight = FontWeight.Normal, fontSize = 28.sp, lineHeight = 32.sp, fontFeatureSettings = TNUM)
    val Title = TextStyle(fontFamily = family, fontWeight = FontWeight.SemiBold, fontSize = 22.sp, lineHeight = 28.sp)
    val Section = TextStyle(fontFamily = family, fontWeight = FontWeight.SemiBold, fontSize = 18.sp, lineHeight = 24.sp)
    val Body = TextStyle(fontFamily = family, fontWeight = FontWeight.Normal, fontSize = 16.sp, lineHeight = 22.sp)
    val BodyStrong = Body.copy(fontWeight = FontWeight.Medium)
    val BodySmall = TextStyle(fontFamily = family, fontWeight = FontWeight.Normal, fontSize = 14.sp, lineHeight = 20.sp)
    val Caption = TextStyle(fontFamily = family, fontWeight = FontWeight.Medium, fontSize = 12.sp, lineHeight = 16.sp, letterSpacing = 0.2.sp)
    val Label = TextStyle(fontFamily = family, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, lineHeight = 20.sp)
    val Amount = BodyStrong.copy(fontFeatureSettings = TNUM)
    val AmountLarge = TextStyle(fontFamily = family, fontWeight = FontWeight.SemiBold, fontSize = 20.sp, lineHeight = 26.sp, fontFeatureSettings = TNUM)
    val Mono = TextStyle(fontFamily = FontFamily.Monospace, fontSize = 13.sp, lineHeight = 18.sp, fontFeatureSettings = TNUM)

    val Material = Typography(
        displayLarge = DisplayAmount,
        headlineMedium = Title,
        titleLarge = Title,
        titleMedium = Section,
        titleSmall = BodyStrong,
        bodyLarge = Body,
        bodyMedium = BodySmall,
        bodySmall = Caption.copy(fontWeight = FontWeight.Normal),
        labelLarge = Label,
        labelMedium = Caption,
        labelSmall = Caption,
    )
}
