package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * «¿Cómo va mi hijo?», comprobado.
 *
 * Espejo de `apps/web/app/familia/_piezas/academico.ts`. La prueba que más
 * importa es la que fija que un promedio **nunca** mezcla periodos: es el
 * defecto que ya produjo «3 faltas este bimestre; promedio 82» con el 82 sacado
 * de la vida escolar entera.
 */
class AcademicoTest {

    private fun nota(curso: String, periodo: String, valor: Double, nombre: String = curso) =
        CalificacionDelHijo(curso, nombre, periodo, valor, "")

    private val esteBimestre = "Bimestre 1"

    private val notas = listOf(
        nota("c1", esteBimestre, 88.0, "Español"),
        nota("c2", esteBimestre, 55.0, "Matemáticas"),
        nota("c3", esteBimestre, 72.0, "Historia"),
        nota("c1", "Bimestre 5 de 2019", 30.0, "Español"),
    )

    @Test
    fun `el promedio del bimestre no arrastra las notas de hace siete años`() {
        // (88 + 55 + 72) / 3 = 71,67. Con la de 2019 dentro serían 61,25.
        val p = Academico.promedioDelTramo(notas, esteBimestre)
        assertNotNull(p)
        assertEquals(71.67, p!!, 0.01)
    }

    @Test
    fun `sin catalogo de periodos no se enseña un promedio, se dice que no hay`() {
        // «Promedia lo que sea» es exactamente lo que hay que evitar al ponerlo
        // al lado de las faltas del bimestre.
        assertNull(Academico.promedioDelTramo(notas, null))
        assertTrue(Academico.materiasDelTramo(notas, null).isEmpty())
    }

    @Test
    fun `un periodo sin ninguna nota capturada no inventa un cero`() {
        assertNull(Academico.promedioDelTramo(notas, "Bimestre 2"))
    }

    @Test
    fun `la materia que lleva mal sale la primera y no la septima`() {
        val m = Academico.materiasDelTramo(notas, esteBimestre)
        assertEquals(listOf("Matemáticas", "Historia", "Español"), m.map { it.materia })
    }

    @Test
    fun `con dos materias empatadas el orden no baila entre dos visitas`() {
        val empate = listOf(
            nota("c1", esteBimestre, 80.0, "Química"),
            nota("c2", esteBimestre, 80.0, "Álgebra"),
        )
        // Con collator de español: «Álgebra» antes que «Química».
        val m = Academico.materiasDelTramo(empate, esteBimestre)
        assertEquals(listOf("Álgebra", "Química"), m.map { it.materia })
    }

    @Test
    fun `una materia por debajo de la minima se marca para que el papa la vea`() {
        val m = Academico.materiasDelTramo(notas, esteBimestre)
        assertEquals(false, m.first { it.materia == "Matemáticas" }.aprobada)
        assertEquals(true, m.first { it.materia == "Español" }.aprobada)
    }

    @Test
    fun `justo en la minima aprueba, no reprueba por un decimal`() {
        val justa = listOf(nota("c1", esteBimestre, Academico.APROBATORIA))
        assertTrue(Academico.materiasDelTramo(justa, esteBimestre).single().aprobada)
    }

    @Test
    fun `los periodos capturados salen en el orden en que se guardaron y sin repetir`() {
        assertEquals(listOf(esteBimestre, "Bimestre 5 de 2019"), Academico.periodosCapturados(notas))
    }

    // ── Las boletas ───────────────────────────────────────────────────────

    private fun boleta(
        id: String,
        alumnoId: String,
        publicadaEn: String?,
        promedio: Double? = 80.0,
        periodo: String = "Bimestre 1",
        cicloId: String = "ciclo-2026",
    ) = BoletaDelPortal(
        id = id,
        alumnoId = alumnoId,
        periodo = periodo,
        periodoEvalNombre = periodo,
        cicloId = cicloId,
        cicloNombre = "2026-2027",
        publicadaEn = publicadaEn,
        promedio = promedio,
        materias = 2,
        snapshot = listOf(
            FilaDeBoleta("c1", "Español", 90.0, null),
            FilaDeBoleta("c2", "Matemáticas", 55.0, "Hay que reforzar"),
        ),
    )

