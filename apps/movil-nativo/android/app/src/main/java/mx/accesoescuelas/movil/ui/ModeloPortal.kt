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
import mx.accesoescuelas.movil.datos.ArchivoPorSubir
import mx.accesoescuelas.movil.datos.Carga
import mx.accesoescuelas.movil.datos.DiaDeLaFamilia
import mx.accesoescuelas.movil.datos.FuenteDelPortal
import mx.accesoescuelas.movil.datos.Fallos
import mx.accesoescuelas.movil.datos.ResultadoDeEntrada
import mx.accesoescuelas.movil.dominio.SegundoPaso
import mx.accesoescuelas.movil.dominio.AcumuladoDelHijo
import mx.accesoescuelas.movil.dominio.JornadaDelMaestro
import mx.accesoescuelas.movil.dominio.PaseDeLista
import mx.accesoescuelas.movil.datos.MensajeDelServidor
import mx.accesoescuelas.movil.datos.Sesion
import mx.accesoescuelas.movil.datos.fallo
import mx.accesoescuelas.movil.datos.llego
import mx.accesoescuelas.movil.datos.pidiendo
import mx.accesoescuelas.movil.dominio.AvisoDelPortal
import mx.accesoescuelas.movil.dominio.AvisosDeAcceso
import mx.accesoescuelas.movil.dominio.BorradorDeAusencia
import mx.accesoescuelas.movil.dominio.Colegiaturas
import mx.accesoescuelas.movil.dominio.CuentaDeLaFamilia
import mx.accesoescuelas.movil.dominio.CuotaDeAcceso
import mx.accesoescuelas.movil.dominio.FechasLegibles
import mx.accesoescuelas.movil.dominio.Justificante
import mx.accesoescuelas.movil.dominio.MarcajeDelDia
import mx.accesoescuelas.movil.dominio.NuevaAusencia
import mx.accesoescuelas.movil.dominio.PreferenciaDeAviso
import mx.accesoescuelas.movil.dominio.Preferencias
import mx.accesoescuelas.movil.dominio.Privacidad
import mx.accesoescuelas.movil.dominio.PrivacidadDeLaFamilia
import mx.accesoescuelas.movil.dominio.RelojEscolar
import mx.accesoescuelas.movil.notificaciones.TelefonoDeAvisos
import java.time.Instant

/**
 * Las pestañas de la barra de abajo. QuillSlate «solo accesos» (11-12-2026): «Hoy» (la familia: sus hijos; el maestro:
 * sus grupos; el alumno: su inicio) y «Pagos». Lo académico salió con la API. La familia suma «Avisos» (quién entró y
 * quién salió) y «Más» (justificantes, privacidad y canales de aviso); cada una solo se ve si el servidor se la da.
 */
enum class Pestana { HOY, AVISOS, PAGOS, MAS }

/**
 * Las pantallas que se abren encima de una pestaña, con flecha de regreso y sin barra de abajo. Una pila: «atrás»
 * saca la de arriba, y con la pila vacía se ve la pestaña.
 */
