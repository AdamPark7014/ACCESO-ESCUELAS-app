package mx.accesoescuelas.movil.ui

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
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
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.sp
import mx.accesoescuelas.movil.dominio.SegundoPaso
import mx.accesoescuelas.movil.dominio.PortadaDelMaestro
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.res.painterResource
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.repeatOnLifecycle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.datos.AlmacenSesion
import mx.accesoescuelas.movil.datos.AvisosDeSesion
import mx.accesoescuelas.movil.datos.ClienteApi
import mx.accesoescuelas.movil.datos.HijoConSuDia
import mx.accesoescuelas.movil.datos.RepositorioComunicados
import mx.accesoescuelas.movil.datos.RepositorioMensajes
import mx.accesoescuelas.movil.datos.RepositorioPortal
import mx.accesoescuelas.movil.dominio.DestinoDeComunicacion
import mx.accesoescuelas.movil.dominio.DiaDelHijo
import mx.accesoescuelas.movil.dominio.MisAvisos
import mx.accesoescuelas.movil.dominio.EstadoDelDia
import mx.accesoescuelas.movil.dominio.Puntualidad
import mx.accesoescuelas.movil.dominio.RelojEscolar
import kotlinx.coroutines.delay
import java.time.Instant
import kotlin.math.absoluteValue

class ActividadPrincipal : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val almacen = AlmacenSesion(applicationContext)
        val repo = RepositorioPortal(almacen)
        // Comunicados y mensajes directos: una sola API con la sesión de la cuenta; los adjuntos se bajan al
        // cacheDir PRIVADO de la app (nunca a una carpeta pública).
        val comunicacion = ClienteApi.comunicacion { almacen.token() }
        setContent {
            TemaColegio {
                val modelo: ModeloPortal = viewModel(
                    factory = ModeloPortal.Fabrica(repo, almacen),
                )
                val mensajes: ModeloMensajes = viewModel(
                    factory = ModeloMensajes.Fabrica(RepositorioMensajes(comunicacion), almacen),
                )
                val comunicados: ModeloComunicados = viewModel(
                    factory = ModeloComunicados.Fabrica(RepositorioComunicados(comunicacion, cacheDir), almacen),
                )
                Portal(modelo, mensajes, comunicados)
            }
        }
    }
}

