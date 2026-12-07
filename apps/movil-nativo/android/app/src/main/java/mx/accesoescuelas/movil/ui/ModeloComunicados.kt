package mx.accesoescuelas.movil.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.accesoescuelas.movil.datos.AlmacenSesion
import mx.accesoescuelas.movil.datos.Fallo
import mx.accesoescuelas.movil.datos.Fallos
import mx.accesoescuelas.movil.datos.FuenteDeComunicados
import mx.accesoescuelas.movil.datos.Sesion
import mx.accesoescuelas.movil.dominio.AdjuntoDeComunicado
import mx.accesoescuelas.movil.dominio.ComunicadoCompleto
import mx.accesoescuelas.movil.dominio.ComunicadoEnLista
import mx.accesoescuelas.movil.dominio.Comunicados
import java.io.File
import java.time.Instant

/** Un archivo ya bajado que la pantalla debe abrir con el visor del sistema, una sola vez. */
data class ArchivoParaAbrir(val archivo: File, val tipo: String, val nombre: String)

data class EstadoComunicados(
    /** De quién son estos datos: si la sesión cambia, todo se borra. */
    val token: String? = null,

    // La lista
    val lista: List<ComunicadoEnLista>? = null,
    val total: Int = 0,
    val sinLeer: Int = 0,
    /** Los que piden «Enterado» y faltan: es el pendiente que «Hoy» de la familia pone en su mosaico. */
    val porConfirmar: Int = 0,
    val pagina: Int = 0,
    val hayMas: Boolean = false,
    val cargando: Boolean = false,
    val cargandoMas: Boolean = false,
    /** Con la lista a la vista, solo se avisa; sin ella, es la pantalla de error. */
    val error: String? = null,
    val sinSenal: Boolean = false,
    val sinPermiso: Boolean = false,
    /** Solo el alumno: la lista es una pantalla encima de «Avisos». La familia la tiene como pestaña. */
    val listaVisible: Boolean = false,

    // Un comunicado abierto
    val abiertoId: String? = null,
    val detalle: ComunicadoCompleto? = null,
    val cargandoDetalle: Boolean = false,
    val errorDetalle: String? = null,
    /** «Enterado» en camino: bloquea el doble toque. */
    val confirmando: Boolean = false,
    val errorEnterado: String? = null,

    // Adjuntos
    /** El adjunto que se está bajando. */
    val descargando: String? = null,
    val errorAdjunto: String? = null,
    val abrirArchivo: ArchivoParaAbrir? = null,
)

/**
 * Comunicados de la escuela que recibe la familia y el alumno, con «Enterado».
 *
 * Abrir un comunicado lo marca leído (en el servidor y en la lista, al instante). «Enterado» solo aparece si el
 * comunicado lo pidió y esta cuenta aún no lo da, y se queda bloqueado mientras viaja: dos toques no mandan dos. La
 * regla —si pedía confirmación, quién puede— la decide la API (422/404); la app solo la refleja.
 */
