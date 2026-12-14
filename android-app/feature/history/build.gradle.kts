plugins {
    alias(libs.plugins.northpay.android.feature)
}

android {
    namespace = "com.northpay.feature.history"
}

dependencies {
    implementation(project(":core:network"))
}
