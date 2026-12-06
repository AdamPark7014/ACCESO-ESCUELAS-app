package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.Instant

/** Las fechas de «Mensajes» y «Comunicados»: el día es el del colegio (hora de México), no el del teléfono. */
class FechasDeComunicacionTest {

    /** Sábado 5 de diciembre de 2026, 12:00 en México (18:00 UTC; México ya no cambia de horario). */
    private val ahora = Instant.parse("2026-12-05T18:00:00Z")

    @Test
    fun `el dia es el de Mexico aunque en UTC ya sea otro`() {
        // 01:30 UTC del sábado = 19:30 del viernes en México.
        assertEquals("2026-12-04", FechasDeComunicacion.claveDeDia("2026-12-05T01:30:00Z"))
        assertEquals("2026-12-05", FechasDeComunicacion.claveDeDia("2026-12-05T15:00:00Z"))
    }

    @Test
    fun `una fecha ilegible no tumba nada`() {
        assertNull(FechasDeComunicacion.claveDeDia("no es fecha"))
        assertEquals("", FechasDeComunicacion.marcaDeLista("basura", ahora))
        assertEquals("", FechasDeComunicacion.fechaCorta("basura"))
        assertEquals("", FechasDeComunicacion.hora("basura"))
        assertEquals("no-es-clave", FechasDeComunicacion.etiquetaDeDia("no-es-clave", ahora))
    }

    @Test
    fun `el separador de dia dice Hoy Ayer o el dia de la semana`() {
        assertEquals("Hoy", FechasDeComunicacion.etiquetaDeDia("2026-12-05", ahora))
        assertEquals("Ayer", FechasDeComunicacion.etiquetaDeDia("2026-12-04", ahora))
        assertEquals("Miércoles", FechasDeComunicacion.etiquetaDeDia("2026-12-02", ahora))
        assertEquals("Domingo", FechasDeComunicacion.etiquetaDeDia("2026-11-29", ahora))
    }

    @Test
    fun `pasada la semana el separador es la fecha y con otro anio lo lleva`() {
        assertEquals("28 de noviembre", FechasDeComunicacion.etiquetaDeDia("2026-11-28", ahora))
        assertEquals("5 de enero", FechasDeComunicacion.etiquetaDeDia("2026-01-05", ahora))
        assertEquals("5 de diciembre de 2025", FechasDeComunicacion.etiquetaDeDia("2025-12-05", ahora))
    }

    @Test
    fun `un dia del futuro por un reloj adelantado se lee como hoy`() {
        assertEquals("Hoy", FechasDeComunicacion.etiquetaDeDia("2026-12-09", ahora))
    }

    @Test
    fun `la marca de la lista es la hora si es de hoy`() {
        assertEquals("9:15 a.m.", FechasDeComunicacion.marcaDeLista("2026-12-05T15:15:00Z", ahora))
        assertEquals("3:45 p.m.", FechasDeComunicacion.hora("2026-12-05T21:45:00Z"))
    }

    @Test
    fun `la marca de la lista es Ayer luego el dia y luego la fecha corta`() {
        assertEquals("Ayer", FechasDeComunicacion.marcaDeLista("2026-12-04T20:00:00Z", ahora))
        assertEquals("Miércoles", FechasDeComunicacion.marcaDeLista("2026-12-02T20:00:00Z", ahora))
        assertEquals("28 nov 2026", FechasDeComunicacion.marcaDeLista("2026-11-28T20:00:00Z", ahora))
    }

    @Test
    fun `la fecha corta lleva mes de tres letras y anio`() {
        assertEquals("5 dic 2026", FechasDeComunicacion.fechaCorta("2026-12-05T18:00:00Z"))
        assertEquals("1 ene 2027", FechasDeComunicacion.fechaCorta("2027-01-01T12:00:00+00:00"))
    }
}
