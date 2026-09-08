package mx.accesoescuelas.movil.dominio

import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZonedDateTime

/**
 * El reloj del colegio. Traducción a Kotlin de `apps/web/lib/reloj.ts`, con la
 * misma regla que allí es innegociable:
 *
 * **Nada de calcular «qué día es hoy» con la zona del aparato.** En la web ese
 * fallo era el navegador en UTC: a partir de las 18:00 de México ya era el día
 * siguiente y la jornada de la mañana desaparecía de la pantalla. Aquí es
 * peor, porque el aparato viaja: un papá en un vuelo a Madrid abre la app a las
 * ocho de la mañana de allí, el teléfono dice que son las 8:00 del día 9, y la
 * app le pediría al servidor la asistencia de mañana — que no existe — en vez
 * de la de hoy. Le diría que su hijo no ha llegado.
 *
 * Por eso todas las funciones toman una `zona` explícita y ninguna llama a
 * `ZoneId.systemDefault()`.
 *
 * ── De dónde sale la zona ──
 *
 * `GET /tenants/:id/jornada` la publica en `zona`. Esa es la buena y es la que
 * usa la pantalla. La constante de abajo es el respaldo para cuando esa
 * petición falla — es opcional a propósito— y para el arranque en frío.
 *
 * ── Por qué las horas se escriben a mano ──
 *
 * `DateTimeFormatter.ofPattern("h:mm a", Locale("es","MX"))` da «7:45 a. m.»
 * en un JDK moderno (espacio fino, puntos separados) y «7:45 a.m.» en el ICU
 * de Android 7. La misma prueba pasaría en el escritorio y fallaría en el
 * teléfono, o al revés. Doce líneas de aritmética valen más que eso.
 */
object RelojEscolar {

    /**
     * El respaldo, no la verdad. Igual que en `lib/reloj.ts`: la zona la manda
     * el plantel. Un colegio de Tijuana va en UTC−8 y con esta constante vería
     * las horas de la Ciudad de México.
     */
    val ZONA_POR_OMISION: ZoneId = ZoneId.of("America/Mexico_City")

    /** «America/Tijuana» → la zona; texto inválido o nulo → el respaldo. */
    fun zonaOSuplente(zona: String?): ZoneId =
        zona?.let { runCatching { ZoneId.of(it) }.getOrNull() } ?: ZONA_POR_OMISION

    /**
     * Un instante ISO del servidor. Devuelve `null` si el texto no es una
     * fecha: un campo con basura no puede tumbar la pantalla del papá.
     *
     * Se prueba `OffsetDateTime` primero porque `Instant.parse` de Android 7
     * (vía azúcar de biblioteca) es estricto con la «Z» y la API podría mandar
     * «+00:00» el día que alguien cambie el serializador.
     */
    fun instante(iso: String): Instant? =
        runCatching { OffsetDateTime.parse(iso).toInstant() }
            .recoverCatching { Instant.parse(iso) }
            .getOrNull()

    /** «2026-09-08» del día escolar de hoy. Es lo que espera `?fecha=`. */
    fun fechaEscolarDeHoy(zona: ZoneId, ahora: Instant): String {
        val d = ZonedDateTime.ofInstant(ahora, zona)
        return "%04d-%02d-%02d".format(d.year, d.monthValue, d.dayOfMonth)
    }

    /** Sábado o domingo **en el calendario del colegio**, no en el del teléfono. */
    fun esFinDeSemana(zona: ZoneId, ahora: Instant): Boolean {
        val dia = ZonedDateTime.ofInstant(ahora, zona).dayOfWeek.value // 1=lunes
        return dia == 6 || dia == 7
    }

    /** «7:45 a.m.» — la hora del colegio. Devuelve el crudo si no se puede leer. */
    fun hora(iso: String, zona: ZoneId): String {
        val i = instante(iso) ?: return iso
        val d = ZonedDateTime.ofInstant(i, zona)
        return reloj12(d.hour, d.minute)
    }

    /** Minutos desde la medianoche del colegio, para comparar con la jornada. */
    fun minutosDelDia(zona: ZoneId, ahora: Instant): Int {
        val d = ZonedDateTime.ofInstant(ahora, zona)
        return d.hour * 60 + d.minute
    }

    /** «08:15» → 495. `null` si el campo viene vacío o con basura. */
    fun minutosDeHhMm(hhmm: String): Int? {
        val m = Regex("""^(\d{1,2}):(\d{2})$""").find(hhmm.trim()) ?: return null
        val h = m.groupValues[1].toInt()
        val min = m.groupValues[2].toInt()
        if (h > 23 || min > 59) return null
        return h * 60 + min
    }

    /** «08:00» → «8:00 a.m.», para escribir el criterio en cristiano. */
    fun hhmmLegible(hhmm: String): String {
        val minutos = minutosDeHhMm(hhmm) ?: return hhmm
        return reloj12(minutos / 60, minutos % 60)
    }

    private fun reloj12(hora24: Int, minuto: Int): String {
        val sufijo = if (hora24 < 12) "a.m." else "p.m."
        val h = if (hora24 % 12 == 0) 12 else hora24 % 12
        return "$h:${minuto.toString().padStart(2, '0')} $sufijo"
    }
}
