package mx.accesoescuelas.movil.datos

import com.squareup.moshi.Json
import com.squareup.moshi.JsonClass
import okhttp3.MultipartBody
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.Multipart
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query

/* ══════════════════════════════════════════════════════════════════════════
   EL CONTRATO CON EL SERVIDOR

   Una interfaz por dominio, como en NEXARA, y los DTO justo al lado de quien
   los usa. Estos tipos son un espejo a mano de `packages/dominio/src/
   respuestas.ts`: no hay generación desde OpenAPI, así que la única cosa que
   los mantiene sincronizados es que alguien lea el otro lado antes de tocar
   este. Cuando el espejo se desincronice, Moshi lo dirá en tiempo de
   ejecución y no en compilación — de ahí que todo lo que no sea estrictamente
   necesario venga como opcional.

   Se declara SOLO lo que la pantalla usa. El servidor manda bastante más en
   cada fila; pedirle a Moshi que modele campos que nadie lee es trabajo de
   arranque y una superficie más de ruptura.
   ══════════════════════════════════════════════════════════════════════════ */

@JsonClass(generateAdapter = true)
data class PeticionAcceso(val email: String, val password: String)

@JsonClass(generateAdapter = true)
data class UsuarioDeLaSesion(
    val id: String,
    val email: String,
    val nombre: String,
    val rol: String,
    val tenantId: String?,
    val tutorId: String?,
)

/**
 * `POST /auth/login` y `POST /auth/2fa/verificar`. Con la verificación en dos pasos activa el login no trae sesión sino
 * `{ requiere2fa: true, desafio }` (un pase de 5 minutos que se canjea con el código): por eso todo es opcional. Antes
 * `accessToken` era obligatorio y esa respuesta tumbaba el lector con «No pudimos entrar», sin decir por qué.
 */
@JsonClass(generateAdapter = true)
data class RespuestaAcceso(
    val accessToken: String? = null,
    val usuario: UsuarioDeLaSesion? = null,
    val requiere2fa: Boolean? = null,
    val desafio: String? = null,
    /** El colegio exige verificación en dos pasos a este rol y la cuenta aún no la activa (`DOS_PASOS_OBLIGATORIO`). */
    val debeActivar2fa: Boolean? = null,
)

/** `POST /auth/2fa/verificar`: el código de la aplicación (`codigo`) o uno de respaldo (`respaldo`), nunca los dos. */
@JsonClass(generateAdapter = true)
data class PeticionSegundoPaso(val desafio: String, val codigo: String? = null, val respaldo: String? = null)

/** `POST /auth/recuperar`: contesta lo mismo exista o no el correo. */
@JsonClass(generateAdapter = true)
data class PeticionRecuperar(val email: String)

@JsonClass(generateAdapter = true)
data class PersonaDto(val id: String, val nombre: String)

@JsonClass(generateAdapter = true)
data class GrupoDto(val id: String, val nombre: String, val nivel: String? = null)

/** Lo que une a ESTE tutor con el hijo. `puedeConsentir` decide si puede firmar permisos por él. */
@JsonClass(generateAdapter = true)
data class TutorDelHijoDto(
    val parentesco: String? = null,
    val puedeConsentir: Boolean = false,
)

/** `GET /familia/hijos`. */
@JsonClass(generateAdapter = true)
data class HijoDto(
    val id: String,
    val nivel: String,
    val activo: Boolean,
    val persona: PersonaDto,
    val grupo: GrupoDto? = null,
    /** Solo el vínculo de este tutor (el servidor filtra); vacío = un servidor viejo que no lo manda. */
    val tutores: List<TutorDelHijoDto> = emptyList(),
)

/** Un alumno tal como viaja dentro de un marcaje. */
@JsonClass(generateAdapter = true)
data class AlumnoDeMarcajeDto(
    val id: String,
    val persona: PersonaDto? = null,
    val grupo: GrupoDto? = null,
)

/** `GET /asistencia?fecha=` — al TUTOR le llegan solo los de sus hijos. */
@JsonClass(generateAdapter = true)
data class MarcajeDto(
    val id: String,
    val alumnoId: String,
    val ocurrioEn: String,
    val sentido: String,
    val clasificacion: String? = null,
    /** Nace en la migración `20260907120000`. Ausente = TORNIQUETE. */
    val origen: String? = null,
    val alumno: AlumnoDeMarcajeDto? = null,
)

