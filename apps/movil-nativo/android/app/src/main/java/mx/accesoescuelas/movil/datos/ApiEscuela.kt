package mx.accesoescuelas.movil.datos

import com.squareup.moshi.Json
import com.squareup.moshi.JsonClass
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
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

/** `GET /familia/hijos`. */
@JsonClass(generateAdapter = true)
data class HijoDto(
    val id: String,
    val nivel: String,
    val activo: Boolean,
    val persona: PersonaDto,
    val grupo: GrupoDto? = null,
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
data class PeticionPago(val cargoIds: List<String>, val medio: String)

@JsonClass(generateAdapter = true)
data class RespuestaPago(val pagoId: String, val checkoutUrl: String, val reutilizada: Boolean = false)

@JsonClass(generateAdapter = true)
data class EstadoDePagoDto(val pagoId: String, val estado: String)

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
}