class ModeloComunicados(
    private val fuente: FuenteDeComunicados,
    private val sesion: () -> Sesion?,
    private val ahora: () -> Instant = { Instant.now() },
) : ViewModel() {

    private val _estado = MutableStateFlow(EstadoComunicados(token = sesion()?.token))
    val estado: StateFlow<EstadoComunicados> = _estado.asStateFlow()

    private fun siSigue(token: String, cambio: (EstadoComunicados) -> EstadoComunicados) {
        _estado.update { if (it.token == token) cambio(it) else it }
    }

    fun alCambiarSesion(token: String?) {
        if (_estado.value.token != token) _estado.value = EstadoComunicados(token = token)
    }

    private class Contexto(val tenant: String, val token: String)

    private fun contexto(): Contexto? {
        val s = sesion()
        alCambiarSesion(s?.token)
        val tenant = s?.tenantId ?: return null
        return Contexto(tenant, s.token)
    }

    /* ───────────────────────────── la lista ───────────────────────────── */

    fun cargarLista() {
        val c = contexto()
        if (c == null) {
            if (sesion() != null) _estado.update { it.copy(error = SIN_COLEGIO) }
            return
        }
        if (_estado.value.cargando) return
        _estado.update { it.copy(cargando = true, error = null) }
        viewModelScope.launch {
            runCatching { fuente.bandeja(c.tenant, 1) }
                .onSuccess { b ->
                    siSigue(c.token) {
                        it.copy(
                            lista = b.items,
                            total = b.total,
                            sinLeer = b.sinLeer,
                            porConfirmar = b.porConfirmar,
                            pagina = 1,
                            hayMas = b.items.isNotEmpty() && b.items.size < b.total,
                            cargando = false,
                            error = null,
                            sinSenal = false,
                            sinPermiso = false,
                        )
                    }
                }
                .onFailure { err ->
                    val f = Fallos.de(err, "No pudimos traer los comunicados.")
                    siSigue(c.token) { e ->
                        val base = e.copy(cargando = false, cargandoMas = false)
                        when {
                            f is Fallo.SinPermiso -> base.copy(sinPermiso = true, error = f.mensaje)
                            f is Fallo.SinSenal && e.lista != null -> base.copy(sinSenal = true, error = null)
                            else -> base.copy(error = f.mensaje)
                        }
                    }
                }
        }
    }

    fun cargarMas() {
        val c = contexto() ?: return
        val e = _estado.value
        val actuales = e.lista ?: return
        if (!e.hayMas || e.cargandoMas) return
        val pagina = e.pagina + 1
        _estado.update { it.copy(cargandoMas = true) }
        viewModelScope.launch {
            runCatching { fuente.bandeja(c.tenant, pagina) }
                .onSuccess { b ->
                    siSigue(c.token) {
                        val unidas = Comunicados.unirPaginas(it.lista ?: actuales, b.items)
                        it.copy(
                            lista = unidas,
                            total = b.total,
                            sinLeer = b.sinLeer,
                            porConfirmar = b.porConfirmar,
                            pagina = pagina,
                            hayMas = b.items.isNotEmpty() && unidas.size < b.total,
                            cargandoMas = false,
                        )
                    }
                }
                .onFailure { err ->
                    val f = Fallos.de(err, "No pudimos traer más comunicados.")
                    siSigue(c.token) { it.copy(cargandoMas = false, error = f.mensaje) }
                }
        }
    }

    /** El alumno abre la lista como pantalla; la familia la tiene como pestaña y no usa esto. */
    fun mostrarLista() {
        _estado.update { it.copy(listaVisible = true) }
        cargarLista()
    }

    fun ocultarLista() {
        _estado.update { it.copy(listaVisible = false) }
    }

    /* ───────────────────────────── un comunicado ───────────────────────────── */

    /** Abre un comunicado: desde la lista, o desde un aviso (que solo trae el id). */
    fun abrir(id: String) {
        _estado.update {
            it.copy(
                abiertoId = id,
                detalle = null,
                cargandoDetalle = true,
                errorDetalle = null,
                confirmando = false,
                errorEnterado = null,
                descargando = null,
                errorAdjunto = null,
                abrirArchivo = null,
            )
        }
        cargarDetalle()
    }

    fun cerrar() {
        _estado.update {
            it.copy(
                abiertoId = null,
                detalle = null,
                cargandoDetalle = false,
                errorDetalle = null,
                confirmando = false,
                errorEnterado = null,
                descargando = null,
                errorAdjunto = null,
                abrirArchivo = null,
            )
        }
    }

    fun cargarDetalle() {
        val c = contexto() ?: return
        val id = _estado.value.abiertoId ?: return
        _estado.update { it.copy(cargandoDetalle = true, errorDetalle = null) }
        viewModelScope.launch {
            runCatching { fuente.ver(c.tenant, id) }
                .onSuccess { d ->
                    siSigue(c.token) { e -> if (e.abiertoId == id) e.copy(detalle = d, cargandoDetalle = false, errorDetalle = null) else e }
                    // Abrirlo lo marca leído: en la lista al instante y en el servidor enseguida.
                    if (d.leidoEn == null && d.enteradoEn == null) marcarLeido(c, id)
                }
                .onFailure { err ->
                    val f = Fallos.de(err, "No pudimos abrir el comunicado.")
                    siSigue(c.token) { e -> if (e.abiertoId == id) e.copy(cargandoDetalle = false, errorDetalle = f.mensaje) else e }
                }
        }
    }

    private fun marcarLeido(c: Contexto, id: String) {
        val ahoraIso = ahora().toString()
        _estado.update { e ->
            val estabaSinLeer = e.lista?.firstOrNull { it.id == id }?.let { Comunicados.sinLeer(it) } == true
            e.copy(
                lista = e.lista?.let { Comunicados.conLeido(it, id, ahoraIso) },
                sinLeer = Comunicados.sinLeerTras(e.sinLeer, estabaSinLeer),
                detalle = e.detalle?.takeIf { it.id == id }?.let { if (it.leidoEn == null) it.copy(leidoEn = ahoraIso) else it } ?: e.detalle,
            )
        }
        viewModelScope.launch {
            // Si no llega, la próxima vez que se abra se vuelve a intentar: el servidor es idempotente.
            runCatching { fuente.marcarLeido(c.tenant, id) }
        }
    }

    /** «Enterado». Un solo toque a la vez; si falla, el botón sigue ahí con el motivo. */
    fun enterado() {
        val c = contexto() ?: return
        val e = _estado.value
        val d = e.detalle ?: return
        if (e.confirmando || !Comunicados.faltaEnterado(d.pideConfirmacion, d.enteradoEn)) return
        _estado.update { it.copy(confirmando = true, errorEnterado = null) }
        viewModelScope.launch {
            runCatching { fuente.enterado(c.tenant, d.id) }
                .onSuccess { acuse ->
                    siSigue(c.token) { s ->
                        val hora = acuse.enteradoEn ?: ahora().toString()
                        s.copy(
                            confirmando = false,
                            // El guardia de arriba asegura que faltaba: baja uno, nunca de cero.
                            porConfirmar = maxOf(0, s.porConfirmar - 1),
                            detalle = s.detalle?.let { x ->
                                if (x.id == d.id) x.copy(leidoEn = x.leidoEn ?: acuse.leidoEn ?: hora, enteradoEn = hora) else x
                            },
                            lista = s.lista?.let { Comunicados.conEnterado(it, d.id, acuse) },
                        )
                    }
                }
                .onFailure { err ->
                    val f = Fallos.de(err, "No pudimos confirmar. Inténtalo de nuevo.")
                    siSigue(c.token) { it.copy(confirmando = false, errorEnterado = f.mensaje) }
                }
        }
    }

    /* ───────────────────────────── adjuntos ───────────────────────────── */

    /** Baja el adjunto con la sesión y deja el archivo listo para que la pantalla lo abra con el visor del sistema. */
    fun abrirAdjunto(adjunto: AdjuntoDeComunicado) {
        val c = contexto() ?: return
        val e = _estado.value
        val d = e.detalle ?: return
        if (e.descargando != null) return
        val tipo = Comunicados.tipoParaAbrir(adjunto.tipo)
        if (tipo == null) {
            _estado.update { it.copy(errorAdjunto = "Este tipo de archivo no se puede abrir desde el teléfono.") }
            return
        }
        _estado.update { it.copy(descargando = adjunto.id, errorAdjunto = null) }
        viewModelScope.launch {
            runCatching { fuente.descargarAdjunto(c.tenant, d.id, adjunto) }
                .onSuccess { archivo ->
                    siSigue(c.token) {
                        it.copy(descargando = null, abrirArchivo = ArchivoParaAbrir(archivo, tipo, adjunto.nombre))
                    }
                }
                .onFailure { err ->
                    val f = Fallos.de(err, "No pudimos bajar el archivo. Revisa tu conexión.")
                    siSigue(c.token) { it.copy(descargando = null, errorAdjunto = f.mensaje) }
                }
        }
    }

    /** La pantalla ya lanzó el visor: no se vuelve a abrir al girar el teléfono. */
    fun archivoAbierto() {
        _estado.update { it.copy(abrirArchivo = null) }
    }

    /** El teléfono no tiene con qué abrir ese tipo de archivo. */
    fun archivoNoSeAbrio() {
        _estado.update { it.copy(abrirArchivo = null, errorAdjunto = "No hay una aplicación en tu teléfono para abrir este archivo.") }
    }

    class Fabrica(
        private val fuente: FuenteDeComunicados,
        private val almacen: AlmacenSesion,
    ) : ViewModelProvider.Factory {
        override fun <T : ViewModel> create(modelClass: Class<T>): T = modelClass.cast(ModeloComunicados(fuente, { almacen.leer() }))
    }

    private companion object {
        const val SIN_COLEGIO = "Tu cuenta no está asociada a ningún colegio. Habla con la dirección."
    }
}
