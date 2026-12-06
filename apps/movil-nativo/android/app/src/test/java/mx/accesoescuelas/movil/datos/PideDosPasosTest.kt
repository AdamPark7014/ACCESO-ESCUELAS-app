package mx.accesoescuelas.movil.datos

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Cuándo el cliente avisa que el colegio pide la verificación en dos pasos (y cuándo no). */
class PideDosPasosTest {
    private val cuerpo = """{"statusCode":403,"code":"DOS_PASOS_REQUERIDO","message":"Activa la verificación"}"""

    @Test
    fun `un 403 con token y el codigo pide dos pasos`() {
        assertTrue(pideDosPasos(403, hayToken = true) { cuerpo })
    }

    @Test
    fun `sin token es el login y no cierra nada`() {
        assertFalse(pideDosPasos(403, hayToken = false) { cuerpo })
    }

    @Test
    fun `un 403 de permisos normal no cierra la sesion`() {
        assertFalse(pideDosPasos(403, hayToken = true) { """{"statusCode":403,"message":"Sin permiso"}""" })
    }

    @Test
    fun `otro codigo con el mismo texto no cuenta`() {
        assertFalse(pideDosPasos(401, hayToken = true) { cuerpo })
        assertFalse(pideDosPasos(200, hayToken = true) { cuerpo })
    }

    @Test
    fun `un cuerpo que no se puede leer no truena`() {
        assertFalse(pideDosPasos(403, hayToken = true) { error("sin cuerpo") })
    }
}
