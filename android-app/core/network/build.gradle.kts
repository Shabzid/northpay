plugins {
    alias(libs.plugins.northpay.android.library)
}

android {
    namespace = "com.northpay.core.network"
}

dependencies {
    api(project(":core:common"))
    api(project(":core:model"))
    api(project(":core:security"))
    api(libs.okhttp)
    implementation(libs.kotlinx.coroutines.android)
    testImplementation(libs.okhttp.mockwebserver)
    testImplementation(project(":core:nfc"))
}

// The opt-in end-to-end contract test talks to a real backend (see TerminalContractE2ETest).
tasks.withType<Test>().configureEach {
    System.getenv("NORTHPAY_E2E_URL")?.let { environment("NORTHPAY_E2E_URL", it) }
    System.getenv("NORTHPAY_E2E_ACTIVATION_CODE")?.let { environment("NORTHPAY_E2E_ACTIVATION_CODE", it) }
    System.getenv("NORTHPAY_E2E_OTP")?.let { environment("NORTHPAY_E2E_OTP", it) }
}
