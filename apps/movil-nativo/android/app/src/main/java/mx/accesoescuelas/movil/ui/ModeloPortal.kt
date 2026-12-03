package mx.accesoescuelas.movil.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import mx.accesoescuelas.movil.datos.AlmacenSesion
import mx.accesoescuelas.movil.datos.DiaDeLaFamilia
import mx.accesoescuelas.movil.datos.ArchivoParaSubir
import mx.accesoescuelas.movil.datos.FuenteDelPortal
import mx.accesoescuelas.movil.datos.ReciboDeEntrega
import mx.accesoescuelas.movil.dominio.ClasesDelAlumno
import mx.accesoescuelas.movil.dominio.BloqueHorario
import mx.accesoescuelas.movil.dominio.FichaDelHijo
import mx.accesoescuelas.movil.dominio.ReporteDelHijo
import mx.accesoescuelas.movil.dominio.JornadaDelMaestro
import mx.accesoescuelas.movil.dominio.PaseDeLista
import mx.accesoescuelas.movil.datos.MensajeDelServidor
import mx.accesoescuelas.movil.datos.Sesion
import mx.accesoescuelas.movil.dominio.Colegiaturas
import mx.accesoescuelas.movil.dominio.CuentaDeLaFamilia
import java.time.Instant

enum class Pestana { HOY, CLASES, HORARIO, PAGOS }

/** Lo que hay en pantalla en cada momento. */
data class EstadoPortal(
    val sesion: Sesion? = null,
    val cargando: Boolean = false,
    val dia: DiaDeLaFamilia? = null,
    /** Ya redactado para una persona, no el mensaje de la excepción. */
    val error: String? = null,
    /** Cuándo se trajo lo que se está viendo. */
    val traidoEn: Instant? = null,
    val pestana: Pestana = Pestana.HOY,
    /** Estado de cuenta de colegiaturas. `null` = todavía no se pide. */
    val cuenta: CuentaDeLaFamilia? = null,
    val cargandoCuenta: Boolean = false,
    val errorCuenta: String? = null,
    /** Cargos marcados para pagar. */
    val elegidos: Set<String> = emptySet(),
    val pagando: Boolean = false,
    /** Dirección de la pasarela que la pantalla debe abrir una vez. */
    val abrirPasarela: String? = null,
    /** Pago abierto en la pasarela: al volver se pregunta cómo quedó. */
    val pagoEnCurso: String? = null,
    val resultadoPago: ResultadoPago? = null,
    /** Mis clases del alumno. `null` = todavía no se pide. */
    val clases: ClasesDelAlumno? = null,
    val cargandoClases: Boolean = false,
    val errorClases: String? = null,
    /** Tarea con el diálogo de entrega abierto (sobrevive a girar el teléfono). */
    val entregaAbierta: String? = null,
    /** Envío en curso y su resultado: son de `entregaAbierta`. */
    val entregando: Boolean = false,
    val errorEntrega: String? = null,
    val recibo: ReciboDeEntrega? = null,
    /** Hijo con la ficha médica abierta. Se pide al abrirla: cada lectura queda en la bitácora. */
    val fichaAbierta: String? = null,
    val ficha: FichaDelHijo? = null,
    val cargandoFicha: Boolean = false,
    val errorFicha: String? = null,
    /** Horario de la semana. `null` = todavía no se pide. */
    val horario: List<BloqueHorario>? = null,
    val cargandoHorario: Boolean = false,
    val errorHorario: String? = null,
    /** Reportes de conducta avisados a la familia; se piden al abrirlos (cada lectura se audita). */
    val reportesAbiertos: Boolean = false,
    val reportes: List<ReporteDelHijo>? = null,
    val cargandoReportes: Boolean = false,
    val errorReportes: String? = null,
    /** La jornada del maestro. `null` = todavía no se pide. */
    val jornada: JornadaDelMaestro? = null,
    val cargandoJornada: Boolean = false,
    val errorJornada: String? = null,
    val marcando: Boolean = false,
    val avisoPase: String? = null,
    val avisoPaseError: Boolean = false,
)

enum class ResultadoPago { CONFIRMANDO, PAGADO, EN_PROCESO, SIN_COBRO }

