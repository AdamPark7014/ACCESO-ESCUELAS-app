package mx.accesoescuelas.movil.datos

import android.os.Build
import com.squareup.moshi.Moshi
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import mx.accesoescuelas.movil.BuildConfig
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.Response
import retrofit2.Retrofit
import retrofit2.converter.moshi.MoshiConverterFactory
import java.util.concurrent.TimeUnit

/**
 * Que la sesión se murió. Un solo emisor, un solo oyente en la interfaz.
 *
 * Vive fuera del cliente porque quien lo detecta es el interceptor —dentro de
 * una petición, sin poder suspender— y quien tiene que reaccionar es la
 * pantalla. `tryEmit` sobre un buffer de uno: si llegan tres 401 a la vez, la
 * sesión se cierra una sola vez.
 */
object AvisosDeSesion {
    private val _expirada = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
    val expirada: SharedFlow<Unit> = _expirada
    fun expiro() {
        _expirada.tryEmit(Unit)
    }

    /** 403 `DOS_PASOS_REQUERIDO`: una sesión guardada de antes de que el colegio exigiera la verificación. */
    private val _pideDosPasos = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
    val pideDosPasos: SharedFlow<Unit> = _pideDosPasos
    fun pidioDosPasos() {
        _pideDosPasos.tryEmit(Unit)
    }
}

/** El código con que `JwtAuthGuard` cierra la API a una cuenta que debe activar la verificación en dos pasos. */
internal const val CODIGO_DOS_PASOS_REQUERIDO = "DOS_PASOS_REQUERIDO"

/**
 * ¿Esta respuesta es la API pidiendo la verificación en dos pasos? Solo un 403 con token puesto y ese código en el
 * cuerpo: sin token es el login (lo cuenta la pantalla) y un 403 de permisos normal no cierra la sesión.
 */
internal fun pideDosPasos(codigo: Int, hayToken: Boolean, cuerpo: () -> String): Boolean =
    codigo == 403 && hayToken && runCatching { cuerpo().contains(CODIGO_DOS_PASOS_REQUERIDO) }.getOrDefault(false)

/**
 * El único sitio donde se construye HTTP.
 *
 * ── El token entra como lambda, no como valor ──
 *
 * `authed(proveedorDeToken)` recibe una función, y el interceptor la llama en
 * **cada** petición. Si recibiera la cadena, el cliente quedaría construido con
 * el token que hubiera en ese instante y seguiría mandando el viejo después de
 * renovar o de cambiar de cuenta. Es literal de NEXARA y por una buena razón.
 *
 * ── La identidad del aparato va SIEMPRE ──
 *
 * También en el acceso, cuando todavía no hay token. En NEXARA no mandarla hizo
 * que el servidor clasificara todos los fichajes del móvil como «Escritorio ·
 * PC» y no hubiera forma de auditarlos. Aquí la bitácora guarda `userAgent` en
 * cada entrada, así que sin esto un acceso desde la app y otro desde el
 * navegador serían indistinguibles.
 */
object ClienteApi {

    val moshi: Moshi = Moshi.Builder().build()

    private val agente: String =
        "MiColegio/${BuildConfig.VERSION_NAME} (Android ${Build.VERSION.RELEASE}; " +
            "${Build.MANUFACTURER} ${Build.MODEL})"

    private fun identidad() = Interceptor { cadena ->
        cadena.proceed(
            cadena.request().newBuilder()
                .header("User-Agent", agente)
                .header("X-Aparato", "${Build.MANUFACTURER} ${Build.MODEL}")
                .build(),
        )
    }

    private fun autorizacion(proveedorDeToken: () -> String?) = Interceptor { cadena ->
        val token = proveedorDeToken()
        val peticion = if (token.isNullOrBlank()) {
            cadena.request()
        } else {
            cadena.request().newBuilder().header("Authorization", "Bearer $token").build()
        }
        val respuesta: Response = cadena.proceed(peticion)
        // 401 con token puesto = la sesión ya no vale. Sin token puesto es el
        // login que falló, y eso lo cuenta la pantalla, no un aviso global.
        if (respuesta.code == 401 && !token.isNullOrBlank()) AvisosDeSesion.expiro()
        // El cuerpo se mira sin consumirlo (`peekBody`): la pantalla que hizo la petición sigue pudiendo leerlo.
        if (pideDosPasos(respuesta.code, !token.isNullOrBlank()) { respuesta.peekBody(4096).string() }) {
            AvisosDeSesion.pidioDosPasos()
        }
        respuesta
    }

