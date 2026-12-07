package mx.accesoescuelas.movil.dominio

/**
 * La inscripción en línea del universitario (bloque 5), en el teléfono. La API decide todo (cita, cupo, choque,
 * prerrequisitos, tope de créditos, bloqueos) y lo manda ya calculado en `GET /mi-aula/inscripcion`; aquí solo se
 * escribe igual que en la web (`components/universidad/vista-inscripcion.tsx`), sin recalcular reglas.
 */
data class BloqueDeSeccion(val dia: Int, val inicio: String, val fin: String)

data class RechazoDeSeccion(val motivo: String, val mensaje: String)

data class SeccionParaInscribir(
    val id: String,
    val nrc: String?,
    val nombre: String,
    val docente: String?,
    val creditos: Int,
    val lugares: Int?,
    val horario: List<BloqueDeSeccion>,
    val inscrita: Boolean,
    val rechazos: List<RechazoDeSeccion>,
)

data class PrerrequisitoDeMateria(val nombre: String, val acreditada: Boolean)

data class MateriaParaInscribir(
    val materiaId: String,
    val nombre: String,
    val clave: String?,
    val semestre: Int,
    val creditos: Int,
    val obligatoria: Boolean,
    val acreditada: Boolean,
    val prerrequisitos: List<PrerrequisitoDeMateria>,
    val secciones: List<SeccionParaInscribir>,
)

data class MateriaInscrita(
    val cursoId: String,
    val nombre: String,
    val nrc: String?,
    val creditos: Int,
    val docente: String?,
    val horario: List<BloqueDeSeccion>,
)

data class BloqueoDeInscripcion(val descripcion: String, val automatico: Boolean)

data class ProyeccionDeInscripcion(
    val periodo: String,
    val inscripcionCierra: String,
    val altasBajasCierra: String,
    val creditosMax: Int,
    val plan: String?,
    val citaAbre: String?,
    val ventanaAbierta: Boolean,
    val mensajeVentana: String?,
    val bajasAbiertas: Boolean,
    val bloqueos: List<BloqueoDeInscripcion>,
    val inscritas: List<MateriaInscrita>,
    val creditos: Int,
    val precioCreditoCentavos: Long,
    val estimadoCentavos: Long,
    val materias: List<MateriaParaInscribir>,
)

/** Lo que contesta la API: un periodo abierto, o el porqué de no haberlo («No hay periodo de inscripción…»). */
sealed interface MiInscripcion {
    data class ConPeriodo(val p: ProyeccionDeInscripcion) : MiInscripcion
    data class SinPeriodo(val mensaje: String) : MiInscripcion
}

object Inscripcion {
    private val DIAS = listOf("", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom")

    /** «08:05» → «8:05». 24 h sin cero inicial, como los horarios de la web. */
    fun horaSinCero(hhmm: String): String = hhmm.replace(Regex("^0(\\d)"), "$1")

    /** «Lun y Mié 8:00–9:30 · Vie 10:00–11:00». Agrupa los días que comparten horas (igual que `horarioLegible`). */
    fun horarioLegible(bloques: List<BloqueDeSeccion>): String {
        if (bloques.isEmpty()) return "Sin horario"
        val porHoras = LinkedHashMap<Pair<String, String>, MutableList<Int>>()
        for (b in bloques) porHoras.getOrPut(b.inicio to b.fin) { mutableListOf() }.add(b.dia)
        return porHoras.entries.joinToString(" · ") { (horas, dias) ->
            val nombres = dias.distinct().sorted().map { DIAS.getOrElse(it) { "Día $it" } }
            val lista = if (nombres.size > 1) nombres.dropLast(1).joinToString(", ") + " y " + nombres.last() else nombres.first()
            "$lista ${horaSinCero(horas.first)}–${horaSinCero(horas.second)}"
        }
    }

    /** «quedan 12 lugares», «queda 1 lugar», «sin lugares» o «cupo abierto». */
    fun lugares(n: Int?): String = when {
        n == null -> "cupo abierto"
        n <= 0 -> "sin lugares"
        n == 1 -> "queda 1 lugar"
        else -> "quedan $n lugares"
    }

    /** Lo que impide inscribir la sección, o null si se puede. El servidor lo vuelve a revisar al pulsar. */
    fun motivo(s: SeccionParaInscribir): String? = s.rechazos.firstOrNull()?.mensaje

    /** El prerrequisito ya se dice una vez en la materia: en cada sección solo los demás motivos. */
    fun motivoVisible(s: SeccionParaInscribir): String? = s.rechazos.firstOrNull { it.motivo != "PRERREQUISITO" }?.mensaje

    /** Se ofrece «Inscribirme» solo sin bloqueo, con la ventana abierta y sin ningún motivo en contra. */
    fun sePuede(p: ProyeccionDeInscripcion, s: SeccionParaInscribir): Boolean =
        p.ventanaAbierta && p.bloqueos.isEmpty() && !s.inscrita && motivo(s) == null

    fun faltan(m: MateriaParaInscribir): List<String> = m.prerrequisitos.filterNot { it.acreditada }.map { it.nombre }

    /** Por semestre, en orden. Las materias ya acreditadas no ocupan lugar: no hay nada que hacer con ellas. */
    fun porSemestre(materias: List<MateriaParaInscribir>): List<Pair<Int, List<MateriaParaInscribir>>> =
        materias.filterNot { it.acreditada }.groupBy { it.semestre }.toSortedMap().map { (s, l) -> s to l }

    /** La fila del horario que lleva a la inscripción: título y una línea de estado. */
    fun resumen(p: ProyeccionDeInscripcion): Pair<String, String> {
        val estado = when {
            p.bloqueos.isNotEmpty() -> if (p.bloqueos.size == 1) "Tienes un bloqueo" else "Tienes ${p.bloqueos.size} bloqueos"
            p.ventanaAbierta -> "Abierta · llevas ${p.creditos} de ${p.creditosMax} créditos"
            else -> p.mensajeVentana ?: "Todavía no puedes inscribirte"
        }
        return "Inscripción · ${p.periodo}" to estado
    }

    fun textoCreditos(p: ProyeccionDeInscripcion): String = "${p.creditos} de ${p.creditosMax} créditos"

    /** «Quedaste en Álgebra (NRC 1004). Tu costo de inscripción va en $7,600.00.» */
    fun avisoInscrita(materia: String, nrc: String?, totalCentavos: Long?): String =
        "Quedaste en $materia${nrc?.let { " (NRC $it)" } ?: ""}." +
            (totalCentavos?.let { " Tu costo de inscripción va en ${Colegiaturas.pesos(it)}." } ?: "")

    fun avisoBaja(materia: String): String = "Diste de baja $materia. Tu costo se ajusta solo."
}
