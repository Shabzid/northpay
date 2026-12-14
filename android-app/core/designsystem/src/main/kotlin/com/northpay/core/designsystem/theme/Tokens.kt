package com.northpay.core.designsystem.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

/**
 * NorthPay design tokens. Utilitarian, flat, high-contrast: white surfaces, 1dp hairlines, one cobalt
 * accent for the primary action, and colour otherwise reserved for payment status.
 */
object NpColors {
    val Surface = Color(0xFFFFFFFF)
    val SurfaceSecondary = Color(0xFFF6F6F6)
    val SurfacePressed = Color(0xFFEBEBEB)
    val Hairline = Color(0xFFE0E0E0)

    val Ink = Color(0xFF111111)
    val InkSecondary = Color(0xFF666666)
    val InkDisabled = Color(0xFFA3A3A3)

    val Cobalt = Color(0xFF0869F6) // NorthPay brand blue (branding/product)
    val CobaltDisabled = Color(0xFFB3D1FF)
    val CobaltTint = Color(0xFFE6F0FF)
    val Black = Color(0xFF111111)

    val Emerald = Color(0xFF008A3E)
    val EmeraldTint = Color(0xFFE6F4EC)
    val Amber = Color(0xFFD97706)
    val AmberTint = Color(0xFFFDF3E6)
    val Crimson = Color(0xFFD92D20)
    val CrimsonTint = Color(0xFFFBEAE9)

    /** Full-screen NFC takeover. */
    val Takeover = Color(0xFF0D0F12)
    val TakeoverInkSecondary = Color(0xFFB4B8BF)
    val TakeoverHairline = Color(0xFF2A2E35)

    /** Item tile pastels (index stored on the item). */
    val Swatches = listOf(
        Color(0xFFDCE9FF), Color(0xFFDDF3E4), Color(0xFFFFE9D6), Color(0xFFFFDCE0),
        Color(0xFFEDE3FF), Color(0xFFFFF4C7), Color(0xFFD9F2F2), Color(0xFFEBEBEB),
    )
}

object NpSpacing {
    val xxs = 4.dp
    val xs = 8.dp
    val sm = 12.dp
    val md = 16.dp
    val lg = 20.dp
    val xl = 24.dp
    val xxl = 32.dp

    /** Outer screen padding. */
    val screen = 16.dp
    val screenWide = 20.dp
}

object NpSize {
    val touch = 56.dp
    val cta = 56.dp
    val row = 64.dp
    val hairline = 1.dp
    val icon = 24.dp
    val topBar = 56.dp
}

object NpShapes {
    val corner = 8.dp
    val small = RoundedCornerShape(8.dp)
    val pill = RoundedCornerShape(percent = 50)
    val sheet = RoundedCornerShape(topStart = 12.dp, topEnd = 12.dp)
}