@Composable
private fun Portal(modelo: ModeloPortal, mensajes: ModeloMensajes, comunicados: ModeloComunicados) {
    val estado by modelo.estado.collectAsState()
    val msj by mensajes.estado.collectAsState()
    val com by comunicados.estado.collectAsState()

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
    // Los mensajes y comunicados son de quien entró: si cambia la cuenta o se sale, lo anterior se borra.
    LaunchedEffect(estado.sesion?.token) {
        mensajes.alCambiarSesion(estado.sesion?.token)
        comunicados.alCambiarSesion(estado.sesion?.token)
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
    // Al alumno se le pregunta en silencio al entrar: la pestaña aparece solo si el servidor le deja pagar
    // (universidad). En los demás niveles paga la familia y la pestaña no existe para él.
    LaunchedEffect(estado.sesion?.token, alumno) {
        if (alumno && estado.cuenta == null && !estado.cargandoCuenta) modelo.cargarCuenta()
    }
    val conPagos = rol == "TUTOR" ||
        (alumno && !estado.pagosNoAplican && (estado.cuenta != null || estado.errorCuenta != null))
    // Mensajes directos: la familia y el maestro. Comunicados: la familia y el alumno (el maestro los redacta en
    // escritorio; la dirección revisa lo reportado ahí también).
    val conMensajes = rol == "TUTOR" || rol == "DOCENTE"
    val conComunicados = rol == "TUTOR" || alumno
    // La insignia de las pestañas: al abrir, al volver a la app y cada minuto mientras se ve. Sin la app a la vista
    // no se pide nada.
    LaunchedEffect(estado.sesion?.token, rol) {
        if (!conMensajes && !conComunicados) return@LaunchedEffect
        ciclo.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                if (conMensajes) mensajes.cargarResumen()
                if (conComunicados && comunicados.estado.value.pagina <= 1) comunicados.cargarLista()
                delay(60_000)
            }
        }
    }
    // Un aviso que lleva a un comunicado o a una conversación abre ESE registro (lo deja `BuzonDeDestino`).
    LaunchedEffect(estado.sesion?.token, rol) {
        BuzonDeDestino.pendiente.collect { hay ->
            if (hay == null) return@collect
            val destino = BuzonDeDestino.recoger() ?: return@collect
            when (destino) {
                is DestinoDeComunicacion.Comunicado -> if (conComunicados) {
                    if (!alumno) modelo.irA(Pestana.COMUNICADOS)
                    comunicados.abrir(destino.id)
                }

                is DestinoDeComunicacion.Conversacion -> if (conMensajes) {
                    modelo.irA(Pestana.MENSAJES)
                    mensajes.abrirConversacion(destino.id)
                }

                DestinoDeComunicacion.ListaDeComunicados -> if (conComunicados) {
                    if (alumno) comunicados.mostrarLista() else modelo.irA(Pestana.COMUNICADOS)
                }
            }
        }
    }
    // El alumno no tiene «Hoy» (eso es el día de los hijos): su portada son sus clases.
    val inicio = if (alumno) Pestana.CLASES else Pestana.HOY
    val pestana = when {
        alumno && estado.pestana == Pestana.HOY -> Pestana.CLASES
        estado.pestana == Pestana.PAGOS && !conPagos -> inicio
        else -> estado.pestana
    }
    // Atrás desde otra pestaña vuelve a la de inicio, no cierra la app.
    BackHandler(enabled = pestana != inicio) { modelo.irA(inicio) }
    // Calificar es una pantalla completa encima del portal (con su propia barra y
    // su propio «Atrás»). Al salir, el pase de lista queda como estaba: lo marcado
    // y «Ver las restantes» viven en el estado guardado de esta pantalla.
    val guardador = rememberSaveableStateHolder()
    if (rol == "DOCENTE" && estado.calificando != null) {
        PantallaCalificar(estado, modelo)
        return
    }
    // Un comunicado, una conversación y «Nuevo mensaje» también son pantallas completas con su propio «Atrás»; al
    // salir, la pestaña de abajo queda como estaba. El alumno abre la lista de comunicados desde «Avisos».
    if (conComunicados && com.abiertoId != null) {
        PantallaDeComunicado(com, comunicados)
        return
    }
    if (conMensajes && msj.hilo != null) {
        PantallaDeConversacion(msj, mensajes)
        return
    }
    // Tareas, calificaciones y boleta de un hijo: pantalla completa con su «Atrás» a Hoy.
    if (rol == "TUTOR" && estado.hijoAbierto != null) {
        PantallaDelHijo(estado, modelo)
        return
    }
    if (conMensajes && msj.selectorAbierto) {
        PantallaDeContactos(msj, mensajes, esDocente = rol == "DOCENTE")
        return
    }
    if (alumno && com.listaVisible) {
        PantallaListaDeComunicados(com, comunicados, alAtras = { comunicados.ocultarLista() }, alSalir = { modelo.salir() })
        return
    }
    guardador.SaveableStateProvider("portal") {
        Scaffold(
            bottomBar = {
                // Todos los papeles tienen barra: inicio (Hoy, Clases o Mi jornada), Horario y, si pagan, Pagos.
                run {
                    NavigationBar {
                        if (alumno) {
                            NavigationBarItem(
                                selected = pestana == Pestana.CLASES,
                                onClick = { modelo.irA(Pestana.CLASES) },
                                icon = { Icon(painterResource(R.drawable.ic_clases), contentDescription = null) },
                                label = { Text("Clases") },
                                colors = coloresDePestana(Modulo.CLASES),
                            )
                            // A-03: sus calificaciones por materia, sin pasar por el maestro.
                            NavigationBarItem(
                                selected = pestana == Pestana.NOTAS,
                                onClick = { modelo.irA(Pestana.NOTAS) },
                                icon = { Icon(painterResource(R.drawable.ic_notas), contentDescription = null) },
                                label = { Text("Notas") },
                                colors = coloresDePestana(Modulo.NOTAS),
                            )
                            // A-01: los avisos de SU cuenta, con cuántos van sin leer.
                            val sinLeer = MisAvisos.sinLeer(estado.avisos.orEmpty())
                            NavigationBarItem(
                                selected = pestana == Pestana.AVISOS,
                                onClick = { modelo.irA(Pestana.AVISOS) },
                                icon = {
                                    BadgedBox(badge = { if (sinLeer > 0) Badge { Text("$sinLeer") } }) {
                                        Icon(painterResource(R.drawable.ic_avisos), contentDescription = null)
                                    }
                                },
                                label = { Text("Avisos") },
                                colors = coloresDePestana(Modulo.AVISOS),
                                modifier = Modifier.semantics {
                                    contentDescription = if (sinLeer > 0) "Avisos, $sinLeer sin leer" else "Avisos"
                                },
                            )
                        } else {
                            NavigationBarItem(
                                selected = pestana == Pestana.HOY,
                                onClick = { modelo.irA(Pestana.HOY) },
                                icon = { Icon(painterResource(R.drawable.ic_hoy), contentDescription = null) },
                                label = { Text(if (rol == "DOCENTE") "Mi jornada" else "Hoy") },
                                colors = coloresDePestana(Modulo.HOY),
                            )
                            // El maestro: su bandeja de calificar, con cuántas entregas esperan nota.
                            if (rol == "DOCENTE") {
                                val porCalificar = PortadaDelMaestro.totalPorCalificar(estado.jornada?.porCalificar) ?: 0
                                NavigationBarItem(
                                    selected = pestana == Pestana.CALIFICAR,
                                    onClick = { modelo.irA(Pestana.CALIFICAR) },
                                    icon = {
                                        BadgedBox(badge = { if (porCalificar > 0) Badge { Text(if (porCalificar > 99) "99+" else "$porCalificar") } }) {
                                            Icon(painterResource(R.drawable.ic_calificar), contentDescription = null)
                                        }
                                    },
                                    label = { Text("Calificar") },
                                    colors = coloresDePestana(Modulo.NOTAS),
                                    modifier = Modifier.semantics {
                                        contentDescription = if (porCalificar > 0) "Calificar, $porCalificar entregas" else "Calificar"
                                    },
                                )
                            }
                            if (conMensajes) {
                                PestanaDeMensajes(pestana == Pestana.MENSAJES, msj.noLeidos) { modelo.irA(Pestana.MENSAJES) }
                            }
                            if (rol == "TUTOR") {
                                PestanaDeComunicados(pestana == Pestana.COMUNICADOS, com.sinLeer) { modelo.irA(Pestana.COMUNICADOS) }
                            }
                        }
                        NavigationBarItem(
                            selected = pestana == Pestana.HORARIO,
                            onClick = { modelo.irA(Pestana.HORARIO) },
                            icon = { Icon(painterResource(R.drawable.ic_horario), contentDescription = null) },
                            label = { Text("Horario") },
                            colors = coloresDePestana(Modulo.HORARIO),
                        )
                        if (conPagos) {
                            NavigationBarItem(
                                selected = pestana == Pestana.PAGOS,
                                onClick = { modelo.irA(Pestana.PAGOS) },
                                icon = { Icon(painterResource(R.drawable.ic_pagos), contentDescription = null) },
                                label = { Text("Pagos") },
                                colors = coloresDePestana(Modulo.PAGOS),
                            )
                        }
                    }
                }
            },
        ) { relleno ->
            Box(Modifier.padding(bottom = relleno.calculateBottomPadding())) {
                when {
                    conMensajes && pestana == Pestana.MENSAJES ->
                        PantallaListaDeMensajes(msj, mensajes, esDocente = rol == "DOCENTE", alSalir = { modelo.salir() })
                    rol == "TUTOR" && pestana == Pestana.COMUNICADOS ->
                        PantallaListaDeComunicados(com, comunicados, alAtras = null, alSalir = { modelo.salir() })
                    conPagos && pestana == Pestana.PAGOS -> PantallaPagos(estado, modelo)
                    pestana == Pestana.HORARIO -> PantallaHorario(estado, modelo)
                    alumno && pestana == Pestana.NOTAS -> PantallaNotas(estado, modelo)
                    alumno && pestana == Pestana.AVISOS ->
                        PantallaAvisos(estado, modelo, entradaComunicados = { EntradaDeComunicados(com, comunicados) })
                    alumno -> PantallaClases(estado, modelo)
                    // El maestro: pase de lista de sus grupos y lo que le falta calificar.
                    rol == "DOCENTE" && pestana == Pestana.CALIFICAR -> PantallaPorCalificar(estado, modelo)
                    rol == "DOCENTE" -> PantallaMaestro(estado, modelo, mensajesSinLeer = msj.noLeidos)
                    else -> PantallaHoy(estado, modelo)
                }
            }
    }
    }
}

