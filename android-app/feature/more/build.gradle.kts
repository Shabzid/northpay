plugins {
    alias(libs.plugins.northpay.android.feature)
}

android {
    namespace = "com.northpay.feature.more"
}

dependencies {
    implementation(project(":core:nfc"))
    implementation(project(":core:network"))
    implementation(project(":core:security"))
    implementation(libs.androidx.appcompat)
}