/** Una fila de `GET /jornada`: la hora de entrada de un nivel. */
@JsonClass(generateAdapter = true)
data class NivelDeJornadaDto(
    val nivel: String,
    val entradaDesde: String? = null,
    val entradaHasta: String? = null,
    val configurada: Boolean? = null,
)

@JsonClass(generateAdapter = true)
data class JornadaDto(
    /** Zona horaria del plantel. **Esta es la buena**, no la del teléfono. */
    @Json(name = "zona") val zona: String? = null,
    val niveles: List<NivelDeJornadaDto> = emptyList(),
)

interface ApiAcceso {
    @POST("auth/login")
    suspend fun entrar(@Body cuerpo: PeticionAcceso): RespuestaAcceso

    @POST("auth/2fa/verificar")
    suspend fun segundoPaso(@Body cuerpo: PeticionSegundoPaso): RespuestaAcceso

    /** Manda el enlace para crear una contraseña nueva; la respuesta no dice si el correo existe. */
    @POST("auth/recuperar")
    suspend fun recuperar(@Body cuerpo: PeticionRecuperar)
}

interface ApiFamilia {
    @GET("tenants/{tenantId}/familia/hijos")
    suspend fun hijos(@Path("tenantId") tenantId: String): List<HijoDto>

    /**
     * `fecha` es día de calendario **del colegio**, no ISO con hora, y se
     * calcula con `RelojEscolar` contra la zona del plantel. Mandar aquí el día
     * del aparato es cómo un papá de viaje acaba pidiendo la asistencia de
     * mañana y leyendo que su hijo no ha llegado.
     */
    @GET("tenants/{tenantId}/asistencia")
    suspend fun asistenciaDelDia(
        @Path("tenantId") tenantId: String,
        @Query("fecha") fecha: String,
    ): List<MarcajeDto>

    @GET("tenants/{tenantId}/jornada")
    suspend fun jornada(@Path("tenantId") tenantId: String): JornadaDto

    /** Días sin registro de entrada del periodo, por hijo (portal-familia.controller.ts). Solo el tutor de la sesión. */
    @GET("tenants/{tenantId}/familia/acumulado")
    suspend fun acumulado(@Path("tenantId") tenantId: String): List<AcumuladoDto>
}

@JsonClass(generateAdapter = true)
data class PeriodoDelAcumuladoDto(val nombre: String = "", val clave: String? = null)

@JsonClass(generateAdapter = true)
data class AcumuladoDto(
    val alumnoId: String,
    val nombre: String = "",
    val nivel: String = "",
    val grupoId: String? = null,
    val grupoNombre: String? = null,
    val periodo: PeriodoDelAcumuladoDto = PeriodoDelAcumuladoDto(),
    val diasHabiles: Int = 0,
    val presentes: Int = 0,
    val faltas: Int = 0,
    val faltasJustificadas: Int = 0,
    val retardos: Int = 0,
    val faltasTipicasDelGrupo: Int? = null,
)

/* ── Colegiaturas: estado de cuenta y pago en línea (colegiaturas.controller.ts) ──
   Todo monto llega en centavos enteros y lo calcula el servidor (beca, recargo,
   vencido): la app solo elige qué cargos pagar y con qué pasarela. */

@JsonClass(generateAdapter = true)
data class PendienteColegioDto(
    val id: String,
    val descripcion: String,
    val tipo: String,
    val venceEn: String,
    val moneda: String = "MXN",
    val baseCentavos: Long,
    val descuentoCentavos: Long = 0,
    val recargoCentavos: Long = 0,
    val totalCentavos: Long,
    val vencido: Boolean = false,
)

@JsonClass(generateAdapter = true)
data class PagadoColegioDto(
    val id: String,
    val descripcion: String,
    val pagadoEn: String? = null,
    val pagoId: String? = null,
    val montoCentavos: Long,
)

@JsonClass(generateAdapter = true)
data class HijoEnCuentaDto(
    val alumnoId: String,
    val nombre: String? = null,
    val grupo: String? = null,
    val pendientes: List<PendienteColegioDto> = emptyList(),
    val pagados: List<PagadoColegioDto> = emptyList(),
)

