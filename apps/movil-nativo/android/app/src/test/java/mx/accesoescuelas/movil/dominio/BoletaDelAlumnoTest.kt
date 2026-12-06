package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * «Mi boleta» del alumno en todos los niveles (decisión de Adam, 05-12-2026 19:59 UTC): qué versión toca por
 * nivel y grado y cómo se lee cada resultado. La misma tabla que `packages/dominio/src/boleta-alumno.spec.ts` y
 * `apps/web/app/boletas/_piezas/boleta-alumno-logica.spec.ts`: si una cambia, cambian las tres.
 */
class BoletaDelAlumnoTest {

    private fun boleta(
        id: String = "b1",
        nivel: String? = "PRIMARIA",
        grupo: String? = null,
        grado: Int? = null,
        publicadaEn: String? = "2026-12-01T00:00:00Z",
        periodo: String = "Parcial 1",
        materias: List<MateriaDeBoletaPropia> = listOf(
            MateriaDeBoletaPropia("c2", "Español", 78.0, "Lee con gusto"),
            MateriaDeBoletaPropia("c1", "Matemáticas", 92.0, null),
            MateriaDeBoletaPropia("c3", "Artes", 55.5, null),
        ),
    ) = BoletaPropia(id, periodo, "2026-2027", publicadaEn, "Iker Ruiz Pérez", nivel, grupo, grado, materias)

    @Test
    fun `todo nivel que se conoce ve su boleta y uno que no, no`() {
        for (n in listOf("PREESCOLAR", "PRIMARIA", "SECUNDARIA", "PREPARATORIA", "UNIVERSIDAD")) {
            assertTrue(n, BoletaDelAlumno.alumnoVeSuBoleta(n))
        }
        for (n in listOf(null, "", "KINDER", "primaria")) assertFalse(n.toString(), BoletaDelAlumno.alumnoVeSuBoleta(n))
    }

    @Test
    fun `preescolar es visual en sus tres grados`() {
        for (g in listOf(1, 2, 3, null)) {
            assertEquals("$g", PresentacionDeBoleta.VISUAL, BoletaDelAlumno.presentacion("PREESCOLAR", g))
        }
    }

    @Test
    fun `primaria de 1 a 3 es visual y de 4 a 6 lleva color`() {
        val esperado = mapOf(
            1 to PresentacionDeBoleta.VISUAL, 2 to PresentacionDeBoleta.VISUAL, 3 to PresentacionDeBoleta.VISUAL,
            4 to PresentacionDeBoleta.CON_COLOR, 5 to PresentacionDeBoleta.CON_COLOR, 6 to PresentacionDeBoleta.CON_COLOR,
        )
        for ((g, version) in esperado) assertEquals("$g", version, BoletaDelAlumno.presentacion("PRIMARIA", g))
    }

    @Test
    fun `una primaria sin grado conocido recibe la del medio`() {
        for (g in listOf(null, 0, -1)) assertEquals("$g", PresentacionDeBoleta.CON_COLOR, BoletaDelAlumno.presentacion("PRIMARIA", g))
    }

    @Test
    fun `de secundaria en adelante es la boleta completa, sea cual sea el grado`() {
        for (n in listOf("SECUNDARIA", "PREPARATORIA", "UNIVERSIDAD")) {
            for (g in listOf(null, 1, 3, 6, 12)) assertEquals("$n $g", PresentacionDeBoleta.COMPLETA, BoletaDelAlumno.presentacion(n, g))
        }
    }

    @Test
    fun `un nivel que no se conoce recibe la completa`() {
        for (n in listOf(null, "", "KINDER", "primaria")) assertEquals(n.toString(), PresentacionDeBoleta.COMPLETA, BoletaDelAlumno.presentacion(n, 1))
    }

    @Test
    fun `el grado manda y, sin el, sale del nombre del grupo`() {
        assertEquals(4, BoletaDelAlumno.gradoDeGrupo(4, "1o Primaria A"))
        assertEquals(1, BoletaDelAlumno.gradoDeGrupo(null, "1o Primaria A"))
        assertEquals(2, BoletaDelAlumno.gradoDeGrupo(null, "Kínder 2 A"))
        assertEquals(3, BoletaDelAlumno.gradoDeGrupo(null, "3er Semestre B"))
        assertEquals(3, BoletaDelAlumno.gradoDeGrupo(null, "3°A"))
        assertEquals(2, BoletaDelAlumno.gradoDeGrupo(null, "2 A prim"))
        assertEquals(1, BoletaDelAlumno.gradoDeGrupo(null, "primero A"))
        assertEquals(6, BoletaDelAlumno.gradoDeGrupo(null, "Sexto B"))
        assertEquals(4, BoletaDelAlumno.gradoDeGrupo(null, "  4º Primaria "))
        for (nombre in listOf(null, "", "Maternal A", "Grupo especial")) assertNull(nombre.toString(), BoletaDelAlumno.gradoDeGrupo(null, nombre))
        assertNull(BoletaDelAlumno.gradoDeGrupo(0, "x"))
    }

