package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.background
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.Mensajes

/*
 * Las piezas que comparten Mensajes y Comunicados: el avatar con iniciales, los avisos de «sin conexión» y de error,
 * el vacío con su acción, la barra con «Atrás» y las pestañas con insignia. Una sola forma de decir cada cosa.
 */

/** Colores del avatar: todos pasan 4.5:1 con letras blancas. Los mismos del círculo de «Hoy». */
private val TONOS_DE_AVATAR = listOf(
    Color(0xFF1B4965),
    Color(0xFF5A6672),
    Color(0xFF4A6D7C),
    Color(0xFF6B4F71),
    Color(0xFF2F6D5B),
)

/**
 * El círculo con las iniciales de la otra persona. No hay foto: esta plataforma no guarda la cara de nadie, y a un
 * maestro o a una familia se les reconoce por el nombre. El nombre se lee en la fila, así que el círculo no se anuncia.
 */
@Composable
fun AvatarDeContacto(nombre: String, modifier: Modifier = Modifier, tamano: Dp = 48.dp) {
    val tono = TONOS_DE_AVATAR[Mensajes.tonoDe(nombre, TONOS_DE_AVATAR.size)]
    Box(
        modifier
            .size(tamano)
            .background(tono, CircleShape)
            .clearAndSetSemantics { },
        contentAlignment = Alignment.Center,
    ) {
        Text(
            Mensajes.iniciales(nombre),
            color = Color.White,
            fontWeight = FontWeight.Bold,
            fontSize = (tamano.value * 0.36f).sp,
        )
    }
}

/** Un aviso que no tapa lo que ya se ve: «sin conexión», o un fallo con lo anterior todavía en pantalla. */
@Composable
fun AvisoEnLinea(
    texto: String,
    modifier: Modifier = Modifier,
    esError: Boolean = false,
    accion: String? = null,
    alAccion: (() -> Unit)? = null,
) {
    val fondo = if (esError) MaterialTheme.colorScheme.errorContainer else MaterialTheme.colorScheme.secondaryContainer
    val tinta = if (esError) MaterialTheme.colorScheme.onErrorContainer else MaterialTheme.colorScheme.onSecondaryContainer
    Surface(
        modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
        color = fondo,
        contentColor = tinta,
    ) {
        Row(
            Modifier.padding(start = 16.dp, end = 8.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(texto, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f).padding(vertical = 8.dp))
            if (accion != null && alAccion != null) {
                TextButton(onClick = alAccion, modifier = Modifier.heightIn(min = 48.dp)) { Text(accion) }
            }
        }
    }
}

