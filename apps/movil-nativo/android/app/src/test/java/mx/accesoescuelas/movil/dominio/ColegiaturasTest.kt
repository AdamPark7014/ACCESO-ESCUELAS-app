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
    fun `los hijos con cargos pendientes van antes que los que no deben nada y respetan su orden`() {
        val sinDeuda = HijoConCuenta("a0", "Diego Flores", "1-A", emptyList(), listOf(PagoHecho("p1", "Colegiatura", "2026-12-01T12:00:00Z", 320_000)))
        val otroSinDeuda = HijoConCuenta("a9", "Eva Ruiz", "2-A", emptyList(), emptyList())
        val ordenados = Colegiaturas.conPendientesPrimero(listOf(sinDeuda, cuenta.hijos[0], otroSinDeuda, cuenta.hijos[1]))
        assertEquals(listOf("a1", "a2", "a0", "a9"), ordenados.map { it.alumnoId })
        assertEquals(emptyList<HijoConCuenta>(), Colegiaturas.conPendientesPrimero(emptyList()))
        val porVencer = HijoConCuenta("a5", "Hugo Flores", "2-A", listOf(cargo("c5", 320_000, vencido = false)), emptyList())
        assertEquals(listOf("a1", "a5", "a0"), Colegiaturas.conPendientesPrimero(listOf(sinDeuda, porVencer, cuenta.hijos[0])).map { it.alumnoId })
    }

    @Test
    fun `la barra dice que se paga cuando es un solo cargo`() {
        val hijo = cuenta.hijos[0]
        val esperado = PortadaDeLaFamilia.nombreDePila(hijo.nombre) + " · " + hijo.pendientes.first { it.id == "c1" }.descripcion
        assertEquals(esperado, Colegiaturas.queSePaga(cuenta, setOf("c1")))
        assertEquals("2 cargos", Colegiaturas.queSePaga(cuenta, setOf("c1", "c3")))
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

    @Test
    fun `la fecha de vencimiento es la del colegio y no un día de más`() {
        // Vence al terminar el 9 de diciembre en México: en UTC ya es el 10.
        assertEquals("9 dic 2026", Colegiaturas.fechaCorta("2026-12-10T05:59:59.000Z"))
    }

    @Test
    fun `solo se abre una pasarela conocida y por https`() {
        org.junit.Assert.assertTrue(Colegiaturas.esPasarelaValida("https://checkout.stripe.com/c/pay/cs_test_1"))
        org.junit.Assert.assertTrue(Colegiaturas.esPasarelaValida("https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=1"))
        org.junit.Assert.assertFalse(Colegiaturas.esPasarelaValida("http://checkout.stripe.com/x"))
        org.junit.Assert.assertFalse(Colegiaturas.esPasarelaValida("https://otromercadopago.com/x"))
        org.junit.Assert.assertFalse(Colegiaturas.esPasarelaValida("https://ejemplo.com/stripe.com"))
    }
}
