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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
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

    val hijos = estado.hijosDelPortal().map { it.nombreDePila }

    Scaffold(topBar = { BarraDePestana("Más") }) { relleno ->
        Column(
            Modifier
                .padding(relleno)
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            // El perfil dice a quién pertenece la cuenta y de quiénes es tutor, no solo un correo crudo.
            Card(Modifier.fillMaxWidth()) {
                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        Modifier.size(56.dp).background(MaterialTheme.colorScheme.primary, CircleShape).clearAndSetSemantics { },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            iniciales(sesion?.nombre),
                            color = MaterialTheme.colorScheme.onPrimary,
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                    Spacer(Modifier.width(16.dp))
                    Column(Modifier.weight(1f)) {
                        Text(sesion?.nombre.orEmpty(), style = MaterialTheme.typography.titleMedium, maxLines = 2)
                        if (hijos.isNotEmpty()) {
                            Text(
                                "Tutor de " + hijos.joinToString(", ").let { t ->
                                    if (hijos.size > 1) t.substringBeforeLast(", ") + " y " + hijos.last() else t
                                },
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 2,
                            )
                        }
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
                    FilaNavegable(
                        icono = R.drawable.ic_justificante,
                        modulo = Modulo.SIN_ENTRAR,
                        titulo = "Justificantes",
                        detalle = if (porRevisar > 0) "$porRevisar por revisar" else "Avisa que tu hijo no vendrá",
                    ) { modelo.abrir(Ruta.Justificantes) }
                }
                if (estado.privacidad.visible) add {
                    FilaNavegable(
                        icono = R.drawable.ic_rostro,
                        modulo = Modulo.ENTRADAS,
                        titulo = "Privacidad y rostro",
                        detalle = "Entrar con la cara y aviso de privacidad",
                    ) { modelo.abrir(Ruta.Privacidad) }
                }
                if (estado.preferencias.visible) add {
                    FilaNavegable(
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
                            if (i > 0) HorizontalDivider(Modifier.padding(start = 70.dp))
                            fila()
                        }
                    }
                }
            }

            // Salir es raro y destructivo: una fila tranquila al final, no un botón grande que compita con lo de uso diario.
            Card(Modifier.fillMaxWidth()) {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = 56.dp)
                        .clickable(role = Role.Button, onClickLabel = "Cerrar sesión") { confirmarSalida = true }
                        .padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        painterResource(R.drawable.ic_salida),
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.error,
                        modifier = Modifier.size(24.dp),
                    )
                    Spacer(Modifier.width(16.dp))
                    Text("Cerrar sesión", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.titleSmall)
                }
            }
            Spacer(Modifier.height(8.dp))
        }
    }

    if (confirmarSalida) {
        HojaDeConfirmacion(
            titulo = "¿Cerrar sesión?",
            texto = "Tendrás que volver a escribir tu correo y contraseña.",
            confirmar = "Cerrar sesión",
            cancelar = "Cancelar",
            destructivo = true,
            alConfirmar = {
                confirmarSalida = false
                modelo.salir()
            },
            alCancelar = { confirmarSalida = false },
        )
    }
}
