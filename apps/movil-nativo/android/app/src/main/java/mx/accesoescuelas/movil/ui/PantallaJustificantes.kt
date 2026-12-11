package mx.accesoescuelas.movil.ui

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.Ausencias
import mx.accesoescuelas.movil.dominio.BorradorDeAusencia
import mx.accesoescuelas.movil.dominio.Comprobantes
import mx.accesoescuelas.movil.dominio.FechasLegibles
import mx.accesoescuelas.movil.dominio.Justificante
import mx.accesoescuelas.movil.dominio.NuevaAusencia
import mx.accesoescuelas.movil.dominio.PortadaDeLaFamilia
import mx.accesoescuelas.movil.dominio.RelojEscolar
import mx.accesoescuelas.movil.dominio.TonoDeEntrada
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

/**
 * Justificantes: la familia avisa que un hijo no vendrá y ve cómo va (por revisar, aprobado, rechazado y por qué).
 * Los topes —de 1 a 5 días, desde ayer— los pone el servidor; aquí salen como guía.
 *
 * Espejo en iOS: `UI/PantallaJustificantes.swift`. Web: `apps/web/app/familia/justificantes/page.tsx`.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaJustificantes(estado: EstadoPortal, modelo: ModeloPortal) {
    val carga = estado.justificantes
    val hoy = RelojEscolar.fechaEscolarDeHoy(RelojEscolar.zonaOSuplente(estado.dia?.zona?.id), Instant.now())
    val lista = remember(carga.datos) {
        carga.datos.orEmpty().sortedWith(compareByDescending<Justificante> { it.desde }.thenByDescending { it.creadoEn })
    }
    var porQuitar by rememberSaveable { mutableStateOf<String?>(null) }
    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()
    var paraJustificante by rememberSaveable { mutableStateOf<String?>(null) }
    var errorDeArchivo by rememberSaveable { mutableStateOf<String?>(null) }
    val elegir = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? ->
        val id = paraJustificante
        paraJustificante = null
        if (uri != null && id != null) {
            alcance.launch {
                leerComprobante(contexto, uri)
                    .onSuccess { modelo.agregarComprobante(id, it) }
                    .onFailure { errorDeArchivo = it.message }
            }
        }
    }

    Scaffold(
        topBar = { BarraDePantalla("Justificantes", { modelo.volver() }) },
        bottomBar = {
            Surface(tonalElevation = 3.dp) {
                Button(
                    onClick = { modelo.abrir(Ruta.NuevoJustificante(estado.dia?.hijos?.singleOrNull()?.alumnoId)) },
                    modifier = Modifier.fillMaxWidth().padding(16.dp).heightIn(min = 52.dp),
                ) { Text("Avisar que no va") }
            }
        },
    ) { relleno ->
        ZonaDeslizable(carga.cargando, { modelo.cargarJustificantes() }, Modifier.padding(relleno)) {
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                estado.ausenciaEnviada?.let { texto ->
                    item { Aviso(texto, Acceso.Permitido, alCerrar = { modelo.cerrarAvisoDeAusencia() }) }
                }
                (estado.errorDeAccion ?: errorDeArchivo)?.let { texto ->
                    item {
                        Aviso(texto, MaterialTheme.colorScheme.error, alCerrar = {
                            modelo.cerrarErrorDeAccion()
                            errorDeArchivo = null
                        })
                    }
                }
                carga.error?.let { texto ->
                    item { Aviso(texto, MaterialTheme.colorScheme.error, alReintentar = { modelo.cargarJustificantes() }) }
                }
                if (carga.datos == null && carga.cargando) item { Cargando() }
                if (carga.datos != null && lista.isEmpty()) {
                    item {
                        EstadoVacio(
                            icono = R.drawable.ic_justificante,
                            modulo = Modulo.SIN_ENTRAR,
                            titulo = "No has avisado ninguna ausencia",
                            texto = "Si tu hijo no va a ir, avísalo aquí y el colegio lo verá.",
                        )
                    }
                }
                items(lista, key = { it.id }) { j ->
                    TarjetaDeJustificante(
                        j = j,
                        hoy = hoy,
                        puedeQuitar = Ausencias.puedeQuitar(j, estado.sesion?.usuarioId),
                        puedeAgregarComprobante = j.estado == "PENDIENTE" && j.registradoPorId == estado.sesion?.usuarioId,
                        ocupado = "quitar:${j.id}" in estado.ocupados || "comprobante:${j.id}" in estado.ocupados,
                        alQuitar = { porQuitar = j.id },
                        alAgregarComprobante = {
                            paraJustificante = j.id
                            errorDeArchivo = null
                            elegir.launch(Comprobantes.TIPOS_QUE_SE_OFRECEN)
                        },
                    )
                }
                item { Spacer(Modifier.height(8.dp)) }
            }
        }
    }

    porQuitar?.let { id ->
        AlertDialog(
            onDismissRequest = { porQuitar = null },
            title = { Text("¿Quitar este aviso?") },
            text = { Text("El colegio dejará de verlo. Si tu hijo no va a ir, tendrás que avisarlo de nuevo.") },
            confirmButton = {
                TextButton(onClick = {
                    porQuitar = null
                    modelo.quitarJustificante(id)
                }) { Text("Quitar", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(onClick = { porQuitar = null }) { Text("Dejarlo") } },
        )
    }
}

private fun tonoDeEstado(j: Justificante): TonoDeEntrada = when (j.estado) {
    "APROBADO" -> TonoDeEntrada.PERMITIDO
    "RECHAZADO" -> TonoDeEntrada.DENEGADO
    else -> TonoDeEntrada.NEUTRO
}

@Composable
private fun TarjetaDeJustificante(
    j: Justificante,
    hoy: String,
    puedeQuitar: Boolean,
    puedeAgregarComprobante: Boolean,
    ocupado: Boolean,
    alQuitar: () -> Unit,
    alAgregarComprobante: () -> Unit,
) {
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(
                        j.alumno?.let { PortadaDeLaFamilia.nombreDePila(it) } ?: "Tu hijo",
                        style = MaterialTheme.typography.titleMedium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        "${FechasLegibles.rango(j.desde, j.hasta, hoy)} · ${j.dias} ${if (j.dias == 1) "día" else "días"}",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
                Pastilla(Ausencias.estadoLegible(j), tonoDeEstado(j))
            }
            Text(
                Ausencias.etiquetaDeCategoria(j.categoria),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            j.notaReservada?.takeIf { it.isNotBlank() }?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, maxLines = 3, overflow = TextOverflow.Ellipsis)
            }
            if (j.estado == "RECHAZADO") {
                Text(
                    "El colegio lo rechazó" + (j.motivoRechazo?.takeIf { it.isNotBlank() }?.let { ": $it" } ?: "."),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.error,
                )
            }
            j.comprobante?.let {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        painterResource(R.drawable.ic_adjunto),
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(
                        "Comprobante: ${it.nombre.ifBlank { "adjunto" }}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            if (ocupado) {
                Row(Modifier.heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
                    Spacer(Modifier.width(10.dp))
                    Text("Un momento…", style = MaterialTheme.typography.bodySmall)
                }
            } else if (puedeQuitar || puedeAgregarComprobante) {
                Row(Modifier.alineadoAlTexto(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (puedeAgregarComprobante) {
                        TextButton(onClick = alAgregarComprobante, modifier = Modifier.heightIn(min = 48.dp)) {
                            Text(if (j.comprobante == null) "Agregar comprobante" else "Cambiar comprobante")
                        }
                    }
                    if (puedeQuitar) {
                        TextButton(onClick = alQuitar, modifier = Modifier.heightIn(min = 48.dp)) {
                            Text("Quitar", color = MaterialTheme.colorScheme.error)
                        }
                    }
                }
            }
        }
    }
}

/* ══════════════════════════════════════════════════════════════════════════
   EL FORMULARIO: «Avisar que no va»
   ══════════════════════════════════════════════════════════════════════════ */

