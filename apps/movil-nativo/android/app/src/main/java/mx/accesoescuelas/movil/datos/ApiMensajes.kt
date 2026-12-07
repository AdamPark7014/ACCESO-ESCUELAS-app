package mx.accesoescuelas.movil.datos

import com.squareup.moshi.JsonClass
import okhttp3.ResponseBody
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query
import retrofit2.http.Streaming

/* ══════════════════════════════════════════════════════════════════════════
   EL CONTRATO CON EL SERVIDOR: COMUNICADOS Y MENSAJES DIRECTOS

   Espejo a mano de `apps/api/src/escuela/comunicacion` (los .service.ts) (lo que
   devuelve cada `return`) y de `.ai/COMUNICADOS-SPEC.md`. Como en `ApiEscuela.kt`,
   se declara solo lo que la pantalla lee y lo demás viene con valor por omisión:
   si el servidor agrega un campo, la app no se cae; si falta uno, tampoco.
   ══════════════════════════════════════════════════════════════════════════ */

/* ── Mensajes directos ── */

@JsonClass(generateAdapter = true)
data class ContraparteDto(val id: String = "", val nombre: String = "", val detalle: String = "")

@JsonClass(generateAdapter = true)
data class UltimoMensajeDto(
    val extracto: String = "",
    val creadoEn: String = "",
    val mio: Boolean = false,
    val visto: Boolean = false,
)

@JsonClass(generateAdapter = true)
data class ConversacionEnListaDto(
    val id: String,
    val contraparte: ContraparteDto = ContraparteDto(),
    /** Una conversación sin ningún mensaje visible no trae último. */
    val ultimo: UltimoMensajeDto? = null,
    val noLeidos: Int = 0,
)

/** `GET conversaciones?pagina=` — 50 por página, la más reciente primero. */
@JsonClass(generateAdapter = true)
data class ListaDeConversacionesDto(
    val totalNoLeidos: Int = 0,
    val total: Int = 0,
    val pagina: Int = 1,
    val porPagina: Int = 50,
    val items: List<ConversacionEnListaDto> = emptyList(),
)

/** `GET conversaciones/resumen` — para la insignia de la pestaña. */
@JsonClass(generateAdapter = true)
data class ResumenDeMensajesDto(val noLeidos: Int = 0)

@JsonClass(generateAdapter = true)
data class ContactoDeMensajeDto(
    val id: String,
    val nombre: String = "",
    val detalle: String = "",
    val conversacionId: String? = null,
)

/** `GET conversaciones/contactos` — a quién puedo escribirle; `sinCuenta` = familias que aún no activan su cuenta. */
@JsonClass(generateAdapter = true)
data class ContactosDeMensajesDto(
    val contactos: List<ContactoDeMensajeDto> = emptyList(),
    val sinCuenta: Int = 0,
)

@JsonClass(generateAdapter = true)
data class MensajeDto(
    val id: String,
    val mio: Boolean = false,
    val cuerpo: String = "",
    val creadoEn: String = "",
    val leidoEn: String? = null,
)

@JsonClass(generateAdapter = true)
data class CabeceraDeConversacionDto(
    val id: String,
    val contraparte: ContraparteDto = ContraparteDto(),
    val puedeEscribir: Boolean = false,
    val motivoBloqueo: String? = null,
    val avisoEscuela: String = "",
)

/** `GET conversaciones/:id?antes=&limite=` — los mensajes vienen de más viejo a más nuevo. */
@JsonClass(generateAdapter = true)
data class ConversacionAbiertaDto(
    val conversacion: CabeceraDeConversacionDto,
    val mensajes: List<MensajeDto> = emptyList(),
    val hayMas: Boolean = false,
)

@JsonClass(generateAdapter = true)
data class PeticionIniciarConversacion(val contraparteId: String, val cuerpo: String, val clienteId: String?)

@JsonClass(generateAdapter = true)
data class RespuestaIniciarConversacion(val conversacionId: String, val mensaje: MensajeDto)

/** El `clienteId` es lo que hace idempotente el envío: el mismo, y el servidor devuelve el mensaje que ya guardó. */
@JsonClass(generateAdapter = true)
data class PeticionMensaje(val cuerpo: String, val clienteId: String?)

@JsonClass(generateAdapter = true)
data class PeticionReporte(val descripcion: String)

@JsonClass(generateAdapter = true)
data class RespuestaReporteDto(val id: String = "", val creadoEn: String = "", val yaReportada: Boolean = false)

/** Lo que contestan «leído» y «ocultar»: `{marcados}` o `{ok}`. No se lee, solo se confirma que llegó un 2xx. */
@JsonClass(generateAdapter = true)
data class RespuestaDeAccionDto(val ok: Boolean? = null, val marcados: Int? = null)

/* ── Comunicados ── */

@JsonClass(generateAdapter = true)
data class AutorDto(val nombre: String = "", val etiquetaRol: String = "")

@JsonClass(generateAdapter = true)
data class ComunicadoEnListaDto(
    val id: String,
    val titulo: String = "",
    val extracto: String = "",
    val autor: AutorDto = AutorDto(),
    val creadoEn: String = "",
    val pideConfirmacion: Boolean = false,
    val leidoEn: String? = null,
    val enteradoEn: String? = null,
    val adjuntos: Int = 0,
)

