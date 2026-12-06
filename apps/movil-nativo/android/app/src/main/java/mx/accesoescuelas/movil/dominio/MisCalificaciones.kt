package mx.accesoescuelas.movil.dominio

/**
 * «Mis calificaciones» del alumno con cuenta propia (A-03). Espejo de
 * `apps/web/app/mi-aula/calificaciones` y de `app/mi-aula/_piezas/calificaciones.ts`.
 *
 * Cada tarea del periodo con lo que el maestro YA publicó y el promedio al día de cada materia. La cuenta
 * es del servidor (la misma del libro del maestro y de «Mis clases»): aquí no se recalcula nada. La nota y el
 * comentario en borrador no salen de la API, así que esta pantalla no los puede enseñar.
 *
 * Es el promedio **en vivo**, no la calificación de la boleta: la boleta la captura el maestro por periodo y
 * puede ser otra cifra (A-08).
 */

enum class EstadoDeTarea {
    CALIFICADA, POR_CALIFICAR, DEVUELTA, EXENTA, SIN_ENTREGAR, CON_PRORROGA, PENDIENTE;

    companion object {
        /** Un estado que esta versión de la app no conoce se trata como pendiente, sin tumbar la pantalla. */
        fun de(clave: String): EstadoDeTarea = runCatching { valueOf(clave) }.getOrDefault(PENDIENTE)
    }
}

data class TareaConNota(
    val tareaId: String,
    val titulo: String,
    val categoria: String?,
    val venceEn: String?,
    val puntos: Double?,
    val estado: EstadoDeTarea,
    /** Solo la publicada; nunca el borrador. */
    val calificacion: Double?,
    val observacion: String?,
)

data class MateriaConNotas(
    val cursoId: String,
    val curso: String,
    /** Promedio en vivo de la materia; `null` = todavía no hay nada que contar. */
    val total: Double?,
    val tareas: List<TareaConNota>,
)

data class MisCalificaciones(
    val periodo: String?,
    val materias: List<MateriaConNotas>,
)

object Notas {

    /** Cómo se llama cada estado en el chip. Los mismos textos que la web. */
    fun etiqueta(e: EstadoDeTarea): String = when (e) {
        EstadoDeTarea.CALIFICADA -> "Calificada"
        EstadoDeTarea.POR_CALIFICAR -> "Entregada · por calificar"
        EstadoDeTarea.DEVUELTA -> "Devuelta para corregir"
        EstadoDeTarea.EXENTA -> "Exenta"
        EstadoDeTarea.SIN_ENTREGAR -> "Sin entregar · cuenta 0"
        EstadoDeTarea.CON_PRORROGA -> "Con prórroga"
        EstadoDeTarea.PENDIENTE -> "Pendiente"
    }

    /** ¿Pide atención? (devuelta o sin entregar): el chip va en tono de aviso. */
    fun pideAtencion(e: EstadoDeTarea): Boolean =
        e == EstadoDeTarea.DEVUELTA || e == EstadoDeTarea.SIN_ENTREGAR

    /** El promedio de las materias que ya tienen nota, a un decimal; `null` si ninguna. Igual que «Mis clases». */
    fun promedioGeneral(materias: List<MateriaConNotas>): Double? {
        val con = materias.mapNotNull { it.total }
        if (con.isEmpty()) return null
        return Math.round(con.average() * 10) / 10.0
    }

    /** Cuántas tareas hay en cada estado, de todas las materias. */
    fun contar(materias: List<MateriaConNotas>): Map<EstadoDeTarea, Int> {
        val cuenta = EstadoDeTarea.values().associateWith { 0 }.toMutableMap()
        for (m in materias) for (t in m.tareas) cuenta[t.estado] = (cuenta[t.estado] ?: 0) + 1
        return cuenta
    }

    /** Lo que aún espera la calificación del maestro: entregadas y devueltas. */
    fun porCalificar(c: Map<EstadoDeTarea, Int>): Int =
        (c[EstadoDeTarea.POR_CALIFICAR] ?: 0) + (c[EstadoDeTarea.DEVUELTA] ?: 0)
}

/**
 * «Mis avisos» del alumno: los de SU cuenta (tarea nueva, calificación, comentario, boleta), no los de la
 * familia. Es la misma fila que ve el tutor (`AvisoDelPortal`), así que se reutiliza.
 */
object MisAvisos {

    fun sinLeer(avisos: List<AvisoDelPortal>): Int = avisos.count { it.leidaEn == null }

    /** Los más nuevos arriba, con los sin leer antes que los leídos. */
    fun ordenados(avisos: List<AvisoDelPortal>): List<AvisoDelPortal> =
        avisos.sortedWith(
            compareBy<AvisoDelPortal> { it.leidaEn != null }.thenByDescending { it.creadoEn },
        )

    /** El aviso `id` queda leído en `ahora`; los demás no cambian. Uno ya leído conserva su hora. */
    fun marcado(a: AvisoDelPortal, id: String, ahora: String): AvisoDelPortal =
        if (a.id == id && a.leidaEn == null) a.copy(leidaEn = ahora) else a

    /**
     * A dónde lleva un aviso: lo de tareas, a «Clases»; lo de calificaciones, a «Notas»; la boleta, a «Notas»
     * con la boleta abierta (la abre todo nivel desde el 05-12-2026).
     */
    fun destino(a: AvisoDelPortal): DestinoDeAviso? = when (a.destinoTipo) {
        "TAREA" -> DestinoDeAviso.CLASES
        "CALIFICACION" -> DestinoDeAviso.NOTAS
        "BOLETA" -> DestinoDeAviso.BOLETA
        else -> null
    }
}

enum class DestinoDeAviso { CLASES, NOTAS, BOLETA }
