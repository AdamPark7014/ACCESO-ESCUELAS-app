package mx.accesoescuelas.movil.dominio

import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.temporal.ChronoUnit

/**
 * Lo que el maestro ve al abrir «Mi jornada» (boceto aprobado por Adam el
 * 06-12-2026, `docs/bocetos/app-mi-jornada-maestro.png`): su clase de ahora o
 * la siguiente, cuánto le falta calificar, qué vence en la semana, quién no ha
 * entrado y, en fin de semana, cómo viene su semana. Puro: la hora llega de
 * fuera, ya en la zona del colegio. Espejo en iOS: `Dominio/PortadaDelMaestro.swift`.
 */
data class ClaseClave(
    val bloque: BloqueHorario,
    /** Está pasando en este momento. */
    val ahora: Boolean,
    /** Días desde hoy (0 = hoy, 3 = el lunes visto desde el viernes…). */
    val enDias: Int,
    val fecha: LocalDate,
)

data class DiaDeSemana(
    val fecha: LocalDate,
    val clases: Int,
    val primera: String?,
    val grupos: List<String>,
    /** Tareas con entregas sin calificar cuyo plazo cae ese día. */
    val vencen: List<TareaPorCalificar>,
)

object PortadaDelMaestro {
    /** Igual que la web (`DIAS_DE_VENCIMIENTO`): lo que vence en los próximos 7 días. */
    const val DIAS_DE_VENCIMIENTO = 7
    const val PRIMERAS_POR_CALIFICAR = 3

