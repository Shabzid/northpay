package com.northpay.core.designsystem.component

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpShapes
import com.northpay.core.designsystem.theme.NpSize
import com.northpay.core.designsystem.theme.NpType

enum class NpButtonStyle { Primary, Secondary, Outline, Danger, OnDark }

/**
 * 56dp, 8dp-radius, full-width action. Primary is cobalt (disabled #B3D1FF with white label, so a
 * disabled Charge still reads as "the" button), Secondary is black, Outline is white with a hairline.
 */
@Composable
fun NpButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    style: NpButtonStyle = NpButtonStyle.Primary,
    enabled: Boolean = true,
    loading: Boolean = false,
    icon: ImageVector? = null,
    fillWidth: Boolean = true,
) {
    val (container, content, disabledContainer, disabledContent) = when (style) {
        NpButtonStyle.Primary -> Quad(NpColors.Cobalt, Color.White, NpColors.CobaltDisabled, Color.White)
        NpButtonStyle.Secondary -> Quad(NpColors.Black, Color.White, NpColors.SurfacePressed, NpColors.InkDisabled)
        NpButtonStyle.Danger -> Quad(NpColors.Crimson, Color.White, NpColors.CrimsonTint, Color.White)
        NpButtonStyle.Outline -> Quad(NpColors.Surface, NpColors.Ink, NpColors.Surface, NpColors.InkDisabled)
        NpButtonStyle.OnDark -> Quad(Color.White, NpColors.Takeover, Color.White.copy(alpha = 0.3f), NpColors.Takeover)
    }
    val m = modifier.heightIn(min = NpSize.cta).let { if (fillWidth) it.fillMaxWidth() else it }
    val label: @Composable RowScope.() -> Unit = {
        if (loading) {
            CircularProgressIndicator(Modifier.size(20.dp), color = content, strokeWidth = 2.dp)
        } else {
            if (icon != null) {
                Icon(icon, contentDescription = null, Modifier.size(20.dp))
                Spacer(Modifier.width(8.dp))
            }
            Text(text, style = NpType.Label, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
    val colors = ButtonDefaults.buttonColors(container, content, disabledContainer, disabledContent)
    if (style == NpButtonStyle.Outline) {
        OutlinedButton(onClick, m, enabled = enabled && !loading, shape = NpShapes.small, colors = colors, border = BorderStroke(1.dp, NpColors.Hairline), contentPadding = PaddingValues(horizontal = 16.dp), content = label)
    } else {
        Button(onClick, m, enabled = enabled && !loading, shape = NpShapes.small, colors = colors, elevation = null, contentPadding = PaddingValues(horizontal = 16.dp), content = label)
    }
}

/** Quiet text action (top bars, "No receipt"). */
@Composable
fun NpTextButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, color: Color = NpColors.Cobalt, enabled: Boolean = true) {
    TextButton(onClick, modifier.heightIn(min = 48.dp), enabled = enabled, shape = NpShapes.small, colors = ButtonDefaults.textButtonColors(contentColor = color)) {
        Text(text, style = NpType.Label)
    }
}

private data class Quad(val a: Color, val b: Color, val c: Color, val d: Color)
