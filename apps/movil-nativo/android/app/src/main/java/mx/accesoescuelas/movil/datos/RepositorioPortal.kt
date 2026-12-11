package mx.accesoescuelas.movil.datos

import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import mx.accesoescuelas.movil.dominio.AcumuladoDelHijo
import mx.accesoescuelas.movil.dominio.CuentaDeLaFamilia
import mx.accesoescuelas.movil.dominio.GrupoDelMaestro
import mx.accesoescuelas.movil.dominio.JornadaDelMaestro
import mx.accesoescuelas.movil.dominio.MarcajeDelDia
import mx.accesoescuelas.movil.dominio.PaseDeLista
import mx.accesoescuelas.movil.dominio.PasoDelAlumno
import mx.accesoescuelas.movil.dominio.PortadaDelMaestro
import mx.accesoescuelas.movil.dominio.RelojEscolar
import java.time.Instant
import java.time.ZoneId

/** Un hijo con lo que hoy se sabe de él. */
data class HijoConSuDia(
    val alumnoId: String,
    val nombre: String,
    val grupo: String?,
    val nivel: String,
    val marcajes: List<MarcajeDelDia>,
    /** Hora de cierre de entrada de SU nivel, «HH:MM». `null` = sin configurar. */
    val cierre: String?,
)

/** Lo que la pantalla necesita para pintar el día entero. */
data class DiaDeLaFamilia(
    val zona: ZoneId,
    val hijos: List<HijoConSuDia>,
)

/**
 * De dónde salen los datos del portal.
 *
 * Se inyecta por constructor —no se construye desde `getApplication()`— para
 * que el modelo de vista se pueda probar sin levantar Android. En NEXARA los
 * repositorios se crean dentro del ViewModel y el resultado son 94 000 líneas
 * sin una sola prueba de estado; aquí se paga la ceremonia de una interfaz a
 * cambio de poder probar la decisión.
 */
/** Lo que contesta el servidor al correo y la contraseña. */
sealed interface ResultadoDeEntrada {
    data class Entro(val sesion: Sesion) : ResultadoDeEntrada

    /** La cuenta tiene verificación en dos pasos: falta el código de la aplicación (o uno de respaldo). */
    data class PideCodigo(val desafio: String) : ResultadoDeEntrada

    /**
     * El colegio exige la verificación en dos pasos a esta cuenta y todavía no la activa. Con esa sesión el servidor
     * contesta 403 a todo salvo al alta, así que no se guarda: el alta se hace una vez desde la web.
     */
    data object ActivarEnLaWeb : ResultadoDeEntrada
}

interface FuenteDelPortal {
    suspend fun entrar(correo: String, contrasena: String): ResultadoDeEntrada

    /** Canjea el desafío con el código de la aplicación o, si `esRespaldo`, con un código de respaldo. */
    suspend fun segundoPaso(desafio: String, codigo: String, esRespaldo: Boolean): Sesion

    /** Pide el enlace para crear una contraseña nueva (`POST /auth/recuperar`). */
    suspend fun recuperar(correo: String)
    suspend fun diaDeLaFamilia(tenantId: String, ahora: Instant): DiaDeLaFamilia

    /** Los días sin entrada del periodo de cada hijo (`familia/acumulado`). Vacío si no se pudo saber: nunca ceros inventados. */
    suspend fun acumuladoDeLosHijos(tenantId: String): Map<String, AcumuladoDelHijo>
    suspend fun cuentaDeLaFamilia(tenantId: String): CuentaDeLaFamilia
    /** Crea la sesión de cobro; la app abre la dirección en el navegador. */
    suspend fun pagar(tenantId: String, cargoIds: List<String>, medio: String): InicioDePago
    /** `PAGADO`, `PENDIENTE`, `CANCELADO`, `FALLIDO`… */
    suspend fun estadoDePago(tenantId: String, pagoId: String): String
    /** Los grupos del maestro con quién ha entrado hoy (solo lectura). */
    suspend fun jornadaDelMaestro(tenantId: String, ahora: Instant): JornadaDelMaestro
}

data class InicioDePago(val pagoId: String, val url: String)

