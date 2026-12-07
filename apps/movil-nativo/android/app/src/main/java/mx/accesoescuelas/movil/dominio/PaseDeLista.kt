package mx.accesoescuelas.movil.dominio

import java.text.Collator
import java.util.Locale

/**
 * El pase de lista del maestro desde el teléfono.
 *
 * Espejo de `apps/web/app/docente/_piezas/mi-jornada.ts` (`construirPaseDocente`,
 * `ETIQUETA_ESTADO`, `sospechaDeLector`, `colaPorCalificar`). Mismos estados,
 * mismo orden y mismos textos que la web:
 *
 * - Un **retardo no es una falta**.
 * - Un paso **a mano** cuenta como asistencia, nunca como puntualidad.
 * - Una entrada del torniquete sin juzgar es «Sin clasificar», no «Presente».
 * - Solo se ofrece marcar a quien no tiene entrada o el lector la descartó (el
 *   servidor ya no toma un paso descartado como «ya tenía paso»).
 */

enum class EstadoEnLista { FALTA, RETARDO, DESCARTADO, SIN_CLASIFICAR, SIN_ENTRADA, MARCADO_A_MANO, PRESENTE }

data class PasoDelAlumno(val alumnoId: String, val ocurrioEn: String, val sentido: String, val clasificacion: String?, val origen: String?)

data class AlumnoEnLista(
    val alumnoId: String,
    val nombre: String,
    val estado: EstadoEnLista,
    /** Se le puede marcar presente a mano. */
    val marcable: Boolean,
    /** Su ficha médica tiene una alergia grave o un padecimiento. */
    val alertaMedica: Boolean = false,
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
    val sinPaso: List<String> get() = alumnos.filter { it.marcable }.map { it.alumnoId }
}

data class TareaPorCalificar(
    val tareaId: String,
    val titulo: String,
    val curso: String,
    val grupo: String?,
    val porCalificar: Int,
    val venceEn: String?,
)

data class JornadaDelMaestro(
    val fecha: String,
    val grupos: List<GrupoDelMaestro>,
    /** `null` = no se pudo saber (falló la consulta), que no es «nada pendiente». */
    val porCalificar: List<TareaPorCalificar>?,
    val finDeSemana: Boolean = false,
    /** Sus clases de la semana (`horario?mio=1`). `null` si no se pudo traer: la portada no inventa una clase. */
    val horario: List<BloqueHorario>? = null,
    /** Zona del plantel (IANA). La hora de la portada se calcula con ella, no con la del teléfono. */
    val zona: String? = null,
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
    const val MAX_POR_CALIFICAR = 6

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
        conAlertaMedica: Set<String> = emptySet(),
    ): List<AlumnoEnLista> {
        val porAlumno = pasos.groupBy { it.alumnoId }
        return alumnos.map { (id, nombre) ->
            val e = estado(porAlumno[id].orEmpty())
            AlumnoEnLista(id, nombre, e, e == EstadoEnLista.FALTA || e == EstadoEnLista.DESCARTADO, id in conAlertaMedica)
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

    /** Lo más atrasado primero, como la web; las que no vencen, al final. */
    fun colaPorCalificar(t: List<TareaPorCalificar>): List<TareaPorCalificar> =
        t.filter { it.porCalificar > 0 }.sortedWith(compareBy(nullsLast()) { it.venceEn })

    /** El servidor exige motivo de al menos 3 letras. */
    fun motivoValido(m: String) = m.trim().length >= 3

    fun textoResultado(creados: Int, yaTenian: Int): String {
        val a = if (creados == 1) "Entrada registrada a 1 alumno." else "Entrada registrada a $creados alumnos."
        if (yaTenian == 0) return a
        val b = if (yaTenian == 1) "1 ya tenía paso y no se duplicó." else "$yaTenian ya tenían paso y no se duplicaron."
        return "$a $b"
    }
}
