plugins {
    alias(libs.plugins.northpay.android.feature)
}

android {
    namespace = "com.northpay.feature.items"
}

dependencies {
    implementation(libs.androidx.activity.compose)
}
