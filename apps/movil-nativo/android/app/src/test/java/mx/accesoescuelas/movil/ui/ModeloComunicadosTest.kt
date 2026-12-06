package mx.accesoescuelas.movil.ui

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestCoroutineScheduler
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import mx.accesoescuelas.movil.datos.Fallos
import mx.accesoescuelas.movil.datos.FuenteDeComunicados
import mx.accesoescuelas.movil.datos.Sesion
import mx.accesoescuelas.movil.datos.errorHttp
import mx.accesoescuelas.movil.dominio.AcuseDeEnterado
import mx.accesoescuelas.movil.dominio.AdjuntoDeComunicado
import mx.accesoescuelas.movil.dominio.AutorDeComunicado
import mx.accesoescuelas.movil.dominio.BandejaDeComunicados
import mx.accesoescuelas.movil.dominio.ComunicadoCompleto
import mx.accesoescuelas.movil.dominio.ComunicadoEnLista
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.File
import java.io.IOException
import java.time.Instant

/** El modelo de comunicados sin red ni pantalla. */
@OptIn(ExperimentalCoroutinesApi::class)
class ModeloComunicadosTest {

    private val planificador = TestCoroutineScheduler()
    private var sesionActual: Sesion? = SESION
    private val servidor = Servidor()
    private lateinit var modelo: ModeloComunicados

    private val e: EstadoComunicados get() = modelo.estado.value

    @Before
    fun preparar() {
        Dispatchers.setMain(UnconfinedTestDispatcher(planificador))
        modelo = ModeloComunicados(servidor, { sesionActual }, { AHORA })
    }

    @After
    fun limpiar() {
        Dispatchers.resetMain()
    }

    /* ───────────────────────────── la lista ───────────────────────────── */

    @Test
    fun `la lista se carga con el conteo de sin leer`() {
        servidor.lista = listOf(enLista("c1"), enLista("c2", leido = true))
        modelo.cargarLista()
        assertEquals(listOf("c1", "c2"), e.lista!!.map { it.id })
        assertEquals(2, e.total)
        assertEquals(1, e.sinLeer)
        assertFalse(e.hayMas)
        assertFalse(e.cargando)
        assertNull(e.error)
    }

    @Test
    fun `con mas paginas cargar mas junta sin repetir y deja de ofrecer cuando ya no hay`() {
        servidor.alBandeja = { pagina ->
            if (pagina == 1) BandejaDeComunicados(3, 3, 1, listOf(enLista("c1"), enLista("c2")))
            else BandejaDeComunicados(3, 3, pagina, listOf(enLista("c2"), enLista("c3")))
        }
        modelo.cargarLista()
        assertTrue(e.hayMas)
        modelo.cargarMas()
        assertEquals(listOf("c1", "c2", "c3"), e.lista!!.map { it.id })
        assertFalse(e.hayMas)
        modelo.cargarMas()
        assertEquals(listOf(1, 2), servidor.paginasPedidas)
    }

    @Test
    fun `sin senal con la lista a la vista se queda con lo ultimo`() {
        servidor.lista = listOf(enLista("c1"))
        modelo.cargarLista()
        servidor.alBandeja = { throw IOException("sin ruta") }
        modelo.cargarLista()
        assertEquals(1, e.lista!!.size)
        assertTrue(e.sinSenal)
        assertNull(e.error)
    }

    @Test
    fun `sin senal y sin lista es la pantalla de error y se puede reintentar`() {
        servidor.alBandeja = { throw IOException("sin ruta") }
        modelo.cargarLista()
        assertNull(e.lista)
        assertEquals(Fallos.SIN_SENAL, e.error)
        assertFalse(e.cargando)
        servidor.alBandeja = null
        servidor.lista = listOf(enLista("c1"))
        modelo.cargarLista()
        assertEquals(1, e.lista!!.size)
        assertNull(e.error)
    }

    @Test
    fun `un 403 es sin permiso con el texto del servidor`() {
        servidor.alBandeja = { throw errorHttp(403, "Tu cuenta no recibe comunicados.") }
        modelo.cargarLista()
        assertTrue(e.sinPermiso)
        assertEquals("Tu cuenta no recibe comunicados.", e.error)
    }

    @Test
    fun `una app vieja contra una API sin esta ruta no revienta y lo explica`() {
        servidor.alBandeja = { throw errorHttp(404, "") }
        modelo.cargarLista()
        assertNull(e.lista)
        assertNotNull(e.error)
        assertFalse(e.cargando)
    }

