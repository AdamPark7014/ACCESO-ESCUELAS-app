package mx.accesoescuelas.movil.dominio

import java.time.LocalDate
import java.time.ZoneId

/**
 * La tarea a pantalla completa del alumno (boceto `docs/bocetos/app-tarea-alumno`, visto bueno de Adam por tarjeta
 * el 07-12-2026). Sale de dos rutas que ya existían: `GET cursos/:id` (instrucciones, puntos, intentos, material y
 * quién da la materia) y `GET tareas/:id/privados` (lo que el alumno y su maestro se escribieron de esa tarea).
 *
 * El hilo público de la tarea ya no lo leen el alumno ni la familia (decisión de Adam, 05-12-2026, d): por eso los
 * comentarios de esta pantalla son los privados con el maestro, no «de la clase».
 */
data class DetalleDeTarea(
    val tareaId: String,
    val docente: String?,
    val descripcion: String?,
    val puntos: Double?,
    val intentosMax: Int?,
    val materiales: List<MaterialDeTarea>,
    val comentarios: List<ComentarioDeTarea>,
    /** No se pudo leer lo hablado con el maestro: la pantalla lo dice en vez de enseñar la conversación vacía. */
    val comentariosFallaron: Boolean = false,
)

data class MaterialDeTarea(
    val id: String,
    val titulo: String,
    /** Un enlace (se abre en el navegador) o `null` si es un archivo subido (se baja con la sesión). */
    val url: String?,
    val nombreArchivo: String?,
    val tipoArchivo: String?,
    val bytes: Long?,
    /** `true` si el maestro lo colgó en esta tarea; `false` si es material general del curso. */
    val deLaTarea: Boolean,
)

data class ComentarioDeTarea(val id: String, val autor: String, val cuerpo: String, val creadoEn: String, val mio: Boolean)

object TareaCompleta {
    const val MATERIALES_DEL_CURSO = 3

    /** Lo que el maestro colgó en la tarea; si no colgó nada, lo más reciente del curso (no todo el programa). */
    fun materialesAMostrar(todos: List<MaterialDeTarea>): List<MaterialDeTarea> {
        val propios = todos.filter { it.deLaTarea }
        return propios.ifEmpty { todos.take(MATERIALES_DEL_CURSO) }
    }

    /** Las pastillas de la cabecera: cuándo vence, cuánto vale y cuántos intentos le quedan. */
    fun chips(t: TareaQueSigue, d: DetalleDeTarea?, hoy: LocalDate, zona: ZoneId): List<String> = listOfNotNull(
        PortadaDelAlumno.cuandoVence(t, hoy, zona)?.let { c ->
            if (c.startsWith("venció")) c.replaceFirstChar { it.uppercase() } else "Vence $c"
        },
        d?.puntos?.let { "${numero(it)} ${if (it == 1.0) "punto" else "puntos"}" },
        intentos(t, d),
    )

    fun intentos(t: TareaQueSigue, d: DetalleDeTarea?): String? {
        val max = d?.intentosMax ?: return null
        val quedan = t.restantes ?: (max - t.intentosUsados).coerceAtLeast(0)
        return when {
            max == 1 && t.intentosUsados == 0 -> "1 intento"
            t.intentosUsados == 0 -> "$max intentos"
            quedan == 1 -> "Te queda 1 intento"
            else -> "Te quedan $quedan intentos"
        }
    }

    /**
     * El botón de la hoja dice qué se va a mandar: «Entregar 2 fotos», «Entregar 1 foto y 1 archivo»,
     * «Entregar tu respuesta». Sin nada todavía, solo «Entregar» (y apagado).
     */
    fun textoDelBoton(fotos: Int, archivos: Int, conTexto: Boolean): String {
        val partes = buildList {
            if (fotos > 0) add(if (fotos == 1) "1 foto" else "$fotos fotos")
            if (archivos > 0) add(if (archivos == 1) "1 archivo" else "$archivos archivos")
            if (conTexto) add(if (isEmpty()) "tu respuesta" else "texto")
        }
        return when (partes.size) {
            0 -> "Entregar"
            1 -> "Entregar ${partes[0]}"
            else -> "Entregar " + partes.dropLast(1).joinToString(", ") + " y " + partes.last()
        }
    }

    /** Lo que se avisa ANTES de mandar: que va tarde o que ya hay una entrega y esta la reemplaza. */
    fun avisoAntesDeEnviar(t: TareaQueSigue): String? = when {
        t.devuelta -> "Tu maestro te la devolvió: esta entrega va con tus correcciones."
        t.grupo == GrupoTarea.VENCIDA -> "Ya venció: se entrega como tarde."
        t.intentosUsados > 0 -> "Ya la entregaste ${if (t.intentosUsados == 1) "una vez" else "${t.intentosUsados} veces"}: esto cuenta como otro intento."
        else -> null
    }

    /** «JA» de «Jorge Aguilar López»; el título de cortesía solo cuenta si no quedan dos palabras («Mtra. Ramírez» → «MR»). */
    fun iniciales(nombre: String): String {
        val cortesia = setOf("prof.", "profa.", "mtro.", "mtra.", "dr.", "dra.", "lic.", "ing.")
        val todas = nombre.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
        val sinCortesia = todas.filter { it.lowercase() !in cortesia }
        val palabras = if (sinCortesia.size >= 2) sinCortesia else todas
        return palabras.take(2).joinToString("") { it.first().uppercase() }.ifEmpty { "?" }
    }

    /** Un enlace (sin archivo): el cuadrito lleva el ícono del eslabón, no la palabra «LINK». */
    fun esEnlace(m: MaterialDeTarea): Boolean = m.url != null && m.nombreArchivo == null

    /** «PDF», «JPG», «LINK»: la etiqueta del cuadrito del material. */
    fun etiqueta(m: MaterialDeTarea): String {
        if (m.url != null && m.nombreArchivo == null) return "LINK"
        val ext = (m.nombreArchivo ?: m.titulo).substringAfterLast('.', "").uppercase()
        return if (ext.length in 2..4) ext else "DOC"
    }

    private fun numero(n: Double): String =
        java.math.BigDecimal(n).setScale(2, java.math.RoundingMode.HALF_UP).stripTrailingZeros().toPlainString()
}
