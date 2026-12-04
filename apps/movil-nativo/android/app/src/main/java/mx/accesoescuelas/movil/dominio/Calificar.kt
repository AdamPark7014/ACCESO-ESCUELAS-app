package mx.accesoescuelas.movil.dominio

import java.text.Collator
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.Locale
import kotlin.math.floor

/**
 * Calificar desde el teléfono: el maestro pone la nota y la retroalimentación
 * de un trabajo entregado, parado en el pasillo, con una mano.
 *
 * Espejo de lo que la web hace en `apps/web/app/aula/_piezas/entregas.tsx` y de
 * lo que el servidor exige en `apps/api/src/escuela/dominio/boleta.ts`
 * (`validarCalificacion`). La regla de negocio vive en la API: aquí solo se
 * decide qué se le enseña al maestro y qué se le manda, y se repite la escala
 * para avisarle antes de gastar un viaje de red.
 *
 * Tres decisiones que no son obvias:
 *
 * - **Una nota vacía nunca se manda.** El servidor lee `Number("")` como 0: un
 *   campo en blanco se volvería un cero en la boleta de un niño. Aquí vacío
 *   significa «no toques la nota».
 * - **Solo se manda lo que cambió.** Ausente es «no lo toques», y así guardar
 *   la nota no puede borrar la retroalimentación ni al revés.
 * - **El borrador manda en pantalla.** Si la tarea guarda las notas sin
 *   publicar, la que el maestro acaba de poner vive en `calificacionBorrador`;
 *   mostrar la publicada le diría que su trabajo se perdió.
 */

enum class EstadoDeFila {
    /** Entregó y no tiene nota (ni borrador): la cola de trabajo del maestro. */
    POR_CALIFICAR,
    CALIFICADA,
    /** Su último intento se devolvió: espera la corrección del alumno. */
    DEVUELTA,
    SIN_ENTREGAR,
}

/** Una fila de `GET /tareas/:id/entregas`, lo justo para la pantalla. */
data class FilaParaCalificar(
    val alumnoId: String,
    val nombre: String,
    /** Falso = entregó y ya no está en el grupo (cambio de grupo o baja). */
    val enElGrupo: Boolean,
    val entregaId: String?,
    val entrego: Boolean,
    val enviadaEn: String?,
    val fueraDePlazo: Boolean,
    val calificacion: Double?,
    /** Nota sin publicar (tarea con notas en borrador). */
    val calificacionBorrador: Double?,
    val observacion: String?,
    val observacionBorrador: String?,
    /** Entregó por la plataforma: la nota va en el intento, no en el resumen. */
    val conIntentos: Boolean,
    val devuelta: Boolean,
) {
    /** La nota que ve quien califica: el borrador manda sobre la publicada. */
    val notaVigente: Double? get() = calificacionBorrador ?: calificacion
    val observacionVigente: String get() = observacionBorrador ?: observacion ?: ""
    val enBorrador: Boolean get() = calificacionBorrador != null
}

data class EntregasParaCalificar(
    val tareaId: String,
    val titulo: String,
    val curso: String,
    val grupo: String?,
    val venceEn: String?,
    /** La tarea tiene rúbrica: por criterio se llena en la web. */
    val conRubrica: Boolean,
    /** Zona del colegio: «entregó el 3 de dic» es un día del colegio, no del teléfono. */
    val zona: ZoneId,
    val filas: List<FilaParaCalificar>,
)

/** Lo que el servidor devolvió al guardar (de la entrega o del intento). */
data class CalificacionGuardada(
    val calificacion: Double?,
    val calificacionBorrador: Double?,
    val observacion: String?,
    val observacionBorrador: String?,
)

/** Lo que de verdad hay que mandar. `null` = no lo toques; `""` en la observación = bórrala. */
data class PorGuardar(val calificacion: Double?, val observacion: String?)

sealed class LecturaDeNota {
    object Vacia : LecturaDeNota()
    class Valida(val valor: Double) : LecturaDeNota()
    class Invalida(val mensaje: String) : LecturaDeNota()
}

sealed class Revision {
    /** Nada que guardar: no se manda nada (el servidor contestaría 400). */
    object SinCambios : Revision()
    class Mal(val mensaje: String) : Revision()
    class Listo(val porGuardar: PorGuardar) : Revision()
}

/** A dónde va la nota: el servidor rechaza la del resumen cuando hay intentos. */
enum class DestinoDeNota { ENTREGA, ULTIMO_INTENTO, NINGUNO }

class SeccionDeEntregas(val titulo: String, val estado: EstadoDeFila, val filas: List<FilaParaCalificar>)

object Calificar {

    /** La escala del plantel, igual que `CALIFICACION_MINIMA/MAXIMA` del servidor. */
    const val MINIMA = 0.0
    const val MAXIMA = 100.0
    /** `LmsService.MAX_OBSERVACION`. */
    const val MAX_RETROALIMENTACION = 1000

