package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Pagos de colegiaturas en la app, comprobados. Cada prueba se nombra por lo
 * que le pasaría a una familia si fallara.
 */
class ColegiaturasTest {

    private fun cargo(id: String, total: Long, vencido: Boolean) = CargoPorPagar(
        id = id, descripcion = "Colegiatura $id", venceEn = "2026-12-10T05:59:59.000Z", moneda = "MXN",
        baseCentavos = total, descuentoCentavos = 0, recargoCentavos = 0, totalCentavos = total, vencido = vencido,
    )

    private val cuenta = CuentaDeLaFamilia(
        hijos = listOf(
            HijoConCuenta("a1", "Ana Ruiz", "3-A", listOf(cargo("c1", 485_000, true), cargo("c2", 485_000, false)), emptyList()),
            HijoConCuenta("a2", "Luis Ruiz", "1-B", listOf(cargo("c3", 562_050, true)), emptyList()),
        ),
        totalHoyCentavos = 1_047_050,
        vencidoCentavos = 1_047_050,
        mediosEnLinea = listOf("STRIPE", "MERCADOPAGO"),
    )

    @Test
    fun `lo vencido de todos los hijos viene marcado y lo que no vence no`() {
        assertEquals(setOf("c1", "c3"), Colegiaturas.seleccionInicial(cuenta))
    }

    @Test
    fun `el total se suma en centavos enteros sin descuadre`() {
        assertEquals(1_047_050L, Colegiaturas.totalElegido(cuenta, setOf("c1", "c3")))
        assertEquals("\$10,470.50", Colegiaturas.pesos(1_047_050))
    }

    @Test
    fun `lo que ya se pagó en caja sale de lo elegido al recargar`() {
        val despues = cuenta.copy(hijos = listOf(cuenta.hijos[0]))
        assertEquals(setOf("c1"), Colegiaturas.depurar(despues, setOf("c1", "c3")))
    }

    @Test
    fun `con tarjeta no se intenta cobrar menos de diez pesos`() {
        assertNotNull(Colegiaturas.impedimento("STRIPE", 999, 1))
        assertNull(Colegiaturas.impedimento("MERCADOPAGO", 999, 1))
        assertNotNull(Colegiaturas.impedimento("STRIPE", 50_000, 0))
        assertNull(Colegiaturas.impedimento("STRIPE", 50_000, 2))
    }

    @Test
    fun `los pesos se escriben como en un recibo`() {
        assertEquals("\$0.05", Colegiaturas.pesos(5))
        assertEquals("\$1,234,567.89", Colegiaturas.pesos(123_456_789))
        assertEquals("-\$12.00", Colegiaturas.pesos(-1_200))
    }
}
