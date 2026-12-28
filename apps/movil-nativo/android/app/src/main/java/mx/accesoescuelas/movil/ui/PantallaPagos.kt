package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.CargoPorPagar
import mx.accesoescuelas.movil.dominio.Colegiaturas
import mx.accesoescuelas.movil.dominio.CuotaPorPagar
import mx.accesoescuelas.movil.dominio.HijoConCuenta
import mx.accesoescuelas.movil.dominio.TonoDeEntrada

/**
 * Lo que la familia debe (cuota de acceso y colegiaturas), con una mano y mala señal.
 *
 * - La cuota de acceso lleva su propio botón dentro de la tarjeta del hijo: entra a otra cuenta que la colegiatura y no
 *   se puede cobrar junta.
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
            BarraDePestana("Pagos") {
                AccionesDeCuenta(estado.cargandoCuenta, { modelo.cargarCuenta() }, { modelo.salir() })
            }
        },
        bottomBar = {
            // Sin medio de pago en línea no hay nada que cobrar desde aquí: la barra solo diría «1 cargo $3,360» sin botón.
            if (cuenta != null && medios.isNotEmpty() && cuenta.hijos.any { it.pendientes.isNotEmpty() }) {
                BarraDePago(
                    total = total,
                    elegidos = estado.elegidos.size,
                    quePaga = estado.cuenta?.let { Colegiaturas.queSePaga(it, estado.elegidos) }.orEmpty(),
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
                    if (cuenta == null) EstadoDeError(it, { modelo.cargarCuenta() })
                    else Aviso(it, MaterialTheme.colorScheme.error, alReintentar = { modelo.cargarCuenta() })
                }
                if (cuenta != null) {
                    Spacer(Modifier.height(12.dp))
                    val hayPendientes = cuenta.hijos.any { it.pendientes.isNotEmpty() }
                    Resumen(
                        hoy = cuenta.totalHoyCentavos,
                        vencido = cuenta.vencidoCentavos,
                        // Lo que antes era una frase suelta debajo: ahora vive dentro del resumen, con su ícono.
                        nota = if (medios.isEmpty() && hayPendientes) "El colegio todavía no recibe pagos en línea. Paga en caja." else null,
                    )
                    if (cuenta.hijos.isEmpty()) {
                        EstadoVacio(
                            icono = R.drawable.ic_check,
                            modulo = Modulo.PAGOS,
                            titulo = "No tienes pagos pendientes",
                            texto = "Cuando el colegio te cobre algo, aquí lo verás y lo podrás pagar.",
                        )
                    }
                    // Primero quien debe: el cargo que la barra de abajo cobra tiene que verse sin bajar por un historial.
                    Colegiaturas.conPendientesPrimero(cuenta.hijos).forEach { h ->
                        Spacer(Modifier.height(16.dp))
                        TarjetaDeHijo(
                            h,
                            estado.indiceDeHijo(h.alumnoId),
                            estado.elegidos,
                            enabled = !estado.pagando,
                            seleccionable = medios.isNotEmpty(),
                            mediosDeCuota = cuenta.mediosDeCuota,
                            alPagarCuota = modelo::pagarCuota,
                        ) { modelo.alternar(it) }
                    }
                }
                Spacer(Modifier.height(32.dp))
            }
        }
    }
}

@Composable
private fun Resumen(hoy: Long, vencido: Long, nota: String?) {
    val c = Modulo.PAGOS.color
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconoDeModulo(R.drawable.ic_pagos, Modulo.PAGOS, 40.dp)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text("Por pagar", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(
                        Colegiaturas.pesos(hoy),
                        style = MaterialTheme.typography.headlineMedium,
                        fontWeight = FontWeight.Bold,
                        color = if (hoy == 0L) MaterialTheme.colorScheme.onSurface else c,
                    )
                }
                if (hoy == 0L) Pastilla("Al corriente", TonoDeEntrada.PERMITIDO)
            }
            if (vencido > 0) {
                Text(
                    "${Colegiaturas.pesos(vencido)} ya vencieron",
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
            if (nota != null) {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f), RoundedCornerShape(10.dp))
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        painterResource(R.drawable.ic_info),
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(20.dp),
                    )
                    Spacer(Modifier.width(10.dp))
                    Text(nota, style = MaterialTheme.typography.bodyMedium)
                }
            }
        }
    }
}

@Composable
private fun TarjetaDeHijo(
    h: HijoConCuenta,
    indice: Int,
    elegidos: Set<String>,
    enabled: Boolean,
    seleccionable: Boolean,
    mediosDeCuota: List<String>,
    alPagarCuota: (String, String) -> Unit,
    alternar: (String) -> Unit,
) {
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(vertical = 8.dp)) {
            Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                AvatarDelHijo(h.nombre, 36, indice)
                Spacer(Modifier.width(12.dp))
                Column {
                    Text(h.nombre, style = MaterialTheme.typography.titleMedium)
                    h.grupo?.let {
                        Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            if (!h.debeAlgo) {
                Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(painterResource(R.drawable.ic_check), contentDescription = null, tint = Acceso.Permitido, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Sin pagos pendientes", style = MaterialTheme.typography.bodyMedium)
                }
            }
            h.cuotas.forEach { c ->
                HorizontalDivider()
                RenglonCuota(c, mediosDeCuota, enabled) { medio -> alPagarCuota(c.id, medio) }
            }
            h.pendientes.forEach { c ->
                HorizontalDivider()
                RenglonCargo(c, c.id in elegidos, enabled, seleccionable) { alternar(c.id) }
            }
            if (h.pagados.isNotEmpty()) {
                HorizontalDivider()
                Column(Modifier.padding(horizontal = 16.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Pagado", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    h.pagados.take(3).forEach {
                        // Concepto y fecha a la izquierda, monto alineado a la derecha: se lee como un recibo.
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(it.descripcion, style = MaterialTheme.typography.bodyMedium)
                                it.pagadoEn?.let { f ->
                                    Text(
                                        "Pagado el ${Colegiaturas.fechaCorta(f)}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                            Spacer(Modifier.width(12.dp))
                            Text(Colegiaturas.pesos(it.montoCentavos), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
    }
}

/** La cuota de acceso de un hijo, con su botón. Sin pasarela no hay botón: se dice dónde se paga. */
@Composable
private fun RenglonCuota(c: CuotaPorPagar, medios: List<String>, enabled: Boolean, alPagar: (String) -> Unit) {
    val color = if (c.vencido) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(c.descripcion, style = MaterialTheme.typography.bodyLarge)
                Text(
                    when {
                        medios.isEmpty() -> "Se paga en la administración del colegio"
                        c.vencido -> "Vencida"
                        else -> "Pago único del ciclo"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = if (c.vencido) color else MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Spacer(Modifier.width(8.dp))
            Text(Colegiaturas.pesos(c.totalCentavos), fontWeight = FontWeight.Bold, color = color)
        }
        medios.forEachIndexed { i, m ->
            Spacer(Modifier.height(8.dp))
            val etiqueta = if (enabled) "Pagar cuota de ${Colegiaturas.pesos(c.totalCentavos)} con ${Colegiaturas.etiquetaMedio(m)}" else "Abriendo el pago…"
            val forma = Modifier.fillMaxWidth().heightIn(min = 48.dp)
            // Relleno suave: el botón lleno de esta pantalla es el de abajo, que cobra lo marcado.
            if (i == 0) FilledTonalButton(onClick = { alPagar(m) }, enabled = enabled, modifier = forma) { Text(etiqueta) }
            else OutlinedButton(onClick = { alPagar(m) }, enabled = enabled, modifier = forma) { Text(etiqueta) }
        }
    }
}