@Composable
private fun PantallaAcceso(estado: EstadoPortal, modelo: ModeloPortal) {
    var correo by rememberSaveable { mutableStateOf("") }
    var contrasena by rememberSaveable { mutableStateOf("") }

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
                        visualTransformation = PasswordVisualTransformation(),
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PantallaHoy(estado: EstadoPortal, modelo: ModeloPortal) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringRes(R.string.hijos_titulo)) },
                actions = {
                    AccionesDeCuenta(estado.cargando, { modelo.refrescar() }, { modelo.salir() })
                },
            )
        },
    ) { relleno ->
        ZonaDeslizable(estado.cargando, { modelo.refrescar() }, Modifier.padding(relleno)) {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp),
            ) {
                val dia = estado.dia
                if (dia == null && estado.cargando) {
                    Spacer(Modifier.height(48.dp))
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                }

                estado.error?.let {
                    Spacer(Modifier.height(12.dp))
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp)) {
                            Text(it, color = MaterialTheme.colorScheme.error)
                            TextButton(onClick = { modelo.refrescar() }) {
                                Text(stringRes(R.string.hijos_reintentar))
                            }
                        }
                    }
                }

                if (dia != null && dia.hijos.isEmpty()) {
                    Spacer(Modifier.height(24.dp))
                    Text(stringRes(R.string.hijos_sin_hijos))
                }

                if (estado.reportesAbiertos) HojaReportes(estado, modelo)

                dia?.hijos?.forEach { hijo ->
                    Spacer(Modifier.height(12.dp))
                    TarjetaHijo(
                        hijo,
                        dia.zona.id,
                        estado.traidoEn ?: Instant.now(),
                        onEscolar = { modelo.abrirHijo(hijo.alumnoId, hijo.nombre) },
                    ) { modelo.abrirFicha(hijo.alumnoId) }
                }

                // Debajo de los hijos, como un renglón de lista y no como enlace suelto arriba.
                if (dia != null && dia.hijos.isNotEmpty()) {
                    Spacer(Modifier.height(12.dp))
                    FilaQueAbre(
                        icono = R.drawable.ic_comunicados,
                        modulo = Modulo.AVISOS,
                        titulo = "Reportes de la escuela",
                        detalle = "Los de conducta que la escuela te compartió",
                        alTocar = { modelo.abrirReportes() },
                    )
                }

                estado.fichaAbierta?.let { abierta ->
                    HojaFichaMedica(
                        nombre = dia?.hijos?.firstOrNull { it.alumnoId == abierta }?.nombre?.substringBefore(' ') ?: "tu hijo",
                        ficha = estado.ficha,
                        cargando = estado.cargandoFicha,
                        error = estado.errorFicha,
                        onReintentar = { modelo.abrirFicha(abierta) },
                        onCerrar = { modelo.cerrarFicha() },
                    )
                }

                Spacer(Modifier.height(32.dp))
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TarjetaHijo(
    hijo: HijoConSuDia,
    zonaId: String,
    ahora: Instant,
    onEscolar: () -> Unit,
    onFicha: () -> Unit,
) {
    val zona = RelojEscolar.zonaOSuplente(zonaId)
    val estado = DiaDelHijo.estado(hijo.marcajes, hijo.cierre, zona, ahora)

    // El niño arriba (iniciales, nombre y grupo en un renglón) y la respuesta
    // a lo ancho debajo. Antes las iniciales flotaban a media tarjeta y todo el
    // texto se apretaba en la columna de la derecha.
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Iniciales(hijo.nombre)
                Spacer(Modifier.size(14.dp))
                Column {
                    Text(hijo.nombre, style = MaterialTheme.typography.titleMedium)
                    Text(
                        hijo.grupo ?: stringRes(R.string.hijos_sin_grupo),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            Spacer(Modifier.height(12.dp))
            Renglon(estado)
            // A 360 px los dos botones no caben en un renglón: el segundo baja, no se corta.
            FlowRow(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                // En universidad el alumno decide quién ve sus datos: el servidor no se los da a la familia.
                if (hijo.nivel != "UNIVERSIDAD") {
                    TextButton(
                        onClick = onEscolar,
                        modifier = Modifier.heightIn(min = 48.dp),
                        contentPadding = PaddingValues(horizontal = 0.dp),
                    ) {
                        Text("Tareas y calificaciones")
                    }
                }
                TextButton(
                    onClick = onFicha,
                    modifier = Modifier.heightIn(min = 48.dp),
                    contentPadding = PaddingValues(horizontal = 0.dp),
                ) {
                    Text("Ficha médica")
                }
            }
        }
    }
}

