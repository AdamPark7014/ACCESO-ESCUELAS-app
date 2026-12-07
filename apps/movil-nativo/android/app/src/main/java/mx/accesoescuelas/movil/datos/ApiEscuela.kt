package mx.accesoescuelas.movil.datos

import com.squareup.moshi.Json
import com.squareup.moshi.JsonClass
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.PATCH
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

    /** Horario (horario.controller.ts). `mio=1` para el maestro: sus clases, no las de sus grupos. */
    @GET("tenants/{tenantId}/horario")
    suspend fun horario(@Path("tenantId") tenantId: String, @Query("mio") mio: String? = null): List<BloqueHorarioDto>

    /** Reportes de conducta que la escuela ya avisó a la familia (incidencias.controller.ts). */
    @GET("tenants/{tenantId}/incidencias")
    suspend fun incidencias(@Path("tenantId") tenantId: String): List<IncidenciaDto>

    @POST("tenants/{tenantId}/incidencias/{id}/enterado")
    suspend fun enterado(@Path("tenantId") tenantId: String, @Path("id") id: String): IncidenciaDto

    /** Ficha médica del hijo (ficha-medica.controller.ts). Cada lectura queda en la bitácora: se pide al abrirla, no en cada refresco. */
    @GET("tenants/{tenantId}/alumnos/{alumnoId}/ficha-medica")
    suspend fun fichaMedica(@Path("tenantId") tenantId: String, @Path("alumnoId") alumnoId: String): FichaMedicaDto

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

@JsonClass(generateAdapter = true)
data class NombreDto(val id: String = "", val nombre: String = "")

@JsonClass(generateAdapter = true)
data class BloqueHorarioDto(
    val id: String,
    val dia: Int,
    val inicio: String,
    val fin: String,
    val aula: String = "",
    val curso: NombreDto,
    /** Null en las secciones universitarias (oferta libre): no pertenecen a un grupo. */
    val grupo: NombreDto? = null,
    val docentes: List<String> = emptyList(),
)

@JsonClass(generateAdapter = true)
data class PuedeIncidenciaDto(val enterado: Boolean = false)

@JsonClass(generateAdapter = true)
data class IncidenciaDto(
    val id: String,
    val alumno: NombreDto,
    val tipo: String,
    val gravedad: String,
    val ocurrioEn: String,
    val descripcion: String = "",
    val medidas: String = "",
    val estado: String,
    val cierre: String = "",
    val enteradoEn: String? = null,
    val puede: PuedeIncidenciaDto = PuedeIncidenciaDto(),
)

@JsonClass(generateAdapter = true)
data class AlergiaDto(val sustancia: String, val reaccion: String = "", val gravedad: String = "LEVE")

@JsonClass(generateAdapter = true)
data class MedicamentoDto(val nombre: String, val dosis: String = "", val horario: String = "")

@JsonClass(generateAdapter = true)
data class ContactoDto(val nombre: String, val parentesco: String = "", val telefono: String, val puedeRecoger: Boolean = false)