/** `GET /colegiaturas/estado-de-cuenta`: al TUTOR le llegan solo sus hijos. */
@JsonClass(generateAdapter = true)
data class EstadoDeCuentaDto(
    val hijos: List<HijoEnCuentaDto> = emptyList(),
    val totalHoyCentavos: Long = 0,
    val vencidoCentavos: Long = 0,
    /** Las pasarelas que el colegio tiene conectadas: `STRIPE`, `MERCADOPAGO`. */
    val mediosEnLinea: List<String> = emptyList(),
)

@JsonClass(generateAdapter = true)
data class PeticionPago(val cargoIds: List<String>, val medio: String, val origen: String = "APP")

@JsonClass(generateAdapter = true)
data class RespuestaPago(val pagoId: String, val checkoutUrl: String, val reutilizada: Boolean = false)

@JsonClass(generateAdapter = true)
data class EstadoDePagoDto(val pagoId: String, val estado: String)

/* ── La cuota de acceso (pagos.controller.ts): un cargo por hijo y por ciclo, que cobra la plataforma ── */

@JsonClass(generateAdapter = true)
data class CuotaDto(
    val id: String,
    val alumnoId: String,
    val alumno: String? = null,
    val descripcion: String,
    val montoCentavos: Long,
    val estado: String,
    val pagadoEn: String? = null,
)

/** `GET /cobranza/cuota`: las de los hijos del TUTOR que le toca pagar a la familia. */
@JsonClass(generateAdapter = true)
data class CuotaDeLaFamiliaDto(
    val cargos: List<CuotaDto> = emptyList(),
    val mediosEnLinea: List<String> = emptyList(),
)

/** Con `origen` la pasarela regresa a una página que no pide sesión. */
@JsonClass(generateAdapter = true)
data class PeticionCuota(val proveedor: String, val origen: String = "APP")

@JsonClass(generateAdapter = true)
data class RespuestaCuota(val checkoutUrl: String)

@JsonClass(generateAdapter = true)
data class EstadoDeCuotaDto(val estado: String)

interface ApiCuota {
    @GET("tenants/{tenantId}/cobranza/cuota")
    suspend fun cuota(@Path("tenantId") tenantId: String): CuotaDeLaFamiliaDto

    @POST("tenants/{tenantId}/cobranza/cargos/{cargoId}/checkout")
    suspend fun pagar(
        @Path("tenantId") tenantId: String,
        @Path("cargoId") cargoId: String,
        @Body cuerpo: PeticionCuota,
    ): RespuestaCuota

    @GET("tenants/{tenantId}/cobranza/cuota/{cargoId}/estado")
    suspend fun estado(@Path("tenantId") tenantId: String, @Path("cargoId") cargoId: String): EstadoDeCuotaDto
}

interface ApiColegiaturas {
    @GET("tenants/{tenantId}/colegiaturas/estado-de-cuenta")
    suspend fun estadoDeCuenta(@Path("tenantId") tenantId: String): EstadoDeCuentaDto

    /** Crea (o reutiliza) la sesión de cobro; la app abre `checkoutUrl` en el navegador. */
    @POST("tenants/{tenantId}/colegiaturas/pagar")
    suspend fun pagar(@Path("tenantId") tenantId: String, @Body cuerpo: PeticionPago): RespuestaPago

    @GET("tenants/{tenantId}/colegiaturas/pagos/{pagoId}")
    suspend fun estadoDePago(
        @Path("tenantId") tenantId: String,
        @Path("pagoId") pagoId: String,
    ): EstadoDePagoDto
}

/* ── El maestro: sus grupos y quién ha entrado hoy (docentes.controller.ts, escuela.controller.ts) ──
   Solo lectura: el pase de lista a mano, las tareas y las calificaciones ya no existen en la API. */

@JsonClass(generateAdapter = true)
data class MateriaDto(val nombre: String)

@JsonClass(generateAdapter = true)
data class CursoQueDoyDto(
    val id: String,
    val grupoId: String,
    val nombre: String,
    val grupo: GrupoDto? = null,
    val materia: MateriaDto? = null,
)

@JsonClass(generateAdapter = true)
data class MisCursosDto(val cursos: List<CursoQueDoyDto> = emptyList())

@JsonClass(generateAdapter = true)
data class AlumnoDelRosterDto(
    val id: String,
    val activo: Boolean = true,
    val persona: PersonaDto,
)

/** `POST /asistencia/manual`: el pase de lista a mano. El motivo es obligatorio (mínimo 3 letras). */
@JsonClass(generateAdapter = true)
data class PeticionPaseManual(val alumnoIds: List<String>, val motivo: String)