    private val orden = Collator.getInstance(Locale.forLanguageTag("es-MX")).apply { strength = Collator.PRIMARY }

    /**
     * Meses a mano, por la misma razón que `RelojEscolar` escribe las horas a
     * mano: el ICU de Android 7 y el del JDK de las pruebas no dicen «dic.»
     * igual, y la prueba pasaría en uno y fallaría en el otro.
     */
    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    fun estado(f: FilaParaCalificar): EstadoDeFila = when {
        !f.entrego -> EstadoDeFila.SIN_ENTREGAR
        f.devuelta -> EstadoDeFila.DEVUELTA
        f.notaVigente != null -> EstadoDeFila.CALIFICADA
        else -> EstadoDeFila.POR_CALIFICAR
    }

    /** Entregaron y se les puede poner nota. Quien no entregó o está en corrección no tiene campo. */
    fun sePuedeCalificar(f: FilaParaCalificar): Boolean {
        val e = estado(f)
        return e == EstadoDeFila.POR_CALIFICAR || e == EstadoDeFila.CALIFICADA
    }

    private fun porNombre(filas: List<FilaParaCalificar>) = filas.sortedWith { a, b -> orden.compare(a.nombre, b.nombre) }

    /**
     * Primero lo que hay que calificar, luego lo ya calificado, luego lo que
     * espera corrección y al final quien no entregó. Dentro de cada grupo, por
     * nombre en español: es el orden de la lista en papel del maestro.
     */
    fun ordenadas(filas: List<FilaParaCalificar>): List<FilaParaCalificar> =
        porNombre(filas).sortedBy { estado(it).ordinal } // `sortedBy` es estable.

    fun secciones(filas: List<FilaParaCalificar>): List<SeccionDeEntregas> {
        val por = ordenadas(filas).groupBy { estado(it) }
        fun sec(e: EstadoDeFila, titulo: String) = por[e]?.let { SeccionDeEntregas("$titulo · ${it.size}", e, it) }
        return listOfNotNull(
            sec(EstadoDeFila.POR_CALIFICAR, "Por calificar"),
            sec(EstadoDeFila.CALIFICADA, "Calificadas"),
            sec(EstadoDeFila.DEVUELTA, "Esperan corrección"),
            sec(EstadoDeFila.SIN_ENTREGAR, "Sin entregar"),
        )
    }

    fun porCalificar(filas: List<FilaParaCalificar>) = filas.count { estado(it) == EstadoDeFila.POR_CALIFICAR }

    /** Los que siguen en el grupo y no han entregado; quien ya se fue del grupo no cuenta. */
    fun sinEntregar(filas: List<FilaParaCalificar>) = filas.count { estado(it) == EstadoDeFila.SIN_ENTREGAR && it.enElGrupo }

    /** «8 por calificar · 3 sin entregar». Con todo calificado lo dice, no «0 por calificar». */
    fun resumen(filas: List<FilaParaCalificar>): String {
        val por = porCalificar(filas)
        val sin = sinEntregar(filas)
        val partes = mutableListOf(if (por > 0) "$por por calificar" else "Todo calificado")
        if (sin > 0) partes += "$sin sin entregar"
        return partes.joinToString(" · ")
    }

    /** Alguna nota está sin publicar: la familia todavía no la ve. */
    fun hayBorrador(filas: List<FilaParaCalificar>) = filas.any { it.enBorrador }

    /**
     * El siguiente alumno por calificar **después** de `despuesDe`, en el orden
     * de la lista en papel (por nombre), dando la vuelta al llegar al final. Se
     * decide por nombre y no por posición en pantalla porque al guardar, el
     * alumno cambia de sección y la posición ya no dice nada. `null` = no queda
     * nadie por calificar.
     */
    fun siguiente(filas: List<FilaParaCalificar>, despuesDe: String): String? {
        val lista = porNombre(filas)
        val i = lista.indexOfFirst { it.alumnoId == despuesDe }
        val inicio = if (i < 0) 0 else i + 1
        val ciclo = lista.drop(inicio) + lista.take(inicio)
        return ciclo.firstOrNull { it.alumnoId != despuesDe && estado(it) == EstadoDeFila.POR_CALIFICAR }?.alumnoId
    }

    /**
     * Lo que llegó por la plataforma se califica en su ÚLTIMO intento
     * («Esta entrega tiene intentos: califica el intento, no el resumen»); lo
     * demás (papel, o registrada por el maestro) en la entrega.
     */
    fun destino(f: FilaParaCalificar): DestinoDeNota = when {
        f.conIntentos -> DestinoDeNota.ULTIMO_INTENTO
        f.entregaId != null -> DestinoDeNota.ENTREGA
        else -> DestinoDeNota.NINGUNO
    }

