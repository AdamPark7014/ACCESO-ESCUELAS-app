package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.dominio.CargoPorPagar
import mx.accesoescuelas.movil.dominio.Colegiaturas
import mx.accesoescuelas.movil.dominio.HijoConCuenta

/**
 * Pagos de colegiaturas, para la familia, con una mano y mala señal.
 *
 * - Lo vencido viene marcado; lo que no vence todavía, no.
 * - El botón de pago va fijo abajo con el total: es la acción a la que vino.
 * - El cobro se hace en la pasarela (navegador); al volver se recarga solo.
 * - Sin red, lo que ya estaba en pantalla se queda con un aviso.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaPagos(estado: EstadoPortal, modelo: ModeloPortal) {
    val cuenta = estado.cuenta
    val total = cuenta?.let { Colegiaturas.totalElegido(it, estado.elegidos) } ?: 0L
    val medios = cuenta?.mediosEnLinea.orEmpty()

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Pagos") },
                actions = { AccionesDeCuenta(estado.cargandoCuenta, { modelo.cargarCuenta() }, { modelo.salir() }) },
            )
        },
        bottomBar = {
            if (cuenta != null && cuenta.hijos.any { it.pendientes.isNotEmpty() }) {
                BarraDePago(
                    total = total,
                    elegidos = estado.elegidos.size,
                    medios = medios,
                    pagando = estado.pagando,
                    error = estado.errorCuenta,
                    alPagar = { modelo.pagar(it) },
                )
            }
        },
    ) { relleno ->
        ZonaDeslizable(estado.cargandoCuenta, { modelo.cargarCuenta() }, Modifier.padding(relleno)) {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp),
            ) {
                estado.resultadoPago?.let { r ->
                    Spacer(Modifier.height(12.dp))
                    BandaResultado(r) { modelo.cerrarResultado() }
                }
                if (cuenta == null && estado.cargandoCuenta) {
                    Spacer(Modifier.height(48.dp))
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                }
                // Con la barra de pago a la vista el error va junto al botón; aquí
                // solo cuando no hay barra (sin cuenta o sin pendientes).
                estado.errorCuenta?.takeIf { cuenta == null || cuenta.hijos.none { h -> h.pendientes.isNotEmpty() } }?.let {
                    Spacer(Modifier.height(12.dp))
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp)) {
                            Text(it, color = MaterialTheme.colorScheme.error)
                            TextButton(onClick = { modelo.cargarCuenta() }) { Text("Reintentar") }
                        }
                    }
                }
                if (cuenta != null) {
                    Spacer(Modifier.height(12.dp))
                    Resumen(cuenta.totalHoyCentavos, cuenta.vencidoCentavos)
                    if (cuenta.hijos.isEmpty()) {
                        Spacer(Modifier.height(24.dp))
                        Text("No hay alumnos con colegiaturas en tu cuenta.")
                    }
                    if (medios.isEmpty() && cuenta.hijos.any { it.pendientes.isNotEmpty() }) {
                        Spacer(Modifier.height(12.dp))
                        Text(
                            "El colegio todavía no recibe pagos en línea: paga en caja.",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                    cuenta.hijos.forEach { h ->
                        Spacer(Modifier.height(16.dp))
                        TarjetaDeHijo(h, estado.elegidos, enabled = !estado.pagando) { modelo.alternar(it) }
                    }
                }
                Spacer(Modifier.height(32.dp))
            }
        }
    }
}

@Composable
private fun Resumen(hoy: Long, vencido: Long) {
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Text("Por pagar hoy", style = MaterialTheme.typography.bodyMedium)
            Text(
                Colegiaturas.pesos(hoy),
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.SemiBold,
            )
            if (vencido > 0) {
                Text(
                    "${Colegiaturas.pesos(vencido)} ya vencieron",
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodyMedium,
                )
            } else if (hoy == 0L) {
                Text("Estás al corriente.", style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

@Composable
private fun TarjetaDeHijo(
    h: HijoConCuenta,
    elegidos: Set<String>,
    enabled: Boolean,
    alternar: (String) -> Unit,
) {
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(vertical = 8.dp)) {
            Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                Text(h.nombre, style = MaterialTheme.typography.titleMedium)
                h.grupo?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall)
                }
            }
            if (h.pendientes.isEmpty()) {
                Text(
                    "Sin pagos pendientes.",
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
            h.pendientes.forEach { c ->
                HorizontalDivider()
                RenglonCargo(c, c.id in elegidos, enabled) { alternar(c.id) }
            }
            if (h.pagados.isNotEmpty()) {
                HorizontalDivider()
                Column(Modifier.padding(horizontal = 16.dp, vertical = 10.dp)) {
                    Text("Pagado", style = MaterialTheme.typography.labelMedium)
                    h.pagados.take(3).forEach {
                        Text(
                            "${it.descripcion} · ${Colegiaturas.pesos(it.montoCentavos)}" +
                                (it.pagadoEn?.let { f -> " · ${Colegiaturas.fechaCorta(f)}" } ?: ""),
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun RenglonCargo(c: CargoPorPagar, elegido: Boolean, enabled: Boolean, alternar: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            // Toda la fila es el objetivo táctil, no solo la casilla.
            // `toggleable` y no `clickable`: así TalkBack dice «marcada» o no.
            .toggleable(value = elegido, enabled = enabled, role = Role.Checkbox, onValueChange = { alternar() })
            .padding(start = 4.dp, end = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // La casilla con su aire de 48 dp: sin él se veía pegada al texto y diminuta.
        Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) {
            Checkbox(checked = elegido, onCheckedChange = null, enabled = enabled)
        }
        Column(Modifier.weight(1f)) {
            Text(c.descripcion, style = MaterialTheme.typography.bodyLarge)
            val detalle = buildList {
                add(if (c.vencido) "Venció el ${Colegiaturas.fechaCorta(c.venceEn)}" else "Vence el ${Colegiaturas.fechaCorta(c.venceEn)}")
                if (c.descuentoCentavos > 0) add("beca −${Colegiaturas.pesos(c.descuentoCentavos)}")
                if (c.recargoCentavos > 0) add("recargo ${Colegiaturas.pesos(c.recargoCentavos)}")
            }.joinToString(" · ")
            Text(
                detalle,
                style = MaterialTheme.typography.bodySmall,
                color = if (c.vencido) MaterialTheme.colorScheme.error
                else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(Modifier.width(8.dp))
        Text(Colegiaturas.pesos(c.totalCentavos), fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun BarraDePago(
    total: Long,
    elegidos: Int,
    medios: List<String>,
    pagando: Boolean,
    error: String?,
    alPagar: (String) -> Unit,
) {
    Surface(tonalElevation = 3.dp, shadowElevation = 6.dp) {
        Column(Modifier.fillMaxWidth().padding(16.dp)) {
            if (error != null) {
                Text(
                    error,
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier
                        .padding(bottom = 8.dp)
                        .semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(
                    if (elegidos == 1) "1 cargo" else "$elegidos cargos",
                    style = MaterialTheme.typography.bodyMedium,
                )
                Text(Colegiaturas.pesos(total), fontWeight = FontWeight.Bold)
            }
            Spacer(Modifier.height(8.dp))
            // Un solo botón principal: el primer medio. El segundo, delineado.
            medios.forEachIndexed { i, m ->
                val etiqueta = if (pagando) "Abriendo el pago…"
                else "Pagar ${Colegiaturas.pesos(total)} con ${Colegiaturas.etiquetaMedio(m)}"
                val activo = !pagando && elegidos > 0
                if (i == 0) {
                    Button(
                        onClick = { alPagar(m) },
                        enabled = activo,
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    ) { Text(etiqueta) }
                } else {
                    Spacer(Modifier.height(8.dp))
                    OutlinedButton(
                        onClick = { alPagar(m) },
                        enabled = activo,
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    ) { Text(etiqueta) }
                }
            }
        }
    }
}

@Composable
private fun BandaResultado(r: ResultadoPago, cerrar: () -> Unit) {
    val (texto, color) = when (r) {
        ResultadoPago.CONFIRMANDO -> "Confirmando tu pago con el colegio…" to MaterialTheme.colorScheme.onSurface
        ResultadoPago.PAGADO -> "Pago recibido. Ya se ve en tu estado de cuenta." to Acceso.Permitido
        ResultadoPago.EN_PROCESO ->
            "Tu pago está en proceso. Si pagaste en efectivo puede tardar hasta un día." to Acceso.Retardo
        ResultadoPago.SIN_COBRO -> "No se cobró nada. Puedes intentarlo de nuevo." to Acceso.SinJuzgar
    }
    Card(Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite }) {
        Row(Modifier.padding(start = 16.dp, end = 4.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(texto, color = color, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
            if (r != ResultadoPago.CONFIRMANDO) TextButton(onClick = cerrar) { Text("Cerrar") }
        }
    }
}
