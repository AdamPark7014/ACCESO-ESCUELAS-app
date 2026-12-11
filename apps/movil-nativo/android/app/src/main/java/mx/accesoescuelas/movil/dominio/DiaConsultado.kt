package mx.accesoescuelas.movil.dominio

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** Un paso por la puerta, dicho para una persona. */
data class PasoLegible(
    /** «Entrada» o «Salida». */
    val etiqueta: String,
    /** «7:42 a.m.». `null` cuando el paso lo registró una persona y no el torniquete: no se imprime una hora que nadie vio. */
    val hora: String?,
    /** «Con retardo», «Registrado por el colegio»… o `null`. */
    val nota: String?,
    val esEntrada: Boolean,
)

/**
 * El día de un hijo que se abre desde un aviso o desde su tarjeta: puede ser hoy o uno pasado.
 *
 * `DiaDelHijo.estado` contesta «hoy»: con un día pasado «aún no entra» sería mentira, así que aquí un día que ya
 * terminó sin entrada es «sin entrada», haya o no hora de cierre configurada. Espejo en iOS: `Dominio/DiaConsultado.swift`.
 */
object DiaConsultado {

    fun estado(marcajes: List<MarcajeDelDia>, cierreHhMm: String?, zona: ZoneId, fecha: String, ahora: Instant): EstadoDelDia {
        val hoy = RelojEscolar.fechaEscolarDeHoy(zona, ahora)
        if (fecha >= hoy) return DiaDelHijo.estado(marcajes, cierreHhMm, zona, ahora)
        val dia = runCatching { LocalDate.parse(fecha) }.getOrNull()
            ?: return DiaDelHijo.estado(marcajes, cierreHhMm, zona, ahora)
        // El último minuto de ese día, en la hora del colegio.
        val finDelDia = dia.atTime(23, 59).atZone(zona).toInstant()
        val e = DiaDelHijo.estado(marcajes, cierreHhMm, zona, finDelDia)
        return if (e is EstadoDelDia.Esperando) EstadoDelDia.SinEntrada else e
    }

    /**
     * Los pasos de un hijo, del primero al último. Se omiten los que el motor descartó (`NINGUNA`: un intento fallido o
     * un segundo paso comido por el anti-passback): para una madre son ruido, y mostrarlos diría «entró» donde no entró.
     */
    fun pasos(marcajes: List<MarcajeDelDia>, alumnoId: String, zona: ZoneId): List<PasoLegible> =
        marcajes
            .filter { it.alumnoId == alumnoId && it.clasificacion != "NINGUNA" }
            .sortedBy { RelojEscolar.instante(it.ocurrioEn)?.toEpochMilli() ?: 0L }
            .map { m ->
                val deMaquina = (m.origen ?: "TORNIQUETE") == "TORNIQUETE"
                val entrada = m.sentido == "ENTRADA"
                PasoLegible(
                    etiqueta = if (entrada) "Entrada" else "Salida",
                    hora = if (deMaquina) RelojEscolar.hora(m.ocurrioEn, zona) else null,
                    nota = when {
                        !deMaquina -> "Registrado por el colegio"
                        entrada && m.clasificacion == "RETARDO" -> "Con retardo"
                        else -> null
                    },
                    esEntrada = entrada,
                )
            }

    /** Cuántos días hacia atrás deja mirar la flecha del día: lo que el colegio guarda a la mano. */
    const val DIAS_ATRAS = 60L

    /**
     * El día vecino de uno que se está viendo: `delta` -1 es el anterior y +1 el siguiente. `null` cuando quedaría en el
     * futuro (no hay nada que ver mañana), más allá de [DIAS_ATRAS] o si la fecha no se entiende.
     */
    fun vecino(fecha: String, delta: Long, hoy: String): String? {
        val f = runCatching { LocalDate.parse(fecha) }.getOrNull() ?: return null
        val h = runCatching { LocalDate.parse(hoy) }.getOrNull() ?: return null
        val nuevo = f.plusDays(delta)
        if (nuevo.isAfter(h) || nuevo.isBefore(h.minusDays(DIAS_ATRAS))) return null
        return nuevo.toString()
    }

    /** «Sábado 6 de diciembre» de «2026-12-06»; el texto crudo si no se entiende. */
    fun fechaLarga(fecha: String): String =
        runCatching { PortadaDelMaestro.fechaLarga(LocalDate.parse(fecha)) }.getOrDefault(fecha)
}
