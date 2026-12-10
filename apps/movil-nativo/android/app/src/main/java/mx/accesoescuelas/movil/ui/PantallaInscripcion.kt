package mx.accesoescuelas.movil.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.layout.LastBaseline
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.Colegiaturas
import mx.accesoescuelas.movil.dominio.Inscripcion
import mx.accesoescuelas.movil.dominio.MateriaInscrita
import mx.accesoescuelas.movil.dominio.MateriaParaInscribir
import mx.accesoescuelas.movil.dominio.MiInscripcion
import mx.accesoescuelas.movil.dominio.ProyeccionDeInscripcion
import mx.accesoescuelas.movil.dominio.SeccionParaInscribir

/**
 * La inscripción del universitario, a pantalla completa sobre el horario (bloque 5). Lo mismo que la web en
 * «Inscripción»: su cita, si algo lo detiene, lo que ya lleva y las secciones de su plan con el porqué cuando no se
 * puede. Pensada para una mano: un botón por sección, de 48 dp, y la baja siempre pregunta antes.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaInscripcion(tenantId: String, modelo: ModeloInscripcion, alCerrar: () -> Unit) {
    val e by modelo.estado.collectAsState()
    BackHandler { if (e.ocupado == null) alCerrar() }
    LaunchedEffect(tenantId) { modelo.cargar(tenantId) }
    val avisos = remember { SnackbarHostState() }
    LaunchedEffect(e.aviso) {
        val a = e.aviso ?: return@LaunchedEffect
        val r = avisos.showSnackbar(
            a.texto,
            actionLabel = a.deshacer?.let { "Deshacer" },
            duration = if (a.deshacer != null) SnackbarDuration.Long else SnackbarDuration.Short,
        )
        modelo.avisoVisto()
        if (r == SnackbarResult.ActionPerformed) a.deshacer?.let { modelo.deshacer(it) }
    }
    var bajaDe by remember { mutableStateOf<MateriaInscrita?>(null) }
    val datos = (e.datos as? MiInscripcion.ConPeriodo)?.p

    // Al bajar, la barra de arriba cambia de tono: sin eso una tarjeta blanca pasaba por debajo sin separación.
    // En horizontal la barra se esconde al bajar: con ella y la de totales quedaba el 60 % para el plan.
    val bajita = LocalConfiguration.current.screenHeightDp < 480
    val conScroll = if (bajita) TopAppBarDefaults.enterAlwaysScrollBehavior() else TopAppBarDefaults.pinnedScrollBehavior()
    Scaffold(
        modifier = Modifier.nestedScroll(conScroll.nestedScrollConnection),
        snackbarHost = {
            // «Deshacer» en el azul de la marca, no en el lila de fábrica de Material (capataz, 09-12-2026).
            // 4 dp + los 12 dp del Snackbar = 16 dp, la misma orilla que la columna; 640 dp como máximo, centrado.
            // El anfitrión pinta el fondo de la página de orilla a orilla: entre el aviso y la barra de totales ya no asoma
            // texto cortado (capataz, 09-12-2026). Vacío no ocupa nada.
            SnackbarHost(avisos, Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.background).wrapContentWidth(Alignment.CenterHorizontally).padding(horizontal = 4.dp).widthIn(max = ANCHO_MAXIMO)) { s ->
                // Claro: tinta con la acción en azul claro. Oscuro: una losa apenas más clara que la página y la acción en
                // el azul de la marca (la losa casi blanca era lo más brillante de la pantalla, capataz 09-12-2026).
                val oscuro = MaterialTheme.colorScheme.surface.luminance() < 0.5f
                Snackbar(
                    s,
                    containerColor = if (oscuro) MaterialTheme.colorScheme.surfaceContainerHighest else MaterialTheme.colorScheme.onSurface,
                    contentColor = if (oscuro) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.surface,
                    actionColor = AZUL_DE_ACCION, // El mismo azul claro en los dos temas: «Deshacer» no se confunde con el mensaje.
                )
            }
        },
        // Créditos y costo siempre a la vista, aunque se baje por el plan (capataz, 07-12-2026).
        bottomBar = { datos?.let { BarraDeTotales(it, guardando = e.ocupado != null, bajita = bajita) } },
        topBar = {
            TopAppBar(
                scrollBehavior = conScroll,
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background,
                    scrolledContainerColor = MaterialTheme.colorScheme.surfaceVariant,
                ),
                navigationIcon = {
                    // No se apaga mientras espera (se veía todo gris); el toque se ignora hasta que termine.
                    IconButton(onClick = { if (e.ocupado == null) alCerrar() }) {
                        Icon(painterResource(R.drawable.ic_atras), contentDescription = "Volver al horario")
                    }
                },
                title = {
                    if (bajita) Text(listOfNotNull("Inscripción", datos?.periodo).joinToString(" · "), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    else Column {
                        Text("Inscripción", maxLines = 1)
                        datos?.let {
                            Text(it.periodo, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                },
            )
        },
    ) { relleno ->
        when {
            e.error != null && datos == null -> Column(Modifier.padding(relleno).fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(e.error!!, color = MaterialTheme.colorScheme.onSurface) // Neutro: el rojo es del semáforo (Tema.kt).
                TextButton(onClick = { modelo.cargar(tenantId, forzar = true) }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Reintentar") }
            }
            e.datos is MiInscripcion.SinPeriodo -> EstadoVacio(
                "No hay inscripción abierta",
                (e.datos as MiInscripcion.SinPeriodo).mensaje,
                modifier = Modifier.padding(relleno),
                icono = R.drawable.ic_horario,
                modulo = Modulo.HORARIO,
            )
            datos == null -> Box(Modifier.padding(relleno).fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    CircularProgressIndicator()
                    Spacer(Modifier.height(12.dp))
                    Text("Trayendo tu inscripción…", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            else -> Contenido(datos, e.ocupado, Modifier.padding(relleno), alBaja = { bajaDe = it }) { s, m ->
                modelo.inscribir(s.id, m.nombre, s.nrc)
            }
        }
    }

    bajaDe?.let { m ->
        AlertDialog(
            onDismissRequest = { bajaDe = null },
            title = { Text("¿Dar de baja ${m.nombre}?") },
            text = { CuerpoDeBaja(datos, m) },
            confirmButton = {
                // La acción que confirma se distingue de «Cancelar» por forma, no por rojo (Adam, 09-12-2026: tono neutro).
                FilledTonalButton(
                    onClick = { bajaDe = null; modelo.baja(m.cursoId, m.nombre, m.nrc) },
                    // Tinta al 10 %: se ve sobre el diálogo en claro y en oscuro (surfaceVariant se perdía en oscuro).
                    colors = ButtonDefaults.filledTonalButtonColors(containerColor = MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurface),
                    border = orillaGris(),
                ) { Text("Dar de baja", fontWeight = FontWeight.SemiBold) }
            },
            dismissButton = { TextButton(onClick = { bajaDe = null }) { Text("Cancelar") } },
        )
    }
}

/** Qué sección se suelta y las cifras de antes y después, alineadas para leerlas de un vistazo. */
@Composable
private fun CuerpoDeBaja(p: ProyeccionDeInscripcion?, m: MateriaInscrita) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(
            listOfNotNull(m.nrc?.let { "NRC $it" }, Inscripcion.horarioLegible(m.horario).takeIf { it.isNotBlank() }).joinToString(" · "),
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (p != null) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                FilaDeCifras("", "Antes", "Después", encabezado = true)
                FilaDeCifras("Créditos", "${p.creditos}", "${(p.creditos - m.creditos).coerceAtLeast(0)}")
                if (p.precioCreditoCentavos > 0) {
                    FilaDeCifras("Costo estimado", Colegiaturas.pesos(p.estimadoCentavos), Colegiaturas.pesos(Inscripcion.estimadoTrasBaja(p, m)))
                }
            }
        }
        Text("Si la sección se llena, puede que ya no vuelvas a entrar.", style = MaterialTheme.typography.bodyMedium)
    }
}