/** `GET comunicados?pagina=` (familia y alumno). */
@JsonClass(generateAdapter = true)
data class BandejaDeComunicadosDto(
    val total: Int = 0,
    val sinLeer: Int = 0,
    /** Los que piden «Enterado» y esta cuenta aún no lo da (todas las páginas). */
    val porConfirmar: Int = 0,
    val pagina: Int = 1,
    val porPagina: Int = 50,
    val items: List<ComunicadoEnListaDto> = emptyList(),
)

@JsonClass(generateAdapter = true)
data class AdjuntoDeComunicadoDto(
    val id: String,
    val nombre: String = "",
    val tipo: String = "",
    val bytes: Long = 0,
)

/** `GET comunicados/:id`. */
@JsonClass(generateAdapter = true)
data class ComunicadoDto(
    val id: String,
    val titulo: String = "",
    val cuerpo: String = "",
    val autor: AutorDto = AutorDto(),
    val creadoEn: String = "",
    val pideConfirmacion: Boolean = false,
    val destinos: List<String> = emptyList(),
    val adjuntos: List<AdjuntoDeComunicadoDto> = emptyList(),
    val leidoEn: String? = null,
    val enteradoEn: String? = null,
)

/** `POST comunicados/:id/leido` y `POST comunicados/:id/enterado`. */
@JsonClass(generateAdapter = true)
data class AcuseDto(val leidoEn: String? = null, val enteradoEn: String? = null)

interface ApiComunicacion {

    /* Mensajes directos (conversaciones.controller.ts) */

    @GET("tenants/{tenantId}/conversaciones")
    suspend fun conversaciones(
        @Path("tenantId") tenantId: String,
        @Query("pagina") pagina: Int? = null,
    ): ListaDeConversacionesDto

    @GET("tenants/{tenantId}/conversaciones/resumen")
    suspend fun resumenDeMensajes(@Path("tenantId") tenantId: String): ResumenDeMensajesDto

    @GET("tenants/{tenantId}/conversaciones/contactos")
    suspend fun contactos(@Path("tenantId") tenantId: String): ContactosDeMensajesDto

    @GET("tenants/{tenantId}/conversaciones/{id}")
    suspend fun abrirConversacion(
        @Path("tenantId") tenantId: String,
        @Path("id") id: String,
        @Query("antes") antes: String? = null,
    ): ConversacionAbiertaDto

    @POST("tenants/{tenantId}/conversaciones")
    suspend fun iniciarConversacion(
        @Path("tenantId") tenantId: String,
        @Body cuerpo: PeticionIniciarConversacion,
    ): RespuestaIniciarConversacion

    @POST("tenants/{tenantId}/conversaciones/{id}/mensajes")
    suspend fun enviarMensaje(
        @Path("tenantId") tenantId: String,
        @Path("id") id: String,
        @Body cuerpo: PeticionMensaje,
    ): MensajeDto

    @POST("tenants/{tenantId}/conversaciones/{id}/leido")
    suspend fun marcarConversacionLeida(
        @Path("tenantId") tenantId: String,
        @Path("id") id: String,
    ): RespuestaDeAccionDto

    @POST("tenants/{tenantId}/conversaciones/{id}/ocultar")
    suspend fun ocultarConversacion(
        @Path("tenantId") tenantId: String,
        @Path("id") id: String,
    ): RespuestaDeAccionDto

    @POST("tenants/{tenantId}/conversaciones/{id}/mensajes/{mensajeId}/ocultar")
    suspend fun ocultarMensaje(
        @Path("tenantId") tenantId: String,
        @Path("id") id: String,
        @Path("mensajeId") mensajeId: String,
    ): RespuestaDeAccionDto

    @POST("tenants/{tenantId}/conversaciones/{id}/reportar")
    suspend fun reportarConversacion(
        @Path("tenantId") tenantId: String,
        @Path("id") id: String,
        @Body cuerpo: PeticionReporte,
    ): RespuestaReporteDto

    /* Comunicados (comunicados.controller.ts): lo que recibe la familia y el alumno */

    @GET("tenants/{tenantId}/comunicados")
    suspend fun bandejaDeComunicados(
        @Path("tenantId") tenantId: String,
        @Query("pagina") pagina: Int? = null,
    ): BandejaDeComunicadosDto

    @GET("tenants/{tenantId}/comunicados/{id}")
    suspend fun comunicado(@Path("tenantId") tenantId: String, @Path("id") id: String): ComunicadoDto

    @POST("tenants/{tenantId}/comunicados/{id}/leido")
    suspend fun marcarComunicadoLeido(@Path("tenantId") tenantId: String, @Path("id") id: String): AcuseDto

    @POST("tenants/{tenantId}/comunicados/{id}/enterado")
    suspend fun enterado(@Path("tenantId") tenantId: String, @Path("id") id: String): AcuseDto

    /**
     * El archivo, descifrado por el servidor, con el token de la sesión. `@Streaming`: se escribe a disco mientras
     * llega; un PDF de 25 MB no se carga entero en memoria.
     */
    @Streaming
    @GET("tenants/{tenantId}/comunicados/{id}/adjuntos/{adjuntoId}")
    suspend fun adjunto(
        @Path("tenantId") tenantId: String,
        @Path("id") id: String,
        @Path("adjuntoId") adjuntoId: String,
    ): ResponseBody
}
