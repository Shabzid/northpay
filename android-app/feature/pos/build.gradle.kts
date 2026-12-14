plugins {
    alias(libs.plugins.northpay.android.feature)
}

android {
    namespace = "com.northpay.feature.pos"
}

dependencies {
    implementation(project(":core:nfc"))
    implementation(project(":core:network"))
    implementation(project(":core:security"))
    testImplementation(libs.turbine)
}
