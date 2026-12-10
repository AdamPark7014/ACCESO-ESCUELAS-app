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
    fun horaSinCero(hhmm: String): String = Horas.sinCero(hhmm)

    /** «Lun y Mié 8:00–9:30 · Vie 10:00–11:00». Agrupa los días que comparten horas (igual que `horarioLegible`). */
    fun horarioLegible(bloques: List<BloqueDeSeccion>): String {
        if (bloques.isEmpty()) return "Sin horario"
        val porHoras = LinkedHashMap<Pair<String, String>, MutableList<Int>>()
        for (b in bloques) porHoras.getOrPut(b.inicio to b.fin) { mutableListOf() }.add(b.dia)
        return porHoras.entries.joinToString(" · ") { (horas, dias) ->
            val nombres = dias.distinct().sorted().map { DIAS.getOrElse(it) { "Día $it" } }
            val lista = if (nombres.size > 1) nombres.dropLast(1).joinToString(", ") + " y " + nombres.last() else nombres.first()
            "$lista ${Horas.rango(horas.first, horas.second)}"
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

    /** ¿El motivo visible es un choque de horario? Lleva otro ícono que «lleno» o «tope»: se distingue sin color. */
    fun esChoque(s: SeccionParaInscribir): Boolean = s.rechazos.firstOrNull { it.motivo != "PRERREQUISITO" }?.motivo == "CHOQUE"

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

    /** «12 dic 2026» → «12 dic»: en el renglón de la ventana el año sobra. */
    private fun diaYMes(iso: String): String = Colegiaturas.fechaCorta(iso).replace(Regex(" \\d{4}$"), "")

    /**
     * El estado de la inscripción en un solo renglón, arriba de todo: «Abierta hasta el 12 dic · bajas al 17 dic», o
     * por qué todavía no (rediseño aprobado por Adam, 09-12-2026: «el aviso en una sola línea»).
     */
    fun lineaDeVentana(p: ProyeccionDeInscripcion): String =
        if (p.ventanaAbierta) "Abierta hasta el ${diaYMes(p.inscripcionCierra)} · bajas al ${diaYMes(p.altasBajasCierra)}"
        else p.mensajeVentana ?: "Todavía no puedes inscribirte"

    /** «Cálculo I y Álgebra · 14 créditos»: lo que se lee con «Mis materias inscritas» plegado. */
    fun resumenInscritas(p: ProyeccionDeInscripcion): String {
        val nombres = p.inscritas.map { it.nombre }
        val lista = if (nombres.size > 1) nombres.dropLast(1).joinToString(", ") + " y " + nombres.last() else nombres.firstOrNull().orEmpty()
        return "$lista · ${p.creditos} créditos"
    }

    /**
     * El único botón lleno de la pantalla: la primera sección que se puede tomar, en el orden del plan (semestre y
     * materia). Las demás llevan botón tonal (capataz, 07-12-2026: «un solo botón lleno por pantalla»).
     */
    fun sugerida(p: ProyeccionDeInscripcion): String? =
        porSemestre(p.materias).asSequence().flatMap { it.second.asSequence() }.flatMap { it.secciones.asSequence() }
            .firstOrNull { sePuede(p, it) }?.id

    /**
     * Si la sección choca de horario, otra sección de la misma materia que sí se puede tomar; si no, null. Se ofrece una
     * sola vez por materia (en la primera sección que choca), para no repetir el mismo botón.
     */
    fun alternativa(p: ProyeccionDeInscripcion, m: MateriaParaInscribir, s: SeccionParaInscribir): SeccionParaInscribir? {
        val chocan = m.secciones.filter { c -> c.rechazos.any { it.motivo == "CHOQUE" } }
        if (chocan.firstOrNull()?.id != s.id) return null
        return m.secciones.firstOrNull { it.id != s.id && sePuede(p, it) }
    }

    /**
     * «Arriba está la NRC 1006 (Mar y Jue 8:00–9:30), que sí cabe en tu semana.» La alternativa siempre va arriba,
     * con su botón (`seccionesVisibles` pone primero las que se pueden tomar): aquí solo se dice cuál es, sin otro botón.
     */
    fun textoAlternativa(otra: SeccionParaInscribir): String =
        "Sí cabe " + (otra.nrc?.let { "la NRC $it" } ?: otra.nombre) + " (${horarioLegible(otra.horario)})."

    /** «Deshacer» solo si volver a inscribirse se puede: inscripción abierta y sin bloqueos. */
    fun sePuedeDeshacer(p: ProyeccionDeInscripcion?): Boolean = p != null && p.ventanaAbierta && p.bloqueos.isEmpty()

    /**
     * En una materia ya inscrita solo se enseña la sección propia: las otras dirían todas «Ya llevas esta materia». Si
     * no, primero las que se pueden tomar (con su botón) y después las que chocan o están llenas, con su porqué.
     */
    fun seccionesVisibles(p: ProyeccionDeInscripcion, m: MateriaParaInscribir): List<SeccionParaInscribir> =
        m.secciones.filter { it.inscrita }.ifEmpty { m.secciones.sortedBy { if (sePuede(p, it)) 0 else 1 } }

    /** El costo estimado tras soltar la materia: resta sus créditos al precio por crédito; la API lo recalcula. */
    fun estimadoTrasBaja(p: ProyeccionDeInscripcion, m: MateriaInscrita): Long =
        (p.estimadoCentavos - m.creditos * p.precioCreditoCentavos).coerceAtLeast(0)

    /**
     * Antes de confirmar la baja, las cifras: créditos y costo estimado, de antes y de después. El costo nuevo resta solo
     * los créditos de la materia al precio por crédito; la API lo vuelve a calcular al soltarla.
     */
    fun textoBaja(p: ProyeccionDeInscripcion, m: MateriaInscrita): String {
        val despues = estimadoTrasBaja(p, m)
        val costo = if (p.precioCreditoCentavos > 0) {
            " y tu costo estimado baja de ${Colegiaturas.pesos(p.estimadoCentavos)} a ${Colegiaturas.pesos(despues)}"
        } else ""
        return "Pasas de ${p.creditos} a ${(p.creditos - m.creditos).coerceAtLeast(0)} créditos$costo. Si la sección se " +
            "llena, puede que ya no vuelvas a entrar."
    }

    /**
     * «Ya llevas Álgebra · 14 de 20 créditos»: cabe en un renglón del aviso (la NRC ya se ve en la tarjeta). El costo
     * está en la barra de abajo.
     */
    fun avisoInscrita(materia: String, p: ProyeccionDeInscripcion?): String =
        "Ya llevas $materia" + (p?.let { " · ${textoCreditos(it)}" } ?: "")

    /**
     * «Baja de Álgebra · 8 de 20 créditos». Los créditos salen de la proyección ya rehecha. Corto para que quepa en un
     * renglón junto a «Deshacer» (capataz, 09-12-2026).
     */
    fun avisoBaja(materia: String, p: ProyeccionDeInscripcion?): String =
        "Baja de $materia" + (p?.let { " · ${textoCreditos(it)}" } ?: "")

    /** Tras «Deshacer»: «Volvió Álgebra · 14 de 20 créditos» (no suena a inscripción nueva y cabe en un renglón). */
    fun avisoDeshecho(materia: String, p: ProyeccionDeInscripcion?): String =
        "Volvió $materia" + (p?.let { " · ${textoCreditos(it)}" } ?: "")
}

/** Lo que hace falta para volver a inscribir una sección recién soltada («Deshacer»). */
data class DeshacerBaja(val cursoId: String, val materia: String, val nrc: String?)

/** Aviso de una sola vez; tras una baja trae «Deshacer». */
data class AvisoDeInscripcion(val texto: String, val deshacer: DeshacerBaja? = null)
