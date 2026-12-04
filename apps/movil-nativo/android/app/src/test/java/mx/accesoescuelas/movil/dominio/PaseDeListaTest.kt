package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** El pase de lista del maestro: mismas decisiones y textos que `mi-jornada.ts` de la web. */
class PaseDeListaTest {

    private fun paso(id: String, clas: String?, origen: String? = null, sentido: String = "ENTRADA") =
        PasoDelAlumno(id, "2026-12-02T14:00:00Z", sentido, clas, origen)

    @Test
    fun `un retardo no es una falta y una entrada sin juzgar no es presente`() {
        assertEquals(EstadoEnLista.RETARDO, PaseDeLista.estado(listOf(paso("a", "RETARDO"))))
        assertEquals(EstadoEnLista.FALTA, PaseDeLista.estado(emptyList()))
        assertEquals(EstadoEnLista.SIN_CLASIFICAR, PaseDeLista.estado(listOf(paso("a", null))))
        assertEquals("Sin registro", PaseDeLista.etiqueta(EstadoEnLista.FALTA))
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
        assertEquals("a", l.first().alumnoId)
    }

    @Test
    fun `los nombres se ordenan en español`() {
        val l = PaseDeLista.lista(listOf("z" to "Zoe", "a" to "Álvaro", "o" to "óscar"), emptyList())
        assertEquals(listOf("Álvaro", "óscar", "Zoe"), l.map { it.nombre })
    }

    @Test
    fun `un grupo callado no es lo mismo que cero presentes`() {
        fun grupo(id: String, pasos: List<PasoDelAlumno>) = GrupoDelMaestro(
            id, id, emptyList(), PaseDeLista.lista((1..6).map { "$id$it" to "Al $it" }, pasos),
        )
        val callado = grupo("A", emptyList())
        val habla = grupo("B", listOf(paso("B1", "ENTRADA")))
        val descartados = grupo("C", listOf(paso("C1", "NINGUNA")))
        assertTrue(PaseDeLista.lector(listOf(callado)) is Lector.SinSenal)
        val r = PaseDeLista.lector(listOf(callado, habla, descartados))
        assertTrue(r is Lector.Callados && r.grupos == listOf("A"))
    }

    @Test
    fun `lo más atrasado primero y los textos en singular`() {
        val c = PaseDeLista.colaPorCalificar(
            listOf(
                TareaPorCalificar("1", "B", "M", null, 2, "2026-12-05T00:00:00Z"),
                TareaPorCalificar("2", "A", "M", null, 1, "2026-11-20T00:00:00Z"),
                TareaPorCalificar("3", "C", "M", null, 3, null),
                TareaPorCalificar("4", "D", "M", null, 0, "2026-11-01T00:00:00Z"),
            ),
        )
        assertEquals(listOf("2", "1", "3"), c.map { it.tareaId })
        assertEquals("1 alumno marcado como presente.", PaseDeLista.textoResultado(1, 0))
        assertEquals("2 alumnos marcados como presentes. 1 ya tenía paso y no se duplicó.", PaseDeLista.textoResultado(2, 1))
    }

    @Test
    fun `el motivo pide al menos tres letras`() {
        assertFalse(PaseDeLista.motivoValido("  ok "))
        assertTrue(PaseDeLista.motivoValido("Lector apagado"))
    }

    @Test
    fun `la alerta medica viaja solo con quien la tiene`() {
        val l = PaseDeLista.lista(listOf("a1" to "Ana", "a2" to "Beto"), emptyList(), setOf("a2"))
        assertFalse(l.first { it.alumnoId == "a1" }.alertaMedica)
        assertTrue(l.first { it.alumnoId == "a2" }.alertaMedica)
    }
}
