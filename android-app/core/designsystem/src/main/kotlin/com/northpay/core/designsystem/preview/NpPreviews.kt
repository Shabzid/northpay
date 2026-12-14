package com.northpay.core.designsystem.preview

import androidx.compose.ui.tooling.preview.Devices
import androidx.compose.ui.tooling.preview.Preview

/** Every screen previews on phone + tablet, in English and Bangla, light theme. */
@Preview(name = "Phone · EN", device = Devices.PIXEL_7, locale = "en", showBackground = true, showSystemUi = false)
@Preview(name = "Phone · বাংলা", device = Devices.PIXEL_7, locale = "bn", showBackground = true)
@Preview(name = "Tablet · EN", device = Devices.PIXEL_TABLET, locale = "en", showBackground = true)
@Preview(name = "Tablet · বাংলা", device = Devices.PIXEL_TABLET, locale = "bn", showBackground = true)
annotation class NpPreviews

/** Components and sheets: phone only, both languages. */
@Preview(name = "EN", locale = "en", showBackground = true, widthDp = 400)
@Preview(name = "বাংলা", locale = "bn", showBackground = true, widthDp = 400)
annotation class NpComponentPreviews
