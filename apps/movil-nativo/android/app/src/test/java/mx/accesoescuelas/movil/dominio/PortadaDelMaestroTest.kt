package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime

/** La portada del maestro: quién de sus grupos ha entrado hoy. Mismos casos que iOS. */
class PortadaDelMaestroTest {
    // Martes 8 de diciembre de 2026.
    private val martes = LocalDate.of(2026, 12, 8)

    private fun jornada(finDeSemana: Boolean = false, cierre: String? = null): JornadaDelMaestro {
        val alumnos = listOf(
            AlumnoEnLista("a", "Ana", EstadoEnLista.FALTA),
            AlumnoEnLista("b", "Beto", EstadoEnLista.PRESENTE),
            AlumnoEnLista("c", "Caro", EstadoEnLista.RETARDO),
            AlumnoEnLista("d", "Dani", EstadoEnLista.DESCARTADO),
        )
        return JornadaDelMaestro(
            fecha = "2026-12-08",
            grupos = listOf(GrupoDelMaestro("g", "2-B", listOf("Mate"), alumnos)),
            finDeSemana = finDeSemana,
            cierreDeEntrada = cierre,
        )
    }

    @Test
    fun `saludo por hora y fin de semana`() {
        assertEquals("Buenos días, Laura", PortadaDelMaestro.saludo(LocalDateTime.of(martes, LocalTime.of(9, 0)), "Laura Ríos", false))
        assertEquals("Buenas tardes", PortadaDelMaestro.saludo(LocalDateTime.of(martes, LocalTime.of(15, 0)), null, false))
        assertEquals("Buen fin de semana", PortadaDelMaestro.saludo(LocalDateTime.of(martes, LocalTime.of(9, 0)), "Laura", true))
        assertEquals("Sábado 5 de diciembre", PortadaDelMaestro.fechaLarga(LocalDate.of(2026, 12, 5)))
    }

    @Test
    fun `sin entrar no cuenta en fin de semana`() {
        val j = jornada()
        assertEquals(1, PortadaDelMaestro.sinEntrar(j))
        assertEquals(0, PortadaDelMaestro.sinEntrar(j.copy(finDeSemana = true)))
    }

    @Test
    fun `entraron cuenta a quien tiene entrada, tarde o a tiempo, y no al descartado`() {
        val j = jornada()
        assertEquals(2, PortadaDelMaestro.entraron(j))
        assertEquals(4, PortadaDelMaestro.totalDeAlumnos(j))
    }

    @Test
    fun `antes de la hora de cierre de entrada la jornada no ha empezado`() {
        assertTrue(PortadaDelMaestro.jornadaSinEmpezar("08:00", LocalDateTime.of(martes, LocalTime.of(6, 30))))
        assertFalse(PortadaDelMaestro.jornadaSinEmpezar("08:00", LocalDateTime.of(martes, LocalTime.of(8, 0))))
        assertFalse(PortadaDelMaestro.jornadaSinEmpezar("08:00", LocalDateTime.of(martes, LocalTime.of(13, 0))))
        // Una hora de un dígito («8:00») también se lee.
        assertTrue(PortadaDelMaestro.jornadaSinEmpezar("8:00", LocalDateTime.of(martes, LocalTime.of(6, 30))))
        // Sin hora configurada o ilegible, se queda como estaba.
        assertFalse(PortadaDelMaestro.jornadaSinEmpezar(null, LocalDateTime.of(martes, LocalTime.of(3, 30))))
        assertFalse(PortadaDelMaestro.jornadaSinEmpezar("pronto", LocalDateTime.of(martes, LocalTime.of(3, 30))))
    }

    @Test
    fun `el cierre mas temprano de los niveles manda`() {
        assertEquals("07:45", PortadaDelMaestro.cierreMasTemprano(listOf("08:30", "07:45", "09:00")))
        assertEquals("08:00", PortadaDelMaestro.cierreMasTemprano(listOf("nada", "08:00")))
        assertNull(PortadaDelMaestro.cierreMasTemprano(emptyList()))
        assertNull(PortadaDelMaestro.cierreMasTemprano(listOf("nada")))
    }
}
