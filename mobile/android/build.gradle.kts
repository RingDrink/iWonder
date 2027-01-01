plugins {
    id("com.android.application") version "8.9.2"
}
android {
    namespace = "app.iwonder.reader"
    compileSdk = 35
    defaultConfig {
        applicationId = "app.iwonder.reader"
        minSdk = 26
        targetSdk = 35
        versionCode = 200
        versionName = "0.2.0"
    }
    sourceSets.getByName("main") {
        manifest.srcFile("AndroidManifest.xml")
        java.setSrcDirs(listOf("src"))
        res.setSrcDirs(listOf("res"))
        assets.setSrcDirs(listOf("../../release/mobile"))
    }
}
tasks.named("preBuild") {
    doFirst {
        check(file("../../release/mobile/index.html").isFile) { "Run npm run mobile in the repository root before building." }
    }
}
