pluginManagement {
    includeBuild("build-logic")
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "northpay-softpos"

include(":app")
include(":core:common", ":core:model", ":core:designsystem", ":core:commerce", ":core:data", ":core:ui", ":core:nfc", ":core:security", ":core:network")
include(":feature:onboarding", ":feature:checkout", ":feature:pos", ":feature:receipts", ":feature:history", ":feature:items", ":feature:more")
