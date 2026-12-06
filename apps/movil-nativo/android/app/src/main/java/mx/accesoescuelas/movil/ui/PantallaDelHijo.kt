package mx.accesoescuelas.movil.ui

import androidx.activity.compose.BackHandler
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
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.dominio.MisClases

/**
 * Lo escolar de un hijo, para su familia: sus tareas, sus calificaciones y su boleta publicada.
 *
 * Paridad con la web de la familia (06-12-2026): ahí la tarjeta del hijo ya dice qué entregó, cómo va por materia
 * y su boleta. Aquí se usan las mismas piezas que el alumno ve en «Mis clases» y «Notas», en tercera persona y sin
 * botones de entregar: la familia mira, no entrega.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaDelHijo(estado: EstadoPortal, modelo: ModeloPortal) {
    val hijo = estado.hijoAbierto ?: return
    val nombre = hijo.nombre.substringBefore(' ').ifEmpty { hijo.nombre }
    BackHandler { modelo.cerrarHijo() }
    val vista = estado.vistaDelHijo
    val cargando = when (vista) {
        VistaDelHijo.TAREAS -> estado.cargandoClases
        VistaDelHijo.CALIFICACIONES -> estado.cargandoNotas
        VistaDelHijo.BOLETA -> estado.cargandoBoletas
    }
    Scaffold(
        topBar = {
            BarraConAtras(
                descripcionDeAtras = "Volver a Hoy",
                alAtras = { modelo.cerrarHijo() },
                titulo = { Text(hijo.nombre, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                acciones = { AccionesDeCuenta(cargando, { modelo.recargarHijo() }, { modelo.salir() }) },
            )
        },
    ) { relleno ->
        ZonaDeslizable(cargando, { modelo.recargarHijo() }, Modifier.padding(relleno)) {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp),
            ) {
                Spacer(Modifier.height(12.dp))
                val opciones = listOf(
                    VistaDelHijo.TAREAS to "Tareas",
                    VistaDelHijo.CALIFICACIONES to "Calificaciones",
                    VistaDelHijo.BOLETA to "Boleta",
                )
                SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                    opciones.forEachIndexed { i, (v, rotulo) ->
                        SegmentedButton(
                            selected = vista == v,
                            onClick = { modelo.verDelHijo(v) },
                            shape = SegmentedButtonDefaults.itemShape(index = i, count = opciones.size),
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) { Text(rotulo, maxLines = 1) }
                    }
                }
                when (vista) {
                    VistaDelHijo.TAREAS -> {
                        Carga(estado.clases == null && estado.cargandoClases, estado.errorClases) { modelo.cargarClases() }
                        estado.clases?.let { c ->
                            ContenidoDeClases(c, MisClases.principal(c.pendientes), nombre = nombre, alAbrir = null)
                        }
                    }

                    VistaDelHijo.CALIFICACIONES -> {
                        Carga(estado.notas == null && estado.cargandoNotas, estado.errorNotas) { modelo.cargarNotas() }
                        estado.notas?.let { ContenidoDeNotas(it, nombre = nombre) }
                    }

                    VistaDelHijo.BOLETA -> ContenidoDeBoleta(estado, modelo)
                }
                Spacer(Modifier.height(32.dp))
            }
        }
    }
}

/** El círculo de la primera carga o el error con «Reintentar». */
@Composable
private fun Carga(primeraCarga: Boolean, error: String?, reintentar: () -> Unit) {
    if (primeraCarga) {
        Spacer(Modifier.height(48.dp))
        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
    }
    error?.let {
        Spacer(Modifier.height(12.dp))
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(it, color = MaterialTheme.colorScheme.error)
                Row { TextButton(onClick = reintentar, modifier = Modifier.heightIn(min = 48.dp)) { Text("Reintentar") } }
            }
        }
    }
}