    /**
     * Una conexión ociosa se suelta a los 4 s. Node cierra las suyas a los 5 s (`keepAliveTimeout`), y OkHttp las
     * guardaba 5 min: la primera petición tras una pausa salía por una conexión ya muerta y fallaba con «unexpected
     * end of stream» (capataz, 07-12-2026: «No pudimos traer las instrucciones» al abrir una tarea, y el «No pudimos
     * traer tus tareas» que se vio una vez). Una sola reserva para todos los clientes de la app.
     */
    private val reserva = okhttp3.ConnectionPool(5, 4, TimeUnit.SECONDS)

    private fun cliente(proveedorDeToken: (() -> String?)?): OkHttpClient =
        OkHttpClient.Builder()
            .connectionPool(reserva)
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .addInterceptor(identidad())
            .apply { proveedorDeToken?.let { addInterceptor(autorizacion(it)) } }
            .build()

    private fun armar(proveedorDeToken: (() -> String?)?): Retrofit =
        Retrofit.Builder()
            // `BuildConfig.API_BASE_URL` ya trae el prefijo `/api` del servidor
            // y la barra final, que Retrofit exige.
            .baseUrl(BuildConfig.API_BASE_URL.trimEnd('/') + "/")
            .client(cliente(proveedorDeToken))
            .addConverterFactory(MoshiConverterFactory.create(moshi))
            .build()

    /** Sin token: solo el acceso. */
    val acceso: ApiAcceso by lazy { armar(null).create(ApiAcceso::class.java) }

    /** Con token vigente en cada petición. */
    fun familia(proveedorDeToken: () -> String?): ApiFamilia =
        armar(proveedorDeToken).create(ApiFamilia::class.java)

    fun colegiaturas(proveedorDeToken: () -> String?): ApiColegiaturas =
        armar(proveedorDeToken).create(ApiColegiaturas::class.java)

    fun maestro(proveedorDeToken: () -> String?): ApiMaestro =
        armar(proveedorDeToken).create(ApiMaestro::class.java)

    /** Pase por clase con «pase en un toque» (Tanda 1). */
    fun paseDeClase(proveedorDeToken: () -> String?): ApiPaseDeClase =
        armar(proveedorDeToken).create(ApiPaseDeClase::class.java)

    /** Inscripción en línea del universitario (bloque 5). */
    fun inscripcion(proveedorDeToken: () -> String?): ApiInscripcion =
        armar(proveedorDeToken).create(ApiInscripcion::class.java)

    /** Comunicados de la escuela y mensajes directos maestro-familia (`/conversaciones`, `/comunicados`). */
    fun comunicacion(proveedorDeToken: () -> String?): ApiComunicacion =
        armar(proveedorDeToken).create(ApiComunicacion::class.java)

    /**
     * Entregar sube hasta 5 archivos de 25 MB y el servidor los revisa con el
     * antivirus uno por uno: 30 s no alcanzan. Y sin reintento silencioso: un
     * POST repetido por OkHttp duplicaba el intento (auditoría 02-12-2026).
     */
    fun miAula(proveedorDeToken: () -> String?): ApiMiAula =
        Retrofit.Builder()
            .baseUrl(BuildConfig.API_BASE_URL.trimEnd('/') + "/")
            .client(
                cliente(proveedorDeToken).newBuilder()
                    .writeTimeout(180, TimeUnit.SECONDS)
                    .readTimeout(180, TimeUnit.SECONDS)
                    .retryOnConnectionFailure(false)
                    .build(),
            )
            .addConverterFactory(MoshiConverterFactory.create(moshi))
            .build()
            .create(ApiMiAula::class.java)
}
