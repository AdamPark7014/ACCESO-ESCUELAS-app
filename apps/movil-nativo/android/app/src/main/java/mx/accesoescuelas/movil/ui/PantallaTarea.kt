package mx.accesoescuelas.movil.ui

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.SheetValue
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.datos.ArchivoParaSubir
import mx.accesoescuelas.movil.dominio.Colegiaturas
import mx.accesoescuelas.movil.dominio.DetalleDeTarea
import mx.accesoescuelas.movil.dominio.GrupoTarea
import mx.accesoescuelas.movil.dominio.MaterialDeTarea
import mx.accesoescuelas.movil.dominio.MisClases
import mx.accesoescuelas.movil.dominio.PortadaDeLaFamilia
import mx.accesoescuelas.movil.dominio.RelojEscolar
import mx.accesoescuelas.movil.dominio.TareaCompleta
import mx.accesoescuelas.movil.dominio.TareaQueSigue
import java.io.File
import java.time.LocalDate
import androidx.compose.runtime.produceState
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap

/**
 * La tarea a pantalla completa del alumno (boceto `docs/bocetos/app-tarea-alumno`, visto bueno de Adam por tarjeta
 * el 07-12-2026). Arriba, en el color de la materia, quién la pidió, cuándo vence, cuánto vale y cuántos intentos le
 * quedan; debajo, las instrucciones, el material (se abre ahí mismo) y lo hablado con el maestro. «Entregar» queda
 * fijo abajo y abre una hoja con Cámara, Archivo y Escribir.
 *
 * Las reglas no cambian: el servidor revisa el tipo real, los intentos, el cierre y lo tarde (MisClases es el espejo).
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun PantallaTarea(estado: EstadoPortal, modelo: ModeloPortal) {
    val t = estado.tareaAbierta ?: return
    val d = estado.detalleTarea?.takeIf { it.tareaId == t.tareaId }
    val contexto = LocalContext.current
    val zona = RelojEscolar.zonaOSuplente(null)
    val hoy = LocalDate.now(zona)
    var hoja by rememberSaveable(t.tareaId) { mutableStateOf(false) }
    val accion = MisClases.accion(t)
    val titulo = PortadaDeLaFamilia.tituloSinMateria(t.titulo, t.curso)

    BackHandler(enabled = !estado.entregando) { modelo.cerrarEntrega() }
    val teclado = WindowInsets.isImeVisible

    // El material bajado se abre con el visor del sistema una sola vez.
    estado.materialParaAbrir?.let { a ->
        LaunchedEffect(a) { modelo.materialAbierto(AbrirArchivo.abrir(contexto, a)) }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Tarea") },
                navigationIcon = {
                    IconButton(onClick = { modelo.cerrarEntrega() }, enabled = !estado.entregando) {
                        Icon(painterResource(R.drawable.ic_atras), contentDescription = "Atrás")
                    }
                },
            )
        },
        bottomBar = {
            // Con el teclado arriba la barra se quita: el teclado la taparía y le robaría alto al campo del mensaje.
            if (!teclado) Surface(tonalElevation = 3.dp, shadowElevation = 6.dp) {
                Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 16.dp, vertical = 12.dp)) {
                    when {
                        accion == null && t.enPapel -> Text(
                            "Esta tarea se entrega en papel, en clase.",
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.padding(vertical = 12.dp),
                        )
                        accion == null -> Text(
                            "Ya no se aceptan entregas de esta tarea.",
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.padding(vertical = 12.dp),
                        )
                        t.esCuestionario -> Text(
                            "El cuestionario se contesta en la página del colegio, con el reloj a la vista.",
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.padding(vertical = 12.dp),
                        )
                        else -> Button(
                            onClick = { hoja = true },
                            modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                        ) { Text(accion, style = MaterialTheme.typography.titleMedium) }
                    }
                }
            }
        },
    ) { relleno ->
        // Con el teclado arriba (mensaje al maestro) el contenido se recorta sobre él: el campo queda a la vista.
        Column(
            Modifier
                .padding(relleno)
                .consumeWindowInsets(relleno)
                .imePadding()
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Spacer(Modifier.height(4.dp))
            CabezaDeTarea(t, d, titulo, TareaCompleta.chips(t, d, hoy, zona))

            if (t.devuelta && t.observacion != null) {
                TarjetaDeTarea("Tu maestro te pidió corregir") {
                    Text("«${t.observacion}»", fontStyle = FontStyle.Italic, style = MaterialTheme.typography.bodyLarge)
                }
            }

            if (d == null && estado.cargandoDetalle) {
                Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            }
            estado.errorDetalle?.let {
                TarjetaDeTarea("Instrucciones") {
                    Text(it, color = MaterialTheme.colorScheme.error)
                    TextButton(onClick = { modelo.cargarDetalle() }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Reintentar") }
                }
            }

            if (d != null) {
                TarjetaDeTarea("Instrucciones") {
                    Text(
                        d.descripcion ?: "Tu maestro no escribió instrucciones. Si tienes dudas, escríbele abajo.",
                        style = MaterialTheme.typography.bodyLarge,
                        color = if (d.descripcion == null) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                    )
                }

                val materiales = TareaCompleta.materialesAMostrar(d.materiales)
                if (materiales.isNotEmpty()) {
                    TarjetaDeTarea(if (materiales.any { it.deLaTarea }) "Material de la tarea" else "Material del curso") {
                        materiales.forEach { m ->
                            RenglonDeMaterial(m, bajando = estado.bajandoMaterial == m.id) {
                                if (m.nombreArchivo == null && m.url != null) {
                                    val u = Uri.parse(m.url)
                                    if (u.scheme == "https" || u.scheme == "http") {
                                        runCatching { contexto.startActivity(Intent(Intent.ACTION_VIEW, u)) }
                                    }
                                } else {
                                    modelo.abrirMaterial(m)
                                }
                            }
                        }
                        estado.errorMaterial?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                    }
                }

                ConversacionConElMaestro(t, d, estado, modelo)
            }
            Spacer(Modifier.height(16.dp))
        }
    }

    if (hoja) {
        HojaDeEntrega(
            tarea = t,
            titulo = titulo,
            estado = estado,
            piezas = modelo.piezasDeEntrega,
            alEntregar = { archivos, texto -> modelo.entregar(t.tareaId, archivos, texto) },
            alCerrar = {
                if (estado.recibo != null) {
                    // Entregada: de vuelta a donde estaba; la lista ya se puso al día.
                    hoja = false
                    modelo.cerrarEntrega()
                } else {
                    hoja = false
                    modelo.piezasDeEntrega.clear() // «Cancelar» tira lo juntado
                    modelo.limpiarRecibo()
                }
            },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CabezaDeTarea(t: TareaQueSigue, d: DetalleDeTarea?, titulo: String, chips: List<String>) {
    val fondo = ColoresDeMateria.solido(t.curso)
    Column(
        Modifier
            .fillMaxWidth()
            .background(fondo, RoundedCornerShape(16.dp))
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(
            listOfNotNull(t.curso, d?.docente).joinToString(" · ").uppercase(),
            color = Color.White.copy(alpha = 0.92f),
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = 0.4.sp,
        )
        Text(
            titulo,
            color = Color.White,
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.semantics { heading() },
        )
        if (chips.isNotEmpty()) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                chips.forEach {
                    // Vencida: la misma pastilla ámbar que en «Hoy» y en la hoja de entrega (capataz, 07-12-2026).
                    if (it.startsWith("Venció")) MarcaDeTarde(it) else Text(
                        it,
                        color = Color.White,
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier
                            .background(Color.White.copy(alpha = 0.2f), RoundedCornerShape(12.dp))
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun TarjetaDeTarea(titulo: String, contenido: @Composable () -> Unit) {
    Card(Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
        Column(Modifier.padding(horizontal = 16.dp, vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(titulo, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, modifier = Modifier.semantics { heading() })
            contenido()
        }
    }
}

@Composable
private fun RenglonDeMaterial(m: MaterialDeTarea, bajando: Boolean, alAbrir: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .clickable(enabled = !bajando, onClick = alAbrir)
            .padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.size(40.dp).background(MaterialTheme.colorScheme.primaryContainer, RoundedCornerShape(8.dp)),
            contentAlignment = Alignment.Center,
        ) {
            if (TareaCompleta.esEnlace(m)) {
                Icon(painterResource(R.drawable.ic_enlace), contentDescription = null, tint = MaterialTheme.colorScheme.onPrimaryContainer)
            } else {
                Text(TareaCompleta.etiqueta(m), color = MaterialTheme.colorScheme.onPrimaryContainer, fontSize = 11.sp, fontWeight = FontWeight.Bold)
            }
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(m.titulo, style = MaterialTheme.typography.bodyLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
            val pie = when {
                m.nombreArchivo == null && m.url != null -> Uri.parse(m.url).host ?: "Enlace"
                m.bytes != null -> megas(m.bytes)
                else -> null
            }
            pie?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
        if (bajando) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun ConversacionConElMaestro(t: TareaQueSigue, d: DetalleDeTarea, estado: EstadoPortal, modelo: ModeloPortal) {
    var texto by rememberSaveable(t.tareaId) { mutableStateOf("") }
    TarjetaDeTarea("Con tu maestro") {
        if (d.comentariosFallaron) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    "No pudimos traer lo que hablaste con tu maestro.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.error,
                    modifier = Modifier.weight(1f),
                )
                TextButton(onClick = { modelo.cargarDetalle() }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Reintentar") }
            }
        } else if (d.comentarios.isEmpty()) {
            Text(
                "Lo que le escribas aquí solo lo leen tu maestro y tu familia.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        d.comentarios.forEach { c ->
            Row(verticalAlignment = Alignment.Top) {
                val color = if (c.mio) MaterialTheme.colorScheme.primary else ColoresDeMateria.solido(t.curso)
                Box(Modifier.size(32.dp).background(color, CircleShape), contentAlignment = Alignment.Center) {
                    Text(if (c.mio) "Tú" else TareaCompleta.iniciales(c.autor), color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text(c.cuerpo, style = MaterialTheme.typography.bodyMedium)
                    Text(
                        "${c.autor} · ${Colegiaturas.fechaCorta(c.creadoEn)}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
        // Al crecer el mensaje (2.ª, 3.ª línea) el campo y el botón de mandar se mantienen arriba del teclado.
        val alaVista = remember { BringIntoViewRequester() }
        var enfocado by remember { mutableStateOf(false) }
        LaunchedEffect(texto, enfocado) { if (enfocado) { kotlinx.coroutines.delay(150); alaVista.bringIntoView() } }
        Row(Modifier.bringIntoViewRequester(alaVista), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = texto,
                onValueChange = { if (it.length <= 1_000) texto = it }, // el servidor acepta hasta 1,000
                placeholder = { Text("Escríbele a tu maestro") },
                enabled = !estado.escribiendoAlMaestro,
                modifier = Modifier.weight(1f).onFocusChanged { enfocado = it.isFocused },
                maxLines = 4,
            )
            IconButton(
                onClick = { modelo.escribirAlMaestro(texto) { texto = "" } },
                enabled = texto.isNotBlank() && !estado.escribiendoAlMaestro,
                modifier = Modifier.size(48.dp),
            ) {
                if (estado.escribiendoAlMaestro) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
                else Icon(painterResource(R.drawable.ic_enviar), contentDescription = "Mandar a tu maestro")
            }
        }
        estado.errorAlMaestro?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
    }
}


@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HojaDeEntrega(
    tarea: TareaQueSigue,
    titulo: String,
    estado: EstadoPortal,
    /** En el modelo: girar el teléfono no tira las fotos ya tomadas. */
    piezas: androidx.compose.runtime.snapshots.SnapshotStateList<PiezaDeEntrega>,
    alEntregar: (List<ArchivoParaSubir>, String?) -> Unit,
    alCerrar: () -> Unit,
) {
    val contexto = LocalContext.current
    var texto by rememberSaveable { mutableStateOf("") }
    // TEXTO pide escribir: el campo sale abierto. En AMBOS se abre con «Escribir».
    var escribiendo by rememberSaveable { mutableStateOf(tarea.tipoEntrega == "TEXTO") }
    var aviso by remember { mutableStateOf<String?>(null) }
    var leyendo by remember { mutableStateOf(false) }
    // La ruta de la foto pendiente sobrevive a que el sistema cierre la app mientras la cámara está abierta.
    var fotoPendiente by rememberSaveable { mutableStateOf<String?>(null) }
    val alcance = rememberCoroutineScope()
    val pideArchivo = MisClases.pideArchivo(tarea)
    val pideTexto = MisClases.pideTexto(tarea)
    val lleno = piezas.size >= MAX_ARCHIVOS

    fun agregar(lectura: Lectura, esFoto: Boolean) {
        when (lectura) {
            is Lectura.Bien -> piezas += PiezaDeEntrega(lectura.archivo, esFoto)
            is Lectura.Mal -> aviso = lectura.motivo
        }
    }

    /** Lee una foto de la cámara, la agrega con el número que sigue y la borra del teléfono. */
    fun agregarFoto(f: File) {
        leyendo = true
        alcance.launch {
            // El número sigue al más alto: quitar «Foto 2» y tomar otra no deja dos «Foto 3».
            val numero = (piezas.filter { it.esFoto }.mapNotNull { Regex("^Foto (\\d+)").find(it.archivo.nombre)?.groupValues?.get(1)?.toIntOrNull() }.maxOrNull() ?: 0) + 1
            val lectura = withContext(Dispatchers.IO) {
                if (!f.isFile || f.length() == 0L) Lectura.Mal("La cámara no guardó la foto. Vuelve a intentarlo.")
                else if (f.length() > MAX_BYTES) Lectura.Mal("La foto pasa de 25 MB. Tómala con menos resolución.")
                else Lectura.Bien(ArchivoParaSubir("Foto $numero.jpg", "image/jpeg", f.readBytes()))
            }
            f.delete() // ya está en memoria: no se queda en el teléfono
            if (piezas.size < MAX_ARCHIVOS) agregar(lectura, esFoto = true) else aviso = "Solo caben $MAX_ARCHIVOS archivos."
            leyendo = false
        }
    }

    val camara = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        val ruta = fotoPendiente
        fotoPendiente = null
        if (!ok || ruta == null) return@rememberLauncherForActivityResult
        agregarFoto(File(ruta))
    }

    // Si Android cerró la app con la cámara abierta, la foto quedó guardada pero nadie la recogió: al volver a la hoja se
    // ofrece agregarla (solo las de las últimas 2 horas; las vacías de una cámara cancelada se borran).
    var fotosHuerfanas by remember { mutableStateOf<List<File>>(emptyList()) }
    var confirmarDescarte by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        if (fotoPendiente != null) return@LaunchedEffect
        fotosHuerfanas = withContext(Dispatchers.IO) {
            val hace2h = System.currentTimeMillis() - 2L * 60 * 60 * 1000
            File(contexto.cacheDir, "fotos").listFiles()?.filter { it.isFile }?.mapNotNull { f ->
                when {
                    f.length() == 0L -> { f.delete(); null }
                    f.lastModified() >= hace2h -> f
                    else -> null
                }
            }?.sortedBy { it.lastModified() }.orEmpty()
        }
    }

    val selector = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris: List<Uri> ->
        aviso = null
        if (uris.isEmpty()) return@rememberLauncherForActivityResult
        leyendo = true
        alcance.launch {
            for (u in uris) {
                if (piezas.size >= MAX_ARCHIVOS) {
                    aviso = "Solo caben $MAX_ARCHIVOS archivos."
                    break
                }
                agregar(withContext(Dispatchers.IO) { leerArchivo(contexto, u) }, esFoto = false)
            }
            leyendo = false
        }
    }

    fun abrirCamara() {
        aviso = null
        val carpeta = File(contexto.cacheDir, "fotos").apply { mkdirs() }
        // Una foto que quedó de otro día (la app se cerró a media entrega) no se queda en el teléfono.
        val ayer = System.currentTimeMillis() - 24L * 60 * 60 * 1000
        carpeta.listFiles()?.filter { it.lastModified() < ayer }?.forEach { it.delete() }
        val f = File(carpeta, "foto_${System.currentTimeMillis()}.jpg")
        val uri = FileProvider.getUriForFile(contexto, contexto.packageName + AbrirArchivo.SUFIJO_DE_AUTORIDAD, f)
        fotoPendiente = f.absolutePath
        runCatching { camara.launch(uri) }.onFailure {
            fotoPendiente = null
            aviso = "Tu teléfono no tiene una app de cámara disponible. Usa «Archivo»."
        }
    }

    val fotos = piezas.count { it.esFoto }
    val conTexto = pideTexto && texto.isNotBlank()
    val recibo = estado.recibo
    val listo = !estado.entregando && !leyendo && MisClases.puedeEnviar(tarea, piezas.size, if (pideTexto) texto else "")
    // Con fotos, archivos o texto ya puestos, un toque fuera de la hoja o deslizarla no tira el trabajo: se sale con
    // «Cancelar». A medio envío tampoco se cierra (cerrar sin recibo hacía reenviar y duplicar el intento).
    val sePuedeCerrar by rememberUpdatedState(!estado.entregando && (recibo != null || (piezas.isEmpty() && texto.isBlank())))
    val confirmar = remember { { v: SheetValue -> v != SheetValue.Hidden || sePuedeCerrar } }
    val estadoHoja = rememberModalBottomSheetState(skipPartiallyExpanded = true, confirmValueChange = confirmar)

    ModalBottomSheet(onDismissRequest = { if (sePuedeCerrar) alCerrar() }, sheetState = estadoHoja) {
        Column(
            Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .imePadding()
                .padding(horizontal = 20.dp),
        ) {
            Text(
                if (recibo != null) "Entregada" else "Entregar «$titulo»",
                style = MaterialTheme.typography.titleLarge,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.semantics { heading() },
            )
            Spacer(Modifier.height(12.dp))
            Column(
                Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (recibo != null) {
                    val hora = remember(recibo.recibo) {
                        java.time.LocalTime.now().format(java.time.format.DateTimeFormatter.ofPattern("h:mm a", java.util.Locale.forLanguageTag("es-MX")))
                            // «a. m.» ya trae su punto: sin quitarlo la frase acabaría en «a. m..».
                            .removeSuffix(".")
                    }
                    // El título ya dice «Entregada»: aquí no se repite. Lo tarde lleva la pastilla de toda la app.
                    if (recibo.tarde) MarcaDeTarde("Llegó tarde")
                    Text(
                        if (recibo.tarde) "La mandaste a las $hora. Tu maestro ya la puede ver."
                        else "A tiempo, a las $hora. Tu maestro ya la puede ver.",
                        color = if (recibo.tarde) MaterialTheme.colorScheme.onSurface else Acceso.Permitido,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    )
                    if (piezas.isNotEmpty()) {
                        Text("Mandaste:", style = MaterialTheme.typography.bodyMedium)
                        piezas.forEach { p ->
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                MiniaturaDePieza(p, 40.dp)
                                Spacer(Modifier.width(10.dp))
                                Text(p.archivo.nombre, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                    }
                    if (texto.isNotBlank()) Text("Y tu respuesta escrita.", style = MaterialTheme.typography.bodyMedium)
                    // El código se copia con un toque: «Guárdalo» sin forma de guardarlo no servía (capataz, 07-12-2026).
                    val portapapeles = LocalClipboardManager.current
                    var copiado by remember(recibo.recibo) { mutableStateOf(false) }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Recibo: ${recibo.recibo}", fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        TextButton(
                            onClick = { portapapeles.setText(AnnotatedString(recibo.recibo)); copiado = true },
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) { Text(if (copiado) "Copiado" else "Copiar") }
                    }
                    Text("Guárdalo: es la prueba de qué mandaste y a qué hora.", style = MaterialTheme.typography.bodySmall)
                } else {
                    if (fotosHuerfanas.isNotEmpty()) {
                        val n = fotosHuerfanas.size
                        Card(Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(
                                    if (n == 1) "Tienes una foto que tomaste y no se agregó." else "Tienes $n fotos que tomaste y no se agregaron.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    "La app se cerró mientras la cámara estaba abierta.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    fotosHuerfanas.take(4).forEach { MiniaturaDeArchivo(it, 56.dp) }
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                    FilledTonalButton(
                                        onClick = {
                                            val lista = fotosHuerfanas
                                            fotosHuerfanas = emptyList()
                                            lista.forEach { agregarFoto(it) }
                                        },
                                        modifier = Modifier.heightIn(min = 48.dp),
                                    ) { Text(if (n == 1) "Agregarla" else "Agregarlas") }
                                    TextButton(onClick = { confirmarDescarte = true }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Descartar") }
                                }
                                if (confirmarDescarte) {
                                    AlertDialog(
                                        onDismissRequest = { confirmarDescarte = false },
                                        title = { Text(if (n == 1) "¿Borrar la foto?" else "¿Borrar las $n fotos?") },
                                        text = { Text("Se borran del teléfono y no se pueden recuperar.") },
                                        confirmButton = {
                                            TextButton(onClick = {
                                                confirmarDescarte = false
                                                val lista = fotosHuerfanas
                                                fotosHuerfanas = emptyList()
                                                alcance.launch { withContext(Dispatchers.IO) { lista.forEach { it.delete() } } }
                                            }) { Text("Borrar") }
                                        },
                                        dismissButton = { TextButton(onClick = { confirmarDescarte = false }) { Text("Conservar") } },
                                    )
                                }
                            }
                        }
                    }
                    if (tarea.grupo == GrupoTarea.VENCIDA && !tarea.devuelta) MarcaDeTarde("Fuera de plazo")
                    TareaCompleta.avisoAntesDeEnviar(tarea)?.let {
                        Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        val apagado = estado.entregando || leyendo
                        if (pideArchivo) {
                            BotonDeOrigen("Cámara", R.drawable.ic_camara, principal = true, Modifier.weight(1f), enabled = !apagado && !lleno) { abrirCamara() }
                            BotonDeOrigen("Archivo", R.drawable.ic_adjunto, principal = false, Modifier.weight(1f), enabled = !apagado && !lleno) {
                                aviso = null
                                selector.launch(arrayOf("*/*"))
                            }
                        }
                        if (pideTexto) {
                            BotonDeOrigen("Escribir", R.drawable.ic_escribir, principal = !pideArchivo, Modifier.weight(1f), enabled = !apagado) { escribiendo = true }
                        }
                    }
                    if (pideArchivo) {
                        Text(
                            "${MisClases.TEXTO_TIPOS}. Hasta $MAX_ARCHIVOS archivos de 25 MB.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if (leyendo) Text("Leyendo…", style = MaterialTheme.typography.bodySmall)
                    piezas.forEachIndexed { i, p ->
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f), RoundedCornerShape(10.dp))
                                .padding(start = 8.dp, top = 8.dp, bottom = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            // La foto se ve antes de mandarla: el alumno revisa que salió legible.
                            MiniaturaDePieza(p, 48.dp)
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)) {
                                Text(p.archivo.nombre, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyMedium)
                                Text(megas(p.archivo.bytes.size.toLong()), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            IconButton(
                                onClick = { piezas.removeAt(i) },
                                enabled = !estado.entregando,
                                modifier = Modifier.size(48.dp).semantics { contentDescription = "Quitar ${p.archivo.nombre}" },
                            ) { Icon(painterResource(R.drawable.ic_cerrar), contentDescription = null) }
                        }
                    }
                    if (pideTexto && escribiendo) {
                        OutlinedTextField(
                            value = texto,
                            onValueChange = { if (it.length <= 20_000) texto = it },
                            label = { Text(if (tarea.tipoEntrega == "AMBOS") "Tu respuesta (opcional si adjuntas)" else "Tu respuesta") },
                            minLines = 3,
                            enabled = !estado.entregando,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    (aviso ?: estado.errorEntrega)?.let {
                        Text(it, color = MaterialTheme.colorScheme.error, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                    }
                }
            }
            HorizontalDivider(Modifier.padding(top = 16.dp))
            Row(
                Modifier.fillMaxWidth().padding(vertical = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (recibo != null) {
                    Button(onClick = alCerrar, modifier = Modifier.heightIn(min = 48.dp)) { Text("Listo") }
                } else {
                    TextButton(onClick = alCerrar, enabled = !estado.entregando, modifier = Modifier.heightIn(min = 48.dp)) { Text("Cancelar") }
                    Button(
                        onClick = {
                            aviso = null
                            alEntregar(piezas.map { it.archivo }, texto.trim().ifBlank { null }.takeIf { pideTexto })
                        },
                        enabled = listo,
                        modifier = Modifier.heightIn(min = 48.dp),
                    ) {
                        Text(if (estado.entregando) "Enviando…" else TareaCompleta.textoDelBoton(fotos, piezas.size - fotos, conTexto))
                    }
                }
            }
        }
    }
}

/** Miniatura de lo que se va a entregar: la imagen misma si es foto o imagen; si no, el ícono del clip. */
@Composable
private fun MiniaturaDePieza(p: PiezaDeEntrega, tam: androidx.compose.ui.unit.Dp) {
    val esImagen = p.esFoto || p.archivo.tipo.startsWith("image/")
    val imagen by produceState<androidx.compose.ui.graphics.ImageBitmap?>(null, p.archivo) {
        value = if (esImagen) withContext(Dispatchers.IO) { miniatura(p.archivo.bytes, tam.value.toInt() * 3) } else null
    }
    CuadroDeMiniatura(imagen, tam, if (p.esFoto) R.drawable.ic_camara else R.drawable.ic_adjunto)
}

@Composable
private fun MiniaturaDeArchivo(f: File, tam: androidx.compose.ui.unit.Dp) {
    val imagen by produceState<androidx.compose.ui.graphics.ImageBitmap?>(null, f) {
        value = withContext(Dispatchers.IO) { runCatching { miniatura(f.readBytes(), tam.value.toInt() * 3) }.getOrNull() }
    }
    CuadroDeMiniatura(imagen, tam, R.drawable.ic_camara)
}

@Composable
private fun CuadroDeMiniatura(imagen: androidx.compose.ui.graphics.ImageBitmap?, tam: androidx.compose.ui.unit.Dp, icono: Int) {
    Box(
        Modifier.size(tam).clip(RoundedCornerShape(8.dp)).background(MaterialTheme.colorScheme.surfaceVariant),
        contentAlignment = Alignment.Center,
    ) {
        if (imagen != null) {
            androidx.compose.foundation.Image(
                imagen,
                contentDescription = null,
                contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
        } else {
            Icon(painterResource(icono), contentDescription = null, modifier = Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/** Decodifica reducida (nunca la foto de 12 MP completa en memoria) para un cuadro de `lado` px. */
private fun miniatura(bytes: ByteArray, lado: Int): androidx.compose.ui.graphics.ImageBitmap? {
    val medidas = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
    android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size, medidas)
    if (medidas.outWidth <= 0 || medidas.outHeight <= 0) return null
    var muestra = 1
    while (minOf(medidas.outWidth, medidas.outHeight) / (muestra * 2) >= lado) muestra *= 2
    val opciones = android.graphics.BitmapFactory.Options().apply { inSampleSize = muestra }
    val mapa = android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opciones) ?: return null
    return mapa.asImageBitmap()
}

@Composable
private fun BotonDeOrigen(texto: String, icono: Int, principal: Boolean, modifier: Modifier, enabled: Boolean, alTocar: () -> Unit) {
    val fondo = if (principal) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface
    val tinta = if (principal) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.primary
    Surface(
        onClick = alTocar,
        enabled = enabled,
        shape = RoundedCornerShape(14.dp),
        color = fondo,
        contentColor = tinta,
        border = if (principal) null else BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        modifier = modifier.heightIn(min = 80.dp),
    ) {
        Column(
            Modifier.padding(vertical = 14.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically),
        ) {
            Icon(painterResource(icono), contentDescription = null, modifier = Modifier.size(26.dp))
            Text(texto, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
        }
    }
}

private fun megas(bytes: Long): String = when {
    bytes < 1024 * 1024 -> "${(bytes / 1024).coerceAtLeast(1)} KB"
    else -> "%.1f MB".format(bytes / 1024.0 / 1024.0)
}