/**
 * Un renglón de la rejilla «Antes | Después»: etiqueta a la izquierda y las dos cifras alineadas a la derecha de su
 * columna, con números tabulares para que las cifras de un renglón y otro caigan una debajo de otra.
 */
@Composable
private fun FilaDeCifras(etiqueta: String, antes: String, despues: String, encabezado: Boolean = false) {
    val gris = MaterialTheme.colorScheme.onSurfaceVariant
    val cifra = (if (encabezado) MaterialTheme.typography.labelMedium else MaterialTheme.typography.bodyMedium).copy(fontFeatureSettings = "tnum")
    Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}) {
        Text(etiqueta, style = MaterialTheme.typography.bodyMedium, color = gris, modifier = Modifier.weight(1f).alignByBaseline())
        Text(antes, style = cifra, color = gris, textAlign = TextAlign.End, modifier = Modifier.weight(1f).alignByBaseline())
        Text(
            despues, style = cifra, textAlign = TextAlign.End,
            color = if (encabezado) gris else MaterialTheme.colorScheme.onSurface,
            fontWeight = if (encabezado) FontWeight.Normal else FontWeight.SemiBold,
            modifier = Modifier.weight(1f).alignByBaseline(),
        )
    }
}

@Composable
private fun Contenido(
    p: ProyeccionDeInscripcion,
    ocupado: String?,
    modifier: Modifier,
    alBaja: (MateriaInscrita) -> Unit,
    alInscribir: (SeccionParaInscribir, MateriaParaInscribir) -> Unit,
) {
    val semestres = Inscripcion.porSemestre(p.materias)
    val sugerida = Inscripcion.sugerida(p)
    // «Mis materias inscritas» empieza plegado: lo primero al abrir es elegir (rediseño aprobado por Adam, 09-12-2026).
    var inscritasAbiertas by rememberSaveable { mutableStateOf(false) }
    // En horizontal o en tableta la columna no se estira: 640 dp centrados, como la barra de abajo.
    Box(modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
    LazyColumn(
        Modifier.fillMaxHeight().widthIn(max = ANCHO_MAXIMO),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item(key = "ventana") { RenglonDeVentana(p) }
        if (p.bloqueos.isNotEmpty()) item(key = "bloqueos") { TarjetaDeBloqueos(p) }
        if (p.inscritas.isNotEmpty()) item(key = "inscritas") {
            TarjetaDeInscritas(p, ocupado, abiertas = inscritasAbiertas, alAlternar = { inscritasAbiertas = !inscritasAbiertas }, alBaja = alBaja)
        }
        item(key = "plan") {
            Titulo(p.plan?.let { "Materias de tu plan" } ?: "Materias", p.plan ?: "No tienes plan de estudios asignado: pide a control escolar que te lo asigne.")
        }
        semestres.forEach { (semestre, materias) ->
            item(key = "s-$semestre") {
                Text(
                    "SEMESTRE $semestre",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 8.dp).semantics { heading() },
                )
            }
            items(materias, key = { "m-" + it.materiaId }) { m -> TarjetaDeMateria(p, m, ocupado, sugerida, alInscribir) }
        }
    }
    }
}

