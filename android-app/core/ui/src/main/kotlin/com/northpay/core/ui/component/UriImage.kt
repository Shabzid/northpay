package com.northpay.core.ui.component

import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalInspectionMode
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * A merchant item photo from a content:// URI, decoded off the main thread and down-sampled to
 * thumbnail size. Shows [placeholder] while loading, when there is no photo or it can't be read.
 */
@Composable
fun UriImage(uri: String?, modifier: Modifier = Modifier, maxPx: Int = 512, placeholder: @Composable BoxScope.() -> Unit) {
    val context = LocalContext.current
    val inPreview = LocalInspectionMode.current
    var bitmap by remember(uri) { mutableStateOf<Bitmap?>(null) }
    if (uri != null && !inPreview) {
        LaunchedEffect(uri) {
            bitmap = withContext(Dispatchers.IO) {
                runCatching {
                    ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, Uri.parse(uri))) { decoder, info, _ ->
                        val scale = maxOf(1, maxOf(info.size.width, info.size.height) / maxPx)
                        decoder.setTargetSampleSize(scale)
                    }
                }.getOrNull()
            }
        }
    }
    Box(modifier) {
        val b = bitmap
        if (b != null) Image(b.asImageBitmap(), contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.matchParentSize())
        else placeholder()
    }
}
