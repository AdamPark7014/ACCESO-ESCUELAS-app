package mx.accesoescuelas.movil.dominio

import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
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
)

data class CuentaDeLaFamilia(
    val hijos: List<HijoConCuenta>,
    val totalHoyCentavos: Long,
    val vencidoCentavos: Long,
    /** Pasarelas conectadas por el colegio. Vacía = solo se paga en caja. */
    val mediosEnLinea: List<String>,
)

object Colegiaturas {

    /** Mínimo de Stripe para cobrar con tarjeta: $10.00 (el servidor lo exige igual). */
    const val MINIMO_TARJETA_CENTAVOS = 1_000L

    /** Lo vencido de todos los hijos: lo que urge pagar. */
    fun seleccionInicial(cuenta: CuentaDeLaFamilia): Set<String> =
        cuenta.hijos.flatMap { h -> h.pendientes.filter { it.vencido }.map { it.id } }.toSet()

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
        "STRIPE" -> "Tarjeta"
        "MERCADOPAGO" -> "Mercado Pago"
        else -> medio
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