/** Azul claro de «Deshacer» sobre el aviso, en claro y en oscuro (≥ 7:1 sobre la tinta y sobre la losa oscura). */
private val AZUL_DE_ACCION = androidx.compose.ui.graphics.Color(0xFF8DC2FF)

/** Ancho máximo de la columna y de la barra de totales en horizontal y en tableta. */
private val ANCHO_MAXIMO = 640.dp

/**
 * La orilla de los botones grises: `outline` da 3.5:1 contra la tarjeta en claro y 4.8:1 en oscuro. Solo el relleno
 * gris se quedaba en 1.2:1 y el botón se leía como etiqueta (capataz, 09-12-2026).
 */
@Composable
private fun orillaGris(): BorderStroke = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)

/** Una orilla fina en los dos temas: blanco sobre papel también se perdía (1.1:1, capataz 09-12-2026). */
@Composable
private fun borde(): BorderStroke = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)

@Composable
private fun Tarjeta(contenido: @Composable () -> Unit) {
    Card(
        Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = borde(),
    ) { contenido() }
}

@Composable
private fun Titulo(texto: String, sub: String?) {
    // Títulos de sección en titleMedium: el único texto grande es el de la barra de arriba (capataz, 08-12-2026).
    // Encabezado de bloque un escalón arriba de la materia (20 sp contra 16): antes pesaban igual (capataz, 09-12-2026).
    Column(Modifier.padding(top = 12.dp)) {
        Text(texto, style = MaterialTheme.typography.titleLarge.copy(fontSize = 20.sp), fontWeight = FontWeight.Medium, modifier = Modifier.semantics { heading() })
        sub?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
    }
}

