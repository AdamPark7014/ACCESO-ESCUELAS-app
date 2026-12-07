package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneId

/** La portada «Hoy» del alumno. Los mismos casos en `PortadaDelAlumnoTests.swift`. */
class PortadaDelAlumnoTest {
    private val zona = ZoneId.of("America/Mexico_City")

    // Martes 8 de diciembre de 2026; el sábado 12.
    private val martes = LocalDate.of(2026, 12, 8)
    private val sabado = LocalDate.of(2026, 12, 12)

    private fun t(id: String, grupo: GrupoTarea, vence: String?, seAcepta: Boolean = true) =
        TareaQueSigue(
            tareaId = id, titulo = "Tarea $id", curso = "Ciencias", venceEn = vence, grupo = grupo,
            seAcepta = seAcepta, aceptaHasta = null, devuelta = false, tipoEntrega = "ARCHIVO", enPapel = false,
            esCuestionario = false, minutosCuestionario = null, intentosUsados = 0, restantes = null, observacion = null,
        )

    private fun clases(vararg p: TareaQueSigue, promedios: List<Double?> = emptyList()) =
        ClasesDelAlumno(p.toList(), emptyList(), "Bimestre 2", promedios.mapIndexed { i, n -> PromedioMateria("M$i", n) })

    private fun bloque(dia: Int, inicio: String, materia: String, docente: String? = "Prof. Ruiz") =
        BloqueHorario("$dia$inicio", dia, inicio, "00:00", "Aula 3", materia, "2o A", listOfNotNull(docente))

    @Test
    fun `la pastilla dice cuándo vence en palabras`() {
        // Las fechas llegan como 23:59 de México en UTC.
        assertEquals("Atrasada", PortadaDelAlumno.pastilla(t("1", GrupoTarea.VENCIDA, "2026-12-07T05:59:00Z"), martes, zona))
        assertEquals("Hoy", PortadaDelAlumno.pastilla(t("2", GrupoTarea.HOY, "2026-12-09T05:59:00Z"), martes, zona))
        assertEquals("Mañana", PortadaDelAlumno.pastilla(t("3", GrupoTarea.PRONTO, "2026-12-10T05:59:00Z"), martes, zona))
        assertEquals("Vie", PortadaDelAlumno.pastilla(t("4", GrupoTarea.PRONTO, "2026-12-12T05:59:00Z"), martes, zona))
        assertEquals("15 dic", PortadaDelAlumno.pastilla(t("5", GrupoTarea.PRONTO, "2026-12-16T05:59:00Z"), martes, zona))
        assertEquals("Sin fecha", PortadaDelAlumno.pastilla(t("6", GrupoTarea.SIN_FECHA, null), martes, zona))
        assertEquals("venció el 6 dic", PortadaDelAlumno.cuandoVence(t("1", GrupoTarea.VENCIDA, "2026-12-07T05:59:00Z"), martes, zona))
        assertEquals("hoy 23:59", PortadaDelAlumno.cuandoVence(t("2", GrupoTarea.HOY, "2026-12-09T05:59:00Z"), martes, zona))
        assertEquals("mañana 23:59", PortadaDelAlumno.cuandoVence(t("3", GrupoTarea.PRONTO, "2026-12-10T05:59:00Z"), martes, zona))
        assertEquals("viernes", PortadaDelAlumno.cuandoVence(t("4", GrupoTarea.PRONTO, "2026-12-12T05:59:00Z"), martes, zona))
        assertEquals("el 15 dic", PortadaDelAlumno.cuandoVence(t("5", GrupoTarea.PRONTO, "2026-12-16T05:59:00Z"), martes, zona))
        assertNull(PortadaDelAlumno.cuandoVence(t("6", GrupoTarea.SIN_FECHA, null), martes, zona))
        assertTrue(PortadaDelAlumno.urgente(t("7", GrupoTarea.HOY, null)))
        assertFalse(PortadaDelAlumno.urgente(t("8", GrupoTarea.PRONTO, null)))
    }

