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

    /** Alumnos de sus grupos sin paso hoy. En fin de semana no se espera a nadie: 0. */
    fun sinEntrar(j: JornadaDelMaestro): Int =
        if (j.finDeSemana) 0 else j.grupos.sumOf { g -> g.alumnos.count { it.estado == EstadoEnLista.FALTA } }

    /** Alumnos de sus grupos que ya tienen entrada hoy (cuenta lo mismo que `GrupoDelMaestro.presentes`). */
    fun entraron(j: JornadaDelMaestro): Int = j.grupos.sumOf { it.presentes }

    /** Todos los alumnos activos de sus grupos. */
    fun totalDeAlumnos(j: JornadaDelMaestro): Int = j.grupos.sumOf { it.alumnos.size }
}