/** El estado de la ventana en un solo renglón, sin tarjeta: «Abierta hasta el 12 dic · bajas al 17 dic». */
@Composable
private fun RenglonDeVentana(p: ProyeccionDeInscripcion) {
    // «Abierta» es el estado y pesa; las fechas van detrás en gris.
    val linea = Inscripcion.lineaDeVentana(p)
    val tinta = MaterialTheme.colorScheme.onSurface
    Text(
        buildAnnotatedString {
            if (p.ventanaAbierta && linea.startsWith("Abierta")) {
                withStyle(SpanStyle(color = tinta, fontWeight = FontWeight.Medium)) { append("Abierta") }
                append(linea.removePrefix("Abierta"))
            } else withStyle(SpanStyle(color = tinta, fontWeight = FontWeight.SemiBold)) { append(linea) }
        },
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(vertical = 4.dp),
    )
}

/**
 * Lo que impide inscribirse, en tono neutro: el rojo, el ámbar y el verde son del semáforo de acceso (Tema.kt) y aquí
 * no se prestan. La salida va en cada renglón.
 */
@Composable
private fun TarjetaDeBloqueos(p: ProyeccionDeInscripcion) {
    Surface(color = MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurfaceVariant, shape = RoundedCornerShape(12.dp)) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                if (p.bloqueos.size == 1) "Tienes un bloqueo" else "Tienes ${p.bloqueos.size} bloqueos",
                style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface,
            )
            p.bloqueos.forEach { b ->
                Text(
                    b.descripcion + if (b.automatico) " Se quita solo en cuanto el pago se registra." else " Acude a control escolar para liberarlo.",
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
        }
    }
}

/**
 * «Mis materias inscritas», plegado en un renglón de 56 dp con lo que lleva; al abrirlo, cada materia en una fila con
 * «Dar de baja» en tono neutro a la derecha (Adam, 09-12-2026: «baja en tono neutro»). La confirmación y «Deshacer»
 * siguen igual.
 */