/**
 * Cierra la frase sin duplicar el punto: `hhmmLegible` ya termina en «a.m.», pero si no
 * pudo leer el dato devuelve el valor crudo y la frase quedaría pegada a la siguiente.
 */
private fun cerrada(frase: String) = if (frase.endsWith(".")) frase else "$frase."

/** La frase que contesta la pregunta, y su color. */
@Composable
private fun Renglon(estado: EstadoDelDia) {
    val (texto, color) = when (estado) {
        // Solo el torniquete: entró, salió o no hay registro (decisión de Adam,
        // 06-12-2026). La asistencia a clase la pasa el maestro y no sale de aquí:
        // nada de «llegó», «no llegó» ni «vino».
        is EstadoDelDia.FinDeSemana ->
            "Fin de semana: no se esperan entradas." to Acceso.SinJuzgar

        is EstadoDelDia.Esperando ->
            // Sin punto final tras la hora: `hhmmLegible` ya devuelve «8:45
            // a.m.» con el suyo, y concatenar otro daba «8:45 a.m..».
            (estado.cierraALas?.let { cerrada("Sin registro de entrada todavía. La entrada cierra a las $it") }
                ?: "Sin registro de entrada todavía.") to Acceso.SinJuzgar

        is EstadoDelDia.SinEntrada ->
            "Sin registro de entrada hoy. La entrada ya cerró." to Acceso.Denegado

        is EstadoDelDia.SoloSalida ->
            (estado.hora?.let { "${cerrada("Salió a las $it")} Sin registro de entrada." }
                ?: "Salió. Sin registro de entrada.") to Acceso.SinJuzgar

        is EstadoDelDia.Entro -> {
            // El semáforo NO se pinta por la marca del colegio. Ver `Tema.kt`.
            val base = when (estado.puntualidad) {
                Puntualidad.PUNTUAL -> "Entró a las ${estado.hora}"
                Puntualidad.RETARDO -> "Entró a las ${estado.hora}, después del cierre de la entrada"
                // Sin hora cuando la puso una persona: decir «entró a las 10:35»
                // sobre un marcaje a mano es afirmar lo que nadie observó.
                Puntualidad.SIN_JUZGAR ->
                    if (estado.horaObservada) "Entró a las ${estado.hora}" else "El colegio registró su entrada a mano"
            }
            val color = when (estado.puntualidad) {
                Puntualidad.PUNTUAL -> Acceso.Permitido
                Puntualidad.RETARDO -> Acceso.Retardo
                Puntualidad.SIN_JUZGAR -> Acceso.SinJuzgar
            }
            // `hora` ya trae «a.m.» con punto; se cierra la frase sin duplicarlo.
            val frase = cerrada(base)
            (estado.salida?.let { cerrada("$frase Salió a las $it") } ?: frase) to color
        }
    }

    Text(
        texto,
        style = MaterialTheme.typography.bodyLarge,
        fontWeight = FontWeight.SemiBold,
        color = color,
    )
}

/**
 * El círculo con las iniciales.
 *
 * No hay fotografía y no es una carencia: esta plataforma **nunca** guarda la
 * cara de un menor (ADR-0005). La foto del enrolamiento viaja al proveedor y se
 * descarta; aquí no hay nada que pintar y el aviso de abajo lo dice en voz alta.
 */
@Composable
private fun Iniciales(nombre: String) {
    val letras = nombre.trim().split(Regex("\\s+"))
        .filter { it.isNotBlank() }
        .take(2)
        .joinToString("") { it.first().uppercase() }
        .ifBlank { "?" }

    // Color derivado del nombre: estable entre arranques y entre hermanos.
    val tono = PALETA[(nombre.hashCode().absoluteValue) % PALETA.size]

    Box(
        Modifier.size(48.dp).background(tono, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Text(letras, color = Color.White, fontWeight = FontWeight.Bold)
    }
}

private val PALETA = listOf(
    Color(0xFF1B4965),
    Color(0xFF5A6672),
    Color(0xFF4A6D7C),
    Color(0xFF6B4F71),
    Color(0xFF2F6D5B),
)

@Composable
private fun stringRes(id: Int): String =
    androidx.compose.ui.res.stringResource(id)
