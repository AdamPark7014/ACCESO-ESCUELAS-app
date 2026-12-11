package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.HijoDelPortal

/**
 * Piezas que comparten las pantallas de la familia que se abren encima de una pestaña (avisos, justificantes,
 * privacidad, canales, día de un hijo). Espejo en iOS: `UI/PiezasComunes.swift`.
 */

/**
 * Un botón de texto dentro de una tarjeta o al borde de la lista: el texto queda alineado con lo demás y el área de
 * toque conserva su relleno (el botón sigue midiendo 48 dp de alto).
 */
internal fun Modifier.alineadoAlTexto(): Modifier = this.offset(x = (-12).dp)

/** La barra de una pantalla con flecha de regreso. El botón mide 48 dp: se alcanza con el pulgar. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun BarraDePantalla(titulo: String, alVolver: () -> Unit, acciones: @Composable RowScope.() -> Unit = {}) {
    TopAppBar(
        title = { Text(titulo, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.semantics { heading() }) },
        navigationIcon = {
            IconButton(onClick = alVolver, modifier = Modifier.size(48.dp)) {
                Icon(painterResource(R.drawable.ic_atras), contentDescription = "Volver")
            }
        },
        actions = acciones,
    )
}

/** Mientras llega la primera respuesta. */
@Composable
internal fun Cargando(modifier: Modifier = Modifier) {
    Box(modifier.fillMaxWidth().padding(top = 48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
}

/** Un cuadrito redondeado con el ícono del módulo, del color del módulo. */
@Composable
internal fun IconoDeModulo(icono: Int, modulo: Modulo, tamano: Dp = 40.dp) {
    val c = modulo.color
    Box(
        Modifier.size(tamano).background(c.copy(alpha = 0.14f), RoundedCornerShape(12.dp)),
        contentAlignment = Alignment.Center,
    ) { Icon(painterResource(icono), contentDescription = null, tint = c, modifier = Modifier.size(tamano * 0.55f)) }
}

/** Una lista sin nada: qué es, y qué va a pasar aquí. Nunca una pantalla en blanco. */
@Composable
internal fun EstadoVacio(icono: Int, modulo: Modulo, titulo: String, texto: String, modifier: Modifier = Modifier) {
    Column(
        modifier.fillMaxWidth().padding(horizontal = 32.dp, vertical = 48.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        IconoDeModulo(icono, modulo, 64.dp)
        Spacer(Modifier.height(4.dp))
        Text(titulo, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
        Text(
            texto,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
        )
    }
}

/** Los hijos de la sesión como los entiende el dominio de avisos y de privacidad. */
internal fun EstadoPortal.hijosDelPortal(): List<HijoDelPortal> =
    dia?.hijos.orEmpty().map {
        HijoDelPortal(
            id = it.alumnoId,
            nombre = it.nombre,
            nivel = it.nivel,
            grupoId = null,
            grupoNombre = it.grupo,
            puedeConsentir = it.puedeConsentir,
            parentesco = it.parentesco,
        )
    }