sealed interface Ruta {
    /** Los pasos por la puerta de un hijo en un día de calendario del colegio («YYYY-MM-DD»). */
    data class DiaDelHijo(val alumnoId: String, val fecha: String) : Ruta
    data object Justificantes : Ruta
    data class NuevoJustificante(val alumnoId: String?) : Ruta
    data object Privacidad : Ruta
    data object Canales : Ruta
}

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
    /** Lo mismo para una cuota de acceso: su cargo. Nunca los dos a la vez. */
    val cuotaEnCurso: String? = null,
    val resultadoPago: ResultadoPago? = null,
    /** La portada de la familia: los días sin entrada del periodo de cada hijo. `null` = todavía no llega. */
    val acumulados: Map<String, AcumuladoDelHijo>? = null,
    /** La jornada del maestro. `null` = todavía no se pide. */
    val jornada: JornadaDelMaestro? = null,
    val cargandoJornada: Boolean = false,
    val errorJornada: String? = null,
    /** Lo que se abrió encima de la pestaña. Vacía = se ve la pestaña. */
    val ruta: List<Ruta> = emptyList(),
    /** Todas las notificaciones del tutor (la app enseña solo las de acceso: `AvisosDeAcceso`). */
    val avisos: Carga<List<AvisoDelPortal>> = Carga(),
    val preferencias: Carga<List<PreferenciaDeAviso>> = Carga(),
    val justificantes: Carga<List<Justificante>> = Carga(),
    val privacidad: Carga<PrivacidadDeLaFamilia> = Carga(),
    /** Los pasos del día que se está viendo (`Ruta.DiaDelHijo`), de todos los hijos: la pantalla filtra. */
    val diaAbierto: Carga<List<MarcajeDelDia>> = Carga(),
    /** Lo que está en vuelo, para que un doble toque no mande dos veces: «leer:id», «quitar:id», «comprobante:id», «canal:TIPO», «rostro:alumnoId». */
    val ocupados: Set<String> = emptySet(),
    val enviandoAusencia: Boolean = false,
    /** El error del formulario de aviso de ausencia, ya redactado. */
    val errorDeAusencia: String? = null,
    /** Lo que se dice arriba de la lista de justificantes después de avisar. */
    val ausenciaEnviada: String? = null,
    /** Un fallo de una acción suelta (quitar, retirar, guardar un canal…), ya redactado. */
    val errorDeAccion: String? = null,
    /** Lo que se le dice al maestro tras marcar presente a mano («Ana quedó presente. Se avisó a su familia.»). */
    val presenteMarcado: String? = null,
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
    private val telefono: TelefonoDeAvisos,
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
        // Avisos, justificantes y privacidad: cada uno falla solo, y un 403 esconde SU entrada, no las demás.
        cargarAvisos()
        cargarJustificantes()
        cargarPrivacidad()
        cargarPreferencias()
        viewModelScope.launch {
            runCatching { fuente.acumuladoDeLosHijos(tenant) }
                .onSuccess { r -> siSigue(token) { it.copy(acumulados = r) } }
        }
    }

    fun irA(p: Pestana) {
        _estado.value = _estado.value.copy(pestana = p, ruta = emptyList(), errorDeAccion = null)
        // Siempre se recarga al entrar: la cuenta de ayer trae recargos viejos y
        // el botón diría un monto distinto al que cobra la pasarela. Lo anterior
        // se queda a la vista mientras llega lo nuevo.
        if (p == Pestana.PAGOS) cargarCuenta()
        if (p == Pestana.AVISOS) cargarAvisos()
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
                            it.copy(pagando = false, abrirPasarela = inicio.url, pagoEnCurso = inicio.pagoId, cuotaEnCurso = null)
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

    /** La cuota de acceso de un hijo: un cargo, un cobro. Va a la cuenta de la plataforma, no a la del colegio. */
    fun pagarCuota(cargoId: String, medio: String) {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        val cuota = antes.cuenta?.let { CuotaDeAcceso.buscar(it, cargoId) } ?: return
        if (antes.pagando) return // doble toque
        Colegiaturas.impedimento(medio, cuota.totalCentavos, 1)?.let {
            _estado.value = antes.copy(errorCuenta = it)
            return
        }
        _estado.value = antes.copy(pagando = true, errorCuenta = null, resultadoPago = null)
        viewModelScope.launch {
            runCatching { fuente.pagarCuota(tenant, cargoId, medio) }
                .onSuccess { url ->
                    siSigue(token) {
                        if (!Colegiaturas.esPasarelaValida(url)) {
                            it.copy(pagando = false, errorCuenta = "La dirección de pago no es de una pasarela conocida. No se abrió.")
                        } else {
                            it.copy(pagando = false, abrirPasarela = url, pagoEnCurso = null, cuotaEnCurso = cargoId)
                        }
                    }
                }
                .onFailure { err ->
                    siSigue(token) {
                        it.copy(
                            pagando = false,
                            errorCuenta = MensajeDelServidor.de(err, "No se pudo iniciar el pago. Actualiza e inténtalo de nuevo."),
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
            cuotaEnCurso = null,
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
        val cuotaId = antes.cuotaEnCurso
        val tenant = antes.sesion?.tenantId
        val token = antes.sesion?.token
        if ((pagoId == null && cuotaId == null) || tenant == null) {
            if (antes.pestana == Pestana.PAGOS) cargarCuenta()
            else if (antes.sesion?.rol == "DOCENTE") cargarJornada()
            // La campana: quien vuelve a la app quiere saber si su hijo ya entró.
            else if (antes.sesion?.rol == "TUTOR" && antes.dia != null) cargarAvisos()
            return
        }
        _estado.value = antes.copy(pagoEnCurso = null, cuotaEnCurso = null, resultadoPago = ResultadoPago.CONFIRMANDO)
        viewModelScope.launch {
            var resultado = ResultadoPago.SIN_COBRO
            for (i in 0 until 6) {
                val e = runCatching {
                    if (cuotaId != null) fuente.estadoDeCuota(tenant, cuotaId) else fuente.estadoDePago(tenant, pagoId!!)
                }.getOrNull()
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

    /**
     * «Marcar presente» (pase de lista a mano): el maestro ya confirmó y escribió el motivo. Una sola petición por
     * alumno aunque se toque dos veces (`ocupados`), y al terminar —bien o mal— se vuelve a leer la jornada para que la
     * lista diga lo que el servidor tiene, sin que el maestro recargue.
     */
    fun marcarPresente(alumnoId: String, nombre: String, motivo: String) {
        if (!PaseDeLista.motivoValido(motivo)) return
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        val clave = "presente:$alumnoId"
        if (clave in antes.ocupados) return // doble toque
        _estado.value = antes.copy(ocupados = antes.ocupados + clave, errorDeAccion = null, presenteMarcado = null)
        viewModelScope.launch {
            var texto: String? = null
            val fallo = try {
                texto = PaseDeLista.textoDeResultado(nombre, fuente.marcarPresente(tenant, alumnoId, motivo.trim()))
                null
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                Fallos.de(e, "No pudimos marcarlo presente. Inténtalo de nuevo.").mensaje
            }
            siSigue(token) { it.copy(ocupados = it.ocupados - clave, errorDeAccion = fallo, presenteMarcado = texto) }
            cargarJornada()
        }
    }

    fun cerrarAvisoDelPase() {
        _estado.value = _estado.value.copy(presenteMarcado = null, errorDeAccion = null)
    }

    /* ══════════════════════════════════════════════════════════════════════════
       AVISOS, JUSTIFICANTES Y PRIVACIDAD (solo la familia)

       Cada pieza se pide sola y falla sola. Un 403 en una de ellas deja su `Carga` en `noDisponible`: la
       entrada desaparece (nunca una tarjeta de «no tienes permiso») y las demás siguen como si nada.
       ══════════════════════════════════════════════════════════════════════════ */

    /**
     * Pide algo al servidor y lo deja en su `Carga`. Si ya hay una petición igual en vuelo no manda otra: un doble
     * toque o dos eventos seguidos no duplican la consulta.
     */
    private fun <T> traer(
        campo: (EstadoPortal) -> Carga<T>,
        poner: (EstadoPortal, Carga<T>) -> EstadoPortal,
        respaldo: String,
        pedir: suspend (String) -> T,
    ) {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        if (campo(antes).cargando) return
        _estado.value = poner(antes, campo(antes).pidiendo())
        viewModelScope.launch {
            try {
                val r = pedir(tenant)
                siSigue(token) { poner(it, campo(it).llego(r)) }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                siSigue(token) { poner(it, campo(it).fallo(e, respaldo)) }
            }
        }
    }

    fun cargarAvisos() = traer(
        { it.avisos }, { e, c -> e.copy(avisos = c) }, "No pudimos traer tus avisos. Revisa tu conexión.",
    ) { fuente.avisos(it) }

    fun cargarJustificantes() = traer(
        { it.justificantes }, { e, c -> e.copy(justificantes = c) }, "No pudimos traer tus justificantes. Revisa tu conexión.",
    ) { fuente.justificantes(it) }

    fun cargarPrivacidad() = traer(
        { it.privacidad }, { e, c -> e.copy(privacidad = c) }, "No pudimos traer tus permisos. Revisa tu conexión.",
    ) { fuente.privacidad(it) }

    fun cargarPreferencias() = traer(
        { it.preferencias }, { e, c -> e.copy(preferencias = c) }, "No pudimos traer tus canales de aviso. Revisa tu conexión.",
    ) { fuente.preferenciasDeAviso(it) }

    /** Abre una pantalla encima de la pestaña. Abrir dos veces la misma seguida (doble toque) no la apila dos veces. */
    fun abrir(ruta: Ruta) {
        val e = _estado.value
        if (e.ruta.lastOrNull() == ruta) return
        _estado.value = e.copy(ruta = e.ruta + ruta, errorDeAccion = null, errorDeAusencia = null)
        when (ruta) {
            is Ruta.DiaDelHijo -> cargarDia(ruta)
            Ruta.Justificantes -> cargarJustificantes()
            Ruta.Privacidad -> cargarPrivacidad()
            Ruta.Canales -> cargarPreferencias()
            is Ruta.NuevoJustificante -> Unit
        }
    }

    /** Atrás: saca la pantalla de arriba. */
    fun volver() {
        val e = _estado.value
        if (e.ruta.isEmpty()) return
        val saliendo = e.ruta.last()
        _estado.value = e.copy(
            ruta = e.ruta.dropLast(1),
            errorDeAccion = null,
            errorDeAusencia = null,
            ausenciaEnviada = if (saliendo == Ruta.Justificantes) null else e.ausenciaEnviada,
        )
    }

    fun cerrarAvisoDeAusencia() {
        _estado.value = _estado.value.copy(ausenciaEnviada = null)
    }

    fun cerrarErrorDeAccion() {
        _estado.value = _estado.value.copy(errorDeAccion = null)
    }

    /** El día de un hijo: sus pasos por la puerta. Hoy se enseña al instante con lo que ya se trajo y se refresca por debajo. */
    private fun cargarDia(r: Ruta.DiaDelHijo) {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        val hoy = antes.dia?.let { RelojEscolar.fechaEscolarDeHoy(it.zona, ahora()) }
        val sembrado = if (r.fecha == hoy) antes.dia?.hijos?.firstOrNull { it.alumnoId == r.alumnoId }?.marcajes else null
        _estado.value = antes.copy(diaAbierto = Carga(datos = sembrado, cargando = true))
        viewModelScope.launch {
            try {
                val pasos = fuente.pasosDelDia(tenant, r.fecha)
                siSigue(token) { if (it.ruta.lastOrNull() == r) it.copy(diaAbierto = Carga(datos = pasos)) else it }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                siSigue(token) {
                    if (it.ruta.lastOrNull() == r) {
                        it.copy(diaAbierto = it.diaAbierto.fallo(e, "No pudimos traer los pasos de ese día. Revisa tu conexión."))
                    } else it
                }
            }
        }
    }

    /**
     * Cambia el día que se está viendo sin apilar otra pantalla: la flecha de «ayer» y «mañana». Reemplaza la ruta de
     * arriba; «atrás» sigue sacando de un solo golpe la pantalla del hijo.
     */
    fun cambiarDia(fecha: String) {
        val e = _estado.value
        val actual = e.ruta.lastOrNull() as? Ruta.DiaDelHijo ?: return
        if (actual.fecha == fecha) return
        val nueva = actual.copy(fecha = fecha)
        _estado.value = e.copy(ruta = e.ruta.dropLast(1) + nueva)
        cargarDia(nueva)
    }

    fun reintentarDia() {
        (_estado.value.ruta.lastOrNull() as? Ruta.DiaDelHijo)?.let { cargarDia(it) }
    }

    /** Marca un aviso como leído: se ve leído al instante y, si el servidor no lo pudo guardar, vuelve a verse sin leer. */
    fun marcarLeido(id: String) {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        val lista = antes.avisos.datos ?: return
        val clave = "leer:$id"
        if (clave in antes.ocupados || lista.none { it.id == id && it.leidaEn == null }) return
        _estado.value = antes.copy(
            avisos = antes.avisos.copy(datos = AvisosDeAcceso.conLeido(lista, id, ahora().toString())),
            ocupados = antes.ocupados + clave,
        )
        viewModelScope.launch {
            val ok = runCatching { fuente.marcarAvisoLeido(tenant, id) }.isSuccess
            siSigue(token) { e ->
                e.copy(
                    ocupados = e.ocupados - clave,
                    avisos = if (ok) e.avisos else e.avisos.copy(datos = e.avisos.datos?.let { AvisosDeAcceso.conSinLeer(it, id) }),
                )
            }
        }
    }

    /**
     * Avisa que un hijo no vendrá y, si se eligió un comprobante, lo sube. El justificante nace por revisar. Si el
     * comprobante falla, el justificante YA existe: se dice y se puede agregar el archivo después desde la lista.
     */
    fun avisarAusencia(borrador: BorradorDeAusencia, archivo: ArchivoPorSubir?) {
        val antes = _estado.value
        if (antes.enviandoAusencia) return // doble toque
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        NuevaAusencia.falta(borrador)?.let {
            _estado.value = antes.copy(errorDeAusencia = it)
            return
        }
        val alumnoId = borrador.alumnoId ?: return
        val categoria = borrador.categoria ?: return
        val nombre = antes.dia?.hijos?.firstOrNull { it.alumnoId == alumnoId }?.nombre
            ?.let { mx.accesoescuelas.movil.dominio.PortadaDeLaFamilia.nombreDePila(it) }
        _estado.value = antes.copy(enviandoAusencia = true, errorDeAusencia = null)
        viewModelScope.launch {
            val creado = try {
                fuente.avisarAusencia(
                    tenant, alumnoId, borrador.desde, borrador.hasta, categoria, NuevaAusencia.notaParaEnviar(borrador),
                )
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                siSigue(token) {
                    it.copy(
                        enviandoAusencia = false,
                        errorDeAusencia = Fallos.de(e, "No pudimos mandar el aviso. Inténtalo de nuevo.").mensaje,
                    )
                }
                return@launch
            }
            var sinComprobante: String? = null
            if (archivo != null) {
                try {
                    fuente.subirComprobante(tenant, creado.id, archivo)
                } catch (e: kotlinx.coroutines.CancellationException) {
                    throw e
                } catch (e: Exception) {
                    sinComprobante = Fallos.de(e, "No pudimos subir el comprobante.").mensaje
                }
            }
            val rango = FechasLegibles.rango(borrador.desde, borrador.hasta)
            val texto = buildString {
                append("Listo: avisaste que ${nombre ?: "tu hijo"} no irá (").append(rango).append("). El colegio lo revisará.")
                if (sinComprobante != null) append(" El comprobante no se subió: ").append(sinComprobante).append(" Agrégalo desde aquí.")
            }
            siSigue(token) { e ->
                val base = e.ruta.dropLast(1)
                e.copy(
                    enviandoAusencia = false,
                    errorDeAusencia = null,
                    ausenciaEnviada = texto,
                    ruta = if (base.lastOrNull() == Ruta.Justificantes) base else base + Ruta.Justificantes,
                )
            }
            cargarJustificantes()
        }
    }

    /** Agrega (o reemplaza) el comprobante de un justificante que sigue por revisar. */
    fun agregarComprobante(justificanteId: String, archivo: ArchivoPorSubir) {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        val clave = "comprobante:$justificanteId"
        if (clave in antes.ocupados) return
        _estado.value = antes.copy(ocupados = antes.ocupados + clave, errorDeAccion = null)
        viewModelScope.launch {
            val fallo = try {
                fuente.subirComprobante(tenant, justificanteId, archivo)
                null
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                Fallos.de(e, "No pudimos subir el comprobante. Inténtalo de nuevo.").mensaje
            }
            siSigue(token) { it.copy(ocupados = it.ocupados - clave, errorDeAccion = fallo) }
            if (fallo == null) cargarJustificantes()
        }
    }

    /** Quita un justificante por revisar (o rechazado). Uno aprobado lo quita el colegio. */
    fun quitarJustificante(justificanteId: String) {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        val clave = "quitar:$justificanteId"
        if (clave in antes.ocupados) return
        _estado.value = antes.copy(ocupados = antes.ocupados + clave, errorDeAccion = null)
        viewModelScope.launch {
            val fallo = try {
                fuente.quitarJustificante(tenant, justificanteId)
                null
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                Fallos.de(e, "No pudimos quitarlo. Inténtalo de nuevo.").mensaje
            }
            siSigue(token) { e ->
                e.copy(
                    ocupados = e.ocupados - clave,
                    errorDeAccion = fallo,
                    justificantes = if (fallo == null) {
                        e.justificantes.copy(datos = e.justificantes.datos?.filterNot { it.id == justificanteId })
                    } else e.justificantes,
                )
            }
            cargarJustificantes()
        }
    }

    /** Firma el permiso de cara de un hijo (ya confirmado por la persona en el diálogo). */
    fun autorizarRostro(alumnoId: String) = cambiarRostro(alumnoId) { tenant ->
        fuente.autorizarRostro(tenant, alumnoId)
    }

    /** Retira TODOS los permisos de cara vigentes de ese hijo: dejar uno vivo mantendría su cara dada de alta. */
    fun retirarRostro(alumnoId: String) {
        val ids = _estado.value.privacidad.datos?.let { Privacidad.idsPorRetirar(alumnoId, it.permisos) }.orEmpty()
        if (ids.isEmpty()) return
        cambiarRostro(alumnoId) { tenant -> fuente.retirarPermisos(tenant, ids) }
    }

    private fun cambiarRostro(alumnoId: String, accion: suspend (String) -> Unit) {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        val clave = "rostro:$alumnoId"
        if (clave in antes.ocupados) return // doble toque
        _estado.value = antes.copy(ocupados = antes.ocupados + clave, errorDeAccion = null)
        viewModelScope.launch {
            val fallo = try {
                accion(tenant)
                null
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                Fallos.de(e, "No pudimos guardar el cambio. Inténtalo de nuevo.").mensaje
            }
            siSigue(token) { it.copy(ocupados = it.ocupados - clave, errorDeAccion = fallo) }
            // Pase lo que pase se vuelve a leer: tras un fallo a medias, la pantalla dice lo que el servidor tiene.
            cargarPrivacidad()
        }
    }

    /** Enciende o apaga un canal de un tipo de aviso. */
    fun alternarCanal(tipo: String, canal: String, encendido: Boolean) {
        val pref = _estado.value.preferencias.datos?.firstOrNull { it.tipo == tipo } ?: return
        guardarCanales(tipo) { tenant -> fuente.guardarPreferencia(tenant, tipo, Preferencias.alternar(pref, canal, encendido)) }
    }

    /** «No quiero este aviso» (sin ningún canal) o, al volver a encenderlo, los canales por omisión del colegio. */
    fun recibirAviso(tipo: String, recibir: Boolean) {
        guardarCanales(tipo) { tenant ->
            if (recibir) fuente.restablecerPreferencia(tenant, tipo) else fuente.guardarPreferencia(tenant, tipo, emptyList())
        }
    }

    private fun guardarCanales(tipo: String, accion: suspend (String) -> PreferenciaDeAviso) {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        val clave = "canal:$tipo"
        if (clave in antes.ocupados) return
        _estado.value = antes.copy(ocupados = antes.ocupados + clave, errorDeAccion = null)
        viewModelScope.launch {
            try {
                val nueva = accion(tenant)
                siSigue(token) { e ->
                    e.copy(
                        ocupados = e.ocupados - clave,
                        preferencias = e.preferencias.copy(
                            datos = e.preferencias.datos?.map { if (it.tipo == tipo) nueva else it },
                        ),
                    )
                }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                siSigue(token) {
                    it.copy(
                        ocupados = it.ocupados - clave,
                        errorDeAccion = Fallos.de(e, "No pudimos guardar tu elección. Inténtalo de nuevo.").mensaje,
                    )
                }
            }
        }
    }

    /** En cada apertura con sesión de familia: el identificador del teléfono puede haber cambiado. */
    fun encenderNotificaciones() {
        if (_estado.value.sesion?.rol == "TUTOR") telefono.encender()
    }

    /** Tocó una notificación: se abre donde está lo que decía. Con la sesión vencida gana la entrada. */
    fun abrirDesdeNotificacion(tipo: String) {
        if (_estado.value.sesion?.rol == "TUTOR") irA(destinoDeNotificacion(tipo))
    }

    fun salir() {
        _estado.value.sesion?.let { telefono.apagar(it) }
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

    /** Lo que llama el aviso global cuando el servidor contesta 401. El teléfono sigue recibiendo: la familia no salió. */
    fun sesionExpirada() {
        almacen.borrar()
        _estado.value = EstadoPortal(error = "Tu sesión terminó. Vuelve a entrar.")
    }

    class Fabrica(
        private val fuente: FuenteDelPortal,
        private val almacen: AlmacenSesion,
        private val telefono: TelefonoDeAvisos,
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T =
            ModeloPortal(fuente, almacen, telefono) as T
    }
}

/** «Pagos» si habla de dinero; lo demás está en la lista de avisos. */
internal fun destinoDeNotificacion(tipo: String): Pestana = if (tipo == "COBRO") Pestana.PAGOS else Pestana.AVISOS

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
