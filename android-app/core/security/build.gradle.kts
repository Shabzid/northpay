plugins {
    alias(libs.plugins.northpay.android.library)
}

android {
    namespace = "com.northpay.core.security"
}

dependencies {
    api(project(":core:common"))
    api(project(":core:model"))
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.play.integrity)
}