    @Test
    fun `en fin de semana mira al lunes y lo atrasado que aún se acepta`() {
        assertEquals(LocalDate.of(2026, 12, 14), PortadaDelAlumno.primerDiaDeClases(sabado))
        assertEquals(LocalDate.of(2026, 12, 9), PortadaDelAlumno.primerDiaDeClases(martes))
        val c = clases(
            t("1", GrupoTarea.VENCIDA, "2026-12-11T05:59:00Z"),
            t("2", GrupoTarea.VENCIDA, "2026-12-10T05:59:00Z", seAcepta = false),
            t("3", GrupoTarea.PRONTO, "2026-12-15T05:59:00Z"),
            t("4", GrupoTarea.PRONTO, "2026-12-17T05:59:00Z"),
            t("5", GrupoTarea.SIN_FECHA, null),
        )
        val lunes = PortadaDelAlumno.primerDiaDeClases(sabado)
        assertEquals(listOf("3"), PortadaDelAlumno.paraElDia(c, lunes, zona)!!.map { it.tareaId })
        assertEquals(listOf("1"), PortadaDelAlumno.atrasadas(c)!!.map { it.tareaId })
        // De hoy a siete días: el 14 y el 16 (lo atrasado no es «de la semana»).
        assertEquals(2, PortadaDelAlumno.enLaSemana(c, sabado, zona))
        assertNull(PortadaDelAlumno.paraElDia(null, lunes, zona))
        assertEquals("Lunes 14", PortadaDelAlumno.nombreDelDia(lunes))
    }

    @Test
    fun `cómo vas ordena de la materia más baja a la más alta`() {
        val m = PortadaDelAlumno.comoVas(clases(promedios = listOf(92.0, null, 71.5, 85.0)))!!
        assertEquals(listOf("M2", "M3", "M0"), m.map { it.curso })
        assertNull(PortadaDelAlumno.comoVas(null))
    }

    @Test
    fun `el detalle de la clase dice quién la da y cuántas hay`() {
        val horario = listOf(bloque(3, "08:00", "Ciencias"), bloque(3, "09:00", "Historia"), bloque(4, "08:00", "Arte", docente = null))
        val ahora = ClaseClave(horario[0], ahora = true, enDias = 0, fecha = LocalDate.of(2026, 12, 9))
        assertEquals("Prof. Ruiz", PortadaDelAlumno.detalleDeClase(ahora, horario))
        val luego = ClaseClave(horario[0], ahora = false, enDias = 1, fecha = LocalDate.of(2026, 12, 9))
        assertEquals("Prof. Ruiz · la primera de 2 clases", PortadaDelAlumno.detalleDeClase(luego, horario))
        val hoy = ClaseClave(horario[1], ahora = false, enDias = 0, fecha = LocalDate.of(2026, 12, 9))
        assertEquals("Prof. Ruiz · 2 clases hoy", PortadaDelAlumno.detalleDeClase(hoy, horario))
        val arte = ClaseClave(horario[2], ahora = false, enDias = 2, fecha = LocalDate.of(2026, 12, 10))
        assertEquals("tu única clase de ese día", PortadaDelAlumno.detalleDeClase(arte, horario))
    }

    @Test
    fun `cada materia tiene su color, el mismo en las dos apps`() {
        // C+i+e+n+c+i+a+s = 799; 799 mod 8 = 7.
        assertEquals(7, PortadaDelAlumno.indiceDeMateria("Ciencias"))
        assertEquals(PortadaDelAlumno.indiceDeMateria("Química"), PortadaDelAlumno.indiceDeMateria("Química"))
        assertTrue(PortadaDelAlumno.indiceDeMateria("Ética y Ciudadanía") in 0 until PortadaDelAlumno.COLORES_DE_MATERIA)
    }
}
