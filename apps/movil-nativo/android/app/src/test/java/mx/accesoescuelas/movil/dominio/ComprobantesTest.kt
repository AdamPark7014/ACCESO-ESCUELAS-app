package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

/** El comprobante opcional: solo fotos y PDF, hasta 25 MB. El servidor decide; aquí se evita subir en balde. */
class ComprobantesTest {

    private val mb = 1024L * 1024

    @Test
    fun `una foto o un pdf razonables sirven`() {
        assertNull(Comprobantes.revisar("nota.jpg", "image/jpeg", 2 * mb))
        assertNull(Comprobantes.revisar("receta.pdf", "application/pdf", 300 * 1024))
        assertNull(Comprobantes.revisar("foto.heic", "image/heic", 25 * mb))
    }

    @Test
    fun `vacio o de mas de 25 MB no sirve`() {
        assertEquals("Ese archivo está vacío.", Comprobantes.revisar("a.pdf", "application/pdf", 0))
        assertNotNull(Comprobantes.revisar("gigante.pdf", "application/pdf", 25 * mb + 1))
        assertNull(Comprobantes.revisar("justo.pdf", "application/pdf", 25 * mb))
    }

    @Test
    fun `lo que no es foto ni pdf no sirve`() {
        assertEquals("Solo se aceptan fotos y PDF.", Comprobantes.revisar("a.docx", "application/vnd.openxmlformats", 1000))
        assertNotNull(Comprobantes.revisar("a.mp4", "video/mp4", 1000))
    }

    @Test
    fun `el tipo del sistema manda salvo que no diga nada`() {
        assertEquals("image/png", Comprobantes.tipoDeContenido("x.bin", "image/png"))
        assertEquals("application/pdf", Comprobantes.tipoDeContenido("receta.PDF", null))
        assertEquals("image/jpeg", Comprobantes.tipoDeContenido("foto.jpeg", "application/octet-stream"))
        assertEquals("application/octet-stream", Comprobantes.tipoDeContenido("raro", null))
    }

    @Test
    fun `el nombre sale sin ruta y con respaldo`() {
        assertEquals("nota.pdf", Comprobantes.nombreLimpio(" /storage/emulated/0/nota.pdf ", "application/pdf"))
        assertEquals("comprobante.pdf", Comprobantes.nombreLimpio(null, "application/pdf"))
        assertEquals("comprobante.jpg", Comprobantes.nombreLimpio("", "image/jpeg"))
    }

    @Test
    fun `el tamano se lee facil`() {
        assertEquals("340 KB", Comprobantes.tamanoLegible(340 * 1024))
        assertEquals("1.5 MB", Comprobantes.tamanoLegible((1.5 * mb).toLong()))
        assertEquals("900 B", Comprobantes.tamanoLegible(900))
    }
}
