package mx.accesoescuelas.movil.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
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
    LaunchedEffect(e.aviso) { e.aviso?.let { avisos.showSnackbar(it); modelo.avisoVisto() } }
    var bajaDe by remember { mutableStateOf<MateriaInscrita?>(null) }
    val datos = (e.datos as? MiInscripcion.ConPeriodo)?.p

    Scaffold(
        snackbarHost = { SnackbarHost(avisos) },
        topBar = {
            TopAppBar(
                navigationIcon = {
                    IconButton(onClick = alCerrar, enabled = e.ocupado == null) {
                        Icon(painterResource(R.drawable.ic_atras), contentDescription = "Volver al horario")
                    }
                },
                title = {
                    Column {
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
                Text(e.error!!, color = MaterialTheme.colorScheme.error)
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
            text = { Text("Sueltas tu lugar: si la sección se llena, puede que ya no vuelvas a entrar. Tu costo se ajusta solo.") },
            confirmButton = {
                TextButton(onClick = { bajaDe = null; modelo.baja(m.cursoId, m.nombre) }) {
                    Text("Dar de baja", color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = { TextButton(onClick = { bajaDe = null }) { Text("Cancelar") } },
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
    LazyColumn(modifier.fillMaxSize(), contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (p.bloqueos.isNotEmpty()) item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        if (p.bloqueos.size == 1) "Tienes un bloqueo" else "Tienes ${p.bloqueos.size} bloqueos",
                        style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onErrorContainer,
                    )
                    p.bloqueos.forEach { b ->
                        Text(
                            b.descripcion + if (b.automatico) " Se quita solo en cuanto el pago se registra." else " Acude a control escolar para liberarlo.",
                            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onErrorContainer,
                        )
                    }
                }
            }
        }
        item { TarjetaDeEstado(p) }
        item { Titulo("Mis materias inscritas", if (p.inscritas.isEmpty()) "Todavía no tienes materias en ${p.periodo}." else null) }
        items(p.inscritas, key = { "i-" + it.cursoId }) { m ->
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(Modifier.padding(16.dp)) {
                    Text(m.nombre, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                    // Igual que en las secciones del plan: horario en un renglón y maestro en otro. En uno solo el
                    // nombre se partía («Mtra.» al final y «Carmen Ochoa» abajo) (capataz, 07-12-2026).
                    Text(
                        listOfNotNull(m.nrc?.let { "NRC $it" }, "${m.creditos} créditos", Inscripcion.horarioLegible(m.horario)).joinToString(" · "),
                        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    m.docente?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    if (p.bajasAbiertas) {
                        OutlinedButton(
                            onClick = { alBaja(m) },
                            enabled = ocupado == null,
                            modifier = Modifier.padding(top = 10.dp).fillMaxWidth().heightIn(min = 48.dp),
                        ) { Text(if (ocupado == m.cursoId) "Dando de baja…" else "Dar de baja", color = MaterialTheme.colorScheme.error) }
                    }
                }
            }
        }
        item { Titulo(p.plan?.let { "Materias de tu plan" } ?: "Materias", p.plan ?: "No tienes plan de estudios asignado: pide a control escolar que te lo asigne.") }
        semestres.forEach { (semestre, materias) ->
            item(key = "s-$semestre") {
                Text(
                    "SEMESTRE $semestre",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 4.dp).semantics { heading() },
                )
            }
            items(materias, key = { "m-" + it.materiaId }) { m -> TarjetaDeMateria(p, m, ocupado, alInscribir) }
        }
    }
}

@Composable
private fun Titulo(texto: String, sub: String?) {
    Column(Modifier.padding(top = 8.dp)) {
        Text(texto, style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
        sub?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
    }
}

@Composable
private fun TarjetaDeEstado(p: ProyeccionDeInscripcion) {
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                if (p.ventanaAbierta) "Tu inscripción está abierta" else "Todavía no puedes inscribirte",
                style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold,
            )
            Text(
                if (p.ventanaAbierta) {
                    (p.citaAbre?.let { "Abrió el ${Colegiaturas.fechaCorta(it)} y cierra" } ?: "Cierra") + " el ${Colegiaturas.fechaCorta(p.inscripcionCierra)}."
                } else {
                    p.mensajeVentana ?: ""
                },
                style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text("Altas y bajas hasta el ${Colegiaturas.fechaCorta(p.altasBajasCierra)}.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(4.dp))
            Row(verticalAlignment = Alignment.Bottom) {
                Text("Llevas", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
                Text(Inscripcion.textoCreditos(p), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            }
            LinearProgressIndicator(
                progress = { (p.creditos.toFloat() / p.creditosMax.coerceAtLeast(1)).coerceIn(0f, 1f) },
                modifier = Modifier.fillMaxWidth().height(8.dp),
            )
            Text(
                "Costo estimado: ${Colegiaturas.pesos(p.estimadoCentavos)}" +
                    if (p.precioCreditoCentavos > 0) " (${Colegiaturas.pesos(p.precioCreditoCentavos)} por crédito)" else "",
                style = MaterialTheme.typography.bodyMedium,
            )
        }
    }
}

@Composable
private fun TarjetaDeMateria(
    p: ProyeccionDeInscripcion,
    m: MateriaParaInscribir,
    ocupado: String?,
    alInscribir: (SeccionParaInscribir, MateriaParaInscribir) -> Unit,
) {
    val faltan = Inscripcion.faltan(m)
    val yaLaLleva = m.secciones.any { it.inscrita }
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(m.nombre, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                if (yaLaLleva) Etiqueta("Inscrita")
            }
            Text(
                listOfNotNull(m.clave, "${m.creditos} créditos", if (m.obligatoria) "obligatoria" else "optativa").joinToString(" · "),
                style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (faltan.isNotEmpty()) Aviso("Antes necesitas acreditar ${faltan.joinToString(", ")}.", Modifier.padding(top = 6.dp))
            if (m.secciones.isEmpty()) {
                Text("Sin secciones abiertas este periodo.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 10.dp))
            }
            m.secciones.forEach { s ->
                HorizontalDivider(Modifier.padding(vertical = 12.dp))
                Text(
                    (s.nrc?.let { "NRC $it" } ?: s.nombre) + " · " + Inscripcion.horarioLegible(s.horario),
                    style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold,
                )
                Text(
                    listOfNotNull(s.docente ?: "Maestro por asignar", if (s.inscrita) null else Inscripcion.lugares(s.lugares)).joinToString(" · "),
                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                val motivo = if (s.inscrita) null else Inscripcion.motivoVisible(s)
                // El porqué no se puede va en la misma pastilla que «Antes necesitas acreditar…»: el rojo es de la
                // puerta y dos estilos para «no puedes» se leían como dos gravedades distintas (capataz, 07-12-2026).
                motivo?.let { Aviso(it, Modifier.padding(top = 8.dp)) }
                when {
                    s.inscrita -> Box(Modifier.padding(top = 8.dp)) { Etiqueta("Tu sección") }
                    Inscripcion.sePuede(p, s) -> Button(
                        onClick = { alInscribir(s, m) },
                        enabled = ocupado == null,
                        modifier = Modifier.padding(top = 10.dp).fillMaxWidth().heightIn(min = 48.dp),
                    ) { Text(if (ocupado == s.id) "Inscribiendo…" else "Inscribirme") }
                }
            }
        }
    }
}

/** Por qué no se puede (prerrequisito, choque, cupo): una sola pastilla para todos los motivos. */
@Composable
private fun Aviso(texto: String, modifier: Modifier = Modifier) {
    Text(
        texto,
        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onTertiaryContainer,
        modifier = modifier.background(MaterialTheme.colorScheme.tertiaryContainer, RoundedCornerShape(8.dp)).padding(horizontal = 10.dp, vertical = 6.dp),
    )
}

/** Un estado que se lee, no se pulsa: tono suave del primario, sin borde. Igual que `Etiqueta` en la web. */
@Composable
private fun Etiqueta(texto: String) {
    Text(
        texto,
        style = MaterialTheme.typography.labelLarge,
        color = MaterialTheme.colorScheme.onPrimaryContainer,
        modifier = Modifier.background(MaterialTheme.colorScheme.primaryContainer, RoundedCornerShape(6.dp)).padding(horizontal = 8.dp, vertical = 3.dp),
    )
}
