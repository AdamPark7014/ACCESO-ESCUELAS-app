package mx.accesoescuelas.movil.ui

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestCoroutineScheduler
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import mx.accesoescuelas.movil.datos.Fallos
import mx.accesoescuelas.movil.datos.FuenteDeMensajes
import mx.accesoescuelas.movil.datos.Sesion
import mx.accesoescuelas.movil.datos.errorHttp
import mx.accesoescuelas.movil.dominio.CabeceraDeConversacion
import mx.accesoescuelas.movil.dominio.ContactoDeMensajes
import mx.accesoescuelas.movil.dominio.Contraparte
import mx.accesoescuelas.movil.dominio.ConversacionEnLista
import mx.accesoescuelas.movil.dominio.EstadoDeEnvio
import mx.accesoescuelas.movil.dominio.ListaDeContactos
import mx.accesoescuelas.movil.dominio.MensajeDeChat
import mx.accesoescuelas.movil.dominio.MensajeEnviado
import mx.accesoescuelas.movil.dominio.Mensajes
import mx.accesoescuelas.movil.dominio.PaginaDeConversaciones
import mx.accesoescuelas.movil.dominio.PaginaDeMensajes
import mx.accesoescuelas.movil.dominio.UltimoDeConversacion
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.IOException
import java.time.Instant