    @Test
    fun `una cuenta sin colegio lo dice en vez de pedir al servidor`() {
        sesionActual = SESION.copy(tenantId = null)
        modelo.cargarLista()
        assertNotNull(e.error)
        assertEquals(0, servidor.paginasPedidas.size)
    }

    @Test
    fun `el alumno abre y cierra la lista como pantalla`() {
        servidor.lista = listOf(enLista("c1"))
        modelo.mostrarLista()
        assertTrue(e.listaVisible)
        assertEquals(1, e.lista!!.size)
        modelo.ocultarLista()
        assertFalse(e.listaVisible)
    }

    /* ───────────────────────────── un comunicado ───────────────────────────── */

    @Test
    fun `abrir un comunicado lo marca leido en el servidor y en la lista, una sola vez`() {
        servidor.lista = listOf(enLista("c1"), enLista("c2"))
        servidor.detalles["c1"] = completo("c1")
        modelo.cargarLista()
        assertEquals(2, e.sinLeer)

        modelo.abrir("c1")
        assertEquals("c1", e.detalle!!.id)
        assertFalse(e.cargandoDetalle)
        assertEquals(listOf("c1"), servidor.leidos)
        assertNotNull(e.lista!!.first { it.id == "c1" }.leidoEn)
        assertNull(e.lista!!.first { it.id == "c2" }.leidoEn)
        assertEquals(1, e.sinLeer)
        assertNotNull(e.detalle!!.leidoEn)

        // Abrirlo otra vez: el servidor ya lo tiene leido, no se vuelve a marcar ni baja de nuevo el contador.
        modelo.cerrar()
        modelo.abrir("c1")
        assertEquals(listOf("c1"), servidor.leidos)
        assertEquals(1, e.sinLeer)
    }

    @Test
    fun `abrir desde un aviso sin la lista cargada marca leido sin tocar los contadores`() {
        servidor.detalles["c9"] = completo("c9")
        modelo.abrir("c9")
        assertEquals("c9", e.detalle!!.id)
        assertEquals(listOf("c9"), servidor.leidos)
        assertEquals(0, e.sinLeer)
    }

    @Test
    fun `si abrir falla se ve el motivo y no hay detalle`() {
        modelo.abrir("no-existe")
        assertNull(e.detalle)
        assertFalse(e.cargandoDetalle)
        assertNotNull(e.errorDetalle)
        // Y se puede reintentar cuando exista.
        servidor.detalles["no-existe"] = completo("no-existe")
        modelo.cargarDetalle()
        assertNull(e.errorDetalle)
        assertEquals("no-existe", e.detalle!!.id)
    }

    @Test
    fun `cerrar limpia todo lo del comunicado abierto`() {
        servidor.detalles["c1"] = completo("c1")
        modelo.abrir("c1")
        modelo.cerrar()
        assertNull(e.abiertoId)
        assertNull(e.detalle)
        assertNull(e.errorEnterado)
        assertNull(e.abrirArchivo)
    }

    /* ───────────────────────────── Enterado ───────────────────────────── */

    @Test
    fun `enterado, dos toques seguidos mandan uno solo y el estado queda actualizado`() {
        servidor.lista = listOf(enLista("c1", pide = true))
        servidor.detalles["c1"] = completo("c1", pide = true)
        modelo.cargarLista()
        modelo.abrir("c1")
        val compuerta = CompletableDeferred<Unit>()
        servidor.antesDeEnterado = { compuerta.await() }

        modelo.enterado()
        assertTrue(e.confirmando)
        modelo.enterado()
        compuerta.complete(Unit)

        assertEquals(listOf("c1"), servidor.enterados)
        assertFalse(e.confirmando)
        assertEquals(HORA_ENTERADO, e.detalle!!.enteradoEn)
        assertEquals(HORA_ENTERADO, e.lista!!.single().enteradoEn)
        assertNull(e.errorEnterado)

        // Ya dado: el boton ya no existe, y un toque tardio no manda otro.
        modelo.enterado()
        assertEquals(listOf("c1"), servidor.enterados)
    }

