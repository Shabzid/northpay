package com.northpay.core.designsystem.theme

import androidx.compose.foundation.LocalIndication
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.platform.LocalConfiguration
import com.northpay.core.common.money.AppLanguage

/** The UI language, derived from the (per-app) locale so it always matches the string resources. */
val LocalAppLanguage = staticCompositionLocalOf { AppLanguage.EN }

private val LightScheme = lightColorScheme(
    primary = NpColors.Cobalt,
    onPrimary = NpColors.Surface,
    primaryContainer = NpColors.CobaltTint,
    onPrimaryContainer = NpColors.Cobalt,
    secondary = NpColors.Black,
    onSecondary = NpColors.Surface,
    secondaryContainer = NpColors.SurfacePressed,
    onSecondaryContainer = NpColors.Ink,
    tertiary = NpColors.Emerald,
    onTertiary = NpColors.Surface,
    background = NpColors.Surface,
    onBackground = NpColors.Ink,
    surface = NpColors.Surface,
    onSurface = NpColors.Ink,
    surfaceVariant = NpColors.SurfaceSecondary,
    onSurfaceVariant = NpColors.InkSecondary,
    surfaceContainerLowest = NpColors.Surface,
    surfaceContainerLow = NpColors.Surface,
    surfaceContainer = NpColors.Surface,
    surfaceContainerHigh = NpColors.Surface,
    surfaceContainerHighest = NpColors.SurfaceSecondary,
    surfaceTint = NpColors.Surface,
    outline = NpColors.Hairline,
    outlineVariant = NpColors.Hairline,
    error = NpColors.Crimson,
    onError = NpColors.Surface,
    errorContainer = NpColors.CrimsonTint,
    onErrorContainer = NpColors.Crimson,
    scrim = NpColors.Ink.copy(alpha = 0.4f),
)

@Composable
fun NorthPayTheme(content: @Composable () -> Unit) {
    val language = currentLanguage()
    MaterialTheme(colorScheme = LightScheme, typography = NpType.Material) {
        CompositionLocalProvider(
            LocalAppLanguage provides language,
            LocalIndication provides ripple(color = NpColors.Ink),
            content = content,
        )
    }
}

@Composable
@ReadOnlyComposable
private fun currentLanguage(): AppLanguage {
    val locales = LocalConfiguration.current.locales
    return if (!locales.isEmpty && locales[0].language == "bn") AppLanguage.BN else AppLanguage.EN
}

/** Phones get one pane; tablets and unfolded foldables get the split-pane register. */
@Composable
@ReadOnlyComposable
fun isExpandedWidth(): Boolean = LocalConfiguration.current.screenWidthDp >= 600
