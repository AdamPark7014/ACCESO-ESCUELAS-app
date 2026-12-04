package mx.accesoescuelas.movil.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.Calificar
import mx.accesoescuelas.movil.dominio.EntregasParaCalificar
import mx.accesoescuelas.movil.dominio.EstadoDeFila
import mx.accesoescuelas.movil.dominio.FilaParaCalificar
import mx.accesoescuelas.movil.dominio.LecturaDeNota
import mx.accesoescuelas.movil.dominio.Revision

/**
 * Calificar desde el teléfono: la lista de quién entregó una tarea y, al tocar
 * a un alumno, un editor de pantalla completa con la nota y la retroalimentación.
 *
 * Es una pantalla del propio portal (no un diálogo) por dos razones: el teclado
 * decimal y el botón «Guardar» tienen que convivir en una ventana que sí sabe
 * dónde está el teclado (el mismo arreglo de la entrada, 04-12-2026), y el
 * maestro necesita que «Atrás» lo lleve del editor a la lista y de la lista a
 * «Mi jornada», como en cualquier app.
 *
 * El flujo rápido: «Guardar y seguir» deja la nota, confirma en una línea y abre
 * al siguiente alumno por calificar con el teclado ya levantado. Una sola
 * mano, un toque por alumno además de teclear la nota.
 */
@Composable
fun PantallaCalificar(estado: EstadoPortal, modelo: ModeloPortal) {
    if (estado.calificando == null) return
    val entregas = estado.entregas
    val fila = estado.calificandoAlumno?.let { id -> entregas?.filas?.firstOrNull { it.alumnoId == id } }

    // «Atrás»: del editor a la lista, de la lista a Mi jornada. Nunca a medio guardado.
    BackHandler {
        when {
            estado.guardandoNota -> Unit
            fila != null -> modelo.volverALaLista()
            else -> modelo.cerrarCalificar()
        }
    }
    // La confirmación dura un momento y se va sola; no hay que cerrarla para seguir.
    LaunchedEffect(estado.avisoNota) {
        if (estado.avisoNota != null) {
            delay(4_000)
            modelo.cerrarAvisoNota()
        }
    }

    // `Surface` y no solo un fondo: es lo que le da a todo el texto de abajo su color
    // (sin él, en tema oscuro los títulos salían negros sobre negro).
    Surface(
        Modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background,
        contentColor = MaterialTheme.colorScheme.onBackground,
    ) {
        Column(
            Modifier
                .fillMaxSize()
                // La barra de arriba maneja su propio inset; abajo y a los lados, la
                // barra de gestos y, sobre todo, el teclado: nada queda debajo de él.
                .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom)),
        ) {
            BarraDeCalificar(
                titulo = if (fila != null) "Calificar" else "Calificar tarea",
                descripcionAtras = if (fila != null) "Volver a la lista de alumnos" else "Volver a Mi jornada",
                alAtras = { if (fila != null) modelo.volverALaLista() else modelo.cerrarCalificar() },
                bloqueado = estado.guardandoNota,
            )
            if (fila != null && entregas != null) {
                EditorDeNota(fila, entregas, estado, modelo, Modifier.weight(1f))
            } else {
                ListaDeEntregas(estado, entregas, modelo, Modifier.weight(1f))
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun BarraDeCalificar(titulo: String, descripcionAtras: String, alAtras: () -> Unit, bloqueado: Boolean) {
    TopAppBar(
        title = { Text(titulo) },
        navigationIcon = {
            IconButton(
                onClick = alAtras,
                enabled = !bloqueado,
                modifier = Modifier.size(48.dp).semantics { contentDescription = descripcionAtras },
            ) {
                Icon(painterResource(R.drawable.ic_atras), contentDescription = null)
            }
        },
    )
}

/* ── La lista ─────────────────────────────────────────────────────────── */

@Composable
private fun ListaDeEntregas(estado: EstadoPortal, entregas: EntregasParaCalificar?, modelo: ModeloPortal, modifier: Modifier) {
    val tarea = estado.calificando ?: return
    Column(
        modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp),
    ) {
        Spacer(Modifier.height(16.dp))
        Text(tarea.titulo, style = MaterialTheme.typography.headlineSmall, modifier = Modifier.semantics { heading() })
        Text(
            listOfNotNull(tarea.curso, tarea.grupo).joinToString(" · "),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        if (entregas != null) {
            Spacer(Modifier.height(12.dp))
            Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.primaryContainer) {
                Text(
                    Calificar.resumen(entregas.filas),
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                )
            }
        }

        estado.avisoNota?.let {
            Spacer(Modifier.height(12.dp))
            Aviso(it, Acceso.Permitido, alCerrar = { modelo.cerrarAvisoNota() })
        }
        estado.errorEntregas?.let {
            Spacer(Modifier.height(12.dp))
            Aviso(it, MaterialTheme.colorScheme.error, alReintentar = { modelo.cargarEntregas() })
        }
        if (entregas == null && estado.cargandoEntregas) {
            Spacer(Modifier.height(48.dp))
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        }

        if (entregas != null) {
            if (Calificar.hayBorrador(entregas.filas)) {
                Spacer(Modifier.height(12.dp))
                Aviso(AVISO_BORRADOR, Acceso.Retardo)
            }
            if (entregas.filas.none { it.entrego } && entregas.filas.isNotEmpty()) {
                Spacer(Modifier.height(16.dp))
                Text("Nadie ha entregado todavía. Cuando lleguen trabajos aparecerán aquí.")
            }
            Calificar.secciones(entregas.filas).forEach { s ->
                Spacer(Modifier.height(20.dp))
                Text(s.titulo, style = MaterialTheme.typography.titleMedium, modifier = Modifier.semantics { heading() })
                Spacer(Modifier.height(8.dp))
                Card(Modifier.fillMaxWidth()) {
                    s.filas.forEachIndexed { i, f ->
                        if (i > 0) HorizontalDivider()
                        RenglonDeEntrega(f, entregas) { modelo.elegirAlumno(f.alumnoId) }
                    }
                }
            }
            Spacer(Modifier.height(16.dp))
            Text(
                "Aquí pones la nota y la retroalimentación. Los archivos que entregó cada alumno y la rúbrica se abren en la página del colegio.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(Modifier.height(32.dp))
    }
}

private const val AVISO_BORRADOR =
    "Esta tarea guarda las notas en borrador: el alumno y su familia las ven cuando las publiques desde la página del colegio."

@Composable
private fun RenglonDeEntrega(f: FilaParaCalificar, e: EntregasParaCalificar, alTocar: () -> Unit) {
    val estado = Calificar.estado(f)
    val tocable = Calificar.sePuedeCalificar(f)
    val tenue = MaterialTheme.colorScheme.onSurfaceVariant
    // 64 dp: un renglón de dos líneas con el pulgar, no un blanco de 48.
    val base = Modifier.fillMaxWidth().heightIn(min = 64.dp)
    Row(
        (if (tocable) base.clickable(role = Role.Button, onClickLabel = "Calificar a ${f.nombre}", onClick = alTocar) else base)
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(
                f.nombre,
                style = MaterialTheme.typography.bodyLarge,
                color = if (tocable) MaterialTheme.colorScheme.onSurface else tenue,
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(Calificar.textoDeEntrega(f, e.zona), style = MaterialTheme.typography.bodySmall, color = tenue)
                if (f.fueraDePlazo && tocable) InsigniaFueraDePlazo()
            }
            Calificar.avisoDeGrupo(f)?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = tenue) }
        }
        Spacer(Modifier.size(12.dp))
        when (estado) {
            EstadoDeFila.POR_CALIFICAR -> Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Calificar", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                // Adorno: el lector de pantalla no lee «›».
                Text(" ›", style = MaterialTheme.typography.titleMedium, color = tenue, modifier = Modifier.clearAndSetSemantics {})
            }
            EstadoDeFila.CALIFICADA -> Column(horizontalAlignment = Alignment.End) {
                val nota = f.notaVigente
                Text(
                    nota?.let { Calificar.notaLegible(it) } ?: "",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.semantics { contentDescription = "Calificación ${nota?.let { Calificar.notaLegible(it) }}" },
                )
                if (f.enBorrador) {
                    Text("Borrador", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.tertiary)
                }
            }
            else -> {}
        }
    }
}