@JsonClass(generateAdapter = true)
data class FichaMedicaDto(
    val alumnoId: String,
    val tipoSangre: String? = null,
    val alergias: List<AlergiaDto> = emptyList(),
    val padecimientos: String = "",
    val medicamentos: List<MedicamentoDto> = emptyList(),
    val indicaciones: String = "",
    val contactos: List<ContactoDto> = emptyList(),
    val seguroAseguradora: String? = null,
    val seguroPoliza: String? = null,
    val medicoNombre: String? = null,
    val medicoTelefono: String? = null,
    val actualizadaEn: String? = null,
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

/* ── Mis clases del alumno (mi-aula.controller.ts / libro.controller.ts) ──
   La regla (qué vence, si se acepta, cuántos intentos quedan) la decide el
   servidor con la prórroga del alumno: la app solo pinta. */

@JsonClass(generateAdapter = true)
data class CuestionarioDeItemDto(val minutos: Int? = null)

@JsonClass(generateAdapter = true)
data class ItemSigueDto(
    val tareaId: String,
    val titulo: String,
    val curso: String,
    val cursoId: String? = null,
    val venceEn: String? = null,
    /** VENCIDA, HOY, PRONTO o SIN_FECHA. */
    val grupo: String,
    val seAcepta: Boolean = false,
    val aceptaHasta: String? = null,
    val devuelta: Boolean = false,
    val tipoEntrega: String = "ARCHIVO",
    val cuestionario: CuestionarioDeItemDto? = null,
    val intentosUsados: Int = 0,
    val intentosMax: Int? = null,
    val restantes: Int? = null,
    val observacion: String? = null,
)

@JsonClass(generateAdapter = true)
data class RecienteDto(
    val tareaId: String,
    val titulo: String,
    val curso: String,
    val calificacion: Double,
    val calificadaEn: String,
    val observacion: String? = null,
)

@JsonClass(generateAdapter = true)
data class LoQueSigueDto(
    val vencidas: List<ItemSigueDto> = emptyList(),
    val hoy: List<ItemSigueDto> = emptyList(),
    val pronto: List<ItemSigueDto> = emptyList(),
    val sinFecha: List<ItemSigueDto> = emptyList(),
    val recientes: List<RecienteDto> = emptyList(),
)

@JsonClass(generateAdapter = true)
data class PeriodoDto(val id: String, val nombre: String)

@JsonClass(generateAdapter = true)
data class PromedioCursoDto(val cursoId: String, val curso: String, val total: Double? = null)

@JsonClass(generateAdapter = true)
data class PromediosDto(val periodo: PeriodoDto? = null, val cursos: List<PromedioCursoDto> = emptyList())

@JsonClass(generateAdapter = true)
data class ReciboDeEntregaDto(val id: String, val recibo: String, val numero: Int = 1, val tarde: Boolean = false)

/** `GET /mi-aula/calificaciones`: cada tarea del periodo con lo publicado y el promedio en vivo. */
@JsonClass(generateAdapter = true)
data class TareaConNotaDto(
    val tareaId: String,
    val titulo: String,
    val categoria: String? = null,
    val venceEn: String? = null,
    val puntos: Double? = null,
    val estado: String = "PENDIENTE",
    val calificacion: Double? = null,
    val observacion: String? = null,
)

@JsonClass(generateAdapter = true)
data class MateriaConNotasDto(
    val cursoId: String,
    val curso: String,
    val total: Double? = null,
    val tareas: List<TareaConNotaDto> = emptyList(),
)

@JsonClass(generateAdapter = true)
data class CalificacionesDto(
    val periodo: PeriodoDto? = null,
    val cursos: List<MateriaConNotasDto> = emptyList(),
)

/* ── Mi boleta (`GET /boletas` con la cuenta del alumno) ──
   La API solo manda la suya y solo si está publicada, de cualquier nivel (decisión de Adam, 05-12-2026 19:59 UTC). */

@JsonClass(generateAdapter = true)
data class FilaDeBoletaDto(
    val cursoId: String,
    val cursoNombre: String,
    val valor: Double,
    val comentario: String? = null,
)

@JsonClass(generateAdapter = true)
data class PersonaDeBoletaDto(val nombre: String)

@JsonClass(generateAdapter = true)
data class GrupoDeBoletaDto(val nombre: String? = null, val grado: Int? = null)

@JsonClass(generateAdapter = true)
data class AlumnoDeBoletaDto(
    val nivel: String? = null,
    val persona: PersonaDeBoletaDto? = null,
    val grupo: GrupoDeBoletaDto? = null,
)

@JsonClass(generateAdapter = true)
data class CicloDeBoletaDto(val nombre: String? = null)

/** El periodo del catálogo (`periodoEval`): su nombre manda sobre la cadena libre `periodo`. */
@JsonClass(generateAdapter = true)
data class PeriodoDeBoletaDto(val nombre: String? = null)

@JsonClass(generateAdapter = true)
data class BoletaPropiaDto(
    val id: String,
    val periodo: String,
    val publicadaEn: String? = null,
    val snapshot: List<FilaDeBoletaDto> = emptyList(),
    val alumno: AlumnoDeBoletaDto? = null,
    val ciclo: CicloDeBoletaDto? = null,
    val periodoEval: PeriodoDeBoletaDto? = null,
)

/** Un aviso de «Mis avisos» del alumno (`GET /mi-aula/avisos`): la misma fila de Notificacion de la familia. */
@JsonClass(generateAdapter = true)
data class AvisoDelAlumnoDto(
    val id: String,
    val tipo: String,
    val titulo: String,
    val cuerpo: String,
    val canal: String? = null,
    val leidaEn: String? = null,
    val creadoEn: String,
    val destino: DestinoDeAvisoDto? = null,
)

@JsonClass(generateAdapter = true)
data class DestinoDeAvisoDto(
    val tipo: String? = null,
    /** De los avisos `COMUNICADO` y `CONVERSACION`: el registro exacto al que lleva el aviso. */
    val comunicadoId: String? = null,
    val conversacionId: String? = null,
)

// ── La tarea a pantalla completa (07-12-2026): rutas que ya existían, el servidor recorta por alcance ──

@JsonClass(generateAdapter = true)
data class CursoDeTareaDto(
    val id: String,
    val docentes: List<DocenteDeCursoDto> = emptyList(),
    val materiales: List<MaterialDeCursoDto> = emptyList(),
    val tareas: List<TareaDeCursoDto> = emptyList(),
)

@JsonClass(generateAdapter = true)
data class DocenteDeCursoDto(val papel: String? = null, val hasta: String? = null, val usuario: UsuarioDeDocenteDto? = null)

@JsonClass(generateAdapter = true)
data class UsuarioDeDocenteDto(val nombre: String? = null)

@JsonClass(generateAdapter = true)
data class MaterialDeCursoDto(
    val id: String,
    val tareaId: String? = null,
    val titulo: String = "",
    val url: String? = null,
    val nombreArchivo: String? = null,
    val tipoArchivo: String? = null,
    val bytes: Long? = null,
)

@JsonClass(generateAdapter = true)
data class TareaDeCursoDto(
    val id: String,
    val descripcion: String? = null,
    val puntos: Double? = null,
    val intentosMax: Int? = null,
)

@JsonClass(generateAdapter = true)
data class PrivadoDto(val id: String, val cuerpo: String, val creadoEn: String, val autor: AutorDePrivadoDto? = null)

@JsonClass(generateAdapter = true)
data class AutorDePrivadoDto(val id: String? = null, val nombre: String? = null, val rol: String? = null)

@JsonClass(generateAdapter = true)
data class PeticionPrivado(val cuerpo: String)

interface ApiMiAula {
    @GET("tenants/{tenantId}/cursos/{cursoId}")
    suspend fun cursoDeTarea(@Path("tenantId") tenantId: String, @Path("cursoId") cursoId: String): CursoDeTareaDto

    @GET("tenants/{tenantId}/tareas/{tareaId}/privados")
    suspend fun privados(@Path("tenantId") tenantId: String, @Path("tareaId") tareaId: String): List<PrivadoDto>

    @POST("tenants/{tenantId}/tareas/{tareaId}/privados")
    suspend fun escribirPrivado(
        @Path("tenantId") tenantId: String,
        @Path("tareaId") tareaId: String,
        @retrofit2.http.Body cuerpo: PeticionPrivado,
    ): List<PrivadoDto> // el servidor contesta con toda la conversación, ya con el mensaje nuevo

    /** El archivo del material, con la sesión: se baja a la memoria temporal privada y se abre con el visor. */
    @retrofit2.http.Streaming
    @GET("tenants/{tenantId}/materiales/{materialId}/archivo")
    suspend fun archivoDeMaterial(@Path("tenantId") tenantId: String, @Path("materialId") materialId: String): okhttp3.ResponseBody

    /** El servidor revisa el tipo real, el antivirus, los intentos y el cierre. */
    @retrofit2.http.Multipart
    @POST("tenants/{tenantId}/tareas/{tareaId}/intentos")
    suspend fun entregar(
        @Path("tenantId") tenantId: String,
        @Path("tareaId") tareaId: String,
        @retrofit2.http.Part archivos: List<okhttp3.MultipartBody.Part>,
        @retrofit2.http.Part("texto") texto: okhttp3.RequestBody?,
    ): ReciboDeEntregaDto

    @GET("tenants/{tenantId}/mi-aula/lo-que-sigue")
    suspend fun loQueSigue(@Path("tenantId") tenantId: String): LoQueSigueDto

    @GET("tenants/{tenantId}/mi-aula/promedios")
    suspend fun promedios(@Path("tenantId") tenantId: String): PromediosDto

    @GET("tenants/{tenantId}/mi-aula/calificaciones")
    suspend fun calificaciones(@Path("tenantId") tenantId: String): CalificacionesDto

    @GET("tenants/{tenantId}/mi-aula/avisos")
    suspend fun avisos(@Path("tenantId") tenantId: String): List<AvisoDelAlumnoDto>

    /** Sus boletas publicadas. La consulta del servidor lleva su `alumnoId` y `publicada = true`. */
    @GET("tenants/{tenantId}/boletas")
    suspend fun boletas(@Path("tenantId") tenantId: String): List<BoletaPropiaDto>

    // ── Lo mismo, de un hijo, para su familia (06-12-2026) ──
    // El servidor revisa que sea hijo del tutor de la sesión y que no sea de universidad.

    @GET("tenants/{tenantId}/familia/hijos/{alumnoId}/lo-que-sigue")
    suspend fun loQueSigueDeHijo(@Path("tenantId") tenantId: String, @Path("alumnoId") alumnoId: String): LoQueSigueDto

    @GET("tenants/{tenantId}/familia/hijos/{alumnoId}/promedios")
    suspend fun promediosDeHijo(@Path("tenantId") tenantId: String, @Path("alumnoId") alumnoId: String): PromediosDto

    @GET("tenants/{tenantId}/familia/hijos/{alumnoId}/calificaciones")
    suspend fun calificacionesDeHijo(@Path("tenantId") tenantId: String, @Path("alumnoId") alumnoId: String): CalificacionesDto

    /** Al tutor solo le llegan las publicadas de sus hijos. */
    @GET("tenants/{tenantId}/boletas")
    suspend fun boletasDeHijo(
        @Path("tenantId") tenantId: String,
        @retrofit2.http.Query("alumnoId") alumnoId: String,
    ): List<BoletaPropiaDto>

    /** Uno ajeno es un 404: el servidor solo deja leer los de la cuenta. */
    @PATCH("tenants/{tenantId}/mi-aula/avisos/{avisoId}/leer")
    suspend fun marcarAvisoLeido(@Path("tenantId") tenantId: String, @Path("avisoId") avisoId: String): AvisoDelAlumnoDto
}

/* ── El maestro: mis cursos, pase de lista y lo que falta calificar ──
   (docentes.controller.ts, escuela.controller.ts, asistencia-manual.controller.ts) */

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
    /** Alergia grave o padecimiento en su ficha médica. Solo la bandera. */
    val alertaMedica: Boolean = false,
)

