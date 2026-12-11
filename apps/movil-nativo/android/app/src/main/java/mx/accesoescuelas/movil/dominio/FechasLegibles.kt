package mx.accesoescuelas.movil.dominio

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit

/**
 * Las fechas como las dice una persona: «8 dic», «Hoy · 7:42 a.m.».
 *
 * El servidor manda días de calendario («2026-12-08») y marcas de tiempo en UTC. Aquí se vuelven texto **en la zona
 * del colegio**, nunca en la del teléfono (`RelojEscolar`): un papá de viaje ve la hora a la que su hijo cruzó la
 * puerta, no la que marcaba su reloj. Espejo en iOS: `Dominio/FechasLegibles.swift`.
 */
object FechasLegibles {

    private val MESES_CORTOS = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    private fun dia(iso: String): LocalDate? = runCatching { LocalDate.parse(iso.take(10)) }.getOrNull()

    /**
     * «8 dic». Con `hoy`, el año solo sale cuando es otro («8 dic 2025»). Lo que no se entiende se devuelve tal cual:
     * mejor un texto feo que un día inventado.
     */
    fun corta(iso: String, hoy: String? = null): String {
        val f = dia(iso) ?: return iso
        val base = "${f.dayOfMonth} ${MESES_CORTOS[f.monthValue - 1]}"
        val anioDeHoy = hoy?.let { dia(it) }?.year
        return if (anioDeHoy != null && anioDeHoy != f.year) "$base ${f.year}" else base
    }

    /** «8 dic», «8 al 10 dic» (mismo mes) o «30 nov al 2 dic». Con «al» y no con una flecha: se lee igual con el lector de pantalla. */
    fun rango(desde: String, hasta: String, hoy: String? = null): String {
        val a = dia(desde)
        val b = dia(hasta)
        if (a == null || b == null) return "$desde al $hasta"
        if (a == b) return corta(desde, hoy)
        val mismoMes = a.year == b.year && a.monthValue == b.monthValue
        return if (mismoMes) "${a.dayOfMonth} al ${corta(hasta, hoy)}" else "${corta(desde, hoy)} al ${corta(hasta, hoy)}"
    }

    /** El día de calendario del colegio al que pertenece un instante: «2026-12-08». `null` si la marca no se entiende. */
    fun diaEscolar(iso: String, zona: ZoneId): String? =
        RelojEscolar.instante(iso)?.atZone(zona)?.toLocalDate()?.toString()

    /** «Hoy · 7:42 a.m.», «Ayer · 1:05 p.m.» o «5 dic · 7:42 a.m.», en la hora del colegio. */
    fun cuando(iso: String, zona: ZoneId, ahora: Instant): String {
        val instante = RelojEscolar.instante(iso) ?: return iso
        val dia = instante.atZone(zona).toLocalDate()
        val hoy = ahora.atZone(zona).toLocalDate()
        val dicho = when (ChronoUnit.DAYS.between(dia, hoy)) {
            0L -> "Hoy"
            1L -> "Ayer"
            else -> corta(dia.toString(), hoy.toString())
        }
        return "$dicho · ${RelojEscolar.hora(iso, zona)}"
    }

    /** «Hoy», «Ayer» o «5 dic» para un día de calendario del colegio. */
    fun diaEnPalabras(fecha: String, hoy: String): String {
        val f = dia(fecha) ?: return fecha
        val h = dia(hoy) ?: return corta(fecha)
        return when (ChronoUnit.DAYS.between(f, h)) {
            0L -> "Hoy"
            1L -> "Ayer"
            else -> corta(fecha, hoy)
        }
    }
}