/** «Fuera de plazo» con palabra y fondo: no es solo un color. */
@Composable
private fun InsigniaFueraDePlazo() {
    val color = MaterialTheme.colorScheme.tertiary
    Surface(
        shape = RoundedCornerShape(6.dp),
        color = color.copy(alpha = 0.14f).compositeOver(MaterialTheme.colorScheme.surface),
    ) {
        Text(
            "Fuera de plazo",
            style = MaterialTheme.typography.labelSmall,
            color = color,
            softWrap = false,
            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
        )
    }
}

/* ── El editor ────────────────────────────────────────────────────────── */

@Composable
private fun EditorDeNota(
    f: FilaParaCalificar,
    e: EntregasParaCalificar,
    estado: EstadoPortal,
    modelo: ModeloPortal,
    modifier: Modifier,
) {
    // Lo tecleado vive por alumno y sobrevive a girar el teléfono. Si falla el
    // guardado (sin señal) NO se toca: sigue aquí para reintentar.
    // La nota que ya tiene entra seleccionada: corregirla es teclear la nueva, sin borrar la vieja.
    var notaCampo by rememberSaveable(f.alumnoId, stateSaver = TextFieldValue.Saver) {
        val previa = f.notaVigente?.let { Calificar.notaLegible(it) } ?: ""
        mutableStateOf(TextFieldValue(previa, TextRange(0, previa.length)))
    }
    val nota = notaCampo.text
    var retro by rememberSaveable(f.alumnoId) { mutableStateOf(f.observacionVigente) }

    val guardando = estado.guardandoNota
    val lectura = Calificar.leerNota(nota)
    val errorDeNota = (lectura as? LecturaDeNota.Invalida)?.mensaje
    val revision = Calificar.revisar(f, nota, retro)
    val pendiente = Calificar.estado(f) == EstadoDeFila.POR_CALIFICAR
    val haySiguiente = pendiente && Calificar.siguiente(e.filas, f.alumnoId) != null
    val guardar = { (revision as? Revision.Listo)?.let { modelo.guardarNota(f.alumnoId, it.porGuardar) }; Unit }

    // El teclado decimal sube solo: la nota es lo primero que se escribe.
    val foco = remember(f.alumnoId) { FocusRequester() }
    val focoRetro = remember(f.alumnoId) { FocusRequester() }
    LaunchedEffect(f.alumnoId) { runCatching { foco.requestFocus() } }

    Column(modifier.fillMaxWidth()) {
        Column(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Spacer(Modifier.height(4.dp))
            estado.avisoNota?.let { Aviso(it, Acceso.Permitido, alCerrar = { modelo.cerrarAvisoNota() }) }

            Column {
                Text(
                    e.titulo,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                )
                Text(f.nombre, style = MaterialTheme.typography.headlineSmall, modifier = Modifier.semantics { heading() })
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        Calificar.textoDeEntrega(f, e.zona),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    if (f.fueraDePlazo) InsigniaFueraDePlazo()
                }
                Calificar.avisoDeGrupo(f)?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                if (pendiente) {
                    val quedan = Calificar.porCalificar(e.filas)
                    Text(
                        if (quedan == 1) "Es el último por calificar." else "Quedan $quedan por calificar.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            OutlinedTextField(
                value = notaCampo,
                onValueChange = { if (it.text.length <= 6) notaCampo = it },
                label = { Text("Calificación") },
                suffix = { Text("de ${Calificar.notaLegible(Calificar.MAXIMA)}") },
                singleLine = true,
                readOnly = guardando,
                isError = errorDeNota != null,
                supportingText = {
                    Text(errorDeNota ?: "De ${Calificar.notaLegible(Calificar.MINIMA)} a ${Calificar.notaLegible(Calificar.MAXIMA)}; con punto o coma.")
                },
                textStyle = MaterialTheme.typography.headlineSmall,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Next),
                keyboardActions = KeyboardActions(onNext = { runCatching { focoRetro.requestFocus() } }),
                modifier = Modifier.fillMaxWidth().focusRequester(foco).testTag("nota"),
            )

            OutlinedTextField(
                value = retro,
                onValueChange = { if (it.length <= Calificar.MAX_RETROALIMENTACION) retro = it },
                label = { Text("Retroalimentación para el alumno") },
                supportingText = {
                    Text("Opcional. Solo la leen el alumno y su familia; no es el comentario del grupo.")
                },
                minLines = 3,
                maxLines = 6,
                readOnly = guardando,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, keyboardType = KeyboardType.Text),
                modifier = Modifier.fillMaxWidth().focusRequester(focoRetro).testTag("retroalimentacion"),
            )

            if (e.conRubrica) {
                Text(
                    "Esta tarea tiene rúbrica: aquí pones la nota total. El detalle por criterio se llena en la página del colegio.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            if (Calificar.hayBorrador(e.filas)) Aviso(AVISO_BORRADOR, Acceso.Retardo)
            Spacer(Modifier.height(8.dp))
        }

        // Fija sobre el teclado: el botón que cierra el ciclo nunca queda tapado, y el
        // error de guardado tampoco (dentro del área que se desplaza quedaba bajo el
        // botón con el teclado abierto y nadie lo veía).
        Surface(tonalElevation = 3.dp, shadowElevation = 6.dp) {
            Column {
                estado.errorNota?.let {
                    Box(Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp)) {
                        Aviso(it, MaterialTheme.colorScheme.error, alReintentar = if (guardando) null else guardar)
                    }
                }
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (haySiguiente) {
                        OutlinedButton(
                            onClick = { modelo.saltarAlumno() },
                            enabled = !guardando,
                            modifier = Modifier.heightIn(min = 52.dp).widthIn(min = 96.dp),
                        ) { Text("Saltar") }
                    }
                    Button(
                        onClick = guardar,
                        enabled = revision is Revision.Listo && !guardando,
                        modifier = Modifier.weight(1f).heightIn(min = 52.dp),
                    ) {
                        Text(
                            when {
                                guardando -> "Guardando…"
                                haySiguiente -> "Guardar y seguir"
                                else -> "Guardar"
                            },
                            textAlign = TextAlign.Center,
                        )
                    }
                }
            }
        }
    }
}
