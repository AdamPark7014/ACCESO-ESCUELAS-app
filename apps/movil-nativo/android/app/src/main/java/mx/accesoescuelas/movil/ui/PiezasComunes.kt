package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.text.font.FontWeight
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

/**
 * La barra de una pestaña (Avisos, Pagos, Más): el título grande y firme, igual de peso que el saludo de «Hoy», para
 * que las cuatro pestañas se sientan una sola app. Con 4 acciones como máximo (cada una de 48 dp).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun BarraDePestana(titulo: String, acciones: @Composable RowScope.() -> Unit = {}) {
    TopAppBar(
        title = {
            Text(
                titulo,
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.semantics { heading() },
            )
        },
        actions = acciones,
    )
}

/**
 * Un renglón que lleva a otra pantalla: ícono del módulo sobre su tinte, título, una línea de apoyo y la flecha.
 * Mide 64 dp como mínimo y toda la fila se toca.
 */
@Composable
internal fun FilaNavegable(
    icono: Int,
    modulo: Modulo,
    titulo: String,
    detalle: String? = null,
    alTocar: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 64.dp)
            .clickable(role = Role.Button, onClickLabel = "Abrir") { alTocar() }
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconoDeModulo(icono, modulo, 40.dp)
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(titulo, style = MaterialTheme.typography.titleSmall)
            if (detalle != null) {
                Text(detalle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        Icon(
            painterResource(R.drawable.ic_siguiente),
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.size(24.dp),
        )
    }
}

/**
 * Confirmar una acción en una hoja que sube desde abajo, al alcance del pulgar, en vez de un diálogo centrado. El botón
 * grande es lo que se pidió; «cancelar» queda debajo y la hoja también se cierra deslizando. Si la acción borra o quita
 * algo, `destructivo` la pinta con el rojo de error.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun HojaDeConfirmacion(
    titulo: String,
    texto: String,
    confirmar: String,
    cancelar: String,
    alConfirmar: () -> Unit,
    alCancelar: () -> Unit,
    destructivo: Boolean = false,
    /** Falso mientras falte algo que escribir en `extra` (el motivo): el botón grande no deja confirmar. */
    confirmarHabilitado: Boolean = true,
    extra: @Composable () -> Unit = {},
) {
    ModalBottomSheet(onDismissRequest = alCancelar) {
        Column(
            Modifier.fillMaxWidth().padding(start = 24.dp, end = 24.dp, bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(titulo, style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
            Text(texto, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
            extra()
            Spacer(Modifier.height(4.dp))
            Button(
                onClick = alConfirmar,
                enabled = confirmarHabilitado,
                modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                colors = if (destructivo) {
                    ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error,
                        contentColor = MaterialTheme.colorScheme.onError,
                    )
                } else ButtonDefaults.buttonColors(),
            ) { Text(confirmar) }
            TextButton(onClick = alCancelar, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text(cancelar) }
        }
    }
}

/**
 * La ficha de un filtro (Todos / un hijo / sin entrar…): contorno suave, no el trazo grueso de fábrica, y al elegirla se
 * rellena con el color de la marca. Las mismas esquinas (12 dp) que los campos de texto.
 */
@Composable
internal fun FichaDeFiltro(
    seleccionada: Boolean,
    alTocar: () -> Unit,
    texto: String,
    conPalomita: Boolean = false,
    enabled: Boolean = true,
) {
    FilterChip(
        selected = seleccionada,
        onClick = alTocar,
        enabled = enabled,
        label = { Text(texto) },
        leadingIcon = if (conPalomita && seleccionada) {
            { Icon(painterResource(R.drawable.ic_check), contentDescription = null, modifier = Modifier.size(18.dp)) }
        } else null,
        border = FilterChipDefaults.filterChipBorder(
            enabled = enabled,
            selected = seleccionada,
            borderColor = MaterialTheme.colorScheme.outlineVariant,
            selectedBorderColor = androidx.compose.ui.graphics.Color.Transparent,
            borderWidth = 1.dp,
        ),
    )
}

/** Mientras llega la primera respuesta. */
/** ¿La persona usa la letra grande del teléfono? A partir de ahí lo que iba al lado del nombre baja a su propio renglón. */
@Composable
internal fun conLetraGrande(): Boolean = androidx.compose.ui.platform.LocalDensity.current.fontScale >= 1.3f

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

/**
 * Cuando no hay nada que mostrar porque falló la carga (sin señal, servidor caído): ícono, el mensaje y un solo botón.
 * Antes era una pantalla en blanco con una barra roja arriba. Con datos viejos a la vista se sigue usando [Aviso].
 */
@Composable
internal fun EstadoDeError(texto: String, alReintentar: () -> Unit, modifier: Modifier = Modifier) {
    Column(
        modifier.fillMaxWidth().padding(horizontal = 32.dp, vertical = 48.dp).semantics { liveRegion = LiveRegionMode.Polite },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        IconoDeModulo(R.drawable.ic_sin_red, Modulo.MAS, 64.dp)
        Spacer(Modifier.height(4.dp))
        Text(texto, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
        FilledTonalButton(onClick = alReintentar, modifier = Modifier.heightIn(min = 48.dp)) { Text("Reintentar") }
    }
}

/**
 * El lugar de un hijo en la lista de la cuenta: con él, cada hijo tiene el mismo color en Hoy, Pagos, Justificantes y
 * Privacidad (antes salía de un hash del nombre y un hermano cambiaba de color de una pantalla a otra).
 */
internal fun EstadoPortal.indiceDeHijo(alumnoId: String?): Int =
    dia?.hijos?.indexOfFirst { it.alumnoId == alumnoId } ?: -1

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