    private val NOMBRES_DIA = listOf("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")
    private val MESES = listOf(
        "enero", "febrero", "marzo", "abril", "mayo", "junio",
        "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    )

    private fun hora(h: String): LocalTime? = runCatching { LocalTime.parse(if (h.length == 4) "0$h" else h) }.getOrNull()

    /**
     * La clase que importa ahora: la que está pasando; si no, la siguiente de
     * hoy; si ya no quedan, la primera del siguiente día con clases (hasta una
     * semana adelante). `null` si el maestro no tiene horario.
     */
    fun claseClave(bloques: List<BloqueHorario>, ahora: LocalDateTime): ClaseClave? {
        if (bloques.isEmpty()) return null
        val hoy = ahora.toLocalDate()
        val t = ahora.toLocalTime()
        for (d in 0..7) {
            val fecha = hoy.plusDays(d.toLong())
            val delDia = Horario.delDia(bloques, fecha.dayOfWeek.value)
            for (b in delDia) {
                val ini = hora(b.inicio) ?: continue
                val fin = hora(b.fin) ?: ini
                if (d == 0) {
                    if (!t.isBefore(ini) && t.isBefore(fin)) return ClaseClave(b, true, 0, fecha)
                    if (t.isBefore(ini)) return ClaseClave(b, false, 0, fecha)
                } else {
                    return ClaseClave(b, false, d, fecha)
                }
            }
        }
        return null
    }

    /**
     * Antes de su primera clase de hoy todavía no se espera a nadie: ni aviso
     * del lector ni «Sin registro» en rojo (capataz, 07-12-2026). Sin clases
     * hoy o sin horario, `false`: se queda como estaba.
     */
    fun jornadaSinEmpezar(bloques: List<BloqueHorario>?, ahora: LocalDateTime): Boolean {
        val primera = bloques
            ?.let { Horario.delDia(it, ahora.dayOfWeek.value) }
            ?.mapNotNull { hora(it.inicio) }
            ?.minOrNull() ?: return false
        return ahora.toLocalTime().isBefore(primera)
    }

    /**
     * El pase de lista empieza por el grupo de la clase de hoy que enseña la
     * tarjeta de arriba: la tarjeta dice «Pasar lista» y abajo debe estar ese
     * grupo, no el primero del abecedario (capataz, 07-12-2026). Los demás,
     * en el orden en que llegan.
     */
    fun gruposEnOrden(grupos: List<GrupoDelMaestro>, clave: ClaseClave?): List<GrupoDelMaestro> {
        val nombre = clave?.takeIf { it.enDias == 0 }?.bloque?.grupo ?: return grupos
        return grupos.sortedBy { if (it.nombre == nombre) 0 else 1 }
    }

    /** Los grupos de la bandeja «Calificar», sin repetir y en orden: los filtros de arriba. */
    fun gruposDeLaCola(cola: List<TareaPorCalificar>): List<String> =
        cola.mapNotNull { it.grupo?.takeIf(String::isNotBlank) }.distinct().sorted()

    /** La bandeja de un solo grupo; `null` = todos. */
    fun colaDelGrupo(cola: List<TareaPorCalificar>, grupo: String?): List<TareaPorCalificar> =
        if (grupo == null) cola else cola.filter { it.grupo == grupo }

    /** «Ahora · hasta 9:50», «Hoy · 11:00», «Mañana · 7:30», «Lunes 8 · 7:30». */
    fun cuando(c: ClaseClave): String {
        val ini = c.bloque.inicio.removePrefix("0")
        val fin = c.bloque.fin.removePrefix("0")
        return when {
            c.ahora -> "Ahora · hasta $fin"
            c.enDias == 0 -> "Hoy · $ini"
            c.enDias == 1 -> "Mañana · $ini"
            else -> "${NOMBRES_DIA[c.fecha.dayOfWeek.value - 1].replaceFirstChar { it.uppercase() }} ${c.fecha.dayOfMonth} · $ini"
        }
    }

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

    /** Entregas por calificar en total (la suma, no el número de tareas). `null` si no se pudo saber. */
    fun totalPorCalificar(cola: List<TareaPorCalificar>?): Int? = cola?.sumOf { it.porCalificar }

    /** Tareas cuyo plazo cae de hoy a 7 días; lo vencido ya está arriba en «por calificar». */
    fun vencenPronto(cola: List<TareaPorCalificar>?, hoy: LocalDate): List<TareaPorCalificar>? =
        cola?.filter { t ->
            val d = t.venceEn?.take(10)?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: return@filter false
            val dias = ChronoUnit.DAYS.between(hoy, d)
            dias in 0..DIAS_DE_VENCIMIENTO
        }?.sortedBy { it.venceEn }

    /** Alumnos de sus grupos sin paso hoy. En fin de semana no se espera a nadie: 0. */
    fun sinEntrar(j: JornadaDelMaestro): Int =
        if (j.finDeSemana) 0 else j.grupos.sumOf { g -> g.alumnos.count { it.estado == EstadoEnLista.FALTA } }

    /** Alumnos del grupo de la clase clave y cuántos entraron hoy (solo si es hoy). */
    fun entradaDelGrupo(j: JornadaDelMaestro, c: ClaseClave): Pair<Int, Int>? {
        if (c.enDias != 0 || j.finDeSemana) return null
        val g = j.grupos.firstOrNull { it.nombre == c.bloque.grupo } ?: return null
        return g.presentes to g.alumnos.size
    }

    /**
     * La semana que viene día por día (lunes a viernes; sábado o domingo solo
     * si hay clases), para la portada del fin de semana. «Semana que viene» es
     * la que empieza el siguiente lunes.
     */
    fun proximaSemana(bloques: List<BloqueHorario>, cola: List<TareaPorCalificar>?, hoy: LocalDate): List<DiaDeSemana> {
        val lunes = hoy.plusDays((8 - hoy.dayOfWeek.value).toLong())
        return Horario.diasVisibles(bloques).map { dia ->
            val fecha = lunes.plusDays((dia - 1).toLong())
            val delDia = Horario.delDia(bloques, dia)
            DiaDeSemana(
                fecha = fecha,
                clases = delDia.size,
                primera = delDia.firstOrNull()?.inicio?.removePrefix("0"),
                grupos = delDia.map { it.grupo }.distinct(),
                vencen = cola.orEmpty().filter { it.venceEn?.take(10) == fecha.toString() },
            )
        }.filter { it.clases > 0 || it.vencen.isNotEmpty() }
    }

    /** «4 clases · 2.° A y 2.° B». */
    fun resumenDelDia(d: DiaDeSemana): String {
        val clases = when (d.clases) { 0 -> "Sin clases"; 1 -> "1 clase"; else -> "${d.clases} clases" }
        if (d.grupos.isEmpty()) return clases
        val grupos = if (d.grupos.size <= 2) d.grupos.joinToString(" y ") else "${d.grupos.size} grupos"
        return "$clases · $grupos"
    }

    /** Abreviatura del día para la columna: «Lun», «Mar»… */
    fun diaCorto(d: LocalDate): String = NOMBRES_DIA[d.dayOfWeek.value - 1].take(3).replaceFirstChar { it.uppercase() }

    /** «cerró ayer», «cierra hoy», «vence el jueves», «venció hace 5 días». */
    fun plazo(venceEn: String?, hoy: LocalDate): String? {
        val d = venceEn?.take(10)?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: return null
        val dias = ChronoUnit.DAYS.between(hoy, d)
        return when {
            dias < -1 -> "cerró hace ${-dias} días"
            dias == -1L -> "cerró ayer"
            dias == 0L -> "cierra hoy"
            dias == 1L -> "cierra mañana"
            dias < 7 -> "cierra el ${NOMBRES_DIA[d.dayOfWeek.value - 1]}"
            else -> "cierra el ${d.dayOfMonth} de ${MESES[d.monthValue - 1]}"
        }
    }
}
