package mx.accesoescuelas.movil.ui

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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.TabRow
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.datos.AlmacenSesion
import mx.accesoescuelas.movil.datos.ClienteApi
import mx.accesoescuelas.movil.datos.RepositorioPaseDeClase
import mx.accesoescuelas.movil.datos.RepositorioInscripcion
import mx.accesoescuelas.movil.dominio.Horario
import mx.accesoescuelas.movil.dominio.Inscripcion
import mx.accesoescuelas.movil.dominio.MiInscripcion
import java.time.LocalDate
import java.time.ZoneId

/**
 * El horario en el teléfono: un día a la vez, hoy primero. El maestro ve sus
 * clases de la semana; la familia y el alumno, las del grupo. En la clase de
 * hoy, el maestro toca «Pasar lista» y toma el pase por clase con «pase en un
 * toque» (Tanda 1); el pase del día por torniquete sigue en «Mi jornada».
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaHorario(estado: EstadoPortal, modelo: ModeloPortal) {
    LaunchedEffect(Unit) { if (estado.horario == null && !estado.cargandoHorario) modelo.cargarHorario() }
    val hoy = LocalDate.now(ZONA).dayOfWeek.value
    val bloques = estado.horario.orEmpty()
    val dias = Horario.diasVisibles(bloques)
    var dia by rememberSaveable { mutableIntStateOf(Horario.diaInicial(hoy, bloques)) }
    if (dia !in dias) dia = dias.first()
    val esMaestro = estado.sesion?.rol == "DOCENTE"

    // Pase por clase: a pantalla completa sobre el horario; «Atrás» regresa aquí.
    val contexto = LocalContext.current.applicationContext
    val pase: ModeloPaseDeClase = viewModel(
        factory = ModeloPaseDeClase.Fabrica(RepositorioPaseDeClase(ClienteApi.paseDeClase { AlmacenSesion(contexto).token() })),
    )
    var paseDe by rememberSaveable { mutableStateOf<String?>(null) }
    val avisos = remember { SnackbarHostState() }
    var aviso by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(aviso) { aviso?.let { avisos.showSnackbar(it); aviso = null } }
    val abierto = paseDe?.let { id -> bloques.firstOrNull { it.id == id } }
    val tenant = estado.sesion?.tenantId
    if (abierto != null && tenant != null) {
        LaunchedEffect(abierto.id) { pase.abrir(tenant, abierto.cursoId, LocalDate.now(ZONA).toString()) }
        PantallaPaseDeClase(
            titulo = "${abierto.materia} ${abierto.grupo}".trim(),
            subtitulo = "Hoy, " + Horario.rango(abierto),
            modelo = pase,
        ) { texto ->
            pase.cerrar()
            paseDe = null
            aviso = texto
        }
        return
    }

    // Inscripción del universitario (bloque 5): solo el alumno; si la API dice que no le toca (K-12), no hay fila.
    val esAlumno = estado.sesion?.rol == "ALUMNO"
    val inscripcion: ModeloInscripcion = viewModel(
        factory = ModeloInscripcion.Fabrica(RepositorioInscripcion(ClienteApi.inscripcion { AlmacenSesion(contexto).token() })),
    )
    val ins by inscripcion.estado.collectAsState()
    var enInscripcion by rememberSaveable { mutableStateOf(false) }
    if (esAlumno && tenant != null) LaunchedEffect(tenant) { inscripcion.cargar(tenant) }
    if (enInscripcion && esAlumno && tenant != null) {
        // Al volver, la semana se vuelve a pedir: tras una alta o una baja seguía la de antes (capataz, 07-12-2026).
        PantallaInscripcion(tenant, inscripcion) { enInscripcion = false; modelo.cargarHorario() }
        return
    }

    Scaffold(
        snackbarHost = { SnackbarHost(avisos) },
        topBar = {
            TopAppBar(
                title = { Text(if (esMaestro) "Mi semana" else "Horario") },
                actions = { AccionesDeCuenta(estado.cargandoHorario, { modelo.cargarHorario() }, { modelo.salir() }) },
            )
        },
    ) { relleno ->
        ZonaDeslizable(estado.cargandoHorario, { modelo.cargarHorario() }, Modifier.padding(relleno)) {
            Column(Modifier.fillMaxSize()) {
                // Los días caben todos a lo ancho (antes la pestaña desplazable cortaba el viernes en «V»).
                // Sin horario no hay días que elegir: las pestañas vacías prometían algo que no hay.
                if (bloques.isNotEmpty()) TabRow(selectedTabIndex = dias.indexOf(dia).coerceAtLeast(0)) {
                    dias.forEach { d ->
                        Tab(
                            selected = d == dia,
                            onClick = { dia = d },
                            modifier = Modifier.heightIn(min = 48.dp),
                            text = {
                                // Hoy se marca con negritas y un punto, sin alargar la etiqueta.
                                Text(
                                    Horario.DIAS[d - 1].take(3) + if (d == hoy) " •" else "",
                                    fontWeight = if (d == hoy) FontWeight.Bold else null,
                                    maxLines = 1,
                                    modifier = Modifier.semantics { if (d == hoy) contentDescription = "${Horario.DIAS[d - 1]}, hoy" },
                                )
                            },
                        )
                    }
                }
                Column(
                    Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    (ins.datos as? MiInscripcion.ConPeriodo)?.p?.let { p ->
                        val (titulo, linea) = Inscripcion.resumen(p)
                        Card(
                            onClick = { enInscripcion = true },
                            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer),
                        ) {
                            Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(titulo, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onPrimaryContainer)
                                    Text(linea, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onPrimaryContainer)
                                }
                                Text("Abrir", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onPrimaryContainer)
                            }
                        }
                    }
                    when {
                        estado.cargandoHorario && estado.horario == null -> Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator()
                        }
                        estado.errorHorario != null -> {
                            Text(estado.errorHorario, color = MaterialTheme.colorScheme.error)
                            TextButton(onClick = { modelo.cargarHorario() }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Reintentar") }
                        }
                        bloques.isEmpty() -> EstadoVacio(
                            "Todavía no hay horario",
                            // El universitario arma su propia semana: «la dirección lo arma» le decía que esperara.
                            if (ins.datos is MiInscripcion.ConPeriodo) "Inscríbete a tus materias y aquí verás tu semana."
                            else "Cuando la dirección lo arme, aparecerá aquí.",
                            icono = R.drawable.ic_horario,
                            modulo = Modulo.HORARIO,
                        )
                        Horario.delDia(bloques, dia).isEmpty() -> EstadoVacio(
                            "Sin clases este día",
                            "Elige otro día arriba.",
                            icono = R.drawable.ic_horario,
                            modulo = Modulo.HORARIO,
                        )
                        else -> Horario.delDia(bloques, dia).forEach { b ->
                            Card(Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(16.dp)) {
                                    Text(Horario.rango(b) + if (b.aula.isNotBlank()) " · ${b.aula}" else "", style = MaterialTheme.typography.bodySmall)
                                    Text(b.materia, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                                    Text(
                                        if (esMaestro) b.grupo.ifBlank { "Sin grupo" } else b.docentes.joinToString(", ").ifBlank { "Sin maestro asignado" },
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f),
                                    )
                                    // Solo hoy, como en la web: el pase de otro día se corrige en el escritorio.
                                    if (esMaestro && dia == hoy && b.cursoId.isNotBlank()) {
                                        OutlinedButton(
                                            onClick = { paseDe = b.id },
                                            modifier = Modifier.padding(top = 10.dp).heightIn(min = 48.dp),
                                        ) { Text("Pasar lista") }
                                    }
                                }
                            }
                        }
                    }
                    Spacer(Modifier.height(24.dp))
                }
            }
        }
    }
}

private val ZONA: ZoneId = ZoneId.of("America/Mexico_City")
