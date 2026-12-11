package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

/** El formulario de «Avisar que no va»: qué falta, qué se manda y qué se orienta sin bloquear. */
class BorradorDeAusenciaTest {

    private val hoy = "2026-12-11"

    private fun completo(categoria: String? = Ausencias.CATEGORIA_ENFERMEDAD, nota: String = "") =
        BorradorDeAusencia("a1", hoy, hoy, categoria, nota)

    @Test
    fun `nace de hoy a hoy y sin motivo`() {
        val b = NuevaAusencia.inicial(hoy, "a1")
        assertEquals(hoy, b.desde)
        assertEquals(hoy, b.hasta)
        assertNull(b.categoria)
        assertNotNull("falta elegir el motivo", NuevaAusencia.falta(b))
    }

    @Test
    fun `falta decir quien`() {
        assertEquals("Elige a quién avisas.", NuevaAusencia.falta(completo().copy(alumnoId = null)))
    }

    @Test
    fun `enfermedad y cita medica no piden nota, otro motivo si`() {
        assertNull(NuevaAusencia.falta(completo(Ausencias.CATEGORIA_ENFERMEDAD)))
        assertNull(NuevaAusencia.falta(completo(Ausencias.CATEGORIA_CITA_MEDICA)))
        assertNotNull(NuevaAusencia.falta(completo(Ausencias.CATEGORIA_OTRO)))
        assertNotNull("la nota en blanco no cuenta", NuevaAusencia.falta(completo(Ausencias.CATEGORIA_OTRO, "   ")))
        assertNull(NuevaAusencia.falta(completo(Ausencias.CATEGORIA_OTRO, "Viaje familiar")))
    }

    @Test
    fun `la nota no pasa de 300`() {
        assertNotNull(NuevaAusencia.falta(completo(Ausencias.CATEGORIA_OTRO, "x".repeat(301))))
        assertNull(NuevaAusencia.falta(completo(Ausencias.CATEGORIA_OTRO, "x".repeat(300))))
    }

    @Test
    fun `un rango del reves no se manda`() {
        val b = completo().copy(desde = "2026-12-12", hasta = "2026-12-10")
        assertEquals("La fecha de fin es anterior a la de inicio.", NuevaAusencia.falta(b))
        assertNull("y no hay guia que repetir", NuevaAusencia.guia(b, hoy))
    }

    @Test
    fun `mover el inicio mas alla del fin arrastra el fin`() {
        val b = NuevaAusencia.conDesde(completo(), "2026-12-14")
        assertEquals("2026-12-14", b.desde)
        assertEquals("2026-12-14", b.hasta)
        // Mover el fin antes del inicio arrastra el inicio.
        val c = NuevaAusencia.conHasta(completo(), "2026-12-09")
        assertEquals("2026-12-09", c.desde)
        assertEquals("2026-12-09", c.hasta)
        // Un movimiento que deja el rango en orden no toca el otro extremo.
        val d = NuevaAusencia.conHasta(completo(), "2026-12-13")
        assertEquals(hoy, d.desde)
        assertEquals("2026-12-13", d.hasta)
    }

    @Test
    fun `la guia orienta pero no bloquea`() {
        val largo = completo().copy(hasta = "2026-12-20")
        assertNull("mandarlo no esta bloqueado", NuevaAusencia.falta(largo))
        assertNotNull(NuevaAusencia.guia(largo, hoy))
        val viejo = completo().copy(desde = "2026-12-01", hasta = "2026-12-01")
        assertNull(NuevaAusencia.falta(viejo))
        assertNotNull(NuevaAusencia.guia(viejo, hoy))
        assertNull(NuevaAusencia.guia(completo(), hoy))
    }

    @Test
    fun `la nota que se manda va recortada y vacia es nula`() {
        assertNull(NuevaAusencia.notaParaEnviar(completo(nota = "   ")))
        assertEquals("Fiebre", NuevaAusencia.notaParaEnviar(completo(nota = "  Fiebre ")))
    }

    @Test
    fun `los dias se dicen en singular y plural`() {
        assertEquals("1 día", NuevaAusencia.diasEnPalabras(completo()))
        assertEquals("3 días", NuevaAusencia.diasEnPalabras(completo().copy(hasta = "2026-12-13")))
    }
}