@JsonClass(generateAdapter = true)
data class TareaDeBandejaDto(
    val id: String,
    val titulo: String,
    val curso: String,
    val grupo: String? = null,
    val porCalificar: Int = 0,
    val venceEn: String? = null,
)

@JsonClass(generateAdapter = true)
data class BandejaDto(val tareas: List<TareaDeBandejaDto> = emptyList())

@JsonClass(generateAdapter = true)
data class PeticionPaseManual(val alumnoIds: List<String>, val fecha: String, val sentido: String, val motivo: String)

@JsonClass(generateAdapter = true)
data class YaTeniaPasoDto(val alumnoId: String)

@JsonClass(generateAdapter = true)
data class RespuestaPaseManual(val creados: Int = 0, val yaTenianPaso: List<YaTeniaPasoDto> = emptyList())

/* ── Calificar desde el teléfono (aula.controller.ts y entregas.controller.ts) ──
   La regla (escala, borrador, intentos) la aplica el servidor; esto es solo lo
   que la pantalla lee. `apps/web/lib/api.ts` (`EntregasDeTarea`) es el otro lado. */

@JsonClass(generateAdapter = true)
data class FilaDeEntregaDto(
    val alumnoId: String,
    val nombre: String,
    val enElGrupo: Boolean = true,
    val entregaId: String? = null,
    val entrego: Boolean = false,
    val enviadaEn: String? = null,
    /** `null` = la tarea no vence. */
    val fueraDePlazo: Boolean? = null,
    val calificacion: Double? = null,
    /** Nota sin publicar (tarea con notas en borrador): solo la ve quien califica. */
    val calificacionBorrador: Double? = null,
    val observacion: String? = null,
    val observacionBorrador: String? = null,
    /** Entregó por la plataforma: la nota se pone en el intento, no en la entrega. */
    val conIntentos: Boolean = false,
    val devuelta: Boolean = false,
)

