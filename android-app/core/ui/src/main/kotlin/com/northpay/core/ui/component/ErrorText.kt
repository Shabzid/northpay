package com.northpay.core.ui.component

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpShapes
import com.northpay.core.designsystem.theme.NpType
import com.northpay.core.ui.R

/** A user-facing failure: either a network problem or a backend error code + message. */
sealed interface UiError {
    data object Network : UiError
    data class Api(val code: String, val message: String) : UiError
}

@Composable
fun UiError.text(): String = when (this) {
    UiError.Network -> stringResource(R.string.error_network)
    is UiError.Api -> stringResource(R.string.error_generic, code) + " " + message
}

/** Inline crimson error banner, announced politely to screen readers. */
@Composable
fun ErrorText(text: String, modifier: Modifier = Modifier) {
    Row(
        modifier
            .background(NpColors.CrimsonTint, NpShapes.small)
            .padding(horizontal = 12.dp, vertical = 10.dp)
            .semantics { liveRegion = LiveRegionMode.Polite },
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Outlined.ErrorOutline, contentDescription = null, tint = NpColors.Crimson, modifier = Modifier.size(18.dp))
        Text(text, style = NpType.BodySmall, color = NpColors.Crimson)
    }
}
