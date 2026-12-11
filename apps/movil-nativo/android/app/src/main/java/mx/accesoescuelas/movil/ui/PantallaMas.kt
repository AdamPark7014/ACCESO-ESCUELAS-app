package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.R

/**
 * «Más»: lo que la familia usa de vez en cuando —avisar que un hijo no vendrá, los permisos de privacidad y por dónde
 * quiere que le avise el colegio— y salir de la cuenta. Cada fila solo existe si el servidor se la da a esta cuenta:
 * un 403 la esconde, no la explica.
 *
 * Espejo en iOS: `UI/PantallaMas.swift`.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaMas(estado: EstadoPortal, modelo: ModeloPortal) {
    var confirmarSalida by remember { mutableStateOf(false) }
    val porRevisar = estado.justificantes.datos.orEmpty().count { it.estado == "PENDIENTE" }
    val sesion = estado.sesion

    Scaffold(topBar = { TopAppBar(title = { Text("Más") }) }) { relleno ->
        Column(
            Modifier
                .padding(relleno)
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Card(Modifier.fillMaxWidth()) {
                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        Modifier.size(44.dp).background(MaterialTheme.colorScheme.primary, CircleShape).clearAndSetSemantics { },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(iniciales(sesion?.nombre), color = MaterialTheme.colorScheme.onPrimary, fontWeight = FontWeight.Bold)
                    }
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(sesion?.nombre.orEmpty(), style = MaterialTheme.typography.titleMedium, maxLines = 1)
                        Text(
                            sesion?.correo.orEmpty(),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                        )
                    }
                }
            }

            val filas = buildList<@Composable () -> Unit> {
                if (estado.justificantes.visible) add {
                    FilaDeMas(
                        icono = R.drawable.ic_justificante,
                        modulo = Modulo.SIN_ENTRAR,
                        titulo = "Justificantes",
                        detalle = if (porRevisar > 0) "$porRevisar por revisar" else "Avisa que tu hijo no vendrá",
                    ) { modelo.abrir(Ruta.Justificantes) }
                }
                if (estado.privacidad.visible) add {
                    FilaDeMas(
                        icono = R.drawable.ic_rostro,
                        modulo = Modulo.ENTRADAS,
                        titulo = "Privacidad y rostro",
                        detalle = "Entrar con la cara y aviso de privacidad",
                    ) { modelo.abrir(Ruta.Privacidad) }
                }
                if (estado.preferencias.visible) add {
                    FilaDeMas(
                        icono = R.drawable.ic_canales,
                        modulo = Modulo.AVISOS,
                        titulo = "Cómo te avisamos",
                        detalle = "Por dónde te llegan los avisos",
                    ) { modelo.abrir(Ruta.Canales) }
                }
            }
            if (filas.isNotEmpty()) {
                Card(Modifier.fillMaxWidth()) {
                    Column {
                        filas.forEachIndexed { i, fila ->
                            if (i > 0) HorizontalDivider()
                            fila()
                        }
                    }
                }
            }

            OutlinedButton(
                onClick = { confirmarSalida = true },
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            ) { Text("Cerrar sesión", color = MaterialTheme.colorScheme.error) }
        }
    }

    if (confirmarSalida) {
        AlertDialog(
            onDismissRequest = { confirmarSalida = false },
            title = { Text("¿Cerrar sesión?") },
            text = { Text("Tendrás que volver a escribir tu correo y contraseña.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmarSalida = false
                    modelo.salir()
                }) { Text("Cerrar sesión") }
            },
            dismissButton = { TextButton(onClick = { confirmarSalida = false }) { Text("Cancelar") } },
        )
    }
}

@Composable
private fun FilaDeMas(icono: Int, modulo: Modulo, titulo: String, detalle: String, alTocar: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 64.dp)
            .clickable(role = Role.Button) { alTocar() }
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconoDeModulo(icono, modulo, 40.dp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(titulo, style = MaterialTheme.typography.titleSmall)
            Text(detalle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Icon(
            painterResource(R.drawable.ic_siguiente),
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.size(24.dp),
        )
    }
}
