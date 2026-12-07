package mx.accesoescuelas.movil.datos

import com.squareup.moshi.JsonClass
import mx.accesoescuelas.movil.dominio.BloqueDeSeccion
import mx.accesoescuelas.movil.dominio.BloqueoDeInscripcion
import mx.accesoescuelas.movil.dominio.MateriaInscrita
import mx.accesoescuelas.movil.dominio.MateriaParaInscribir
import mx.accesoescuelas.movil.dominio.MiInscripcion
import mx.accesoescuelas.movil.dominio.PrerrequisitoDeMateria
import mx.accesoescuelas.movil.dominio.ProyeccionDeInscripcion
import mx.accesoescuelas.movil.dominio.RechazoDeSeccion
import mx.accesoescuelas.movil.dominio.SeccionParaInscribir
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path

/** La inscripción en línea del universitario (`MiInscripcionController`, bloque 5): la misma que usa la web. */
interface ApiInscripcion {
    @GET("tenants/{tenantId}/mi-aula/inscripcion")
    suspend fun ver(@Path("tenantId") tenantId: String): ProyeccionInscripcionDto

    @POST("tenants/{tenantId}/mi-aula/inscripcion/{cursoId}")
    suspend fun inscribir(@Path("tenantId") tenantId: String, @Path("cursoId") cursoId: String): ResultadoInscripcionDto

    @DELETE("tenants/{tenantId}/mi-aula/inscripcion/{cursoId}")
    suspend fun baja(@Path("tenantId") tenantId: String, @Path("cursoId") cursoId: String): ResultadoInscripcionDto
}

@JsonClass(generateAdapter = true)
data class BloqueDeSeccionDto(val dia: Int, val inicio: String, val fin: String)

@JsonClass(generateAdapter = true)
data class RechazoDto(val motivo: String, val mensaje: String)

@JsonClass(generateAdapter = true)
data class SeccionParaInscribirDto(
    val id: String,
    val nrc: String? = null,
    val nombre: String = "",
    val docente: String? = null,
    val creditos: Int = 0,
    val lugares: Int? = null,
    val horario: List<BloqueDeSeccionDto> = emptyList(),
    val inscrita: Boolean = false,
    val rechazos: List<RechazoDto> = emptyList(),
)

@JsonClass(generateAdapter = true)
data class PrerrequisitoDto(val nombre: String, val acreditada: Boolean = false)

@JsonClass(generateAdapter = true)
data class MateriaParaInscribirDto(
    val materiaId: String,
    val nombre: String,
    val clave: String? = null,
    val semestre: Int = 1,
    val creditos: Int = 0,
    val obligatoria: Boolean = true,
    val acreditada: Boolean = false,
    val prerrequisitos: List<PrerrequisitoDto> = emptyList(),
    val secciones: List<SeccionParaInscribirDto> = emptyList(),
)

@JsonClass(generateAdapter = true)
data class MateriaInscritaDto(
    val cursoId: String,
    val nombre: String,
    val nrc: String? = null,
    val creditos: Int = 0,
    val docente: String? = null,
    val horario: List<BloqueDeSeccionDto> = emptyList(),
)

@JsonClass(generateAdapter = true)
data class PeriodoDeInscripcionDto(
    val nombre: String,
    val inscripcionCierra: String,
    val altasBajasCierra: String,
    val creditosMax: Int,
)

@JsonClass(generateAdapter = true)
data class PlanDeInscripcionDto(val clave: String, val nombre: String)

@JsonClass(generateAdapter = true)
data class CitaDto(val abre: String)

@JsonClass(generateAdapter = true)
data class VentanaDto(val abierta: Boolean = false, val mensaje: String? = null)

@JsonClass(generateAdapter = true)
data class BloqueoDto(val descripcion: String, val automatico: Boolean = false)

@JsonClass(generateAdapter = true)
data class PolizaEstimadaDto(val precioCreditoCentavos: Long = 0, val estimadoCentavos: Long = 0)