    @Test
    fun `la boleta de un hermano no aparece en la tarjeta del otro`() {
        val todas = listOf(boleta("b1", "a1", "2026-09-01T00:00:00Z"), boleta("b2", "a2", "2026-09-01T00:00:00Z"))
        assertEquals(listOf("b1"), Academico.boletasDelHijo(todas, "a1").map { it.id })
    }

    @Test
    fun `la boleta mas reciente es la que abre la lista`() {
        val todas = listOf(
            boleta("vieja", "a1", "2026-01-15T00:00:00Z"),
            boleta("nueva", "a1", "2026-09-01T00:00:00Z"),
        )
        assertEquals("nueva", Academico.boletasDelHijo(todas, "a1").first().id)
    }

    @Test
    fun `el desglose congelado de la boleta tambien enseña primero lo que va mal`() {
        val d = Academico.boletasDelHijo(listOf(boleta("b1", "a1", null)), "a1").single().desglose
        assertEquals(listOf("Matemáticas", "Español"), d.map { it.materia })
        assertEquals(false, d.first().aprobada)
    }

    @Test
    fun `sin boleta publicada no hay ciclo del que pedir el promedio ponderado`() {
        assertNull(Academico.cicloDeBoleta(emptyList(), "a1"))
    }

    @Test
    fun `el ciclo sale de la boleta publicada, que es la otra puerta que tiene el tutor`() {
        assertEquals(
            "ciclo-2026",
            Academico.cicloDeBoleta(listOf(boleta("b1", "a1", "2026-09-01T00:00:00Z")), "a1"),
        )
    }

    // ── El cierre del ciclo ───────────────────────────────────────────────

    private fun promedios(
        final: Double?,
        cuadra: Boolean?,
        periodos: List<PeriodoDelCiclo>,
    ) = PromediosDelCiclo("a1", "ciclo-2026", periodos, cuadra, final)

    @Test
    fun `sin promedios del servidor la pantalla no enseña un cierre vacio`() {
        assertNull(Academico.cierreDelCiclo(null))
    }

    @Test
    fun `cuando el ciclo cierra, el final es el ponderado y no hay que explicar nada`() {
        val c = Academico.cierreDelCiclo(
            promedios(84.5, true, listOf(PeriodoDelCiclo("B1", 84.5, 1.0, true))),
        )!!
        assertEquals(84.5, c.final!!, 0.001)
        assertNull(c.porQueNoHayFinal)
    }

    @Test
    fun `sin ninguna nota en el ciclo se le dice a la madre que aun no le han calificado`() {
        val c = Academico.cierreDelCiclo(
            promedios(null, true, listOf(PeriodoDelCiclo("B1", null, 0.5, false))),
        )!!
        assertEquals("Todavía no le han puesto calificaciones en este ciclo.", c.porQueNoHayFinal)
    }

    @Test
    fun `si los pesos del colegio no cuadran, no se le habla al papa de pesos`() {
        // El servidor dice «los pesos del ciclo suman 0.8». Eso es un ajuste de
        // configuración del colegio que el papá no puede tocar ni entender.
        val c = Academico.cierreDelCiclo(
            promedios(null, false, listOf(PeriodoDelCiclo("B1", 80.0, 0.4, true))),
        )!!
        val texto = c.porQueNoHayFinal!!
        assertTrue(texto.contains("todavía no se puede calcular"))
        assertTrue(!texto.contains("peso") || texto.contains("cuánto vale cada periodo"))
        assertTrue(!texto.contains("0.8"))
    }

    @Test
    fun `con el ciclo a medias se dice cuando saldra el final, sin culpar a nadie`() {
        val c = Academico.cierreDelCiclo(
            promedios(null, true, listOf(PeriodoDelCiclo("B1", 80.0, 0.5, true))),
        )!!
        assertEquals(
            "La calificación final sale cuando terminen todos los periodos del ciclo.",
            c.porQueNoHayFinal,
        )
    }
}
