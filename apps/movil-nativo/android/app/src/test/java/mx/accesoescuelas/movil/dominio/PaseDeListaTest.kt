package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** El pase de lista del maestro: mismas decisiones que `mi-jornada.ts` de la web. */
class PaseDeListaTest {

    private fun paso(id: String, clas: String?, origen: String? = null, sentido: String = "ENTRADA", hora: String = "2026-12-02T14:00:00Z") =
        PasoDelAlumno(id, hora, sentido, clas, origen)

    @Test
    fun `un retardo no es una falta`() {
        assertEquals(EstadoEnLista.RETARDO, PaseDeLista.estado(listOf(paso("a", "RETARDO"))))
        assertEquals(EstadoEnLista.FALTA, PaseDeLista.estado(emptyList()))
    }

    @Test
    fun `un paso a mano cuenta como asistencia y no se vuelve a marcar`() {
        val l = PaseDeLista.lista(listOf("a" to "Ana"), listOf(paso("a", null, origen = "MANUAL")))
        assertEquals(EstadoEnLista.MARCADO_A_MANO, l[0].estado)
        assertFalse(l[0].marcable)
    }

    @Test
    fun `solo se ofrece marcar a quien falta o el lector descartó`() {
        val l = PaseDeLista.lista(
            listOf("a" to "Ana", "b" to "Beto", "c" to "Carla", "d" to "Dani"),
            listOf(paso("b", "ENTRADA"), paso("c", "NINGUNA"), paso("d", null, sentido = "SALIDA")),
        )
        val porId = l.associateBy { it.alumnoId }
        assertTrue(porId.getValue("a").marcable)
        assertFalse(porId.getValue("b").marcable)
        assertTrue(porId.getValue("c").marcable)
        assertEquals(EstadoEnLista.SIN_ENTRADA, porId.getValue("d").estado)
        // Primero quien falta.
        assertEquals("a", l.first().alumnoId)
    }

    @Test
    fun `el motivo pide al menos tres letras`() {
        assertFalse(PaseDeLista.motivoValido("  ok "))
        assertTrue(PaseDeLista.motivoValido("Lector apagado"))
    }
}
