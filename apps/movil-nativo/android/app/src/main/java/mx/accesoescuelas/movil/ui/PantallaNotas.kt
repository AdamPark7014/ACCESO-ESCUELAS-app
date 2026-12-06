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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.MisCalificaciones
import mx.accesoescuelas.movil.dominio.Colegiaturas
import mx.accesoescuelas.movil.dominio.EstadoDeTarea
import mx.accesoescuelas.movil.dominio.MateriaConNotas
import mx.accesoescuelas.movil.dominio.Notas
import mx.accesoescuelas.movil.dominio.TareaConNota

/**
 * «Mis calificaciones» del alumno: cada tarea de cada materia con lo que el maestro ya publicó y el promedio
 * al día (A-03). Espejo de `apps/web/app/mi-aula/calificaciones/page.tsx`.
 *
 * Es el promedio en vivo, no la calificación de la boleta (la captura el maestro por periodo y puede ser
 * otra cifra): se dice en pantalla. La nota y el comentario en borrador no salen del servidor.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaNotas(estado: EstadoPortal, modelo: ModeloPortal) {
    val notas = estado.notas
    val enBoleta = estado.vistaDeNotas == VistaDeNotas.BOLETA
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(if (enBoleta) "Mi boleta" else "Mis calificaciones") },
                actions = {
                    if (enBoleta) AccionesDeCuenta(estado.cargandoBoletas, { modelo.cargarBoletas() }, { modelo.salir() })
                    else AccionesDeCuenta(estado.cargandoNotas, { modelo.cargarNotas() }, { modelo.salir() })
                },
            )
        },
    ) { relleno ->
        ZonaDeslizable(if (enBoleta) estado.cargandoBoletas else estado.cargandoNotas, { if (enBoleta) modelo.cargarBoletas() else modelo.cargarNotas() }, Modifier.padding(relleno)) {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp),
            ) {
                // Decisión del 05-12-2026 19:59 UTC: la boleta propia la ve el alumno de todos los niveles.
                Spacer(Modifier.height(12.dp))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for ((vista, rotulo) in listOf(VistaDeNotas.TAREAS to "Mis tareas", VistaDeNotas.BOLETA to "Mi boleta")) {
                        val modificador = Modifier.weight(1f).heightIn(min = 48.dp)
                        if (estado.vistaDeNotas == vista) Button(onClick = { modelo.verEnNotas(vista) }, modifier = modificador) { Text(rotulo) }
                        else OutlinedButton(onClick = { modelo.verEnNotas(vista) }, modifier = modificador) { Text(rotulo) }
                    }
                }
                if (enBoleta) {
                    ContenidoDeBoleta(estado, modelo)
                    return@Column
                }
                if (notas == null && estado.cargandoNotas) {
                    Spacer(Modifier.height(48.dp))
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                }
                estado.errorNotas?.let {
                    Spacer(Modifier.height(12.dp))
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp)) {
                            Text(it, color = MaterialTheme.colorScheme.error)
                            TextButton(onClick = { modelo.cargarNotas() }) { Text("Reintentar") }
                        }
                    }
                }
                if (notas != null) ContenidoDeNotas(notas, nombre = null)
                Spacer(Modifier.height(32.dp))
            }
        }
    }
}

/** Cada tarea de cada materia con lo publicado. Alumno (`nombre` nulo) o su familia (`nombre` = el del hijo). */
@Composable
internal fun ContenidoDeNotas(notas: MisCalificaciones, nombre: String?) {
    val cuenta = Notas.contar(notas.materias)
    Spacer(Modifier.height(12.dp))
    Text(
        listOfNotNull(
            notas.periodo,
            Notas.promedioGeneral(notas.materias)?.let { "promedio ${numeroNota(it)}" },
        ).joinToString(" · ").ifEmpty { if (nombre == null) "Tus tareas y tu promedio al día" else "Sus tareas y su promedio al día" },
        style = MaterialTheme.typography.titleMedium,
    )
    Text(
        if (nombre == null) {
            "Es tu promedio en vivo: se actualiza con cada nota que tu maestro publica. " +
                "La calificación de la boleta la captura tu maestro al cerrar el periodo y puede ser distinta."
        } else {
            "Es su promedio en vivo: se actualiza con cada nota que su maestro publica. " +
                "La calificación de la boleta la captura el maestro al cerrar el periodo y puede ser distinta."
        },
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
    Spacer(Modifier.height(8.dp))
    Text(
        "${cuenta[EstadoDeTarea.CALIFICADA] ?: 0} calificadas · ${Notas.porCalificar(cuenta)} por calificar · " +
            "${cuenta[EstadoDeTarea.SIN_ENTREGAR] ?: 0} sin entregar",
        style = MaterialTheme.typography.bodyMedium,
    )

    if (notas.materias.isEmpty()) {
        Spacer(Modifier.height(16.dp))
        EstadoVacio(
            "Todavía no hay calificaciones",
            if (nombre == null) "Cuando tus maestros publiquen tareas y calificaciones, las verás aquí por materia."
            else "Cuando sus maestros publiquen tareas y calificaciones, las verás aquí por materia.",
            icono = R.drawable.ic_notas,
            modulo = Modulo.NOTAS,
        )
    }
    notas.materias.forEach { m ->
        Spacer(Modifier.height(20.dp))
        Materia(m)
    }
}

@Composable
private fun Materia(m: MateriaConNotas) {
    Text(m.curso, style = MaterialTheme.typography.titleMedium)
    Spacer(Modifier.height(8.dp))
    Card(Modifier.fillMaxWidth()) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text("Promedio en vivo de la materia", style = MaterialTheme.typography.bodySmall)
                Spacer(Modifier.height(6.dp))
                LinearProgressIndicator(
                    progress = { ((m.total ?: 0.0) / 100.0).toFloat().coerceIn(0f, 1f) },
                    modifier = Modifier.fillMaxWidth().semantics { contentDescription = "Promedio de ${m.curso}" },
                )
            }
            Spacer(Modifier.width(12.dp))
            Text(
                m.total?.let { numeroNota(it) } ?: "—",
                style = MaterialTheme.typography.headlineSmall,
                modifier = Modifier.widthIn(min = 56.dp),
            )
        }
        if (m.tareas.isEmpty()) {
            Text(
                "Esta materia todavía no tiene tareas en el periodo.",
                style = MaterialTheme.typography.bodySmall,
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, bottom = 12.dp),
            )
        }
        m.tareas.forEach { t ->
            HorizontalDivider()
            RenglonNota(t)
        }
    }
}

