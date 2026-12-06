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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.AvisoDelPortal
import mx.accesoescuelas.movil.dominio.Colegiaturas
import mx.accesoescuelas.movil.dominio.DestinoDeAviso
import mx.accesoescuelas.movil.dominio.DestinoDeComunicacion
import mx.accesoescuelas.movil.dominio.MisAvisos

/**
 * «Mis avisos» del alumno con cuenta propia: tarea nueva, calificación, comentario del maestro, boleta (A-01).
 * Espejo de `apps/web/app/mi-aula/avisos/page.tsx`. Son los de SU cuenta, no los de su familia, y solo se ven en
 * el portal: a un alumno sin cuenta no le llega ninguno.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaAvisos(
    estado: EstadoPortal,
    modelo: ModeloPortal,
    /** La entrada a los comunicados de la escuela (la pone el portal: aquí no se conocen sus modelos). */
    entradaComunicados: @Composable () -> Unit = {},
) {
    val avisos = estado.avisos
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Mis avisos") },
                actions = { AccionesDeCuenta(estado.cargandoAvisos, { modelo.cargarAvisos() }, { modelo.salir() }) },
            )
        },
    ) { relleno ->
        ZonaDeslizable(estado.cargandoAvisos, { modelo.cargarAvisos() }, Modifier.padding(relleno)) {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp),
            ) {
                Spacer(Modifier.height(12.dp))
                entradaComunicados()
                if (avisos == null && estado.cargandoAvisos) {
                    Spacer(Modifier.height(48.dp))
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                }
                estado.errorAvisos?.let {
                    Spacer(Modifier.height(12.dp))
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp)) {
                            Text(it, color = MaterialTheme.colorScheme.error)
                            TextButton(onClick = { modelo.cargarAvisos() }) { Text("Reintentar") }
                        }
                    }
                }
                // Con error no se dice «Estás al día» ni «no tienes avisos»: contradiría el aviso rojo
                // de arriba. Lo que ya se había traído se sigue viendo debajo.
                if (avisos != null) {
                    val sinLeer = MisAvisos.sinLeer(avisos)
                    if (avisos.isNotEmpty() && estado.errorAvisos == null) {
                        Spacer(Modifier.height(12.dp))
                        Text(
                            if (sinLeer == 0) "Estás al día" else if (sinLeer == 1) "Tienes 1 sin leer" else "Tienes $sinLeer sin leer",
                            style = MaterialTheme.typography.titleMedium,
                        )
                        Spacer(Modifier.height(12.dp))
                    }
                    if (avisos.isEmpty() && estado.errorAvisos == null) {
                        EstadoVacio(
                            "Todavía no tienes avisos",
                            "Aquí te avisamos de una tarea nueva, una calificación o un comentario de tu maestro.",
                            icono = R.drawable.ic_avisos,
                            modulo = Modulo.AVISOS,
                        )
                    }
                    avisos.forEach { a ->
                        TarjetaDeAviso(a, modelo)
                        Spacer(Modifier.height(8.dp))
                    }
                }
                Spacer(Modifier.height(32.dp))
            }
        }
    }
}

@Composable
private fun TarjetaDeAviso(a: AvisoDelPortal, modelo: ModeloPortal) {
    val sinLeer = a.leidaEn == null
    val destino = MisAvisos.destino(a)
    // Un comunicado o una conversación: el botón abre ESE registro, no la bandeja.
    val registro = DestinoDeComunicacion.deAviso(a)
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Text(a.titulo, fontWeight = if (sinLeer) FontWeight.Bold else FontWeight.Normal)
            Text(
                "${a.tipo.lowercase().replaceFirstChar { it.uppercase() }} · ${Colegiaturas.fechaCorta(a.creadoEn)}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(4.dp))
            Text(a.cuerpo, style = MaterialTheme.typography.bodyMedium)
            if (destino != null || registro != null || sinLeer) {
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (registro != null) {
                        OutlinedButton(
                            onClick = {
                                if (sinLeer) modelo.marcarAvisoLeido(a.id)
                                BuzonDeDestino.poner(registro)
                            },
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) { Text(DestinoDeComunicacion.etiquetaDelBoton(registro)) }
                    }
                    if (destino != null) {
                        val etiqueta = when (destino) {
                            DestinoDeAviso.NOTAS -> "Ver mi calificación"
                            DestinoDeAviso.BOLETA -> "Ver mi boleta"
                            DestinoDeAviso.CLASES -> "Ver la tarea"
                        }
                        OutlinedButton(
                            onClick = {
                                if (sinLeer) modelo.marcarAvisoLeido(a.id)
                                when (destino) {
                                    DestinoDeAviso.BOLETA -> modelo.verMiBoleta()
                                    DestinoDeAviso.NOTAS -> modelo.irA(Pestana.NOTAS)
                                    DestinoDeAviso.CLASES -> modelo.irA(Pestana.CLASES)
                                }
                            },
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) { Text(etiqueta) }
                    }
                    if (sinLeer) {
                        TextButton(onClick = { modelo.marcarAvisoLeido(a.id) }, modifier = Modifier.heightIn(min = 48.dp)) {
                            Text("Marcar como leído")
                        }
                    }
                }
            }
        }
    }
}
