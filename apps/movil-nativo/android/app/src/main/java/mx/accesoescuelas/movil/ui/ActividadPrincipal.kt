package mx.accesoescuelas.movil.ui

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.Image
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.sp
import mx.accesoescuelas.movil.dominio.AvisosDeAcceso
import mx.accesoescuelas.movil.dominio.SegundoPaso
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.res.painterResource
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.datos.AlmacenSesion
import mx.accesoescuelas.movil.datos.AvisosDeSesion
import mx.accesoescuelas.movil.datos.RepositorioPortal
import mx.accesoescuelas.movil.notificaciones.Notificaciones
import mx.accesoescuelas.movil.notificaciones.ServicioDeNotificaciones
import kotlinx.coroutines.flow.MutableStateFlow

class ActividadPrincipal : ComponentActivity() {
    /** El tipo de la notificación que se tocó, hasta que la pantalla lo atiende. */
    private val tocada = MutableStateFlow<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val almacen = AlmacenSesion(applicationContext)
        val repo = RepositorioPortal(almacen)
        val notificaciones = Notificaciones(applicationContext)
        // Al girar el teléfono el `Intent` es el mismo: solo cuenta la primera vez.
        if (savedInstanceState == null) tocada.value = intent.getStringExtra(Notificaciones.EXTRA_TIPO)
        setContent {
            TemaColegio {
                val modelo: ModeloPortal = viewModel(
                    factory = ModeloPortal.Fabrica(repo, almacen, notificaciones),
                )
                Portal(modelo)
                AlRitmoDeLasNotificaciones(modelo, notificaciones, tocada)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        intent.getStringExtra(Notificaciones.EXTRA_TIPO)?.let { tocada.value = it }
    }
}

/** Todo lo que las notificaciones le piden a la app: alta del teléfono, permiso, abrir la tocada y refrescar. */
@Composable
private fun AlRitmoDeLasNotificaciones(
    modelo: ModeloPortal,
    notificaciones: Notificaciones,
    tocada: MutableStateFlow<String?>,
) {
    val estado by modelo.estado.collectAsState()
    val familia = estado.sesion?.rol == "TUTOR"
    LaunchedEffect(estado.sesion?.token) { modelo.encenderNotificaciones() }

    // El permiso se pide cuando la familia ya ve a sus hijos, no en la entrada: ahí se entiende para qué es.
    val permiso = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    LaunchedEffect(familia, estado.dia != null) {
        if (familia && estado.dia != null && notificaciones.hayQuePedirPermiso()) {
            notificaciones.permisoPedido()
            permiso.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    val tipo by tocada.collectAsState()
    LaunchedEffect(tipo, familia) {
        val t = tipo ?: return@LaunchedEffect
        if (familia) {
            tocada.value = null
            modelo.abrirDesdeNotificacion(t)
        }
    }
    LaunchedEffect(familia) {
        if (familia) ServicioDeNotificaciones.llego.collect { modelo.refrescar() }
    }
}

@Composable
private fun Portal(modelo: ModeloPortal) {
    val estado by modelo.estado.collectAsState()

    // Un 401 en cualquier petición cierra la sesión una sola vez.
    LaunchedEffect(Unit) {
        AvisosDeSesion.expirada.collect { modelo.sesionExpirada() }
    }
    LaunchedEffect(Unit) {
        AvisosDeSesion.pideDosPasos.collect { modelo.sesionPideDosPasos() }
    }
    // Al abrir con sesión guardada, se pide el día sin que nadie pulse nada.
    LaunchedEffect(estado.sesion?.token) {
        if (estado.sesion != null && estado.dia == null) modelo.refrescar()
    }

    if (estado.sesion == null) {
        PantallaAcceso(estado, modelo)
        return
    }

    // La pasarela se abre en el navegador (Stripe o Mercado Pago); la app no
    // toca datos de tarjeta. Se abre una sola vez y se marca como abierta.
    val contexto = LocalContext.current
    LaunchedEffect(estado.abrirPasarela) {
        val url = estado.abrirPasarela ?: return@LaunchedEffect
        modelo.pasarelaAbierta()
        runCatching { contexto.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
            .onFailure { modelo.pasarelaNoSeAbrio() }
    }
    // Al volver de la pasarela (o de cualquier app) con Pagos a la vista, se
    // recarga: lo pagado desaparece sin que nadie pulse nada.
    val ciclo = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(ciclo) {
        val observador = LifecycleEventObserver { _, evento ->
            // Con un pago en curso pregunta cómo quedó; si no, recarga la cuenta.
            if (evento == Lifecycle.Event.ON_RESUME) modelo.alVolver()
        }
        ciclo.addObserver(observador)
        onDispose { ciclo.removeObserver(observador) }
    }

    // Mismo permiso que la web: paga el tutor, y el alumno (el servidor solo lo
    // deja si es de universidad; si no, la pantalla lo explica).
    val rol = estado.sesion?.rol
    val alumno = rol == "ALUMNO"
    val docente = rol == "DOCENTE"
    val familia = rol == "TUTOR"
    // Al alumno se le pregunta en silencio al entrar: la pestaña aparece solo si el servidor le deja pagar
    // (universidad). En los demás niveles paga la familia y la pestaña no existe para él.
    LaunchedEffect(estado.sesion?.token, alumno) {
        if (alumno && estado.cuenta == null && !estado.cargandoCuenta) modelo.cargarCuenta()
    }
    val conPagos = familia ||
        (alumno && !estado.pagosNoAplican && (estado.cuenta != null || estado.errorCuenta != null))
    // Las pestañas de la familia que dependen del servidor: un 403 la esconde (nunca una tarjeta de «no tienes
    // permiso»). Mientras llega la primera respuesta se ven.
    val conAvisos = familia && estado.avisos.visible
    val conMas = familia && (estado.justificantes.visible || estado.privacidad.visible || estado.preferencias.visible)
    // Todos empiezan en «Hoy».
    val inicio = Pestana.HOY
    val pestana = when {
        estado.pestana == Pestana.PAGOS && !conPagos -> inicio
        estado.pestana == Pestana.AVISOS && !conAvisos -> inicio
        estado.pestana == Pestana.MAS && !conMas -> inicio
        else -> estado.pestana
    }
    val enRuta = familia && estado.ruta.isNotEmpty()
    // Atrás cierra la pantalla de arriba; desde otra pestaña vuelve a la de inicio, no cierra la app.
    BackHandler(enabled = enRuta || pestana != inicio) {
        if (enRuta) modelo.volver() else modelo.irA(inicio)
    }
    val sinLeer = AvisosDeAcceso.sinLeer(estado.avisos.datos.orEmpty())
    Scaffold(
        bottomBar = {
            // Con una sola pestaña (el maestro, o un alumno que no paga) no hay barra: una barra de un solo botón
            // es una barra muerta. Con una pantalla abierta encima (justificante, privacidad…) tampoco: ahí manda
            // la flecha de regreso y el teclado necesita el espacio.
            if (conPagos && !enRuta) {
                NavigationBar {
                    NavigationBarItem(
                        selected = pestana == Pestana.HOY,
                        onClick = { modelo.irA(Pestana.HOY) },
                        icon = { Icon(painterResource(R.drawable.ic_hoy), contentDescription = null) },
                        label = { Text(if (docente) "Mi jornada" else "Hoy") },
                        colors = coloresDePestana(Modulo.HOY),
                    )
                    if (conAvisos) {
                        NavigationBarItem(
                            selected = pestana == Pestana.AVISOS,
                            onClick = { modelo.irA(Pestana.AVISOS) },
                            icon = {
                                BadgedBox(
                                    badge = {
                                        if (sinLeer > 0) {
                                            Badge(
                                                containerColor = Modulo.AVISOS.color,
                                                contentColor = MaterialTheme.colorScheme.surface,
                                            ) { Text(AvisosDeAcceso.cuentaParaInsignia(sinLeer)) }
                                        }
                                    },
                                ) { Icon(painterResource(R.drawable.ic_avisos), contentDescription = null) }
                            },
                            label = { Text("Avisos") },
                            colors = coloresDePestana(Modulo.AVISOS),
                        )
                    }
                    NavigationBarItem(
                        selected = pestana == Pestana.PAGOS,
                        onClick = { modelo.irA(Pestana.PAGOS) },
                        icon = { Icon(painterResource(R.drawable.ic_pagos), contentDescription = null) },
                        label = { Text("Pagos") },
                        colors = coloresDePestana(Modulo.PAGOS),
                    )
                    if (conMas) {
                        NavigationBarItem(
                            selected = pestana == Pestana.MAS,
                            onClick = { modelo.irA(Pestana.MAS) },
                            icon = { Icon(painterResource(R.drawable.ic_mas_horizontal), contentDescription = null) },
                            label = { Text("Más") },
                            colors = coloresDePestana(Modulo.MAS),
                        )
                    }
                }
            }
        },
    ) { relleno ->
        // La barra inferior ya ocupó el borde del sistema: cada pantalla de adentro no lo vuelve a
        // reservar (capataz, 07-12-2026: quedaba una franja muerta de ~24 dp sobre la barra). Solo se consume lo
        // de abajo: consumir todo `relleno` le quitaba a la barra de arriba de cada pantalla el alto de la barra de
        // estado, y la hora del sistema quedaba encima del saludo.
        val abajo = relleno.calculateBottomPadding()
        Box(Modifier.padding(bottom = abajo).consumeWindowInsets(PaddingValues(bottom = abajo))) {
            val encima = if (familia) estado.ruta.lastOrNull() else null
            when {
                encima is Ruta.DiaDelHijo -> PantallaDiaDelHijo(estado, modelo, encima)
                encima is Ruta.NuevoJustificante -> PantallaNuevoJustificante(estado, modelo, encima)
                encima == Ruta.Justificantes -> PantallaJustificantes(estado, modelo)
                encima == Ruta.Privacidad -> PantallaPrivacidad(estado, modelo)
                encima == Ruta.Canales -> PantallaCanales(estado, modelo)
                conPagos && pestana == Pestana.PAGOS -> PantallaPagos(estado, modelo)
                conAvisos && pestana == Pestana.AVISOS -> PantallaAvisos(estado, modelo)
                conMas && pestana == Pestana.MAS -> PantallaMas(estado, modelo)
                docente -> PantallaMaestro(estado, modelo)
                alumno -> PantallaInicioAlumno(estado, modelo)
                else -> PantallaHoyFamilia(estado, modelo)
            }
        }
    }
}

@Composable
private fun PantallaAcceso(estado: EstadoPortal, modelo: ModeloPortal) {
    var correo by rememberSaveable { mutableStateOf("") }
    var contrasena by rememberSaveable { mutableStateOf("") }
    var verContrasena by rememberSaveable { mutableStateOf(false) }

    // Con el teclado abierto la contraseña y «Entrar» quedaban debajo de él
    // (capataz de apps, 04-12-2026): el contenido se recorre sobre el teclado
    // y se desplaza; sin teclado sigue centrado.
    BoxWithConstraints(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .imePadding(),
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .heightIn(min = maxHeight)
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            // La marca arriba: sin ella la entrada parecía una plantilla vacía.
            Image(
                painter = painterResource(R.drawable.ic_launcher_quillslate),
                contentDescription = null,
                modifier = Modifier.size(72.dp).clip(RoundedCornerShape(18.dp)),
            )
            Spacer(Modifier.height(12.dp))
            Text(
                "QuillSlate",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.primary,
            )
            Spacer(Modifier.height(4.dp))
            // Qué hace la app, en una línea: la entrada ya no es un formulario sin contexto.
            Text(
                stringRes(R.string.acceso_valor),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.7f),
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(28.dp))
            when {
                estado.desafio != null -> SegundoPasoDeEntrada(estado, modelo)
                estado.recuperando -> RecuperarContrasena(estado, modelo, correo) { correo = it }
                else -> {
                    Text(
                        stringRes(R.string.acceso_titulo),
                        style = MaterialTheme.typography.headlineSmall,
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        stringRes(R.string.acceso_subtitulo),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.7f),
                        textAlign = TextAlign.Center,
                    )
                    Spacer(Modifier.height(24.dp))

                    OutlinedTextField(
                        value = correo,
                        onValueChange = { correo = it },
                        label = { Text(stringRes(R.string.acceso_correo)) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(12.dp))
                    OutlinedTextField(
                        value = contrasena,
                        onValueChange = { contrasena = it },
                        label = { Text(stringRes(R.string.acceso_contrasena)) },
                        singleLine = true,
                        visualTransformation = if (verContrasena) VisualTransformation.None else PasswordVisualTransformation(),
                        trailingIcon = {
                            IconButton(onClick = { verContrasena = !verContrasena }, modifier = Modifier.size(48.dp)) {
                                Icon(
                                    painterResource(if (verContrasena) R.drawable.ic_ojo_cerrado else R.drawable.ic_ojo),
                                    contentDescription = if (verContrasena) "Ocultar contraseña" else "Mostrar contraseña",
                                )
                            }
                        },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
                        // «Listo» en el teclado entra directo: un toque menos.
                        keyboardActions = KeyboardActions(onDone = { if (!estado.cargando) modelo.entrar(correo, contrasena) }),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    ErrorDeEntrada(estado.error)

                    Spacer(Modifier.height(20.dp))
                    BotonDeEntrada(
                        texto = stringRes(if (estado.cargando) R.string.acceso_entrando else R.string.acceso_entrar),
                        habilitado = !estado.cargando,
                    ) { modelo.entrar(correo, contrasena) }
                    Spacer(Modifier.height(8.dp))
                    // Antes no había salida: quien olvidaba la contraseña tenía que buscar el portal en la computadora.
                    EnlaceDeEntrada(stringRes(R.string.acceso_olvide)) { modelo.abrirRecuperacion(true) }
                }
            }
        }
    }
}

/** Segundo paso: el código de la aplicación o uno de respaldo. Mismo armado que la entrada, sin pantalla nueva. */
@Composable
private fun SegundoPasoDeEntrada(estado: EstadoPortal, modelo: ModeloPortal) {
    // `TextFieldValue` y no `String`: al darle forma al respaldo se agrega el guion, y con `String` el cursor se
    // quedaba antes del último carácter y la segunda mitad del código salía revuelta (visto en el emulador, 06-12;
    // el servidor lo rechazaba). El cursor va siempre al final.
    var campo by rememberSaveable(stateSaver = TextFieldValue.Saver) { mutableStateOf(TextFieldValue("")) }
    val codigo = campo.text
    var conRespaldo by rememberSaveable { mutableStateOf(false) }
    // El teclado sale solo: llegar aquí ya es la intención de escribir el código (un toque menos).
    val foco = remember { FocusRequester() }
    LaunchedEffect(conRespaldo) { foco.requestFocus() }
    Text(
        stringRes(if (conRespaldo) R.string.acceso_respaldo_titulo else R.string.acceso_codigo_titulo),
        style = MaterialTheme.typography.headlineSmall,
        textAlign = TextAlign.Center,
    )
    Spacer(Modifier.height(4.dp))
    Text(
        stringRes(if (conRespaldo) R.string.acceso_respaldo_subtitulo else R.string.acceso_codigo_subtitulo),
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.7f),
        textAlign = TextAlign.Center,
    )
    Spacer(Modifier.height(24.dp))
    OutlinedTextField(
        value = campo,
        onValueChange = {
            val limpio = if (conRespaldo) SegundoPaso.formaDeRespaldo(it.text) else SegundoPaso.soloSeisNumeros(it.text)
            // Si no hubo que darle forma se respeta el cursor (corregir un carácter en medio); si sí, va al final.
            campo = if (limpio == it.text) it else TextFieldValue(limpio, TextRange(limpio.length))
        },
        label = { Text(stringRes(if (conRespaldo) R.string.acceso_respaldo_campo else R.string.acceso_codigo_campo)) },
        singleLine = true,
        // Letra grande y separada: hay que poder ver lo que se escribió.
        textStyle = MaterialTheme.typography.headlineSmall.copy(textAlign = TextAlign.Center, letterSpacing = 4.sp),
        keyboardOptions = KeyboardOptions(
            keyboardType = if (conRespaldo) KeyboardType.Ascii else KeyboardType.NumberPassword,
            capitalization = KeyboardCapitalization.Characters,
            autoCorrectEnabled = false,
            imeAction = ImeAction.Done,
        ),
        keyboardActions = KeyboardActions(onDone = { modelo.verificarCodigo(codigo, conRespaldo) }),
        modifier = Modifier.fillMaxWidth().focusRequester(foco),
    )
    ErrorDeEntrada(estado.error)
    Spacer(Modifier.height(20.dp))
    BotonDeEntrada(
        texto = stringRes(if (estado.cargando) R.string.acceso_comprobando else R.string.acceso_entrar),
        habilitado = !estado.cargando &&
            (if (conRespaldo) SegundoPaso.respaldoCompleto(codigo) else SegundoPaso.codigoCompleto(codigo)),
    ) { modelo.verificarCodigo(codigo, conRespaldo) }
    Spacer(Modifier.height(8.dp))
    EnlaceDeEntrada(stringRes(if (conRespaldo) R.string.acceso_usar_aplicacion else R.string.acceso_usar_respaldo)) {
        conRespaldo = !conRespaldo
        campo = TextFieldValue("")
        modelo.limpiarError()
    }
    EnlaceDeEntrada(stringRes(R.string.acceso_volver_contrasena)) { modelo.cancelarSegundoPaso() }
}

/** «¿Olvidaste tu contraseña?»: el mismo `POST /auth/recuperar` que la web; el enlace abre la página del colegio. */
@Composable
private fun RecuperarContrasena(estado: EstadoPortal, modelo: ModeloPortal, correo: String, alCambiarCorreo: (String) -> Unit) {
    Text(
        stringRes(R.string.acceso_recuperar_titulo),
        style = MaterialTheme.typography.headlineSmall,
        textAlign = TextAlign.Center,
    )
    Spacer(Modifier.height(4.dp))
    Text(
        stringRes(R.string.acceso_recuperar_subtitulo),
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.7f),
        textAlign = TextAlign.Center,
    )
    Spacer(Modifier.height(24.dp))
    if (estado.enlaceEnviado) {
        Text(
            stringRes(R.string.acceso_recuperar_listo),
            style = MaterialTheme.typography.bodyLarge,
            textAlign = TextAlign.Center,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
        Spacer(Modifier.height(20.dp))
        BotonDeEntrada(stringRes(R.string.acceso_volver_entrar), habilitado = true) { modelo.abrirRecuperacion(false) }
        return
    }
    OutlinedTextField(
        value = correo,
        onValueChange = alCambiarCorreo,
        label = { Text(stringRes(R.string.acceso_correo)) },
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Send),
        keyboardActions = KeyboardActions(onSend = { modelo.recuperar(correo) }),
        modifier = Modifier.fillMaxWidth(),
    )
    ErrorDeEntrada(estado.error)
    Spacer(Modifier.height(20.dp))
    BotonDeEntrada(
        texto = stringRes(if (estado.cargando) R.string.acceso_recuperar_enviando else R.string.acceso_recuperar_enviar),
        habilitado = !estado.cargando,
    ) { modelo.recuperar(correo) }
    Spacer(Modifier.height(8.dp))
    EnlaceDeEntrada(stringRes(R.string.acceso_volver_entrar)) { modelo.abrirRecuperacion(false) }
}

@Composable
private fun ErrorDeEntrada(error: String?) {
    error ?: return
    Spacer(Modifier.height(12.dp))
    Text(
        error,
        color = MaterialTheme.colorScheme.error,
        textAlign = TextAlign.Center,
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
    )
}

@Composable
private fun BotonDeEntrada(texto: String, habilitado: Boolean, alTocar: () -> Unit) {
    Button(
        onClick = alTocar,
        enabled = habilitado,
        modifier = Modifier
            .fillMaxWidth()
            // 48 dp es el mínimo táctil. Esta pantalla se usa de pie.
            .height(52.dp),
    ) {
        Text(texto)
    }
}

@Composable
private fun EnlaceDeEntrada(texto: String, alTocar: () -> Unit) {
    TextButton(onClick = alTocar, modifier = Modifier.heightIn(min = 48.dp)) {
        Text(texto)
    }
}

@Composable
private fun stringRes(id: Int): String =
    androidx.compose.ui.res.stringResource(id)
