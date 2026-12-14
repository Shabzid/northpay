package com.northpay.core.designsystem.component

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpShapes
import com.northpay.core.designsystem.theme.NpSize
import com.northpay.core.designsystem.theme.NpSpacing
import com.northpay.core.designsystem.theme.NpType

@Composable
fun HorizontalHairline(modifier: Modifier = Modifier, color: Color = NpColors.Hairline) {
    Box(modifier.fillMaxWidth().height(NpSize.hairline).background(color))
}

@Composable
fun VerticalHairline(modifier: Modifier = Modifier, color: Color = NpColors.Hairline) {
    Box(modifier.fillMaxHeight().width(NpSize.hairline).background(color))
}

/** White card with a 1dp hairline border. No shadow. */
@Composable
fun NpCard(modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, padding: Dp = NpSpacing.md, background: Color = NpColors.Surface, content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier
            .clip(NpShapes.small)
            .background(background)
            .border(1.dp, NpColors.Hairline, NpShapes.small)
            .let { if (onClick != null) it.clickable(role = Role.Button, onClick = onClick) else it }
            .padding(padding),
        content = content,
    )
}

/** 56dp top bar: navigation icon, title, trailing actions. Flat with an optional bottom hairline. */
@Composable
fun NpTopBar(
    title: String,
    modifier: Modifier = Modifier,
    navigation: NpNavIcon? = null,
    onNavigate: () -> Unit = {},
    hairline: Boolean = true,
    actions: @Composable RowScope.() -> Unit = {},
) {
    Column(modifier.fillMaxWidth().background(NpColors.Surface)) {
        Row(Modifier.fillMaxWidth().height(NpSize.topBar).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            if (navigation != null) {
                IconButton(onNavigate, Modifier.size(48.dp)) {
                    Icon(navigation.icon, contentDescription = navigation.label, tint = NpColors.Ink)
                }
            } else {
                Spacer(Modifier.width(12.dp))
            }
            Text(title, Modifier.weight(1f).padding(horizontal = 4.dp).semantics { heading() }, style = NpType.Section, maxLines = 1, overflow = TextOverflow.Ellipsis)
            actions()
        }
        if (hairline) HorizontalHairline()
    }
}

enum class NpNavIcon(val icon: ImageVector, val label: String) {
    Back(Icons.AutoMirrored.Filled.ArrowBack, "Back"),
    Close(Icons.Filled.Close, "Close"),
}

/** Section heading inside a list ("Today", "Payment types"). */
@Composable
fun NpSectionHeader(text: String, modifier: Modifier = Modifier, trailing: @Composable (() -> Unit)? = null) {
    Row(modifier.fillMaxWidth().padding(horizontal = NpSpacing.screen, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, Modifier.weight(1f).semantics { heading() }, style = NpType.Caption, color = NpColors.InkSecondary)
        trailing?.invoke()
    }
}

/**
 * The workhorse list row: leading slot, title + optional subtitle, trailing slot, 1dp divider.
 * At least 64dp tall when it has a subtitle, 56dp otherwise.
 */
@Composable
fun NpListRow(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
    onClick: (() -> Unit)? = null,
    chevron: Boolean = false,
    divider: Boolean = true,
    enabled: Boolean = true,
    contentPadding: PaddingValues = PaddingValues(horizontal = NpSpacing.screen),
) {
    Column(modifier.fillMaxWidth()) {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = if (subtitle != null) NpSize.row else NpSize.touch)
                .let { if (onClick != null) it.clickable(enabled = enabled, role = Role.Button, onClick = onClick) else it }
                .padding(contentPadding)
                .padding(vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(NpSpacing.sm),
        ) {
            leading?.invoke()
            Column(Modifier.weight(1f)) {
                Text(title, style = NpType.Body, color = if (enabled) NpColors.Ink else NpColors.InkDisabled, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (subtitle != null) Text(subtitle, style = NpType.BodySmall, color = NpColors.InkSecondary, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            trailing?.invoke()
            if (chevron) Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = NpColors.InkSecondary)
        }
        if (divider) HorizontalHairline(Modifier.padding(start = contentPadding.calculateLeftPadding(androidx.compose.ui.unit.LayoutDirection.Ltr)))
    }
}

/** Rounded square for a leading icon in a row. */
@Composable
fun NpIconTile(icon: ImageVector, modifier: Modifier = Modifier, tint: Color = NpColors.Ink, background: Color = NpColors.SurfaceSecondary, size: Dp = 40.dp) {
    Box(modifier.size(size).clip(NpShapes.small).background(background), contentAlignment = Alignment.Center) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(size * 0.55f))
    }
}
