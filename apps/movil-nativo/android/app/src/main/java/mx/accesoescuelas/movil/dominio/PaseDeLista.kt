package mx.accesoescuelas.movil.dominio

/**
 * El pase de lista del maestro desde el teléfono.
 *
 * Espejo de `apps/web/app/docente/_piezas/mi-jornada.ts` (`construirPaseDocente`).
 * Las trampas son las mismas que en la web y en el portal de la familia:
 *
 * - Un **retardo no es una falta**.
 * - Un paso **a mano** cuenta como asistencia, nunca como puntualidad.
 * - Solo se ofrece marcar a quien **no tiene entrada** (o tiene una que el
 *   lector descartó): marcar encima de un paso del torniquete lo duplicaría.
 */

enum class EstadoEnLista { FALTA, SIN_ENTRADA, DESCARTADO, RETARDO, PRESENTE, MARCADO_A_MANO }

data class PasoDelAlumno(val alumnoId: String, val ocurrioEn: String, val sentido: String, val clasificacion: String?, val origen: String?)

data class AlumnoEnLista(
    val alumnoId: String,
    val nombre: String,
    val estado: EstadoEnLista,
    /** Se le puede marcar presente a mano. */
    val marcable: Boolean,
)

data class GrupoDelMaestro(
    val grupoId: String,
    val nombre: String,
    /** Materias que el maestro da en el grupo. */
    val materias: List<String>,
    val alumnos: List<AlumnoEnLista>,
) {
    val presentes: Int get() = alumnos.count { it.estado != EstadoEnLista.FALTA && it.estado != EstadoEnLista.DESCARTADO }
}

data class TareaPorCalificar(val tareaId: String, val titulo: String, val curso: String, val grupo: String?, val porCalificar: Int)

data class JornadaDelMaestro(
    val fecha: String,
    val grupos: List<GrupoDelMaestro>,
    val porCalificar: List<TareaPorCalificar>,
)

object PaseDeLista {

    private val ORDEN = listOf(
        EstadoEnLista.FALTA, EstadoEnLista.DESCARTADO, EstadoEnLista.SIN_ENTRADA,
        EstadoEnLista.RETARDO, EstadoEnLista.MARCADO_A_MANO, EstadoEnLista.PRESENTE,
    )

    fun estado(pasos: List<PasoDelAlumno>): EstadoEnLista {
        if (pasos.isEmpty()) return EstadoEnLista.FALTA
        val entradas = pasos.filter { it.sentido == "ENTRADA" }.sortedBy { it.ocurrioEn }
        val entrada = entradas.firstOrNull { it.clasificacion != "NINGUNA" } ?: entradas.firstOrNull()
            ?: return EstadoEnLista.SIN_ENTRADA
        // El origen manda sobre la clasificación: un manual llega sin clasificar.
        if ((entrada.origen ?: "TORNIQUETE") != "TORNIQUETE") return EstadoEnLista.MARCADO_A_MANO
        return when (entrada.clasificacion) {
            "RETARDO" -> EstadoEnLista.RETARDO
            "ENTRADA" -> EstadoEnLista.PRESENTE
            "NINGUNA" -> EstadoEnLista.DESCARTADO
            else -> EstadoEnLista.PRESENTE
        }
    }

    /** La lista del grupo: primero quien falta, luego por nombre. */
    fun lista(alumnos: List<Pair<String, String>>, pasos: List<PasoDelAlumno>): List<AlumnoEnLista> {
        val porAlumno = pasos.groupBy { it.alumnoId }
        return alumnos.map { (id, nombre) ->
            val e = estado(porAlumno[id].orEmpty())
            AlumnoEnLista(id, nombre, e, e == EstadoEnLista.FALTA || e == EstadoEnLista.DESCARTADO)
        }.sortedWith(compareBy<AlumnoEnLista>({ ORDEN.indexOf(it.estado) }, { it.nombre }))
    }

    fun etiqueta(e: EstadoEnLista): String = when (e) {
        EstadoEnLista.FALTA -> "Sin paso hoy"
        EstadoEnLista.SIN_ENTRADA -> "Solo salida"
        EstadoEnLista.DESCARTADO -> "El lector lo descartó"
        EstadoEnLista.RETARDO -> "Retardo"
        EstadoEnLista.PRESENTE -> "Presente"
        EstadoEnLista.MARCADO_A_MANO -> "Marcado a mano"
    }

    /** El servidor exige motivo de al menos 3 letras. */
    fun motivoValido(m: String) = m.trim().length >= 3
}