/** La rueda con una frase: cargando algo por primera vez. */
@Composable
fun CargandoConTexto(texto: String, modifier: Modifier = Modifier) {
    Column(
        modifier.fillMaxWidth().padding(top = 64.dp, start = 24.dp, end = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        CircularProgressIndicator()
        Spacer(Modifier.height(16.dp))
        Text(
            texto,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
    }
}

/**
 * Lo que dijo el servidor (o la falta de señal) con la acción que lo arregla. Si no hay nada que reintentar —no
 * tienes permiso, ya no existe— solo se explica.
 */

/**
 * Para el fallo dentro de `ZonaDeslizable`: sin desplazamiento propio, el gesto de deslizar hacia abajo no llega al
 * indicador y la única salida era el botón «Reintentar». Con esto también se reintenta deslizando, como en la lista.
 */
@Composable
fun Modifier.deslizableParaReintentar(): Modifier = fillMaxSize().verticalScroll(rememberScrollState())

@Composable
fun PantallaDeFallo(
    mensaje: String,
    modifier: Modifier = Modifier,
    alReintentar: (() -> Unit)? = null,
    etiquetaDeReintento: String = "Reintentar",
    alVolver: (() -> Unit)? = null,
    etiquetaDeVolver: String = "Volver",
) {
    Column(
        modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 48.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            mensaje,
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.error,
            textAlign = TextAlign.Center,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
        if (alReintentar != null) {
            Spacer(Modifier.height(16.dp))
            Button(onClick = alReintentar, modifier = Modifier.heightIn(min = 48.dp)) { Text(etiquetaDeReintento) }
        }
        if (alVolver != null) {
            Spacer(Modifier.height(8.dp))
            OutlinedButton(onClick = alVolver, modifier = Modifier.heightIn(min = 48.dp)) { Text(etiquetaDeVolver) }
        }
    }
}

/** Nada que mostrar todavía: por qué, y qué hacer. */
@Composable
fun EstadoVacio(
    titulo: String,
    texto: String,
    modifier: Modifier = Modifier,
    etiquetaDeAccion: String? = null,
    alAccionar: (() -> Unit)? = null,
    icono: Int? = null,
    modulo: Modulo = Modulo.HOY,
    /** Solo si el padre no se desplaza: así «deslizar para actualizar» llega aunque no haya nada. */
    desplazable: Boolean = false,
) {
    Column(
        modifier.fillMaxWidth().then(if (desplazable) Modifier.verticalScroll(rememberScrollState()) else Modifier).padding(horizontal = 32.dp, vertical = 56.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (icono != null) {
            IlustracionDeVacio(icono, modulo)
            Spacer(Modifier.height(20.dp))
        }
        Text(titulo, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
        Spacer(Modifier.height(8.dp))
        Text(
            texto,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
        )
        if (etiquetaDeAccion != null && alAccionar != null) {
            Spacer(Modifier.height(20.dp))
            Button(onClick = alAccionar, modifier = Modifier.heightIn(min = 48.dp)) { Text(etiquetaDeAccion) }
        }
    }
}

/**
 * La ilustración de un vacío: el ícono del módulo en grande, sobre un círculo de su
 * color. Un vacío con solo texto se lee como pantalla rota (capataz de apps §2g).
 */
@Composable
fun IlustracionDeVacio(icono: Int, modulo: Modulo) {
    val c = modulo.color
    Box(
        Modifier
            .size(112.dp)
            .background(c.copy(alpha = 0.12f), CircleShape)
            .clearAndSetSemantics { },
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.size(72.dp).background(c.copy(alpha = 0.18f), CircleShape), contentAlignment = Alignment.Center) {
            Icon(painterResource(icono), contentDescription = null, tint = c, modifier = Modifier.size(40.dp))
        }
    }
}

/** El contador redondo de «sin leer» de una fila: «3», «99+». */
@Composable
fun ContadorDeNoLeidos(cuantos: Int, modifier: Modifier = Modifier) {
    val etiqueta = Mensajes.etiquetaDeNoLeidos(cuantos) ?: return
    Box(
        modifier
            .defaultMinSize(minWidth = 24.dp, minHeight = 24.dp)
            .background(MaterialTheme.colorScheme.primary, CircleShape)
            .padding(horizontal = 7.dp)
            .clearAndSetSemantics { },
        contentAlignment = Alignment.Center,
    ) {
        Text(
            etiqueta,
            color = MaterialTheme.colorScheme.onPrimary,
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
        )
    }
}

/** La barra de una pantalla completa: «Atrás» a la izquierda, lo suyo a la derecha. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BarraConAtras(
    descripcionDeAtras: String,
    alAtras: () -> Unit,
    titulo: @Composable () -> Unit,
    acciones: @Composable RowScope.() -> Unit = {},
) {
    TopAppBar(
        title = titulo,
        navigationIcon = {
            IconButton(onClick = alAtras, modifier = Modifier.size(48.dp)) {
                Icon(painterResource(R.drawable.ic_atras), contentDescription = descripcionDeAtras)
            }
        },
        actions = acciones,
    )
}

/** El botón de tres puntos de la barra: igual que el de las demás pantallas. */
@Composable
fun BotonDeMasOpciones(alTocar: () -> Unit, modifier: Modifier = Modifier) {
    IconButton(
        onClick = alTocar,
        modifier = modifier.size(48.dp).semantics { contentDescription = "Más opciones" },
    ) {
        Text("⋮", fontSize = 22.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** La pestaña «Mensajes» con la insignia de lo que falta por leer. */
@Composable
fun RowScope.PestanaDeMensajes(seleccionada: Boolean, noLeidos: Int, alTocar: () -> Unit) {
    val etiqueta = Mensajes.etiquetaDeNoLeidos(noLeidos)
    NavigationBarItem(
        selected = seleccionada,
        onClick = alTocar,
        icon = {
            BadgedBox(badge = { if (etiqueta != null) Badge { Text(etiqueta) } }) {
                Icon(painterResource(R.drawable.ic_mensajes), contentDescription = null)
            }
        },
        label = { Text("Mensajes") },
        colors = coloresDePestana(Modulo.MENSAJES),
        modifier = Modifier.semantics {
            contentDescription = if (noLeidos > 0) "Mensajes, ${Mensajes.noLeidosEnPalabras(noLeidos)}" else "Mensajes"
        },
    )
}

/** La pestaña «Comunicados» con la insignia de los que no se han abierto. */
@Composable
fun RowScope.PestanaDeComunicados(seleccionada: Boolean, sinLeer: Int, alTocar: () -> Unit) {
    val etiqueta = Mensajes.etiquetaDeNoLeidos(sinLeer)
    NavigationBarItem(
        selected = seleccionada,
        onClick = alTocar,
        icon = {
            BadgedBox(badge = { if (etiqueta != null) Badge { Text(etiqueta) } }) {
                Icon(painterResource(R.drawable.ic_comunicados), contentDescription = null)
            }
        },
        // «Avisos», como la del alumno: «Comunicados» no cabe en cinco pestañas a 360 dp y salía «Comunica…».
        label = { Text("Avisos", maxLines = 1) },
        colors = coloresDePestana(Modulo.AVISOS),
        modifier = Modifier.semantics {
            contentDescription = when {
                sinLeer == 1 -> "Avisos de la escuela, 1 sin leer"
                sinLeer > 1 -> "Avisos de la escuela, $sinLeer sin leer"
                else -> "Avisos de la escuela"
            }
        },
    )
}
