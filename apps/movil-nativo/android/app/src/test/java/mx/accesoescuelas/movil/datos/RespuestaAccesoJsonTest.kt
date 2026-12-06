package mx.accesoescuelas.movil.datos

import com.squareup.moshi.Moshi
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Lo que manda `POST /auth/login` (`apps/api/src/auth/auth.service.ts`), con y sin verificación en dos pasos. */
class RespuestaAccesoJsonTest {

    private val moshi = Moshi.Builder().build()

    private fun leer(json: String): RespuestaAcceso = moshi.adapter(RespuestaAcceso::class.java).fromJson(json)!!

    @Test
    fun `sin dos pasos trae la sesion`() {
        val r = leer(
            """{"accessToken":"t","usuario":{"id":"u1","email":"a@b.mx","nombre":"Ana","rol":"TUTOR","tenantId":"t1","tutorId":"tu1"},"campoNuevo":1}""",
        ).aResultado()
        assertTrue(r is ResultadoDeEntrada.Entro)
        assertEquals("u1", (r as ResultadoDeEntrada.Entro).sesion.usuarioId)
        assertEquals("t", r.sesion.token)
    }

    @Test
    fun `con dos pasos trae el desafio y ya no tumba el lector`() {
        val r = leer("""{"requiere2fa":true,"desafio":"d.e.f"}""").aResultado()
        assertEquals(ResultadoDeEntrada.PideCodigo("d.e.f"), r)
    }

    @Test
    fun `una cuenta que debe activar la verificacion no entra ni guarda la sesion`() {
        val r = leer(
            """{"accessToken":"t","usuario":{"id":"u1","email":"a@b.mx","nombre":"Ana","rol":"ADMIN","tenantId":"t1"},"debeActivar2fa":true}""",
        ).aResultado()
        assertEquals(ResultadoDeEntrada.ActivarEnLaWeb, r)
    }

    @Test(expected = IllegalStateException::class)
    fun `una respuesta sin sesion ni desafio es un error, no una contrasena mala`() {
        leer("""{"ok":true}""").aResultado()
    }
}
