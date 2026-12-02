package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** «Mis clases» en la app: el botón y la línea que ve el alumno, caso por caso. */
class MisClasesTest {

    private fun tarea(
        grupo: GrupoTarea = GrupoTarea.PRONTO,
        seAcepta: Boolean = true,
        devuelta: Boolean = false,
        enPapel: Boolean = false,
        cuestionario: Boolean = false,
        usados: Int = 0,
        restantes: Int? = null,
    ) = TareaQueSigue(
        tareaId = "t", titulo = "Ecuaciones", curso = "Matemáticas", venceEn = "2026-12-10T05:59:59.000Z",
        grupo = grupo, seAcepta = seAcepta, aceptaHasta = null, devuelta = devuelta, enPapel = enPapel,
        esCuestionario = cuestionario, minutosCuestionario = if (cuestionario) 20 else null,
        intentosUsados = usados, restantes = restantes, observacion = null,
    )

    @Test
    fun `lo que ya no se acepta o va en papel no ofrece botón`() {
        assertNull(MisClases.accion(tarea(seAcepta = false)))
        assertNull(MisClases.accion(tarea(enPapel = true)))
    }

    @Test
    fun `el botón dice lo que toca`() {
        assertEquals("Entregar", MisClases.accion(tarea()))
        assertEquals("Entregar tarde", MisClases.accion(tarea(grupo = GrupoTarea.VENCIDA)))
        assertEquals("Corregir", MisClases.accion(tarea(devuelta = true)))
        assertEquals("Contestar", MisClases.accion(tarea(cuestionario = true)))
    }

    @Test
    fun `los intentos que quedan cuentan el que va a mandar`() {
        val d = MisClases.detalle(tarea(usados = 1, restantes = 1)) { "9 dic 2026" }
        assertEquals("Matemáticas · vence el 9 dic 2026 · te quedan 2 intentos", d)
        val ultimo = MisClases.detalle(tarea(usados = 1, restantes = 0)) { "9 dic 2026" }
        assertEquals("Matemáticas · vence el 9 dic 2026 · último intento", ultimo)
    }

    @Test
    fun `el promedio general solo cuenta materias con nota`() {
        val p = listOf(PromedioMateria("Mate", 88.5), PromedioMateria("Español", 92.0), PromedioMateria("EF", null))
        assertEquals(90.3, MisClases.promedioGeneral(p)!!, 0.0001)
        assertNull(MisClases.promedioGeneral(listOf(PromedioMateria("EF", null))))
    }
}
