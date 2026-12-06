package mx.accesoescuelas.movil.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.AdjuntoDeComunicado
import mx.accesoescuelas.movil.dominio.ComunicadoEnLista
import mx.accesoescuelas.movil.dominio.Comunicados

/* ══════════════════════════════════════════════════════════════════════════
   COMUNICADOS DE LA ESCUELA (familia y alumno)

   Solo se reciben: la lista, uno abierto con sus archivos, y «Enterado» si la
   escuela lo pidió. Redactarlos y ver quién los leyó es trabajo de escritorio.
   ══════════════════════════════════════════════════════════════════════════ */

/* ───────────────────────────── la lista ───────────────────────────── */

/**
 * La lista de comunicados. La familia la tiene como pestaña (`alAtras == null`); el alumno la abre desde «Avisos» y
 * tiene «Atrás».
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaListaDeComunicados(
    estado: EstadoComunicados,
    modelo: ModeloComunicados,
    alAtras: (() -> Unit)?,
    alSalir: () -> Unit,
) {
    if (alAtras != null) BackHandler { alAtras() }
    // Al entrar se pone al día (sin tirar las páginas que ya se recorrieron).
    LaunchedEffect(Unit) { if (modelo.estado.value.pagina <= 1) modelo.cargarLista() }

    val lista = estado.lista
    Scaffold(
        topBar = {
            if (alAtras != null) {
                BarraConAtras(
                    descripcionDeAtras = "Volver a Avisos",
                    alAtras = alAtras,
                    titulo = { Text("Comunicados") },
                    acciones = { AccionesDeCuenta(estado.cargando, { modelo.cargarLista() }, alSalir) },
                )
            } else {
                // La familia llega por la pestaña «Avisos»: el título dice lo mismo.
                TopAppBar(
                    title = { Text("Avisos de la escuela") },
                    actions = { AccionesDeCuenta(estado.cargando, { modelo.cargarLista() }, alSalir) },
                )
            }
        },
    ) { relleno ->
        ZonaDeslizable(estado.cargando, { modelo.cargarLista() }, Modifier.padding(relleno)) {
            Column(Modifier.fillMaxSize()) {
                if (estado.sinSenal) {
                    AvisoEnLinea("Sin conexión. Estás viendo lo último que se guardó.", accion = "Reintentar", alAccion = { modelo.cargarLista() })
                }
                if (lista != null && estado.error != null && !estado.sinPermiso) {
                    AvisoEnLinea(estado.error, esError = true, accion = "Reintentar", alAccion = { modelo.cargarLista() })
                }
                when {
                    estado.sinPermiso -> PantallaDeFallo(estado.error ?: "Tu cuenta no puede ver los comunicados.", Modifier.deslizableParaReintentar())

                    lista == null && estado.cargando -> CargandoConTexto("Cargando los comunicados…")

                    lista == null -> PantallaDeFallo(
                        estado.error ?: "No pudimos traer los comunicados.",
                        Modifier.deslizableParaReintentar(),
                        alReintentar = { modelo.cargarLista() },
                    )

                    lista.isEmpty() -> EstadoVacio(
                        "Todavía no hay comunicados",
                        "Cuando la escuela publique uno, lo verás aquí. Desliza hacia abajo para buscar nuevos.",
                        icono = R.drawable.ic_comunicados,
                        modulo = Modulo.AVISOS,
                        desplazable = true,
                    )

                    else -> LazyColumn(
                        Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 32.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        item(key = "resumen") {
                            Text(
                                when (estado.sinLeer) {
                                    0 -> "Estás al día"
                                    1 -> "Tienes 1 sin leer"
                                    else -> "Tienes ${estado.sinLeer} sin leer"
                                },
                                style = MaterialTheme.typography.titleMedium,
                                modifier = Modifier.semantics { heading() },
                            )
                        }
                        items(lista, key = { it.id }) { c -> TarjetaDeComunicado(c) { modelo.abrir(c.id) } }
                        if (estado.hayMas) {
                            item(key = "mas") {
                                Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                                    if (estado.cargandoMas) {
                                        CircularProgressIndicator(Modifier.padding(8.dp).size(28.dp))
                                    } else {
                                        TextButton(onClick = { modelo.cargarMas() }, modifier = Modifier.heightIn(min = 48.dp)) {
                                            Text("Cargar más comunicados")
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
private fun TarjetaDeComunicado(c: ComunicadoEnLista, alAbrir: () -> Unit) {
    val sinLeer = Comunicados.sinLeer(c)
    val pide = Comunicados.faltaEnterado(c.pideConfirmacion, c.enteradoEn)
    Card(onClick = alAbrir, modifier = Modifier.fillMaxWidth().semantics { contentDescription = Comunicados.descripcionAccesible(c) }) {
        // Lo de dentro no se lee otra vez: la descripción de arriba ya lo dice todo, con el estado.
        Column(Modifier.clearAndSetSemantics { }.padding(16.dp)) {
            Row(verticalAlignment = Alignment.Top) {
                if (sinLeer) {
                    Box(Modifier.padding(top = 7.dp, end = 10.dp).size(10.dp).background(MaterialTheme.colorScheme.primary, CircleShape))
                }
                Text(
                    c.titulo,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = if (sinLeer) FontWeight.Bold else FontWeight.Medium,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (c.adjuntos > 0) {
                    Spacer(Modifier.width(8.dp))
                    Row(Modifier.padding(top = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(painterResource(R.drawable.ic_adjunto), contentDescription = null, modifier = Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                        Spacer(Modifier.width(2.dp))
                        Text("${c.adjuntos}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            if (c.extracto.isNotBlank()) {
                Text(
                    c.extracto,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(top = 4.dp),
                )
            }
            Text(
                Comunicados.lineaDeAutor(c.autor, c.creadoEn),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(top = 8.dp),
            )
            if (pide) {
                Surface(
                    shape = RoundedCornerShape(50),
                    color = MaterialTheme.colorScheme.primaryContainer,
                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                    modifier = Modifier.padding(top = 8.dp),
                ) {
                    Text("Pide enterado", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(horizontal = 10.dp, vertical = 3.dp))
                }
            } else if (c.enteradoEn != null) {
                Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(painterResource(R.drawable.ic_palomita_doble), contentDescription = null, modifier = Modifier.size(18.dp), tint = Acceso.Permitido)
                    Spacer(Modifier.width(6.dp))
                    Text(Comunicados.etiquetaDeEnterado(c.enteradoEn), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}

/* ───────────────────────────── un comunicado ───────────────────────────── */

