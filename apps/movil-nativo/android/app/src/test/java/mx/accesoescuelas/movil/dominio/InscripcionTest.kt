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
        assertTrue(Inscripcion.esChoque(s))
        assertFalse(Inscripcion.esChoque(sec("3", rechazos = listOf(RechazoDeSeccion("SIN_CUPO", "Ya no hay lugares.")))))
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
    fun `la ventana se dice en un solo renglon`() {
        assertEquals("Abierta hasta el 12 dic · bajas al 17 dic", Inscripcion.lineaDeVentana(proy()))
        assertEquals("Tu cita abre el 9 dic", Inscripcion.lineaDeVentana(proy(abierta = false)))
    }

    @Test
    fun `el resumen de lo inscrito cabe plegado`() {
        val a = MateriaInscrita("c1", "Cálculo I", "1001", 8, null, emptyList())
        val b = MateriaInscrita("c2", "Álgebra", "1004", 6, null, emptyList())
        val c = MateriaInscrita("c3", "Ética", "3001", 4, null, emptyList())
        assertEquals("Cálculo I · 8 créditos", Inscripcion.resumenInscritas(proy().copy(inscritas = listOf(a))))
        assertEquals("Cálculo I, Álgebra y Ética · 8 créditos", Inscripcion.resumenInscritas(proy().copy(inscritas = listOf(a, b, c))))
    }

    @Test
    fun `avisos tras inscribir y dar de baja`() {
        assertEquals("Ya llevas Álgebra · 8 de 20 créditos", Inscripcion.avisoInscrita("Álgebra", proy()))
        assertEquals("Ya llevas Álgebra", Inscripcion.avisoInscrita("Álgebra", null))
        assertEquals("Volvió Álgebra · 8 de 20 créditos", Inscripcion.avisoDeshecho("Álgebra", proy()))
        assertEquals("Baja de Álgebra · 8 de 20 créditos", Inscripcion.avisoBaja("Álgebra", proy()))
        assertEquals("Baja de Álgebra", Inscripcion.avisoBaja("Álgebra", null))
    }

    @Test
    fun `la baja dice las cifras antes de confirmar`() {
        val m = MateriaInscrita("c1", "Álgebra", "1004", 6, null, emptyList())
        assertEquals(
            "Pasas de 8 a 2 créditos y tu costo estimado baja de \$7,600.00 a \$1,900.00. Si la sección se llena, puede que ya no vuelvas a entrar.",
            Inscripcion.textoBaja(proy(), m),
        )
    }

    private fun materia(id: String, semestre: Int, vararg secciones: SeccionParaInscribir) =
        MateriaParaInscribir(id, id, null, semestre, 8, true, false, emptyList(), secciones.toList())

    private val choque = listOf(RechazoDeSeccion("CHOQUE", "Choca con Programación I (NRC 1003)."))

    @Test
    fun `un solo boton lleno - la primera seccion que se puede tomar en el orden del plan`() {
        val p = proy(materias = listOf(materia("b", 2, sec("4")), materia("a", 1, sec("1", rechazos = choque), sec("2"))))
        assertEquals("2", Inscripcion.sugerida(p))
        assertNull(Inscripcion.sugerida(proy(abierta = false, materias = p.materias)))
    }

    @Test
    fun `si choca se ofrece otra seccion de la misma materia que si cabe`() {
        val p = proy()
        val m = materia("a", 1, sec("1", rechazos = choque), sec("2", rechazos = choque), sec("3"))
        assertEquals("3", Inscripcion.alternativa(p, m, m.secciones[0])?.id)
        // Una sola vez por materia: la segunda sección que choca no repite el botón.
        assertNull(Inscripcion.alternativa(p, m, m.secciones[1]))
        assertNull(Inscripcion.alternativa(p, m, m.secciones[2]))
        assertEquals("Sí cabe la NRC 1003 (Lun 8:00–9:30).", Inscripcion.textoAlternativa(m.secciones[2]))
        assertEquals("Sí cabe Cálculo I (Lun 8:00–9:30).", Inscripcion.textoAlternativa(m.secciones[2].copy(nrc = null)))
        val sinSalida = materia("a", 1, sec("1", rechazos = choque), sec("2", rechazos = choque))
        assertNull(Inscripcion.alternativa(p, sinSalida, sinSalida.secciones[0]))
        // Sin choque (por ejemplo, sin cupo) no se sugiere nada: el motivo es otro.
        val llena = materia("a", 1, sec("1", rechazos = listOf(RechazoDeSeccion("SIN_CUPO", "Ya no hay lugares."))), sec("2"))
        assertNull(Inscripcion.alternativa(p, llena, llena.secciones[0]))
    }

    @Test
    fun `en una materia inscrita solo se ve la seccion propia`() {
        val m = materia("a", 1, sec("1"), sec("2", inscrita = true))
        assertEquals(listOf("2"), Inscripcion.seccionesVisibles(proy(), m).map { it.id })
        assertEquals(listOf("1", "3"), Inscripcion.seccionesVisibles(proy(), materia("a", 1, sec("1"), sec("3"))).map { it.id })
        // Primero las que se pueden tomar; las que chocan, después con su porqué.
        val conChoque = materia("a", 1, sec("1", rechazos = choque), sec("2"))
        assertEquals(listOf("2", "1"), Inscripcion.seccionesVisibles(proy(), conChoque).map { it.id })
    }
}