@JsonClass(generateAdapter = true)
data class YaTeniaPasoDto(val alumnoId: String = "")

/** Lo que importa de la respuesta: Moshi ignora el resto (`marcajes`, `bajasOmitidas`, la hora convenida…). */
@JsonClass(generateAdapter = true)
data class ResultadoPaseManualDto(
    val creados: Int = 0,
    val yaTenianPaso: List<YaTeniaPasoDto> = emptyList(),
    val familiasAvisadas: Int = 0,
)

interface ApiMaestro {
    @GET("tenants/{tenantId}/docentes/mis-cursos")
    suspend fun misCursos(@Path("tenantId") tenantId: String): MisCursosDto

    @GET("tenants/{tenantId}/asistencia/roster")
    suspend fun roster(@Path("tenantId") tenantId: String, @Query("grupoId") grupoId: String): List<AlumnoDelRosterDto>

    @GET("tenants/{tenantId}/asistencia")
    suspend fun asistencia(
        @Path("tenantId") tenantId: String,
        @Query("fecha") fecha: String,
        @Query("grupoId") grupoId: String,
    ): List<MarcajeDto>

    @GET("tenants/{tenantId}/jornada")
    suspend fun jornada(@Path("tenantId") tenantId: String): JornadaDto

    @POST("tenants/{tenantId}/asistencia/manual")
    suspend fun marcarPresente(@Path("tenantId") tenantId: String, @Body cuerpo: PeticionPaseManual): ResultadoPaseManualDto
}

/* ── Avisos a la familia (portal-familia.controller.ts, notificaciones.controller.ts) ──
   `GET familia/notificaciones` trae las últimas 100 del tutor, con más campos de los que aquí se leen (`destino`,
   `intentos`, `error`…): Moshi ignora lo que no se declara. */

@JsonClass(generateAdapter = true)
data class NotificacionDto(
    val id: String,
    val tipo: String,
    val titulo: String = "",
    val cuerpo: String = "",
    val canal: String? = null,
    val alumnoId: String? = null,
    val leidaEn: String? = null,
    val creadoEn: String,
)

/** Una fila de `GET avisos/preferencias`: los canales de un tipo de aviso, ya resueltos con las omisiones. */
@JsonClass(generateAdapter = true)
data class PreferenciaDeAvisoDto(
    val tipo: String,
    val canales: List<String> = emptyList(),
    val origen: String = "omision",
    val bajaVoluntaria: Boolean = false,
    val permitidos: List<String> = emptyList(),
)

/** `PUT avisos/preferencias/:tipo`. Vacío = «no quiero este aviso». */
@JsonClass(generateAdapter = true)
data class PeticionPreferencia(val canales: List<String>)

interface ApiAvisos {
    @GET("tenants/{tenantId}/familia/notificaciones")
    suspend fun notificaciones(@Path("tenantId") tenantId: String): List<NotificacionDto>

    @PATCH("tenants/{tenantId}/familia/notificaciones/{id}/leer")
    suspend fun marcarLeida(@Path("tenantId") tenantId: String, @Path("id") id: String)

    @GET("tenants/{tenantId}/avisos/preferencias")
    suspend fun preferencias(@Path("tenantId") tenantId: String): List<PreferenciaDeAvisoDto>

    @PUT("tenants/{tenantId}/avisos/preferencias/{tipo}")
    suspend fun guardarPreferencia(
        @Path("tenantId") tenantId: String,
        @Path("tipo") tipo: String,
        @Body cuerpo: PeticionPreferencia,
    ): PreferenciaDeAvisoDto

    @DELETE("tenants/{tenantId}/avisos/preferencias/{tipo}")
    suspend fun restablecerPreferencia(
        @Path("tenantId") tenantId: String,
        @Path("tipo") tipo: String,
    ): PreferenciaDeAvisoDto
}

/** `POST avisos/dispositivos`: este teléfono recibe las notificaciones de la cuenta. */
@JsonClass(generateAdapter = true)
data class PeticionRegistrarTelefono(
    val token: String,
    val plataforma: String,
    val modelo: String,
    val appVersion: String,
)

@JsonClass(generateAdapter = true)
data class PeticionRetirarTelefono(val token: String)

/**
 * El alta y la baja del teléfono. La sesión va explícita y no por el interceptor: la baja se manda cuando la sesión
 * ya se borró de la app, y un 401 aquí no debe cerrar la de quien entró después.
 */
