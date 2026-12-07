package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneId

/** La tarea a pantalla completa del alumno. Los mismos casos en `TareaCompletaTests.swift`. */
class TareaCompletaTest {
    private val zona = ZoneId.of("America/Mexico_City")
    private val martes = LocalDate.of(2026, 12, 8)

    private fun t(grupo: GrupoTarea = GrupoTarea.HOY, vence: String? = "2026-12-09T05:59:00Z", usados: Int = 0, restantes: Int? = null, devuelta: Boolean = false) =
        TareaQueSigue(
            tareaId = "t1", titulo = "Química: Práctica 6", curso = "Química", venceEn = vence, grupo = grupo,
            seAcepta = true, aceptaHasta = null, devuelta = devuelta, tipoEntrega = "AMBOS", enPapel = false,
            esCuestionario = false, minutosCuestionario = null, intentosUsados = usados, restantes = restantes, observacion = null,
        )

    private fun d(puntos: Double? = 10.0, intentos: Int? = 1, materiales: List<MaterialDeTarea> = emptyList()) =
        DetalleDeTarea("t1", "Mtra. Ramírez", "Resuelve 1 a 8.", puntos, intentos, materiales, emptyList())

    private fun m(id: String, deLaTarea: Boolean, url: String? = null, archivo: String? = "$id.pdf") =
        MaterialDeTarea(id, "Material $id", url, archivo, null, 1000, deLaTarea)

    @Test
    fun `las pastillas dicen cuándo vence, cuánto vale y cuántos intentos quedan`() {
        assertEquals(listOf("Vence hoy 23:59", "10 puntos", "1 intento"), TareaCompleta.chips(t(), d(), martes, zona))
        assertEquals(listOf("Venció el 6 dic", "1 punto"), TareaCompleta.chips(t(GrupoTarea.VENCIDA, "2026-12-07T05:59:00Z"), d(1.0, null), martes, zona))
        // Sin detalle (aún cargando o falló): solo lo que ya se sabe.
        assertEquals(listOf("Vence hoy 23:59"), TareaCompleta.chips(t(), null, martes, zona))
        assertEquals("3 intentos", TareaCompleta.intentos(t(), d(intentos = 3)))
        assertEquals("Te quedan 2 intentos", TareaCompleta.intentos(t(usados = 1, restantes = 2), d(intentos = 3)))
        assertEquals("Te queda 1 intento", TareaCompleta.intentos(t(usados = 2), d(intentos = 3)))
    }

    @Test
    fun `el botón dice qué se va a mandar`() {
        assertEquals("Entregar", TareaCompleta.textoDelBoton(0, 0, false))
        assertEquals("Entregar 2 fotos", TareaCompleta.textoDelBoton(2, 0, false))
        assertEquals("Entregar 1 foto y 1 archivo", TareaCompleta.textoDelBoton(1, 1, false))
        assertEquals("Entregar tu respuesta", TareaCompleta.textoDelBoton(0, 0, true))
        assertEquals("Entregar 3 fotos, 2 archivos y texto", TareaCompleta.textoDelBoton(3, 2, true))
    }

    @Test
    fun `avisa antes de mandar si va tarde, corregida o como otro intento`() {
        assertNull(TareaCompleta.avisoAntesDeEnviar(t()))
        assertEquals("Ya venció: se entrega como tarde.", TareaCompleta.avisoAntesDeEnviar(t(GrupoTarea.VENCIDA)))
        assertEquals("Ya la entregaste una vez: esto cuenta como otro intento.", TareaCompleta.avisoAntesDeEnviar(t(usados = 1)))
        assertEquals("Tu maestro te la devolvió: esta entrega va con tus correcciones.", TareaCompleta.avisoAntesDeEnviar(t(devuelta = true, usados = 1)))
    }

    @Test
    fun `el material de la tarea va primero y si no hay, lo último del curso`() {
        val curso = listOf(m("a", false), m("b", false), m("c", false), m("d", false))
        assertEquals(listOf("a", "b", "c"), TareaCompleta.materialesAMostrar(curso).map { it.id })
        assertEquals(listOf("x"), TareaCompleta.materialesAMostrar(curso + m("x", true)).map { it.id })
        assertEquals("PDF", TareaCompleta.etiqueta(m("a", true)))
        assertEquals("LINK", TareaCompleta.etiqueta(m("l", true, url = "https://ejemplo.mx", archivo = null)))
        assertTrue(TareaCompleta.esEnlace(m("l", true, url = "https://ejemplo.mx", archivo = null)))
        assertFalse(TareaCompleta.esEnlace(m("a", true)))
    }

    @Test
    fun `las iniciales no toman el título de cortesía`() {
        assertEquals("MR", TareaCompleta.iniciales("Mtra. Ramírez"))
        assertEquals("JA", TareaCompleta.iniciales("Jorge Aguilar López"))
        assertEquals("?", TareaCompleta.iniciales("  "))
    }
}
