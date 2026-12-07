package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.LocalDateTime

/** La portada del maestro: clase de ahora o siguiente, pendientes y su semana. Mismos casos que iOS. */
class PortadaDelMaestroTest {
    private fun b(id: String, dia: Int, inicio: String, fin: String, grupo: String = "2-B") =
        BloqueHorario(id, dia, inicio, fin, "Aula 12", "Matemáticas", grupo, emptyList())

    private val horario = listOf(
        b("lun1", 1, "07:30", "08:20", "2-A"),
        b("mar1", 2, "09:00", "09:50"),
        b("mar2", 2, "11:00", "11:50", "2-A"),
    )

    // Martes 8 de diciembre de 2026.
    private val martes = LocalDate.of(2026, 12, 8)

    @Test
    fun `la clase que esta pasando es la de ahora`() {
        val c = PortadaDelMaestro.claseClave(horario, LocalDateTime.of(martes, java.time.LocalTime.of(9, 12)))!!
        assertEquals("mar1", c.bloque.id)
        assertTrue(c.ahora)
        assertEquals("Ahora · hasta 9:50", PortadaDelMaestro.cuando(c))
    }

    @Test
    fun `antes de la primera clase de hoy la jornada no ha empezado`() {
        assertTrue(PortadaDelMaestro.jornadaSinEmpezar(horario, LocalDateTime.of(martes, java.time.LocalTime.of(3, 30))))
        assertTrue(!PortadaDelMaestro.jornadaSinEmpezar(horario, LocalDateTime.of(martes, java.time.LocalTime.of(9, 0))))
        assertTrue(!PortadaDelMaestro.jornadaSinEmpezar(horario, LocalDateTime.of(martes, java.time.LocalTime.of(13, 0))))
        // Sin clases ese día (miércoles) o sin horario, se queda como estaba.
        assertTrue(!PortadaDelMaestro.jornadaSinEmpezar(horario, LocalDateTime.of(martes.plusDays(1), java.time.LocalTime.of(3, 30))))
        assertTrue(!PortadaDelMaestro.jornadaSinEmpezar(null, LocalDateTime.of(martes, java.time.LocalTime.of(3, 30))))
    }

    @Test
    fun `el pase de lista empieza por el grupo de la clase de hoy`() {
        val grupos = listOf("1-A", "2-A", "2-B").map { GrupoDelMaestro(it, it, emptyList(), emptyList()) }
        val c = PortadaDelMaestro.claseClave(horario, LocalDateTime.of(martes, java.time.LocalTime.of(10, 0)))
        assertEquals(listOf("2-A", "1-A", "2-B"), PortadaDelMaestro.gruposEnOrden(grupos, c).map { it.nombre })
        assertEquals(listOf("1-A", "2-A", "2-B"), PortadaDelMaestro.gruposEnOrden(grupos, null).map { it.nombre })
    }

    @Test
    fun `la bandeja se filtra por grupo`() {
        val cola = listOf(
            TareaPorCalificar("1", "A", "Mate", "2-B", 3, null),
            TareaPorCalificar("2", "B", "Mate", "1-A", 1, null),
            TareaPorCalificar("3", "C", "Mate", null, 2, null),
            TareaPorCalificar("4", "D", "Mate", "2-B", 1, null),
        )
        assertEquals(listOf("1-A", "2-B"), PortadaDelMaestro.gruposDeLaCola(cola))
        assertEquals(listOf("1", "4"), PortadaDelMaestro.colaDelGrupo(cola, "2-B").map { it.tareaId })
        assertEquals(4, PortadaDelMaestro.colaDelGrupo(cola, null).size)
    }

    @Test
    fun `entre clases sale la siguiente de hoy`() {
        val c = PortadaDelMaestro.claseClave(horario, LocalDateTime.of(martes, java.time.LocalTime.of(10, 0)))!!
        assertEquals("mar2", c.bloque.id)
        assertEquals("Hoy · 11:00", PortadaDelMaestro.cuando(c))
    }

