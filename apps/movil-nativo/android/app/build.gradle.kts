import java.io.FileInputStream
import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    // Adaptadores de Moshi generados en compilacion, no por reflexion.
    // La reflexion obliga a mantener reglas `-keep` a mano y su fallo aparece
    // en produccion, cuando un usuario abre la pantalla cuyo DTO borro R8.
    alias(libs.plugins.ksp)
}

val archivoDeLlaves = rootProject.file("key.properties")
val llaves = Properties()
if (archivoDeLlaves.exists()) {
    FileInputStream(archivoDeLlaves).use { llaves.load(it) }
}

/** Lee una propiedad de `-P...`, de `gradle.properties` o de `local.properties`. */
fun propiedad(nombre: String): String? {
    (project.findProperty(nombre) as String?)?.takeIf { it.isNotBlank() }?.let { return it }
    val local = rootProject.file("local.properties")
    if (!local.exists()) return null
    val props = Properties()
    local.inputStream().use { props.load(it) }
    return props.getProperty(nombre)?.takeIf { it.isNotBlank() }
}

/**
 * La URL de producción NO está escrita en el código, y no es un descuido.
 *
 * Este producto se despliega por plantel: `deploy/docker-compose…yml` monta la
 * API detrás de Traefik con `API_HOST`, que es distinto en cada instalación.
 * Un literal aquí sería el dominio de la primera escuela viajando dentro del
 * APK de la segunda. Se pasa al build:
 *
 *     -PAPI_BASE_URL=https://api.colegio.mx/api
 *
 * o en `local.properties` (que no se versiona). Si falta, el placeholder de
 * abajo entra en el APK y el preflight del final del archivo aborta cualquier
 * tarea de release antes de que salga un paquete apuntando a ninguna parte.
 */
val URL_SIN_DEFINIR = "https://api.sin-definir.invalid/api"
val urlDeProduccion: String = propiedad("API_BASE_URL") ?: URL_SIN_DEFINIR

val versionDeclarada: Int? = (project.findProperty("VERSION_CODE") as String?)?.toIntOrNull()
val nombreDeVersion: String? = project.findProperty("VERSION_NAME") as String?

