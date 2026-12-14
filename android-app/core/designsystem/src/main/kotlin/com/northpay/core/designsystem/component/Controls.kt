package com.northpay.core.designsystem.component

import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpShapes
import com.northpay.core.designsystem.theme.NpSpacing
import com.northpay.core.designsystem.theme.NpType

/** Two-to-four way segmented control: grey track, white selected segment with a hairline. */
@Composable
fun <T> NpSegmentedTabs(options: List<T>, selected: T, onSelect: (T) -> Unit, label: @Composable (T) -> String, modifier: Modifier = Modifier) {
    Row(
        modifier.fillMaxWidth().height(44.dp).clip(NpShapes.small).background(NpColors.SurfaceSecondary).padding(3.dp).selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        options.forEach { option ->
            val isSel = option == selected
            val bg by animateColorAsState(if (isSel) NpColors.Surface else NpColors.SurfaceSecondary, label = "seg")
            Box(
                Modifier
                    .weight(1f)
                    .heightIn(min = 38.dp)
                    .clip(RoundedSegment)
                    .background(bg)
                    .then(if (isSel) Modifier.border(1.dp, NpColors.Hairline, RoundedSegment) else Modifier)
                    .selectable(isSel, role = Role.Tab, onClick = { onSelect(option) }),
                contentAlignment = Alignment.Center,
            ) {
                Text(label(option), style = NpType.Label.copy(fontSize = NpType.BodySmall.fontSize), color = if (isSel) NpColors.Ink else NpColors.InkSecondary)
            }
        }
    }
}

private val RoundedSegment = androidx.compose.foundation.shape.RoundedCornerShape(6.dp)

/** Filter / quick-pick chip. Selected = black fill, white label. */
@Composable
fun NpChip(text: String, selected: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    val bg = if (selected) NpColors.Black else NpColors.Surface
    val fg = if (selected) Color.White else if (enabled) NpColors.Ink else NpColors.InkDisabled
    Box(
        modifier
            .heightIn(min = 40.dp)
            .widthIn(min = 48.dp)
            .clip(NpShapes.pill)
            .background(bg)
            .border(1.dp, if (selected) NpColors.Black else NpColors.Hairline, NpShapes.pill)
            .selectable(selected, enabled = enabled, role = Role.Checkbox, onClick = onClick)
            .padding(horizontal = 16.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = NpType.BodySmall.copy(fontFeatureSettings = "tnum"), color = fg, textAlign = TextAlign.Center, maxLines = 1)
    }
}

@Composable
fun NpChipRow(modifier: Modifier = Modifier, contentPadding: PaddingValues = PaddingValues(horizontal = NpSpacing.screen), content: @Composable () -> Unit) {
    Row(modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(contentPadding), horizontalArrangement = Arrangement.spacedBy(8.dp)) { content() }
}

@Composable
fun NpSearchField(value: String, onValueChange: (String) -> Unit, placeholder: String, modifier: Modifier = Modifier) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = modifier.fillMaxWidth().heightIn(min = 48.dp),
        placeholder = { Text(placeholder, style = NpType.Body, color = NpColors.InkSecondary) },
        leadingIcon = { Icon(Icons.Filled.Search, null, tint = NpColors.InkSecondary) },
        trailingIcon = if (value.isNotEmpty()) {
            { IconButton({ onValueChange("") }) { Icon(Icons.Filled.Close, "Clear", tint = NpColors.InkSecondary) } }
        } else null,
        singleLine = true,
        textStyle = NpType.Body,
        shape = NpShapes.small,
        colors = npFieldColors(container = NpColors.SurfaceSecondary, border = Color.Transparent),
    )
}

@Composable
fun NpTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    placeholder: String? = null,
    prefix: String? = null,
    keyboardType: KeyboardType = KeyboardType.Text,
    singleLine: Boolean = true,
    isError: Boolean = false,
    supporting: String? = null,
    tabular: Boolean = false,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = modifier.fillMaxWidth(),
        label = { Text(label) },
        placeholder = placeholder?.let { { Text(it, color = NpColors.InkSecondary) } },
        prefix = prefix?.let { { Text(it, style = NpType.Body, color = NpColors.InkSecondary) } },
        keyboardOptions = KeyboardOptions(keyboardType = keyboardType),
        singleLine = singleLine,
        isError = isError,
        supportingText = supporting?.let { { Text(it) } },
        textStyle = if (tabular) NpType.Amount else NpType.Body,
        shape = NpShapes.small,
        colors = npFieldColors(),
    )
}

@Composable
fun npFieldColors(container: Color = NpColors.Surface, border: Color = NpColors.Hairline) = OutlinedTextFieldDefaults.colors(
    focusedContainerColor = container,
    unfocusedContainerColor = container,
    focusedBorderColor = NpColors.Cobalt,
    unfocusedBorderColor = border,
    cursorColor = NpColors.Cobalt,
    focusedLabelColor = NpColors.Cobalt,
    unfocusedLabelColor = NpColors.InkSecondary,
)

@Composable
fun NpSwitch(checked: Boolean, onCheckedChange: ((Boolean) -> Unit)?, modifier: Modifier = Modifier, enabled: Boolean = true) {
    Switch(
        checked, onCheckedChange, modifier, enabled = enabled,
        colors = SwitchDefaults.colors(
            checkedTrackColor = NpColors.Cobalt, checkedThumbColor = Color.White,
            uncheckedTrackColor = NpColors.SurfacePressed, uncheckedThumbColor = Color.White, uncheckedBorderColor = Color.Transparent,
        ),
    )
}

/** − qty + stepper with 44dp hit targets. */
@Composable
fun NpStepper(value: Int, onDecrement: () -> Unit, onIncrement: () -> Unit, modifier: Modifier = Modifier, decrementLabel: String = "Decrease", incrementLabel: String = "Increase") {
    Row(modifier.clip(NpShapes.small).border(1.dp, NpColors.Hairline, NpShapes.small), verticalAlignment = Alignment.CenterVertically) {
        StepButton(onDecrement, decrementLabel) { Icon(Icons.Filled.Remove, null, Modifier.size(18.dp)) }
        Text(localDigits(value.toString()), Modifier.widthIn(min = 32.dp), style = NpType.Amount, textAlign = TextAlign.Center)
        StepButton(onIncrement, incrementLabel) { Icon(Icons.Filled.Add, null, Modifier.size(18.dp)) }
    }
}

@Composable
private fun StepButton(onClick: () -> Unit, label: String, icon: @Composable () -> Unit) {
    Box(Modifier.size(44.dp).clickable(role = Role.Button, onClick = onClick).semantics { contentDescription = label }, contentAlignment = Alignment.Center) { icon() }
}