@Composable
fun PantallaDeComunicado(estado: EstadoComunicados, modelo: ModeloComunicados) {
    BackHandler { modelo.cerrar() }
    val contexto = LocalContext.current
    // El archivo ya bajado se abre una sola vez con el visor del sistema.
    LaunchedEffect(estado.abrirArchivo) {
        val archivo = estado.abrirArchivo ?: return@LaunchedEffect
        if (AbrirArchivo.abrir(contexto, archivo)) modelo.archivoAbierto() else modelo.archivoNoSeAbrio()
    }

    val d = estado.detalle
    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background, contentColor = MaterialTheme.colorScheme.onBackground) {
        Column(
            Modifier
                .fillMaxSize()
                .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom)),
        ) {
            BarraConAtras(
                descripcionDeAtras = "Volver a los comunicados",
                alAtras = { modelo.cerrar() },
                titulo = { Text("Comunicado") },
            )
            when {
                d == null && estado.cargandoDetalle -> CargandoConTexto("Abriendo el comunicado…")

                d == null -> PantallaDeFallo(
                    estado.errorDetalle ?: "No pudimos abrir el comunicado.",
                    alReintentar = { modelo.cargarDetalle() },
                    alVolver = { modelo.cerrar() },
                    etiquetaDeVolver = "Volver a los comunicados",
                )

                else -> {
                    Column(
                        Modifier
                            .weight(1f)
                            .fillMaxWidth()
                            .verticalScroll(rememberScrollState())
                            .padding(horizontal = 16.dp, vertical = 12.dp),
                    ) {
                        Text(d.titulo, style = MaterialTheme.typography.headlineSmall, modifier = Modifier.semantics { heading() })
                        Spacer(Modifier.height(6.dp))
                        Text(
                            Comunicados.lineaDeAutor(d.autor, d.creadoEn),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        val para = Comunicados.resumenDeDestinos(d.destinos)
                        if (para.isNotBlank()) {
                            Text(para, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 2.dp))
                        }
                        HorizontalDivider(Modifier.padding(vertical = 14.dp), color = MaterialTheme.colorScheme.outlineVariant)
                        // Se puede seleccionar y copiar: una fecha de reunión o un teléfono se copian sin escribirlos.
                        SelectionContainer { Text(d.cuerpo, style = MaterialTheme.typography.bodyLarge) }

                        if (d.adjuntos.isNotEmpty()) {
                            Spacer(Modifier.height(20.dp))
                            Text(
                                if (d.adjuntos.size == 1) "Archivo adjunto" else "Archivos adjuntos (${d.adjuntos.size})",
                                style = MaterialTheme.typography.titleMedium,
                                modifier = Modifier.semantics { heading() },
                            )
                            Spacer(Modifier.height(8.dp))
                            d.adjuntos.forEach { a ->
                                FilaDeAdjunto(a, descargando = estado.descargando == a.id, bloqueada = estado.descargando != null) { modelo.abrirAdjunto(a) }
                                Spacer(Modifier.height(8.dp))
                            }
                            estado.errorAdjunto?.let {
                                Text(
                                    it,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.error,
                                    modifier = Modifier.padding(top = 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
                                )
                            }
                        }
                        Spacer(Modifier.height(24.dp))
                    }
                    BarraDeEnterado(d.pideConfirmacion, d.enteradoEn, estado, modelo)
                }
            }
        }
    }
}

