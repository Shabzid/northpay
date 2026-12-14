import org.jetbrains.kotlin.gradle.tasks.KotlinCompile

plugins {
    `kotlin-dsl`
}

dependencies {
    compileOnly(libs.android.gradle.plugin)
    compileOnly(libs.kotlin.gradle.plugin)
}

// Gradle's embedded Kotlin is older than the Kotlin Gradle plugin the app uses; we only touch stable
// KGP DSL types (JvmTarget, KotlinCompile), so skipping the metadata version check is safe here.
tasks.withType<KotlinCompile>().configureEach {
    compilerOptions.freeCompilerArgs.add("-Xskip-metadata-version-check")
}

gradlePlugin {
    plugins {
        register("androidApplication") {
            id = "northpay.android.application"
            implementationClass = "AndroidApplicationConventionPlugin"
        }
        register("androidLibrary") {
            id = "northpay.android.library"
            implementationClass = "AndroidLibraryConventionPlugin"
        }
        register("androidFeature") {
            id = "northpay.android.feature"
            implementationClass = "AndroidFeatureConventionPlugin"
        }
        register("jvmLibrary") {
            id = "northpay.jvm.library"
            implementationClass = "JvmLibraryConventionPlugin"
        }
    }
}
