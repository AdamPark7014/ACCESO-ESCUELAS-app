package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.Instant
import java.time.ZoneId

class FechasLegiblesTest {

    @Test
    fun `una fecha corta es dia y mes`() {
        assertEquals("8 dic", FechasLegibles.corta("2026-12-08"))
        assertEquals("1 ene", FechasLegibles.corta("2027-01-01"))
        assertEquals("8 dic", FechasLegibles.corta("2026-12-08T10:00:00.000Z"))
    }

    @Test
    fun `el anio solo sale cuando es otro`() {
        assertEquals("8 dic", FechasLegibles.corta("2026-12-08", hoy = "2026-12-11"))
        assertEquals("8 dic 2025", FechasLegibles.corta("2025-12-08", hoy = "2026-12-11"))
    }

    @Test
    fun `una fecha que no se entiende se devuelve tal cual`() {
        assertEquals("pronto", FechasLegibles.corta("pronto"))
    }

    @Test
    fun `los rangos se acortan cuando comparten mes`() {
        assertEquals("8 dic", FechasLegibles.rango("2026-12-08", "2026-12-08"))
        assertEquals("8 al 10 dic", FechasLegibles.rango("2026-12-08", "2026-12-10"))
        assertEquals("30 nov al 2 dic", FechasLegibles.rango("2026-11-30", "2026-12-02"))
        assertEquals("a al b", FechasLegibles.rango("a", "b"))
    }

    @Test
    fun `el dia del colegio no es el dia en UTC`() {
        val mexico = ZoneId.of("America/Mexico_City")
        assertEquals("2026-12-11", FechasLegibles.diaEscolar("2026-12-12T03:30:00.000Z", mexico))
        assertEquals("2026-12-12", FechasLegibles.diaEscolar("2026-12-12T03:30:00.000Z", ZoneId.of("UTC")))
        assertNull(FechasLegibles.diaEscolar("nada", mexico))
    }

    @Test
    fun `cuando dice hoy, ayer o la fecha, con la hora del colegio`() {
        val mexico = ZoneId.of("America/Mexico_City")
        val ahora = Instant.parse("2026-12-11T18:00:00Z")
        assertEquals("Hoy · 7:42 a.m.", FechasLegibles.cuando("2026-12-11T13:42:00.000Z", mexico, ahora))
        assertEquals("Ayer · 12:00 p.m.", FechasLegibles.cuando("2026-12-10T18:00:00.000Z", mexico, ahora))
        assertEquals("3 dic · 8:00 a.m.", FechasLegibles.cuando("2026-12-03T14:00:00.000Z", mexico, ahora))
    }

    @Test
    fun `un dia en palabras`() {
        assertEquals("Hoy", FechasLegibles.diaEnPalabras("2026-12-11", "2026-12-11"))
        assertEquals("Ayer", FechasLegibles.diaEnPalabras("2026-12-10", "2026-12-11"))
        assertEquals("5 dic", FechasLegibles.diaEnPalabras("2026-12-05", "2026-12-11"))
    }
}
