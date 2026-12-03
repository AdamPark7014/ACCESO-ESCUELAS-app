package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.dominio.Reportes
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * Los reportes de conducta que la escuela ya le avisó a la familia, con
 * «Estoy enterado». Igual que en la web: sin notas internas ni quién lo levantó.
 */
@Composable
fun HojaReportes(estado: EstadoPortal, modelo: ModeloPortal) {
    val formato = DateTimeFormatter.ofPattern("d 'de' MMMM, h:mm a", Locale.forLanguageTag("es-MX"))
    AlertDialog(
        onDismissRequest = { modelo.cerrarReportes() },
        confirmButton = { TextButton(onClick = { modelo.cerrarReportes() }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Cerrar") } },
        title = { Text("Reportes de la escuela") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                estado.errorReportes?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                val rs = estado.reportes
                when {
                    estado.cargandoReportes && rs == null -> Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                    rs.isNullOrEmpty() -> Text("La escuela no te ha compartido ningún reporte.")
                    else -> rs.forEach { r ->
                        Card(Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text("${r.alumno} · ${Reportes.tipoLegible(r.tipo)} · ${Reportes.gravedadLegible(r.gravedad)}", fontWeight = FontWeight.SemiBold)
                                val fecha = runCatching { OffsetDateTime.parse(r.ocurrioEn).atZoneSameInstant(ZoneId.of("America/Mexico_City")).format(formato) }.getOrDefault("")
                                Text("$fecha · ${Reportes.estadoLegible(r.estado)}", style = MaterialTheme.typography.bodySmall)
                                Text(r.descripcion)
                                if (r.medidas.isNotBlank()) Text("Qué se hizo: ${r.medidas}", style = MaterialTheme.typography.bodySmall)
                                if (r.cierre.isNotBlank()) {
                                    HorizontalDivider()
                                    Text("Cómo se resolvió: ${r.cierre}", style = MaterialTheme.typography.bodySmall)
                                }
                                if (r.enterado) Text("Ya marcaste que estás enterado.", style = MaterialTheme.typography.bodySmall)
                                else Button(onClick = { modelo.marcarEnterado(r.id) }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Estoy enterado") }
                            }
                        }
                    }
                }
            }
        },
    )
}
