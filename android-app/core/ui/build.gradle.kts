plugins {
    alias(libs.plugins.northpay.android.library)
    alias(libs.plugins.compose.compiler)
}

android {
    namespace = "com.northpay.core.ui"
    buildFeatures { compose = true }
}

dependencies {
    api(project(":core:common"))
    api(project(":core:model"))
    api(project(":core:designsystem"))
    implementation(project(":core:security"))
    api(platform(libs.compose.bom))
    api(libs.compose.ui)
    api(libs.compose.material3)
    api(libs.compose.material.icons)
    api(libs.compose.animation)
    api(libs.compose.ui.tooling.preview)
    implementation(libs.androidx.activity.compose)
    implementation(libs.zxing.core)
    debugImplementation(libs.compose.ui.tooling)
}
