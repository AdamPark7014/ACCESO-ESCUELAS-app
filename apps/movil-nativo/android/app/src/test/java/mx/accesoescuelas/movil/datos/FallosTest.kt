package mx.accesoescuelas.movil.datos

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import retrofit2.HttpException
import retrofit2.Response
import java.io.IOException
import java.net.SocketTimeoutException

/** Por qué falló una petición, dicho como le sirve a la pantalla. */
class FallosTest {

    private fun http(codigo: Int, cuerpo: String) =
        HttpException(Response.error<Any>(codigo, cuerpo.toResponseBody("application/json".toMediaType())))

    @Test
    fun `sin senal es sin respuesta, tambien por tiempo agotado`() {
        val f = Fallos.de(IOException("sin ruta"), "respaldo")
        assertTrue(f is Fallo.SinSenal)
        assertEquals(Fallos.SIN_SENAL, f.mensaje)
        assertNull(f.codigoHttp)
        assertTrue(Fallos.de(SocketTimeoutException(), "respaldo") is Fallo.SinSenal)
    }

    @Test
    fun `un 403 trae el texto del servidor y no se reintenta`() {
        val f = Fallos.de(http(403, """{"message":"Ya no atiendes a esa familia."}"""), "respaldo")
        assertTrue(f is Fallo.SinPermiso)
        assertEquals("Ya no atiendes a esa familia.", f.mensaje)
        assertEquals(403, f.codigoHttp)
    }

    @Test
    fun `un 404 de una version vieja de la app se explica y no revienta`() {
        val f = Fallos.de(http(404, """{"statusCode":404,"message":"Cannot GET /api/tenants/t/comunicados"}"""), "respaldo")
        assertTrue(f is Fallo.NoExiste)
        assertEquals(404, f.codigoHttp)
        assertEquals("respaldo", Fallos.de(http(404, ""), "respaldo").mensaje)
    }

    @Test
    fun `un 422 une los mensajes de validacion`() {
        val f = Fallos.de(http(422, """{"message":["Escribe el mensaje","El mensaje es muy largo"]}"""), "respaldo")
        assertTrue(f is Fallo.Rechazo)
        assertEquals("Escribe el mensaje. El mensaje es muy largo", f.mensaje)
        assertEquals(422, f.codigoHttp)
    }

    @Test
    fun `un 500 no enseña el texto crudo del servidor`() {
        val f = Fallos.de(http(500, """{"message":"Internal server error: relation does not exist"}"""), "No pudimos traer tus mensajes.")
        assertTrue(f is Fallo.DelServidor)
        assertEquals("No pudimos traer tus mensajes.", f.mensaje)
        assertEquals(500, f.codigoHttp)
    }

    @Test
    fun `cualquier otra cosa usa el respaldo`() {
        val f = Fallos.de(IllegalStateException("raro"), "respaldo")
        assertTrue(f is Fallo.Otro)
        assertEquals("respaldo", f.mensaje)
        assertNull(f.codigoHttp)
    }

    @Test
    fun `un texto larguisimo se recorta`() {
        val f = Fallos.de(http(403, """{"message":"${"x".repeat(900)}"}"""), "respaldo")
        assertEquals(601, f.mensaje.length)
        assertTrue(f.mensaje.endsWith("…"))
    }
}
