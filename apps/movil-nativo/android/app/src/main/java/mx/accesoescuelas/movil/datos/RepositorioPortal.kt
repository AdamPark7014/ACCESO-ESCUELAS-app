package mx.accesoescuelas.movil.datos

import mx.accesoescuelas.movil.dominio.Calificar
import mx.accesoescuelas.movil.dominio.CalificacionGuardada
import mx.accesoescuelas.movil.dominio.DestinoDeNota
import mx.accesoescuelas.movil.dominio.AvisoDelPortal
import mx.accesoescuelas.movil.dominio.BoletaPropia
import mx.accesoescuelas.movil.dominio.ClasesDelAlumno
import mx.accesoescuelas.movil.dominio.AcumuladoDelHijo
import mx.accesoescuelas.movil.dominio.ResumenDelHijo
import mx.accesoescuelas.movil.dominio.MisCalificaciones
import mx.accesoescuelas.movil.dominio.EntregasParaCalificar
import mx.accesoescuelas.movil.dominio.FilaParaCalificar
import mx.accesoescuelas.movil.dominio.PorGuardar
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import mx.accesoescuelas.movil.dominio.CuentaDeLaFamilia
import mx.accesoescuelas.movil.dominio.GrupoDelMaestro
import mx.accesoescuelas.movil.dominio.JornadaDelMaestro
import mx.accesoescuelas.movil.dominio.PaseDeLista
import mx.accesoescuelas.movil.dominio.PasoDelAlumno
import mx.accesoescuelas.movil.dominio.TareaPorCalificar
import mx.accesoescuelas.movil.dominio.MarcajeDelDia
import mx.accesoescuelas.movil.dominio.RelojEscolar
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.RequestBody.Companion.toRequestBody
import mx.accesoescuelas.movil.dominio.AlergiaDelHijo
import mx.accesoescuelas.movil.dominio.ContactoDeEmergencia
import mx.accesoescuelas.movil.dominio.BloqueHorario
import mx.accesoescuelas.movil.dominio.FichaDelHijo
import mx.accesoescuelas.movil.dominio.ReporteDelHijo
import mx.accesoescuelas.movil.dominio.MedicamentoDelHijo
import java.time.Instant
import mx.accesoescuelas.movil.dominio.ComentarioDeTarea
import mx.accesoescuelas.movil.dominio.Comunicados
import mx.accesoescuelas.movil.dominio.DetalleDeTarea
import mx.accesoescuelas.movil.dominio.MaterialDeTarea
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

    /** Lo escolar de cada hijo para la portada: lo que sigue, promedios y días sin entrada. Cada parte falla sola. */
    suspend fun resumenDeLosHijos(tenantId: String, hijos: List<HijoConSuDia>): Map<String, ResumenDelHijo>
    suspend fun fichaMedica(tenantId: String, alumnoId: String): FichaDelHijo
    suspend fun horario(tenantId: String, mio: Boolean): List<BloqueHorario>
    suspend fun reportes(tenantId: String): List<ReporteDelHijo>
    suspend fun enterado(tenantId: String, id: String)
    suspend fun cuentaDeLaFamilia(tenantId: String): CuentaDeLaFamilia
    /** Crea la sesión de cobro; la app abre la dirección en el navegador. */
    suspend fun pagar(tenantId: String, cargoIds: List<String>, medio: String): InicioDePago
    /** `PAGADO`, `PENDIENTE`, `CANCELADO`, `FALLIDO`… */
    suspend fun estadoDePago(tenantId: String, pagoId: String): String
    /** Lo que sigue, calificaciones nuevas y promedios del alumno con cuenta propia. */
    suspend fun clasesDelAlumno(tenantId: String): ClasesDelAlumno
    /** «Mis calificaciones»: cada tarea del periodo con lo publicado y el promedio en vivo (A-03). */
    suspend fun calificacionesDelAlumno(tenantId: String): MisCalificaciones
    /** «Mis avisos»: los de la cuenta del alumno, no los de su familia (A-01). */
    suspend fun avisosDelAlumno(tenantId: String): List<AvisoDelPortal>
    suspend fun marcarAvisoLeido(tenantId: String, avisoId: String)
    /** «Mi boleta»: sus boletas publicadas, de cualquier nivel (decisión del 05-12-2026 19:59 UTC). */
    suspend fun boletasDelAlumno(tenantId: String): List<BoletaPropia>
    /** Lo mismo de un hijo, para su familia: lo que sigue, calificaciones y boletas publicadas. */
    suspend fun clasesDeHijo(tenantId: String, alumnoId: String): ClasesDelAlumno
    suspend fun calificacionesDeHijo(tenantId: String, alumnoId: String): MisCalificaciones
    suspend fun boletasDeHijo(tenantId: String, alumnoId: String): List<BoletaPropia>
    /** Manda un intento; devuelve el recibo y si llegó tarde. */
    suspend fun entregar(tenantId: String, tareaId: String, archivos: List<ArchivoParaSubir>, texto: String?): ReciboDeEntrega
    /** La tarea a pantalla completa: instrucciones, puntos, material y lo hablado con el maestro. */
    suspend fun detalleDeTarea(tenantId: String, cursoId: String?, tareaId: String): DetalleDeTarea
    /** Devuelve toda la conversación de esa tarea, ya con el mensaje nuevo (así contesta el servidor). */
    suspend fun escribirAlMaestro(tenantId: String, tareaId: String, cuerpo: String): List<ComentarioDeTarea>
    /** Baja el archivo de un material a la memoria temporal PRIVADA de la app. */
    suspend fun bajarMaterial(tenantId: String, material: MaterialDeTarea): java.io.File
    /** Borra el material bajado que lleva más de [edadMinima] ms sin tocarse. Igual que iOS: nada se queda para siempre. */
    suspend fun limpiarMaterial(edadMinima: Long) {}
    /** Los grupos del maestro con el pase de hoy y lo que falta calificar. */
    suspend fun jornadaDelMaestro(tenantId: String, ahora: Instant): JornadaDelMaestro
    /** Marca presentes a mano (con motivo); devuelve cuántos se crearon y cuántos ya tenían paso. */
    suspend fun marcarPresentes(tenantId: String, fecha: String, alumnoIds: List<String>, motivo: String): Pair<Int, Int>
    /** Quién entregó una tarea y quién no, con su nota, para calificar desde el teléfono. */
    suspend fun entregasDeLaTarea(tenantId: String, tareaId: String): EntregasParaCalificar
    /**
     * Pone la nota y/o la retroalimentación de un alumno. Sabe si va a la
     * entrega o al intento; devuelve lo que el servidor dejó guardado.
     */
    suspend fun calificar(tenantId: String, tareaId: String, fila: FilaParaCalificar, cambios: PorGuardar): CalificacionGuardada
}

