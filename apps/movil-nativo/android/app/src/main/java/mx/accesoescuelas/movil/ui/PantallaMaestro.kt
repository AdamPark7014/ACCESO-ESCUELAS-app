package mx.accesoescuelas.movil.ui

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
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.dominio.AlumnoEnLista
import mx.accesoescuelas.movil.dominio.EstadoEnLista
import mx.accesoescuelas.movil.dominio.PaseDeLista

/**
 * La jornada del maestro en el teléfono: pase de lista de sus grupos y lo que
 * le falta calificar. Espejo de `apps/web/app/docente` (Mi jornada).
 *
 * Calificar con rúbrica y archivos se hace en la web: en el teléfono el
 * maestro pasa lista en el salón y ve cuánto le falta.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaMaestro(estado: EstadoPortal, modelo: ModeloPortal) {
    val jornada = estado.jornada
    // Lo marcado vive en ids (sobrevive a girar el teléfono).
    var elegidos by rememberSaveable { mutableStateOf(setOf<String>()) }
    var pidiendoMotivo by rememberSaveable { mutableStateOf(false) }
    var motivo by rememberSaveable { mutableStateOf("") }
    // Lo que ya no es marcable (se marcó o llegó por el torniquete) sale de la selección.
    val marcables = jornada?.grupos?.flatMap { g -> g.alumnos.filter { it.marcable }.map { it.alumnoId } }.orEmpty().toSet()
    val seleccion = elegidos.intersect(marcables)

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Mi jornada") },
                actions = {
                    TextButton(onClick = { modelo.cargarJornada() }, enabled = !estado.cargandoJornada) { Text("Actualizar") }
                    TextButton(onClick = { modelo.salir() }) { Text("Salir") }
                },
            )
        },
        bottomBar = {
            if (seleccion.isNotEmpty()) {
                Surface(tonalElevation = 3.dp, shadowElevation = 6.dp) {
                    Button(
                        onClick = { pidiendoMotivo = true },
                        enabled = !estado.marcando,
                        modifier = Modifier.fillMaxWidth().padding(16.dp).heightIn(min = 48.dp),
                    ) {
                        Text(
                            if (estado.marcando) "Marcando…"
                            else if (seleccion.size == 1) "Marcar presente a 1 alumno"
                            else "Marcar presentes a ${seleccion.size} alumnos",
                        )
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
                .padding(horizontal = 16.dp),
        ) {
            if (jornada == null && estado.cargandoJornada) {
                Spacer(Modifier.height(48.dp))
                Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            }
            estado.errorJornada?.let {
                Spacer(Modifier.height(12.dp))
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp)) {
                        Text(it, color = MaterialTheme.colorScheme.error)
                        TextButton(onClick = { modelo.cargarJornada() }) { Text("Reintentar") }
                    }
                }
            }
            estado.avisoPase?.let {
                Spacer(Modifier.height(12.dp))
                Card(Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite }) {
                    Row(Modifier.padding(start = 16.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(it, modifier = Modifier.weight(1f).padding(vertical = 12.dp))
                        TextButton(onClick = { modelo.cerrarAvisoPase() }) { Text("Cerrar") }
                    }
                }
            }
            if (jornada != null) {
                if (jornada.porCalificar.isNotEmpty()) {
                    Spacer(Modifier.height(16.dp))
                    Text("Por calificar", style = MaterialTheme.typography.titleMedium, modifier = Modifier.semantics { heading() })
                    Text(
                        "Se califican en la página del colegio, en Aula.",
                        style = MaterialTheme.typography.bodySmall,
                    )
                    Spacer(Modifier.height(8.dp))
                    Card(Modifier.fillMaxWidth()) {
                        jornada.porCalificar.forEachIndexed { i, t ->
                            if (i > 0) HorizontalDivider()
                            Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(t.titulo, fontWeight = FontWeight.SemiBold)
                                    Text(listOfNotNull(t.curso, t.grupo).joinToString(" · "), style = MaterialTheme.typography.bodySmall)
                                }
                                Text("${t.porCalificar}", style = MaterialTheme.typography.titleMedium, color = Acceso.Retardo)
                            }
                        }
                    }
                }
                if (jornada.grupos.isEmpty()) {
                    Spacer(Modifier.height(24.dp))
                    Text("Todavía no tienes grupos asignados. Pídeselo a dirección.")
                }
                jornada.grupos.forEach { g ->
                    Spacer(Modifier.height(20.dp))
                    Text(
                        "${g.nombre} · ${g.presentes} de ${g.alumnos.size} con paso",
                        style = MaterialTheme.typography.titleMedium,
                        modifier = Modifier.semantics { heading() },
                    )
                    Text(g.materias.joinToString(" · "), style = MaterialTheme.typography.bodySmall)
                    Spacer(Modifier.height(8.dp))
                    Card(Modifier.fillMaxWidth()) {
                        g.alumnos.forEachIndexed { i, a ->
                            if (i > 0) HorizontalDivider()
                            RenglonAlumno(a, a.alumnoId in seleccion, !estado.marcando) {
                                elegidos = if (a.alumnoId in elegidos) elegidos - a.alumnoId else elegidos + a.alumnoId
                            }
                        }
                    }
                }
                Spacer(Modifier.height(12.dp))
                Text(
                    "Marcar a mano deja tu nombre y el motivo. La hora que se guarda no cuenta como puntualidad.",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            Spacer(Modifier.height(32.dp))
        }
    }

    if (pidiendoMotivo) {
        AlertDialog(
            onDismissRequest = { pidiendoMotivo = false },
            title = { Text(if (seleccion.size == 1) "Marcar a un alumno como presente" else "Marcar a ${seleccion.size} alumnos como presentes") },
            text = {
                Column {
                    Text("Queda registrado que vinieron, con tu nombre y el motivo.")
                    Spacer(Modifier.height(12.dp))
                    OutlinedTextField(
                        value = motivo,
                        onValueChange = { if (it.length <= 200) motivo = it },
                        label = { Text("Por qué se marca a mano") },
                        placeholder = { Text("Lector apagado en el acceso norte") },
                        isError = motivo.isNotEmpty() && !PaseDeLista.motivoValido(motivo),
                        supportingText = { Text("Al menos 3 letras") },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        modelo.marcarPresentes(seleccion.toList(), motivo)
                        pidiendoMotivo = false
                        elegidos = emptySet()
                        motivo = ""
                    },
                    enabled = PaseDeLista.motivoValido(motivo) && !estado.marcando,
                ) { Text("Marcar") }
            },
            dismissButton = { TextButton(onClick = { pidiendoMotivo = false }) { Text("Cancelar") } },
        )
    }
}

@Composable
private fun RenglonAlumno(a: AlumnoEnLista, elegido: Boolean, activo: Boolean, alternar: () -> Unit) {
    val color = when (a.estado) {
        EstadoEnLista.FALTA, EstadoEnLista.DESCARTADO -> Acceso.Denegado
        EstadoEnLista.RETARDO -> Acceso.Retardo
        EstadoEnLista.PRESENTE -> Acceso.Permitido
        else -> Acceso.SinJuzgar
    }
    val base = Modifier.fillMaxWidth().heightIn(min = 56.dp)
    Row(
        (if (a.marcable) base.toggleable(value = elegido, enabled = activo, role = Role.Checkbox, onValueChange = { alternar() }) else base)
            .padding(start = 4.dp, end = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (a.marcable) Checkbox(checked = elegido, onCheckedChange = null, enabled = activo)
        else Spacer(Modifier.padding(start = 44.dp))
        Text(a.nombre, modifier = Modifier.weight(1f))
        // Estado con palabra, no solo color.
        Text(PaseDeLista.etiqueta(a.estado), color = color, style = MaterialTheme.typography.bodySmall)
    }
}