@Composable
private fun FilaDeAdjunto(a: AdjuntoDeComunicado, descargando: Boolean, bloqueada: Boolean, alAbrir: () -> Unit) {
    Card(
        onClick = alAbrir,
        enabled = !bloqueada,
        modifier = Modifier
            .fillMaxWidth()
            .semantics {
                contentDescription = "Archivo adjunto: ${a.nombre}, ${Comunicados.etiquetaDeAdjunto(a)}. " +
                    if (descargando) "Descargando" else "Toca para abrirlo"
            },
    ) {
        Row(
            Modifier.clearAndSetSemantics { }.fillMaxWidth().heightIn(min = 64.dp).padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(painterResource(R.drawable.ic_adjunto), contentDescription = null, tint = MaterialTheme.colorScheme.primary)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(a.nombre, style = MaterialTheme.typography.bodyLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(Comunicados.etiquetaDeAdjunto(a), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Spacer(Modifier.width(8.dp))
            if (descargando) {
                CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 3.dp)
            } else {
                Text("Abrir", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
            }
        }
    }
}

/**
 * Abajo y fijo: el botón «Enterado» si la escuela lo pidió y aún no se da; si ya se dio, cuándo. No se pierde al
 * desplazarse por un comunicado largo.
 */
@Composable
private fun BarraDeEnterado(pideConfirmacion: Boolean, enteradoEn: String?, estado: EstadoComunicados, modelo: ModeloComunicados) {
    val falta = Comunicados.faltaEnterado(pideConfirmacion, enteradoEn)
    if (!falta && enteradoEn == null) return
    Surface(Modifier.fillMaxWidth(), tonalElevation = 3.dp, shadowElevation = 6.dp) {
        Column(Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
            if (falta) {
                Text(
                    "La escuela pidió que confirmes que lo leíste.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                estado.errorEnterado?.let {
                    Text(
                        it,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.error,
                        modifier = Modifier.padding(top = 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
                    )
                }
                Button(
                    onClick = { modelo.enterado() },
                    enabled = !estado.confirmando,
                    modifier = Modifier.fillMaxWidth().padding(top = 8.dp).height(52.dp),
                ) {
                    Text(if (estado.confirmando) "Confirmando…" else "Enterado")
                }
            } else if (enteradoEn != null) {
                Row(
                    Modifier.heightIn(min = 48.dp).semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(painterResource(R.drawable.ic_palomita_doble), contentDescription = null, tint = Acceso.Permitido)
                    Spacer(Modifier.width(10.dp))
                    Text(Comunicados.etiquetaDeEnterado(enteradoEn), style = MaterialTheme.typography.titleMedium)
                }
            }
        }
    }
}

/* ───────────────────────────── la entrada del alumno ───────────────────────────── */

/**
 * La tarjeta de «Avisos» del alumno que lleva a los comunicados de la escuela. El alumno no tiene una pestaña más
 * (la barra ya lleva cinco): los comunicados se abren desde aquí y «Atrás» regresa a Avisos.
 */
@Composable
fun EntradaDeComunicados(estado: EstadoComunicados, modelo: ModeloComunicados) {
    LaunchedEffect(Unit) { if (modelo.estado.value.lista == null) modelo.cargarLista() }
    val subtitulo = when {
        estado.sinLeer == 1 -> "1 sin leer"
        estado.sinLeer > 1 -> "${estado.sinLeer} sin leer"
        estado.lista != null -> "Estás al día"
        estado.cargando -> "Buscando…"
        else -> "Toca para ver los comunicados"
    }
    Card(onClick = { modelo.mostrarLista() }, modifier = Modifier.fillMaxWidth().heightIn(min = 64.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(painterResource(R.drawable.ic_comunicados), contentDescription = null, tint = MaterialTheme.colorScheme.primary)
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text("Comunicados de la escuela", style = MaterialTheme.typography.titleMedium)
                Text(subtitulo, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (estado.sinLeer > 0) {
                Spacer(Modifier.width(8.dp))
                ContadorDeNoLeidos(estado.sinLeer)
            }
        }
    }
}
