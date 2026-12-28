package mx.accesoescuelas.movil.dominio

import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * El estado de cuenta de colegiaturas de la familia, por hijo.
 *
 * Espejo de `apps/web/app/colegiaturas/_piezas/familia.tsx`. La regla de
 * negocio vive en el servidor (beca, recargo, vencido, total): aquí solo se
 * decide qué se preselecciona y cuánto suma lo elegido.
 *
 * ── Lo que no se toca ──
 *
 * 1. **Centavos enteros (`Long`)** de punta a punta. Nada pasa a coma flotante
 *    antes de sumar: así nacen los descuadres de un peso.
 * 2. **Por hijo**, nunca una lista plana: con tres hijos hay que saber de quién
 *    es cada cargo antes de pagarlo.
 * 3. **Lo vencido se preselecciona**; lo que todavía no vence, no. Pagar
 *    adelantado es decisión de la familia, no un valor por omisión.
 */

data class CargoPorPagar(
    val id: String,
    val descripcion: String,
    /** «AAAA-MM-DD…» tal como lo manda el servidor. */
    val venceEn: String,
    val moneda: String,
    val baseCentavos: Long,
    val descuentoCentavos: Long,
    val recargoCentavos: Long,
    val totalCentavos: Long,
    val vencido: Boolean,
)

data class PagoHecho(
    val id: String,
    val descripcion: String,
    val pagadoEn: String?,
    val montoCentavos: Long,
)

data class HijoConCuenta(
    val alumnoId: String,
    val nombre: String,
    val grupo: String?,
    val pendientes: List<CargoPorPagar>,
    val pagados: List<PagoHecho>,
    /** La cuota de acceso sin pagar de este hijo. Se cobra aparte: entra a otra cuenta que la colegiatura. */
    val cuotas: List<CuotaPorPagar> = emptyList(),
) {
    val debeAlgo: Boolean get() = pendientes.isNotEmpty() || cuotas.isNotEmpty()
    val debeVencido: Boolean get() = pendientes.any { it.vencido } || cuotas.any { it.vencido }
}

data class CuentaDeLaFamilia(
    val hijos: List<HijoConCuenta>,
    val totalHoyCentavos: Long,
    val vencidoCentavos: Long,
    /** Pasarelas conectadas por el colegio. Vacía = solo se paga en caja. */
    val mediosEnLinea: List<String>,
    /** Con qué se paga la cuota de acceso. No son los de la colegiatura: la cobra la plataforma, no el colegio. */
    val mediosDeCuota: List<String> = emptyList(),
)

object Colegiaturas {

    /** Mínimo de Stripe para cobrar con tarjeta: $10.00 (el servidor lo exige igual). */
    const val MINIMO_TARJETA_CENTAVOS = 1_000L

    /** Lo vencido de todos los hijos: lo que urge pagar. */
    fun seleccionInicial(cuenta: CuentaDeLaFamilia): Set<String> =
        cuenta.hijos.flatMap { h -> h.pendientes.filter { it.vencido }.map { it.id } }.toSet()

    /**
     * Primero los hijos con algo vencido (es lo que viene marcado para pagar y tiene que verse), luego los que deben algo
     * que no vence todavía y, entre iguales, en el orden que ya traían: lo que hay que pagar va antes que un historial
     * de «Sin pagos pendientes». `sortedBy` es estable.
     */
    fun conPendientesPrimero(hijos: List<HijoConCuenta>): List<HijoConCuenta> =
        hijos.sortedBy { if (it.debeVencido) 0 else if (it.debeAlgo) 1 else 2 }

    /** Lo elegido en palabras: «Rafael · Colegiatura noviembre 2026» si es uno, «3 cargos» si son más. */
    fun queSePaga(cuenta: CuentaDeLaFamilia, elegidos: Set<String>): String {
        val cargos = cuenta.hijos.flatMap { h -> h.pendientes.filter { it.id in elegidos }.map { h to it } }
        val (hijo, cargo) = cargos.singleOrNull() ?: return "${cargos.size} cargos"
        return "${PortadaDeLaFamilia.nombreDePila(hijo.nombre)} · ${cargo.descripcion}"
    }

    /** Suma en centavos de los cargos elegidos que siguen pendientes. */
    fun totalElegido(cuenta: CuentaDeLaFamilia, elegidos: Set<String>): Long =
        cuenta.hijos.sumOf { h -> h.pendientes.filter { it.id in elegidos }.sumOf { it.totalCentavos } }

    /** Se quita lo que ya no está pendiente (se pagó en otra pestaña o en caja). */
    fun depurar(cuenta: CuentaDeLaFamilia, elegidos: Set<String>): Set<String> {
        val vivos = cuenta.hijos.flatMap { h -> h.pendientes.map { it.id } }.toSet()
        return elegidos.intersect(vivos)
    }

    /** Si el medio no admite el monto, por qué; `null` = se puede. */
    fun impedimento(medio: String, totalCentavos: Long, elegidos: Int): String? = when {
        elegidos == 0 -> "Elige al menos un cargo."
        elegidos > 24 -> "Puedes pagar hasta 24 cargos a la vez."
        medio == "STRIPE" && totalCentavos < MINIMO_TARJETA_CENTAVOS ->
            "Con tarjeta el mínimo es \$10.00. Págalo en caja o junta otro cargo."
        else -> null
    }

    fun etiquetaMedio(medio: String): String = when (medio) {
        "STRIPE" -> "tarjeta"
        "MERCADOPAGO" -> "Mercado Pago"
        else -> medio
    }

    private val zonaColegio: ZoneId = ZoneId.of("America/Mexico_City")
    private val formatoFecha = DateTimeFormatter.ofPattern("d MMM yyyy", Locale.forLanguageTag("es-MX"))

    /**
     * «2026-12-10T05:59:59Z» → «9 dic 2026». El servidor guarda el vencimiento
     * al terminar el día en México (23:59:59), que en UTC ya es el día
     * siguiente: cortar la cadena decía un día de más y la familia pagaba con
     * recargo (auditoría 02-12-2026).
     */
    fun fechaCorta(iso: String, zona: ZoneId = zonaColegio): String =
        runCatching { formatoFecha.format(Instant.parse(iso).atZone(zona)).replace(".", "") }
            .getOrElse { iso.take(10) }

    /** Solo se abre una pasarela conocida y por https: nada que llegue de otro lado. */
    fun esPasarelaValida(url: String): Boolean {
        val u = runCatching { java.net.URI(url) }.getOrNull() ?: return false
        val host = u.host?.lowercase() ?: return false
        // Dominio exacto o subdominio: «otromercadopago.com» no pasa.
        val conocidos = listOf("stripe.com", "mercadopago.com.mx", "mercadopago.com", "mercadolibre.com")
        return u.scheme == "https" && conocidos.any { host == it || host.endsWith(".$it") }
    }

    private val formato = DecimalFormat("#,##0.00", DecimalFormatSymbols(Locale.US))

    /** `123456` → «$1,234.56». Sin coma flotante: pesos y centavos por separado. */
    fun pesos(centavos: Long): String {
        val signo = if (centavos < 0) "-" else ""
        val abs = kotlin.math.abs(centavos)
        val enteros = formato.format(abs / 100).substringBefore('.')
        val resto = (abs % 100).toString().padStart(2, '0')
        return "$signo\$$enteros.$resto"
    }
}
