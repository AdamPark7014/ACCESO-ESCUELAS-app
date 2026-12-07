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
import mx.accesoescuelas.movil.datos.Fallos
import mx.accesoescuelas.movil.datos.ResultadoDeEntrada
import mx.accesoescuelas.movil.dominio.SegundoPaso
import mx.accesoescuelas.movil.datos.ReciboDeEntrega
import mx.accesoescuelas.movil.dominio.AvisoDelPortal
import mx.accesoescuelas.movil.dominio.ClasesDelAlumno
import mx.accesoescuelas.movil.dominio.MisAvisos
import mx.accesoescuelas.movil.dominio.MisCalificaciones
import mx.accesoescuelas.movil.dominio.BloqueHorario
import mx.accesoescuelas.movil.dominio.FichaDelHijo
import mx.accesoescuelas.movil.dominio.ReporteDelHijo
import mx.accesoescuelas.movil.dominio.Calificar
import mx.accesoescuelas.movil.dominio.EntregasParaCalificar
import mx.accesoescuelas.movil.dominio.EstadoDeFila
import mx.accesoescuelas.movil.dominio.JornadaDelMaestro
import mx.accesoescuelas.movil.dominio.PaseDeLista
import mx.accesoescuelas.movil.dominio.PorGuardar
import mx.accesoescuelas.movil.dominio.TareaPorCalificar
import mx.accesoescuelas.movil.dominio.ResumenDelHijo
import mx.accesoescuelas.movil.datos.MensajeDelServidor
import mx.accesoescuelas.movil.datos.Sesion
import mx.accesoescuelas.movil.dominio.BoletaDelAlumno
import mx.accesoescuelas.movil.dominio.BoletaPropia
import mx.accesoescuelas.movil.dominio.Colegiaturas
import mx.accesoescuelas.movil.dominio.CuentaDeLaFamilia
import java.time.Instant

enum class Pestana { HOY, CLASES, NOTAS, AVISOS, HORARIO, PAGOS, MENSAJES, COMUNICADOS, CALIFICAR }

/** Lo que el alumno ve dentro de «Notas»: sus tareas con el promedio al día o su boleta publicada. */
enum class VistaDeNotas { TAREAS, BOLETA }

/** Lo que la familia ve de un hijo en la app: sus tareas, sus calificaciones o su boleta (06-12-2026). */
enum class VistaDelHijo { TAREAS, CALIFICACIONES, BOLETA }

