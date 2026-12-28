package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

/** La cuota de acceso en el estado de cuenta. Los mismos casos en `CuotaDeAccesoTests.swift`. */
class CuotaDeAccesoTest {

    private fun cuota(id: String, alumno: String, estado: String, pagadoEn: String? = null) =
        CuotaDelHijo(id, alumno, "Ana Ruiz", "Cuota de acceso 2026-2027", 20_000, estado, pagadoEn)

    private val colegiatura = CargoPorPagar("c1", "Colegiatura diciembre", "2026-12-10T05:59:59.000Z", "MXN", 485_000, 0, 0, 485_000, true)

    private fun cuenta(pendientes: List<CargoPorPagar> = emptyList(), pagados: List<PagoHecho> = emptyList()) = CuentaDeLaFamilia(
        hijos = listOf(HijoConCuenta("a1", "Ana Ruiz", "3-A", pendientes, pagados)),
        totalHoyCentavos = pendientes.sumOf { it.totalCentavos },
        vencidoCentavos = pendientes.filter { it.vencido }.sumOf { it.totalCentavos },
        mediosEnLinea = emptyList(),
    )

    @Test
    fun `quien solo debe la cuota no sale al corriente`() {
        val c = CuotaDeAcceso.unir(cuenta(), listOf(cuota("q1", "a1", "PENDIENTE")), listOf("STRIPE"))
        assertEquals(20_000L, c.totalHoyCentavos)
        assertEquals(0L, c.vencidoCentavos)
        assertEquals(true, c.hijos[0].debeAlgo)
        assertEquals("por pagar", PortadaDeLaFamilia.textoDeuda(PortadaDeLaFamilia.deuda(c)!!))
    }

    @Test
    fun `la cuota se suma a la deuda pero nunca a los cargos elegidos de colegiatura`() {
        val c = CuotaDeAcceso.unir(cuenta(listOf(colegiatura)), listOf(cuota("q1", "a1", "VENCIDO")), listOf("STRIPE"))
        assertEquals(505_000L, c.totalHoyCentavos)
        assertEquals(505_000L, c.vencidoCentavos)
        assertEquals(setOf("c1"), Colegiaturas.seleccionInicial(c))
        assertEquals(485_000L, Colegiaturas.totalElegido(c, setOf("c1", "q1")))
        assertEquals(2, PortadaDeLaFamilia.deuda(c)!!.vencidos)
        assertEquals("c1", PortadaDeLaFamilia.deuda(c)!!.masViejo!!.id)
    }

    @Test
    fun `la cuota pagada pasa a lo pagado, lo mas reciente arriba`() {
        val antes = PagoHecho("p1", "Colegiatura noviembre", "2026-11-05T16:30:00.000Z", 485_000)
        val c = CuotaDeAcceso.unir(cuenta(pagados = listOf(antes)), listOf(cuota("q1", "a1", "PAGADO", "2026-12-28T16:30:00.000Z")), emptyList())
        assertEquals(0L, c.totalHoyCentavos)
        assertFalse(c.hijos[0].debeAlgo)
        assertEquals(listOf("q1", "p1"), c.hijos[0].pagados.map { it.id })
    }

    @Test
    fun `un hijo que solo tiene cuota tambien sale`() {
        val c = CuotaDeAcceso.unir(cuenta(), listOf(cuota("q2", "a2", "PENDIENTE")), listOf("STRIPE"))
        assertEquals(listOf("a1", "a2"), c.hijos.map { it.alumnoId })
        assertEquals(listOf("a2", "a1"), Colegiaturas.conPendientesPrimero(c.hijos).map { it.alumnoId })
        assertEquals("q2", CuotaDeAcceso.buscar(c, "q2")!!.id)
        assertNull(CuotaDeAcceso.buscar(c, "otra"))
    }
}
