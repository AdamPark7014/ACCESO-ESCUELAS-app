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
        assertEquals(2, PortadaDelMaestro.sinEntrar(j))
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

    @Test
    fun `los retardos se cuentan aparte de los que no han entrado`() {
        val j = jornada()
        assertEquals(1, PortadaDelMaestro.conRetardo(j))
        assertEquals(2, PortadaDelMaestro.sinEntrar(j))
    }

    @Test
    fun `a quien el lector no leyo bien tampoco le consta entrada, como en la web`() {
        val alumnos = listOf(
            AlumnoEnLista("a", "Ana", EstadoEnLista.FALTA),
            AlumnoEnLista("b", "Beto", EstadoEnLista.DESCARTADO),
            AlumnoEnLista("c", "Caro", EstadoEnLista.PRESENTE),
        )
        val j = JornadaDelMaestro("2026-12-28", listOf(GrupoDelMaestro("g", "3o A", emptyList(), alumnos)))
        assertEquals(2, PortadaDelMaestro.sinEntrar(j))
        assertEquals(PortadaDelMaestro.totalDeAlumnos(j), PortadaDelMaestro.entraron(j) + PortadaDelMaestro.sinEntrar(j))
        assertEquals(listOf("Ana", "Beto"), PortadaDelMaestro.filtrar(alumnos, PortadaDelMaestro.Filtro.SIN_ENTRAR).map { it.nombre })
    }

    @Test
    fun `cada filtro deja solo lo suyo y respeta el orden`() {
        val alumnos = jornada().grupos.single().alumnos
        assertEquals(alumnos, PortadaDelMaestro.filtrar(alumnos, PortadaDelMaestro.Filtro.TODOS))
        assertEquals(listOf("Ana", "Dani"), PortadaDelMaestro.filtrar(alumnos, PortadaDelMaestro.Filtro.SIN_ENTRAR).map { it.nombre })
        assertEquals(listOf("Caro"), PortadaDelMaestro.filtrar(alumnos, PortadaDelMaestro.Filtro.CON_RETARDO).map { it.nombre })
        assertTrue(PortadaDelMaestro.filtrar(emptyList(), PortadaDelMaestro.Filtro.SIN_ENTRAR).isEmpty())
    }

    @Test
    fun `el avance de un grupo es la fraccion con entrada y un grupo vacio es cero`() {
        val g = jornada().grupos.single()
        // Beto y Caro entraron; Dani está descartado y Ana falta: 2 de 4.
        assertEquals(0.5f, PortadaDelMaestro.avance(g), 0.0001f)
        assertEquals(0f, PortadaDelMaestro.avance(GrupoDelMaestro("v", "vacío", emptyList(), emptyList())), 0f)
    }

    @Test
    fun `el subtitulo de un grupo dice cuantos entraron y los retardos, sin materias`() {
        val g = jornada().grupos.single()
        // 2 de 4 con entrada y Caro llegó tarde; la materia del grupo no aparece.
        assertEquals("2 de 4 con entrada · 1 con retardo", PortadaDelMaestro.subtituloDelGrupo(g))
        val sinTarde = g.copy(alumnos = g.alumnos.filter { it.estado != EstadoEnLista.RETARDO })
        assertEquals("1 de 3 con entrada", PortadaDelMaestro.subtituloDelGrupo(sinTarde))
        assertEquals("0 de 0 con entrada", PortadaDelMaestro.subtituloDelGrupo(GrupoDelMaestro("v", "vacío", listOf("Mate"), emptyList())))
    }
}
