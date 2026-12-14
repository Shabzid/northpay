plugins {
    alias(libs.plugins.northpay.android.feature)
}

android {
    namespace = "com.northpay.feature.receipts"
}

dependencies {
    implementation(project(":core:network"))
    implementation(libs.kotlinx.serialization.json)
}
