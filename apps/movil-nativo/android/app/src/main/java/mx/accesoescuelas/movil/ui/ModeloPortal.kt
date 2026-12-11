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
import mx.accesoescuelas.movil.datos.FuenteDelPortal
import mx.accesoescuelas.movil.datos.Fallos
import mx.accesoescuelas.movil.datos.ResultadoDeEntrada
import mx.accesoescuelas.movil.dominio.SegundoPaso
import mx.accesoescuelas.movil.dominio.AcumuladoDelHijo
import mx.accesoescuelas.movil.dominio.JornadaDelMaestro
import mx.accesoescuelas.movil.datos.MensajeDelServidor
import mx.accesoescuelas.movil.datos.Sesion
import mx.accesoescuelas.movil.dominio.Colegiaturas
import mx.accesoescuelas.movil.dominio.CuentaDeLaFamilia
import java.time.Instant

/**
 * Las pestañas de la barra de abajo. QuillSlate «solo accesos» (11-12-2026): «Hoy» (la familia: sus hijos; el maestro:
 * sus grupos; el alumno: su inicio) y «Pagos». Lo académico salió con la API.
 */
enum class Pestana { HOY, PAGOS }

/** Lo que hay en pantalla en cada momento. */
data class EstadoPortal(
    val sesion: Sesion? = null,
    val cargando: Boolean = false,
    /** Desafío del segundo paso: con él la entrada pide el código de la aplicación en vez de la contraseña. */
    val desafio: String? = null,
    /** Cuándo llegó el desafío: a los 5 minutos el servidor ya no lo acepta. */
    val desafioEn: Instant? = null,
    /** «¿Olvidaste tu contraseña?»: la entrada pide el correo para mandar el enlace. */
    val recuperando: Boolean = false,
    /** Ya se pidió el enlace: se dice que revise su correo (exista o no la cuenta, el servidor contesta igual). */
    val enlaceEnviado: Boolean = false,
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
    /** El alumno de un nivel donde paga la familia (403): no se le enseña la pestaña de Pagos. */
    val pagosNoAplican: Boolean = false,
    /** Cargos marcados para pagar. */
    val elegidos: Set<String> = emptySet(),
    val pagando: Boolean = false,
    /** Dirección de la pasarela que la pantalla debe abrir una vez. */
    val abrirPasarela: String? = null,
    /** Pago abierto en la pasarela: al volver se pregunta cómo quedó. */
    val pagoEnCurso: String? = null,
    val resultadoPago: ResultadoPago? = null,
    /** La portada de la familia: los días sin entrada del periodo de cada hijo. `null` = todavía no llega. */
    val acumulados: Map<String, AcumuladoDelHijo>? = null,
    /** La jornada del maestro. `null` = todavía no se pide. */
    val jornada: JornadaDelMaestro? = null,
    val cargandoJornada: Boolean = false,
    val errorJornada: String? = null,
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
                .onSuccess { r ->
                    when (r) {
                        is ResultadoDeEntrada.Entro -> {
                            _estado.value = _estado.value.copy(sesion = r.sesion, cargando = false)
                            refrescar()
                        }
                        is ResultadoDeEntrada.PideCodigo -> _estado.value = _estado.value.copy(
                            cargando = false,
                            desafio = r.desafio,
                            desafioEn = ahora(),
                        )
                        ResultadoDeEntrada.ActivarEnLaWeb -> _estado.value = _estado.value.copy(
                            cargando = false,
                            error = ACTIVAR_DOS_PASOS_EN_LA_WEB,
                        )
                    }
                }
                .onFailure {
                    // El servidor devuelve el mismo error para «no existe» y
                    // «contraseña mala», a propósito, para no delatar qué
                    // correos están dados de alta. La pantalla no lo mejora;
                    // sí distingue «no hay señal» y «demasiados intentos».
                    _estado.value = _estado.value.copy(
                        cargando = false,
                        error = textoDeFalloDeEntrada(it, "No pudimos entrar. Revisa tu correo y tu contraseña."),
                    )
                }
        }
    }

    /**
     * Segundo paso: el código de 6 números de la aplicación o, con `esRespaldo`, un código de respaldo. Si el desafío
     * ya venció no se gasta un intento: se vuelve a pedir la contraseña.
     */
    fun verificarCodigo(codigo: String, esRespaldo: Boolean) {
        val estado = _estado.value
        val desafio = estado.desafio ?: return
        if (estado.cargando) return
        val enviar = if (esRespaldo) SegundoPaso.formaDeRespaldo(codigo) else SegundoPaso.soloSeisNumeros(codigo)
        val completo = if (esRespaldo) SegundoPaso.respaldoCompleto(enviar) else SegundoPaso.codigoCompleto(enviar)
        if (!completo) {
            _estado.value = estado.copy(
                error = if (esRespaldo) "Escribe las 10 letras y números del código de respaldo." else "Escribe los 6 números de tu aplicación.",
            )
            return
        }
        if (estado.desafioEn != null && SegundoPaso.desafioVencido(estado.desafioEn, ahora())) {
            _estado.value = estado.copy(desafio = null, desafioEn = null, error = DESAFIO_VENCIDO)
            return
        }
        _estado.value = estado.copy(cargando = true, error = null)
        segundoPaso = viewModelScope.launch {
            runCatching { fuente.segundoPaso(desafio, enviar, esRespaldo) }
                .onSuccess { s ->
                    // Si mientras tanto tocó «Volver a la contraseña», no se entra por detrás.
                    if (_estado.value.desafio != desafio) return@onSuccess
                    _estado.value = _estado.value.copy(sesion = s, cargando = false, desafio = null, desafioEn = null)
                    refrescar()
                }
                .onFailure { e ->
                    if (e is kotlinx.coroutines.CancellationException || _estado.value.desafio != desafio) return@onFailure
                    val f = SegundoPaso.fallo(
                        codigoHttp = MensajeDelServidor.estado(e),
                        mensajeDelServidor = MensajeDelServidor.de(e, ""),
                        conRespaldo = esRespaldo,
                        sinSenal = e is java.io.IOException,
                    )
                    _estado.value = _estado.value.copy(
                        cargando = false,
                        desafio = if (f.volverALaContrasena) null else _estado.value.desafio,
                        desafioEn = if (f.volverALaContrasena) null else _estado.value.desafioEn,
                        error = f.texto,
                    )
                }
        }
    }

    private var segundoPaso: kotlinx.coroutines.Job? = null

    /** «Volver a la contraseña» desde el segundo paso; si había una comprobación en camino, se cancela. */
    fun cancelarSegundoPaso() {
        segundoPaso?.cancel()
        segundoPaso = null
        _estado.value = _estado.value.copy(desafio = null, desafioEn = null, error = null, cargando = false)
    }

    /** Al cambiar entre el código de la aplicación y el de respaldo, el error del otro modo ya no aplica. */
    fun limpiarError() {
        _estado.value = _estado.value.copy(error = null)
    }

    fun abrirRecuperacion(abrir: Boolean) {
        _estado.value = _estado.value.copy(recuperando = abrir, enlaceEnviado = false, error = null)
    }

    /** Pide el enlace para crear una contraseña nueva. El enlace abre la página del colegio, en el teléfono o la computadora. */
    fun recuperar(correo: String) {
        val limpio = correo.trim()
        if (!limpio.contains('@')) {
            _estado.value = _estado.value.copy(error = "Escribe el correo con el que entras.")
            return
        }
        if (_estado.value.cargando) return
        _estado.value = _estado.value.copy(cargando = true, error = null)
        viewModelScope.launch {
            runCatching { fuente.recuperar(limpio) }
                .onSuccess { _estado.value = _estado.value.copy(cargando = false, enlaceEnviado = true) }
                .onFailure {
                    _estado.value = _estado.value.copy(
                        cargando = false,
                        error = textoDeFalloDeEntrada(it, "No pudimos mandar el enlace. Inténtalo de nuevo."),
                    )
                }
        }
    }

    fun refrescar() {
        val s = _estado.value.sesion ?: return
        if (s.rol == "ALUMNO") {
            // Lo único que el alumno tiene en la API es su estado de cuenta (si su nivel paga).
            cargarCuenta()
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
                    cargarComplementosDeLaFamilia(tenant)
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

    /** Los días sin entrada de cada hijo y lo que se debe: la portada «Hoy». Cada parte falla sola. */
    private fun cargarComplementosDeLaFamilia(tenant: String) {
        val token = _estado.value.sesion?.token
        cargarCuenta()
        viewModelScope.launch {
            runCatching { fuente.acumuladoDeLosHijos(tenant) }
                .onSuccess { r -> siSigue(token) { it.copy(acumulados = r) } }
        }
    }

    fun irA(p: Pestana) {
        _estado.value = _estado.value.copy(pestana = p)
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
                            pagosNoAplican = false,
                            // La primera vez se marca lo vencido; después se respeta
                            // lo que la familia eligió, menos lo que ya no está.
                            elegidos = if (e.cuenta == null) Colegiaturas.seleccionInicial(c)
                            else Colegiaturas.depurar(c, e.elegidos),
                        )
                    }
                }
                .onFailure { err ->
                    // Al alumno de un nivel donde paga la familia la pestaña ni se le enseña: antes veía
                    // «Pagos» con un mensaje en rojo y «Reintentar», como si algo hubiera fallado.
                    if (_estado.value.sesion?.rol == "ALUMNO" && MensajeDelServidor.estado(err) == 403) {
                        siSigue(token) {
                            it.copy(
                                cargandoCuenta = false,
                                errorCuenta = null,
                                pagosNoAplican = true,
                                // Si estaba en Pagos vuelve a Hoy.
                                pestana = if (it.pestana == Pestana.PAGOS) Pestana.HOY else it.pestana,
                            )
                        }
                        return@onFailure
                    }
                    val mensaje = MensajeDelServidor.de(err, "No pudimos traer tu estado de cuenta. Revisa tu conexión.")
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
            else if (antes.sesion?.rol == "DOCENTE") cargarJornada()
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

    fun cerrarResultado() {
        _estado.value = _estado.value.copy(resultadoPago = null)
    }

    fun salir() {
        almacen.borrar()
        _estado.value = EstadoPortal()
    }

    /** 403 `DOS_PASOS_REQUERIDO` con una sesión guardada: se cierra y se dice qué hacer. */
    fun sesionPideDosPasos() {
        // Un 403 tardío de una petición de la sesión anterior no borra una sesión nueva ni pisa el aviso del login.
        if (_estado.value.sesion == null) return
        almacen.borrar()
        _estado.value = EstadoPortal(error = ACTIVAR_DOS_PASOS_EN_LA_WEB)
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

/**
 * El alta de la verificación (leer el QR con otra app y confirmar) se hace una vez en la web: en el mismo teléfono
 * habría que escanear la pantalla que se está mirando.
 */
internal const val ACTIVAR_DOS_PASOS_EN_LA_WEB =
    "Tu colegio pide la verificación en dos pasos para tu cuenta. Actívala una vez desde una computadora, en la " +
        "página del colegio, y luego vuelve a entrar aquí."

private const val DESAFIO_VENCIDO = "Pasaron más de 5 minutos. Vuelve a escribir tu contraseña."

/**
 * El texto de un fallo al entrar, al canjear el código o al pedir el enlace: sin señal, demasiados intentos (429, el
 * servidor limita por minuto) o lo que el servidor ya redactó; si no hay nada, el respaldo.
 */
internal fun textoDeFalloDeEntrada(e: Throwable, respaldo: String): String = when {
    e is java.io.IOException -> Fallos.SIN_SENAL
    // Ni sesión ni desafío: un servidor más nuevo que esta versión de la app (`RespuestaAcceso.aResultado`).
    e is IllegalStateException -> "Esta versión de la app no entendió la respuesta del colegio. Actualízala desde la tienda."
    MensajeDelServidor.estado(e) == 429 -> "Demasiados intentos. Espera un minuto y vuelve a intentarlo."
    MensajeDelServidor.estado(e) == 401 && respaldo.startsWith("No pudimos entrar") -> respaldo
    else -> MensajeDelServidor.de(e, respaldo)
}