    @Test
    fun `el sabado sale la primera del lunes`() {
        val sabado = LocalDate.of(2026, 12, 5)
        val c = PortadaDelMaestro.claseClave(horario, LocalDateTime.of(sabado, java.time.LocalTime.of(11, 40)))!!
        assertEquals("lun1", c.bloque.id)
        assertEquals(2, c.enDias)
        assertEquals("Lunes 7 · 7:30", PortadaDelMaestro.cuando(c))
    }

    @Test
    fun `sin horario no hay clase clave`() {
        assertNull(PortadaDelMaestro.claseClave(emptyList(), LocalDateTime.of(martes, java.time.LocalTime.NOON)))
    }

    @Test
    fun `cuenta entregas y lo que cierra en siete dias`() {
        val cola = listOf(
            TareaPorCalificar("1", "Fracciones", "Mate", "2-B", 14, "2026-12-07T23:59:00Z"),
            TareaPorCalificar("2", "Proporción", "Mate", "2-A", 9, "2026-12-09T23:59:00Z"),
            TareaPorCalificar("3", "Ecuaciones", "Mate", "2-A", 4, "2026-12-30T23:59:00Z"),
        )
        assertEquals(27, PortadaDelMaestro.totalPorCalificar(cola))
        assertNull(PortadaDelMaestro.totalPorCalificar(null))
        assertEquals(listOf("2"), PortadaDelMaestro.vencenPronto(cola, martes)!!.map { it.tareaId })
        assertEquals("cerró ayer", PortadaDelMaestro.plazo("2026-12-07T23:59:00Z", martes))
        assertEquals("cierra hoy", PortadaDelMaestro.plazo("2026-12-08", martes))
        assertEquals("cierra el viernes", PortadaDelMaestro.plazo("2026-12-11", martes))
    }

    @Test
    fun `la proxima semana va dia por dia con lo que cierra`() {
        val sabado = LocalDate.of(2026, 12, 5)
        val cola = listOf(TareaPorCalificar("1", "Fracciones", "Mate", "2-B", 3, "2026-12-08T23:59:00Z"))
        val semana = PortadaDelMaestro.proximaSemana(horario, cola, sabado)
        assertEquals(listOf(LocalDate.of(2026, 12, 7), LocalDate.of(2026, 12, 8)), semana.map { it.fecha })
        assertEquals("1 clase · 2-A", PortadaDelMaestro.resumenDelDia(semana[0]))
        assertEquals("2 clases · 2-B y 2-A", PortadaDelMaestro.resumenDelDia(semana[1]))
        assertEquals(listOf("1"), semana[1].vencen.map { it.tareaId })
        assertEquals("Mar", PortadaDelMaestro.diaCorto(semana[1].fecha))
    }

    @Test
    fun `saludo por hora y fin de semana`() {
        assertEquals("Buenos días, Laura", PortadaDelMaestro.saludo(LocalDateTime.of(martes, java.time.LocalTime.of(9, 0)), "Laura Ríos", false))
        assertEquals("Buenas tardes", PortadaDelMaestro.saludo(LocalDateTime.of(martes, java.time.LocalTime.of(15, 0)), null, false))
        assertEquals("Buen fin de semana", PortadaDelMaestro.saludo(LocalDateTime.of(martes, java.time.LocalTime.of(9, 0)), "Laura", true))
        assertEquals("Sábado 5 de diciembre", PortadaDelMaestro.fechaLarga(LocalDate.of(2026, 12, 5)))
    }

    @Test
    fun `sin entrar no cuenta en fin de semana`() {
        val alumnos = listOf(
            AlumnoEnLista("a", "Ana", EstadoEnLista.FALTA, true, false),
            AlumnoEnLista("b", "Beto", EstadoEnLista.PRESENTE, false, false),
        )
        val j = JornadaDelMaestro("2026-12-08", listOf(GrupoDelMaestro("g", "2-B", listOf("Mate"), alumnos)), emptyList())
        assertEquals(1, PortadaDelMaestro.sinEntrar(j))
        assertEquals(0, PortadaDelMaestro.sinEntrar(j.copy(finDeSemana = true)))
        val c = PortadaDelMaestro.claseClave(horario, LocalDateTime.of(martes, java.time.LocalTime.of(9, 12)))!!
        assertEquals(1 to 2, PortadaDelMaestro.entradaDelGrupo(j, c))
    }
}
