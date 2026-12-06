package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** «Mis calificaciones» y «Mis avisos» del alumno en la app: lo puro, caso por caso (A-03, A-01). */
class MisCalificacionesTest {

    private fun tarea(id: String, estado: EstadoDeTarea, nota: Double? = null) =
        TareaConNota(id, "Tarea $id", null, null, null, estado, nota, null)

    private fun materia(nombre: String, total: Double?, vararg t: TareaConNota) =
        MateriaConNotas("c-$nombre", nombre, total, t.toList())

    @Test
    fun `un estado desconocido se trata como pendiente y no tumba la pantalla`() {
        assertEquals(EstadoDeTarea.CALIFICADA, EstadoDeTarea.de("CALIFICADA"))
        assertEquals(EstadoDeTarea.PENDIENTE, EstadoDeTarea.de("ALGO_NUEVO"))
    }

    @Test
    fun `cada estado tiene el mismo texto que la web`() {
        assertEquals("Calificada", Notas.etiqueta(EstadoDeTarea.CALIFICADA))
        assertEquals("Entregada · por calificar", Notas.etiqueta(EstadoDeTarea.POR_CALIFICAR))
        assertEquals("Devuelta para corregir", Notas.etiqueta(EstadoDeTarea.DEVUELTA))
        assertEquals("Sin entregar · cuenta 0", Notas.etiqueta(EstadoDeTarea.SIN_ENTREGAR))
        assertEquals("Con prórroga", Notas.etiqueta(EstadoDeTarea.CON_PRORROGA))
    }

    @Test
    fun `solo lo devuelto o sin entregar pide atención`() {
        assertTrue(Notas.pideAtencion(EstadoDeTarea.DEVUELTA))
        assertTrue(Notas.pideAtencion(EstadoDeTarea.SIN_ENTREGAR))
        assertFalse(Notas.pideAtencion(EstadoDeTarea.CALIFICADA))
        assertFalse(Notas.pideAtencion(EstadoDeTarea.PENDIENTE))
    }

    @Test
    fun `el promedio general es el de las materias con nota y no cuenta las vacías`() {
        val m = listOf(materia("Mate", 88.5), materia("Español", 92.0), materia("EF", null))
        assertEquals(90.3, Notas.promedioGeneral(m)!!, 0.0001)
        assertNull(Notas.promedioGeneral(listOf(materia("EF", null))))
        assertNull(Notas.promedioGeneral(emptyList()))
    }

    @Test
    fun `el promedio general da lo mismo que Mis clases con las mismas materias`() {
        val misClases = listOf(PromedioMateria("Mate", 88.5), PromedioMateria("Español", 92.0))
        val notas = listOf(materia("Mate", 88.5), materia("Español", 92.0))
        assertEquals(MisClases.promedioGeneral(misClases), Notas.promedioGeneral(notas))
    }

    @Test
    fun `cuenta las tareas por estado de todas las materias`() {
        val m = listOf(
            materia("A", 80.0, tarea("1", EstadoDeTarea.CALIFICADA, 80.0), tarea("2", EstadoDeTarea.POR_CALIFICAR)),
            materia("B", 0.0, tarea("3", EstadoDeTarea.SIN_ENTREGAR), tarea("4", EstadoDeTarea.DEVUELTA)),
        )
        val c = Notas.contar(m)
        assertEquals(1, c[EstadoDeTarea.CALIFICADA])
        assertEquals(1, c[EstadoDeTarea.SIN_ENTREGAR])
        assertEquals(0, c[EstadoDeTarea.EXENTA])
        assertEquals(2, Notas.porCalificar(c))
    }

    private fun aviso(id: String, leida: String? = null, creado: String = "2026-12-05T10:00:00Z", destino: String? = null) =
        AvisoDelPortal(id, "TAREA", "t", "c", null, null, leida, creado, destino)

    @Test
    fun `los avisos sin leer van antes que los leídos y los más nuevos arriba`() {
        val lista = listOf(
            aviso("leido-nuevo", leida = "2026-12-05T11:00:00Z", creado = "2026-12-05T10:30:00Z"),
            aviso("pendiente-viejo", creado = "2026-12-04T10:00:00Z"),
            aviso("pendiente-nuevo", creado = "2026-12-05T10:00:00Z"),
        )
        assertEquals(listOf("pendiente-nuevo", "pendiente-viejo", "leido-nuevo"), MisAvisos.ordenados(lista).map { it.id })
        assertEquals(2, MisAvisos.sinLeer(lista))
    }

    @Test
    fun `un aviso lleva a la pestana que explica`() {
        assertEquals(DestinoDeAviso.CLASES, MisAvisos.destino(aviso("a", destino = "TAREA")))
        assertEquals(DestinoDeAviso.NOTAS, MisAvisos.destino(aviso("b", destino = "CALIFICACION")))
        assertEquals(DestinoDeAviso.BOLETA, MisAvisos.destino(aviso("c", destino = "BOLETA")))
        assertNull(MisAvisos.destino(aviso("d")))
    }

    @Test
    fun `marcar leido solo toca al aviso pedido y no pisa la hora de uno ya leido`() {
        val nuevo = aviso("a")
        assertEquals("2026-12-05T12:00:00Z", MisAvisos.marcado(nuevo, "a", "2026-12-05T12:00:00Z").leidaEn)
        assertNull(MisAvisos.marcado(nuevo, "otro", "2026-12-05T12:00:00Z").leidaEn)
        val leido = aviso("b", leida = "2026-12-05T09:00:00Z")
        assertEquals("2026-12-05T09:00:00Z", MisAvisos.marcado(leido, "b", "2026-12-05T12:00:00Z").leidaEn)
    }
}
