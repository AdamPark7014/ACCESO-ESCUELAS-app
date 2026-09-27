package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * «¿Cuánto debo, y por cuál de mis hijos?», comprobado.
 *
 * Espejo de `apps/web/app/familia/_piezas/cargos.ts`. Cada prueba se nombra por
 * lo que le pasaría a una familia si fallara.
 */
class DeudaDeLaFamiliaTest {

    private val ana = HijoDelPortal("a1", "Ana Ruiz", "PRIMARIA", "g1", "3-A")
    private val luis = HijoDelPortal("a2", "Luis Ruiz", "SECUNDARIA", "g2", "1-B")
    private val sofia = HijoDelPortal("a3", "Sofía Ruiz", "PREESCOLAR", "g3", "K-2")

    private fun cargo(
        id: String,
        alumnoId: String?,
        centavos: Long,
        estado: String = "PENDIENTE",
        ciclo: String? = "2026-2027",
        cicloId: String? = "c2026",
        creadoEn: String? = "2026-08-01T00:00:00Z",
    ) = CargoDelPortal(id, alumnoId, centavos, estado, cicloId, ciclo, creadoEn)

    @Test
    fun `una familia al corriente no debe nada y no se le inventan renglones`() {
        val d = Cargos.deudaPorHijo(listOf(cargo("x1", "a1", 50_000, estado = "PAGADO")), listOf(ana))
        assertEquals(0L, d.totalCentavos)
        assertTrue(d.porHijo.isEmpty())
    }

    @Test
    fun `un cargo condonado ya no se le cobra a la familia`() {
        val d = Cargos.deudaPorHijo(
            listOf(cargo("x1", "a1", 50_000, estado = "CONDONADO")),
            listOf(ana),
        )
        assertEquals(0L, d.totalCentavos)
    }

    @Test
    fun `lo vencido sigue siendo deuda y no desaparece de la cuenta`() {
        val d = Cargos.deudaPorHijo(listOf(cargo("x1", "a1", 50_000, estado = "VENCIDO")), listOf(ana))
        assertEquals(50_000L, d.totalCentavos)
        assertTrue(d.porHijo.single().hayVencido)
    }

    @Test
    fun `con tres hijos, el tercero no desaparece por culpa de los cargos de sus hermanos`() {
        // El defecto de la web: recortar a los cuatro primeros cargos del montón
        // dejaba a la madre sin saber cuánto debía por el pequeño.
        val cargos = listOf(
            cargo("l1", "a2", 90_000), cargo("l2", "a2", 80_000),
            cargo("l3", "a2", 70_000), cargo("l4", "a2", 60_000),
            cargo("a1c", "a1", 50_000),
            cargo("s1", "a3", 40_000),
        )
        val d = Cargos.deudaPorHijo(cargos, listOf(ana, luis, sofia))
        assertEquals(listOf("a1", "a2", "a3"), d.porHijo.map { it.hijoId })
        assertEquals(40_000L, d.porHijo.single { it.hijoId == "a3" }.totalCentavos)
    }

    @Test
    fun `el total es el total, aunque el desglose de un hijo se recorte`() {
        val cargos = (1..6).map { cargo("c$it", "a2", 10_000L * it) }
        val d = Cargos.deudaPorHijo(cargos, listOf(luis))
        assertEquals(210_000L, d.totalCentavos)
        assertEquals(6, d.cuantos)
        val fila = d.porHijo.single()
        assertEquals(3, fila.visibles.size)
        assertEquals(3, fila.ocultos)
        assertEquals(210_000L, fila.totalCentavos)
    }

    @Test
    fun `si solo caben tres cargos, se enseñan los tres que mas pesan en la cuenta`() {
        val cargos = listOf(
            cargo("c1", "a2", 10_000), cargo("c2", "a2", 90_000),
            cargo("c3", "a2", 50_000), cargo("c4", "a2", 70_000),
        )
        val fila = Cargos.deudaPorHijo(cargos, listOf(luis)).porHijo.single()
        assertEquals(listOf(90_000L, 70_000L, 50_000L), fila.visibles.map { it.montoCentavos })
    }

    @Test
    fun `el hijo que no debe nada no ocupa una linea del telefono`() {
        val d = Cargos.deudaPorHijo(listOf(cargo("c1", "a2", 10_000)), listOf(ana, luis))
        assertEquals(listOf("a2"), d.porHijo.map { it.hijoId })
    }

    @Test
    fun `un cargo de un alumno que ya no esta en el expediente no se pierde ni se atribuye mal`() {
        val d = Cargos.deudaPorHijo(
            listOf(cargo("c1", "a1", 10_000), cargo("c2", "FANTASMA", 5_000)),
            listOf(ana),
        )
        assertEquals(15_000L, d.totalCentavos)
        val residual = d.porHijo.last()
        assertNull(residual.hijoId)
        assertEquals("Otros cargos del expediente", residual.hijo)
        // Y va al final: los hijos con nombre abren la lista.
        assertEquals("a1", d.porHijo.first().hijoId)
    }

    @Test
    fun `un cargo sin alumno tampoco se le carga al primer hijo`() {
        val d = Cargos.deudaPorHijo(listOf(cargo("c1", null, 7_000)), listOf(ana))
        assertNull(d.porHijo.single().hijoId)
    }

    @Test
    fun `el ambar solo se enciende cuando de verdad hay algo vencido`() {
        val d = Cargos.deudaPorHijo(listOf(cargo("c1", "a1", 10_000)), listOf(ana))
        assertFalse(d.porHijo.single().hayVencido)
    }

    @Test
    fun `sumar en centavos enteros no produce el descuadre de un peso`() {
        // Tres cargos de 33,33 pesos. En coma flotante esto da 99.99000000000001.
        val cargos = listOf(cargo("c1", "a1", 3_333), cargo("c2", "a1", 3_333), cargo("c3", "a1", 3_333))
        assertEquals(9_999L, Cargos.deudaPorHijo(cargos, listOf(ana)).totalCentavos)
    }

    // ── El ciclo, que es la única puerta que tiene el tutor ───────────────

    @Test
    fun `sin ningun cargo del hijo no se inventa un ciclo con el que pedir promedios`() {
        assertNull(Cargos.cicloDelHijo(listOf(cargo("c1", "a2", 100)), "a1"))
    }

    @Test
    fun `el ciclo del hijo sale de su cargo mas reciente, no del de su hermano`() {
        val cargos = listOf(
            cargo("c1", "a1", 100, cicloId = "viejo", creadoEn = "2024-08-01T00:00:00Z"),
            cargo("c2", "a1", 100, cicloId = "nuevo", creadoEn = "2026-08-01T00:00:00Z"),
            cargo("c3", "a2", 100, cicloId = "deLuis", creadoEn = "2027-08-01T00:00:00Z"),
        )
        assertEquals("nuevo", Cargos.cicloDelHijo(cargos, "a1"))
    }
}