@Composable
private fun RenglonCargo(c: CargoPorPagar, elegido: Boolean, enabled: Boolean, seleccionable: Boolean, alternar: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            // Toda la fila es el objetivo táctil, no solo la casilla.
            // `toggleable` y no `clickable`: así TalkBack dice «marcada» o no.
            .then(
                if (seleccionable) Modifier.toggleable(value = elegido, enabled = enabled, role = Role.Checkbox, onValueChange = { alternar() })
                else Modifier,
            )
            .padding(start = if (seleccionable) 4.dp else 16.dp, end = 16.dp, top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // La casilla con su aire de 48 dp: sin él se veía pegada al texto y diminuta. Sin pago en línea no hay qué marcar.
        if (seleccionable) {
            Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) {
                Checkbox(checked = elegido, onCheckedChange = null, enabled = enabled)
            }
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
        Text(
            Colegiaturas.pesos(c.totalCentavos),
            fontWeight = FontWeight.Bold,
            color = if (c.vencido) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
        )
    }
}

@Composable
private fun BarraDePago(
    total: Long,
    elegidos: Int,
    quePaga: String,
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
            // Sin nada marcado, dos botones apagados de «Pagar $0.00» ocupaban media pantalla: se dice qué hacer y ya.
            if (elegidos == 0 && !pagando) {
                Text("Marca lo que quieres pagar.", style = MaterialTheme.typography.bodyMedium)
                return@Column
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                // Qué se paga, no solo cuántos: con la cuota aparte, «1 cargo» no decía de quién ni de qué.
                Text(quePaga, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f).padding(end = 8.dp))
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
