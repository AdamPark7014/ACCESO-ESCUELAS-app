package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Test

/** Las mismas pruebas que `packages/dominio/src/horas.spec.ts`. */
class HorasTest {
    @Test
    fun `sin cero inicial, en 24 h`() {
        assertEquals("8:05", Horas.sinCero("08:05"))
        assertEquals("0:30", Horas.sinCero("00:30"))
        assertEquals("13:00", Horas.sinCero("13:00"))
    }

    @Test
    fun `un rango se escribe con raya`() {
        assertEquals("8:00–9:30", Horas.rango("08:00", "09:30"))
        assertEquals("12:00–13:30", Horas.rango("12:00", "13:30"))
    }
}