@JsonClass(generateAdapter = true)
data class CursoDeEntregasDto(
    val id: String = "",
    val nombre: String = "",
    val grupo: NombreDto? = null,
)

/** Solo se pregunta si hay rúbrica; su contenido se llena en la web. */
@JsonClass(generateAdapter = true)
data class RubricaDeEntregasDto(val id: String? = null)

@JsonClass(generateAdapter = true)
data class EntregasDeTareaDto(
    val tareaId: String,
    val titulo: String,
    val venceEn: String? = null,
    val curso: CursoDeEntregasDto = CursoDeEntregasDto(),
    val rubrica: RubricaDeEntregasDto? = null,
    val filas: List<FilaDeEntregaDto> = emptyList(),
)

/**
 * Lo que se manda al calificar. Un campo `null` NO viaja (Moshi no escribe
 * nulos): para el servidor ausente es «no lo toques», que es lo que se quiere.
 * La retroalimentación vacía (`""`) sí viaja y el servidor la entiende como borrarla.
 */
@JsonClass(generateAdapter = true)
data class PeticionCalificacion(val calificacion: Double? = null, val observacion: String? = null)

/** Lo que vuelve de `PATCH` (la entrega o el intento): solo los campos de la nota. */
@JsonClass(generateAdapter = true)
data class CalificacionGuardadaDto(
    val calificacion: Double? = null,
    val observacion: String? = null,
    val calificacionBorrador: Double? = null,
    val observacionBorrador: String? = null,
)

