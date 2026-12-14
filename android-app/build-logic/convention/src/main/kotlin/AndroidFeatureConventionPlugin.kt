import com.android.build.api.dsl.LibraryExtension
import org.gradle.api.Plugin
import org.gradle.api.Project
import org.gradle.kotlin.dsl.configure
import org.gradle.kotlin.dsl.dependencies

/** A Compose + Hilt feature module (screens, view models, pure reducers). */
class AndroidFeatureConventionPlugin : Plugin<Project> {
    override fun apply(target: Project) = with(target) {
        pluginManager.apply("northpay.android.library")
        pluginManager.apply("org.jetbrains.kotlin.plugin.compose")
        pluginManager.apply("com.google.devtools.ksp")
        pluginManager.apply("com.google.dagger.hilt.android")
        extensions.configure<LibraryExtension> { buildFeatures.compose = true }
        dependencies {
            val bom = platform(libs.findLibrary("compose-bom").get())
            add("implementation", bom)
            add("implementation", project(":core:common"))
            add("implementation", project(":core:model"))
            add("implementation", project(":core:ui"))
            add("implementation", project(":core:designsystem"))
            add("implementation", project(":core:commerce"))
            add("implementation", project(":core:data"))
            for (lib in listOf(
                "compose-ui", "compose-ui-graphics", "compose-material3", "compose-material-icons",
                "compose-ui-tooling-preview", "androidx-lifecycle-runtime-compose",
                "androidx-lifecycle-viewmodel-compose", "androidx-hilt-navigation-compose",
                "androidx-navigation-compose", "hilt-android", "kotlinx-coroutines-android",
            )) add("implementation", libs.findLibrary(lib).get())
            add("debugImplementation", libs.findLibrary("compose-ui-tooling").get())
            add("ksp", libs.findLibrary("hilt-compiler").get())
        }
    }
}
