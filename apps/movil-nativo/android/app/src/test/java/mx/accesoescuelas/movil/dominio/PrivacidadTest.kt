package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** El permiso de entrar con la cara, dicho por quien pregunta: este tutor. */
class PrivacidadTest {

    private val vigente = "hash-vigente"

    private fun hijo(id: String = "a1", puedeConsentir: Boolean = true) =
        HijoDelPortal(id, "Mateo Pérez", "PRIMARIA", null, "3A", puedeConsentir = puedeConsentir, parentesco = "madre")

    private fun permiso(
        id: String,
        estado: String,
        hash: String? = vigente,
        alumnoId: String = "a1",
        proposito: String = Privacidad.PROPOSITO_ROSTRO,
    ) = PermisoFirmado(id, alumnoId, proposito, estado, hash, "2026-12-01T10:00:00.000Z", null)

    private fun estado(h: HijoDelPortal, permisos: List<PermisoFirmado>, hash: String? = vigente) =
        Privacidad.estadoDelRostro(h, permisos, hash)

    @Test
    fun `firmado sobre el aviso vigente es autorizado y se puede retirar, no volver a autorizar`() {
        val e = estado(hijo(), listOf(permiso("p1", "OTORGADO")))
        assertEquals(EstadoDelRostro.AUTORIZADO, e)
        assertTrue(Privacidad.puedeRetirar(e))
        assertFalse(Privacidad.puedeAutorizar(e))
    }

    @Test
    fun `firmado sobre un aviso viejo pide volver a autorizar, y tambien se puede retirar`() {
        val e = estado(hijo(), listOf(permiso("p1", "OTORGADO", hash = "hash-viejo")))
        assertEquals(EstadoDelRostro.VERSION_ANTERIOR, e)
        assertTrue(Privacidad.puedeAutorizar(e))
        assertTrue(Privacidad.puedeRetirar(e))
    }

    @Test
    fun `retirado se puede volver a autorizar y no hay nada que retirar`() {
        val e = estado(hijo(), listOf(permiso("p1", "REVOCADO")))
        assertEquals(EstadoDelRostro.RETIRADO, e)
        assertTrue(Privacidad.puedeAutorizar(e))
        assertFalse(Privacidad.puedeRetirar(e))
    }

    @Test
    fun `sin permisos de este tutor se dice que no lo ha autorizado el, no que no este autorizado`() {
        val e = estado(hijo(), emptyList())
        assertEquals(EstadoDelRostro.SIN_AUTORIZAR, e)
        assertTrue(Privacidad.puedeAutorizar(e))
        assertTrue(Privacidad.titulo(e).contains("tú"))
        assertFalse(Privacidad.titulo(e).lowercase().contains("no está autorizado"))
    }

    @Test
    fun `quien no puede firmar por el hijo no ve ningun boton`() {
        val e = estado(hijo(puedeConsentir = false), emptyList())
        assertEquals(EstadoDelRostro.NO_TE_CORRESPONDE, e)
        assertFalse(Privacidad.puedeAutorizar(e))
        assertFalse(Privacidad.puedeRetirar(e))
    }

    @Test
    fun `sin aviso de privacidad publicado no hay nada que autorizar`() {
        val e = estado(hijo(), emptyList(), hash = null)
        assertEquals(EstadoDelRostro.SIN_AVISO, e)
        assertFalse(Privacidad.puedeAutorizar(e))
    }

    @Test
    fun `sin aviso, lo ya firmado se sigue pudiendo retirar`() {
        val e = estado(hijo(), listOf(permiso("p1", "OTORGADO", hash = "x")), hash = null)
        assertEquals(EstadoDelRostro.VERSION_ANTERIOR, e)
        assertTrue(Privacidad.puedeRetirar(e))
    }

    @Test
    fun `los permisos de otro hijo o de otro proposito no cuentan`() {
        val permisos = listOf(
            permiso("p1", "OTORGADO", alumnoId = "a2"),
            permiso("p2", "OTORGADO", proposito = "IMAGEN_ALUMNO"),
        )
        assertEquals(EstadoDelRostro.SIN_AUTORIZAR, estado(hijo("a1"), permisos))
        assertEquals(EstadoDelRostro.AUTORIZADO, estado(hijo("a2"), permisos))
    }

    @Test
    fun `retirar quita todos los permisos de cara vigentes de ese hijo y solo esos`() {
        val permisos = listOf(
            permiso("viejo", "OTORGADO", hash = "hash-viejo"),
            permiso("nuevo", "OTORGADO"),
            permiso("ya-retirado", "REVOCADO"),
            permiso("otro-hijo", "OTORGADO", alumnoId = "a2"),
            permiso("otra-cosa", "OTORGADO", proposito = "COMUNICACIONES"),
        )
        assertEquals(listOf("viejo", "nuevo"), Privacidad.idsPorRetirar("a1", permisos))
        assertEquals(EstadoDelRostro.AUTORIZADO, estado(hijo(), permisos))
    }

    @Test
    fun `lo que se le dice a la persona explica que pasa`() {
        assertTrue(Privacidad.explicacionDeRetirar("Mateo").contains("credencial"))
        assertTrue(Privacidad.explicacionDeRetirar("Mateo").contains("Mateo dejará de poder entrar con la cara"))
        assertTrue(Privacidad.explicacionDeAutorizar("Mateo").contains("ninguna foto"))
        assertEquals("¿Autorizas que Mateo entre con la cara?", Privacidad.preguntaDeAutorizar("Mateo"))
    }
}
