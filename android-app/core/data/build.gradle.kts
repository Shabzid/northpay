plugins {
    alias(libs.plugins.northpay.android.library)
    alias(libs.plugins.kotlin.serialization)
}

android {
    namespace = "com.northpay.core.data"
}

dependencies {
    api(project(":core:commerce"))
    api(project(":core:common"))
    api(libs.kotlinx.coroutines.core)
}