/** Con periodo trae todo; sin periodo, solo `mensaje` («No hay periodo de inscripción…»). */
@JsonClass(generateAdapter = true)
data class ProyeccionInscripcionDto(
    val periodo: PeriodoDeInscripcionDto? = null,
    val mensaje: String? = null,
    val plan: PlanDeInscripcionDto? = null,
    val cita: CitaDto? = null,
    val ventana: VentanaDto = VentanaDto(),
    val bajasAbiertas: Boolean = false,
    val bloqueos: List<BloqueoDto> = emptyList(),
    val inscritas: List<MateriaInscritaDto> = emptyList(),
    val creditos: Int = 0,
    val poliza: PolizaEstimadaDto = PolizaEstimadaDto(),
    val materias: List<MateriaParaInscribirDto> = emptyList(),
)

@JsonClass(generateAdapter = true)
data class PolizaDto(val totalCentavos: Long = 0)

@JsonClass(generateAdapter = true)
data class ResultadoInscripcionDto(val poliza: PolizaDto? = null)

private fun List<BloqueDeSeccionDto>.aDominio() = map { BloqueDeSeccion(it.dia, it.inicio, it.fin) }

fun ProyeccionInscripcionDto.aDominio(): MiInscripcion {
    val p = periodo ?: return MiInscripcion.SinPeriodo(mensaje ?: "Por ahora no hay periodo de inscripción.")
    return MiInscripcion.ConPeriodo(
        ProyeccionDeInscripcion(
            periodo = p.nombre,
            inscripcionCierra = p.inscripcionCierra,
            altasBajasCierra = p.altasBajasCierra,
            creditosMax = p.creditosMax,
            plan = plan?.let { "${it.nombre} (${it.clave})" },
            citaAbre = cita?.abre,
            ventanaAbierta = ventana.abierta,
            mensajeVentana = ventana.mensaje,
            bajasAbiertas = bajasAbiertas,
            bloqueos = bloqueos.map { BloqueoDeInscripcion(it.descripcion, it.automatico) },
            inscritas = inscritas.map { MateriaInscrita(it.cursoId, it.nombre, it.nrc, it.creditos, it.docente, it.horario.aDominio()) },
            creditos = creditos,
            precioCreditoCentavos = poliza.precioCreditoCentavos,
            estimadoCentavos = poliza.estimadoCentavos,
            materias = materias.map { m ->
                MateriaParaInscribir(
                    materiaId = m.materiaId,
                    nombre = m.nombre,
                    clave = m.clave,
                    semestre = m.semestre,
                    creditos = m.creditos,
                    obligatoria = m.obligatoria,
                    acreditada = m.acreditada,
                    prerrequisitos = m.prerrequisitos.map { PrerrequisitoDeMateria(it.nombre, it.acreditada) },
                    secciones = m.secciones.map { s ->
                        SeccionParaInscribir(
                            id = s.id,
                            nrc = s.nrc,
                            nombre = s.nombre,
                            docente = s.docente,
                            creditos = s.creditos,
                            lugares = s.lugares,
                            horario = s.horario.aDominio(),
                            inscrita = s.inscrita,
                            rechazos = s.rechazos.map { RechazoDeSeccion(it.motivo, it.mensaje) },
                        )
                    },
                )
            },
        ),
    )
}

/** De dónde sale la inscripción. Una interfaz para probar el modelo sin red. */
interface FuenteDeInscripcion {
    suspend fun ver(tenantId: String): MiInscripcion
    /** Devuelve el total de la póliza ya rehecha, si el plantel cobra por crédito. */
    suspend fun inscribir(tenantId: String, cursoId: String): Long?
    suspend fun baja(tenantId: String, cursoId: String): Long?
}

class RepositorioInscripcion(private val api: ApiInscripcion) : FuenteDeInscripcion {
    override suspend fun ver(tenantId: String): MiInscripcion = api.ver(tenantId).aDominio()
    override suspend fun inscribir(tenantId: String, cursoId: String): Long? = api.inscribir(tenantId, cursoId).poliza?.totalCentavos
    override suspend fun baja(tenantId: String, cursoId: String): Long? = api.baja(tenantId, cursoId).poliza?.totalCentavos
}