@Composable
private fun TarjetaDeInscritas(
    p: ProyeccionDeInscripcion,
    ocupado: String?,
    abiertas: Boolean,
    alAlternar: () -> Unit,
    alBaja: (MateriaInscrita) -> Unit,
) {
    Tarjeta {
        Column {
            Row(
                Modifier.fillMaxWidth().heightIn(min = 56.dp)
                    .clickable(onClickLabel = if (abiertas) "Ocultar materias inscritas" else "Ver materias inscritas", onClick = alAlternar)
                    .semantics { stateDescription = if (abiertas) "Desplegada" else "Plegada" }
                    .padding(start = 16.dp, end = 4.dp, top = 8.dp, bottom = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text("Mis materias inscritas", style = MaterialTheme.typography.titleLarge.copy(fontSize = 20.sp), fontWeight = FontWeight.Medium, modifier = Modifier.semantics { heading() })
                    Text(Inscripcion.resumenInscritas(p), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
                // Chevron que gira, con la orilla derecha alineada a los botones (16 dp); todo el renglón es el blanco.
                val giro by animateFloatAsState(if (abiertas) 180f else 0f, label = "giro")
                Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) {
                    Icon(painterResource(R.drawable.ic_desplegar), contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.rotate(giro))
                }
            }
            AnimatedVisibility(visible = abiertas) {
                Column(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 8.dp)) {
                    p.inscritas.forEach { m ->
                        HorizontalDivider()
                        Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(m.nombre, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                                // Horario en un renglón y «NRC · maestro» en otro: juntos se partían a media cifra.
                                Text(Inscripcion.horarioLegible(m.horario), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text(
                                    listOfNotNull(m.nrc?.let { "NRC $it" }, m.docente).joinToString(" · "),
                                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            if (p.bajasAbiertas) {
                                // Tonal en gris (Adam, 09-12-2026: «baja en tono neutro»): la misma forma que «Inscribirme», sin
                                // azul ni rojo. Mientras algo se guarda no se apaga; el toque se ignora (como «Inscribirme»).
                                FilledTonalButton(
                                    onClick = { if (ocupado == null) alBaja(m) },
                                    modifier = Modifier.semantics {
                                        contentDescription = "Dar de baja ${m.nombre}"
                                        if (ocupado != null) disabled()
                                    },
                                    colors = ButtonDefaults.filledTonalButtonColors(containerColor = MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurface),
                                    border = orillaGris(),
                                    contentPadding = PaddingValues(horizontal = 16.dp),
                                ) { Text(if (ocupado == m.cursoId) "Dando de baja…" else "Dar de baja", maxLines = 1) }
                            }
                        }
                    }
                    Text(
                        "Para cambiar de sección, da de baja y elige otra.",
                        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 4.dp),
                    )
                }
            }
        }
    }
}

/** La barra fija de abajo: créditos con su avance y el costo estimado. Se lee, no se pulsa. */
@Composable
private fun BarraDeTotales(p: ProyeccionDeInscripcion, guardando: Boolean, bajita: Boolean) {
    // En horizontal (poca altura) la barra va en una sola fila: con tres renglones se comía la cuarta parte. Mientras se
    // guarda una alta, baja o «Deshacer», la barra lo dice y su avance corre (antes no había ninguna señal).
    // Fondo `surfaceContainerLow` sin elevación tonal: la elevación le metía el azul de la marca y la barra quedaba fría
    // junto al papel cálido (capataz, 09-12-2026).
    val gris = MaterialTheme.colorScheme.onSurfaceVariant
    val cifra = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = "tnum", fontWeight = FontWeight.Bold)
    val nota = MaterialTheme.typography.labelMedium.copy(fontFeatureSettings = "tnum")
    val creditos = Inscripcion.textoCreditos(p) + if (guardando) " · guardando…" else ""
    val porCredito = if (p.precioCreditoCentavos > 0) "${Colegiaturas.pesos(p.precioCreditoCentavos)} por crédito" else null
    val avance: @Composable (Modifier) -> Unit = { mod ->
        // La pista en gris medio: la de antes casi no se veía (1.3:1) y no se leía cuánto falta.
        val pista = MaterialTheme.colorScheme.outline.copy(alpha = 0.35f)
        if (guardando) LinearProgressIndicator(mod.height(6.dp), trackColor = pista)
        else LinearProgressIndicator(
            progress = { (p.creditos.toFloat() / p.creditosMax.coerceAtLeast(1)).coerceIn(0f, 1f) },
            modifier = mod.height(6.dp),
            trackColor = pista,
            drawStopIndicator = {},
        )
    }
    Surface(color = MaterialTheme.colorScheme.surfaceContainerLow, shadowElevation = 6.dp) {
        Column(Modifier.navigationBarsPadding()) {
            // Una línea arriba: sin ella la barra y la página se leían como bandas planas.
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            val ancho = Modifier.fillMaxWidth().wrapContentWidth(Alignment.CenterHorizontally).widthIn(max = ANCHO_MAXIMO).fillMaxWidth()
            if (bajita) {
                Row(ancho.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(creditos, style = cifra, modifier = Modifier.alignByBaseline().semantics { liveRegion = LiveRegionMode.Polite })
                    Spacer(Modifier.width(12.dp))
                    avance(Modifier.weight(1f))
                    Spacer(Modifier.width(20.dp))
                    Text("Costo estimado ", style = nota, color = gris, modifier = Modifier.alignByBaseline())
                    Text(Colegiaturas.pesos(p.estimadoCentavos), style = cifra, modifier = Modifier.alignByBaseline())
                    porCredito?.let { Text(" · $it", style = nota, color = gris, modifier = Modifier.alignByBaseline()) }
                }
            } else Column(ancho.padding(horizontal = 16.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                // Primer renglón: la cuenta de créditos y el costo sobre la misma línea base (antes 6 dp de diferencia).
                Row(Modifier.fillMaxWidth()) {
                    Text(creditos, style = cifra, modifier = Modifier.weight(1f).alignBy(LastBaseline).semantics { liveRegion = LiveRegionMode.Polite })
                    Column(Modifier.alignBy(LastBaseline), horizontalAlignment = Alignment.End) {
                        Text("Costo estimado", style = nota, color = gris)
                        Text(Colegiaturas.pesos(p.estimadoCentavos), style = cifra)
                    }
                }
                // Segundo renglón: el avance y el precio por crédito, centrados entre sí.
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    avance(Modifier.weight(1f))
                    porCredito?.let {
                        Spacer(Modifier.width(20.dp))
                        Text(it, style = nota, color = gris)
                    }
                }
            }
        }
    }
}

