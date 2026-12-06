package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

/** Las mismas reglas que `apps/web/lib/dos-pasos.ts`: 6 números, o un respaldo `ABCDE-12345`. */
class SegundoPasoTest {

    @Test
    fun `el codigo de la aplicacion deja solo seis numeros`() {
        assertEquals("123456", SegundoPaso.soloSeisNumeros("123 456"))
        assertEquals("123456", SegundoPaso.soloSeisNumeros("123-4567"))
        assertEquals("", SegundoPaso.soloSeisNumeros("abc"))
        assertTrue(SegundoPaso.codigoCompleto("123456"))
        assertFalse(SegundoPaso.codigoCompleto("12345"))
        assertFalse(SegundoPaso.codigoCompleto("12345a"))
    }

    @Test
    fun `el codigo de respaldo toma la forma ABCDE-12345`() {
        assertEquals("ABCDE-23456", SegundoPaso.formaDeRespaldo("abcde23456"))
        assertEquals("ABCDE-23456", SegundoPaso.formaDeRespaldo("abcde 23456"))
        assertEquals("ABCDE-23456", SegundoPaso.formaDeRespaldo("ABCDE-234567892"))
        assertEquals("ABC", SegundoPaso.formaDeRespaldo("a-b-c"))
        assertTrue(SegundoPaso.respaldoCompleto("abcde-23456"))
        assertFalse(SegundoPaso.respaldoCompleto("abcde-2345"))
    }

    @Test
    fun `lo que no puede estar en un codigo de respaldo no entra`() {
        // El servidor usa ABCDEFGHJKMNPQRSTUVWXYZ23456789: sin O/0 ni I/1/L.
        assertEquals("ABCDE", SegundoPaso.formaDeRespaldo("AB0O1ILCDE"))
        assertFalse(SegundoPaso.respaldoCompleto("ABCDE-12345"))
    }

    @Test
    fun `que decir cuando falla el segundo paso`() {
        val vencido = SegundoPaso.fallo(401, "El desafío venció. Vuelve a entrar.", false, false)
        assertTrue(vencido.volverALaContrasena)
        assertTrue(SegundoPaso.fallo(401, "Desafío inválido", false, false).volverALaContrasena)
        // Cuenta bloqueada o cerrada: cualquier código da «Credenciales inválidas»; no se queda en un callejón.
        assertTrue(SegundoPaso.fallo(401, "Credenciales inválidas", false, false).volverALaContrasena)
        val malo = SegundoPaso.fallo(401, "Código incorrecto", false, false)
        assertFalse(malo.volverALaContrasena)
        assertTrue(malo.texto.contains("30 segundos"))
        assertTrue(SegundoPaso.fallo(401, "Código de respaldo incorrecto o ya usado", true, false).texto.contains("una sola vez"))
        assertTrue(SegundoPaso.fallo(429, null, false, false).texto.contains("un minuto"))
        assertTrue(SegundoPaso.fallo(null, null, false, true).texto.contains("conexión"))
        assertFalse(SegundoPaso.fallo(500, "Internal server error", false, false).texto.contains("Internal"))
    }

    @Test
    fun `el desafio vence a los cinco minutos`() {
        val pedido = Instant.parse("2026-12-06T18:00:00Z")
        assertFalse(SegundoPaso.desafioVencido(pedido, pedido.plusSeconds(299)))
        assertTrue(SegundoPaso.desafioVencido(pedido, pedido.plusSeconds(300)))
    }
}
