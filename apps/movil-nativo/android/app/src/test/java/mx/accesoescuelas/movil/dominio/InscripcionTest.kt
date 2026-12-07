package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** La inscripción del universitario en el teléfono: mismos textos que la web, ninguna regla recalculada. */
class InscripcionTest {
    private fun sec(id: String, inscrita: Boolean = false, rechazos: List<RechazoDeSeccion> = emptyList(), lugares: Int? = 10) =
        SeccionParaInscribir(id, "100$id", "Cálculo I", "Mtra. Ochoa", 8, lugares, listOf(BloqueDeSeccion(1, "08:00", "09:30")), inscrita, rechazos)

    private fun proy(abierta: Boolean = true, bloqueos: List<BloqueoDeInscripcion> = emptyList(), materias: List<MateriaParaInscribir> = emptyList()) =
        ProyeccionDeInscripcion(
            "Primavera 2027", "2026-12-12T19:05:52Z", "2026-12-17T19:05:52Z", 20, "Sistemas 2024 (ISC-2024)", "2026-12-05T20:05:52Z",
            abierta, if (abierta) null else "Tu cita abre el 9 dic", true, bloqueos, emptyList(), 8, 95000, 760000, materias,
        )

    @Test
    fun `el horario agrupa los dias en 24 h sin cero, como la web`() {
        assertEquals(
            "Lun y Mié 8:00–9:30 · Vie 10:00–11:00",
            Inscripcion.horarioLegible(listOf(BloqueDeSeccion(1, "08:00", "09:30"), BloqueDeSeccion(3, "08:00", "09:30"), BloqueDeSeccion(5, "10:00", "11:00"))),
        )
        assertEquals("Lun, Mié y Vie 12:00–13:00", Inscripcion.horarioLegible(listOf(5, 1, 3).map { BloqueDeSeccion(it, "12:00", "13:00") }))
        assertEquals("Sin horario", Inscripcion.horarioLegible(emptyList()))
    }

    @Test
    fun `lugares en espanol`() {
        assertEquals("cupo abierto", Inscripcion.lugares(null))
        assertEquals("sin lugares", Inscripcion.lugares(0))
        assertEquals("queda 1 lugar", Inscripcion.lugares(1))
        assertEquals("quedan 12 lugares", Inscripcion.lugares(12))
    }

    @Test
    fun `solo se ofrece inscribir con ventana abierta, sin bloqueo y sin motivo en contra`() {
        val libre = sec("1")
        assertTrue(Inscripcion.sePuede(proy(), libre))
        assertFalse(Inscripcion.sePuede(proy(abierta = false), libre))
        assertFalse(Inscripcion.sePuede(proy(bloqueos = listOf(BloqueoDeInscripcion("Adeudo vencido", true))), libre))
        assertFalse(Inscripcion.sePuede(proy(), sec("2", inscrita = true)))
        assertFalse(Inscripcion.sePuede(proy(), sec("3", rechazos = listOf(RechazoDeSeccion("SIN_CUPO", "Ya no hay lugares.")))))
    }

    @Test
    fun `el prerrequisito se dice en la materia, no en cada seccion`() {
        val s = sec("1", rechazos = listOf(RechazoDeSeccion("PRERREQUISITO", "Te falta Cálculo I."), RechazoDeSeccion("CHOQUE", "Choca con NRC 1001.")))
        assertEquals("Te falta Cálculo I.", Inscripcion.motivo(s))
        assertEquals("Choca con NRC 1001.", Inscripcion.motivoVisible(s))
        assertNull(Inscripcion.motivoVisible(sec("2", rechazos = listOf(RechazoDeSeccion("PRERREQUISITO", "Te falta Cálculo I.")))))
    }

    @Test
    fun `por semestre, en orden y sin las ya acreditadas`() {
        fun m(id: String, semestre: Int, acreditada: Boolean = false) =
            MateriaParaInscribir(id, id, null, semestre, 6, true, acreditada, emptyList(), emptyList())
        val r = Inscripcion.porSemestre(listOf(m("b", 2), m("a", 1), m("x", 1, acreditada = true)))
        assertEquals(listOf(1, 2), r.map { it.first })
        assertEquals(listOf("a"), r[0].second.map { it.materiaId })
    }

    @Test
    fun `la fila del horario dice el estado en una linea`() {
        assertEquals("Inscripción · Primavera 2027" to "Abierta · llevas 8 de 20 créditos", Inscripcion.resumen(proy()))
        assertEquals("Tu cita abre el 9 dic", Inscripcion.resumen(proy(abierta = false)).second)
        assertEquals("Tienes un bloqueo", Inscripcion.resumen(proy(bloqueos = listOf(BloqueoDeInscripcion("x", false)))).second)
    }

    @Test
    fun `avisos tras inscribir y dar de baja`() {
        assertEquals("Quedaste en Álgebra (NRC 1004). Tu costo de inscripción va en \$7,600.00.", Inscripcion.avisoInscrita("Álgebra", "1004", 760000))
        assertEquals("Quedaste en Álgebra.", Inscripcion.avisoInscrita("Álgebra", null, null))
        assertEquals("Diste de baja Álgebra. Tu costo se ajusta solo.", Inscripcion.avisoBaja("Álgebra"))
    }
}