@Composable
private fun TarjetaDeMateria(
    p: ProyeccionDeInscripcion,
    m: MateriaParaInscribir,
    ocupado: String?,
    sugerida: String?,
    alInscribir: (SeccionParaInscribir, MateriaParaInscribir) -> Unit,
) {
    val faltan = Inscripcion.faltan(m)
    val visibles = Inscripcion.seccionesVisibles(p, m)
    val propia = visibles.firstOrNull { it.inscrita }
    Tarjeta {
        Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = if (propia != null) 14.dp else 6.dp)) {
            // La materia ya inscrita queda en un renglón: nombre, créditos y «Tu sección» (horario y maestro están en
            // «Mis materias inscritas»).
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    // 18 sp: la materia pesa más que el horario de sus secciones (16 sp Medium).
                    Text(m.nombre, style = MaterialTheme.typography.titleMedium.copy(fontSize = 18.sp), fontWeight = FontWeight.SemiBold)
                    Text(
                        listOfNotNull(m.clave, "${m.creditos} créditos", if (m.obligatoria) "obligatoria" else "optativa").joinToString(" · "),
                        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                propia?.let { Inscrita("Inscrita · " + (it.nrc?.let { n -> "NRC $n" } ?: it.nombre), Modifier.padding(start = 12.dp)) }
            }
            // Un solo motivo por materia, el primero que detiene: sin el prerrequisito no se listan secciones (todas dirían
            // lo mismo, o un tope que ya no importa).
            when {
                propia != null -> Unit
                faltan.isNotEmpty() -> Aviso("Antes necesitas acreditar ${faltan.joinToString(", ")}.", Modifier.padding(top = 10.dp, bottom = 8.dp), icono = R.drawable.ic_candado)
                m.secciones.isEmpty() -> Aviso("Sin secciones abiertas este periodo.", Modifier.padding(top = 10.dp, bottom = 8.dp))
                else -> visibles.forEach { s -> FilaDeSeccion(p, m, s, ocupado, sugerida, alInscribir) }
            }
        }
    }
}

/**
 * Una sección en una fila compacta: días y horas, «NRC · maestro · lugares» y, a la derecha, «Inscribirme» (lleno solo
 * en la sugerida). Si no se puede, sin botón: el horario se atenúa y el porqué va debajo (rediseño, 09-12-2026).
 */
