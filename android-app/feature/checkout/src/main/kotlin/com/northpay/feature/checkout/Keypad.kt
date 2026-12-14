package com.northpay.feature.checkout

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.northpay.core.designsystem.component.HorizontalHairline
import com.northpay.core.designsystem.component.VerticalHairline
import com.northpay.core.designsystem.component.localDigits
import com.northpay.core.designsystem.preview.NpComponentPreviews
import com.northpay.core.designsystem.theme.NorthPayTheme
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpType

sealed interface PadKey {
    data class Digit(val d: Int) : PadKey
    data object Clear : PadKey
    data object Add : PadKey
}

private val Layout = listOf(
    listOf(PadKey.Digit(1), PadKey.Digit(2), PadKey.Digit(3)),
    listOf(PadKey.Digit(4), PadKey.Digit(5), PadKey.Digit(6)),
    listOf(PadKey.Digit(7), PadKey.Digit(8), PadKey.Digit(9)),
    listOf(PadKey.Clear, PadKey.Digit(0), PadKey.Add),
)

/**
 * Edge-to-edge 3×4 register keypad: flat cells divided by 1dp hairlines, ripple + a light haptic
 * tick on each press. Digits follow the UI language (১ ২ ৩ in Bangla).
 *
 * @param rowHeight fixed row height, or null to share the available height equally.
 */
@Composable
fun RegisterKeypad(onKey: (PadKey) -> Unit, modifier: Modifier = Modifier, rowHeight: Dp? = 72.dp) {
    val haptics = LocalHapticFeedback.current
    Column(modifier.fillMaxWidth()) {
        Layout.forEach { row ->
            HorizontalHairline()
            Row(Modifier.fillMaxWidth().let { if (rowHeight != null) it.height(rowHeight) else it.weight(1f) }) {
                row.forEachIndexed { i, key ->
                    if (i > 0) VerticalHairline()
                    KeyCell(key, Modifier.weight(1f).fillMaxHeight()) {
                        haptics.performHapticFeedback(HapticFeedbackType.KeyboardTap)
                        onKey(key)
                    }
                }
            }
        }
    }
}

@Composable
private fun KeyCell(key: PadKey, modifier: Modifier, onClick: () -> Unit) {
    val description = when (key) {
        is PadKey.Digit -> key.d.toString()
        PadKey.Clear -> stringResource(R.string.checkout_key_clear)
        PadKey.Add -> stringResource(R.string.checkout_key_add)
    }
    Box(
        modifier.clickable(role = Role.Button, onClick = onClick).semantics { contentDescription = description },
        contentAlignment = Alignment.Center,
    ) {
        when (key) {
            is PadKey.Digit -> Text(localDigits(key.d.toString()), style = NpType.Keypad, color = NpColors.Ink)
            PadKey.Clear -> Text("C", style = NpType.Keypad, color = NpColors.Ink)
            PadKey.Add -> Icon(Icons.Filled.Add, null, tint = NpColors.Ink)
        }
    }
}

@NpComponentPreviews
@Composable
private fun KeypadPreview() = NorthPayTheme { Box(Modifier.fillMaxSize()) { RegisterKeypad({}) } }
