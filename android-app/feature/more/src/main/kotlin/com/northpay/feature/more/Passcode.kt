package com.northpay.feature.more

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Backspace
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.northpay.core.designsystem.component.NpIconTile
import com.northpay.core.designsystem.component.localDigits
import com.northpay.core.designsystem.preview.NpComponentPreviews
import com.northpay.core.designsystem.preview.NpPreviews
import com.northpay.core.designsystem.theme.NorthPayTheme
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpSize
import com.northpay.core.designsystem.theme.NpSpacing
import com.northpay.core.designsystem.theme.NpType
import com.northpay.core.ui.security.SecureScreen
import com.northpay.core.ui.security.rejectObscuredTouches

/**
 * Digits live in a fixed CharArray (never a String), are wiped after every submit and when the pad
 * leaves composition. 4–6 digits; the screen is FLAG_SECURE and rejects obscured touches.
 */
@Composable
fun PasscodePad(
    title: String,
    modifier: Modifier = Modifier,
    error: String? = null,
    hint: String? = null,
    onSubmit: (CharArray) -> Unit,
) {
    val buffer = remember { CharArray(MAX) }
    var count by remember { mutableIntStateOf(0) }
    val haptics = LocalHapticFeedback.current
    DisposableEffect(Unit) { onDispose { buffer.fill('\u0000') } }
    fun submit() {
        if (count < MIN) return
        val copy = buffer.copyOf(count)
        buffer.fill('\u0000')
        count = 0
        onSubmit(copy)
    }
    Column(modifier.fillMaxWidth().rejectObscuredTouches(), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(title, style = NpType.Section, textAlign = TextAlign.Center)
        Spacer(Modifier.height(NpSpacing.md))
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp), modifier = Modifier.semantics { contentDescription = "$count / $MAX" }) {
            repeat(MAX) { i ->
                val filled = i < count
                Box(
                    Modifier.size(14.dp).clip(CircleShape)
                        .background(if (filled) NpColors.Ink else NpColors.Surface)
                        .border(1.5.dp, if (filled) NpColors.Ink else if (i < MIN) NpColors.InkSecondary else NpColors.Hairline, CircleShape),
                )
            }
        }
        Spacer(Modifier.height(NpSpacing.sm))
        Text(error ?: hint.orEmpty(), style = NpType.BodySmall, color = if (error != null) NpColors.Crimson else NpColors.InkSecondary, modifier = Modifier.height(20.dp))
        Spacer(Modifier.height(NpSpacing.md))
        val keys = listOf("1", "2", "3", "4", "5", "6", "7", "8", "9", DEL, "0", OK)
        Column(Modifier.widthIn(max = 320.dp), verticalArrangement = Arrangement.spacedBy(NpSpacing.xs)) {
            keys.chunked(3).forEach { row ->
                Row(horizontalArrangement = Arrangement.spacedBy(NpSpacing.xs)) {
                    row.forEach { k ->
                        val enabled = when (k) {
                            DEL -> count > 0
                            OK -> count >= MIN
                            else -> count < MAX
                        }
                        val label = when (k) {
                            DEL -> stringResource(R.string.staff_lock_delete)
                            OK -> stringResource(R.string.staff_lock_enter)
                            else -> k
                        }
                        Box(
                            Modifier.weight(1f).height(NpSize.touch + 8.dp).clip(CircleShape)
                                .background(if (k == OK && enabled) NpColors.Cobalt else NpColors.SurfaceSecondary)
                                .clickable(enabled = enabled, role = Role.Button) {
                                    haptics.performHapticFeedback(HapticFeedbackType.KeyboardTap)
                                    when (k) {
                                        DEL -> { count--; buffer[count] = '\u0000' }
                                        OK -> submit()
                                        else -> { buffer[count] = k[0]; count++ }
                                    }
                                }
                                .semantics { contentDescription = label },
                            contentAlignment = Alignment.Center,
                        ) {
                            when (k) {
                                DEL -> Icon(Icons.AutoMirrored.Outlined.Backspace, null, tint = if (enabled) NpColors.Ink else NpColors.InkDisabled)
                                OK -> Text(label, style = NpType.Label, color = if (enabled) NpColors.Surface else NpColors.InkDisabled)
                                else -> Text(localDigits(k), style = NpType.Keypad, color = if (enabled) NpColors.Ink else NpColors.InkDisabled)
                            }
                        }
                    }
                }
            }
        }
    }
}

private const val MIN = 4
private const val MAX = 6
private const val DEL = "del"
private const val OK = "ok"

/** Full-screen staff lock. [onSubmit] returns whether the passcode was right. */
@Composable
fun StaffLockScreen(onSubmit: (CharArray) -> Boolean) {
    var wrong by remember { mutableStateOf(false) }
    SecureScreen()
    Box(Modifier.fillMaxSize().background(NpColors.Surface).padding(NpSpacing.screen), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            NpIconTile(Icons.Outlined.Lock, size = 56.dp)
            Spacer(Modifier.height(NpSpacing.lg))
            PasscodePad(
                title = stringResource(R.string.staff_lock_title),
                error = if (wrong) stringResource(R.string.staff_lock_wrong) else null,
                onSubmit = { code -> wrong = try { !onSubmit(code) } finally { code.fill('\u0000') } },
            )
        }
    }
}

/** Two-step set-passcode flow (enter, confirm). Calls [onSet] with the confirmed code. */
@Composable
fun SetPasscodeFlow(onSet: (CharArray) -> Unit, modifier: Modifier = Modifier) {
    var first by remember { mutableStateOf<CharArray?>(null) }
    var mismatch by remember { mutableStateOf(false) }
    DisposableEffect(Unit) { onDispose { first?.fill('\u0000') } }
    PasscodePad(
        title = stringResource(if (first == null) R.string.staff_lock_set_title else R.string.staff_lock_confirm_title),
        modifier = modifier,
        hint = stringResource(R.string.staff_lock_hint),
        error = if (mismatch) stringResource(R.string.staff_lock_mismatch) else null,
        onSubmit = { code ->
            val f = first
            if (f == null) {
                first = code
                mismatch = false
            } else {
                if (f.contentEquals(code)) {
                    onSet(code)
                } else {
                    code.fill('\u0000')
                    mismatch = true
                }
                f.fill('\u0000')
                first = null
            }
        },
    )
}

@NpPreviews
@Composable
private fun StaffLockPreview() = NorthPayTheme { StaffLockScreen(onSubmit = { false }) }

@NpComponentPreviews
@Composable
private fun SetPasscodePreview() = NorthPayTheme { Box(Modifier.background(NpColors.Surface).padding(16.dp)) { SetPasscodeFlow(onSet = {}) } }
