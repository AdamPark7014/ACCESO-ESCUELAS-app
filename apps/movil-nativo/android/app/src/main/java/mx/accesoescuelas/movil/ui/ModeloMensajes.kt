package mx.accesoescuelas.movil.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import mx.accesoescuelas.movil.datos.AlmacenSesion
import mx.accesoescuelas.movil.datos.Fallo
import mx.accesoescuelas.movil.datos.Fallos
import mx.accesoescuelas.movil.datos.FuenteDeMensajes
import mx.accesoescuelas.movil.datos.Sesion
import mx.accesoescuelas.movil.dominio.CabeceraDeConversacion
import mx.accesoescuelas.movil.dominio.ContactoDeMensajes
import mx.accesoescuelas.movil.dominio.Contraparte
import mx.accesoescuelas.movil.dominio.ConversacionEnLista
import mx.accesoescuelas.movil.dominio.EstadoDeEnvio
import mx.accesoescuelas.movil.dominio.ListaDeContactos
import mx.accesoescuelas.movil.dominio.MensajeDeChat
import mx.accesoescuelas.movil.dominio.MensajeSaliente
import mx.accesoescuelas.movil.dominio.Mensajes
import java.time.Instant
import java.util.UUID

/** La conversación abierta (o por empezar) en pantalla. */
data class EstadoDelHilo(
    /** `null` = todavía no existe: se crea con el primer mensaje. */
    val conversacionId: String?,
    val contraparte: Contraparte,
    val cabecera: CabeceraDeConversacion? = null,
    /** De más viejo a más nuevo. */
    val mensajes: List<MensajeDeChat> = emptyList(),
    val hayMas: Boolean = false,
    val cargando: Boolean = false,
    val cargandoAnteriores: Boolean = false,
    /** Falló la carga; con mensajes ya en pantalla, solo se avisa. */
    val error: String? = null,
    /** Lo que se ve es lo último que se guardó: no hay conexión. */
    val sinSenal: Boolean = false,
    /** Ya se avisó al servidor de que esta conversación se abrió (apaga el aviso y marca los mensajes como vistos). */
    val abiertaAlServidor: Boolean = false,
) {
    val clave: String get() = Mensajes.claveDeHilo(conversacionId, contraparte.id)

    /** Una conversación por empezar siempre deja escribir; el servidor dirá si no (403). */
    val puedeEscribir: Boolean get() = cabecera?.puedeEscribir ?: (conversacionId == null)

    val contraparteVisible: Contraparte get() = cabecera?.contraparte?.takeIf { it.id.isNotBlank() } ?: contraparte
}

/** Una pregunta pendiente de respuesta: ocultar o reportar. Vive en el modelo para sobrevivir a girar el teléfono. */
sealed interface DialogoDeMensajes {
    data class Reportar(val conversacionId: String) : DialogoDeMensajes
    data class OcultarConversacion(val conversacionId: String) : DialogoDeMensajes
    data class OcultarMensaje(val conversacionId: String, val mensajeId: String) : DialogoDeMensajes
}

data class EstadoMensajes(
    /** De quién son estos datos: si la sesión cambia, todo se borra. */
    val token: String? = null,
    /** Los mensajes sin leer (la insignia de la pestaña). */
    val noLeidos: Int = 0,

    // La lista de conversaciones
    val lista: List<ConversacionEnLista>? = null,
    val totalConversaciones: Int = 0,
    val paginaLista: Int = 0,
    val hayMasLista: Boolean = false,
    val cargandoLista: Boolean = false,
    val cargandoMasLista: Boolean = false,
    /** Con la lista a la vista, solo se avisa; sin ella, es la pantalla de error. */
    val errorLista: String? = null,
    val listaSinSenal: Boolean = false,
    val listaSinPermiso: Boolean = false,

    // «Nuevo mensaje»
    val selectorAbierto: Boolean = false,
    val contactos: ListaDeContactos? = null,
    val cargandoContactos: Boolean = false,
    val errorContactos: String? = null,

    // La conversación y lo que va saliendo
    val hilo: EstadoDelHilo? = null,
    /** Los mensajes míos que aún no confirma el servidor, por hilo. Sobreviven a cerrar la conversación. */
    val salientes: Map<String, List<MensajeSaliente>> = emptyMap(),

    // Ocultar y reportar
    val dialogo: DialogoDeMensajes? = null,
    val ocupado: Boolean = false,
    val errorDelDialogo: String? = null,
    /** Una confirmación breve («Reporte enviado»). La pantalla la enseña una vez y la quita. */
    val avisoBreve: String? = null,
)

