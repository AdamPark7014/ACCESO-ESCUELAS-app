package mx.accesoescuelas.movil.ui

import androidx.compose.runtime.LaunchedEffect
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.R

/**
 * Lo de la barra superior: la cuenta en un menú «Más».
 *
 * Actualizar ya no es un botón de texto en cada barra (capataz de apps, 06-12-2026:
 * «Actualizar» escrito en todas las pantallas es de página web). En el teléfono se
 * actualiza deslizando hacia abajo (`ZonaDeslizable`); el menú conserva «Actualizar»
 * para quien no desliza (lector de pantalla, switch).
 *
 * «Cerrar sesión» sigue en el menú y pide confirmación: antes vivía junto a
 * «Actualizar», a un dedo de distancia, y un toque de más cerraba la sesión en
 * pleno pase de lista (capataz de apps, 04-12-2026).
 */
@Composable
fun AccionesDeCuenta(actualizando: Boolean, alActualizar: () -> Unit, alSalir: () -> Unit) {
    var menu by remember { mutableStateOf(false) }
    var confirmar by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { menu = true }, modifier = Modifier.size(48.dp)) {
            Icon(
                painterResource(R.drawable.ic_mas),
                contentDescription = "Más opciones",
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
            DropdownMenuItem(
                text = { Text(if (actualizando) "Actualizando…" else "Actualizar") },
                enabled = !actualizando,
                onClick = {
                    menu = false
                    alActualizar()
                },
            )
            HorizontalDivider()
            DropdownMenuItem(
                text = { Text("Cerrar sesión", color = MaterialTheme.colorScheme.error) },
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

/**
 * Deslizar hacia abajo para actualizar, como cualquier app del teléfono.
 *
 * Envuelve el cuerpo de una pestaña. El contenido tiene que poder desplazarse
 * (`verticalScroll` o una lista) para que el gesto llegue.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ZonaDeslizable(
    actualizando: Boolean,
    alActualizar: () -> Unit,
    modifier: Modifier = Modifier,
    contenido: @Composable BoxScope.() -> Unit,
) {
    // El círculo de arriba solo cuando la persona deslizó: las consultas automáticas
    // (al volver de la pasarela, por ejemplo) y la primera carga ya tienen su propio indicador.
    var deslizo by remember { mutableStateOf(false) }
    LaunchedEffect(actualizando) { if (!actualizando) deslizo = false }
    PullToRefreshBox(
        isRefreshing = deslizo && actualizando,
        onRefresh = { deslizo = true; alActualizar() },
        modifier = modifier.fillMaxSize(),
        content = contenido,
    )
}
