package mx.accesoescuelas.movil.dominio

import java.time.Instant
import java.time.ZoneId

/**
 * La única pregunta que trae a un papá a esta app: **¿llegó mi hijo hoy?**
 *
 * Traducción de `apps/web/app/familia/_piezas/dia-escolar.ts`, y con sus mismas
 * reglas, que están ganadas a base de defectos reales en el portal web:
 *
 * ── 1. La puntualidad tiene TRES estados, no dos ──
 *
 * Puntual, retardo y **sin juzgar**. El tercero no es un adorno: el motor de
 * acceso guarda `clasificacion = null` cuando nadie ha mirado ese paso, y eso
 * no es «llegó puntual» ni es «llegó tarde». En la web, tratar la puntualidad
 * como booleano hizo que 1.868 de 2.440 entradas de preescolar salieran como
 * retardo — a una madre le decía que su hija llegó tarde cuando no era verdad.
 * El tipo era correcto en las dos versiones y ningún compilador dijo nada.
 *
 * Por eso aquí es una `enum class` y no un `Boolean`, y por eso el `when` que
 * la consume no tiene rama `else`: si mañana aparece un cuarto estado, esto no
 * compila, que es exactamente lo que uno quiere.
 *
 * ── 2. Un retardo no es una falta ──
 *
 * Están separados a propósito. Contarlos juntos le diría a una madre que su
 * hijo faltó estando sentado en clase.
 *
 * ── 3. «No ha cruzado» no es lo mismo antes y después de la hora de entrada ──
 *
 * A las 7:10 es normal; a las 9:30 es una llamada al colegio. La diferencia la
 * marca la hora límite del nivel, que **la decide el servidor** y llega en
 * `GET /jornada`. Aquí no se escribe ninguna hora fija: en la web eso está en
 * el «no tocar» del relevo porque una hora en el cliente es una hora que el
 * usuario puede mover cambiando el reloj del aparato.
 */
enum class Puntualidad {
    /** El motor selló la entrada dentro de la ventana. */
    PUNTUAL,

    /** El motor la selló como retardo. Cuenta en su expediente. */
    RETARDO,

    /**
     * Hay entrada, pero nadie la ha clasificado (`clasificacion = null`), o la
     * hora la puso una persona y no el torniquete.
     *
     * **No se pinta como puntual.** «No sabemos» y «llegó a tiempo» son cosas
     * distintas, y un portal que las confunda le está afirmando a una familia
     * algo que nadie comprobó.
     */
    SIN_JUZGAR,
}

/** Qué se le enseña hoy al papá sobre un hijo. */
sealed interface EstadoDelDia {

    /**
     * Fin de semana y ningún paso: no se espera a nadie. Si hay un paso (un
     * sábado con evento), gana el paso: se enseña la entrada o la salida.
     */
    data object FinDeSemana : EstadoDelDia

    /**
     * Consta la salida y no la entrada (el lector de entrada se comió el paso).
     * Decisión de Adam (06-12-2026): el torniquete dice lo que pasó por la
     * puerta; esto NO es «estuvo» ni «no vino». `hora` solo si la vio una máquina.
     */
    data class SoloSalida(val hora: String?) : EstadoDelDia

    /**
     * Todavía no ha cruzado y la entrada sigue abierta. No es noticia.
     * `cierraALas` es la hora límite de SU nivel, ya legible.
     */
    data class Esperando(val cierraALas: String?) : EstadoDelDia

    /**
     * No ha cruzado y la entrada ya cerró. Esto sí es noticia, y es el único
     * caso en el que la pantalla sugiere hacer algo.
     */
    data object SinEntrada : EstadoDelDia

    /** Cruzó. `hora` solo se rellena cuando de verdad la observó una máquina. */
    data class Entro(
        val hora: String?,
        val puntualidad: Puntualidad,
        /**
         * `false` cuando la hora es una convención —un marcaje capturado a
         * mano por un maestro—. La pantalla **no imprime la hora** en ese caso:
         * decir «llegó a las 10:35» sobre algo que significa «el maestro lo
         * tecleó a las 10:35» es afirmar lo que nadie vio. Es la misma regla
         * que el «no tocar» del proyecto: un marcaje MANUAL cuenta como
         * asistencia, nunca como puntualidad.
         */
        val horaObservada: Boolean,
        /** Hora de su salida del día si ya consta y la vio el torniquete; `null` si no. */
        val salida: String? = null,
    ) : EstadoDelDia
}

