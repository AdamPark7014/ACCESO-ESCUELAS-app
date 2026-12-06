package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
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
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.dominio.AlumnoEnLista
import mx.accesoescuelas.movil.dominio.EstadoEnLista
import mx.accesoescuelas.movil.dominio.Lector
import mx.accesoescuelas.movil.dominio.PaseDeLista

/**
 * La jornada del maestro en el teléfono: pase de lista de sus grupos y lo que
 * le falta calificar. Espejo de `apps/web/app/docente` (Mi jornada).
 *
 * El pase va primero (es lo de la mañana); calificar con rúbrica y archivos
 * se hace en la web, pero la nota y la retroalimentación se ponen desde aquí
 * (`PantallaCalificar`).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaMaestro(estado: EstadoPortal, modelo: ModeloPortal) {
    val jornada = estado.jornada
    // Lo marcado vive en ids (sobrevive a girar el teléfono). No se borra al
    // pulsar «Marcar»: si falla, sigue elegido; si funciona, esos alumnos dejan
    // de ser marcables y salen solos de la selección.
    var elegidos by rememberSaveable { mutableStateOf(setOf<String>()) }
    var pidiendoMotivo by rememberSaveable { mutableStateOf(false) }
    var motivo by rememberSaveable { mutableStateOf("") }
    var verTodas by rememberSaveable { mutableStateOf(false) }
    val marcables = jornada?.grupos?.flatMap { it.sinPaso }.orEmpty().toSet()
    val seleccion = elegidos.intersect(marcables)
    val lector = jornada?.let { PaseDeLista.lector(it.grupos) } ?: Lector.Normal

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Mi jornada") },
                actions = {
                    AccionesDeCuenta(estado.cargandoJornada, { modelo.cargarJornada() }, { modelo.salir() })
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
                            else if (seleccion.size == 1) "Registrar entrada de 1 alumno"
                            else "Registrar entrada de ${seleccion.size} alumnos",
                        )
                    }
                }
            }
        },
    ) { relleno ->
        ZonaDeslizable(estado.cargandoJornada, { modelo.cargarJornada() }, Modifier.padding(relleno)) {
            Column(
                Modifier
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
                    Aviso(it, MaterialTheme.colorScheme.error, alReintentar = { modelo.cargarJornada() })
                }
                estado.avisoPase?.let {
                    Spacer(Modifier.height(12.dp))
                    Aviso(
                        it,
                        if (estado.avisoPaseError) MaterialTheme.colorScheme.error else Acceso.Permitido,
                        alCerrar = { modelo.cerrarAvisoPase() },
                    )
                }
                if (jornada != null) {
                    // Lo que la web avisa antes de mandar a marcar a veinte o a dar veinte faltas.
                    if (jornada.finDeSemana) {
                        Spacer(Modifier.height(12.dp))
                        Aviso("Hoy es fin de semana: no hay clases. Lo de abajo es solo consulta.", Acceso.SinJuzgar)
                    } else if (lector is Lector.SinSenal) {
                        Spacer(Modifier.height(12.dp))
                        Aviso(
                            "No hay ningún paso en ninguno de tus grupos. Puede ser un día sin clases o que el lector no esté " +
                                "funcionando. Pregunta en dirección antes de suponer que no vinieron.",
                            Acceso.Retardo,
                        )
                    }

                    if (jornada.grupos.isEmpty()) {
                        Spacer(Modifier.height(24.dp))
                        Text("Todavía no tienes grupos asignados. Pídeselo a dirección.")
                    }
                    jornada.grupos.forEach { g ->
                        Spacer(Modifier.height(20.dp))
                        Text(
                            "${g.nombre} · ${g.presentes} de ${g.alumnos.size} con entrada",
                            style = MaterialTheme.typography.titleMedium,
                            modifier = Modifier.semantics { heading() },
                        )
                        Text(g.materias.joinToString(" · "), style = MaterialTheme.typography.bodySmall)
                        if (lector is Lector.Callados && g.grupoId in lector.grupos) {
                            Text(
                                "Nadie de este grupo pasó por el lector y en los otros sí: revisa la puerta antes de suponer que no vinieron.",
                                color = Acceso.Retardo,
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                        val sinPaso = g.sinPaso.filter { it !in seleccion }
                        if (sinPaso.isNotEmpty() && !jornada.finDeSemana) {
                            TextButton(onClick = { elegidos = elegidos + sinPaso }, enabled = !estado.marcando) {
                                Text(if (sinPaso.size == 1) "Elegir al que no tiene paso" else "Elegir a los ${sinPaso.size} sin paso")
                            }
                        }
                        Spacer(Modifier.height(4.dp))
                        Card(Modifier.fillMaxWidth()) {
                            g.alumnos.forEachIndexed { i, a ->
                                if (i > 0) HorizontalDivider()
                                RenglonAlumno(
                                    a,
                                    a.alumnoId in seleccion,
                                    !estado.marcando && !jornada.finDeSemana,
                                    finDeSemana = jornada.finDeSemana,
                                    alAbrirFicha = { modelo.abrirFicha(a.alumnoId) },
                                ) {
                                    elegidos = if (a.alumnoId in elegidos) elegidos - a.alumnoId else elegidos + a.alumnoId
                                }
                            }
                        }
                    }

                    Spacer(Modifier.height(24.dp))
                    Text("Por calificar", style = MaterialTheme.typography.titleMedium, modifier = Modifier.semantics { heading() })
                    val cola = jornada.porCalificar
                    when {
                        cola == null -> Text(
                            "No se pudo saber qué hay por calificar. Actualiza o revísalo en Aula.",
                            color = Acceso.Retardo,
                            style = MaterialTheme.typography.bodySmall,
                        )
                        cola.isEmpty() -> Text("Estás al corriente.", style = MaterialTheme.typography.bodySmall)
                        else -> {
                            Text("Lo más atrasado primero. Toca una tarea para calificarla aquí.", style = MaterialTheme.typography.bodySmall)
                            Spacer(Modifier.height(8.dp))
                            val visibles = if (verTodas) cola else cola.take(PaseDeLista.MAX_POR_CALIFICAR)
                            Card(Modifier.fillMaxWidth()) {
                                visibles.forEachIndexed { i, t ->
                                    if (i > 0) HorizontalDivider()
                                    // Todo el renglón se toca (≥ 64 dp, con onda): calificar es lo que más se hace aquí.
                                    Row(
                                        Modifier
                                            .fillMaxWidth()
                                            .heightIn(min = 64.dp)
                                            .clickable(role = Role.Button, onClickLabel = "Calificar ${t.titulo}") { modelo.abrirCalificar(t) }
                                            .padding(horizontal = 16.dp, vertical = 12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column(Modifier.weight(1f)) {
                                            Text(t.titulo, fontWeight = FontWeight.SemiBold)
                                            Text(listOfNotNull(t.curso, t.grupo).joinToString(" · "), style = MaterialTheme.typography.bodySmall)
                                        }
                                        Text(
                                            "${t.porCalificar}",
                                            style = MaterialTheme.typography.titleMedium,
                                            color = Acceso.Retardo,
                                            modifier = Modifier.semantics { contentDescription = "${t.porCalificar} por calificar" },
                                        )
                                        Text(
                                            "  ›",
                                            style = MaterialTheme.typography.titleMedium,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            // Adorno: el lector de pantalla no lee «›».
                                            modifier = Modifier.clearAndSetSemantics {},
                                        )
                                    }
                                }
                            }
                            if (cola.size > PaseDeLista.MAX_POR_CALIFICAR && !verTodas) {
                                TextButton(onClick = { verTodas = true }) {
                                    Text("Ver las ${cola.size - PaseDeLista.MAX_POR_CALIFICAR} restantes")
                                }
                            }
                        }
                    }
                    Spacer(Modifier.height(12.dp))
                    Text(
                        "Registrar a mano deja tu nombre y el motivo. La hora que se guarda no cuenta como puntualidad.",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                Spacer(Modifier.height(32.dp))
            }
        }
    }

    // La ficha del alumno con alerta, desde el pase de lista (plan D, 04-12-2026).
    estado.fichaAbierta?.let { abierta ->
        val nombre = jornada?.grupos?.flatMap { it.alumnos }?.firstOrNull { it.alumnoId == abierta }?.nombre
        HojaFichaMedica(
            nombre = nombre?.substringBefore(' ') ?: "el alumno",
            ficha = estado.ficha,
            cargando = estado.cargandoFicha,
            error = estado.errorFicha,
            onReintentar = { modelo.abrirFicha(abierta) },
            onCerrar = { modelo.cerrarFicha() },
            pie = "La llena su familia. Si algo no cuadra con lo que ves en clase, avisa a dirección.",
        )
    }

    // Sin selección (se refrescó o se restauró la app) no hay nada que confirmar.
    if (pidiendoMotivo && seleccion.isNotEmpty()) {
        AlertDialog(
            onDismissRequest = { pidiendoMotivo = false },
            title = { Text(if (seleccion.size == 1) "Registrar la entrada de un alumno" else "Registrar la entrada de ${seleccion.size} alumnos") },
            text = {
                Column {
                    Text("Queda registrada su entrada, con tu nombre y el motivo.")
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
                    },
                    enabled = PaseDeLista.motivoValido(motivo) && !estado.marcando,
                ) { Text("Marcar") }
            },
            dismissButton = { TextButton(onClick = { pidiendoMotivo = false }) { Text("Cancelar") } },
        )
    }
}

/** Compartido con `PantallaCalificar`: el mismo aviso con barra de color. */
@Composable
internal fun Aviso(
    texto: String,
    color: androidx.compose.ui.graphics.Color,
    alCerrar: (() -> Unit)? = null,
    alReintentar: (() -> Unit)? = null,
) {
    // Fondo teñido del color al 10 % y texto oscuro: el color va en la barra.
    // Antes el texto era del color (naranja sobre gris), por debajo de 4.5:1.
    Card(
        Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
        colors = CardDefaults.cardColors(
            containerColor = color.copy(alpha = 0.10f).compositeOver(MaterialTheme.colorScheme.surface),
        ),
    ) {
        Row(Modifier.height(IntrinsicSize.Min).padding(end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.width(4.dp).fillMaxHeight().background(color))
            Text(
                texto,
                color = MaterialTheme.colorScheme.onSurface,
                modifier = Modifier.weight(1f).padding(start = 12.dp, top = 12.dp, bottom = 12.dp),
            )
            alReintentar?.let { TextButton(onClick = it) { Text("Reintentar") } }
            alCerrar?.let { TextButton(onClick = it) { Text("Cerrar") } }
        }
    }
}