android {
    namespace = "mx.accesoescuelas.movil"
    compileSdk = 36

    defaultConfig {
        applicationId = "mx.accesoescuelas.movil"
        minSdk = 24
        targetSdk = 36
        // Los fallbacks existen para que un `assembleDebug` compile en una
        // máquina recién clonada. Para release NO valen: el preflight aborta.
        versionCode = versionDeclarada ?: 1
        versionName = nombreDeVersion ?: "0.0.0"

        buildConfigField("String", "API_BASE_URL", "\"$urlDeProduccion\"")

        /*
         * Notificaciones: los cuatro datos del `google-services.json` del proyecto de Firebase, en `local.properties`
         * o con -P. Son los mismos recursos que generaría el plugin de Google; así el archivo no hace falta en el
         * repositorio. Sin ellos la app compila y funciona, sin notificaciones. Ver docs/NOTIFICACIONES-CELULAR.md.
         */
        mapOf(
            "google_app_id" to "FCM_APP_ID",
            "google_api_key" to "FCM_API_KEY",
            "project_id" to "FCM_PROYECTO",
            "gcm_defaultSenderId" to "FCM_REMITENTE",
        ).forEach { (recurso, nombre) -> propiedad(nombre)?.let { resValue("string", recurso, it) } }
    }

    signingConfigs {
        create("release") {
            if (archivoDeLlaves.exists()) {
                keyAlias = llaves["keyAlias"] as String
                keyPassword = llaves["keyPassword"] as String
                storeFile = rootProject.file(llaves["storeFile"] as String)
                storePassword = llaves["storePassword"] as String
            }
        }
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
            /*
             * 10.0.2.2 es la máquina anfitriona vista desde el emulador de
             * Android: `localhost` dentro del emulador es el propio teléfono
             * virtual, y ahí no escucha nadie. El puerto es el 3001 y el
             * prefijo `/api`, comprobados en `apps/api/src/main.ts`
             * (`API_PORT ?? 3001` y `setGlobalPrefix('api')`) — no el 3000,
             * que es el del Next.
             *
             * En un teléfono físico esto no sirve: hay que pasar la IP de la
             * máquina en la red local con -PAPI_BASE_URL_DEBUG=http://192.168.x.x:3001/api
             * y añadirla a `src/debug/res/xml/network_security_config.xml`.
             */
            buildConfigField(
                "String",
                "API_BASE_URL",
                "\"${propiedad("API_BASE_URL_DEBUG") ?: "http://10.0.2.2:3001/api"}\"",
            )
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            // Sin key.properties esto degrada a la firma de DEBUG. Se deja así
            // para que la fase de configuración de Gradle no reviente en una
            // máquina sin keystore (un runner que solo compila debug), pero el
            // preflight del final aborta la tarea antes de producir nada.
            signingConfig = if (archivoDeLlaves.exists()) {
                signingConfigs.getByName("release")
            } else {
                signingConfigs.getByName("debug")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
        // `java.time` en minSdk 24. El día escolar se calcula con
        // `ZoneId.of("America/Mexico_City")`; sin azúcar de biblioteca eso es
        // un NoClassDefFoundError en Android 7 que NO se ve en el emulador de
        // API 34 donde se prueba.
        isCoreLibraryDesugaringEnabled = true
    }

    buildFeatures {
        compose = true
        buildConfig = true
        resValues = true
    }

    testOptions {
        unitTests {
            isReturnDefaultValues = true
        }
    }

    packaging {
        resources {
            excludes += setOf("/META-INF/{AL2.0,LGPL2.1}")
        }
    }
}

// Fuera del bloque `android {}`: desde Kotlin 2.x el destino de la JVM se fija
// en la extensión del propio plugin de Kotlin, no en el `kotlinOptions` de AGP,
// que está deprecado y desaparece.
kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    coreLibraryDesugaring(libs.desugar.jdk.libs)

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)

    val composeBom = platform(libs.androidx.compose.bom)
    implementation(composeBom)
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.foundation)
    implementation(libs.androidx.compose.material3)
    debugImplementation(libs.androidx.compose.ui.tooling)

    implementation(libs.androidx.navigation.compose)
    implementation(libs.kotlinx.coroutines.android)

    implementation(libs.okhttp)
    implementation(libs.okhttp.logging)
    implementation(libs.retrofit)
    implementation(libs.retrofit.converter.moshi)
    implementation(libs.moshi.kotlin)
    ksp(libs.moshi.codegen)

    implementation(libs.androidx.security.crypto)
    implementation(libs.firebase.messaging)

    testImplementation(libs.junit)
    // Sin esto, `org.json` en una prueba unitaria lanza
    // "Method ... not mocked": Android lo da como stub vacio.
    testImplementation(libs.json.real)
    testImplementation(libs.kotlinx.coroutines.test)
}

