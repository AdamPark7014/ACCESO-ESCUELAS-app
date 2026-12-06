package mx.accesoescuelas.movil.datos

import kotlinx.coroutines.runBlocking
import mx.accesoescuelas.movil.dominio.AdjuntoDeComunicado
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import okio.BufferedSource
import okio.ForwardingSource
import okio.buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.IOException

/**
 * La descarga de adjuntos: a la memoria temporal PRIVADA, con un nombre que no puede salirse de su carpeta, sin
 * dejar archivos a medias y sin bajar dos veces lo que ya se bajó completo.
 */
class RepositorioComunicadosTest {

    @get:Rule
    val carpeta = TemporaryFolder()

    private class ApiFalsa(private val cuerpo: () -> ResponseBody) : ApiComunicacion {
        var descargas = 0
        val pedidos = mutableListOf<Triple<String, String, String>>()
        override suspend fun adjunto(tenantId: String, id: String, adjuntoId: String): ResponseBody {
            descargas++
            pedidos += Triple(tenantId, id, adjuntoId)
            return cuerpo()
        }

        override suspend fun conversaciones(tenantId: String, pagina: Int?) = noSeUsa()
        override suspend fun resumenDeMensajes(tenantId: String) = noSeUsa()
        override suspend fun contactos(tenantId: String) = noSeUsa()
        override suspend fun abrirConversacion(tenantId: String, id: String, antes: String?) = noSeUsa()
        override suspend fun iniciarConversacion(tenantId: String, cuerpo: PeticionIniciarConversacion) = noSeUsa()
        override suspend fun enviarMensaje(tenantId: String, id: String, cuerpo: PeticionMensaje) = noSeUsa()
        override suspend fun marcarConversacionLeida(tenantId: String, id: String) = noSeUsa()
        override suspend fun ocultarConversacion(tenantId: String, id: String) = noSeUsa()
        override suspend fun ocultarMensaje(tenantId: String, id: String, mensajeId: String) = noSeUsa()
        override suspend fun reportarConversacion(tenantId: String, id: String, cuerpo: PeticionReporte) = noSeUsa()
        override suspend fun bandejaDeComunicados(tenantId: String, pagina: Int?) = noSeUsa()
        override suspend fun comunicado(tenantId: String, id: String) = noSeUsa()
        override suspend fun marcarComunicadoLeido(tenantId: String, id: String) = noSeUsa()
        override suspend fun enterado(tenantId: String, id: String) = noSeUsa()
    }

    private val pdf = "%PDF-1.4 contenido".toByteArray()

    private fun cuerpoPdf() = pdf.toResponseBody("application/pdf".toMediaType())

    private fun adjunto(nombre: String = "Circular.pdf", bytes: Long = pdf.size.toLong()) =
        AdjuntoDeComunicado("adj-1", nombre, "application/pdf", bytes)

    @Test
    fun `se baja a la carpeta de adjuntos del cache y el contenido es el que mando el servidor`() = runBlocking {
        val api = ApiFalsa(::cuerpoPdf)
        val repo = RepositorioComunicados(api, carpeta.root)
        val f = repo.descargarAdjunto("t1", "com-1", adjunto())
        assertEquals("Circular.pdf", f.name)
        assertEquals(File(carpeta.root, RepositorioComunicados.CARPETA).canonicalPath, f.parentFile!!.parentFile!!.canonicalPath)
        assertTrue(f.readBytes().contentEquals(pdf))
        assertEquals(Triple("t1", "com-1", "adj-1"), api.pedidos.single())
    }

    @Test
    fun `lo ya bajado completo se reutiliza sin volver a pedirlo`() = runBlocking {
        val api = ApiFalsa(::cuerpoPdf)
        val repo = RepositorioComunicados(api, carpeta.root)
        val a = repo.descargarAdjunto("t1", "com-1", adjunto())
        val b = repo.descargarAdjunto("t1", "com-1", adjunto())
        assertEquals(a, b)
        assertEquals(1, api.descargas)
    }

    @Test
    fun `un nombre hostil no se sale de su carpeta`() = runBlocking {
        val repo = RepositorioComunicados(ApiFalsa(::cuerpoPdf), carpeta.root)
        val f = repo.descargarAdjunto("t1", "../../com", adjunto(nombre = "../../../etc/passwd"))
        val raiz = File(carpeta.root, RepositorioComunicados.CARPETA).canonicalFile
        assertTrue(f.canonicalPath, f.canonicalPath.startsWith(raiz.path + File.separator))
        assertEquals("passwd.pdf", f.name)
    }

    @Test
    fun `dos comunicados con el mismo nombre de archivo no se pisan`() = runBlocking {
        var n = 0
        val repo = RepositorioComunicados(ApiFalsa { "contenido ${n++}".toResponseBody("application/pdf".toMediaType()) }, carpeta.root)
        val a = repo.descargarAdjunto("t1", "com-1", adjunto(bytes = 0))
        val b = repo.descargarAdjunto("t1", "com-2", adjunto(bytes = 0))
        assertTrue(a != b)
        assertEquals("contenido 0", a.readText())
        assertEquals("contenido 1", b.readText())
    }

    @Test
    fun `una descarga cortada no deja un archivo a medias`() {
        val roto = object : ResponseBody() {
            override fun contentType() = "application/pdf".toMediaType()
            override fun contentLength() = -1L
            override fun source(): BufferedSource {
                var lecturas = 0
                return object : ForwardingSource(Buffer().writeUtf8("abc")) {
                    override fun read(sink: Buffer, byteCount: Long): Long {
                        if (lecturas++ > 0) throw IOException("se cortó la señal")
                        return super.read(sink, byteCount)
                    }
                }.buffer()
            }
        }
        val repo = RepositorioComunicados(ApiFalsa { roto }, carpeta.root)
        try {
            runBlocking { repo.descargarAdjunto("t1", "com-1", adjunto(bytes = 3)) }
            fail("debía fallar")
        } catch (e: IOException) {
            // esperado
        }
        val restos = File(carpeta.root, RepositorioComunicados.CARPETA).walkTopDown().filter { it.isFile }.toList()
        assertTrue("quedó $restos", restos.isEmpty())
    }

    @Test
    fun `lo que lleva mas de un dia en la carpeta se borra`() = runBlocking {
        val raiz = File(carpeta.root, RepositorioComunicados.CARPETA).apply { mkdirs() }
        val viejo = File(raiz, "viejo/Viejo.pdf").apply { parentFile!!.mkdirs(); writeText("x") }
        viejo.setLastModified(System.currentTimeMillis() - 2L * 24 * 60 * 60 * 1000)
        val reciente = File(raiz, "reciente/Reciente.pdf").apply { parentFile!!.mkdirs(); writeText("x") }
        RepositorioComunicados(ApiFalsa(::cuerpoPdf), carpeta.root).descargarAdjunto("t1", "com-1", adjunto())
        assertFalse(viejo.exists())
        assertTrue(reciente.exists())
    }
}

/** Las llamadas que esta prueba no toca: si alguna se llamara, la prueba falla con un mensaje claro. */
private fun noSeUsa(): Nothing = throw UnsupportedOperationException("no se usa en esta prueba")