@Composable
private fun RenglonAlumno(
    a: AlumnoEnLista,
    elegido: Boolean,
    activo: Boolean,
    finDeSemana: Boolean,
    alAbrirFicha: () -> Unit,
    alternar: () -> Unit,
) {
    val color = when (a.estado) {
        // En fin de semana no se espera a nadie: «Sin registro» va en gris, no en rojo de alarma.
        EstadoEnLista.FALTA -> if (finDeSemana) Acceso.SinJuzgar else Acceso.Denegado
        EstadoEnLista.DESCARTADO -> Acceso.Denegado
        EstadoEnLista.RETARDO -> Acceso.Retardo
        EstadoEnLista.PRESENTE -> Acceso.Permitido
        else -> Acceso.SinJuzgar
    }
    val base = Modifier.fillMaxWidth().heightIn(min = 56.dp)
    Row(
        (if (a.marcable) base.toggleable(value = elegido, enabled = activo, role = Role.Checkbox, onValueChange = { alternar() }) else base)
            .padding(end = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // El mismo ancho con o sin casilla: los nombres quedan alineados.
        Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) {
            if (a.marcable) Checkbox(checked = elegido, onCheckedChange = null, enabled = activo)
        }
        Text(a.nombre, modifier = Modifier.weight(1f))
        // Alerta médica: se ve sin abrir nada y se toca para leer la ficha.
        if (a.alertaMedica) {
            TextButton(
                onClick = alAbrirFicha,
                modifier = Modifier.heightIn(min = 48.dp).semantics { contentDescription = "Alerta médica de ${a.nombre}: abrir ficha" },
                contentPadding = PaddingValues(horizontal = 8.dp),
            ) {
                Text("✚ Salud", color = Acceso.Denegado, style = MaterialTheme.typography.labelLarge)
            }
        }
        // Estado con palabra, no solo color.
        Text(PaseDeLista.etiqueta(a.estado), color = color, style = MaterialTheme.typography.bodySmall)
    }
}
