package mx.accesoescuelas.movil.dominio

import java.text.Collator
import java.util.Locale

/**
 * Quién ha entrado hoy de los grupos del maestro, para verlo desde el teléfono, y marcar presente a mano a quien el
 * lector no vio.
 *
 * Espejo de `apps/web/app/docente/_piezas/mi-jornada.ts` (`construirPaseDocente`,
 * `ETIQUETA_ESTADO`, `sospechaDeLector`). Mismos estados, mismo orden y mismos textos que la web:
 *
 * - Un **retardo no es una falta**.
 * - Un paso **a mano** (el pase de lista del maestro) cuenta como asistencia, nunca como puntualidad.
 * - Una entrada del torniquete sin juzgar es «Sin clasificar», no «Presente».
 *
 * El pase a mano (`POST /asistencia/manual`, vuelve el 11-12-2026): una sola escritura, con confirmación, motivo
 * obligatorio, autor y origen MANUAL; avisa a la familia de que el niño entró (nunca como falta) y no cuenta como
 * puntualidad de torniquete. Espejo en iOS: `Dominio/PaseDeLista.swift`.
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

/** Lo que contestó el servidor al marcar presente a mano: cuántos se crearon, cuántos ya tenían paso y a cuántas familias se avisó. */
data class ResultadoDelPase(val creados: Int, val yaTenian: Int, val familiasAvisadas: Int)

object PaseDeLista {

    const val MINIMO_PARA_SOSPECHAR = 5

    /** Letras mínimas del motivo: el servidor exige 3 y la pantalla no debe ir más floja. */
    const val MINIMO_MOTIVO = 3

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

    /**
     * ¿Se le ofrece «Marcar presente»? A quien no tiene ningún paso y a quien el lector descartó: ahí el sistema no
     * sabe si vino y el maestro sí. Quien ya tiene entrada (del torniquete o a mano) no se vuelve a marcar.
     */
    fun sePuedeMarcar(e: EstadoEnLista): Boolean = e == EstadoEnLista.FALTA || e == EstadoEnLista.DESCARTADO

    fun motivoValido(motivo: String): Boolean = motivo.trim().length >= MINIMO_MOTIVO

    /** Lo que se le dice al maestro cuando el servidor contestó. Honesto si no se avisó o si ya tenía registro. */
    fun textoDeResultado(nombre: String, r: ResultadoDelPase): String = when {
        r.creados == 0 && r.yaTenian > 0 -> "$nombre ya tenía registro de hoy: no se duplicó."
        r.creados == 0 -> "No se registró a $nombre."
        r.familiasAvisadas > 0 -> "$nombre quedó presente. Se avisó a su familia."
        else -> "$nombre quedó presente."
    }
}