class RepositorioPortal(
    private val almacen: AlmacenSesion,
    private val acceso: ApiAcceso = ClienteApi.acceso,
    familia: ApiFamilia? = null,
    colegiaturas: ApiColegiaturas? = null,
    maestro: ApiMaestro? = null,
) : FuenteDelPortal {

    /* El cliente autenticado se arma aquí y no en el valor por omisión del
       parámetro, porque necesita leer del almacén y el almacén llega por
       constructor. `{ almacen.token() }` es una lambda: se evalúa en cada
       petición, así que después de renovar o de cambiar de cuenta manda el
       token nuevo. Pasarle `almacen.token()` —el valor— habría congelado el
       primero para toda la vida del proceso. */
    private val familia: ApiFamilia = familia ?: ClienteApi.familia { almacen.token() }
    private val colegiaturas: ApiColegiaturas =
        colegiaturas ?: ClienteApi.colegiaturas { almacen.token() }
    private val maestro: ApiMaestro = maestro ?: ClienteApi.maestro { almacen.token() }

    override suspend fun jornadaDelMaestro(tenantId: String, ahora: Instant): JornadaDelMaestro = coroutineScope {
        // El día es el del colegio, no el del teléfono (RelojEscolar).
        val jornada = runCatching { maestro.jornada(tenantId) }.getOrNull()
        val zona = RelojEscolar.zonaOSuplente(jornada?.zona)
        val fecha = RelojEscolar.fechaEscolarDeHoy(zona, ahora)
        val cursos = maestro.misCursos(tenantId).cursos
        // Una petición por grupo, no por alumno.
        val grupos = cursos.groupBy { it.grupoId }.map { (gid, cs) ->
            async {
                val roster = async { maestro.roster(tenantId, gid) }
                val pasos = async { maestro.asistencia(tenantId, fecha, gid) }
                GrupoDelMaestro(
                    grupoId = gid,
                    nombre = cs.first().grupo?.nombre ?: "Sin grupo",
                    materias = cs.map { it.materia?.nombre ?: it.nombre }.distinct(),
                    alumnos = roster.await().filter { it.activo }.let { activos ->
                        PaseDeLista.lista(
                            activos.map { it.id to it.persona.nombre },
                            pasos.await().map { PasoDelAlumno(it.alumnoId, it.ocurrioEn, it.sentido, it.clasificacion, it.origen) },
                        )
                    },
                )
            }
        }.awaitAll()
        JornadaDelMaestro(
            fecha = fecha,
            grupos = PaseDeLista.ordenarPorNombre(grupos),
            finDeSemana = RelojEscolar.esFinDeSemana(zona, ahora),
            zona = zona.id,
            cierreDeEntrada = PortadaDelMaestro.cierreMasTemprano(jornada?.niveles.orEmpty().mapNotNull { it.entradaHasta }),
        )
    }

    override suspend fun acumuladoDeLosHijos(tenantId: String): Map<String, AcumuladoDelHijo> =
        runCatching { familia.acumulado(tenantId) }.getOrNull().orEmpty().associate {
            it.alumnoId to AcumuladoDelHijo(
                alumnoId = it.alumnoId,
                nombre = it.nombre,
                nivel = it.nivel,
                grupoId = it.grupoId,
                grupoNombre = it.grupoNombre,
                periodoNombre = it.periodo.nombre,
                periodoClave = it.periodo.clave,
                diasHabiles = it.diasHabiles,
                presentes = it.presentes,
                faltas = it.faltas,
                faltasJustificadas = it.faltasJustificadas,
                retardos = it.retardos,
                faltasTipicasDelGrupo = it.faltasTipicasDelGrupo,
            )
        }

    override suspend fun cuentaDeLaFamilia(tenantId: String): CuentaDeLaFamilia =
        colegiaturas.estadoDeCuenta(tenantId).aDominio()

    override suspend fun pagar(tenantId: String, cargoIds: List<String>, medio: String): InicioDePago =
        colegiaturas.pagar(tenantId, PeticionPago(cargoIds, medio)).let { InicioDePago(it.pagoId, it.checkoutUrl) }

    override suspend fun estadoDePago(tenantId: String, pagoId: String): String =
        colegiaturas.estadoDePago(tenantId, pagoId).estado

    override suspend fun entrar(correo: String, contrasena: String): ResultadoDeEntrada {
        val r = acceso.entrar(PeticionAcceso(correo.trim().lowercase(), contrasena))
        return when (val leido = r.aResultado()) {
            is ResultadoDeEntrada.Entro -> leido.also { almacen.guardar(it.sesion) }
            is ResultadoDeEntrada.PideCodigo -> leido
            ResultadoDeEntrada.ActivarEnLaWeb -> leido
        }
    }

    override suspend fun segundoPaso(desafio: String, codigo: String, esRespaldo: Boolean): Sesion {
        val r = acceso.segundoPaso(
            if (esRespaldo) PeticionSegundoPaso(desafio, respaldo = codigo) else PeticionSegundoPaso(desafio, codigo = codigo),
        )
        val sesion = (r.aResultado() as? ResultadoDeEntrada.Entro)?.sesion
            ?: throw IllegalStateException("El servidor no devolvió la sesión después del código.")
        almacen.guardar(sesion)
        return sesion
    }

    override suspend fun recuperar(correo: String) {
        acceso.recuperar(PeticionRecuperar(correo.trim().lowercase()))
    }

    /**
     * Los hijos, su jornada y sus pasos de hoy.
     *
     * El orden importa: **primero la jornada**, porque de ahí sale la zona del
     * colegio, y sin la zona no se puede saber qué día pedir. Preguntar la
     * asistencia con el día del teléfono es el defecto que `RelojEscolar`
     * existe para evitar.
     *
     * Si la jornada falla se sigue con la zona de respaldo y sin hora de
     * cierre: la pantalla entonces nunca dirá «no llegó», que es la única
     * degradación honesta —sin hora de corte no hay forma de saber si ya es
     * tarde—.
     */
    override suspend fun diaDeLaFamilia(tenantId: String, ahora: Instant): DiaDeLaFamilia {
        val jornada = runCatching { familia.jornada(tenantId) }.getOrNull()
        val zona = RelojEscolar.zonaOSuplente(jornada?.zona)
        val cierrePorNivel = jornada?.niveles.orEmpty()
            .mapNotNull { n -> n.entradaHasta?.let { n.nivel to it } }
            .toMap()

        val hoy = RelojEscolar.fechaEscolarDeHoy(zona, ahora)
        val hijos = familia.hijos(tenantId).filter { it.activo }
        val marcajes = familia.asistenciaDelDia(tenantId, hoy)

        val porAlumno = marcajes.groupBy { it.alumnoId }

        return DiaDeLaFamilia(
            zona = zona,
            hijos = hijos.map { h ->
                HijoConSuDia(
                    alumnoId = h.id,
                    nombre = h.persona.nombre,
                    grupo = h.grupo?.nombre,
                    nivel = h.nivel,
                    marcajes = porAlumno[h.id].orEmpty().map {
                        MarcajeDelDia(
                            alumnoId = it.alumnoId,
                            ocurrioEn = it.ocurrioEn,
                            sentido = it.sentido,
                            clasificacion = it.clasificacion,
                            origen = it.origen,
                        )
                    },
                    cierre = cierrePorNivel[h.nivel],
                )
            },
        )
    }
}

/**
 * La respuesta del login, leída: sesión, o desafío del segundo paso. Una respuesta sin ninguna de las dos es un
 * servidor que no se entiende con esta versión de la app, y se dice como error, no como «contraseña mala».
 */
internal fun RespuestaAcceso.aResultado(): ResultadoDeEntrada {
    val token = accessToken
    val u = usuario
    if (debeActivar2fa == true) return ResultadoDeEntrada.ActivarEnLaWeb
    if (token != null && u != null) {
        return ResultadoDeEntrada.Entro(
            Sesion(
                token = token,
                usuarioId = u.id,
                correo = u.email,
                nombre = u.nombre,
                rol = u.rol,
                tenantId = u.tenantId,
                tutorId = u.tutorId,
            ),
        )
    }
    val d = desafio
    if (requiere2fa == true && !d.isNullOrBlank()) return ResultadoDeEntrada.PideCodigo(d)
    throw IllegalStateException("Respuesta de entrada sin sesión ni desafío.")
}

