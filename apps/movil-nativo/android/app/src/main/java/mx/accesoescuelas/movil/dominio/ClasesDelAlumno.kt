package mx.accesoescuelas.movil.dominio

/**
 * «Mis clases» del alumno con cuenta propia. Espejo de `apps/web/app/mi-aula`.
 *
 * Lo que el alumno viene a resolver, en este orden: qué me toca, cómo me fue y
 * cómo voy. La regla (vencimiento, si se acepta, intentos) es del servidor.
 */

enum class GrupoTarea { VENCIDA, HOY, PRONTO, SIN_FECHA }

data class TareaQueSigue(
    val tareaId: String,
    val titulo: String,
    val curso: String,
    val venceEn: String?,
    val grupo: GrupoTarea,
    val seAcepta: Boolean,
    val aceptaHasta: String?,
    val devuelta: Boolean,
    val enPapel: Boolean,
    /** `null` = no es cuestionario; si lo es, sus minutos (o `null` sin límite dentro). */
    val esCuestionario: Boolean,
    val minutosCuestionario: Int?,
    val intentosUsados: Int,
    val restantes: Int?,
    /** Si está devuelta: qué pidió corregir el maestro. */
    val observacion: String?,
)

data class CalificacionNueva(
    val tareaId: String,
    val titulo: String,
    val curso: String,
    val calificacion: Double,
    val observacion: String?,
)

data class PromedioMateria(val curso: String, val total: Double?)

data class ClasesDelAlumno(
    /** Lo pendiente: lo atrasado que aún se acepta, hoy, pronto, sin fecha, y al final lo cerrado. */
    val pendientes: List<TareaQueSigue>,
    val recientes: List<CalificacionNueva>,
    val periodo: String?,
    val promedios: List<PromedioMateria>,
)

object MisClases {

    /** El botón de cada tarea, o `null` si no hay nada que hacer en la app. */
    fun accion(t: TareaQueSigue): String? = when {
        t.enPapel || !t.seAcepta -> null
        t.esCuestionario -> "Contestar"
        t.devuelta -> "Corregir"
        t.grupo == GrupoTarea.VENCIDA -> "Entregar tarde"
        else -> "Entregar"
    }

    /** La línea de debajo del título: materia, cuándo y lo que hay que saber. */
    fun detalle(t: TareaQueSigue, fecha: (String) -> String): String {
        val partes = mutableListOf(t.curso)
        when (t.grupo) {
            GrupoTarea.VENCIDA -> partes += when {
                t.seAcepta && t.aceptaHasta != null -> "venció; se acepta hasta el ${fecha(t.aceptaHasta)}"
                t.seAcepta -> "venció; todavía se acepta"
                else -> "venció; ya no se acepta"
            }
            GrupoTarea.HOY -> partes += "vence hoy"
            GrupoTarea.PRONTO -> t.venceEn?.let { partes += "vence el ${fecha(it)}" }
            GrupoTarea.SIN_FECHA -> partes += "sin fecha"
        }
        if (t.esCuestionario) {
            partes += t.minutosCuestionario?.let { "cuestionario de $it min" } ?: "cuestionario"
        }
        if (t.enPapel) partes += "se entrega en clase"
        if (t.seAcepta && t.restantes != null && t.intentosUsados > 0) {
            partes += if (t.restantes == 0) "último intento" else "te quedan ${t.restantes + 1} intentos"
        }
        if (t.devuelta) partes += if (t.seAcepta) "te la devolvieron para corregir" else "devuelta; ya no se acepta"
        return partes.joinToString(" · ")
    }

    /** Promedio general: el de las materias con nota, a un decimal. */
    fun promedioGeneral(p: List<PromedioMateria>): Double? {
        val con = p.mapNotNull { it.total }
        if (con.isEmpty()) return null
        return Math.round(con.average() * 10) / 10.0
    }
}