@Composable
private fun FilaDeSeccion(
    p: ProyeccionDeInscripcion,
    m: MateriaParaInscribir,
    s: SeccionParaInscribir,
    ocupado: String?,
    sugerida: String?,
    alInscribir: (SeccionParaInscribir, MateriaParaInscribir) -> Unit,
) {
    val sePuede = Inscripcion.sePuede(p, s)
    HorizontalDivider(Modifier.padding(top = 6.dp))
    Row(Modifier.fillMaxWidth().heightIn(min = 72.dp).padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(
                Inscripcion.horarioLegible(s.horario),
                // Sin atenuar: la hora es justo lo que explica el choque. Un peso abajo del nombre de la materia.
                style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium,
            )
            Text(
                listOfNotNull(s.nrc?.let { "NRC $it" }, s.docente ?: "Maestro por asignar").joinToString(" · "),
                style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(Inscripcion.lugares(s.lugares).replaceFirstChar { it.uppercase() }, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (sePuede) {
            Spacer(Modifier.width(12.dp))
            BotonInscribir(
                ocupado == s.id, lleno = s.id == sugerida, activo = ocupado == null,
                descripcion = "Inscribirme a ${m.nombre}, " + listOfNotNull(s.nrc?.let { "NRC $it" }, Inscripcion.horarioLegible(s.horario)).joinToString(", "),
            ) { alInscribir(s, m) }
        }
    }
    // El porqué no se puede y, si choca, la salida, en un solo aviso: «Choca con… Sí cabe la NRC 1006 (…).»
    Inscripcion.motivoVisible(s)?.let { motivo ->
        val salida = Inscripcion.alternativa(p, m, s)?.let { " " + Inscripcion.textoAlternativa(it) } ?: ""
        Aviso(motivo + salida, Modifier.padding(bottom = 8.dp), icono = if (Inscripcion.esChoque(s)) R.drawable.ic_choque else R.drawable.ic_info)
    }
}

/**
 * «Inscribirme» compacto, a la derecha de su fila: 40 dp de alto a la vista y 48 dp para el dedo. Un solo botón lleno
 * en la pantalla (la sección sugerida); los demás, tonales. El que espera conserva su color y gira.
 */
@Composable
private fun BotonInscribir(esperando: Boolean, lleno: Boolean, activo: Boolean, descripcion: String, alPulsar: () -> Unit) {
    // 40 dp a la vista; Material ya da 48 dp de toque. TalkBack oye a qué sección, no seis «Inscribirme» iguales.
    val modificador = Modifier.semantics {
        contentDescription = descripcion
        if (esperando) stateDescription = "Inscribiendo"
        if (!activo && !esperando) disabled()
    }
    val relleno = PaddingValues(horizontal = 16.dp)
    // El texto se queda (transparente) mientras gira: así el botón no cambia de ancho al esperar (capataz, 09-12-2026).
    val contenido: @Composable () -> Unit = {
        Box(contentAlignment = Alignment.Center) {
            Text("Inscribirme", maxLines = 1, modifier = Modifier.alpha(if (esperando) 0f else 1f))
            if (esperando) CircularProgressIndicator(Modifier.size(22.dp), color = LocalContentColor.current, strokeWidth = 3.dp)
        }
    }
    // Mientras otra sección espera, los demás conservan su color (antes toda la pantalla parpadeaba en gris) y el toque
    // se ignora; el modelo tampoco acepta dos a la vez.
    val pulsar = { if (activo && !esperando) alPulsar() }
    if (lleno) Button(onClick = pulsar, modifier = modificador, contentPadding = relleno) { contenido() }
    else FilledTonalButton(onClick = pulsar, modifier = modificador, contentPadding = relleno) { contenido() }
}

/**
 * Por qué no se puede (prerrequisito, choque, cupo): una sola pastilla, en tono neutro. Ni ámbar ni rojo: son del
 * semáforo de acceso (Tema.kt).
 */
@Composable
private fun Aviso(texto: String, modifier: Modifier = Modifier, icono: Int = R.drawable.ic_info) {
    // Fondo tonal sin orilla y con ícono de información: con orilla parecía un campo o un botón apagado (capataz,
    // 09-12-2026). El texto en gris, un escalón abajo del horario.
    Row(
        modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(12.dp)).padding(12.dp),
        verticalAlignment = Alignment.Top,
    ) {
        // El ícono distingue sin color: candado (bloqueada), calendario tachado (choca), información (lo demás).
        Icon(painterResource(icono), contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(10.dp))
        Text(texto, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/**
 * Un estado que se lee, no se pulsa: palomita azul y texto gris, sin relleno. Con fondo se confundía con
 * los botones tonales de «Inscribirme» (capataz, 09-12-2026).
 */
@Composable
private fun Inscrita(texto: String, modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Icon(painterResource(R.drawable.ic_palomita), contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(6.dp))
        // El texto en gris: el azul queda para lo que se toca (capataz, 09-12-2026).
        Text(texto, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
    }
}
