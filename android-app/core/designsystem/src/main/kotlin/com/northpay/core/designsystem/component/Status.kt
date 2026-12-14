package com.northpay.core.designsystem.component

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpShapes
import com.northpay.core.designsystem.theme.NpType

enum class NpTone(val fg: Color, val bg: Color) {
    Success(NpColors.Emerald, NpColors.EmeraldTint),
    Pending(NpColors.Amber, NpColors.AmberTint),
    Danger(NpColors.Crimson, NpColors.CrimsonTint),
    Info(NpColors.Cobalt, NpColors.CobaltTint),
    Neutral(NpColors.InkSecondary, NpColors.SurfaceSecondary),
}

/** Small status badge: tinted background, coloured dot and label. */
@Composable
fun NpStatusBadge(text: String, tone: NpTone, modifier: Modifier = Modifier, dot: Boolean = true) {
    Row(
        modifier.clip(NpShapes.pill).background(tone.bg).padding(horizontal = 8.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        if (dot) Box(Modifier.size(6.dp).clip(CircleShape).background(tone.fg))
        Text(text, style = NpType.Caption, color = tone.fg, maxLines = 1)
    }
}

/** Clickable pill (the "Current Sale (3)" button, "Next settlement" chip). */
@Composable
fun NpPill(text: String, modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, icon: ImageVector? = null, filled: Boolean = false, enabled: Boolean = true) {
    val bg = if (filled) NpColors.Black else NpColors.Surface
    val fg = when {
        !enabled -> NpColors.InkDisabled
        filled -> Color.White
        else -> NpColors.Ink
    }
    Row(
        modifier
            .heightIn(min = 40.dp)
            .clip(NpShapes.pill)
            .background(bg)
            .border(1.dp, if (filled) NpColors.Black else NpColors.Hairline, NpShapes.pill)
            .let { if (onClick != null) it.clickable(enabled = enabled, role = Role.Button, onClick = onClick) else it }
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (icon != null) Icon(icon, null, Modifier.size(18.dp), tint = fg)
        Text(text, style = NpType.Label.copy(fontSize = NpType.BodySmall.fontSize, fontFeatureSettings = "tnum"), color = fg, maxLines = 1)
    }
}

/**
 * Monochrome payment-network word mark in a hairline box. Text only, never the networks' logos:
 * certified brand assets come with the acquirer agreement.
 */
@Composable
fun NpBrandBadge(name: String, modifier: Modifier = Modifier, onDark: Boolean = false) {
    val c = if (onDark) Color.White else NpColors.Ink
    Box(
        modifier.clip(androidx.compose.foundation.shape.RoundedCornerShape(4.dp)).border(1.dp, if (onDark) NpColors.TakeoverHairline else NpColors.Hairline, androidx.compose.foundation.shape.RoundedCornerShape(4.dp)).padding(horizontal = 6.dp, vertical = 2.dp),
    ) {
        Text(name, style = NpType.Caption.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.Bold), color = c, maxLines = 1)
    }
}
