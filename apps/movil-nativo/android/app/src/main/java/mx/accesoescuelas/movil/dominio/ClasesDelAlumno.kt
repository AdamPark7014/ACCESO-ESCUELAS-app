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
    /** ARCHIVO, TEXTO, AMBOS o PAPEL: qué pidió el maestro. */
    val tipoEntrega: String,
    val enPapel: Boolean,
    /** `null` = no es cuestionario; si lo es, sus minutos (o `null` sin límite dentro). */
    val esCuestionario: Boolean,
    val minutosCuestionario: Int?,
    val intentosUsados: Int,
    val restantes: Int?,
    /** Si está devuelta: qué pidió corregir el maestro. */
    val observacion: String?,
    /** De qué curso es: con él se pide la tarea completa (instrucciones, puntos, material). */
    val cursoId: String? = null,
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
            partes += if (t.restantes == 0) "último intento" else "quedan ${t.restantes + 1} intentos"
        }
        if (t.devuelta) partes += if (t.seAcepta) "devuelta para corregir" else "devuelta; ya no se acepta"
        return partes.joinToString(" · ")
    }

    fun pideArchivo(t: TareaQueSigue) = t.tipoEntrega == "ARCHIVO" || t.tipoEntrega == "AMBOS"
    fun pideTexto(t: TareaQueSigue) = t.tipoEntrega == "TEXTO" || t.tipoEntrega == "AMBOS"

    /** Lo mismo que exige el servidor: ARCHIVO pide archivo, TEXTO pide texto, AMBOS alguno. */
    fun puedeEnviar(t: TareaQueSigue, archivos: Int, texto: String): Boolean = when (t.tipoEntrega) {
        "ARCHIVO" -> archivos > 0
        "TEXTO" -> texto.isNotBlank()
        else -> archivos > 0 || texto.isNotBlank()
    }

    /** Lo que acepta el servidor (por firma); se revisa antes de leer el archivo. */
    val EXTENSIONES = setOf(
        "pdf", "jpg", "jpeg", "png", "webp", "heic", "heif", "gif", "mp3", "m4a", "ogg", "wav",
        "mp4", "mov", "webm", "docx", "xlsx", "pptx",
    )
    const val TEXTO_TIPOS = "PDF, foto, audio, video, Word, Excel o PowerPoint"

    fun extensionAceptada(nombre: String): Boolean =
        nombre.substringAfterLast('.', "").lowercase() in EXTENSIONES

    /** La tarea del botón principal: la primera con algo que hacer aquí (un cuestionario no). */
    fun principal(p: List<TareaQueSigue>): String? =
        p.firstOrNull { accion(it) != null && !it.esCuestionario }?.tareaId

    /** Promedio general: el de las materias con nota, a un decimal. */
    fun promedioGeneral(p: List<PromedioMateria>): Double? {
        val con = p.mapNotNull { it.total }
        if (con.isEmpty()) return null
        return Math.round(con.average() * 10) / 10.0
    }
}
