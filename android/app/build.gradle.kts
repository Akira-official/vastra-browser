import java.util.Properties

// Pass -Pabi=x86_64 to build for the emulator; phones use arm64-v8a.
val abi = (project.findProperty("abi") as String?) ?: "arm64-v8a"

// Release signing key. Keep keystore/ and keystore.properties backed up: every
// future update must be signed with this same key or phones will refuse it.
val keyProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "online.vyomagroup.vastra"
    compileSdk { version = release(37) { minorApiLevel = 2 } }

    defaultConfig {
        applicationId = "online.vyomagroup.vastra"
        minSdk = 29
        targetSdk = 36
        versionCode = 111
        versionName = "1.1.1"
        ndk { abiFilters += listOf(abi) }
        // Web client ID from Google Cloud for "Sign in with Google". Set it in
        // android/gradle.properties as vastra.googleWebClientId=...apps.googleusercontent.com
        val googleId = (project.findProperty("vastra.googleWebClientId") as String?).orEmpty().trim()
        buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", "\"$googleId\"")
    }

    signingConfigs {
        create("release") {
            if (keyProps.isNotEmpty()) {
                storeFile = file(keyProps.getProperty("storeFile"))
                storePassword = keyProps.getProperty("storePassword")
                keyAlias = keyProps.getProperty("keyAlias")
                keyPassword = keyProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".dev"
            versionNameSuffix = "-dev"
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = if (keyProps.isNotEmpty()) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures { compose = true; buildConfig = true }
    packaging {
        resources.excludes += "/META-INF/{AL2.0,LGPL2.1}"
        jniLibs.useLegacyPackaging = true
    }
}

dependencies {
    val bom = platform("androidx.compose:compose-bom:2026.09.00")
    implementation(bom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.animation:animation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui-tooling-preview")
    debugImplementation("androidx.compose.ui:ui-tooling")
    implementation("androidx.activity:activity-compose:1.11.0")
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    // Applies the Compose libraries' precompiled startup/scroll code on sideloaded installs too.
    implementation("androidx.profileinstaller:profileinstaller:1.4.1")
    // Sign in with Google (Android's account sheet; identity only)
    implementation("androidx.credentials:credentials:1.6.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.6.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.2.1")
    implementation("com.google.android.gms:play-services-code-scanner:16.1.0")
    // QR codes for "Share page as QR code" (encoder only, ~500 KB before shrinking)
    implementation("com.google.zxing:core:3.5.3")
    // Play Services pulls in an old Fragment; ActivityResult needs 1.3+.
    implementation("androidx.fragment:fragment-ktx:1.8.5")
    implementation("org.mozilla.geckoview:geckoview-$abi:160.0.20261104181552")
}
