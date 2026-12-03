package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ScrollableTabRow
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.dominio.Horario
import java.time.LocalDate
import java.time.ZoneId

/**
 * El horario en el teléfono: un día a la vez, hoy primero. El maestro ve sus
 * clases de la semana; la familia y el alumno, las del grupo. El pase de lista
 * por clase se toma en la web o en «Mi jornada».
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaHorario(estado: EstadoPortal, modelo: ModeloPortal) {
    LaunchedEffect(Unit) { if (estado.horario == null && !estado.cargandoHorario) modelo.cargarHorario() }
    val hoy = LocalDate.now(ZoneId.of("America/Mexico_City")).dayOfWeek.value
    val bloques = estado.horario.orEmpty()
    val dias = Horario.diasVisibles(bloques)
    var dia by rememberSaveable { mutableIntStateOf(Horario.diaInicial(hoy, bloques)) }
    if (dia !in dias) dia = dias.first()

    Scaffold(topBar = { TopAppBar(title = { Text(if (estado.sesion?.rol == "DOCENTE") "Mi semana" else "Horario") }) }) { relleno ->
        Column(Modifier.padding(relleno).fillMaxSize()) {
            ScrollableTabRow(selectedTabIndex = dias.indexOf(dia).coerceAtLeast(0), edgePadding = 8.dp) {
                dias.forEach { d ->
                    Tab(
                        selected = d == dia,
                        onClick = { dia = d },
                        modifier = Modifier.heightIn(min = 48.dp),
                        text = { Text(Horario.DIAS[d - 1].take(3) + if (d == hoy) " · hoy" else "") },
                    )
                }
            }
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                when {
                    estado.cargandoHorario && estado.horario == null -> Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                    estado.errorHorario != null -> {
                        Text(estado.errorHorario, color = MaterialTheme.colorScheme.error)
                        TextButton(onClick = { modelo.cargarHorario() }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Reintentar") }
                    }
                    bloques.isEmpty() -> Text("Todavía no hay horario. Cuando la dirección lo arme, aparecerá aquí.")
                    Horario.delDia(bloques, dia).isEmpty() -> Text("Sin clases este día.")
                    else -> Horario.delDia(bloques, dia).forEach { b ->
                        Card(Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(16.dp)) {
                                Text(Horario.rango(b) + if (b.aula.isNotBlank()) " · ${b.aula}" else "", style = MaterialTheme.typography.bodySmall)
                                Text(b.materia, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                                Text(
                                    if (estado.sesion?.rol == "DOCENTE") b.grupo else b.docentes.joinToString(", ").ifBlank { "Sin maestro asignado" },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f),
                                )
                            }
                        }
                    }
                }
                Spacer(Modifier.height(24.dp))
            }
        }
    }
}
