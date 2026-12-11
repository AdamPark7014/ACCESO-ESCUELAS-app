package mx.accesoescuelas.movil.dominio

import java.text.Collator
import java.util.Locale

/**
 * Quién ha entrado hoy de los grupos del maestro, para verlo desde el teléfono (solo lectura).
 *
 * Espejo de `apps/web/app/docente/_piezas/mi-jornada.ts` (`construirPaseDocente`,
 * `ETIQUETA_ESTADO`, `sospechaDeLector`). Mismos estados, mismo orden y mismos textos que la web:
 *
 * - Un **retardo no es una falta**.
 * - Un paso **a mano** (de antes del 11-12-2026, cuando la API aún lo permitía) cuenta como asistencia, nunca como
 *   puntualidad.
 * - Una entrada del torniquete sin juzgar es «Sin clasificar», no «Presente».
 *
 * Desde el 11-12-2026 (QuillSlate «solo accesos») el maestro ya no marca presentes a mano desde la app: la API quitó
 * `POST /asistencia/manual`. La lista solo informa.
 */

enum class EstadoEnLista { FALTA, RETARDO, DESCARTADO, SIN_CLASIFICAR, SIN_ENTRADA, MARCADO_A_MANO, PRESENTE }

data class PasoDelAlumno(val alumnoId: String, val ocurrioEn: String, val sentido: String, val clasificacion: String?, val origen: String?)

data class AlumnoEnLista(
    val alumnoId: String,
    val nombre: String,
    val estado: EstadoEnLista,
)

data class GrupoDelMaestro(
    val grupoId: String,
    val nombre: String,
    /** Materias que el maestro da en el grupo. */
    val materias: List<String>,
    val alumnos: List<AlumnoEnLista>,
) {
    val presentes: Int get() = alumnos.count { it.estado != EstadoEnLista.FALTA && it.estado != EstadoEnLista.DESCARTADO }
    val descartados: Int get() = alumnos.count { it.estado == EstadoEnLista.DESCARTADO }
}

data class JornadaDelMaestro(
    val fecha: String,
    val grupos: List<GrupoDelMaestro>,
    val finDeSemana: Boolean = false,
    /** Zona del plantel (IANA). La hora de la portada se calcula con ella, no con la del teléfono. */
    val zona: String? = null,
    /**
     * La hora de cierre de entrada más temprana de los niveles del colegio, «HH:MM». Antes de ella nadie llega tarde
     * todavía: sin alarma. `null` = sin configurar (la alarma se queda como estaba).
     */
    val cierreDeEntrada: String? = null,
)

/** ¿El lector funciona? Igual que la web: un grupo «callado» no es lo mismo que cero presentes. */
sealed class Lector {
    object Normal : Lector()
    /** Ningún grupo tiene paso: día no laborable o lector apagado, no se distingue. */
    object SinSenal : Lector()
    /** Estos grupos (con alumnos) no tienen ni un paso, y el resto sí. */
    class Callados(val grupos: List<String>) : Lector()
}

object PaseDeLista {

    const val MINIMO_PARA_SOSPECHAR = 5

    private val orden = Collator.getInstance(Locale.forLanguageTag("es-MX")).apply { strength = Collator.PRIMARY }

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
            else -> EstadoEnLista.SIN_CLASIFICAR
        }
    }

    /** La lista del grupo: por estado (primero quien falta) y luego por nombre en español. */
    fun lista(
        alumnos: List<Pair<String, String>>,
        pasos: List<PasoDelAlumno>,
    ): List<AlumnoEnLista> {
        val porAlumno = pasos.groupBy { it.alumnoId }
        return alumnos.map { (id, nombre) ->
            AlumnoEnLista(id, nombre, estado(porAlumno[id].orEmpty()))
        }.sortedWith { a, b ->
            val p = a.estado.ordinal - b.estado.ordinal
            if (p != 0) p else orden.compare(a.nombre, b.nombre)
        }
    }

    fun ordenarPorNombre(nombres: List<GrupoDelMaestro>) = nombres.sortedWith { a, b -> orden.compare(a.nombre, b.nombre) }

    fun etiqueta(e: EstadoEnLista): String = when (e) {
        EstadoEnLista.FALTA -> "Sin registro"
        EstadoEnLista.RETARDO -> "Entró tarde"
        EstadoEnLista.DESCARTADO -> "Paso descartado"
        EstadoEnLista.SIN_CLASIFICAR -> "Sin clasificar"
        EstadoEnLista.SIN_ENTRADA -> "Solo salida"
        EstadoEnLista.MARCADO_A_MANO -> "Entrada a mano"
        EstadoEnLista.PRESENTE -> "Entró"
    }

    fun lector(grupos: List<GrupoDelMaestro>): Lector {
        val conAlumnos = grupos.filter { it.alumnos.size >= MINIMO_PARA_SOSPECHAR }
        val hablo = { g: GrupoDelMaestro -> g.presentes > 0 || g.descartados > 0 }
        val callados = conAlumnos.filter { !hablo(it) }
        if (callados.isEmpty()) return Lector.Normal
        if (conAlumnos.none(hablo)) return Lector.SinSenal
        return Lector.Callados(callados.map { it.grupoId })
    }
}
