package com.northpay.feature.pos

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Contactless
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.northpay.core.designsystem.theme.NpColors

/**
 * Pulsing contactless target. [fast] = card in the field (quick ripple); otherwise gentle rings.
 * Rings alternate cobalt and white so they read on the dark takeover.
 */
@Composable
fun ContactlessTarget(fast: Boolean, modifier: Modifier = Modifier, size: Dp = 240.dp) {
    val period = if (fast) 900 else 2_600
    val transition = rememberInfiniteTransition(label = "rings")
    val phase = transition.animateFloat(0f, 1f, infiniteRepeatable(tween(period, easing = LinearEasing), RepeatMode.Restart), label = "phase")
    val breathe = transition.animateFloat(1f, if (fast) 1.08f else 1.04f, infiniteRepeatable(tween(period / 2), RepeatMode.Reverse), label = "breathe")
    val still = LocalInspectionMode.current
    Box(modifier.size(size), contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val maxR = this.size.minDimension / 2
            val minR = maxR * 0.34f
            val rings = 3
            for (i in 0 until rings) {
                val t = ((if (still) 0.35f else phase.value) + i / rings.toFloat()) % 1f
                val r = minR + (maxR - minR) * t
                val color = if (i % 2 == 0) NpColors.Cobalt else Color.White
                drawCircle(color.copy(alpha = (1f - t) * (if (fast) 0.75f else 0.45f)), radius = r, style = Stroke(width = (if (fast) 3.dp else 2.dp).toPx()))
            }
            drawCircle(NpColors.Cobalt.copy(alpha = 0.18f), radius = minR * 1.25f)
        }
        Box(
            Modifier.size(size * 0.34f).scale(if (still) 1f else breathe.value).clip(CircleShape).background(NpColors.Cobalt),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Filled.Contactless, contentDescription = null, tint = Color.White, modifier = Modifier.size(size * 0.18f))
        }
    }
}

/** White circle with a check that draws itself in. */
@Composable
fun AnimatedCheck(modifier: Modifier = Modifier, size: Dp = 112.dp, color: Color = NpColors.Emerald) {
    val inPreview = LocalInspectionMode.current
    val scale = remember { Animatable(if (inPreview) 1f else 0.6f) }
    val draw = remember { Animatable(if (inPreview) 1f else 0f) }
    LaunchedEffect(Unit) {
        scale.animateTo(1f, tween(260))
        draw.animateTo(1f, tween(320))
    }
    Box(modifier.size(size).scale(scale.value).clip(CircleShape).background(Color.White), contentAlignment = Alignment.Center) {
        Canvas(Modifier.size(size * 0.5f)) {
            val w = this.size.width
            val a = Offset(w * 0.08f, w * 0.52f)
            val b = Offset(w * 0.38f, w * 0.80f)
            val c = Offset(w * 0.94f, w * 0.20f)
            val first = 0.4f
            val stroke = w * 0.13f
            val p = draw.value
            val p1 = (p / first).coerceAtMost(1f)
            drawLine(color, a, a + (b - a) * p1, stroke, StrokeCap.Round)
            if (p > first) {
                val p2 = ((p - first) / (1 - first)).coerceIn(0f, 1f)
                drawLine(color, b, b + (c - b) * p2, stroke, StrokeCap.Round)
            }
        }
    }
}