    @Test
    fun `enterado que falla deja el boton con el motivo y se puede reintentar`() {
        servidor.detalles["c1"] = completo("c1", pide = true)
        modelo.abrir("c1")
        servidor.antesDeEnterado = { throw errorHttp(422, "Este comunicado no pide enterado.") }
        modelo.enterado()
        assertEquals("Este comunicado no pide enterado.", e.errorEnterado)
        assertFalse(e.confirmando)
        assertNull(e.detalle!!.enteradoEn)

        servidor.antesDeEnterado = {}
        modelo.enterado()
        assertNull(e.errorEnterado)
        assertEquals(HORA_ENTERADO, e.detalle!!.enteradoEn)
        assertEquals(2, servidor.enterados.size)
    }

    @Test
    fun `enterado sin senal dice que no hay conexion`() {
        servidor.detalles["c1"] = completo("c1", pide = true)
        modelo.abrir("c1")
        servidor.antesDeEnterado = { throw IOException("sin ruta") }
        modelo.enterado()
        assertEquals(Fallos.SIN_SENAL, e.errorEnterado)
        assertNull(e.detalle!!.enteradoEn)
    }

    @Test
    fun `enterado se ignora si el comunicado no lo pidio`() {
        servidor.detalles["c1"] = completo("c1", pide = false)
        modelo.abrir("c1")
        modelo.enterado()
        assertEquals(0, servidor.enterados.size)
        assertFalse(e.confirmando)
    }

    @Test
    fun `enterado sin comunicado abierto no hace nada`() {
        modelo.enterado()
        assertEquals(0, servidor.enterados.size)
    }

    /* ───────────────────────────── adjuntos ───────────────────────────── */

    private val pdf = AdjuntoDeComunicado("a1", "Circular.pdf", "application/pdf", 1200)

    @Test
    fun `un adjunto abrible se baja y queda listo para el visor una sola vez`() {
        servidor.detalles["c1"] = completo("c1", adjuntos = listOf(pdf))
        modelo.abrir("c1")
        modelo.abrirAdjunto(pdf)
        assertNull(e.descargando)
        val listo = e.abrirArchivo!!
        assertEquals("application/pdf", listo.tipo)
        assertEquals("Circular.pdf", listo.nombre)
        assertEquals(listOf("c1/a1"), servidor.descargas)
        modelo.archivoAbierto()
        assertNull(e.abrirArchivo)
    }

    @Test
    fun `un tipo que el telefono no abre se explica sin bajar nada`() {
        val zip = AdjuntoDeComunicado("a2", "todo.zip", "application/zip", 10)
        servidor.detalles["c1"] = completo("c1", adjuntos = listOf(zip))
        modelo.abrir("c1")
        modelo.abrirAdjunto(zip)
        assertNotNull(e.errorAdjunto)
        assertEquals(0, servidor.descargas.size)
        assertNull(e.abrirArchivo)
    }

    @Test
    fun `si la descarga falla se ve el motivo y se puede reintentar`() {
        servidor.detalles["c1"] = completo("c1", adjuntos = listOf(pdf))
        modelo.abrir("c1")
        servidor.alDescargar = { throw IOException("sin ruta") }
        modelo.abrirAdjunto(pdf)
        assertEquals(Fallos.SIN_SENAL, e.errorAdjunto)
        assertNull(e.descargando)
        assertNull(e.abrirArchivo)
        servidor.alDescargar = null
        modelo.abrirAdjunto(pdf)
        assertNull(e.errorAdjunto)
        assertNotNull(e.abrirArchivo)
    }

    @Test
    fun `un segundo toque mientras baja no baja otra vez`() {
        servidor.detalles["c1"] = completo("c1", adjuntos = listOf(pdf))
        modelo.abrir("c1")
        val compuerta = CompletableDeferred<Unit>()
        servidor.antesDeDescargar = { compuerta.await() }
        modelo.abrirAdjunto(pdf)
        assertEquals("a1", e.descargando)
        modelo.abrirAdjunto(pdf)
        compuerta.complete(Unit)
        assertEquals(1, servidor.descargas.size)
        assertNotNull(e.abrirArchivo)
    }

    @Test
    fun `si el telefono no tiene con que abrirlo lo dice y no se queda el archivo pendiente`() {
        servidor.detalles["c1"] = completo("c1", adjuntos = listOf(pdf))
        modelo.abrir("c1")
        modelo.abrirAdjunto(pdf)
        modelo.archivoNoSeAbrio()
        assertNull(e.abrirArchivo)
        assertNotNull(e.errorAdjunto)
    }

    /* ───────────────────────────── la sesion ───────────────────────────── */