/**
 * El modelo de los mensajes sin red ni pantalla: un servidor falso en memoria que, como el verdadero, no repite un
 * mensaje que llega con el mismo `clienteId`.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ModeloMensajesTest {

    private val planificador = TestCoroutineScheduler()
    private var sesionActual: Sesion? = SESION
    private val servidor = Servidor()
    private lateinit var modelo: ModeloMensajes

    private val e: EstadoMensajes get() = modelo.estado.value

    @Before
    fun preparar() {
        Dispatchers.setMain(UnconfinedTestDispatcher(planificador))
        var n = 0
        modelo = ModeloMensajes(servidor, { sesionActual }, { AHORA }, { "cli-${++n}" })
    }

    @After
    fun limpiar() {
        Dispatchers.resetMain()
    }

    /* ───────────────────────────── la lista ───────────────────────────── */

    @Test
    fun `la lista se carga y trae la insignia`() {
        servidor.conversaciones = listOf(conv("c1", noLeidos = 2), conv("c2"))
        modelo.cargarLista()
        assertEquals(listOf("c1", "c2"), e.lista!!.map { it.id })
        assertEquals(2, e.noLeidos)
        assertEquals(1, e.paginaLista)
        assertFalse(e.hayMasLista)
        assertFalse(e.cargandoLista)
        assertNull(e.errorLista)
    }

    @Test
    fun `con mas paginas ofrece cargar mas y junta sin repetir`() {
        servidor.alConversaciones = { pagina ->
            when (pagina) {
                1 -> PaginaDeConversaciones(0, 3, 1, listOf(conv("c1"), conv("c2")))
                else -> PaginaDeConversaciones(0, 3, pagina, listOf(conv("c2"), conv("c3")))
            }
        }
        modelo.cargarLista()
        assertTrue(e.hayMasLista)
        modelo.cargarMasLista()
        assertEquals(listOf("c1", "c2", "c3"), e.lista!!.map { it.id })
        assertFalse(e.hayMasLista)
        modelo.cargarMasLista()
        assertEquals(listOf(1, 2), servidor.paginasPedidas)
    }

    @Test
    fun `sin senal con la lista a la vista se queda con lo ultimo y solo avisa`() {
        servidor.conversaciones = listOf(conv("c1"))
        modelo.cargarLista()
        servidor.alConversaciones = { throw IOException("sin ruta") }
        modelo.cargarLista()
        assertEquals(listOf("c1"), e.lista!!.map { it.id })
        assertTrue(e.listaSinSenal)
        assertNull(e.errorLista)
    }

    @Test
    fun `sin senal y sin lista es la pantalla de error con el texto de siempre`() {
        servidor.alConversaciones = { throw IOException("sin ruta") }
        modelo.cargarLista()
        assertNull(e.lista)
        assertEquals(Fallos.SIN_SENAL, e.errorLista)
        assertFalse(e.cargandoLista)
        // Y se puede volver a intentar.
        servidor.alConversaciones = { PaginaDeConversaciones(0, 1, 1, listOf(conv("c1"))) }
        modelo.cargarLista()
        assertEquals(1, e.lista!!.size)
        assertNull(e.errorLista)
    }

    @Test
    fun `un 403 en la lista es sin permiso con el texto del servidor`() {
        servidor.alConversaciones = { throw errorHttp(403, "Tu cuenta no puede usar mensajes.") }
        modelo.cargarLista()
        assertTrue(e.listaSinPermiso)
        assertEquals("Tu cuenta no puede usar mensajes.", e.errorLista)
    }

    @Test
    fun `una cuenta sin colegio lo dice en vez de pedir al servidor`() {
        sesionActual = SESION.copy(tenantId = null)
        modelo.cargarLista()
        assertNotNull(e.errorLista)
        assertEquals(0, servidor.paginasPedidas.size)
    }

    @Test
    fun `el resumen solo trae el numero de la insignia`() {
        servidor.conversaciones = listOf(conv("c1", noLeidos = 4))
        modelo.cargarResumen()
        assertEquals(4, e.noLeidos)
        assertNull(e.lista)
    }

    /* ───────────────────────────── la conversacion ───────────────────────────── */

    @Test
    fun `abrir una conversacion la marca leida una sola vez y apaga su contador`() {
        servidor.conversaciones = listOf(conv("c1", noLeidos = 2))
        servidor.mensajes += listOf(msg(1), msg(2, mio = true), msg(3))
        modelo.cargarLista()
        modelo.abrirConversacion("c1")

        assertEquals(listOf("c1"), servidor.leidas)
        assertEquals(0, e.lista!!.single().noLeidos)
        assertTrue(e.hilo!!.mensajes.filter { !it.mio }.all { it.leidoEn != null })
        assertTrue(e.hilo!!.abiertaAlServidor)
        assertFalse(e.hilo!!.cargando)
        assertEquals(0, e.noLeidos)

        // La recarga periodica no la vuelve a marcar si no llego nada nuevo de la otra persona.
        modelo.cargarHilo()
        assertEquals(listOf("c1"), servidor.leidas)

        // Si llega un mensaje nuevo suyo, la siguiente recarga si lo marca.
        servidor.mensajes += msg(4)
        modelo.cargarHilo()
        assertEquals(listOf("c1", "c1"), servidor.leidas)
    }

    @Test
    fun `abrir desde un aviso sin la lista cargada usa el id y un nombre neutro`() {
        servidor.mensajes += msg(1)
        modelo.abrirConversacion("c1")
        val hilo = e.hilo!!
        assertEquals("c1", hilo.conversacionId)
        assertEquals("Conversación", hilo.contraparte.nombre)
        // Con la cabecera llegando, se muestra la persona de verdad.
        assertEquals("Ana López", hilo.contraparteVisible.nombre)
        assertTrue(hilo.puedeEscribir)
    }

    @Test
    fun `sin senal con mensajes ya cargados el hilo se queda y avisa`() {
        servidor.mensajes += listOf(msg(1), msg(2))
        modelo.abrirConversacion("c1")
        servidor.alAbrir = { throw IOException("sin ruta") }
        modelo.cargarHilo()
        val hilo = e.hilo!!
        assertTrue(hilo.sinSenal)
        assertNull(hilo.error)
        assertEquals(2, hilo.mensajes.size)
    }

    @Test
    fun `si la primera carga del hilo falla se ve el motivo y se puede reintentar`() {
        servidor.alAbrir = { throw errorHttp(404, "No existe esa conversación.") }
        modelo.abrirConversacion("c9")
        assertEquals("No existe esa conversación.", e.hilo!!.error)
        assertFalse(e.hilo!!.cargando)
        servidor.alAbrir = null
        servidor.mensajes += msg(1)
        modelo.cargarHilo()
        assertNull(e.hilo!!.error)
        assertEquals(1, e.hilo!!.mensajes.size)
    }

    @Test
    fun `cargar anteriores usa de ancla el mensaje mas viejo y no repite`() {
        val recientes = (5..10).map { msg(it) }
        val viejos = (1..5).map { msg(it) }
        servidor.alAbrir = { antes ->
            if (antes == null) PaginaDeMensajes(cabecera(), recientes, hayMas = true)
            else PaginaDeMensajes(cabecera(), viejos, hayMas = false)
        }
        modelo.abrirConversacion("c1")
        assertTrue(e.hilo!!.hayMas)
        modelo.cargarAnteriores()
        assertEquals(listOf<String?>(null, "m5"), servidor.anclas)
        assertEquals((1..10).map { "m$it" }, e.hilo!!.mensajes.map { it.id })
        assertFalse(e.hilo!!.hayMas)
        assertFalse(e.hilo!!.cargandoAnteriores)
        // Sin mas, no pide.
        modelo.cargarAnteriores()
        assertEquals(2, servidor.anclas.size)
    }

    @Test
    fun `si cargar anteriores falla avisa y conserva lo que habia`() {
        servidor.alAbrir = { antes ->
            if (antes == null) PaginaDeMensajes(cabecera(), listOf(msg(5), msg(6)), hayMas = true)
            else throw IOException("sin ruta")
        }
        modelo.abrirConversacion("c1")
        modelo.cargarAnteriores()
        assertEquals(2, e.hilo!!.mensajes.size)
        assertTrue(e.hilo!!.hayMas)
        assertFalse(e.hilo!!.cargandoAnteriores)
        assertEquals(Fallos.SIN_SENAL, e.avisoBreve)
    }

    @Test
    fun `cerrar la conversacion recarga la lista`() {
        servidor.conversaciones = listOf(conv("c1", noLeidos = 1))
        servidor.mensajes += msg(1)
        modelo.abrirConversacion("c1")
        assertEquals(0, servidor.paginasPedidas.size)
        modelo.cerrarConversacion()
        assertNull(e.hilo)
        assertEquals(listOf(1), servidor.paginasPedidas)
    }

    /* ───────────────────────────── enviar ───────────────────────────── */

    @Test
    fun `el mensaje aparece al instante como enviando y se confirma sin duplicarse`() {
        val compuerta = CompletableDeferred<Unit>()
        servidor.antesDeEnviar = { compuerta.await() }
        modelo.abrirConversacion("c1")

        assertTrue(modelo.enviar("  Buenas tardes, maestra.  "))
        val saliente = e.salientes["c:c1"]!!.single()
        assertEquals("cli-1", saliente.clienteId)
        assertEquals("Buenas tardes, maestra.", saliente.cuerpo)
        assertEquals(EstadoDeEnvio.ENVIANDO, saliente.estado)

        compuerta.complete(Unit)
        assertTrue(e.salientes.isEmpty())
        assertEquals(listOf("Buenas tardes, maestra."), e.hilo!!.mensajes.map { it.cuerpo })
        assertEquals(1, servidor.mensajes.size)
    }

    @Test
    fun `una respuesta perdida se reintenta con el mismo clienteId y queda un solo mensaje`() {
        var perder = true
        servidor.despuesDeGuardar = {
            if (perder) {
                perder = false
                throw IOException("se cortó la señal")
            }
        }
        modelo.abrirConversacion("c1")
        assertTrue(modelo.enviar("Llegamos en 10 minutos."))

        // El servidor lo guardó pero la respuesta no llegó: en pantalla queda pendiente, no perdido.
        assertEquals(EstadoDeEnvio.PENDIENTE, e.salientes["c:c1"]!!.single().estado)
        assertEquals(1, servidor.mensajes.size)

        modelo.reintentar("cli-1")
        assertTrue(e.salientes.isEmpty())
        assertEquals(1, servidor.mensajes.size)
        assertEquals(1, e.hilo!!.mensajes.size)
        assertEquals(listOf("cli-1", "cli-1"), servidor.clientesRecibidos)
    }

    @Test
    fun `la recarga periodica reintenta lo pendiente sin duplicar`() {
        var perder = true
        servidor.despuesDeGuardar = {
            if (perder) {
                perder = false
                throw IOException("se cortó la señal")
            }
        }
        modelo.abrirConversacion("c1")
        modelo.enviar("Gracias.")
        modelo.cargarHilo()
        assertTrue(e.salientes.isEmpty())
        assertEquals(1, e.hilo!!.mensajes.size)
        assertEquals(1, servidor.mensajes.size)
        assertEquals(listOf("cli-1", "cli-1"), servidor.clientesRecibidos)
    }

    @Test
    fun `sin senal el mensaje queda pendiente y reintentar dos veces seguidas manda uno solo`() {
        servidor.antesDeEnviar = { throw IOException("sin ruta") }
        modelo.abrirConversacion("c1")
        modelo.enviar("Hola")
        assertEquals(EstadoDeEnvio.PENDIENTE, e.salientes["c:c1"]!!.single().estado)
        assertEquals(0, servidor.mensajes.size)

        val compuerta = CompletableDeferred<Unit>()
        servidor.antesDeEnviar = { compuerta.await() }
        modelo.reintentar("cli-1")
        // El segundo toque llega mientras el primero viaja: no sale otro.
        modelo.reintentar("cli-1")
        compuerta.complete(Unit)
        assertEquals(1, servidor.mensajes.size)
        assertEquals(2, servidor.clientesRecibidos.size)
        assertTrue(e.salientes.isEmpty())
    }

    @Test
    fun `un 403 al enviar se rechaza con el motivo, no se reintenta y se puede descartar`() {
        servidor.antesDeEnviar = {
            servidor.puedeEscribir = false
            throw errorHttp(403, "Ya no atiendes a esta familia.")
        }
        modelo.abrirConversacion("c1")
        assertTrue(modelo.enviar("Hola"))

        val s = e.salientes["c:c1"]!!.single()
        assertEquals(EstadoDeEnvio.RECHAZADO, s.estado)
        assertEquals("Ya no atiendes a esta familia.", s.motivo)
        // La conversación se vuelve de solo lectura y se ve el motivo.
        assertFalse(e.hilo!!.puedeEscribir)
        assertEquals("Ya no atiendes a esta familia.", e.hilo!!.cabecera!!.motivoBloqueo)
        assertFalse(modelo.enviar("otro"))

        modelo.reintentar("cli-1")
        assertEquals(1, servidor.clientesRecibidos.size)

        modelo.descartar("cli-1")
        assertTrue(e.salientes.isEmpty())
    }

    @Test
    fun `cada falla se clasifica, sin respuesta y 5xx se reintentan, otros 4xx no`() {
        assertEquals(EstadoDeEnvio.PENDIENTE, estadoTrasFallar(IOException("sin ruta")))
        assertEquals(EstadoDeEnvio.PENDIENTE, estadoTrasFallar(errorHttp(500, "Falló el servidor.")))
        assertEquals(EstadoDeEnvio.PENDIENTE, estadoTrasFallar(errorHttp(503, "Mantenimiento.")))
        assertEquals(EstadoDeEnvio.PENDIENTE, estadoTrasFallar(errorHttp(408, "Tiempo agotado.")))
        assertEquals(EstadoDeEnvio.PENDIENTE, estadoTrasFallar(errorHttp(429, "Demasiados mensajes.")))
        assertEquals(EstadoDeEnvio.RECHAZADO, estadoTrasFallar(errorHttp(422, "Escribe el mensaje.")))
        assertEquals(EstadoDeEnvio.RECHAZADO, estadoTrasFallar(errorHttp(403, "No puedes.")))
    }

    private fun estadoTrasFallar(error: Throwable): EstadoDeEnvio {
        val otro = Servidor()
        otro.antesDeEnviar = { throw error }
        val m = ModeloMensajes(otro, { SESION }, { AHORA }, { "x-1" })
        m.abrirConversacion("c1")
        m.enviar("Hola")
        return m.estado.value.salientes["c:c1"]!!.single().estado
    }

    @Test
    fun `enviar dice que no si esta vacio, es demasiado largo, no deja escribir o no hay conversacion`() {
        assertFalse("sin conversacion abierta", modelo.enviar("Hola"))
        modelo.abrirConversacion("c1")
        assertFalse(modelo.enviar("   "))
        assertFalse(modelo.enviar("a".repeat(Mensajes.LIMITE_CUERPO + 1)))
        assertTrue(modelo.enviar("a".repeat(Mensajes.LIMITE_CUERPO)))

        servidor.puedeEscribir = false
        modelo.cargarHilo()
        assertFalse(modelo.enviar("Hola"))
        assertEquals(1, servidor.mensajes.size)
    }

    @Test
    fun `una conversacion por empezar usa iniciar y el segundo mensaje espera a que exista`() {
        val compuerta = CompletableDeferred<Unit>()
        servidor.antesDeIniciar = { compuerta.await() }
        modelo.abrirConContacto(ContactoDeMensajes("p1", "Ana López", "Madre de Luis", conversacionId = null))
        assertNull(e.hilo!!.conversacionId)
        assertTrue(e.hilo!!.puedeEscribir)

        assertTrue(modelo.enviar("Buenas tardes"))
        assertFalse("el segundo espera a que la conversación exista", modelo.enviar("¿Me confirma?"))
        assertEquals(listOf("n:p1"), e.salientes.keys.toList())

        compuerta.complete(Unit)
        assertEquals("conv-nueva", e.hilo!!.conversacionId)
        assertEquals(listOf("p1" to "cli-1"), servidor.iniciadas)
        assertTrue(e.salientes.isEmpty())
        assertEquals(1, e.hilo!!.mensajes.size)
        // Ya existe: el siguiente va por la conversacion.
        assertTrue(modelo.enviar("¿Me confirma?"))
        assertEquals(listOf("cli-2"), servidor.clientesPorConversacion["conv-nueva"])
    }

    @Test
    fun `un contacto con conversacion abre la que ya hay`() {
        servidor.mensajes += msg(1)
        modelo.abrirConContacto(ContactoDeMensajes("p1", "Ana López", "Madre de Luis", conversacionId = "c1"))
        assertEquals("c1", e.hilo!!.conversacionId)
        assertEquals(1, e.hilo!!.mensajes.size)
        assertFalse(e.selectorAbierto)
    }

    @Test
    fun `los envios salen de uno en uno y en el orden en que se escribieron`() {
        val compuerta = CompletableDeferred<Unit>()
        servidor.antesDeEnviar = { cuerpo -> if (cuerpo == "uno") compuerta.await() }
        modelo.abrirConversacion("c1")
        modelo.enviar("uno")
        modelo.enviar("dos")
        assertEquals(listOf("uno"), servidor.cuerposRecibidos)
        compuerta.complete(Unit)
        planificador.runCurrent()
        assertEquals(listOf("uno", "dos"), servidor.cuerposRecibidos)
        assertEquals(listOf("uno", "dos"), e.hilo!!.mensajes.map { it.cuerpo })
        assertTrue(e.salientes.isEmpty())
    }

    @Test
    fun `lo que se escribio sobrevive a cerrar la conversacion`() {
        servidor.antesDeEnviar = { throw IOException("sin ruta") }
        modelo.abrirConversacion("c1")
        modelo.enviar("Hola")
        modelo.cerrarConversacion()
        assertNull(e.hilo)
        assertEquals(1, e.salientes["c:c1"]!!.size)
        servidor.antesDeEnviar = {}
        modelo.abrirConversacion("c1")
        assertTrue(e.salientes.isEmpty())
        assertEquals(1, servidor.mensajes.size)
    }

    /* ───────────────────────────── selector ───────────────────────────── */

    @Test
    fun `el selector trae los contactos y dice cuantas familias no tienen cuenta`() {
        servidor.contactos = ListaDeContactos(listOf(ContactoDeMensajes("p1", "Ana López", "Madre de Luis", null)), sinCuenta = 3)
        modelo.abrirSelector()
        assertTrue(e.selectorAbierto)
        assertEquals(1, e.contactos!!.contactos.size)
        assertEquals(3, e.contactos!!.sinCuenta)
        assertFalse(e.cargandoContactos)
        modelo.cerrarSelector()
        assertFalse(e.selectorAbierto)
    }

    @Test
    fun `si fallan los contactos se ve el motivo`() {
        servidor.alContactos = { throw errorHttp(403, "Tu cuenta no puede escribir.") }
        modelo.abrirSelector()
        assertEquals("Tu cuenta no puede escribir.", e.errorContactos)
        assertFalse(e.cargandoContactos)
    }

    /* ───────────────────────────── ocultar y reportar ───────────────────────────── */

    @Test
    fun `reportar valida el texto antes de molestar al servidor`() {
        modelo.abrirConversacion("c1")
        modelo.pedir(DialogoDeMensajes.Reportar("c1"))
        modelo.reportar("   ")
        assertNotNull(e.errorDelDialogo)
        modelo.reportar("a".repeat(Mensajes.LIMITE_REPORTE + 1))
        assertNotNull(e.errorDelDialogo)
        assertEquals(0, servidor.reportes.size)
        assertEquals(DialogoDeMensajes.Reportar("c1"), e.dialogo)
        assertFalse(e.ocupado)
    }

    @Test
    fun `reportar manda el texto limpio, cierra el dialogo y confirma`() {
        modelo.abrirConversacion("c1")
        modelo.pedir(DialogoDeMensajes.Reportar("c1"))
        modelo.reportar("  Me escribió algo que no corresponde.  ")
        assertEquals(listOf("c1" to "Me escribió algo que no corresponde."), servidor.reportes)
        assertNull(e.dialogo)
        assertFalse(e.ocupado)
        assertTrue(e.avisoBreve!!.startsWith("Reporte enviado"))
        modelo.avisoMostrado()
        assertNull(e.avisoBreve)
    }

    @Test
    fun `reportar una conversacion ya reportada lo dice sin abrir otro reporte`() {
        servidor.yaReportada = true
        modelo.pedir(DialogoDeMensajes.Reportar("c1"))
        modelo.reportar("Otra vez lo mismo.")
        assertTrue(e.avisoBreve!!.startsWith("Ya habías reportado"))
    }

    @Test
    fun `si el reporte falla el dialogo sigue abierto con el motivo y se puede reintentar`() {
        servidor.alReportar = { throw IOException("sin ruta") }
        modelo.pedir(DialogoDeMensajes.Reportar("c1"))
        modelo.reportar("Algo pasó.")
        assertEquals(DialogoDeMensajes.Reportar("c1"), e.dialogo)
        assertEquals(Fallos.SIN_SENAL, e.errorDelDialogo)
        assertFalse(e.ocupado)
        servidor.alReportar = { false }
        modelo.reportar("Algo pasó.")
        assertNull(e.dialogo)
        assertNull(e.errorDelDialogo)
    }

    @Test
    fun `ocultar un mensaje lo quita solo de aqui y confirma`() {
        servidor.mensajes += listOf(msg(1), msg(2))
        modelo.abrirConversacion("c1")
        modelo.pedir(DialogoDeMensajes.OcultarMensaje("c1", "m1"))
        modelo.confirmarOcultarMensaje()
        assertEquals(listOf("m2"), e.hilo!!.mensajes.map { it.id })
        assertEquals(listOf("c1" to "m1"), servidor.mensajesOcultos)
        assertNull(e.dialogo)
        assertNotNull(e.avisoBreve)
    }

    @Test
    fun `ocultar la conversacion la saca de la lista y cierra el hilo`() {
        servidor.conversaciones = listOf(conv("c1", noLeidos = 1), conv("c2"))
        modelo.cargarLista()
        modelo.abrirConversacion("c1")
        modelo.pedir(DialogoDeMensajes.OcultarConversacion("c1"))
        modelo.confirmarOcultarConversacion()
        assertNull(e.hilo)
        assertEquals(listOf("c2"), e.lista!!.map { it.id })
        assertEquals(listOf("c1"), servidor.conversacionesOcultas)
        assertNotNull(e.avisoBreve)
    }

    @Test
    fun `confirmar sin dialogo pendiente no hace nada`() {
        modelo.confirmarOcultarMensaje()
        modelo.confirmarOcultarConversacion()
        modelo.reportar("Algo")
        assertEquals(0, servidor.mensajesOcultos.size + servidor.conversacionesOcultas.size + servidor.reportes.size)
    }

    @Test
    fun `cancelar el dialogo lo cierra salvo que este en camino`() {
        modelo.pedir(DialogoDeMensajes.OcultarConversacion("c1"))
        modelo.cancelarDialogo()
        assertNull(e.dialogo)
    }

    /* ───────────────────────────── la sesion ───────────────────────────── */

    @Test
    fun `al cambiar de sesion se borra todo lo de la persona anterior`() {
        servidor.conversaciones = listOf(conv("c1", noLeidos = 1))
        modelo.cargarLista()
        assertEquals(1, e.lista!!.size)
        modelo.alCambiarSesion("otro-token")
        assertNull(e.lista)
        assertEquals(0, e.noLeidos)
        assertEquals("otro-token", e.token)
        modelo.alCambiarSesion(null)
        assertNull(e.token)
    }

    @Test
    fun `la respuesta que llega tarde de otra sesion no se escribe en la nueva`() {
        val compuerta = CompletableDeferred<Unit>()
        servidor.alConversaciones = {
            compuerta.await()
            PaginaDeConversaciones(1, 1, 1, listOf(conv("c1", noLeidos = 1)))
        }
        modelo.cargarLista()
        assertTrue(e.cargandoLista)
        sesionActual = SESION.copy(token = "otra", usuarioId = "u2")
        modelo.alCambiarSesion("otra")
        compuerta.complete(Unit)
        assertNull(e.lista)
        assertEquals(0, e.noLeidos)
        assertEquals("otra", e.token)
    }

    /* ───────────────────────────── fixtures ───────────────────────────── */

    private companion object {
        val AHORA: Instant = Instant.parse("2026-12-05T18:00:00Z")
        val BASE: Instant = Instant.parse("2026-12-05T15:00:00Z")
        val ANA = Contraparte("p1", "Ana López", "Madre de Luis")
        val SESION = Sesion("tok", "u1", "maestra@colegio.mx", "Maestra Lucía", "DOCENTE", "t1", null)

        fun msg(n: Int, mio: Boolean = false) =
            MensajeDeChat("m$n", mio, "Mensaje $n", BASE.plusSeconds(60L * n).toString(), leidoEn = null)

        fun cabecera(puede: Boolean = true) = CabeceraDeConversacion(
            id = "c1",
            contraparte = ANA,
            puedeEscribir = puede,
            motivoBloqueo = if (puede) null else "Ya no atiendes a esta familia.",
            avisoEscuela = Mensajes.AVISO_POR_OMISION,
        )

        fun conv(id: String, noLeidos: Int = 0) = ConversacionEnLista(
            id = id,
            contraparte = ANA,
            ultimo = UltimoDeConversacion("Hola", BASE.toString(), mio = false, visto = false),
            noLeidos = noLeidos,
        )
    }

    /**
     * El servidor de mentiras: guarda los mensajes en memoria y es idempotente por `clienteId`, como el verdadero. Los
     * ganchos simulan sus fallas: `antesDeEnviar` falla ANTES de guardar (rechazo, sin señal) y `despuesDeGuardar`
     * falla DESPUÉS (el servidor lo guardó pero la respuesta se perdió).
     */
    private class Servidor : FuenteDeMensajes {
        val mensajes = mutableListOf<MensajeDeChat>()
        var puedeEscribir = true
        var conversaciones: List<ConversacionEnLista> = emptyList()
        var contactos = ListaDeContactos(emptyList(), 0)
        var yaReportada = false

        var alConversaciones: (suspend (Int) -> PaginaDeConversaciones)? = null
        var alAbrir: (suspend (String?) -> PaginaDeMensajes)? = null
        var alContactos: (suspend () -> ListaDeContactos)? = null
        var alReportar: (suspend () -> Boolean)? = null
        var antesDeEnviar: suspend (String) -> Unit = {}
        var despuesDeGuardar: suspend (String) -> Unit = {}
        var antesDeIniciar: suspend () -> Unit = {}

        val paginasPedidas = mutableListOf<Int>()
        val anclas = mutableListOf<String?>()
        val leidas = mutableListOf<String>()
        val clientesRecibidos = mutableListOf<String>()
        val cuerposRecibidos = mutableListOf<String>()
        val clientesPorConversacion = mutableMapOf<String, MutableList<String>>()
        val iniciadas = mutableListOf<Pair<String, String>>()
        val reportes = mutableListOf<Pair<String, String>>()
        val mensajesOcultos = mutableListOf<Pair<String, String>>()
        val conversacionesOcultas = mutableListOf<String>()

        private val porCliente = mutableMapOf<String, MensajeDeChat>()
        private var contador = 100

        override suspend fun noLeidos(tenantId: String): Int = conversaciones.sumOf { it.noLeidos }

        override suspend fun conversaciones(tenantId: String, pagina: Int): PaginaDeConversaciones {
            paginasPedidas += pagina
            alConversaciones?.let { return it(pagina) }
            return PaginaDeConversaciones(conversaciones.sumOf { it.noLeidos }, conversaciones.size, pagina, conversaciones)
        }

        override suspend fun contactos(tenantId: String): ListaDeContactos = alContactos?.invoke() ?: contactos

        override suspend fun abrir(tenantId: String, conversacionId: String, antes: String?): PaginaDeMensajes {
            anclas += antes
            alAbrir?.let { return it(antes) }
            return PaginaDeMensajes(cabecera(puedeEscribir), mensajes.toList(), hayMas = false)
        }

        override suspend fun iniciar(tenantId: String, contraparteId: String, cuerpo: String, clienteId: String): MensajeEnviado {
            antesDeIniciar()
            iniciadas += contraparteId to clienteId
            val m = guardar(cuerpo, clienteId)
            return MensajeEnviado("conv-nueva", m)
        }

        override suspend fun enviar(tenantId: String, conversacionId: String, cuerpo: String, clienteId: String): MensajeDeChat {
            clientesRecibidos += clienteId
            cuerposRecibidos += cuerpo
            clientesPorConversacion.getOrPut(conversacionId) { mutableListOf() } += clienteId
            antesDeEnviar(cuerpo)
            val m = guardar(cuerpo, clienteId)
            despuesDeGuardar(cuerpo)
            return m
        }

        private fun guardar(cuerpo: String, clienteId: String): MensajeDeChat =
            porCliente.getOrPut(clienteId) {
                val n = ++contador
                MensajeDeChat("m$n", true, cuerpo, BASE.plusSeconds(60L * n).toString(), null).also { mensajes += it }
            }

        override suspend fun marcarLeida(tenantId: String, conversacionId: String) {
            leidas += conversacionId
            for (i in mensajes.indices) {
                val m = mensajes[i]
                if (!m.mio && m.leidoEn == null) mensajes[i] = m.copy(leidoEn = BASE.plusSeconds(3600).toString())
            }
            conversaciones = conversaciones.map { if (it.id == conversacionId) it.copy(noLeidos = 0) else it }
        }

        override suspend fun ocultarConversacion(tenantId: String, conversacionId: String) {
            conversacionesOcultas += conversacionId
        }

        override suspend fun ocultarMensaje(tenantId: String, conversacionId: String, mensajeId: String) {
            mensajesOcultos += conversacionId to mensajeId
        }

        override suspend fun reportar(tenantId: String, conversacionId: String, descripcion: String): Boolean {
            alReportar?.let { return it() }
            reportes += conversacionId to descripcion
            return yaReportada
        }
    }
}
