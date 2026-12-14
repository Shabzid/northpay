plugins {
    alias(libs.plugins.northpay.android.feature)
}

android {
    namespace = "com.northpay.feature.onboarding"
}

dependencies {
    implementation(project(":core:network"))
    implementation(project(":core:security"))
    implementation(libs.androidx.appcompat)
}