@OptIn(ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun PantallaNuevoJustificante(estado: EstadoPortal, modelo: ModeloPortal, ruta: Ruta.NuevoJustificante) {
    val zona = RelojEscolar.zonaOSuplente(estado.dia?.zona?.id)
    val hoy = remember { RelojEscolar.fechaEscolarDeHoy(zona, Instant.now()) }
    val hijos = estado.hijosDelPortal()

    var alumnoId by rememberSaveable { mutableStateOf(ruta.alumnoId ?: hijos.singleOrNull()?.id) }
    var desde by rememberSaveable { mutableStateOf(hoy) }
    var hasta by rememberSaveable { mutableStateOf(hoy) }
    var categoria by rememberSaveable { mutableStateOf<String?>(null) }
    var nota by rememberSaveable { mutableStateOf("") }
    var archivo by rememberSaveable { mutableStateOf<Uri?>(null) }
    var errorLocal by rememberSaveable { mutableStateOf<String?>(null) }
    var eligiendoFecha by rememberSaveable { mutableStateOf<String?>(null) } // «desde» o «hasta»

    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()
    val elegir = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? ->
        if (uri != null) {
            archivo = uri
            errorLocal = null
        }
    }
    val datosDelArchivo = remember(archivo) { archivo?.let { datosDeArchivo(contexto, it) } }

    val borrador = BorradorDeAusencia(alumnoId, desde, hasta, categoria, nota)
    val guia = NuevaAusencia.guia(borrador, hoy)
    val ocupado = estado.enviandoAusencia

    fun enviar() {
        if (ocupado) return
        errorLocal = null
        // Si falta algo, el modelo lo dice (un solo sitio redacta ese texto).
        val uri = archivo
        if (NuevaAusencia.falta(borrador) != null || uri == null) {
            modelo.avisarAusencia(borrador, null)
            return
        }
        alcance.launch {
            leerComprobante(contexto, uri)
                .onSuccess { modelo.avisarAusencia(borrador, it) }
                .onFailure { errorLocal = it.message }
        }
    }

    Scaffold(
        topBar = { BarraDePantalla("Avisar que no va", { modelo.volver() }) },
        bottomBar = {
            Surface(tonalElevation = 3.dp, modifier = Modifier.imePadding()) {
                Button(
                    onClick = { enviar() },
                    enabled = !ocupado,
                    modifier = Modifier.fillMaxWidth().padding(16.dp).heightIn(min = 52.dp),
                ) {
                    if (ocupado) {
                        CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.onPrimary)
                        Spacer(Modifier.width(10.dp))
                        Text("Avisando…")
                    } else {
                        Text("Avisar al colegio")
                    }
                }
            }
        },
    ) { relleno ->
        Column(
            Modifier
                .padding(relleno)
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            // ¿Quién? Con un solo hijo no se pregunta.
            if (hijos.size > 1) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("¿Quién no va?", style = MaterialTheme.typography.titleSmall)
                    androidx.compose.foundation.layout.FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        hijos.forEach { h ->
                            FilterChip(
                                selected = alumnoId == h.id,
                                onClick = { alumnoId = h.id },
                                label = { Text(h.nombreDePila) },
                            )
                        }
                    }
                }
            } else {
                hijos.firstOrNull()?.let {
                    Text("Para ${it.nombreDePila}", style = MaterialTheme.typography.titleMedium)
                }
            }

            // ¿Cuándo?
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("¿Cuándo?", style = MaterialTheme.typography.titleSmall)
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    OutlinedButton(
                        onClick = { eligiendoFecha = "desde" },
                        modifier = Modifier.weight(1f).heightIn(min = 52.dp),
                    ) { Text("Desde ${FechasLegibles.corta(desde, hoy)}") }
                    OutlinedButton(
                        onClick = { eligiendoFecha = "hasta" },
                        modifier = Modifier.weight(1f).heightIn(min = 52.dp),
                    ) { Text("Hasta ${FechasLegibles.corta(hasta, hoy)}") }
                }
                Text(
                    NuevaAusencia.diasEnPalabras(borrador),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                guia?.let { Aviso(it, Acceso.Retardo) }
            }

            // ¿Por qué?
            Column {
                Text("¿Por qué?", style = MaterialTheme.typography.titleSmall)
                Ausencias.CATEGORIAS.forEach { c ->
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .selectable(selected = categoria == c, role = Role.RadioButton) { categoria = c },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RadioButton(selected = categoria == c, onClick = null)
                        Spacer(Modifier.width(12.dp))
                        Text(Ausencias.etiquetaDeCategoria(c), style = MaterialTheme.typography.bodyLarge)
                    }
                }
                OutlinedTextField(
                    value = nota,
                    onValueChange = { nota = it.take(Ausencias.NOTA_MAXIMA) },
                    label = {
                        Text(if (categoria == Ausencias.CATEGORIA_OTRO) "Cuenta qué pasó (obligatorio)" else "Nota (opcional)")
                    },
                    supportingText = { Text("${nota.length}/${Ausencias.NOTA_MAXIMA} · La lee solo quien revisa en el colegio") },
                    minLines = 2,
                    maxLines = 5,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            // Comprobante, opcional.
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Comprobante (opcional)", style = MaterialTheme.typography.titleSmall)
                if (datosDelArchivo == null) {
                    OutlinedButton(
                        onClick = { elegir.launch(Comprobantes.TIPOS_QUE_SE_OFRECEN) },
                        modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                    ) {
                        Icon(painterResource(R.drawable.ic_adjunto), contentDescription = null, modifier = Modifier.size(20.dp))
                        Spacer(Modifier.width(8.dp))
                        Text("Elegir foto o PDF")
                    }
                    Text(
                        "Una nota del médico, por ejemplo. Hasta 25 MB.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    Card(Modifier.fillMaxWidth()) {
                        Row(Modifier.padding(start = 16.dp, top = 4.dp, bottom = 4.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                            Icon(painterResource(R.drawable.ic_adjunto), contentDescription = null, modifier = Modifier.size(20.dp))
                            Spacer(Modifier.width(10.dp))
                            Column(Modifier.weight(1f)) {
                                Text(datosDelArchivo.nombre, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                datosDelArchivo.bytes?.let {
                                    Text(
                                        Comprobantes.tamanoLegible(it),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                            TextButton(onClick = { archivo = null }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Quitar") }
                        }
                    }
                }
            }

            (errorLocal ?: estado.errorDeAusencia)?.let { Aviso(it, MaterialTheme.colorScheme.error) }
            Spacer(Modifier.height(8.dp))
        }
    }

    eligiendoFecha?.let { cual ->
        val inicial = if (cual == "desde") desde else hasta
        val selector = rememberDatePickerState(initialSelectedDateMillis = milisDeDia(inicial))
        DatePickerDialog(
            onDismissRequest = { eligiendoFecha = null },
            confirmButton = {
                TextButton(onClick = {
                    selector.selectedDateMillis?.let { ms ->
                        val dia = diaDeMilis(ms)
                        val nuevo = if (cual == "desde") NuevaAusencia.conDesde(borrador, dia) else NuevaAusencia.conHasta(borrador, dia)
                        desde = nuevo.desde
                        hasta = nuevo.hasta
                    }
                    eligiendoFecha = null
                }) { Text("Listo") }
            },
            dismissButton = { TextButton(onClick = { eligiendoFecha = null }) { Text("Cancelar") } },
        ) { DatePicker(state = selector) }
    }
}

/** Medianoche UTC del día, que es lo que usa el selector de fechas de Material. */
private fun milisDeDia(iso: String): Long =
    runCatching { LocalDate.parse(iso).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli() }.getOrDefault(System.currentTimeMillis())

private fun diaDeMilis(ms: Long): String = Instant.ofEpochMilli(ms).atZone(ZoneOffset.UTC).toLocalDate().toString()