/** El hijo cuya parte escolar está abierta. */
data class HijoAbierto(val alumnoId: String, val nombre: String)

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
    /** Mis clases del alumno. `null` = todavía no se pide. */
    val clases: ClasesDelAlumno? = null,
    val cargandoClases: Boolean = false,
    val errorClases: String? = null,
    /** Mis calificaciones del alumno (A-03). `null` = todavía no se pide. */
    val notas: MisCalificaciones? = null,
    val cargandoNotas: Boolean = false,
    val errorNotas: String? = null,
    /** Mi boleta: las publicadas del alumno, de cualquier nivel. `null` = todavía no se piden. */
    val boletas: List<BoletaPropia>? = null,
    val cargandoBoletas: Boolean = false,
    val errorBoletas: String? = null,
    val vistaDeNotas: VistaDeNotas = VistaDeNotas.TAREAS,
    /** La boleta que eligió cuando hay más de una; `null` = la más nueva. */
    val boletaElegida: String? = null,
    /**
     * La familia: el hijo cuyas tareas, calificaciones y boleta se están viendo. Mientras está abierto, `clases`,
     * `notas` y `boletas` son de ESE hijo (el tutor no tiene las suyas, así que no se pisa nada).
     */
    val hijoAbierto: HijoAbierto? = null,
    /** Sube cada vez que se abre o se cierra un hijo: una respuesta de una apertura anterior no se pinta. */
    val aperturaHijo: Int = 0,
    val vistaDelHijo: VistaDelHijo = VistaDelHijo.TAREAS,
    /** Mis avisos del alumno (A-01). `null` = todavía no se piden. */
    val avisos: List<AvisoDelPortal>? = null,
    val cargandoAvisos: Boolean = false,
    val errorAvisos: String? = null,
    /** Tarea con el diálogo de entrega abierto (sobrevive a girar el teléfono). */
    val entregaAbierta: String? = null,
    /** Envío en curso y su resultado: son de `entregaAbierta`. */
    val entregando: Boolean = false,
    val errorEntrega: String? = null,
    val recibo: ReciboDeEntrega? = null,
    /** La tarea abierta a pantalla completa (07-12-2026): sus instrucciones, material y lo hablado con el maestro. */
    val detalleTarea: mx.accesoescuelas.movil.dominio.DetalleDeTarea? = null,
    /** La tarea tal como estaba al abrirla: tras entregar se va de «lo que sigue», y el recibo no debe desaparecer. */
    val tareaAbierta: mx.accesoescuelas.movil.dominio.TareaQueSigue? = null,
    val cargandoDetalle: Boolean = false,
    val errorDetalle: String? = null,
    val escribiendoAlMaestro: Boolean = false,
    val errorAlMaestro: String? = null,
    /** El material que se está bajando (su id) y el ya bajado, listo para el visor. */
    val bajandoMaterial: String? = null,
    val materialParaAbrir: ArchivoParaAbrir? = null,
    val errorMaterial: String? = null,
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
    /** Tarea abierta para calificar desde el teléfono (sobrevive a girar el teléfono). */
    val calificando: TareaPorCalificar? = null,
    /** La portada de la familia: lo escolar de cada hijo. `null` = todavía no llega. */
    val resumenHijos: Map<String, ResumenDelHijo>? = null,
    /** Quién entregó y su nota. `null` = todavía no llega. */
    val entregas: EntregasParaCalificar? = null,
    val cargandoEntregas: Boolean = false,
    val errorEntregas: String? = null,
    /** El alumno que se está calificando en el editor; `null` = se ve la lista. */
    val calificandoAlumno: String? = null,
    val guardandoNota: Boolean = false,
    /** Lo que falló al guardar; lo tecleado se queda en el editor. */
    val errorNota: String? = null,
    /** Confirmación breve del último guardado. */
    val avisoNota: String? = null,
    /** Se guardó algo en esta visita: al volver a «Mi jornada» se actualiza la cuenta. */
    val huboNotas: Boolean = false,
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
            cargarClases()
            // Los avisos también: la campana de «Hoy» muestra cuántos hay sin leer sin abrirlos.
            cargarAvisos()
            // Y su horario: «Hoy» dice adónde va ahora o qué clase sigue.
            cargarHorario()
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
                    cargarResumenDeLosHijos(tenant, it)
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

    /** Promedio, tareas y días sin entrada de cada hijo, y lo que se debe: la portada «Hoy». */
    private fun cargarResumenDeLosHijos(tenant: String, dia: DiaDeLaFamilia) {
        val token = _estado.value.sesion?.token
        cargarCuenta()
        viewModelScope.launch {
            runCatching { fuente.resumenDeLosHijos(tenant, dia.hijos) }
                .onSuccess { r -> siSigue(token) { it.copy(resumenHijos = r) } }
        }
    }

    fun irA(p: Pestana) {
        _estado.value = _estado.value.copy(pestana = p)
        if (p == Pestana.CLASES) cargarClases()
        // «Notas» abre en lo que el alumno dejó: sus tareas o su boleta.
        if (p == Pestana.NOTAS) { if (_estado.value.vistaDeNotas == VistaDeNotas.BOLETA) cargarBoletas() else cargarNotas() }
        if (p == Pestana.AVISOS) cargarAvisos()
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
     * Como `siSigue`, y además que siga la misma apertura: lo de Diego no cae en la pantalla de Héctor, ni lo de
     * antes de cerrar en la de volver a abrir a Diego. `apertura` es `aperturaHijo` al lanzar la petición.
     */
    private inline fun siSigueDe(token: String?, apertura: Int, cambio: (EstadoPortal) -> EstadoPortal) {
        if (_estado.value.aperturaHijo != apertura) return
        siSigue(token, cambio)
    }

    /** La familia abre la parte escolar de un hijo: empieza por sus tareas. */
    fun abrirHijo(alumnoId: String, nombre: String) {
        _estado.value = _estado.value.copy(
            hijoAbierto = HijoAbierto(alumnoId, nombre),
            aperturaHijo = _estado.value.aperturaHijo + 1,
            vistaDelHijo = VistaDelHijo.TAREAS,
            clases = null, errorClases = null,
            notas = null, errorNotas = null,
            boletas = null, errorBoletas = null, boletaElegida = null,
        )
        cargarClases()
    }

    /** Cambia entre tareas, calificaciones y boleta; cada una se pide al verla por primera vez. */
    fun verDelHijo(vista: VistaDelHijo) {
        val e = _estado.value
        _estado.value = e.copy(vistaDelHijo = vista)
        when (vista) {
            VistaDelHijo.TAREAS -> if (e.clases == null && !e.cargandoClases) cargarClases()
            VistaDelHijo.CALIFICACIONES -> if (e.notas == null && !e.cargandoNotas) cargarNotas()
            VistaDelHijo.BOLETA -> if (e.boletas == null && !e.cargandoBoletas) cargarBoletas()
        }
    }

    /** Recarga lo que se está viendo del hijo (deslizar o el menú). */
    fun recargarHijo() {
        when (_estado.value.vistaDelHijo) {
            VistaDelHijo.TAREAS -> cargarClases()
            VistaDelHijo.CALIFICACIONES -> cargarNotas()
            VistaDelHijo.BOLETA -> cargarBoletas()
        }
    }

    fun cerrarHijo() {
        _estado.value = _estado.value.copy(
            hijoAbierto = null,
            aperturaHijo = _estado.value.aperturaHijo + 1,
            clases = null, cargandoClases = false, errorClases = null,
            notas = null, cargandoNotas = false, errorNotas = null,
            boletas = null, cargandoBoletas = false, errorBoletas = null, boletaElegida = null,
        )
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
                                // Si estaba en Pagos vuelve a sus clases, y al volver a la app se recarga eso.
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
            // El alumno vuelve a la app: «vence hoy» de ayer ya no vale.
            else if (antes.sesion?.rol == "ALUMNO" && !antes.entregando) {
                when (antes.pestana) {
                    Pestana.NOTAS -> if (antes.vistaDeNotas == VistaDeNotas.BOLETA) cargarBoletas() else cargarNotas()
                    Pestana.AVISOS -> cargarAvisos()
                    else -> cargarClases()
                }
            }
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
        val hijo = antes.hijoAbierto?.alumnoId
        val apertura = antes.aperturaHijo
        _estado.value = antes.copy(cargandoClases = true, errorClases = null)
        viewModelScope.launch {
            runCatching { if (hijo != null) fuente.clasesDeHijo(tenant, hijo) else fuente.clasesDelAlumno(tenant) }
                .onSuccess { c ->
                    siSigueDe(token, apertura) {
                        // La tarea abierta se pone al día con la lista nueva: tras un «no sabemos si llegó», los intentos
                        // y el aviso «Ya la entregaste…» dicen lo que de verdad hay. Si ya no está pendiente, ya llegó.
                        val abierta = it.tareaAbierta
                        val nueva = abierta?.let { a -> c.pendientes.firstOrNull { p -> p.tareaId == a.tareaId } }
                        it.copy(
                            clases = c, cargandoClases = false,
                            tareaAbierta = nueva ?: abierta,
                            errorEntrega = if (abierta != null && nueva == null && it.errorEntrega != null && it.recibo == null)
                                "Ya aparece entregada: tu maestro la puede ver. No hace falta volver a mandarla." else it.errorEntrega,
                        )
                    }
                }
                .onFailure { err ->
                    siSigueDe(token, apertura) {
                        it.copy(
                            cargandoClases = false,
                            errorClases = MensajeDelServidor.de(
                                err,
                                if (hijo != null) "No pudimos traer sus tareas. Revisa tu conexión." else "No pudimos traer tus tareas. Revisa tu conexión.",
                            ),
                        )
                    }
                }
        }
    }

    fun cargarNotas() {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId
        if (tenant == null) {
            _estado.value = antes.copy(errorNotas = "Tu cuenta no está asociada a ningún colegio. Habla con la dirección.")
            return
        }
        val token = antes.sesion.token
        val hijo = antes.hijoAbierto?.alumnoId
        val apertura = antes.aperturaHijo
        _estado.value = antes.copy(cargandoNotas = true, errorNotas = null)
        viewModelScope.launch {
            runCatching { if (hijo != null) fuente.calificacionesDeHijo(tenant, hijo) else fuente.calificacionesDelAlumno(tenant) }
                .onSuccess { n -> siSigueDe(token, apertura) { it.copy(notas = n, cargandoNotas = false) } }
                .onFailure { err ->
                    siSigueDe(token, apertura) {
                        it.copy(
                            cargandoNotas = false,
                            errorNotas = MensajeDelServidor.de(
                                err,
                                if (hijo != null) "No pudimos traer sus calificaciones. Revisa tu conexión." else "No pudimos traer tus calificaciones. Revisa tu conexión.",
                            ),
                        )
                    }
                }
        }
    }

    /** Cambia lo que se ve en «Notas»; la boleta se pide al abrirla. */
    fun verEnNotas(vista: VistaDeNotas) {
        _estado.value = _estado.value.copy(vistaDeNotas = vista)
        if (vista == VistaDeNotas.BOLETA) cargarBoletas()
    }

    /** Del aviso «Tu boleta ya está disponible»: «Notas» con la boleta abierta. */
    fun verMiBoleta() {
        _estado.value = _estado.value.copy(pestana = Pestana.NOTAS, vistaDeNotas = VistaDeNotas.BOLETA)
        cargarBoletas()
    }

    fun elegirBoleta(id: String) {
        _estado.value = _estado.value.copy(boletaElegida = id)
    }

    /**
     * «Mi boleta»: lo que ya estaba en pantalla no se borra mientras llega lo nuevo. La API manda solo la suya y
     * solo la publicada, de cualquier nivel; qué versión se pinta lo decide `BoletaPropia.presentacion`.
     */
    fun cargarBoletas() {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId
        if (tenant == null) {
            _estado.value = antes.copy(errorBoletas = "Tu cuenta no está asociada a ningún colegio. Habla con la dirección.")
            return
        }
        val token = antes.sesion.token
        val hijo = antes.hijoAbierto?.alumnoId
        val apertura = antes.aperturaHijo
        _estado.value = antes.copy(cargandoBoletas = true, errorBoletas = null)
        viewModelScope.launch {
            runCatching { if (hijo != null) fuente.boletasDeHijo(tenant, hijo) else fuente.boletasDelAlumno(tenant) }
                .onSuccess { b -> siSigueDe(token, apertura) { it.copy(boletas = BoletaDelAlumno.delMasNuevoAlMasViejo(b), cargandoBoletas = false) } }
                .onFailure { err ->
                    siSigueDe(token, apertura) {
                        it.copy(
                            cargandoBoletas = false,
                            errorBoletas = MensajeDelServidor.de(
                                err,
                                if (hijo != null) "No pudimos traer su boleta. Revisa tu conexión." else "No pudimos traer tu boleta. Revisa tu conexión.",
                            ),
                        )
                    }
                }
        }
    }

    fun cargarAvisos() {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId
        if (tenant == null) {
            _estado.value = antes.copy(errorAvisos = "Tu cuenta no está asociada a ningún colegio. Habla con la dirección.")
            return
        }
        val token = antes.sesion.token
        _estado.value = antes.copy(cargandoAvisos = true, errorAvisos = null)
        viewModelScope.launch {
            runCatching { fuente.avisosDelAlumno(tenant) }
                .onSuccess { a -> siSigue(token) { it.copy(avisos = MisAvisos.ordenados(a), cargandoAvisos = false) } }
                .onFailure { err ->
                    siSigue(token) {
                        it.copy(
                            cargandoAvisos = false,
                            errorAvisos = MensajeDelServidor.de(err, "No pudimos traer tus avisos. Revisa tu conexión."),
                        )
                    }
                }
        }
    }

    /** Marca leído al instante en pantalla y avisa al servidor; si falla, vuelve a pedir la bandeja real. */
    fun marcarAvisoLeido(avisoId: String) {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val ahora = Instant.now().toString()
        _estado.value = antes.copy(
            avisos = antes.avisos?.map { MisAvisos.marcado(it, avisoId, ahora) },
        )
        viewModelScope.launch {
            runCatching { fuente.marcarAvisoLeido(tenant, avisoId) }
                .onFailure { cargarAvisos() }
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

    /** Abre la pantalla de calificar de una tarea; las entregas se piden al entrar. */
    fun abrirCalificar(tarea: TareaPorCalificar) {
        val antes = _estado.value
        if (antes.sesion?.tenantId == null) return
        _estado.value = antes.copy(
            calificando = tarea, entregas = null, errorEntregas = null, calificandoAlumno = null,
            guardandoNota = false, errorNota = null, avisoNota = null, huboNotas = false,
        )
        cargarEntregas()
    }

    fun cargarEntregas() {
        val antes = _estado.value
        val tarea = antes.calificando ?: return
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        _estado.value = antes.copy(cargandoEntregas = true, errorEntregas = null)
        viewModelScope.launch {
            runCatching { fuente.entregasDeLaTarea(tenant, tarea.tareaId) }
                .onSuccess { e ->
                    // Si ya la cerró (o abrió otra), esta respuesta es de otra pantalla.
                    siSigue(token) {
                        if (it.calificando?.tareaId == tarea.tareaId) it.copy(entregas = e, cargandoEntregas = false) else it
                    }
                }
                .onFailure { err ->
                    val m = MensajeDelServidor.de(err, "No pudimos traer las entregas. Revisa tu conexión.")
                    siSigue(token) {
                        if (it.calificando?.tareaId == tarea.tareaId) it.copy(cargandoEntregas = false, errorEntregas = m) else it
                    }
                }
        }
    }

    fun elegirAlumno(alumnoId: String) {
        val antes = _estado.value
        val fila = antes.entregas?.filas?.firstOrNull { it.alumnoId == alumnoId } ?: return
        if (antes.guardandoNota || !Calificar.sePuedeCalificar(fila)) return
        _estado.value = antes.copy(calificandoAlumno = alumnoId, errorNota = null, avisoNota = null)
    }

    /** Del editor a la lista, sin guardar. Nunca a medio guardado. */
    fun volverALaLista() {
        val antes = _estado.value
        if (antes.guardandoNota) return
        _estado.value = antes.copy(calificandoAlumno = null, errorNota = null)
    }

    /** «Saltar»: al siguiente por calificar sin guardar este. */
    fun saltarAlumno() {
        val antes = _estado.value
        val actual = antes.calificandoAlumno ?: return
        if (antes.guardandoNota) return
        val siguiente = antes.entregas?.let { Calificar.siguiente(it.filas, actual) }
        _estado.value = antes.copy(calificandoAlumno = siguiente, errorNota = null, avisoNota = null)
    }

    /**
     * Guarda la nota y/o la retroalimentación de un alumno. Idempotente en el
     * servidor (mandar lo mismo deja lo mismo), así que reintentar tras un
     * corte es seguro; aquí se evita el doble toque. Al guardar, si era de los
     * pendientes, pasa solo al siguiente: es el flujo rápido de calificar.
     */
    fun guardarNota(alumnoId: String, cambios: PorGuardar) {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        val tarea = antes.calificando ?: return
        val fila = antes.entregas?.filas?.firstOrNull { it.alumnoId == alumnoId } ?: return
        if (antes.guardandoNota) return
        _estado.value = antes.copy(guardandoNota = true, errorNota = null, avisoNota = null)
        viewModelScope.launch {
            runCatching { fuente.calificar(tenant, tarea.tareaId, fila, cambios) }
                .onSuccess { g ->
                    siSigue(token) { e ->
                        val entregas = e.entregas
                        if (e.calificando?.tareaId != tarea.tareaId || entregas == null) {
                            e.copy(guardandoNota = false)
                        } else {
                            val filas = Calificar.aplicarGuardado(entregas.filas, alumnoId, g)
                            // Solo en el flujo de calificar se avanza; corregir una nota ya puesta regresa a la lista.
                            val sigue = if (Calificar.estado(fila) == EstadoDeFila.POR_CALIFICAR) Calificar.siguiente(filas, alumnoId) else null
                            e.copy(
                                entregas = entregas.copy(filas = filas),
                                guardandoNota = false,
                                calificandoAlumno = sigue,
                                avisoNota = Calificar.textoDeGuardado(fila.nombre, g),
                                huboNotas = true,
                            )
                        }
                    }
                }
                .onFailure { err ->
                    val sinRespuesta = MensajeDelServidor.estado(err) == null && err !is IllegalStateException
                    val m = when {
                        sinRespuesta ->
                            "Sin conexión: no sabemos si se guardó. Toca Reintentar; repetirlo es seguro."
                        err is IllegalStateException ->
                            "Esta entrega no se puede calificar desde el teléfono. Ábrela en la página del colegio."
                        else -> MensajeDelServidor.de(err, "No se pudo guardar. Inténtalo de nuevo.")
                    }
                    siSigue(token) { it.copy(guardandoNota = false, errorNota = m) }
                }
        }
    }

    fun cerrarAvisoNota() {
        _estado.value = _estado.value.copy(avisoNota = null)
    }

    /** Vuelve a «Mi jornada»; si se calificó algo, la cuenta de «por calificar» se pone al día. */
    fun cerrarCalificar() {
        val antes = _estado.value
        if (antes.guardandoNota) return
        _estado.value = antes.copy(
            calificando = null, entregas = null, cargandoEntregas = false, errorEntregas = null,
            calificandoAlumno = null, errorNota = null, avisoNota = null, huboNotas = false,
        )
        if (antes.huboNotas) cargarJornada()
    }

    /**
     * Abre la tarea a pantalla completa (boceto aprobado el 07-12-2026) desde «Hoy» o «Clases»: la pestaña de abajo no
     * cambia, así «Atrás» regresa a donde estaba. La lista no se vuelve a pedir (ya está), solo el detalle.
     */
    fun abrirEntrega(tareaId: String) {
        val antes = _estado.value
        if (antes.entregando) return
        val tarea = antes.clases?.pendientes?.firstOrNull { it.tareaId == tareaId } ?: return
        _estado.value = antes.copy(
            entregaAbierta = tareaId, tareaAbierta = tarea, recibo = null, errorEntrega = null,
            detalleTarea = null, errorDetalle = null, errorAlMaestro = null, errorMaterial = null,
            bajandoMaterial = null, escribiendoAlMaestro = false, materialParaAbrir = null,
        )
        piezasDeEntrega.clear()
        cargarDetalle()
    }

    /** Desde «Hoy»: lo mismo que desde «Clases». */
    fun abrirEntregaDesdeHoy(tareaId: String) = abrirEntrega(tareaId)

    fun cargarDetalle() {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        val tareaId = antes.entregaAbierta ?: return
        val cursoId = antes.tareaAbierta?.cursoId
        _estado.value = antes.copy(cargandoDetalle = true, errorDetalle = null)
        viewModelScope.launch {
            runCatching { fuente.detalleDeTarea(tenant, cursoId, tareaId) }
                // Una conexión que el servidor ya cerró («unexpected end of stream») falla al primer intento: es una
                // lectura, se repite una vez antes de enseñar el error.
                .recoverCatching { e -> if (e is java.io.IOException) fuente.detalleDeTarea(tenant, cursoId, tareaId) else throw e }
                .onSuccess { d -> siSigue(token) { if (it.entregaAbierta == tareaId) it.copy(detalleTarea = d, cargandoDetalle = false) else it } }
                .onFailure { err ->
                    siSigue(token) {
                        if (it.entregaAbierta != tareaId) it
                        else it.copy(cargandoDetalle = false, errorDetalle = MensajeDelServidor.de(err, "No pudimos traer las instrucciones. Revisa tu conexión."))
                    }
                }
        }
    }

    /** Un mensaje privado al maestro sobre esta tarea; el campo se vacía solo si llegó. */
    fun escribirAlMaestro(cuerpo: String, alLlegar: () -> Unit) {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        val tareaId = antes.entregaAbierta ?: return
        val limpio = cuerpo.trim()
        if (limpio.isEmpty() || antes.escribiendoAlMaestro) return
        _estado.value = antes.copy(escribiendoAlMaestro = true, errorAlMaestro = null)
        viewModelScope.launch {
            runCatching { fuente.escribirAlMaestro(tenant, tareaId, limpio) }
                .onSuccess { todos ->
                    siSigue(token) {
                        if (it.entregaAbierta != tareaId) it.copy(escribiendoAlMaestro = false)
                        else it.copy(
                            escribiendoAlMaestro = false,
                            detalleTarea = it.detalleTarea?.takeIf { d -> d.tareaId == tareaId }?.copy(comentarios = todos, comentariosFallaron = false),
                        )
                    }
                    if (_estado.value.entregaAbierta == tareaId) alLlegar()
                }
                .onFailure { err ->
                    siSigue(token) {
                        if (it.entregaAbierta != tareaId) it.copy(escribiendoAlMaestro = false)
                        else it.copy(escribiendoAlMaestro = false, errorAlMaestro = MensajeDelServidor.de(err, "No se mandó. Revisa tu conexión."))
                    }
                }
        }
    }

    /** Baja un material subido por el maestro; la pantalla lo abre con el visor del sistema. */
    fun abrirMaterial(material: mx.accesoescuelas.movil.dominio.MaterialDeTarea) {
        val antes = _estado.value
        val tenant = antes.sesion?.tenantId ?: return
        val token = antes.sesion.token
        if (antes.bajandoMaterial != null) return
        val tareaId = antes.entregaAbierta ?: return
        _estado.value = antes.copy(bajandoMaterial = material.id, errorMaterial = null)
        viewModelScope.launch {
            runCatching { fuente.bajarMaterial(tenant, material) }
                .onSuccess { f ->
                    // Si ya se salió de esa tarea, el archivo no se abre encima de otra.
                    siSigue(token) {
                        if (it.entregaAbierta != tareaId || it.bajandoMaterial != material.id) it
                        else it.copy(bajandoMaterial = null, materialParaAbrir = ArchivoParaAbrir(f, material.tipoArchivo ?: "application/octet-stream", material.titulo))
                    }
                }
                .onFailure { err ->
                    siSigue(token) {
                        if (it.entregaAbierta != tareaId || it.bajandoMaterial != material.id) it
                        else it.copy(bajandoMaterial = null, errorMaterial = MensajeDelServidor.de(err, "No se pudo bajar «${material.titulo}»."))
                    }
                }
        }
    }

    fun materialAbierto(seAbrio: Boolean) {
        _estado.value = _estado.value.copy(
            materialParaAbrir = null,
            errorMaterial = if (seAbrio) null else "No hay una app en tu teléfono para abrir ese archivo.",
        )
    }

    /** Se cierra la tarea (nunca a medio envío). */
    fun cerrarEntrega() {
        if (_estado.value.entregando) return
        _estado.value = _estado.value.copy(
            entregaAbierta = null, tareaAbierta = null, recibo = null, errorEntrega = null, detalleTarea = null, errorDetalle = null,
            errorAlMaestro = null, errorMaterial = null, materialParaAbrir = null, bajandoMaterial = null, escribiendoAlMaestro = false,
        )
        piezasDeEntrega.clear()
        // Al salir de la tarea se va el material que ya nadie mira (10 min de gracia por si un visor lo sigue leyendo).
        viewModelScope.launch { runCatching { fuente.limpiarMaterial(10 * 60 * 1000L) } }
    }

    /**
     * Lo que el alumno va juntando en la hoja de entrega (fotos, archivos). Vive aquí y no en la pantalla para que girar
     * el teléfono no tire las fotos ya tomadas. Si Android mata la app con la cámara abierta, los bytes no caben en el
     * estado guardado: la foto queda en `cache/fotos` y la hoja de entrega ofrece agregarla al volver.
     */
    val piezasDeEntrega = androidx.compose.runtime.mutableStateListOf<PiezaDeEntrega>()

    /** Se cierra la hoja de entrega sin salir de la tarea; el recibo ya se vio. */
    fun limpiarRecibo() {
        if (_estado.value.entregando) return
        _estado.value = _estado.value.copy(recibo = null, errorEntrega = null)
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

/** Lo que va en la entrega: el archivo y si salió de la cámara o de Fotos (para que el botón diga «2 fotos»). */
class PiezaDeEntrega(val archivo: ArchivoParaSubir, val esFoto: Boolean)