    @Test
    fun `al cambiar de sesion se borra todo y lo que llega tarde no se escribe en la nueva`() {
        val compuerta = CompletableDeferred<Unit>()
        servidor.alBandeja = {
            compuerta.await()
            BandejaDeComunicados(1, 1, 1, listOf(enLista("c1")))
        }
        modelo.cargarLista()
        assertTrue(e.cargando)
        sesionActual = SESION.copy(token = "otra", usuarioId = "u2")
        modelo.alCambiarSesion("otra")
        compuerta.complete(Unit)
        assertNull(e.lista)
        assertEquals("otra", e.token)
        modelo.alCambiarSesion(null)
        assertNull(e.token)
    }

    /* ───────────────────────────── fixtures ───────────────────────────── */

    private companion object {
        val AHORA: Instant = Instant.parse("2026-12-05T18:00:00Z")
        const val HORA_ENTERADO = "2026-12-05T18:30:00Z"
        val SESION = Sesion("tok", "u1", "madre@correo.mx", "Ana López", "TUTOR", "t1", "tu1")
        val AUTOR = AutorDeComunicado("Dirección", "Dirección")

        fun enLista(id: String, leido: Boolean = false, pide: Boolean = false) = ComunicadoEnLista(
            id = id,
            titulo = "Comunicado $id",
            extracto = "Extracto de $id",
            autor = AUTOR,
            creadoEn = "2026-12-04T15:00:00Z",
            pideConfirmacion = pide,
            leidoEn = if (leido) "2026-12-04T16:00:00Z" else null,
            enteradoEn = null,
            adjuntos = 0,
        )

        fun completo(id: String, pide: Boolean = false, adjuntos: List<AdjuntoDeComunicado> = emptyList()) = ComunicadoCompleto(
            id = id,
            titulo = "Comunicado $id",
            cuerpo = "Texto completo de $id",
            autor = AUTOR,
            creadoEn = "2026-12-04T15:00:00Z",
            pideConfirmacion = pide,
            destinos = listOf("Todo el colegio"),
            adjuntos = adjuntos,
            leidoEn = null,
            enteradoEn = null,
        )
    }

    /** El servidor de mentiras: recuerda lo que se le marcó, como el verdadero (idempotente). */
    private class Servidor : FuenteDeComunicados {
        var lista: List<ComunicadoEnLista> = emptyList()
        val detalles = mutableMapOf<String, ComunicadoCompleto>()
        var alBandeja: (suspend (Int) -> BandejaDeComunicados)? = null
        var antesDeEnterado: suspend () -> Unit = {}
        var antesDeDescargar: suspend () -> Unit = {}
        var alDescargar: (suspend () -> File)? = null

        val paginasPedidas = mutableListOf<Int>()
        val leidos = mutableListOf<String>()
        val enterados = mutableListOf<String>()
        val descargas = mutableListOf<String>()

        override suspend fun bandeja(tenantId: String, pagina: Int): BandejaDeComunicados {
            paginasPedidas += pagina
            alBandeja?.let { return it(pagina) }
            return BandejaDeComunicados(lista.size, lista.count { it.leidoEn == null && it.enteradoEn == null }, pagina, lista)
        }

        override suspend fun ver(tenantId: String, id: String): ComunicadoCompleto =
            detalles[id] ?: throw errorHttp(404, "No encontramos este comunicado.")

        override suspend fun marcarLeido(tenantId: String, id: String): AcuseDeEnterado {
            leidos += id
            val d = detalles[id]
            val hora = d?.leidoEn ?: "2026-12-05T18:00:00Z"
            if (d != null) detalles[id] = d.copy(leidoEn = hora)
            return AcuseDeEnterado(hora, d?.enteradoEn)
        }

        override suspend fun enterado(tenantId: String, id: String): AcuseDeEnterado {
            enterados += id
            antesDeEnterado()
            val d = detalles[id]
            if (d != null) detalles[id] = d.copy(leidoEn = d.leidoEn ?: HORA_ENTERADO, enteradoEn = HORA_ENTERADO)
            return AcuseDeEnterado(d?.leidoEn ?: HORA_ENTERADO, HORA_ENTERADO)
        }

        override suspend fun descargarAdjunto(tenantId: String, comunicadoId: String, adjunto: AdjuntoDeComunicado): File {
            descargas += "$comunicadoId/${adjunto.id}"
            antesDeDescargar()
            alDescargar?.let { return it() }
            return File("adjuntos/${adjunto.nombre}")
        }
    }
}
