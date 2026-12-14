plugins {
    alias(libs.plugins.northpay.android.library)
    alias(libs.plugins.kotlin.serialization)
}

android {
    namespace = "com.northpay.core.nfc"
}

dependencies {
    api(project(":core:common"))
    api(project(":core:model"))
    implementation(libs.kotlinx.coroutines.android)
}
