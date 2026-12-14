package com.northpay.core.designsystem.component

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.northpay.core.designsystem.R

/** The NorthPay wordmark (blue N-arrow and "Pay", black "orth"). Artwork lives in branding/product. */
@Composable
fun NpWordmark(modifier: Modifier = Modifier, height: Dp = 32.dp) {
    Image(painterResource(R.drawable.np_logo_wordmark), contentDescription = "NorthPay", modifier = modifier.height(height).aspectRatio(1354f / 428f))
}

/** The NorthPay mark on its own (N with north arrow and contactless waves). Brand blue unless [tint] is given. */
@Composable
fun NpLogoMark(modifier: Modifier = Modifier, height: Dp = 32.dp, tint: Color? = null, contentDescription: String? = "NorthPay") {
    Image(
        painterResource(R.drawable.np_logo_mark),
        contentDescription = contentDescription,
        modifier = modifier.height(height).aspectRatio(1052f / 1163f),
        colorFilter = tint?.let { ColorFilter.tint(it) },
    )
}
