package com.northpay.core.ui.component

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel

/** Renders [content] as a QR code (EMVCo Bangla QR payloads, receipt links). Quiet zone included. */
@Composable
fun QrCode(content: String, contentDescription: String, modifier: Modifier = Modifier, size: Dp = 240.dp) {
    val bitmap = remember(content) { encode(content) }
    Image(
        bitmap = bitmap.asImageBitmap(), contentDescription = contentDescription, filterQuality = FilterQuality.None,
        modifier = modifier.size(size).background(Color.White).padding(8.dp),
    )
}

private fun encode(content: String): Bitmap {
    // Bangla QR (EMVCo MPM) recommends error correction level M; UTF-8 for the Bangla alternate name (tag 64).
    val hints = mapOf(EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M, EncodeHintType.CHARACTER_SET to "UTF-8", EncodeHintType.MARGIN to 2)
    val matrix = QRCodeWriter().encode(content, BarcodeFormat.QR_CODE, 0, 0, hints)
    val bmp = Bitmap.createBitmap(matrix.width, matrix.height, Bitmap.Config.ARGB_8888)
    for (x in 0 until matrix.width) for (y in 0 until matrix.height) {
        bmp.setPixel(x, y, if (matrix[x, y]) android.graphics.Color.BLACK else android.graphics.Color.WHITE)
    }
    return bmp
}
