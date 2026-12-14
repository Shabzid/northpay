plugins {
    alias(libs.plugins.northpay.android.library)
    alias(libs.plugins.compose.compiler)
}

android {
    namespace = "com.northpay.core.designsystem"
    buildFeatures { compose = true }
}

dependencies {
    api(project(":core:common"))
    api(platform(libs.compose.bom))
    api(libs.compose.ui)
    api(libs.compose.ui.graphics)
    api(libs.compose.material3)
    api(libs.compose.material.icons)
    api(libs.compose.animation)
    api(libs.compose.ui.tooling.preview)
    debugImplementation(libs.compose.ui.tooling)
}