/**
 * El estado del portal.
 *
 * **Inyección por constructor**, con su `Factory`. No es ceremonia: es lo que
 * permite que la decisión —qué se le enseña a un padre— tenga pruebas sin
 * levantar Android. En NEXARA los repositorios se construyen dentro del
 * ViewModel desde `getApplication()`, y el resultado son 94 000 líneas sin una
 * sola prueba de estado.
 *
 * El reloj también entra por constructor por el mismo motivo: «¿llegó hoy?»
 * depende del instante, y una prueba que dependa de `Instant.now()` falla a
 * según qué hora se corra.
 */
class ModeloPortal(
    private val fuente: FuenteDelPortal,
    private val almacen: AlmacenSesion,
    private val ahora: () -> Instant = { Instant.now() },
) : ViewModel() {

    private val _estado = MutableStateFlow(EstadoPortal(sesion = almacen.leer()))
    val estado: StateFlow<EstadoPortal> = _estado.asStateFlow()

    fun entrar(correo: String, contrasena: String) {
        if (correo.isBlank() || contrasena.isBlank()) {
            _estado.value = _estado.value.copy(error = "Escribe tu correo y tu contraseña.")
            return
        }
        _estado.value = _estado.value.copy(cargando = true, error = null)
        viewModelScope.launch {
            runCatching { fuente.entrar(correo, contrasena) }
                .onSuccess { s ->
                    _estado.value = _estado.value.copy(sesion = s, cargando = false)
                    refrescar()
                }
                .onFailure {
                    // El servidor devuelve el mismo error para «no existe» y
                    // «contraseña mala», a propósito, para no delatar qué
                    // correos están dados de alta. La pantalla no lo mejora.
                    _estado.value = _estado.value.copy(
                        cargando = false,
                        error = "No pudimos entrar. Revisa tu correo y tu contraseña.",
                    )
                }
        }
    }

    fun refrescar() {
        val s = _estado.value.sesion ?: return
        if (s.rol == "ALUMNO") {
            cargarClases()
            return
        }
        if (s.rol == "DOCENTE") {
            cargarJornada()
            return
        }
        val tenant = s.tenantId
        if (tenant == null) {
            _estado.value = _estado.value.copy(
                error = "Tu cuenta no está asociada a ningún colegio. Habla con la dirección.",
            )
            return
        }
        _estado.value = _estado.value.copy(cargando = true, error = null)
        viewModelScope.launch {
            runCatching { fuente.diaDeLaFamilia(tenant, ahora()) }
                .onSuccess {
                    _estado.value = _estado.value.copy(
                        dia = it,
                        cargando = false,
                        error = null,
                        traidoEn = ahora(),
                    )
                }
                .onFailure {
                    // Lo que ya estaba en pantalla NO se borra: un papá que
                    // pierde cobertura en el estacionamiento prefiere ver el
                    // dato de hace dos minutos con un aviso que una pantalla
                    // vacía.
                    _estado.value = _estado.value.copy(
                        cargando = false,
                        error = "No pudimos actualizar. Revisa tu conexión.",
                    )
                }
        }
    }

    fun irA(p: Pestana) {
        _estado.value = _estado.value.copy(pestana = p)
        if (p == Pestana.CLASES) cargarClases()
        if (p == Pestana.HORARIO) cargarHorario()
        // Siempre se recarga al entrar: la cuenta de ayer trae recargos viejos y
        // el botón diría un monto distinto al que cobra la pasarela. Lo anterior
        // se queda a la vista mientras llega lo nuevo.
        if (p == Pestana.PAGOS) cargarCuenta()
    }

    /** Escribe el resultado solo si la sesión sigue siendo la misma que lo pidió. */
    private inline fun siSigue(token: String?, cambio: (EstadoPortal) -> EstadoPortal) {
        val actual = _estado.value
        if (token != null && actual.sesion?.token == token) _estado.value = cambio(actual)
    }

    /**
     * Pide el estado de cuenta. Al volver de la pasarela también se llama: lo
     * que se pagó desaparece de pendientes y de lo elegido.
     */
    fun cargarCuenta() {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId
        val token = antes.sesion?.token
        if (tenant == null) {
            _estado.value = antes.copy(errorCuenta = "Tu cuenta no está asociada a ningún colegio. Habla con la dirección.")
            return
        }
        _estado.value = antes.copy(cargandoCuenta = true, errorCuenta = null)
        viewModelScope.launch {
            runCatching { fuente.cuentaDeLaFamilia(tenant) }
                .onSuccess { c ->
                    siSigue(token) { e ->
                        e.copy(
                            cuenta = c,
                            cargandoCuenta = false,
                            // La primera vez se marca lo vencido; después se respeta
                            // lo que la familia eligió, menos lo que ya no está.
                            elegidos = if (e.cuenta == null) Colegiaturas.seleccionInicial(c)
                            else Colegiaturas.depurar(c, e.elegidos),
                        )
                    }
                }
                .onFailure { err ->
                    val alumno = _estado.value.sesion?.rol == "ALUMNO"
                    val mensaje = if (alumno && MensajeDelServidor.estado(err) == 403)
                        "Los pagos de tu colegiatura los ve tu familia."
                    else MensajeDelServidor.de(err, "No pudimos traer tu estado de cuenta. Revisa tu conexión.")
                    siSigue(token) { it.copy(cargandoCuenta = false, errorCuenta = mensaje) }
                }
        }
    }

    fun alternar(cargoId: String) {
        val e = _estado.value.elegidos
        _estado.value = _estado.value.copy(elegidos = if (cargoId in e) e - cargoId else e + cargoId)
    }

    /** Crea la sesión de cobro y deja la dirección para que la pantalla la abra. */
    fun pagar(medio: String) {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        val cuenta = antes.cuenta ?: return
        if (antes.pagando) return // doble toque
        val total = Colegiaturas.totalElegido(cuenta, antes.elegidos)
        Colegiaturas.impedimento(medio, total, antes.elegidos.size)?.let {
            _estado.value = antes.copy(errorCuenta = it)
            return
        }
        _estado.value = antes.copy(pagando = true, errorCuenta = null, resultadoPago = null)
        viewModelScope.launch {
            runCatching { fuente.pagar(tenant, antes.elegidos.toList(), medio) }
                .onSuccess { inicio ->
                    siSigue(token) {
                        if (!Colegiaturas.esPasarelaValida(inicio.url)) {
                            it.copy(pagando = false, errorCuenta = "La dirección de pago no es de una pasarela conocida. No se abrió.")
                        } else {
                            it.copy(pagando = false, abrirPasarela = inicio.url, pagoEnCurso = inicio.pagoId)
                        }
                    }
                }
                .onFailure { err ->
                    siSigue(token) {
                        it.copy(
                            pagando = false,
                            errorCuenta = MensajeDelServidor.de(
                                err,
                                "No se pudo iniciar el pago. Puede que algún cargo ya esté pagado: actualiza e inténtalo de nuevo.",
                            ),
                        )
                    }
                }
        }
    }

    /** La pantalla ya abrió la pasarela: no se vuelve a abrir al girar el teléfono. */
    fun pasarelaAbierta() {
        _estado.value = _estado.value.copy(abrirPasarela = null)
    }

    /** No hubo navegador para abrirla: se dice, y el pago queda sin cobrar. */
    fun pasarelaNoSeAbrio() {
        _estado.value = _estado.value.copy(
            pagoEnCurso = null,
            errorCuenta = "No pudimos abrir el navegador para pagar. Inténtalo de nuevo.",
        )
    }

    /**
     * Al volver a la app con un pago en curso: se pregunta unas veces si ya se
     * acreditó (el webhook puede tardar), igual que la web. Sin esto el cargo
     * seguía «pendiente» y con el botón de pagar activo.
     */
    fun alVolver() {
        val antes = _estado.value
        val pagoId = antes.pagoEnCurso
        val tenant = antes.sesion?.tenantId
        val token = antes.sesion?.token
        if (pagoId == null || tenant == null) {
            if (antes.pestana == Pestana.PAGOS) cargarCuenta()
            // El alumno vuelve a la app: «vence hoy» de ayer ya no vale.
            else if (antes.sesion?.rol == "ALUMNO" && !antes.entregando) cargarClases()
            else if (antes.sesion?.rol == "DOCENTE" && !antes.marcando) cargarJornada()
            return
        }
        _estado.value = antes.copy(pagoEnCurso = null, resultadoPago = ResultadoPago.CONFIRMANDO)
        viewModelScope.launch {
            var resultado = ResultadoPago.SIN_COBRO
            for (i in 0 until 6) {
                val e = runCatching { fuente.estadoDePago(tenant, pagoId) }.getOrNull()
                if (e == "PAGADO") { resultado = ResultadoPago.PAGADO; break }
                if (e == "CANCELADO" || e == "FALLIDO") { resultado = ResultadoPago.SIN_COBRO; break }
                if (e == "PENDIENTE") resultado = ResultadoPago.EN_PROCESO
                delay(2_500)
            }
            siSigue(token) { it.copy(resultadoPago = resultado) }
            cargarCuenta()
        }
    }

    fun cargarClases() {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId
        if (tenant == null) {
            _estado.value = antes.copy(errorClases = "Tu cuenta no está asociada a ningún colegio. Habla con la dirección.")
            return
        }
        val token = antes.sesion.token
        _estado.value = antes.copy(cargandoClases = true, errorClases = null)
        viewModelScope.launch {
            runCatching { fuente.clasesDelAlumno(tenant) }
                .onSuccess { c -> siSigue(token) { it.copy(clases = c, cargandoClases = false) } }
                .onFailure { err ->
                    siSigue(token) {
                        it.copy(
                            cargandoClases = false,
                            errorClases = MensajeDelServidor.de(err, "No pudimos traer tus tareas. Revisa tu conexión."),
                        )
                    }
                }
        }
    }

    /** Manda el intento. Bloquea el doble toque; el recibo es la prueba de qué y cuándo. */
    fun entregar(tareaId: String, archivos: List<ArchivoParaSubir>, texto: String?) {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        if (antes.entregando) return
        if (antes.entregaAbierta != tareaId) return
        _estado.value = antes.copy(entregando = true, errorEntrega = null, recibo = null)
        viewModelScope.launch {
            runCatching { fuente.entregar(tenant, tareaId, archivos, texto) }
                .onSuccess { r ->
                    siSigue(token) { it.copy(entregando = false, recibo = r) }
                    // La lista se pone al día ya: la tarea entregada deja de ofrecer «Entregar».
                    cargarClases()
                }
                .onFailure { err ->
                    // Sin respuesta (señal, tiempo) no se sabe si llegó: se revisa la
                    // lista antes de ofrecer reintentar, para no duplicar el intento.
                    val sinRespuesta = MensajeDelServidor.estado(err) == null
                    siSigue(token) {
                        it.copy(
                            entregando = false,
                            errorEntrega = if (sinRespuesta)
                                "Se cortó la conexión y no sabemos si llegó. Revisa la lista antes de volver a entregar."
                            else MensajeDelServidor.de(err, "No se pudo entregar. Inténtalo de nuevo."),
                        )
                    }
                    if (sinRespuesta) cargarClases()
                }
        }
    }

    fun cargarJornada() {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId
        if (tenant == null) {
            _estado.value = antes.copy(errorJornada = "Tu cuenta no está asociada a ningún colegio. Habla con la dirección.")
            return
        }
        val token = antes.sesion.token
        _estado.value = antes.copy(cargandoJornada = true, errorJornada = null)
        viewModelScope.launch {
            runCatching { fuente.jornadaDelMaestro(tenant, ahora()) }
                .onSuccess { j -> siSigue(token) { it.copy(jornada = j, cargandoJornada = false) } }
                .onFailure { err ->
                    siSigue(token) {
                        it.copy(
                            cargandoJornada = false,
                            errorJornada = MensajeDelServidor.de(err, "No pudimos traer tus grupos. Revisa tu conexión."),
                        )
                    }
                }
        }
    }

    /** Marca presentes a mano. Idempotente en el servidor; aquí se evita el doble toque. */
    fun marcarPresentes(alumnoIds: List<String>, motivo: String) {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        val fecha = antes.jornada?.fecha ?: return
        if (antes.marcando || alumnoIds.isEmpty() || !PaseDeLista.motivoValido(motivo)) return
        _estado.value = antes.copy(marcando = true, avisoPase = null)
        viewModelScope.launch {
            runCatching { fuente.marcarPresentes(tenant, fecha, alumnoIds, motivo) }
                .onSuccess { (creados, yaTenian) ->
                    siSigue(token) {
                        it.copy(
                            marcando = false,
                            avisoPase = PaseDeLista.textoResultado(creados, yaTenian),
                            avisoPaseError = false,
                        )
                    }
                    if (_estado.value.sesion?.token == token) cargarJornada()
                }
                .onFailure { err ->
                    // Con o sin respuesta, la lista se pone al día antes de reintentar.
                    if (_estado.value.sesion?.token == token) cargarJornada()
                    siSigue(token) {
                        it.copy(
                            marcando = false,
                            avisoPaseError = true,
                            avisoPase = if (MensajeDelServidor.estado(err) == null)
                                "Se cortó la conexión. Revisa la lista: puede que sí se hayan marcado."
                            else MensajeDelServidor.de(err, "No se pudo marcar. Revisa la lista e inténtalo de nuevo."),
                        )
                    }
                }
        }
    }

    fun cerrarAvisoPase() {
        _estado.value = _estado.value.copy(avisoPase = null)
    }

    fun abrirEntrega(tareaId: String) {
        if (_estado.value.entregando) return
        _estado.value = _estado.value.copy(entregaAbierta = tareaId, recibo = null, errorEntrega = null)
    }

    /** Se cierra el diálogo de entrega (nunca a medio envío). */
    fun cerrarEntrega() {
        if (_estado.value.entregando) return
        _estado.value = _estado.value.copy(entregaAbierta = null, recibo = null, errorEntrega = null)
    }

    fun cargarHorario() {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        val mio = antes.sesion.rol == "DOCENTE"
        _estado.value = antes.copy(cargandoHorario = true, errorHorario = null)
        viewModelScope.launch {
            runCatching { fuente.horario(tenant, mio) }
                .onSuccess { h -> siSigue(token) { it.copy(horario = h, cargandoHorario = false) } }
                .onFailure { err ->
                    val m = MensajeDelServidor.de(err, "No pudimos traer el horario. Revisa tu conexión.")
                    siSigue(token) { it.copy(cargandoHorario = false, errorHorario = m) }
                }
        }
    }

    fun abrirReportes() {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        _estado.value = antes.copy(reportesAbiertos = true, cargandoReportes = true, errorReportes = null)
        viewModelScope.launch {
            runCatching { fuente.reportes(tenant) }
                .onSuccess { r -> siSigue(token) { it.copy(reportes = r, cargandoReportes = false) } }
                .onFailure { err ->
                    val m = MensajeDelServidor.de(err, "No pudimos traer los reportes. Revisa tu conexión.")
                    siSigue(token) { it.copy(cargandoReportes = false, errorReportes = m) }
                }
        }
    }

    fun cerrarReportes() {
        _estado.value = _estado.value.copy(reportesAbiertos = false)
    }

    /** «Estoy enterado». Doble toque: el servidor deja la primera constancia y no la pisa. */
    fun marcarEnterado(id: String) {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        viewModelScope.launch {
            runCatching { fuente.enterado(tenant, id) }
                .onSuccess {
                    siSigue(token) { e -> e.copy(reportes = e.reportes?.map { if (it.id == id) it.copy(enterado = true) else it }) }
                }
                .onFailure { err ->
                    val m = MensajeDelServidor.de(err, "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.")
                    siSigue(token) { it.copy(errorReportes = m) }
                }
        }
    }

    fun abrirFicha(alumnoId: String) {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        _estado.value = antes.copy(fichaAbierta = alumnoId, ficha = null, cargandoFicha = true, errorFicha = null)
        viewModelScope.launch {
            runCatching { fuente.fichaMedica(tenant, alumnoId) }
                .onSuccess { f ->
                    siSigue(token) { e -> if (e.fichaAbierta == alumnoId) e.copy(ficha = f, cargandoFicha = false) else e }
                }
                .onFailure { err ->
                    val mensaje = MensajeDelServidor.de(err, "No pudimos traer la ficha médica. Revisa tu conexión.")
                    siSigue(token) { e -> if (e.fichaAbierta == alumnoId) e.copy(cargandoFicha = false, errorFicha = mensaje) else e }
                }
        }
    }

    fun cerrarFicha() {
        _estado.value = _estado.value.copy(fichaAbierta = null, ficha = null, cargandoFicha = false, errorFicha = null)
    }

    fun cerrarResultado() {
        _estado.value = _estado.value.copy(resultadoPago = null)
    }

    fun salir() {
        almacen.borrar()
        _estado.value = EstadoPortal()
    }

    /** Lo que llama el aviso global cuando el servidor contesta 401. */
    fun sesionExpirada() {
        almacen.borrar()
        _estado.value = EstadoPortal(error = "Tu sesión terminó. Vuelve a entrar.")
    }

    class Fabrica(
        private val fuente: FuenteDelPortal,
        private val almacen: AlmacenSesion,
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T =
            ModeloPortal(fuente, almacen) as T
    }
}
