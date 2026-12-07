package mx.accesoescuelas.movil.datos

import com.squareup.moshi.JsonClass
import mx.accesoescuelas.movil.dominio.AlumnoDelPaseDeClase
import mx.accesoescuelas.movil.dominio.EstadoClase
import mx.accesoescuelas.movil.dominio.EstadoEnPuerta
import mx.accesoescuelas.movil.dominio.PaseDeClase
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.PUT
import retrofit2.http.Path

/**
 * Pase por clase (`horario.controller.ts`): el mismo que toma la web desde el horario.
 * Con «pase en un toque» (Tanda 1) la respuesta trae lo que dijo la puerta.
 */
interface ApiPaseDeClase {
    @GET("tenants/{tenantId}/cursos/{cursoId}/pase/{fecha}")
    suspend fun pase(
        @Path("tenantId") tenantId: String,
        @Path("cursoId") cursoId: String,
        @Path("fecha") fecha: String,
    ): PaseDeClaseDto

    @PUT("tenants/{tenantId}/cursos/{cursoId}/pase/{fecha}")
    suspend fun guardar(
        @Path("tenantId") tenantId: String,
        @Path("cursoId") cursoId: String,
        @Path("fecha") fecha: String,
        @Body cuerpo: PeticionPaseDeClase,
    ): PaseDeClaseDto
}

@JsonClass(generateAdapter = true)
data class PaseDeClaseDto(
    val curso: NombreDto,
    val fecha: String,
    val enHorario: Boolean = false,
    val tomado: Boolean = false,
    val conPuerta: Boolean = false,
    val alumnos: List<AlumnoDelPaseDto> = emptyList(),
)

@JsonClass(generateAdapter = true)
data class AlumnoDelPaseDto(
    val id: String,
    val nombre: String,
    val estado: String? = null,
    val puerta: String? = null,
    val horaEntrada: String? = null,
    val horaSalida: String? = null,
    val sugerido: String? = null,
)

@JsonClass(generateAdapter = true)
data class MarcaDePaseDto(val alumnoId: String, val estado: String)

@JsonClass(generateAdapter = true)
data class PeticionPaseDeClase(val marcas: List<MarcaDePaseDto>)

fun PaseDeClaseDto.aDominio(): PaseDeClase = PaseDeClase(
    cursoId = curso.id,
    curso = curso.nombre,
    fecha = fecha,
    enHorario = enHorario,
    tomado = tomado,
    conPuerta = conPuerta,
    alumnos = alumnos.map {
        AlumnoDelPaseDeClase(
            id = it.id,
            nombre = it.nombre,
            estado = EstadoClase.de(it.estado),
            puerta = EstadoEnPuerta.de(it.puerta),
            horaEntrada = it.horaEntrada,
            horaSalida = it.horaSalida,
            // La puerta solo propone presente o falta; cualquier otra cosa se ignora.
            sugerido = EstadoClase.de(it.sugerido)?.takeIf { s -> s == EstadoClase.PRESENTE || s == EstadoClase.FALTA },
        )
    },
)

/** De dónde sale el pase por clase. Una interfaz para probar el modelo sin red. */
interface FuenteDePaseDeClase {
    suspend fun pase(tenantId: String, cursoId: String, fecha: String): PaseDeClase
    suspend fun guardar(tenantId: String, cursoId: String, fecha: String, marcas: List<Pair<String, EstadoClase>>): PaseDeClase
}

class RepositorioPaseDeClase(private val api: ApiPaseDeClase) : FuenteDePaseDeClase {
    override suspend fun pase(tenantId: String, cursoId: String, fecha: String): PaseDeClase =
        api.pase(tenantId, cursoId, fecha).aDominio()

    override suspend fun guardar(tenantId: String, cursoId: String, fecha: String, marcas: List<Pair<String, EstadoClase>>): PaseDeClase =
        api.guardar(tenantId, cursoId, fecha, PeticionPaseDeClase(marcas.map { (id, e) -> MarcaDePaseDto(id, e.name) })).aDominio()
}
