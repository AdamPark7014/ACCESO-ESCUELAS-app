package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Lo de la barra superior: «Actualizar» a la vista y la cuenta en un menú.
 *
 * Antes «Salir» vivía junto a «Actualizar», a un dedo de distancia: un toque
 * de más cerraba la sesión en pleno pase de lista (capataz de apps, 04-12-2026:
 * fricción y botones peligrosos al alcance). Ahora está en «Más» y pide
 * confirmación.
 */
@Composable
fun AccionesDeCuenta(actualizando: Boolean, alActualizar: () -> Unit, alSalir: () -> Unit) {
    var menu by remember { mutableStateOf(false) }
    var confirmar by remember { mutableStateOf(false) }
    TextButton(onClick = alActualizar, enabled = !actualizando) {
        Text(if (actualizando) "Actualizando…" else "Actualizar")
    }
    Box {
        IconButton(
            onClick = { menu = true },
            modifier = Modifier.size(48.dp).semantics { contentDescription = "Más opciones" },
        ) {
            Text("⋮", fontSize = 22.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
            DropdownMenuItem(
                text = { Text("Cerrar sesión") },
                onClick = {
                    menu = false
                    confirmar = true
                },
            )
        }
    }
    if (confirmar) {
        AlertDialog(
            onDismissRequest = { confirmar = false },
            title = { Text("¿Cerrar sesión?") },
            text = { Text("Tendrás que volver a escribir tu correo y contraseña.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmar = false
                    alSalir()
                }) { Text("Cerrar sesión") }
            },
            dismissButton = { TextButton(onClick = { confirmar = false }) { Text("Cancelar") } },
        )
    }
}