/**
 * Mensajes directos maestro ↔ familia en el teléfono.
 *
 * ── Envío optimista, sin duplicar ──
 *
 * Cada mensaje sale con un `clienteId` (uuid) y aparece al instante en su burbuja. Si no hay respuesta (sin señal,
 * tiempo agotado, falla del servidor) queda «pendiente» y el reintento va con **el mismo `clienteId`**: el servidor
 * reconoce el mensaje que ya guardó y lo devuelve en vez de escribir otro. Un rechazo del servidor (403, 422) no se
 * reintenta: se enseña por qué. Los envíos salen de uno en uno y en el orden en que se escribieron.
 *
 * Los pendientes viven en memoria (este modelo) y no en disco: un mensaje a la familia de un menor no se deja escrito
 * en el teléfono sin cifrar, y la sesión se vacía al salir. Sobreviven a girar el teléfono y a cerrar la conversación.
 */
class ModeloMensajes(
    private val fuente: FuenteDeMensajes,
    private val sesion: () -> Sesion?,
    private val ahora: () -> Instant = { Instant.now() },
    private val nuevoId: () -> String = { UUID.randomUUID().toString() },
) : ViewModel() {

    private val _estado = MutableStateFlow(EstadoMensajes(token = sesion()?.token))
    val estado: StateFlow<EstadoMensajes> = _estado.asStateFlow()

    /** Un solo envío a la vez: dos mensajes seguidos llegan en el orden en que se escribieron. */
    private val turnoDeEnvio = Mutex()

    private fun siSigue(token: String, cambio: (EstadoMensajes) -> EstadoMensajes) {
        _estado.update { if (it.token == token) cambio(it) else it }
    }

    /** Si la sesión cambió (otra cuenta, o salió), lo que había era de otra persona: se borra. */
    fun alCambiarSesion(token: String?) {
        if (_estado.value.token != token) _estado.value = EstadoMensajes(token = token)
    }

    private class Contexto(val tenant: String, val token: String)

    private fun contexto(): Contexto? {
        val s = sesion()
        alCambiarSesion(s?.token)
        val tenant = s?.tenantId ?: return null
        return Contexto(tenant, s.token)
    }

    /* ───────────────────────────── la lista ───────────────────────────── */

    /** Solo el número de la insignia: una petición barata. */
    fun cargarResumen() {
        val c = contexto() ?: return
        viewModelScope.launch {
            runCatching { fuente.noLeidos(c.tenant) }.onSuccess { n -> siSigue(c.token) { it.copy(noLeidos = n) } }
        }
    }

    fun cargarLista() {
        val c = contexto()
        if (c == null) {
            if (sesion() != null) _estado.update { it.copy(errorLista = SIN_COLEGIO) }
            return
        }
        if (_estado.value.cargandoLista) return
        _estado.update { it.copy(cargandoLista = true, errorLista = null) }
        viewModelScope.launch {
            runCatching { fuente.conversaciones(c.tenant, 1) }
                .onSuccess { p ->
                    siSigue(c.token) {
                        it.copy(
                            lista = p.items,
                            totalConversaciones = p.total,
                            paginaLista = 1,
                            hayMasLista = p.items.isNotEmpty() && Mensajes.hayMasConversaciones(p.items.size, p.total),
                            noLeidos = p.totalNoLeidos,
                            cargandoLista = false,
                            errorLista = null,
                            listaSinSenal = false,
                            listaSinPermiso = false,
                        )
                    }
                }
                .onFailure { err ->
                    val f = Fallos.de(err, "No pudimos traer tus mensajes.")
                    siSigue(c.token) { conFalloDeLista(it, f) }
                }
        }
    }

    private fun conFalloDeLista(e: EstadoMensajes, f: Fallo): EstadoMensajes {
        val base = e.copy(cargandoLista = false, cargandoMasLista = false)
        return when {
            f is Fallo.SinPermiso -> base.copy(listaSinPermiso = true, errorLista = f.mensaje)
            // Sin señal y con la lista a la vista: se queda lo último que se guardó y solo se avisa.
            f is Fallo.SinSenal && e.lista != null -> base.copy(listaSinSenal = true, errorLista = null)
            else -> base.copy(errorLista = f.mensaje)
        }
    }

    fun cargarMasLista() {
        val c = contexto() ?: return
        val e = _estado.value
        val actuales = e.lista ?: return
        if (!e.hayMasLista || e.cargandoMasLista) return
        val pagina = e.paginaLista + 1
        _estado.update { it.copy(cargandoMasLista = true) }
        viewModelScope.launch {
            runCatching { fuente.conversaciones(c.tenant, pagina) }
                .onSuccess { p ->
                    siSigue(c.token) {
                        val unidas = Mensajes.unirPaginas(it.lista ?: actuales, p.items)
                        it.copy(
                            lista = unidas,
                            paginaLista = pagina,
                            totalConversaciones = p.total,
                            // Si la página no trajo nada nuevo, no se ofrece otra: sería un botón que no hace nada.
                            hayMasLista = p.items.isNotEmpty() && Mensajes.hayMasConversaciones(unidas.size, p.total),
                            cargandoMasLista = false,
                        )
                    }
                }
                .onFailure { err ->
                    val f = Fallos.de(err, "No pudimos traer más conversaciones.")
                    siSigue(c.token) { it.copy(cargandoMasLista = false, errorLista = f.mensaje) }
                }
        }
    }

    /* ───────────────────────────── «Nuevo mensaje» ───────────────────────────── */

    fun abrirSelector() {
        _estado.update { it.copy(selectorAbierto = true) }
        cargarContactos()
    }

    fun cerrarSelector() {
        _estado.update { it.copy(selectorAbierto = false) }
    }

    fun cargarContactos() {
        val c = contexto() ?: run {
            _estado.update { it.copy(errorContactos = SIN_COLEGIO) }
            return
        }
        if (_estado.value.cargandoContactos) return
        _estado.update { it.copy(cargandoContactos = true, errorContactos = null) }
        viewModelScope.launch {
            runCatching { fuente.contactos(c.tenant) }
                .onSuccess { r -> siSigue(c.token) { it.copy(contactos = r, cargandoContactos = false) } }
                .onFailure { err ->
                    val f = Fallos.de(err, "No pudimos traer tus contactos.")
                    siSigue(c.token) { it.copy(cargandoContactos = false, errorContactos = f.mensaje) }
                }
        }
    }

    /* ───────────────────────────── la conversación ───────────────────────────── */

    /** Abre una conversación que ya existe: desde la lista, o desde un aviso (que solo trae el id). */
    fun abrirConversacion(id: String, contraparte: Contraparte? = null) {
        val deLaLista = _estado.value.lista?.firstOrNull { it.id == id }?.contraparte
        val quien = contraparte ?: deLaLista ?: Contraparte("", "Conversación", "")
        _estado.update {
            it.copy(
                hilo = EstadoDelHilo(conversacionId = id, contraparte = quien, cargando = true),
                selectorAbierto = false,
                dialogo = null,
                errorDelDialogo = null,
            )
        }
        cargarHilo()
    }

    /** Del selector: la conversación que ya hay con esa persona, o una por empezar. */
    fun abrirConContacto(contacto: ContactoDeMensajes) {
        val quien = Contraparte(contacto.id, contacto.nombre, contacto.detalle)
        if (contacto.conversacionId != null) {
            abrirConversacion(contacto.conversacionId, quien)
            return
        }
        _estado.update {
            it.copy(
                hilo = EstadoDelHilo(conversacionId = null, contraparte = quien),
                selectorAbierto = false,
                dialogo = null,
                errorDelDialogo = null,
            )
        }
    }

    fun cerrarConversacion() {
        if (_estado.value.hilo == null) return
        _estado.update { it.copy(hilo = null, dialogo = null, errorDelDialogo = null) }
        // Lo que se escribió o se leyó cambia la lista y la insignia.
        cargarLista()
    }

    /** Trae la página más reciente y la mezcla con lo ya cargado. También es la recarga periódica. */
    fun cargarHilo() {
        val c = contexto() ?: return
        val hilo = _estado.value.hilo ?: return
        val convId = hilo.conversacionId ?: return
        val clave = hilo.clave
        viewModelScope.launch {
            runCatching { fuente.abrir(c.tenant, convId, null) }
                .onSuccess { pagina ->
                    var primeraVez = false
                    siSigue(c.token) { e ->
                        primeraVez = false
                        val h = e.hilo
                        if (h == null || h.clave != clave) return@siSigue e
                        primeraVez = !h.abiertaAlServidor
                        val (mensajes, hayMas) = Mensajes.fusionar(h.mensajes, pagina.mensajes, pagina.hayMas, h.hayMas)
                        e.copy(
                            hilo = h.copy(
                                cabecera = pagina.cabecera,
                                mensajes = mensajes,
                                hayMas = hayMas,
                                cargando = false,
                                error = null,
                                sinSenal = false,
                                abiertaAlServidor = true,
                            ),
                        )
                    }
                    val h = _estado.value.hilo
                    if (h != null && h.clave == clave) {
                        // Abrirla la marca como leída; una recarga solo si llegó algo nuevo de la otra persona.
                        if (primeraVez || Mensajes.hayPorLeer(h.mensajes)) marcarLeida(c, convId, clave)
                        // La conexión ya probó que funciona: lo que quedó pendiente sale ahora.
                        reintentarPendientes()
                    }
                }
                .onFailure { err ->
                    val f = Fallos.de(err, "No pudimos abrir la conversación.")
                    siSigue(c.token) { e ->
                        val h = e.hilo
                        if (h == null || h.clave != clave) return@siSigue e
                        val conAlgo = h.mensajes.isNotEmpty() || h.cabecera != null
                        e.copy(
                            hilo = h.copy(
                                cargando = false,
                                sinSenal = f is Fallo.SinSenal && conAlgo,
                                error = if (f is Fallo.SinSenal && conAlgo) null else f.mensaje,
                            ),
                        )
                    }
                }
        }
    }

    private fun marcarLeida(c: Contexto, convId: String, clave: String) {
        viewModelScope.launch {
            runCatching { fuente.marcarLeida(c.tenant, convId) }.onSuccess {
                siSigue(c.token) { e ->
                    val h = e.hilo
                    e.copy(
                        hilo = if (h != null && h.clave == clave) h.copy(mensajes = Mensajes.leidosLocalmente(h.mensajes, ahora())) else h,
                        lista = e.lista?.let { Mensajes.conversacionLeida(it, convId) },
                    )
                }
                cargarResumen()
            }
        }
    }

    /** «Cargar anteriores»: la página que sigue hacia atrás, anclada en el mensaje más viejo que ya hay. */
    fun cargarAnteriores() {
        val c = contexto() ?: return
        val hilo = _estado.value.hilo ?: return
        val convId = hilo.conversacionId ?: return
        if (hilo.cargandoAnteriores || !hilo.hayMas) return
        val ancla = Mensajes.idMasAntiguo(hilo.mensajes) ?: return
        val clave = hilo.clave
        _estado.update { e -> e.copy(hilo = e.hilo?.takeIf { it.clave == clave }?.copy(cargandoAnteriores = true) ?: e.hilo) }
        viewModelScope.launch {
            runCatching { fuente.abrir(c.tenant, convId, ancla) }
                .onSuccess { pagina ->
                    siSigue(c.token) { e ->
                        val h = e.hilo
                        if (h == null || h.clave != clave) return@siSigue e
                        e.copy(
                            hilo = h.copy(
                                mensajes = Mensajes.conAnteriores(h.mensajes, pagina.mensajes),
                                hayMas = pagina.hayMas,
                                cargandoAnteriores = false,
                            ),
                        )
                    }
                }
                .onFailure { err ->
                    val f = Fallos.de(err, "No pudimos traer los mensajes anteriores.")
                    siSigue(c.token) { e ->
                        val h = e.hilo
                        e.copy(
                            hilo = if (h != null && h.clave == clave) h.copy(cargandoAnteriores = false) else h,
                            avisoBreve = f.mensaje,
                        )
                    }
                }
        }
    }

    /* ───────────────────────────── escribir ───────────────────────────── */

    /**
     * Manda un mensaje. Devuelve `true` si lo aceptó (la pantalla vacía el campo) y `false` si no (vacío, de más, la
     * conversación no deja escribir o hay uno por empezar sin confirmar): el texto se queda donde está.
     */
    fun enviar(texto: String): Boolean {
        val e = _estado.value
        val hilo = e.hilo ?: return false
        if (Mensajes.impedimentoParaEnviar(texto) != null) return false
        if (!hilo.puedeEscribir) return false
        if (!Mensajes.puedeRedactar(hilo.conversacionId, e.salientes[hilo.clave].orEmpty())) return false
        val s = Mensajes.saliente(nuevoId(), hilo.clave, texto, ahora())
        _estado.update { it.copy(salientes = it.salientes + (hilo.clave to (it.salientes[hilo.clave].orEmpty() + s))) }
        transmitir(s.clienteId)
        return true
    }

    /** Reintenta un mensaje que no salió, con el mismo `clienteId`. */
    fun reintentar(clienteId: String) {
        var cambio = false
        _estado.update { e ->
            cambio = false
            val pendiente = e.salientes.values.flatten().firstOrNull { it.clienteId == clienteId }
            if (pendiente == null || pendiente.estado != EstadoDeEnvio.PENDIENTE) return@update e
            cambio = true
            e.copy(salientes = e.salientes + (pendiente.hilo to Mensajes.conEstado(e.salientes[pendiente.hilo].orEmpty(), clienteId, EstadoDeEnvio.ENVIANDO)))
        }
        if (cambio) transmitir(clienteId)
    }

    /** Saca todo lo pendiente de la conversación abierta, en el orden en que se escribió. */
    fun reintentarPendientes() {
        val clave = _estado.value.hilo?.clave ?: return
        Mensajes.porReintentar(_estado.value.salientes[clave].orEmpty()).forEach { reintentar(it.clienteId) }
    }

    /** Quita un mensaje que no salió (el servidor lo rechazó, o la persona ya no quiere mandarlo). */
    fun descartar(clienteId: String) {
        _estado.update { e ->
            val s = e.salientes.values.flatten().firstOrNull { it.clienteId == clienteId } ?: return@update e
            if (s.estado == EstadoDeEnvio.ENVIANDO) return@update e
            val resto = Mensajes.sinSaliente(e.salientes[s.hilo].orEmpty(), clienteId)
            e.copy(salientes = if (resto.isEmpty()) e.salientes - s.hilo else e.salientes + (s.hilo to resto))
        }
    }

    private fun transmitir(clienteId: String) {
        val c = contexto() ?: return
        viewModelScope.launch {
            turnoDeEnvio.withLock {
                val s = _estado.value.salientes.values.flatten().firstOrNull { it.clienteId == clienteId }
                // Lo quitaron o ya salió mientras esperaba su turno.
                if (s == null || s.estado != EstadoDeEnvio.ENVIANDO) return@withLock
                val convId = Mensajes.conversacionDeHilo(s.hilo)
                runCatching {
                    if (convId != null) {
                        convId to fuente.enviar(c.tenant, convId, s.cuerpo, s.clienteId)
                    } else {
                        val contraparte = Mensajes.contraparteDeHilo(s.hilo) ?: error("Hilo sin destinatario")
                        val r = fuente.iniciar(c.tenant, contraparte, s.cuerpo, s.clienteId)
                        r.conversacionId to r.mensaje
                    }
                }
                    .onSuccess { (conversacion, mensaje) -> alConfirmarse(c, s, conversacion, mensaje) }
                    .onFailure { err -> alFallar(c, s, convId, err) }
            }
        }
    }

    private fun alConfirmarse(c: Contexto, s: MensajeSaliente, conversacionId: String, mensaje: MensajeDeChat) {
        var recargar = false
        siSigue(c.token) { e ->
            recargar = false
            val resto = Mensajes.sinSaliente(e.salientes[s.hilo].orEmpty(), s.clienteId)
            val salientes = if (resto.isEmpty()) e.salientes - s.hilo else e.salientes + (s.hilo to resto)
            val h = e.hilo
            val hilo = if (h != null && h.clave == s.hilo) {
                // Si era una conversación por empezar, ahora ya existe: falta su cabecera (¿puede escribir?).
                recargar = h.cabecera == null
                h.copy(conversacionId = conversacionId, mensajes = Mensajes.conMensajeNuevo(h.mensajes, mensaje))
            } else h
            e.copy(salientes = salientes, hilo = hilo)
        }
        if (recargar) cargarHilo()
    }

    private fun alFallar(c: Contexto, s: MensajeSaliente, convId: String?, err: Throwable) {
        val f = Fallos.de(err, "No se pudo enviar el mensaje.")
        val reintentable = Mensajes.esReintentable(f.codigoHttp)
        siSigue(c.token) { e ->
            e.copy(
                salientes = e.salientes + (
                    s.hilo to Mensajes.conEstado(
                        e.salientes[s.hilo].orEmpty(),
                        s.clienteId,
                        if (reintentable) EstadoDeEnvio.PENDIENTE else EstadoDeEnvio.RECHAZADO,
                        if (reintentable) null else f.mensaje,
                    )
                    ),
            )
        }
        // «Ya no atiendes a esa familia»: la conversación se vuelve de solo lectura; que se vea.
        if (f is Fallo.SinPermiso && convId != null && _estado.value.hilo?.clave == s.hilo) cargarHilo()
    }

    /* ───────────────────────────── ocultar y reportar ───────────────────────────── */

    fun pedir(dialogo: DialogoDeMensajes) {
        _estado.update { it.copy(dialogo = dialogo, errorDelDialogo = null) }
    }

    fun cancelarDialogo() {
        if (_estado.value.ocupado) return
        _estado.update { it.copy(dialogo = null, errorDelDialogo = null) }
    }

    fun avisoMostrado() {
        _estado.update { it.copy(avisoBreve = null) }
    }

    fun confirmarOcultarMensaje() {
        val d = _estado.value.dialogo as? DialogoDeMensajes.OcultarMensaje ?: return
        val c = contexto() ?: return
        if (_estado.value.ocupado) return
        _estado.update { it.copy(ocupado = true, errorDelDialogo = null) }
        viewModelScope.launch {
            runCatching { fuente.ocultarMensaje(c.tenant, d.conversacionId, d.mensajeId) }
                .onSuccess {
                    siSigue(c.token) { e ->
                        val h = e.hilo
                        e.copy(
                            ocupado = false,
                            dialogo = null,
                            hilo = if (h?.conversacionId == d.conversacionId) h.copy(mensajes = Mensajes.sinMensaje(h.mensajes, d.mensajeId)) else h,
                            avisoBreve = "Ocultaste el mensaje. Solo tú dejas de verlo.",
                        )
                    }
                }
                .onFailure { err ->
                    val f = Fallos.de(err, "No pudimos ocultar el mensaje.")
                    siSigue(c.token) { it.copy(ocupado = false, errorDelDialogo = f.mensaje) }
                }
        }
    }

    fun confirmarOcultarConversacion() {
        val d = _estado.value.dialogo as? DialogoDeMensajes.OcultarConversacion ?: return
        val c = contexto() ?: return
        if (_estado.value.ocupado) return
        _estado.update { it.copy(ocupado = true, errorDelDialogo = null) }
        viewModelScope.launch {
            runCatching { fuente.ocultarConversacion(c.tenant, d.conversacionId) }
                .onSuccess {
                    siSigue(c.token) { e ->
                        e.copy(
                            ocupado = false,
                            dialogo = null,
                            hilo = if (e.hilo?.conversacionId == d.conversacionId) null else e.hilo,
                            lista = e.lista?.let { Mensajes.sinConversacion(it, d.conversacionId) },
                            avisoBreve = "Ocultaste la conversación. Si vuelve a escribirte, verás solo los mensajes nuevos.",
                        )
                    }
                    cargarResumen()
                }
                .onFailure { err ->
                    val f = Fallos.de(err, "No pudimos ocultar la conversación.")
                    siSigue(c.token) { it.copy(ocupado = false, errorDelDialogo = f.mensaje) }
                }
        }
    }

    fun reportar(descripcion: String) {
        val d = _estado.value.dialogo as? DialogoDeMensajes.Reportar ?: return
        val c = contexto() ?: return
        if (_estado.value.ocupado) return
        Mensajes.impedimentoDeReporte(descripcion)?.let { motivo ->
            _estado.update { it.copy(errorDelDialogo = motivo) }
            return
        }
        _estado.update { it.copy(ocupado = true, errorDelDialogo = null) }
        viewModelScope.launch {
            runCatching { fuente.reportar(c.tenant, d.conversacionId, descripcion.trim()) }
                .onSuccess { yaReportada ->
                    siSigue(c.token) {
                        it.copy(
                            ocupado = false,
                            dialogo = null,
                            avisoBreve = if (yaReportada) {
                                "Ya habías reportado esta conversación. La dirección ya puede revisarla."
                            } else {
                                "Reporte enviado. La dirección podrá revisar esta conversación."
                            },
                        )
                    }
                }
                .onFailure { err ->
                    val f = Fallos.de(err, "No pudimos enviar el reporte. Inténtalo de nuevo.")
                    siSigue(c.token) { it.copy(ocupado = false, errorDelDialogo = f.mensaje) }
                }
        }
    }

    class Fabrica(
        private val fuente: FuenteDeMensajes,
        private val almacen: AlmacenSesion,
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = ModeloMensajes(fuente, { almacen.leer() }) as T
    }

    private companion object {
        const val SIN_COLEGIO = "Tu cuenta no está asociada a ningún colegio. Habla con la dirección."
    }
}
