package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Test

/** El horario y los reportes en el teléfono: mismas reglas que la web. */
class HorarioTest {
    private fun b(id: String, dia: Int, inicio: String) =
        BloqueHorario(id, dia, inicio, "09:00", "", "Español", "1-A", emptyList())

    @Test
    fun `fin de semana solo si hay clases`() {
        assertEquals(listOf(1, 2, 3, 4, 5), Horario.diasVisibles(listOf(b("1", 1, "08:00"))))
        assertEquals(listOf(1, 2, 3, 4, 5, 6), Horario.diasVisibles(listOf(b("1", 6, "08:00"))))
    }

    @Test
    fun `las clases del dia van por hora y el domingo abre en lunes`() {
        assertEquals(listOf("m", "t"), Horario.delDia(listOf(b("t", 1, "10:00"), b("m", 1, "07:00"), b("x", 2, "06:00")), 1).map { it.id })
        assertEquals(1, Horario.diaInicial(7, listOf(b("1", 1, "08:00"))))
        assertEquals(3, Horario.diaInicial(3, emptyList()))
        assertEquals("8:00 a 9:00", Horario.rango(b("1", 1, "08:00")))
    }

    @Test
    fun `cuenta los reportes sin leer`() {
        val r = ReporteDelHijo("1", "Ana", "CONDUCTA", "LEVE", "", "", "", "ABIERTA", "", false)
        assertEquals(1, Reportes.pendientes(listOf(r, r.copy(id = "2", enterado = true))))
    }
}
