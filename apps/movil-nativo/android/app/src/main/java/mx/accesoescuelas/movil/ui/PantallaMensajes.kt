package mx.accesoescuelas.movil.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.filter
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.ConversacionEnLista
import mx.accesoescuelas.movil.dominio.ElementoDeChat
import mx.accesoescuelas.movil.dominio.EstadoDeBurbuja
import mx.accesoescuelas.movil.dominio.FechasDeComunicacion
import mx.accesoescuelas.movil.dominio.Mensajes
import java.time.Instant

/* ══════════════════════════════════════════════════════════════════════════
   MENSAJES DIRECTOS (familia y maestro)

   Tres pantallas, como en WhatsApp:
     · la lista de conversaciones (una pestaña del portal),
     · la conversación (pantalla completa; «Atrás» vuelve a la lista),
     · «Nuevo mensaje» (los contactos con quienes se puede hablar).
   La lista y la conversación se ponen al día solas cada 30 y 15 segundos mientras se ven, y no piden nada con la
   app en segundo plano.
   ══════════════════════════════════════════════════════════════════════════ */

private const val SONDEO_DE_LISTA_MS = 30_000L
private const val SONDEO_DE_HILO_MS = 15_000L

/* ───────────────────────────── la lista ───────────────────────────── */

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaListaDeMensajes(estado: EstadoMensajes, modelo: ModeloMensajes, esDocente: Boolean, alSalir: () -> Unit) {
    val snack = remember { SnackbarHostState() }
    LaunchedEffect(estado.avisoBreve) {
        estado.avisoBreve?.let {
            snack.showSnackbar(it)
            modelo.avisoMostrado()
        }
    }
    // Al entrar y al volver a la app se pone al día; después, cada 30 s. Con varias páginas cargadas no se
    // reemplaza lo que la persona ya recorrió.
    val ciclo = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(ciclo) {
        ciclo.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                if (modelo.estado.value.paginaLista <= 1) modelo.cargarLista()
                delay(SONDEO_DE_LISTA_MS)
            }
        }
    }

    val lista = estado.lista
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Mensajes") },
                actions = { AccionesDeCuenta(estado.cargandoLista, { modelo.cargarLista() }, alSalir) },
            )
        },
        floatingActionButton = {
            if (!estado.listaSinPermiso) {
                ExtendedFloatingActionButton(
                    onClick = { modelo.abrirSelector() },
                    icon = { Icon(painterResource(R.drawable.ic_nuevo_mensaje), contentDescription = null) },
                    text = { Text("Nuevo mensaje") },
                )
            }
        },
        snackbarHost = { SnackbarHost(snack) },
    ) { relleno ->
        ZonaDeslizable(estado.cargandoLista, { modelo.cargarLista() }, Modifier.padding(relleno)) {
            Column(Modifier.fillMaxSize()) {
                if (estado.listaSinSenal) {
                    AvisoEnLinea("Sin conexión. Estás viendo lo último que se guardó.", accion = "Reintentar", alAccion = { modelo.cargarLista() })
                }
                if (lista != null && estado.errorLista != null && !estado.listaSinPermiso) {
                    AvisoEnLinea(estado.errorLista, esError = true, accion = "Reintentar", alAccion = { modelo.cargarLista() })
                }
                when {
                    estado.listaSinPermiso ->
                        PantallaDeFallo(estado.errorLista ?: "Tu cuenta no puede usar los mensajes.", Modifier.deslizableParaReintentar())

                    lista == null && estado.cargandoLista -> CargandoConTexto("Cargando tus mensajes…")

                    lista == null -> PantallaDeFallo(
                        estado.errorLista ?: "No pudimos traer tus mensajes.",
                        Modifier.deslizableParaReintentar(),
                        alReintentar = { modelo.cargarLista() },
                    )

                    lista.isEmpty() -> {
                        val (titulo, texto) = Mensajes.vacioDeConversaciones(esDocente)
                        EstadoVacio(titulo, texto, icono = R.drawable.ic_mensajes, modulo = Modulo.MENSAJES, desplazable = true) // «Nuevo mensaje» ya flota abajo
                    }

                    else -> {
                        val ahora = remember(lista) { Instant.now() }
                        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 96.dp)) {
                            items(lista, key = { it.id }) { c -> FilaDeConversacion(c, ahora) { modelo.abrirConversacion(c.id, c.contraparte) } }
                            if (estado.hayMasLista) {
                                item(key = "mas") {
                                    Box(Modifier.fillMaxWidth().padding(12.dp), contentAlignment = Alignment.Center) {
                                        if (estado.cargandoMasLista) {
                                            CircularProgressIndicator(Modifier.size(28.dp))
                                        } else {
                                            TextButton(onClick = { modelo.cargarMasLista() }, modifier = Modifier.heightIn(min = 48.dp)) {
                                                Text("Cargar más conversaciones")
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun FilaDeConversacion(c: ConversacionEnLista, ahora: Instant, alAbrir: () -> Unit) {
    val sinLeer = c.noLeidos > 0
    Column {
        // Una sola frase para el lector de pantalla (quién, cuántos sin leer, qué dijo y cuándo); lo de dentro no
        // se vuelve a leer.
        Box(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 72.dp)
                .clickable(onClickLabel = "Abrir la conversación", onClick = alAbrir)
                .semantics { contentDescription = Mensajes.descripcionAccesible(c, ahora) },
        ) {
        Row(
            Modifier.fillMaxWidth().clearAndSetSemantics { }.padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            AvatarDeContacto(c.contraparte.nombre)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        c.contraparte.nombre,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = if (sinLeer) FontWeight.Bold else FontWeight.Medium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    c.ultimo?.let {
                        Spacer(Modifier.width(8.dp))
                        Text(
                            FechasDeComunicacion.marcaDeLista(it.creadoEn, ahora),
                            style = MaterialTheme.typography.labelMedium,
                            color = if (sinLeer) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                        )
                    }
                }
                if (c.contraparte.detalle.isNotBlank()) {
                    Text(
                        c.contraparte.detalle,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Row(Modifier.padding(top = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                    val ultimo = c.ultimo
                    if (ultimo?.mio == true) {
                        Icon(
                            painterResource(if (ultimo.visto) R.drawable.ic_palomita_doble else R.drawable.ic_palomita),
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                            tint = if (ultimo.visto) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Spacer(Modifier.width(4.dp))
                    }
                    Text(
                        ultimo?.extracto ?: "Todavía sin mensajes",
                        style = MaterialTheme.typography.bodyMedium,
                        color = if (sinLeer) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                        fontWeight = if (sinLeer) FontWeight.SemiBold else FontWeight.Normal,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    if (sinLeer) {
                        Spacer(Modifier.width(8.dp))
                        ContadorDeNoLeidos(c.noLeidos)
                    }
                }
            }
        }
        }
        HorizontalDivider(Modifier.padding(start = 76.dp), color = MaterialTheme.colorScheme.outlineVariant)
    }
}

/* ───────────────────────────── «Nuevo mensaje» ───────────────────────────── */

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaDeContactos(estado: EstadoMensajes, modelo: ModeloMensajes, esDocente: Boolean) {
    BackHandler { modelo.cerrarSelector() }
    var busqueda by rememberSaveable { mutableStateOf("") }
    val contactos = estado.contactos

    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background, contentColor = MaterialTheme.colorScheme.onBackground) {
        Column(
            Modifier
                .fillMaxSize()
                .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom)),
        ) {
            BarraConAtras(
                descripcionDeAtras = "Volver a Mensajes",
                alAtras = { modelo.cerrarSelector() },
                titulo = { Text("Nuevo mensaje") },
            )
            when {
                contactos == null && estado.cargandoContactos -> CargandoConTexto(
                    if (esDocente) "Buscando a las familias de tus grupos…" else "Buscando a los maestros de tus hijos…",
                )

                contactos == null -> PantallaDeFallo(
                    estado.errorContactos ?: "No pudimos traer tus contactos.",
                    alReintentar = { modelo.cargarContactos() },
                    alVolver = { modelo.cerrarSelector() },
                    etiquetaDeVolver = "Volver a Mensajes",
                )

                else -> {
                    estado.errorContactos?.let { AvisoEnLinea(it, esError = true, accion = "Reintentar", alAccion = { modelo.cargarContactos() }) }
                    Mensajes.avisoDeFamiliasSinCuenta(contactos.sinCuenta)?.let { AvisoEnLinea(it) }
                    if (contactos.contactos.isEmpty()) {
                        val (titulo, texto) = Mensajes.vacioDeContactos(esDocente)
                        EstadoVacio(titulo, texto, etiquetaDeAccion = "Volver a Mensajes", alAccionar = { modelo.cerrarSelector() })
                    } else {
                        if (contactos.contactos.size > 5) {
                            OutlinedTextField(
                                value = busqueda,
                                onValueChange = { busqueda = it },
                                label = { Text("Buscar por nombre") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                            )
                        }
                        val visibles = Mensajes.filtrarContactos(contactos.contactos, busqueda)
                        if (visibles.isEmpty()) {
                            EstadoVacio("Nadie coincide con «${busqueda.trim()}»", "Revisa cómo escribiste el nombre.", etiquetaDeAccion = "Borrar la búsqueda", alAccionar = { busqueda = "" })
                        } else {
                            LazyColumn(Modifier.fillMaxSize()) {
                                items(visibles, key = { it.id }) { c ->
                                    Column {
                                        Box(
                                            Modifier
                                                .fillMaxWidth()
                                                .heightIn(min = 64.dp)
                                                .clickable(onClickLabel = "Escribirle") { modelo.abrirConContacto(c) }
                                                .semantics {
                                                    contentDescription = buildString {
                                                        append(c.nombre)
                                                        if (c.detalle.isNotBlank()) append(", ").append(c.detalle)
                                                        if (c.conversacionId != null) append(". Ya tienes una conversación")
                                                    }
                                                },
                                        ) {
                                        Row(
                                            Modifier.fillMaxWidth().clearAndSetSemantics { }.padding(horizontal = 16.dp, vertical = 8.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            AvatarDeContacto(c.nombre, tamano = 44.dp)
                                            Spacer(Modifier.width(12.dp))
                                            Column(Modifier.weight(1f)) {
                                                Text(c.nombre, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                                if (c.detalle.isNotBlank()) {
                                                    Text(c.detalle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                                }
                                            }
                                            if (c.conversacionId != null) {
                                                Spacer(Modifier.width(8.dp))
                                                Text("Ya hablan", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            }
                                        }
                                        }
                                        HorizontalDivider(Modifier.padding(start = 72.dp), color = MaterialTheme.colorScheme.outlineVariant)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

/* ───────────────────────────── la conversación ───────────────────────────── */

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaDeConversacion(estado: EstadoMensajes, modelo: ModeloMensajes) {
    val hilo = estado.hilo ?: return
    BackHandler(enabled = !estado.ocupado) { modelo.cerrarConversacion() }

    val snack = remember { SnackbarHostState() }
    LaunchedEffect(estado.avisoBreve) {
        estado.avisoBreve?.let {
            snack.showSnackbar(it)
            modelo.avisoMostrado()
        }
    }
    // Mientras la conversación se ve, se pone al día cada 15 s; al volver a la app, enseguida.
    val ciclo = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(hilo.clave, ciclo) {
        var primera = true
        ciclo.repeatOnLifecycle(Lifecycle.State.STARTED) {
            if (!primera) modelo.cargarHilo()
            primera = false
            while (true) {
                delay(SONDEO_DE_HILO_MS)
                modelo.cargarHilo()
            }
        }
    }

    val salientes = estado.salientes[hilo.clave].orEmpty()
    val contraparte = hilo.contraparteVisible
    var menu by remember { mutableStateOf(false) }

    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background, contentColor = MaterialTheme.colorScheme.onBackground) {
        Column(
            Modifier
                .fillMaxSize()
                // La barra de arriba maneja su propio inset; abajo, a los lados y sobre el teclado lo maneja esto.
                .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom)),
        ) {
            BarraConAtras(
                descripcionDeAtras = "Volver a Mensajes",
                alAtras = { modelo.cerrarConversacion() },
                titulo = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        AvatarDeContacto(contraparte.nombre, tamano = 36.dp)
                        Spacer(Modifier.width(10.dp))
                        Column {
                            Text(contraparte.nombre, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            if (contraparte.detalle.isNotBlank()) {
                                Text(contraparte.detalle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                },
                acciones = {
                    val convId = hilo.conversacionId
                    if (convId != null) {
                        Box {
                            BotonDeMasOpciones({ menu = true })
                            DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                                DropdownMenuItem(
                                    text = { Text("Reportar conversación") },
                                    onClick = {
                                        menu = false
                                        modelo.pedir(DialogoDeMensajes.Reportar(convId))
                                    },
                                )
                                DropdownMenuItem(
                                    text = { Text("Ocultar conversación") },
                                    onClick = {
                                        menu = false
                                        modelo.pedir(DialogoDeMensajes.OcultarConversacion(convId))
                                    },
                                )
                            }
                        }
                    }
                },
            )

            // El aviso fijo: la escuela conserva la conversación. Siempre a la vista, no se pierde al desplazarse.
            Surface(Modifier.fillMaxWidth(), color = MaterialTheme.colorScheme.surfaceContainerHigh) {
                Text(
                    hilo.cabecera?.avisoEscuela ?: Mensajes.AVISO_POR_OMISION,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
                )
            }
            if (hilo.sinSenal) {
                AvisoEnLinea("Sin conexión. Estás viendo lo último que se guardó; lo que escribas saldrá cuando vuelva la señal.")
            }
            val mensajesAlLado = hilo.mensajes.isNotEmpty() || salientes.isNotEmpty()
            if (hilo.error != null && mensajesAlLado) {
                AvisoEnLinea(hilo.error, esError = true, accion = "Reintentar", alAccion = { modelo.cargarHilo() })
            }

            val elementos = remember(hilo.mensajes, salientes) { Mensajes.elementos(hilo.mensajes, salientes, Instant.now()) }

            Box(Modifier.weight(1f).fillMaxWidth()) {
                when {
                    hilo.cargando && !mensajesAlLado -> CargandoConTexto("Abriendo la conversación…")

                    hilo.error != null && !mensajesAlLado -> PantallaDeFallo(
                        hilo.error,
                        alReintentar = if (hilo.conversacionId != null) ({ modelo.cargarHilo() }) else null,
                        alVolver = { modelo.cerrarConversacion() },
                        etiquetaDeVolver = "Volver a Mensajes",
                    )

                    elementos.isEmpty() -> Text(
                        if (hilo.conversacionId != null) {
                            "No hay mensajes que mostrar en esta conversación."
                        } else {
                            "Todavía no le has escrito a ${contraparte.nombre}. Tu primer mensaje abre la conversación."
                        },
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 32.dp, vertical = 48.dp),
                    )

                    else -> ListaDeBurbujas(hilo, elementos, modelo)
                }
                SnackbarHost(snack, Modifier.align(Alignment.BottomCenter))
            }

            // Abajo: el campo para escribir, o por qué no se puede.
            val bloqueado = hilo.cabecera?.puedeEscribir == false
            val sinCabecera = hilo.cabecera == null && hilo.conversacionId != null && (hilo.cargando || hilo.error != null)
            when {
                bloqueado -> Surface(Modifier.fillMaxWidth(), tonalElevation = 3.dp, shadowElevation = 6.dp) {
                    Text(
                        hilo.cabecera?.motivoBloqueo?.takeIf { it.isNotBlank() } ?: "Esta conversación ya no admite mensajes nuevos.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(16.dp).semantics { liveRegion = LiveRegionMode.Polite },
                    )
                }

                sinCabecera -> Unit
                else -> Redactor(hilo.clave, Mensajes.puedeRedactar(hilo.conversacionId, salientes), modelo)
            }
        }
    }

    DialogosDeMensajes(estado, modelo, contraparte.nombre)
}

@Composable
private fun ListaDeBurbujas(hilo: EstadoDelHilo, elementos: List<ElementoDeChat>, modelo: ModeloMensajes) {
    val estadoLista = rememberLazyListState()
    val total = elementos.size + if (hilo.hayMas) 1 else 0
    val ultimo = elementos.lastOrNull()
    val ultimoEsMio = (ultimo as? ElementoDeChat.Burbuja)?.mio == true

    // ¿Quien lee está en el final? Se mide cuando termina de moverse el dedo, no cuando llega un mensaje: así un
    // mensaje nuevo no le quita el lugar a quien está leyendo lo anterior.
    var alFinal by remember { mutableStateOf(true) }
    LaunchedEffect(estadoLista) {
        snapshotFlow { estadoLista.isScrollInProgress }.filter { !it }.collect { alFinal = !estadoLista.canScrollForward }
    }
    var primeraVez by remember { mutableStateOf(true) }
    LaunchedEffect(ultimo?.clave) {
        if (ultimo == null) return@LaunchedEffect
        if (primeraVez) {
            estadoLista.scrollToItem(total - 1)
            primeraVez = false
        } else if (alFinal || ultimoEsMio) {
            estadoLista.animateScrollToItem(total - 1)
        }
    }

    LazyColumn(Modifier.fillMaxSize(), state = estadoLista, contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp)) {
        if (hilo.hayMas) {
            item(key = "anteriores") {
                Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                    if (hilo.cargandoAnteriores) {
                        CircularProgressIndicator(Modifier.padding(12.dp).size(28.dp))
                    } else {
                        TextButton(onClick = { modelo.cargarAnteriores() }, modifier = Modifier.heightIn(min = 48.dp)) {
                            Text("Cargar mensajes anteriores")
                        }
                    }
                }
            }
        }
        items(elementos, key = { it.clave }) { e ->
            when (e) {
                is ElementoDeChat.Dia -> SeparadorDeDia(e.etiqueta)
                is ElementoDeChat.Burbuja -> BurbujaDeChat(
                    b = e,
                    conversacionId = hilo.conversacionId,
                    alReintentar = { modelo.reintentar(it) },
                    alDescartar = { modelo.descartar(it) },
                    alOcultar = { conv, id -> modelo.pedir(DialogoDeMensajes.OcultarMensaje(conv, id)) },
                )
            }
        }
    }
}

@Composable
private fun SeparadorDeDia(etiqueta: String) {
    Box(Modifier.fillMaxWidth().padding(vertical = 10.dp), contentAlignment = Alignment.Center) {
        Surface(shape = RoundedCornerShape(50), color = MaterialTheme.colorScheme.surfaceContainerHigh) {
            Text(
                etiqueta,
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp).semantics { heading() },
            )
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun BurbujaDeChat(
    b: ElementoDeChat.Burbuja,
    conversacionId: String?,
    alReintentar: (String) -> Unit,
    alDescartar: (String) -> Unit,
    alOcultar: (String, String) -> Unit,
) {
    var menu by remember { mutableStateOf(false) }
    val portapapeles = LocalClipboardManager.current
    val esMia = b.mio
    val fondo = if (esMia) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHighest
    val tinta = if (esMia) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface
    val forma = RoundedCornerShape(
        topStart = 16.dp,
        topEnd = 16.dp,
        bottomStart = if (esMia) 16.dp else 4.dp,
        bottomEnd = if (esMia) 4.dp else 16.dp,
    )
    val pendiente = b.estado == EstadoDeBurbuja.PENDIENTE
    val rechazado = b.estado == EstadoDeBurbuja.RECHAZADO
    val ocultable = b.mensajeId != null && conversacionId != null

    Column(Modifier.fillMaxWidth().padding(top = if (b.inicioDeRacha) 8.dp else 2.dp), horizontalAlignment = if (esMia) Alignment.End else Alignment.Start) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = if (esMia) Arrangement.End else Arrangement.Start) {
            // La burbuja ocupa lo que su texto y, como mucho, el 85 % del ancho: el resto queda libre del otro lado.
            if (esMia) Spacer(Modifier.weight(0.15f))
            Box(Modifier.weight(0.85f, fill = false)) {
                Surface(
                    shape = forma,
                    color = fondo,
                    contentColor = tinta,
                    border = if (esMia) null else BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                ) {
                    Box(
                        Modifier
                            .combinedClickable(
                                onClick = { if (pendiente && b.clienteId != null) alReintentar(b.clienteId) },
                                onClickLabel = if (pendiente) "Reintentar el envío" else null,
                                onLongClick = { menu = true },
                                onLongClickLabel = "Más opciones del mensaje",
                            )
                            .semantics {
                        contentDescription = Mensajes.descripcionDeBurbuja(b)
                        val acciones = ArrayList<CustomAccessibilityAction>()
                        acciones += CustomAccessibilityAction("Copiar el mensaje") {
                            portapapeles.setText(AnnotatedString(b.cuerpo))
                            true
                        }
                        if (ocultable) {
                            acciones += CustomAccessibilityAction("Ocultar para mí") {
                                alOcultar(conversacionId!!, b.mensajeId!!)
                                true
                            }
                        }
                        if (pendiente && b.clienteId != null) {
                            acciones += CustomAccessibilityAction("Reintentar el envío") {
                                alReintentar(b.clienteId)
                                true
                            }
                        }
                        if ((pendiente || rechazado) && b.clienteId != null) {
                            acciones += CustomAccessibilityAction("Descartar el mensaje") {
                                alDescartar(b.clienteId)
                                true
                            }
                        }
                        customActions = acciones
                            },
                    ) {
                    Column(Modifier.clearAndSetSemantics { }.padding(horizontal = 12.dp, vertical = 8.dp)) {
                        Text(b.cuerpo, style = MaterialTheme.typography.bodyLarge)
                        Row(Modifier.align(Alignment.End).padding(top = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                            val leyenda = when (b.estado) {
                                EstadoDeBurbuja.ENVIANDO -> "Enviando…"
                                EstadoDeBurbuja.PENDIENTE, EstadoDeBurbuja.RECHAZADO -> "No se envió"
                                else -> b.hora
                            }
                            Text(
                                leyenda,
                                style = MaterialTheme.typography.labelSmall,
                                color = if (pendiente || rechazado) MaterialTheme.colorScheme.error else tinta.copy(alpha = 0.78f),
                            )
                            if (b.estado == EstadoDeBurbuja.ENVIADO || b.estado == EstadoDeBurbuja.VISTO) {
                                Spacer(Modifier.width(4.dp))
                                Icon(
                                    painterResource(if (b.estado == EstadoDeBurbuja.VISTO) R.drawable.ic_palomita_doble else R.drawable.ic_palomita),
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp),
                                    tint = if (b.estado == EstadoDeBurbuja.VISTO) MaterialTheme.colorScheme.primary else tinta.copy(alpha = 0.78f),
                                )
                            }
                        }
                    }
                    }
                }
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                    DropdownMenuItem(
                        text = { Text("Copiar") },
                        onClick = {
                            menu = false
                            portapapeles.setText(AnnotatedString(b.cuerpo))
                        },
                    )
                    if (ocultable) {
                        DropdownMenuItem(
                            text = { Text("Ocultar para mí") },
                            onClick = {
                                menu = false
                                alOcultar(conversacionId!!, b.mensajeId!!)
                            },
                        )
                    }
                }
            }
            if (!esMia) Spacer(Modifier.weight(0.15f))
        }
        // Lo que no salió se dice y se ofrece resolver, no se deja como una burbuja que parece enviada.
        if (pendiente && b.clienteId != null) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = { alReintentar(b.clienteId) }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Reintentar") }
                TextButton(onClick = { alDescartar(b.clienteId) }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Descartar") }
            }
        }
        if (rechazado && b.clienteId != null) {
            Text(
                b.motivo ?: "El mensaje no se pudo enviar.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.error,
                textAlign = TextAlign.End,
                modifier = Modifier.padding(top = 2.dp, start = 24.dp),
            )
            TextButton(onClick = { alDescartar(b.clienteId) }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Descartar") }
        }
    }
}

/** El campo para escribir, fijo sobre el teclado. */
@Composable
private fun Redactor(claveDeHilo: String, puede: Boolean, modelo: ModeloMensajes) {
    var texto by rememberSaveable(claveDeHilo) { mutableStateOf("") }
    val impedimento = Mensajes.impedimentoParaEnviar(texto)
    val contador = Mensajes.contadorDeLimite(texto)
    val sePasa = texto.trim().length > Mensajes.LIMITE_CUERPO
    Surface(Modifier.fillMaxWidth(), tonalElevation = 3.dp, shadowElevation = 6.dp) {
        Column(Modifier.padding(horizontal = 8.dp, vertical = 6.dp)) {
            if (!puede) {
                Text(
                    "Tu primer mensaje todavía no sale: tócalo para reintentarlo.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                )
            }
            if (contador != null) {
                Text(
                    contador,
                    style = MaterialTheme.typography.labelSmall,
                    color = if (sePasa) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.align(Alignment.End).padding(end = 60.dp).semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
            Row(verticalAlignment = Alignment.Bottom) {
                OutlinedTextField(
                    value = texto,
                    onValueChange = { texto = it },
                    modifier = Modifier.weight(1f),
                    placeholder = { Text("Escribe un mensaje") },
                    maxLines = 5,
                    shape = RoundedCornerShape(24.dp),
                    isError = sePasa,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                )
                Spacer(Modifier.width(6.dp))
                FilledIconButton(
                    onClick = { if (modelo.enviar(texto)) texto = "" },
                    enabled = puede && impedimento == null,
                    modifier = Modifier.padding(bottom = 4.dp).size(48.dp),
                ) {
                    Icon(painterResource(R.drawable.ic_enviar), contentDescription = "Enviar mensaje")
                }
            }
        }
    }
}

/* ───────────────────────────── ocultar y reportar ───────────────────────────── */

@Composable
private fun DialogosDeMensajes(estado: EstadoMensajes, modelo: ModeloMensajes, nombreDeLaOtraPersona: String) {
    when (estado.dialogo) {
        is DialogoDeMensajes.Reportar -> DialogoDeReporte(estado, modelo)

        is DialogoDeMensajes.OcultarConversacion -> AlertDialog(
            onDismissRequest = { modelo.cancelarDialogo() },
            title = { Text("¿Ocultar esta conversación?") },
            text = {
                Column {
                    Text(Mensajes.avisoDeOcultarConversacion(nombreDeLaOtraPersona))
                    estado.errorDelDialogo?.let {
                        Spacer(Modifier.height(8.dp))
                        Text(it, color = MaterialTheme.colorScheme.error, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { modelo.confirmarOcultarConversacion() }, enabled = !estado.ocupado, modifier = Modifier.heightIn(min = 48.dp)) {
                    Text(if (estado.ocupado) "Ocultando…" else "Ocultar conversación")
                }
            },
            dismissButton = {
                TextButton(onClick = { modelo.cancelarDialogo() }, enabled = !estado.ocupado, modifier = Modifier.heightIn(min = 48.dp)) { Text("Cancelar") }
            },
        )

        is DialogoDeMensajes.OcultarMensaje -> AlertDialog(
            onDismissRequest = { modelo.cancelarDialogo() },
            title = { Text("¿Ocultar este mensaje?") },
            text = {
                Column {
                    Text(Mensajes.AVISO_DE_OCULTAR_MENSAJE)
                    estado.errorDelDialogo?.let {
                        Spacer(Modifier.height(8.dp))
                        Text(it, color = MaterialTheme.colorScheme.error, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { modelo.confirmarOcultarMensaje() }, enabled = !estado.ocupado, modifier = Modifier.heightIn(min = 48.dp)) {
                    Text(if (estado.ocupado) "Ocultando…" else "Ocultar para mí")
                }
            },
            dismissButton = {
                TextButton(onClick = { modelo.cancelarDialogo() }, enabled = !estado.ocupado, modifier = Modifier.heightIn(min = 48.dp)) { Text("Cancelar") }
            },
        )

        null -> Unit
    }
}

@Composable
private fun DialogoDeReporte(estado: EstadoMensajes, modelo: ModeloMensajes) {
    var texto by rememberSaveable { mutableStateOf("") }
    var tocado by rememberSaveable { mutableStateOf(false) }
    val impedimento = Mensajes.impedimentoDeReporte(texto)
    val contador = Mensajes.contadorDeLimite(texto, Mensajes.LIMITE_REPORTE)
    AlertDialog(
        onDismissRequest = { modelo.cancelarDialogo() },
        title = { Text("Reportar esta conversación") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                Text(Mensajes.AVISO_DEL_REPORTE, style = MaterialTheme.typography.bodyMedium)
                Spacer(Modifier.height(8.dp))
                Text(Mensajes.AVISO_DE_USO_DEL_REPORTE, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(
                    value = texto,
                    onValueChange = {
                        texto = it
                        tocado = true
                    },
                    label = { Text("¿Qué pasó?") },
                    minLines = 3,
                    maxLines = 8,
                    isError = tocado && impedimento != null,
                    supportingText = {
                        Text(
                            if (tocado && impedimento != null) impedimento else "Obligatorio. Máximo ${Mensajes.LIMITE_REPORTE} caracteres.",
                        )
                    },
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                    modifier = Modifier.fillMaxWidth(),
                )
                if (contador != null) {
                    Text(
                        contador,
                        style = MaterialTheme.typography.labelSmall,
                        color = if (texto.trim().length > Mensajes.LIMITE_REPORTE) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.align(Alignment.End),
                    )
                }
                estado.errorDelDialogo?.let {
                    Spacer(Modifier.height(8.dp))
                    Text(it, color = MaterialTheme.colorScheme.error, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    tocado = true
                    modelo.reportar(texto)
                },
                enabled = !estado.ocupado,
                colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
                modifier = Modifier.heightIn(min = 48.dp),
            ) { Text(if (estado.ocupado) "Enviando…" else "Enviar reporte") }
        },
        dismissButton = {
            TextButton(onClick = { modelo.cancelarDialogo() }, enabled = !estado.ocupado, modifier = Modifier.heightIn(min = 48.dp)) { Text("Cancelar") }
        },
    )
}
