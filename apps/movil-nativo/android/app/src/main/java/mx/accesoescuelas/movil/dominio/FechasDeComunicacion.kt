package mx.accesoescuelas.movil.dominio

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.temporal.ChronoUnit

/**
 * Las fechas de «Mensajes» y «Comunicados», escritas a mano.
 *
 * Mismo criterio que `RelojEscolar`: nada de `DateTimeFormatter` con `Locale`, porque el ICU de un Android 7 y el del
 * JDK de las pruebas escriben distinto «sáb.», «dic.» y «p. m.». Y el mismo día que la web (`apps/web/app/mensajes/
 * _piezas/dias.ts`): el del colegio —hora de México—, no el del teléfono. Un mensaje de las 19:00 del viernes ya es
 * sábado en UTC y no debe caer bajo «Sábado».
 */
object FechasDeComunicacion {

    private val DIAS = listOf("Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo")
    private val MESES = listOf(
        "enero", "febrero", "marzo", "abril", "mayo", "junio",
        "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    )
    private val MESES_CORTOS = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    private fun fechaLocal(i: Instant, zona: ZoneId): LocalDate = ZonedDateTime.ofInstant(i, zona).toLocalDate()

    /** «AAAA-MM-DD» del día del colegio, o `null` si el texto no es una fecha. */
    fun claveDeDia(iso: String, zona: ZoneId = RelojEscolar.ZONA_POR_OMISION): String? =
        RelojEscolar.instante(iso)?.let { fechaLocal(it, zona).toString() }

    /** Días de `clave` a `hoy` (0 = hoy, 1 = ayer). Negativo si es del futuro. */
    private fun diasAtras(clave: LocalDate, hoy: LocalDate): Long = ChronoUnit.DAYS.between(clave, hoy)

    /**
     * El separador de un día en la conversación: «Hoy», «Ayer», «Lunes» (esta semana), «5 de octubre» o «5 de octubre
     * de 2025». Un día del futuro (el reloj del teléfono adelantado) se lee como hoy.
     */
    fun etiquetaDeDia(clave: String, ahora: Instant, zona: ZoneId = RelojEscolar.ZONA_POR_OMISION): String {
        val fecha = runCatching { LocalDate.parse(clave) }.getOrNull() ?: return clave
        val hoy = fechaLocal(ahora, zona)
        val atras = diasAtras(fecha, hoy)
        return when {
            atras <= 0 -> "Hoy"
            atras == 1L -> "Ayer"
            atras < 7 -> DIAS[fecha.dayOfWeek.value - 1]
            else -> {
                val base = "${fecha.dayOfMonth} de ${MESES[fecha.monthValue - 1]}"
                if (fecha.year == hoy.year) base else "$base de ${fecha.year}"
            }
        }
    }

    /**
     * La marca de una fila de la lista, como en WhatsApp: la hora si es de hoy, «Ayer», el día de la semana si es de
     * esta semana y la fecha corta si es más vieja. Texto vacío si la fecha no se puede leer.
     */
    fun marcaDeLista(iso: String, ahora: Instant, zona: ZoneId = RelojEscolar.ZONA_POR_OMISION): String {
        val i = RelojEscolar.instante(iso) ?: return ""
        val fecha = fechaLocal(i, zona)
        val atras = diasAtras(fecha, fechaLocal(ahora, zona))
        return when {
            atras <= 0 -> RelojEscolar.hora(iso, zona)
            atras == 1L -> "Ayer"
            atras < 7 -> DIAS[fecha.dayOfWeek.value - 1]
            else -> fechaCorta(iso, zona)
        }
    }

    /** «5 dic 2026». Vacío si el texto no es una fecha. */
    fun fechaCorta(iso: String, zona: ZoneId = RelojEscolar.ZONA_POR_OMISION): String {
        val i = RelojEscolar.instante(iso) ?: return ""
        val f = fechaLocal(i, zona)
        return "${f.dayOfMonth} ${MESES_CORTOS[f.monthValue - 1]} ${f.year}"
    }

    /** «3:45 p.m.» en la hora del colegio. Vacío si el texto no es una fecha. */
    fun hora(iso: String, zona: ZoneId = RelojEscolar.ZONA_POR_OMISION): String =
        if (RelojEscolar.instante(iso) == null) "" else RelojEscolar.hora(iso, zona)
}