@Composable
private fun RenglonNota(t: TareaConNota) {
    val atencion = Notas.pideAtencion(t.estado)
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(t.titulo, fontWeight = FontWeight.SemiBold, maxLines = 3, overflow = TextOverflow.Ellipsis)
            Text(
                listOfNotNull(
                    t.categoria,
                    t.venceEn?.let { "vence ${Colegiaturas.fechaCorta(it)}" } ?: "sin fecha",
                    t.puntos?.takeIf { it > 0 }?.let { "vale ${numeroNota(it)} puntos" },
                ).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            t.observacion?.let {
                Text("«$it»", fontStyle = FontStyle.Italic, style = MaterialTheme.typography.bodyMedium)
            }
            Text(
                Notas.etiqueta(t.estado),
                style = MaterialTheme.typography.labelMedium,
                color = if (atencion) Acceso.Retardo else if (t.estado == EstadoDeTarea.CALIFICADA) Acceso.Permitido else Acceso.SinJuzgar,
            )
        }
        Spacer(Modifier.width(12.dp))
        Text(
            t.calificacion?.let { numeroNota(it) } ?: "—",
            style = MaterialTheme.typography.titleLarge,
            modifier = Modifier
                .widthIn(min = 44.dp)
                .semantics { contentDescription = t.calificacion?.let { "Calificación ${numeroNota(it)}" } ?: "Sin calificación" },
        )
    }
}

/** Como la web: sin decimales de más («8.75» no se redondea a «8.8»). */
private fun numeroNota(n: Double): String =
    java.math.BigDecimal(n).setScale(2, java.math.RoundingMode.HALF_UP).stripTrailingZeros().toPlainString()