@JsonClass(generateAdapter = true)
data class IntentoDeAlumnoDto(val id: String, val numero: Int = 1, val estado: String = "ENVIADO")

@JsonClass(generateAdapter = true)
data class IntentosDeAlumnoDto(val intentos: List<IntentoDeAlumnoDto> = emptyList())

interface ApiMaestro {
    /** Quién entregó y quién no, con su nota (solo el docente del curso o dirección). */
    @GET("tenants/{tenantId}/tareas/{tareaId}/entregas")
    suspend fun entregasDeTarea(
        @Path("tenantId") tenantId: String,
        @Path("tareaId") tareaId: String,
    ): EntregasDeTareaDto

    /**
     * Entrega sin intentos (papel, o registrada por el maestro). Si tiene
     * intentos el servidor contesta 400: se califica el intento. Idempotente:
     * mandar lo mismo dos veces deja lo mismo.
     */
    @PATCH("tenants/{tenantId}/tareas/{tareaId}/entregas/{entregaId}")
    suspend fun calificarEntrega(
        @Path("tenantId") tenantId: String,
        @Path("tareaId") tareaId: String,
        @Path("entregaId") entregaId: String,
        @Body cuerpo: PeticionCalificacion,
    ): CalificacionGuardadaDto

    @GET("tenants/{tenantId}/tareas/{tareaId}/intentos")
    suspend fun intentosDelAlumno(
        @Path("tenantId") tenantId: String,
        @Path("tareaId") tareaId: String,
        @Query("alumnoId") alumnoId: String,
    ): IntentosDeAlumnoDto

    @PATCH("tenants/{tenantId}/intentos/{intentoId}")
    suspend fun calificarIntento(
        @Path("tenantId") tenantId: String,
        @Path("intentoId") intentoId: String,
        @Body cuerpo: PeticionCalificacion,
    ): CalificacionGuardadaDto

    @GET("tenants/{tenantId}/docentes/mis-cursos")
    suspend fun misCursos(@Path("tenantId") tenantId: String): MisCursosDto

    @GET("tenants/{tenantId}/docentes/mi-bandeja")
    suspend fun miBandeja(@Path("tenantId") tenantId: String): BandejaDto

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

    /** Idempotente por alumno, día y sentido: pulsar dos veces no duplica. */
    @POST("tenants/{tenantId}/asistencia/manual")
    suspend fun paseManual(@Path("tenantId") tenantId: String, @Body cuerpo: PeticionPaseManual): RespuestaPaseManual
}
