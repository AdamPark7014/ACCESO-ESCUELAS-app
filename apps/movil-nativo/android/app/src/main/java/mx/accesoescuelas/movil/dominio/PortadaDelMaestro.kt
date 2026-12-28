package mx.accesoescuelas.movil.dominio

import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime

/**
 * Lo que el maestro ve al abrir «Mi jornada»: quién de sus grupos ha entrado hoy y quién no. Puro: la hora llega de
 * fuera, ya en la zona del colegio. Espejo en iOS: `Dominio/PortadaDelMaestro.swift`.
 *
 * Desde el 11-12-2026 (QuillSlate «solo accesos») la portada ya no trae clase de ahora, calificar ni horario: la API
 * de aula, tareas y horario salió del producto.
 */
object PortadaDelMaestro {
    private val NOMBRES_DIA = listOf("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")
    private val MESES = listOf(
        "enero", "febrero", "marzo", "abril", "mayo", "junio",
        "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    )

    /** «Sábado 6 de diciembre». */
    fun fechaLarga(d: LocalDate): String =
        "${NOMBRES_DIA[d.dayOfWeek.value - 1].replaceFirstChar { it.uppercase() }} ${d.dayOfMonth} de ${MESES[d.monthValue - 1]}"

    /** Saludo por la hora del colegio; en fin de semana, «Buen fin de semana». */
    fun saludo(ahora: LocalDateTime, nombre: String?, finDeSemana: Boolean): String {
        if (finDeSemana) return "Buen fin de semana"
        val base = when (ahora.hour) {
            in 5..11 -> "Buenos días"
            in 12..18 -> "Buenas tardes"
            else -> "Buenas noches"
        }
        val pila = nombre?.trim()?.substringBefore(' ')?.takeIf { it.isNotBlank() }
        return if (pila != null) "$base, $pila" else base
    }

    /**
     * Antes de la hora de cierre de entrada del colegio todavía no se espera a nadie: ni aviso del lector ni «Sin
     * registro» en rojo. Sin hora configurada, `false`: se queda como estaba.
     */
    fun jornadaSinEmpezar(cierreDeEntrada: String?, ahora: LocalDateTime): Boolean {
        val cierre = cierreDeEntrada?.let { runCatching { LocalTime.parse(if (it.length == 4) "0$it" else it) }.getOrNull() }
            ?: return false
        return ahora.toLocalTime().isBefore(cierre)
    }

    /** La más temprana de varias horas «HH:MM» de cierre; `null` si no hay ninguna que se pueda leer. */
    fun cierreMasTemprano(horas: List<String>): String? =
        horas.mapNotNull { h -> runCatching { LocalTime.parse(if (h.length == 4) "0$h" else h) }.getOrNull()?.let { h to it } }
            .minByOrNull { it.second }?.first

    /**
     * ¿No consta que entrara? Quien no tiene paso y quien tiene uno que el lector no leyó bien. Igual que la web: si no, «4 de 6
     * entraron» y «falta 1» no sumaban y el de la lectura fallida no salía al filtrar.
     */
    fun noConstaEntrada(e: EstadoEnLista): Boolean = e == EstadoEnLista.FALTA || e == EstadoEnLista.DESCARTADO

    /** Alumnos de sus grupos que no consta que entraran hoy. En fin de semana no se espera a nadie: 0. */
    fun sinEntrar(j: JornadaDelMaestro): Int =
        if (j.finDeSemana) 0 else j.grupos.sumOf { g -> g.alumnos.count { noConstaEntrada(it.estado) } }

    /** Alumnos de sus grupos que ya tienen entrada hoy (cuenta lo mismo que `GrupoDelMaestro.presentes`). */
    fun entraron(j: JornadaDelMaestro): Int = j.grupos.sumOf { it.presentes }

    /** Todos los alumnos activos de sus grupos. */
    fun totalDeAlumnos(j: JornadaDelMaestro): Int = j.grupos.sumOf { it.alumnos.size }

    /** Alumnos de sus grupos que entraron tarde hoy. Un retardo no es una falta: cuenta aparte de [sinEntrar]. */
    fun conRetardo(j: JornadaDelMaestro): Int = j.grupos.sumOf { g -> g.alumnos.count { it.estado == EstadoEnLista.RETARDO } }

    /** Los filtros de la lista de alumnos: todos, quien no ha entrado o quien entró tarde. */
    enum class Filtro { TODOS, SIN_ENTRAR, CON_RETARDO }

    /** La lista de un grupo bajo un filtro, en el mismo orden que ya traía (primero quien falta). */
    fun filtrar(alumnos: List<AlumnoEnLista>, filtro: Filtro): List<AlumnoEnLista> = when (filtro) {
        Filtro.TODOS -> alumnos
        Filtro.SIN_ENTRAR -> alumnos.filter { noConstaEntrada(it.estado) }
        Filtro.CON_RETARDO -> alumnos.filter { it.estado == EstadoEnLista.RETARDO }
    }

    /** Qué fracción del grupo ya tiene entrada, de 0 a 1. Un grupo sin alumnos es 0, no una división entre cero. */
    fun avance(g: GrupoDelMaestro): Float = if (g.alumnos.isEmpty()) 0f else g.presentes.toFloat() / g.alumnos.size

    /**
     * La línea bajo el nombre de un grupo: «12 de 15 con entrada» y, si alguien llegó tarde, « · 2 con retardo».
     * Sin materias: eso es de lo académico y el nombre del grupo ya es único.
     */
    fun subtituloDelGrupo(g: GrupoDelMaestro): String {
        val tarde = g.alumnos.count { it.estado == EstadoEnLista.RETARDO }
        return "${g.presentes} de ${g.alumnos.size} con entrada" + if (tarde > 0) " · $tarde con retardo" else ""
    }
}
