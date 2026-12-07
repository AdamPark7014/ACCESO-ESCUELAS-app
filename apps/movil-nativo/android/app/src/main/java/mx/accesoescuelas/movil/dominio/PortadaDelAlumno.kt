package mx.accesoescuelas.movil.dominio

import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit

/**
 * «Hoy» del alumno (boceto aprobado por Adam el 06-12-2026,
 * `docs/bocetos/app-portada-alumno.png`): su clase de ahora o la siguiente, lo
 * que tiene que entregar ordenado por fecha y sus calificaciones nuevas. En fin
 * de semana: lo del primer día de clases, la semana, su promedio y cómo va en
 * cada materia. Sale de `mi-aula/lo-que-sigue`, `mi-aula/promedios` y `horario`,
 * que ya existían. Puro. Espejo en iOS: `Dominio/PortadaDelAlumno.swift`.
 */
data class PromedioDeMateria(val curso: String, val promedio: Double)

object PortadaDelAlumno {
    const val PRIMERAS_POR_ENTREGAR = 3
    const val NOTAS_NUEVAS = 3

    /** Lo que tiene que entregar, lo más urgente primero (el servidor ya lo manda así). */
    fun porEntregar(c: ClasesDelAlumno?): List<TareaQueSigue>? = PortadaDeLaFamilia.porEntregar(c)

    /** La pastilla de la tarea: «Atrasada», «Hoy», «Mañana», «Jue», «14 dic». */
    fun pastilla(t: TareaQueSigue, hoy: LocalDate, zona: ZoneId): String {
        if (t.grupo == GrupoTarea.VENCIDA) return "Atrasada"
        val dia = PortadaDeLaFamilia.diaEnZona(t.venceEn, zona) ?: return "Sin fecha"
        val n = ChronoUnit.DAYS.between(hoy, dia)
        return when {
            n <= 0 -> "Hoy"
            n == 1L -> "Mañana"
            n < 7 -> PortadaDeLaFamilia.diaCorto(dia)
            else -> PortadaDeLaFamilia.fechaCorta(dia)
        }
    }

    /** Debajo del título, cuándo vence: «hoy 23:59», «mañana 8:00», «jueves», «el 15 dic» o «venció el 3 dic». */
    fun cuandoVence(t: TareaQueSigue, hoy: LocalDate, zona: ZoneId): String? {
        val dia = PortadaDeLaFamilia.diaEnZona(t.venceEn, zona) ?: return null
        if (t.grupo == GrupoTarea.VENCIDA) return "venció el ${PortadaDeLaFamilia.fechaCorta(dia)}"
        val hora = t.venceEn?.takeIf { it.length > 10 && it[10] == 'T' }?.let { iso ->
            runCatching { Instant.parse(iso).atZone(zona).toLocalTime() }.getOrNull()
        }?.let { "%d:%02d".format(it.hour, it.minute) }
        val n = ChronoUnit.DAYS.between(hoy, dia)
        return when {
            n <= 0 -> listOfNotNull("hoy", hora).joinToString(" ")
            n == 1L -> listOfNotNull("mañana", hora).joinToString(" ")
            n < 7 -> NOMBRES[dia.dayOfWeek.value - 1].lowercase()
            else -> "el ${PortadaDeLaFamilia.fechaCorta(dia)}"
        }
    }

    private val NOMBRES = listOf("Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo")

    /** ¿Pide atención ya? (atrasada o de hoy). Se marca con el color de Notas, no con rojo. */
    fun urgente(t: TareaQueSigue): Boolean = t.grupo == GrupoTarea.VENCIDA || t.grupo == GrupoTarea.HOY

    /** El siguiente día con clases a partir de mañana (el lunes, visto desde el sábado). */
    fun primerDiaDeClases(hoy: LocalDate): LocalDate {
        var d = hoy.plusDays(1)
        while (d.dayOfWeek == DayOfWeek.SATURDAY || d.dayOfWeek == DayOfWeek.SUNDAY) d = d.plusDays(1)
        return d
    }

    /** Lo que vence de hoy a ese día (sin lo atrasado: eso va en su propia lista). */
    fun paraElDia(c: ClasesDelAlumno?, dia: LocalDate, zona: ZoneId): List<TareaQueSigue>? = porEntregar(c)?.filter {
        it.grupo != GrupoTarea.VENCIDA && PortadaDeLaFamilia.diaEnZona(it.venceEn, zona)?.let { d -> !d.isAfter(dia) } == true
    }

    /** Lo que ya venció pero el maestro todavía acepta. */
    fun atrasadas(c: ClasesDelAlumno?): List<TareaQueSigue>? = porEntregar(c)?.filter { it.grupo == GrupoTarea.VENCIDA }

    /** Cuántos colores de materia hay (`ColoresDeMateria` en Tema.kt y Tema.swift). */
    const val COLORES_DE_MATERIA = 8

    /**
     * El color de identidad de la materia, el mismo en Hoy, Clases y Notas y en
     * las dos apps: suma de las unidades UTF-16 del nombre, módulo 8.
     */
    fun indiceDeMateria(curso: String): Int = curso.sumOf { it.code } % COLORES_DE_MATERIA

    /** Lo que vence de hoy a siete días. */
    fun enLaSemana(c: ClasesDelAlumno?, hoy: LocalDate, zona: ZoneId): Int? = porEntregar(c)?.count {
        val d = PortadaDeLaFamilia.diaEnZona(it.venceEn, zona)
        d != null && !d.isBefore(hoy) && !d.isAfter(hoy.plusDays(7))
    }

    /** Cómo va por materia, de la más baja a la más alta: arriba, dónde echarle ganas. */
    fun comoVas(c: ClasesDelAlumno?): List<PromedioDeMateria>? =
        c?.promedios?.mapNotNull { p -> p.total?.let { PromedioDeMateria(p.curso, it) } }?.sortedBy { it.promedio }

    /** «Lunes 7»: el título de la sección del fin de semana. */
    fun nombreDelDia(dia: LocalDate): String {
        return "${NOMBRES[dia.dayOfWeek.value - 1]} ${dia.dayOfMonth}"
    }

    /** La línea de debajo de la clase: maestro y aula, o cuántas tiene ese día. */
    fun detalleDeClase(c: ClaseClave, horario: List<BloqueHorario>): String {
        val partes = mutableListOf<String>()
        c.bloque.docentes.firstOrNull()?.let { partes += it }
        if (!c.ahora) {
            val ese = horario.count { it.dia == c.fecha.dayOfWeek.value }
            partes += if (ese <= 1) "tu única clase de ese día" else if (c.enDias == 0) "$ese clases hoy" else "la primera de $ese clases"
        }
        return partes.joinToString(" · ")
    }
}