// ============================================================================
// PREFLIGHT DE RELEASE — rompe la compilación a propósito
//
// Va antes que la primera pantalla porque el problema que resuelve no avisa:
// las cuatro formas de abajo producen un paquete que COMPILA, se sube entero,
// y falla después. Ninguna de ellas rompe nada por sí sola, así que hay que
// romperlo aquí.
//
//   1. Sin `key.properties`, el AAB se firma con la llave de DEBUG. Play lo
//      rechaza con «el certificado de subida no coincide» — después de haber
//      subido el paquete completo.
//   2. Sin `API_BASE_URL`, la app instalada apunta a un dominio inventado.
//      Arranca, pinta la pantalla de acceso, y falla al primer login con un
//      error de red que parece del teléfono del papá.
//   3. Sin `VERSION_CODE`, el fallback pone 1 y Play rechaza cualquier
//      versionCode ya subido. La segunda versión de la app es la que se
//      estrella, no la primera.
//   4. Con la URL de producción en http:// o apuntando a 10.0.2.2 / localhost
//      —copiada del bloque de debug, que es como pasa—, el APK de la tienda
//      habla en claro, o habla con el propio teléfono del usuario.
//
// Solo se aplica a tareas de release: `assembleDebug`, `installDebug` y `test`
// no se tocan, y por eso el esqueleto se puede compilar y probar sin keystore.
// ============================================================================
gradle.taskGraph.whenReady {
    val esRelease = allTasks.any {
        it.name.startsWith("assembleRelease") ||
            it.name.startsWith("bundleRelease") ||
            it.name.startsWith("packageRelease")
    }
    if (!esRelease) return@whenReady

    val problemas = mutableListOf<String>()

    if (!archivoDeLlaves.exists()) {
        problemas += """
            |Falta ${archivoDeLlaves.path}
            |  Sin él el paquete se firmaría con la llave de DEBUG y Play lo
            |  rechaza tras la subida. Copia key.properties.example y rellénalo.
        """.trimMargin()
    }

    if (urlDeProduccion == URL_SIN_DEFINIR) {
        problemas += """
            |API_BASE_URL sin definir.
            |  Este producto se despliega por plantel (API_HOST en
            |  deploy/docker-compose.acceso-escuelas.yml), así que la URL no
            |  puede estar escrita en el código. Pásala al build:
            |      -PAPI_BASE_URL=https://api.<colegio>.mx/api
            |  o ponla en apps/movil-nativo/android/local.properties.
        """.trimMargin()
    } else if (!urlDeProduccion.startsWith("https://")) {
        problemas += "API_BASE_URL no es https:// — «$urlDeProduccion». " +
            "Un token de sesión no viaja en claro fuera del emulador."
    } else if (
        urlDeProduccion.contains("10.0.2.2") || urlDeProduccion.contains("localhost")
    ) {
        problemas += "API_BASE_URL apunta a la máquina de desarrollo — " +
            "«$urlDeProduccion». En un teléfono de verdad eso es el propio teléfono."
    }

    // A medias es peor que nada: Firebase no arranca y nadie se entera de que no suena.
    val deFirebase = listOf("FCM_APP_ID", "FCM_API_KEY", "FCM_PROYECTO", "FCM_REMITENTE")
    val faltanDeFirebase = deFirebase.filter { propiedad(it) == null }
    if (faltanDeFirebase.isNotEmpty() && faltanDeFirebase.size < deFirebase.size) {
        problemas += "Notificaciones a medias: falta ${faltanDeFirebase.joinToString()}."
    } else if (faltanDeFirebase.isNotEmpty()) {
        logger.warn("Este paquete sale SIN notificaciones: no hay datos de Firebase (docs/NOTIFICACIONES-CELULAR.md).")
    }

    if (versionDeclarada == null) {
        problemas += """
            |VERSION_CODE sin declarar en gradle.properties.
            |  El fallback pondría versionCode=1 y Play rechaza cualquier
            |  versionCode ya subido.
        """.trimMargin()
    }

    if (nombreDeVersion.isNullOrBlank()) {
        problemas += "VERSION_NAME sin declarar en gradle.properties."
    }

    if (problemas.isNotEmpty()) {
        throw GradleException(
            buildString {
                appendLine()
                appendLine("=".repeat(72))
                appendLine("PREFLIGHT DE RELEASE FALLIDO — el paquete NO se generó, a propósito.")
                appendLine("=".repeat(72))
                problemas.forEach {
                    appendLine()
                    appendLine(it)
                }
                appendLine()
                appendLine("Detalle: apps/movil-nativo/README.md")
                appendLine("=".repeat(72))
            },
        )
    }

    logger.lifecycle(
        "Preflight de release OK — versionCode=$versionDeclarada " +
            "versionName=$nombreDeVersion api=$urlDeProduccion",
    )
}