/** Un archivo ya leído del teléfono, listo para subir. */
class ArchivoParaSubir(val nombre: String, val tipo: String, val bytes: ByteArray)

data class ReciboDeEntrega(val recibo: String, val tarde: Boolean)

data class InicioDePago(val pagoId: String, val url: String)

class RepositorioPortal(
    private val almacen: AlmacenSesion,
    private val acceso: ApiAcceso = ClienteApi.acceso,
    familia: ApiFamilia? = null,
    colegiaturas: ApiColegiaturas? = null,
    miAula: ApiMiAula? = null,
    maestro: ApiMaestro? = null,
    /** `cacheDir` de la app: ahí se baja el material para abrirlo (nunca una carpeta pública). */
    private val carpetaTemporal: java.io.File? = null,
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
    private val miAula: ApiMiAula = miAula ?: ClienteApi.miAula { almacen.token() }
    private val maestro: ApiMaestro = maestro ?: ClienteApi.maestro { almacen.token() }

    override suspend fun jornadaDelMaestro(tenantId: String, ahora: Instant): JornadaDelMaestro = coroutineScope {
        // El día es el del colegio, no el del teléfono (RelojEscolar).
        val zona = RelojEscolar.zonaOSuplente(runCatching { maestro.jornada(tenantId) }.getOrNull()?.zona)
        val fecha = RelojEscolar.fechaEscolarDeHoy(zona, ahora)
        val cursos = maestro.misCursos(tenantId).cursos
        // Si falla, `null`: no es lo mismo que «nada por calificar».
        val bandeja = async { runCatching { maestro.miBandeja(tenantId).tareas }.getOrNull() }
        // Su horario para «ahora / siguiente clase» y la semana; si falla, la portada lo dice y sigue.
        val horario = async { runCatching { horario(tenantId, mio = true) }.getOrNull() }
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
                            activos.filter { it.alertaMedica }.map { it.id }.toSet(),
                        )
                    },
                )
            }
        }.awaitAll()
        JornadaDelMaestro(
            fecha = fecha,
            grupos = PaseDeLista.ordenarPorNombre(grupos),
            porCalificar = bandeja.await()?.let { lista ->
                PaseDeLista.colaPorCalificar(
                    lista.map { TareaPorCalificar(it.id, it.titulo, it.curso, it.grupo, it.porCalificar, it.venceEn) },
                )
            },
            finDeSemana = RelojEscolar.esFinDeSemana(zona, ahora),
            horario = horario.await(),
            zona = zona.id,
        )
    }

    override suspend fun entregasDeLaTarea(tenantId: String, tareaId: String): EntregasParaCalificar = coroutineScope {
        // La zona del colegio decide qué día fue «entregó el 3 de dic»; si falla, la de respaldo.
        val zona = async { runCatching { maestro.jornada(tenantId) }.getOrNull()?.zona }
        val r = maestro.entregasDeTarea(tenantId, tareaId)
        EntregasParaCalificar(
            tareaId = r.tareaId,
            titulo = r.titulo,
            curso = r.curso.nombre,
            grupo = r.curso.grupo?.nombre,
            venceEn = r.venceEn,
            conRubrica = r.rubrica != null,
            zona = RelojEscolar.zonaOSuplente(zona.await()),
            filas = r.filas.map {
                FilaParaCalificar(
                    alumnoId = it.alumnoId,
                    nombre = it.nombre,
                    enElGrupo = it.enElGrupo,
                    entregaId = it.entregaId,
                    entrego = it.entrego,
                    enviadaEn = it.enviadaEn,
                    fueraDePlazo = it.fueraDePlazo == true,
                    calificacion = it.calificacion,
                    calificacionBorrador = it.calificacionBorrador,
                    observacion = it.observacion,
                    observacionBorrador = it.observacionBorrador,
                    conIntentos = it.conIntentos,
                    devuelta = it.devuelta,
                )
            },
        )
    }

    override suspend fun calificar(
        tenantId: String,
        tareaId: String,
        fila: FilaParaCalificar,
        cambios: PorGuardar,
    ): CalificacionGuardada {
        val cuerpo = PeticionCalificacion(cambios.calificacion, cambios.observacion)
        val g = when (Calificar.destino(fila)) {
            DestinoDeNota.ULTIMO_INTENTO -> {
                val intentos = maestro.intentosDelAlumno(tenantId, tareaId, fila.alumnoId).intentos
                val ultimo = Calificar.ultimoIntento(intentos.map { it.id to it.numero })
                    ?: error("Sin intentos para ${fila.alumnoId}")
                maestro.calificarIntento(tenantId, ultimo, cuerpo)
            }
            DestinoDeNota.ENTREGA ->
                maestro.calificarEntrega(tenantId, tareaId, requireNotNull(fila.entregaId), cuerpo)
            DestinoDeNota.NINGUNO -> error("Sin entrega para ${fila.alumnoId}")
        }
        return CalificacionGuardada(g.calificacion, g.calificacionBorrador, g.observacion, g.observacionBorrador)
    }

    override suspend fun marcarPresentes(tenantId: String, fecha: String, alumnoIds: List<String>, motivo: String): Pair<Int, Int> {
        val r = maestro.paseManual(tenantId, PeticionPaseManual(alumnoIds, fecha, "ENTRADA", motivo.trim()))
        return r.creados to r.yaTenianPaso.size
    }

    override suspend fun entregar(
        tenantId: String,
        tareaId: String,
        archivos: List<ArchivoParaSubir>,
        texto: String?,
    ): ReciboDeEntrega {
        val partes = archivos.map { a ->
            okhttp3.MultipartBody.Part.createFormData(
                "archivos",
                a.nombre,
                a.bytes.toRequestBody(a.tipo.toMediaTypeOrNull()),
            )
        }
        val cuerpoTexto = texto?.takeIf { it.isNotBlank() }?.let {
            it.toRequestBody("text/plain; charset=utf-8".toMediaTypeOrNull())
        }
        val r = miAula.entregar(tenantId, tareaId, partes, cuerpoTexto)
        return ReciboDeEntrega(r.recibo, r.tarde)
    }

    override suspend fun detalleDeTarea(tenantId: String, cursoId: String?, tareaId: String): DetalleDeTarea = coroutineScope {
        // Lo hablado puede fallar sin tumbar las instrucciones, y al revés no: sin curso no hay tarea que enseñar.
        val privados = async { runCatching { miAula.privados(tenantId, tareaId) } }
        val curso = cursoId?.let { miAula.cursoDeTarea(tenantId, it) }
        val tarea = curso?.tareas?.firstOrNull { it.id == tareaId }
        val titular = curso?.docentes?.firstOrNull { it.hasta == null && it.papel == "TITULAR" } ?: curso?.docentes?.firstOrNull { it.hasta == null }
        DetalleDeTarea(
            tareaId = tareaId,
            docente = titular?.usuario?.nombre,
            descripcion = tarea?.descripcion?.trim()?.takeIf { it.isNotEmpty() },
            puntos = tarea?.puntos,
            intentosMax = tarea?.intentosMax,
            materiales = curso?.materiales.orEmpty()
                .filter { it.tareaId == null || it.tareaId == tareaId }
                .map { MaterialDeTarea(it.id, it.titulo.ifBlank { it.nombreArchivo ?: "Material" }, it.url, it.nombreArchivo, it.tipoArchivo, it.bytes, it.tareaId == tareaId) },
            comentarios = privados.await().getOrDefault(emptyList()).map { it.aComentario() },
            comentariosFallaron = privados.await().isFailure,
        )
    }

    override suspend fun escribirAlMaestro(tenantId: String, tareaId: String, cuerpo: String): List<ComentarioDeTarea> =
        miAula.escribirPrivado(tenantId, tareaId, PeticionPrivado(cuerpo)).map { it.aComentario() }

    private fun PrivadoDto.aComentario() = ComentarioDeTarea(
        id = id,
        autor = if (autor?.rol == "ALUMNO") "Tú" else autor?.nombre ?: "Tu maestro",
        cuerpo = cuerpo,
        creadoEn = creadoEn,
        mio = autor?.rol == "ALUMNO",
    )

    override suspend fun bajarMaterial(tenantId: String, material: MaterialDeTarea): java.io.File =
        kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
            val raiz = java.io.File(carpetaTemporal ?: error("Sin carpeta temporal"), "adjuntos").apply { mkdirs() }
            borrarMaterialViejo(raiz, UNA_HORA)
            val carpeta = java.io.File(raiz, "material_" + material.id.filter { it.isLetterOrDigit() || it == '-' || it == '_' }.take(64)).apply { mkdirs() }
            carpeta.setLastModified(System.currentTimeMillis())
            val destino = java.io.File(carpeta, Comunicados.nombreDeArchivoSeguro(material.nombreArchivo ?: material.titulo, material.tipoArchivo ?: ""))
            if (destino.isFile && material.bytes != null && destino.length() == material.bytes) return@withContext destino
            val parcial = java.io.File(carpeta, destino.name + ".parte")
            try {
                miAula.archivoDeMaterial(tenantId, material.id).use { cuerpo ->
                    cuerpo.byteStream().use { e -> parcial.outputStream().use { s -> e.copyTo(s) } }
                }
                if (!parcial.renameTo(destino)) throw java.io.IOException("No se pudo guardar el archivo.")
            } finally {
                if (parcial.exists()) parcial.delete()
            }
            destino
        }

    override suspend fun limpiarMaterial(edadMinima: Long) {
        val base = carpetaTemporal ?: return
        kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { borrarMaterialViejo(java.io.File(base, "adjuntos"), edadMinima) }
    }

    /**
     * Solo las carpetas `material_*` (los adjuntos de comunicados tienen su propio ciclo). Se mira la fecha de la carpeta, que
     * se renueva al abrir, para no borrar algo que el visor de otra app todavía está leyendo.
     */
    private fun borrarMaterialViejo(raiz: java.io.File, edadMinima: Long) {
        val limite = System.currentTimeMillis() - edadMinima
        raiz.listFiles { f -> f.isDirectory && f.name.startsWith("material_") && f.lastModified() < limite }
            ?.forEach { runCatching { it.deleteRecursively() } }
    }

    override suspend fun clasesDelAlumno(tenantId: String): ClasesDelAlumno {
        // Los promedios pueden fallar sin tumbar lo urgente (lo que sigue).
        val sigue = miAula.loQueSigue(tenantId)
        val promedios = runCatching { miAula.promedios(tenantId) }.getOrNull()
        return sigue.aDominio(promedios)
    }

    override suspend fun calificacionesDelAlumno(tenantId: String): MisCalificaciones =
        miAula.calificaciones(tenantId).aDominio()

    override suspend fun avisosDelAlumno(tenantId: String): List<AvisoDelPortal> =
        miAula.avisos(tenantId).map { it.aDominio() }

    override suspend fun boletasDelAlumno(tenantId: String): List<BoletaPropia> =
        miAula.boletas(tenantId).map { it.aDominio() }

    override suspend fun clasesDeHijo(tenantId: String, alumnoId: String): ClasesDelAlumno {
        val sigue = miAula.loQueSigueDeHijo(tenantId, alumnoId)
        val promedios = runCatching { miAula.promediosDeHijo(tenantId, alumnoId) }.getOrNull()
        return sigue.aDominio(promedios)
    }

    override suspend fun calificacionesDeHijo(tenantId: String, alumnoId: String): MisCalificaciones =
        miAula.calificacionesDeHijo(tenantId, alumnoId).aDominio()

    override suspend fun boletasDeHijo(tenantId: String, alumnoId: String): List<BoletaPropia> =
        miAula.boletasDeHijo(tenantId, alumnoId).map { it.aDominio() }

    override suspend fun marcarAvisoLeido(tenantId: String, avisoId: String) {
        miAula.marcarAvisoLeido(tenantId, avisoId)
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
    override suspend fun horario(tenantId: String, mio: Boolean): List<BloqueHorario> =
        familia.horario(tenantId, if (mio) "1" else null).map {
            BloqueHorario(it.id, it.dia, it.inicio, it.fin, it.aula, it.curso.nombre, it.grupo?.nombre ?: "", it.docentes, cursoId = it.curso.id)
        }

    override suspend fun reportes(tenantId: String): List<ReporteDelHijo> =
        familia.incidencias(tenantId).map { it.aReporte() }

    override suspend fun enterado(tenantId: String, id: String) {
        familia.enterado(tenantId, id)
    }

    private fun IncidenciaDto.aReporte() = ReporteDelHijo(
        id = id, alumno = alumno.nombre, tipo = tipo, gravedad = gravedad, ocurrioEn = ocurrioEn,
        descripcion = descripcion, medidas = medidas, estado = estado, cierre = cierre, enterado = enteradoEn != null,
    )

    override suspend fun fichaMedica(tenantId: String, alumnoId: String): FichaDelHijo {
        val f = familia.fichaMedica(tenantId, alumnoId)
        return FichaDelHijo(
            alumnoId = f.alumnoId,
            tipoSangre = f.tipoSangre,
            alergias = f.alergias.map { AlergiaDelHijo(it.sustancia, it.reaccion, it.gravedad) },
            padecimientos = f.padecimientos,
            medicamentos = f.medicamentos.map { MedicamentoDelHijo(it.nombre, it.dosis, it.horario) },
            indicaciones = f.indicaciones,
            contactos = f.contactos.map { ContactoDeEmergencia(it.nombre, it.parentesco, it.telefono, it.puedeRecoger) },
            seguroAseguradora = f.seguroAseguradora,
            seguroPoliza = f.seguroPoliza,
            medicoNombre = f.medicoNombre,
            medicoTelefono = f.medicoTelefono,
            actualizadaEn = f.actualizadaEn,
        )
    }

    override suspend fun resumenDeLosHijos(tenantId: String, hijos: List<HijoConSuDia>): Map<String, ResumenDelHijo> =
        coroutineScope {
            val acumulado = async { runCatching { familia.acumulado(tenantId) }.getOrNull() }
            // En universidad el alumno decide quién ve sus datos: ni se pregunta.
            val clases = hijos.filter { it.nivel != "UNIVERSIDAD" }
                .map { h -> h.alumnoId to async { runCatching { clasesDeHijo(tenantId, h.alumnoId) }.getOrNull() } }
            val porAlumno = acumulado.await()?.associateBy { it.alumnoId }.orEmpty()
            val clasesPorAlumno = clases.associate { (id, d) -> id to d.await() }
            hijos.associate { h ->
                h.alumnoId to ResumenDelHijo(
                    clases = clasesPorAlumno[h.alumnoId],
                    acumulado = porAlumno[h.alumnoId]?.let {
                        AcumuladoDelHijo(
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
                    },
                )
            }
        }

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

private const val UNA_HORA = 60 * 60 * 1000L
