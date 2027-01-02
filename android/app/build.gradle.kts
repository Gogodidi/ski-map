import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
}

if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
} else {
    logger.lifecycle("[SkiResort3D] app/google-services.json not found: this build gets NO push messages (meeting invitations arrive only while the app is open or recording). See server/README.md.")
}

val packBundle: String = (project.findProperty("packBundle") as? String)?.trim()?.lowercase()
    ?.takeIf { it == "thin" || it == "dev" || it == "full" || it == "trip" } ?: "trip"

// Where the app looks for its own updates (see gradle.properties). Blank turns the update check off.
val updateBaseUrl: String = (project.findProperty("updateBaseUrl") as? String)?.trim()?.trimEnd('/').orEmpty()
require(updateBaseUrl.isEmpty() || updateBaseUrl.startsWith("https://")) { "updateBaseUrl must be https" }

// Team location service (see /server). Blank falls back to Firebase or the offline demo.
val teamApiUrl: String = (project.findProperty("teamApiUrl") as? String)?.trim()?.trimEnd('/').orEmpty()
require(teamApiUrl.isEmpty() || teamApiUrl.startsWith("https://")) { "teamApiUrl must be https" }

val keystorePropertiesFile = rootProject.file("keystore.properties")
val keystoreProperties = Properties().apply {
    if (keystorePropertiesFile.isFile) {
        keystorePropertiesFile.inputStream().use { load(it) }
    }
}

android {
    namespace = "app.skiresort3d"
    compileSdk = 36

    signingConfigs {
        if (keystorePropertiesFile.isFile) {
            create("release") {
                storeFile = file(keystoreProperties.getProperty("storeFile"))
                storePassword = keystoreProperties.getProperty("storePassword")
                keyAlias = keystoreProperties.getProperty("keyAlias")
                keyPassword = keystoreProperties.getProperty("keyPassword")
            }
        }
    }

    defaultConfig {
        applicationId = "com.ericlin.skimap"
        minSdk = 26
        targetSdk = 36
        versionCode = 11
        versionName = "1.4.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        buildConfigField("String", "PACK_BUNDLE_MODE", "\"$packBundle\"")
        buildConfigField("String", "UPDATE_BASE_URL", "\"$updateBaseUrl\"")
        buildConfigField("String", "TEAM_API_URL", "\"$teamApiUrl\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
        debug {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    androidResources {
        // Keep binary DEMs, WebP terrain textures, and offline fonts uncompressed for zero-copy streaming.
        noCompress += listOf("bin", "webp", "woff2")
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

// The "What's new" screen shows this build's notes and pictures. Several builds can share a version,
// so the files carry both numbers, such as 1.4.0-10. Up to build 9 they carry only the version.
val releaseName = android.defaultConfig.run { if (versionCode!! > 9) "$versionName-$versionCode" else "$versionName" }
android.defaultConfig.buildConfigField("String", "RELEASE_NAME", "\"$releaseName\"")
val whatsNewAssets by tasks.registering(Sync::class) {
    val version = releaseName
    into(layout.buildDirectory.dir("generated/whatsNew"))
    into("whats_new") {
        from("../release-notes") { include("$version.json"); rename { "notes.json" } }
        from("../release-cards") {
            include("$version-art.png")
            rename { "art.png" }
        }
    }
}
android.sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/whatsNew"))

// Avatar pictures, shared with the iPhone app
val avatarAssets by tasks.registering(Sync::class) {
    into(layout.buildDirectory.dir("generated/avatars"))
    into("avatars") { from("../../avatars/library") }
}
android.sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/avatars"))
tasks.named("preBuild") { dependsOn(whatsNewAssets, avatarAssets) }

val syncWebAssets by tasks.registering(Exec::class) {
    group = "build setup"
    description = "Syncs built web dist and resort packs ($packBundle mode) into app/src/main/assets."
    workingDir = rootProject.projectDir
    commandLine("python", "scripts/sync_web_assets.py", "--mode", packBundle)
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.navigation.compose)
    implementation(libs.androidx.webkit)
    implementation(libs.androidx.browser)
    implementation(libs.androidx.datastore.preferences)
    implementation(libs.androidx.work.runtime.ktx)
    implementation(libs.androidx.room.runtime)
    implementation(libs.androidx.room.ktx)
    ksp(libs.androidx.room.compiler)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons.extended)

    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.coroutines.play.services)
    implementation(libs.play.services.location)
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.auth.ktx)
    implementation(libs.firebase.firestore.ktx)
    implementation(libs.firebase.database.ktx)
    implementation(libs.firebase.storage.ktx)
    implementation(libs.firebase.messaging.ktx)
    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play.services.auth)
    implementation(libs.googleid)
    implementation(libs.zxing.core)
    implementation(libs.play.services.code.scanner)
    implementation(libs.coil.compose)
    implementation(libs.haze)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.org.json)
    debugImplementation(libs.androidx.compose.ui.tooling)
}