interface ApiTelefono {
    @POST("tenants/{tenantId}/avisos/dispositivos")
    suspend fun registrar(
        @Path("tenantId") tenantId: String,
        @Header("Authorization") sesion: String,
        @Body cuerpo: PeticionRegistrarTelefono,
    )

    @POST("tenants/{tenantId}/avisos/dispositivos/retirar")
    suspend fun retirar(
        @Path("tenantId") tenantId: String,
        @Header("Authorization") sesion: String,
        @Body cuerpo: PeticionRetirarTelefono,
    )
}

/* ── Justificantes (justificantes.controller.ts) ──
   El TUTOR solo ve y toca los de sus hijos. Los topes (1 a 5 días, desde ayer) los pone el servidor con un 400. */

@JsonClass(generateAdapter = true)
data class ComprobanteDto(
    val nombre: String = "",
    val tipo: String = "",
    val bytes: Long = 0,
    val version: String = "",
)

@JsonClass(generateAdapter = true)
data class JustificanteDto(
    val id: String,
    val alumnoId: String,
    val alumno: String? = null,
    val desde: String,
    val hasta: String,
    val dias: Int = 1,
    val motivo: String = "",
    val categoria: String? = null,
    val notaReservada: String? = null,
    val registradoPorId: String? = null,
    val tutor: String? = null,
    val creadoEn: String = "",
    val estado: String? = null,
    val motivoRechazo: String? = null,
    val comprobante: ComprobanteDto? = null,
)

@JsonClass(generateAdapter = true)
data class PeticionJustificante(
    val alumnoId: String,
    val desde: String,
    val hasta: String,
    val categoria: String,
    val notaReservada: String? = null,
)

interface ApiJustificantes {
    @GET("tenants/{tenantId}/justificantes")
    suspend fun listar(@Path("tenantId") tenantId: String): List<JustificanteDto>

    @POST("tenants/{tenantId}/justificantes")
    suspend fun registrar(@Path("tenantId") tenantId: String, @Body cuerpo: PeticionJustificante): JustificanteDto

    /** El campo del archivo se llama `archivo`. Solo mientras el justificante está por revisar; 25 MB como máximo. */
    @Multipart
    @POST("tenants/{tenantId}/justificantes/{id}/comprobante")
    suspend fun subirComprobante(
        @Path("tenantId") tenantId: String,
        @Path("id") id: String,
        @Part archivo: MultipartBody.Part,
    )

    @DELETE("tenants/{tenantId}/justificantes/{id}")
    suspend fun quitar(@Path("tenantId") tenantId: String, @Path("id") id: String)
}

/* ── Privacidad y rostro (privacidad.controller.ts, portal-familia.controller.ts) ── */

@JsonClass(generateAdapter = true)
data class AvisoDePrivacidadDto(
    val version: String = "",
    val hash: String = "",
    val cuerpo: String = "",
    val publicadoEn: String? = null,
)

@JsonClass(generateAdapter = true)
data class ConsentimientoDto(
    val id: String,
    val alumnoId: String,
    val proposito: String,
    val estado: String,
    val avisoHash: String? = null,
    val otorgadoEn: String? = null,
    val revocadoEn: String? = null,
)

/** `POST familia/consentimientos`. Sin `medio`, el servidor pone `PORTAL_TUTOR`. */
@JsonClass(generateAdapter = true)
data class PeticionConsentimiento(val alumnoId: String, val proposito: String)

interface ApiPrivacidad {
    /** 404 = el plantel no ha publicado su aviso de privacidad. */
    @GET("tenants/{tenantId}/privacidad/aviso-vigente")
    suspend fun avisoVigente(@Path("tenantId") tenantId: String): AvisoDePrivacidadDto

    @GET("tenants/{tenantId}/familia/consentimientos")
    suspend fun consentimientos(@Path("tenantId") tenantId: String): List<ConsentimientoDto>

    /** La respuesta es la fila nueva; no se lee: la pantalla vuelve a pedir la lista para decir lo que el servidor tiene. */
    @POST("tenants/{tenantId}/familia/consentimientos")
    suspend fun otorgar(@Path("tenantId") tenantId: String, @Body cuerpo: PeticionConsentimiento)

    @POST("tenants/{tenantId}/familia/consentimientos/{id}/revocar")
    suspend fun revocar(@Path("tenantId") tenantId: String, @Path("id") id: String)
}