    @Test
    fun `la boleta elige su version con el nivel y el grado de su grupo`() {
        assertEquals(PresentacionDeBoleta.VISUAL, boleta(nivel = "PRIMARIA", grupo = "2o Primaria A").presentacion)
        assertEquals(PresentacionDeBoleta.CON_COLOR, boleta(nivel = "PRIMARIA", grupo = "5o Primaria A").presentacion)
        assertEquals(PresentacionDeBoleta.CON_COLOR, boleta(nivel = "PRIMARIA", grupo = "Grupo especial").presentacion)
        assertEquals(PresentacionDeBoleta.VISUAL, boleta(nivel = "PREESCOLAR", grupo = "Maternal A").presentacion)
        assertEquals(PresentacionDeBoleta.COMPLETA, boleta(nivel = "SECUNDARIA", grupo = "1o Secundaria A", grado = 1).presentacion)
        assertEquals(PresentacionDeBoleta.COMPLETA, boleta(nivel = "UNIVERSIDAD", grupo = "Derecho 3er cuatrimestre", grado = 3).presentacion)
    }

    @Test
    fun `en los cortes de la escala manda la cifra de arriba`() {
        assertEquals(ResultadoDeMateria.EXCELENTE, BoletaDelAlumno.resultado(100.0))
        assertEquals(ResultadoDeMateria.EXCELENTE, BoletaDelAlumno.resultado(90.0))
        assertEquals(ResultadoDeMateria.MUY_BIEN, BoletaDelAlumno.resultado(89.9))
        assertEquals(ResultadoDeMateria.MUY_BIEN, BoletaDelAlumno.resultado(80.0))
        assertEquals(ResultadoDeMateria.BIEN, BoletaDelAlumno.resultado(79.9))
        assertEquals(ResultadoDeMateria.BIEN, BoletaDelAlumno.resultado(Academico.APROBATORIA))
        assertEquals(ResultadoDeMateria.A_REFORZAR, BoletaDelAlumno.resultado(Academico.APROBATORIA - 0.1))
        assertEquals(ResultadoDeMateria.A_REFORZAR, BoletaDelAlumno.resultado(0.0))
    }

    @Test
    fun `una cifra fuera de la escala o que no es numero no se pinta como nada`() {
        for (v in listOf(-1.0, 100.1, Double.NaN, Double.POSITIVE_INFINITY)) assertNull(v.toString(), BoletaDelAlumno.resultado(v))
        assertNull(BoletaDelAlumno.resultado(null))
    }

    @Test
    fun `a reforzar es exactamente lo que la boleta completa llama no aprobatoria`() {
        var v = 0.0
        while (v <= 100.0) {
            assertEquals("$v", v < Academico.APROBATORIA, BoletaDelAlumno.resultado(v) == ResultadoDeMateria.A_REFORZAR)
            v += 0.5
        }
    }

    @Test
    fun `las etiquetas son cortas y distintas`() {
        val etiquetas = ResultadoDeMateria.values().map { it.etiqueta }
        assertEquals(etiquetas.size, etiquetas.toSet().size)
        assertTrue(etiquetas.all { it.length in 1..12 })
    }

    @Test
    fun `la mas nueva primero y las que no traen fecha al final`() {
        val vieja = boleta("vieja", publicadaEn = "2026-10-01T00:00:00Z", periodo = "Parcial 1")
        val nueva = boleta("nueva", publicadaEn = "2026-12-01T00:00:00Z", periodo = "Parcial 2")
        val sinFecha = boleta("sin-fecha", publicadaEn = null, periodo = "Parcial 3")
        assertEquals(listOf("nueva", "vieja", "sin-fecha"), BoletaDelAlumno.delMasNuevoAlMasViejo(listOf(vieja, sinFecha, nueva)).map { it.id })
    }