/** Un paso por la puerta, tal como llega del servidor. */
data class MarcajeDelDia(
    val alumnoId: String,
    val ocurrioEn: String,
    val sentido: String,
    /** `ENTRADA`, `RETARDO`, `NINGUNA` o `null` si nadie lo ha juzgado. */
    val clasificacion: String?,
    /** `TORNIQUETE`, `MANUAL` o `IMPORTADO`. Ausente = TORNIQUETE. */
    val origen: String?,
)

object DiaDelHijo {

    /**
     * El estado de un hijo hoy.
     *
     * @param marcajes  solo los suyos, del día escolar en curso.
     * @param cierreHhMm hora límite de entrada de SU nivel, «HH:MM», la que
     *   publica el servidor. `null` = el colegio no la tiene configurada, y
     *   entonces **nunca** se dice «no llegó»: sin hora de corte no hay forma
     *   honesta de saber si ya es tarde.
     */
    fun estado(
        marcajes: List<MarcajeDelDia>,
        cierreHhMm: String?,
        zona: ZoneId,
        ahora: Instant,
    ): EstadoDelDia {
        // El paso manda sobre el calendario: un sábado con evento se enseña la
        // entrada (decisión de Adam, 06-12-2026). Sin pasos, el fin de semana
        // no espera a nadie.
        val entrada = entradaDelDia(marcajes)
        val salida = salidaDelDia(marcajes)
        val horaDeSalida = salida
            ?.takeIf { origenDe(it) == "TORNIQUETE" }
            ?.let { RelojEscolar.hora(it.ocurrioEn, zona) }
        if (entrada != null) {
            val deMaquina = origenDe(entrada) == "TORNIQUETE"
            return EstadoDelDia.Entro(
                hora = if (deMaquina) RelojEscolar.hora(entrada.ocurrioEn, zona) else null,
                puntualidad = puntualidadDe(entrada),
                horaObservada = deMaquina,
                salida = horaDeSalida,
            )
        }
        if (salida != null) return EstadoDelDia.SoloSalida(horaDeSalida)

        if (RelojEscolar.esFinDeSemana(zona, ahora)) return EstadoDelDia.FinDeSemana

        val cierre = cierreHhMm?.let { RelojEscolar.minutosDeHhMm(it) }
        val legible = cierreHhMm?.let { RelojEscolar.hhmmLegible(it) }
        // Sin hora de corte no se afirma que no llegó: se dice que se espera.
        if (cierre == null) return EstadoDelDia.Esperando(legible)

        return if (RelojEscolar.minutosDelDia(zona, ahora) > cierre) {
            EstadoDelDia.SinEntrada
        } else {
            EstadoDelDia.Esperando(legible)
        }
    }

    /**
     * Su entrada del día: la primera, saltando las que el motor descartó.
     *
     * `NINGUNA` es el motor diciendo con todas las letras que ese paso no
     * cuenta —intento fallido, o segundo paso comido por el anti-passback—.
     * Un `null` **no** se salta: nadie lo ha mirado, y saltarlo sería la app
     * decidiendo por su cuenta qué paso vale.
     */
    fun entradaDelDia(marcajes: List<MarcajeDelDia>): MarcajeDelDia? =
        marcajes
            .filter { it.sentido == "ENTRADA" && it.clasificacion != "NINGUNA" }
            .minByOrNull { it.ocurrioEn }

    /** Su salida del día: la última, saltando las descartadas (`NINGUNA`). */
    fun salidaDelDia(marcajes: List<MarcajeDelDia>): MarcajeDelDia? =
        marcajes
            .filter { it.sentido == "SALIDA" && it.clasificacion != "NINGUNA" }
            .maxByOrNull { it.ocurrioEn }

    private fun origenDe(m: MarcajeDelDia): String = m.origen ?: "TORNIQUETE"

    private fun puntualidadDe(m: MarcajeDelDia): Puntualidad {
        // El origen manda sobre la clasificación: un marcaje manual llega con
        // `clasificacion = null` y sin esto sería indistinguible de un paso del
        // torniquete que nadie ha juzgado.
        if (origenDe(m) != "TORNIQUETE") return Puntualidad.SIN_JUZGAR
        return when (m.clasificacion) {
            "ENTRADA" -> Puntualidad.PUNTUAL
            "RETARDO" -> Puntualidad.RETARDO
            else -> Puntualidad.SIN_JUZGAR
        }
    }

    /** Los marcajes de cada alumno, agrupados. */
    fun porAlumno(marcajes: List<MarcajeDelDia>): Map<String, List<MarcajeDelDia>> =
        marcajes.groupBy { it.alumnoId }
}
