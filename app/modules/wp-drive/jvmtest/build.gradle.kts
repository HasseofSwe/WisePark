// Plain-JVM tests of the pure notice logic in DriveDecision.kt (no Android SDK needed).
// Run: gradle test   (from this folder)
plugins { kotlin("jvm") version "2.0.21" }
repositories { mavenCentral() }
sourceSets { main { kotlin.srcDir("../android/src/main/java/expo/modules/wpdrive") ; kotlin.include("DriveDecision.kt") } }
dependencies { testImplementation(kotlin("test")) }
tasks.test { useJUnitPlatform(); testLogging { events("passed", "failed"); showStandardStreams = false } }