    @Test
    fun `se abre la elegida si es suya y, si no, la mas nueva`() {
        val vieja = boleta("vieja", publicadaEn = "2026-10-01T00:00:00Z")
        val nueva = boleta("nueva", publicadaEn = "2026-12-01T00:00:00Z")
        assertEquals("nueva", BoletaDelAlumno.queSeAbre(listOf(vieja, nueva), null)?.id)
        assertEquals("vieja", BoletaDelAlumno.queSeAbre(listOf(vieja, nueva), "vieja")?.id)
        assertEquals("nueva", BoletaDelAlumno.queSeAbre(listOf(vieja, nueva), "de-otro-alumno")?.id)
        assertNull(BoletaDelAlumno.queSeAbre(emptyList(), "vieja"))
    }

    @Test
    fun `las materias van en orden alfabetico y el promedio es el de la boleta completa`() {
        val b = boleta()
        assertEquals(listOf("Artes", "Español", "Matemáticas"), BoletaDelAlumno.materiasOrdenadas(b).map { it.nombre })
        assertEquals(75.2, BoletaDelAlumno.promedio(b)!!, 0.0001)
        assertNull(BoletaDelAlumno.promedio(boleta(materias = emptyList())))
    }

    @Test
    fun `una cifra que no es numero se descarta`() {
        val b = boleta(materias = listOf(MateriaDeBoletaPropia("c1", "Matemáticas", Double.NaN, null), MateriaDeBoletaPropia("c2", "Español", 70.0, null)))
        assertEquals(listOf("Español"), BoletaDelAlumno.materiasOrdenadas(b).map { it.nombre })
        assertEquals(70.0, BoletaDelAlumno.promedio(b)!!, 0.0001)
    }

    @Test
    fun `la cifra se lee entera o con un decimal y el lector de pantalla oye materia resultado y cifra`() {
        assertEquals("92", BoletaDelAlumno.cifra(92.0))
        assertEquals("55.5", BoletaDelAlumno.cifra(55.5))
        assertEquals("Matemáticas: Excelente, 92", BoletaDelAlumno.frase(MateriaDeBoletaPropia("c1", "Matemáticas", 92.0, null)))
        assertEquals("Artes: A reforzar, 55.5", BoletaDelAlumno.frase(MateriaDeBoletaPropia("c3", "Artes", 55.5, null)))
        assertEquals("Español: 120", BoletaDelAlumno.frase(MateriaDeBoletaPropia("c2", "Español", 120.0, null)))
    }

    @Test
    fun `el primer nombre para saludar`() {
        assertEquals("Iker", BoletaDelAlumno.primerNombre("Iker Ruiz Pérez"))
        assertEquals("María", BoletaDelAlumno.primerNombre("  María  José "))
        assertEquals("", BoletaDelAlumno.primerNombre(""))
    }

    @Test
    fun `cada materia recibe el tono que le toca en la web`() {
        val casos = mapOf(
            "Matemáticas" to "aula", "Pensamiento matemático" to "aula", "Español" to "familias",
            "Lenguaje y comunicación" to "familias", "Inglés" to "avisos", "Lengua extranjera" to "avisos",
            "Ciencias naturales" to "asistencia", "Exploración del mundo natural" to "asistencia", "Física" to "asistencia",
            "Educación Física" to "dinero", "Historia" to "conducta", "Formación Cívica y Ética" to "conducta",
            "Música" to "horario", "Artes" to "calendario", "Expresión artística" to "calendario",
            "Computación" to "panel", "Desarrollo personal y social" to "ajustes",
        )
        for ((nombre, tono) in casos) assertEquals(nombre, tono, BoletaDelAlumno.tonoDeMateria(nombre))
        // La misma materia, siempre el mismo color; un «departamento» no es un arte.
        assertEquals(BoletaDelAlumno.tonoDeMateria("Taller de cocina"), BoletaDelAlumno.tonoDeMateria("taller de cocina"))
        assertEquals(BoletaDelAlumno.tonoDeMateria("Departamento de partes"), BoletaDelAlumno.tonoDeMateria("departamento de partes"))
        assertFalse(BoletaDelAlumno.tonoDeMateria("Departamento de partes") == "calendario")
    }

    @Test
    fun `la inicial del cuadro de color`() {
        assertEquals("M", BoletaDelAlumno.inicialDeMateria("matemáticas"))
        assertEquals("E", BoletaDelAlumno.inicialDeMateria("  Español"))
        assertEquals("•", BoletaDelAlumno.inicialDeMateria("123"))
    }
}
