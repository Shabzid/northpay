plugins {
    alias(libs.plugins.northpay.android.application)
}

android {
    namespace = "com.northpay.softpos"

    defaultConfig {
        // Must match the backend's Play Integrity package allow-list: no applicationIdSuffix on debug.
        applicationId = "com.northpay.softpos"
        versionCode = 1
        versionName = "0.3.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        buildConfigField("String", "TLS_PINS", "\"\"")
        buildConfigField("long", "PLAY_INTEGRITY_CLOUD_PROJECT", "0L")
    }

    androidResources {
        @Suppress("UnstableApiUsage")
        generateLocaleConfig = false
    }

    buildTypes {
        debug {
            // Emulator loopback to the sandbox backend (`pnpm dev` on the host). Override per device:
            //   ./gradlew :app:assembleDebug -Pnorthpay.apiBaseUrl=http://192.168.1.20:4000
            val api = (project.findProperty("northpay.apiBaseUrl") as String?) ?: "http://10.0.2.2:4000"
            buildConfigField("String", "API_BASE_URL", "\"$api\"")
            buildConfigField("boolean", "SANDBOX", "true")
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            buildConfigField("String", "API_BASE_URL", "\"https://api.northpay.com.bd\"")
            buildConfigField("boolean", "SANDBOX", "false")
        }
    }

    packaging {
        resources.excludes += setOf("/META-INF/{AL2.0,LGPL2.1}", "META-INF/versions/9/OSGI-INF/MANIFEST.MF")
    }
}

dependencies {
    implementation(project(":core:common"))
    implementation(project(":core:model"))
    implementation(project(":core:designsystem"))
    implementation(project(":core:commerce"))
    implementation(project(":core:data"))
    implementation(project(":core:ui"))
    implementation(project(":core:nfc"))
    implementation(project(":core:security"))
    implementation(project(":core:network"))
    implementation(project(":feature:onboarding"))
    implementation(project(":feature:checkout"))
    implementation(project(":feature:pos"))
    implementation(project(":feature:receipts"))
    implementation(project(":feature:history"))
    implementation(project(":feature:items"))
    implementation(project(":feature:more"))

    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.material3)
    implementation(libs.compose.material.icons)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.navigation.compose)
    implementation(libs.androidx.hilt.navigation.compose)
    implementation(libs.hilt.android)
    ksp(libs.hilt.compiler)
    implementation(libs.okhttp)
    debugImplementation(libs.compose.ui.tooling)
}
