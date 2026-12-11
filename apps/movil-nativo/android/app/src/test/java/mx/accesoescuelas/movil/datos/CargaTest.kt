package mx.accesoescuelas.movil.datos

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException

/** Un 403 esconde la entrada; los demás fallos se dicen y no borran lo que ya se veía. */
class CargaTest {

    @Test
    fun `un 403 deja la entrada como no disponible, sin mensaje de permiso`() {
        val c = Carga(datos = listOf(1, 2)).pidiendo().fallo(errorHttp(403, "No tienes permiso"), "respaldo")
        assertTrue(c.noDisponible)
        assertFalse(c.visible)
        assertNull("no hay texto que enseñar", c.error)
        assertNull(c.datos)
        assertFalse(c.cargando)
    }

    @Test
    fun `sin senal se dice y se conserva lo que ya estaba`() {
        val c = Carga(datos = listOf(1, 2)).pidiendo().fallo(IOException("sin ruta"), "respaldo")
        assertEquals(Fallos.SIN_SENAL, c.error)
        assertEquals(listOf(1, 2), c.datos)
        assertTrue(c.visible)
        assertFalse(c.cargando)
    }

    @Test
    fun `un 500 usa el texto de respaldo`() {
        val c = Carga<List<Int>>().pidiendo().fallo(errorHttp(500, "boom interno"), "No pudimos traer tus avisos.")
        assertEquals("No pudimos traer tus avisos.", c.error)
        assertTrue(c.visible)
    }

    @Test
    fun `un 400 trae el texto del servidor`() {
        val c = Carga<List<Int>>().fallo(errorHttp(400, "Solo se justifican hasta 5 días."), "respaldo")
        assertEquals("Solo se justifican hasta 5 días.", c.error)
    }

    @Test
    fun `llegar borra el error y el no disponible de antes`() {
        val mala = Carga<List<Int>>(noDisponible = true, error = "x")
        val c = mala.llego(listOf(9))
        assertEquals(listOf(9), c.datos)
        assertNull(c.error)
        assertFalse(c.noDisponible)
        assertFalse(c.cargando)
    }

    @Test
    fun `pedir conserva los datos y limpia el error`() {
        val c = Carga(datos = listOf(1), error = "viejo").pidiendo()
        assertTrue(c.cargando)
        assertNull(c.error)
        assertEquals(listOf(1), c.datos)
    }

    @Test
    fun `mientras no llega la primera respuesta la entrada se ve`() {
        assertTrue(Carga<List<Int>>().visible)
    }
}
