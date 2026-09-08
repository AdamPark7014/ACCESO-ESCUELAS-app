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

@JsonClass(generateAdapter = true)
data class RespuestaAcceso(
    val accessToken: String,
    val usuario: UsuarioDeLaSesion,
)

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
}