    /** El intento de número más alto; `null` si no hay ninguno. */
    fun ultimoIntento(intentos: List<Pair<String, Int>>): String? = intentos.maxByOrNull { it.second }?.first

    private val SOLO_NUMERO = Regex("""^(\d+([.]\d*)?|[.]\d+)$""")

    /**
     * Lo que el maestro tecleó: coma o punto, sin signo ni letras. Valida la
     * escala antes de redondear, como el servidor, y redondea a un decimal
     * («como se lee en una boleta»; así lo guarda el intento).
     */
    fun leerNota(texto: String): LecturaDeNota {
        val t = texto.trim().replace(',', '.')
        if (t.isEmpty()) return LecturaDeNota.Vacia
        val n = if (SOLO_NUMERO.matches(t)) t.toDoubleOrNull() else null
        if (n == null || !n.isFinite()) {
            return LecturaDeNota.Invalida("Escribe un número, por ejemplo 85 o 92.5.")
        }
        if (n < MINIMA || n > MAXIMA) {
            // Mismo texto que el servidor (`validarCalificacion`).
            return LecturaDeNota.Invalida("Fuera de la escala del colegio, que va de ${notaLegible(MINIMA)} a ${notaLegible(MAXIMA)}.")
        }
        return LecturaDeNota.Valida(Math.round(n * 10) / 10.0)
    }

    /** «85», «92.5». Siempre con punto: es la boleta, no el idioma del teléfono. */
    fun notaLegible(v: Double): String =
        if (v == floor(v)) v.toLong().toString() else String.format(Locale.US, "%.1f", v)

    /**
     * Qué mandar al guardar: solo lo que cambió. Una nota igual a la que ya
     * tiene no se manda; una retroalimentación igual tampoco.
     */
    fun revisar(f: FilaParaCalificar, notaTexto: String, retroTexto: String): Revision {
        val nota = when (val l = leerNota(notaTexto)) {
            is LecturaDeNota.Invalida -> return Revision.Mal(l.mensaje)
            LecturaDeNota.Vacia -> null
            is LecturaDeNota.Valida -> l.valor.takeIf { it != f.notaVigente }
        }
        val retro = retroTexto.trim()
        if (retro.length > MAX_RETROALIMENTACION) {
            return Revision.Mal("La retroalimentación no puede pasar de $MAX_RETROALIMENTACION caracteres; llevas ${retro.length}.")
        }
        val cambioRetro = retro != f.observacionVigente.trim()
        if (nota == null && !cambioRetro) return Revision.SinCambios
        return Revision.Listo(PorGuardar(nota, if (cambioRetro) retro else null))
    }

    /** Pone en la fila lo que el servidor confirmó, sin volver a pedir la lista entera. */
    fun aplicarGuardado(filas: List<FilaParaCalificar>, alumnoId: String, g: CalificacionGuardada): List<FilaParaCalificar> =
        filas.map {
            if (it.alumnoId != alumnoId) it
            else it.copy(
                calificacion = g.calificacion,
                calificacionBorrador = g.calificacionBorrador,
                observacion = g.observacion,
                observacionBorrador = g.observacionBorrador,
            )
        }

    /** La confirmación breve de después de guardar. Dice la verdad sobre el borrador. */
    fun textoDeGuardado(nombre: String, g: CalificacionGuardada): String {
        val nota = g.calificacionBorrador ?: g.calificacion
        return when {
            g.calificacionBorrador != null && nota != null ->
                "Borrador guardado: $nombre · ${notaLegible(nota)}. La familia lo verá cuando lo publiques desde la web."
            nota != null -> "Guardada: $nombre · ${notaLegible(nota)}"
            else -> "Retroalimentación guardada: $nombre"
        }
    }

    /** «3 dic» en el calendario del colegio. `null` si la fecha no se puede leer. */
    fun diaYMes(iso: String, zona: ZoneId): String? {
        val i = RelojEscolar.instante(iso) ?: return null
        val d = ZonedDateTime.ofInstant(i, zona)
        return "${d.dayOfMonth} ${MESES[d.monthValue - 1]}"
    }

    /** El renglón de debajo del nombre. */
    fun textoDeEntrega(f: FilaParaCalificar, zona: ZoneId): String = when (estado(f)) {
        EstadoDeFila.SIN_ENTREGAR -> "Sin entregar"
        EstadoDeFila.DEVUELTA -> "Devuelta: espera la corrección"
        else -> f.enviadaEn?.let { diaYMes(it, zona) }?.let { "Entregó $it" } ?: "Entregó"
    }

    /**
     * Va en su propia línea: junto a «Fuera de plazo» no cabe en un teléfono
     * angosto y la insignia se partía en dos renglones.
     */
    fun avisoDeGrupo(f: FilaParaCalificar): String? = if (f.enElGrupo) null else "Ya no está en el grupo"
}
