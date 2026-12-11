package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** La lista de entradas del maestro y su pase a mano: mismas decisiones y textos que `jornada-docente.ts` de la web. */
class PaseDeListaTest {

    private fun paso(id: String, clas: String?, origen: String? = null, sentido: String = "ENTRADA") =
        PasoDelAlumno(id, "2026-12-02T14:00:00Z", sentido, clas, origen)

    @Test
    fun `un retardo no es una falta y una entrada sin juzgar no es presente`() {
        assertEquals(EstadoEnLista.RETARDO, PaseDeLista.estado(listOf(paso("a", "RETARDO"))))
        assertEquals(EstadoEnLista.FALTA, PaseDeLista.estado(emptyList()))
        assertEquals(EstadoEnLista.SIN_CLASIFICAR, PaseDeLista.estado(listOf(paso("a", null))))
        assertEquals("Sin registro", PaseDeLista.etiqueta(EstadoEnLista.FALTA))
        assertEquals("Entró tarde", PaseDeLista.etiqueta(EstadoEnLista.RETARDO))
    }

    @Test
    fun `un paso a mano cuenta como asistencia, nunca como puntualidad`() {
        val l = PaseDeLista.lista(listOf("a" to "Ana"), listOf(paso("a", null, origen = "MANUAL")))
        assertEquals(EstadoEnLista.MARCADO_A_MANO, l[0].estado)
        assertEquals("Entrada a mano", PaseDeLista.etiqueta(EstadoEnLista.MARCADO_A_MANO))
    }

    @Test
    fun `quien falta va primero y una salida sin entrada se dice`() {
        val l = PaseDeLista.lista(
            listOf("a" to "Ana", "b" to "Beto", "c" to "Carla", "d" to "Dani"),
            listOf(paso("b", "ENTRADA"), paso("c", "NINGUNA"), paso("d", null, sentido = "SALIDA")),
        )
        val porId = l.associateBy { it.alumnoId }
        assertEquals(EstadoEnLista.FALTA, porId.getValue("a").estado)
        assertEquals(EstadoEnLista.PRESENTE, porId.getValue("b").estado)
        assertEquals(EstadoEnLista.DESCARTADO, porId.getValue("c").estado)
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
    fun `los grupos se ordenan por nombre en español`() {
        val gs = listOf("Beta", "alfa", "Álamo").map { GrupoDelMaestro(it, it, emptyList(), emptyList()) }
        assertEquals(listOf("Álamo", "alfa", "Beta"), PaseDeLista.ordenarPorNombre(gs).map { it.nombre })
    }

    @Test
    fun `solo se ofrece marcar presente a quien no tiene paso o a quien el lector descarto`() {
        assertTrue(PaseDeLista.sePuedeMarcar(EstadoEnLista.FALTA))
        assertTrue(PaseDeLista.sePuedeMarcar(EstadoEnLista.DESCARTADO))
        listOf(
            EstadoEnLista.RETARDO,
            EstadoEnLista.PRESENTE,
            EstadoEnLista.SIN_CLASIFICAR,
            EstadoEnLista.MARCADO_A_MANO,
            EstadoEnLista.SIN_ENTRADA,
        ).forEach { assertFalse("$it", PaseDeLista.sePuedeMarcar(it)) }
    }

    @Test
    fun `quien ya se marco a mano deja de ofrecerse y cuenta como presente en su grupo`() {
        val g = GrupoDelMaestro(
            "g", "3o A", emptyList(),
            PaseDeLista.lista(listOf("a" to "Ana", "b" to "Beto"), listOf(paso("a", null, origen = "MANUAL"))),
        )
        assertEquals(1, g.presentes)
        assertFalse(PaseDeLista.sePuedeMarcar(g.alumnos.first { it.alumnoId == "a" }.estado))
        assertTrue(PaseDeLista.sePuedeMarcar(g.alumnos.first { it.alumnoId == "b" }.estado))
        assertEquals(1, PortadaDelMaestro.sinEntrar(JornadaDelMaestro("2026-12-11", listOf(g))))
    }

    @Test
    fun `el motivo pide al menos tres letras sin contar espacios`() {
        assertFalse(PaseDeLista.motivoValido(""))
        assertFalse(PaseDeLista.motivoValido("  x "))
        assertTrue(PaseDeLista.motivoValido("lector"))
    }

    @Test
    fun `lo que se le dice al maestro tras marcar a mano`() {
        assertEquals("Ana quedó presente. Se avisó a su familia.", PaseDeLista.textoDeResultado("Ana", ResultadoDelPase(1, 0, 1)))
        assertEquals("Ana quedó presente.", PaseDeLista.textoDeResultado("Ana", ResultadoDelPase(1, 0, 0)))
        assertEquals("Ana ya tenía registro de hoy: no se duplicó.", PaseDeLista.textoDeResultado("Ana", ResultadoDelPase(0, 1, 0)))
        assertEquals("No se registró a Ana.", PaseDeLista.textoDeResultado("Ana", ResultadoDelPase(0, 0, 0)))
    }
}
