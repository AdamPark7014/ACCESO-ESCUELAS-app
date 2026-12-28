package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.AvisosDeAcceso
import mx.accesoescuelas.movil.dominio.PreferenciaDeAviso
import mx.accesoescuelas.movil.dominio.Preferencias
import mx.accesoescuelas.movil.notificaciones.Notificaciones

/**
 * «Cómo te avisamos»: por cada tipo de aviso de acceso, si lo quieres y por dónde (en el portal, WhatsApp, SMS,
 * correo, en el teléfono). Solo salen los canales que el colegio tiene habilitados para ese tipo.
 *
 * Espejo en iOS: `UI/PantallaCanales.swift`. Web: `apps/web/app/familia/preferencias/page.tsx`.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaCanales(estado: EstadoPortal, modelo: ModeloPortal) {
    val carga = estado.preferencias
    val filas = AvisosDeAcceso.TIPOS.mapNotNull { tipo -> carga.datos?.firstOrNull { it.tipo == tipo } }

    Scaffold(topBar = { BarraDePantalla("Cómo te avisamos", { modelo.volver() }) }) { relleno ->
        ZonaDeslizable(carga.cargando, { modelo.cargarPreferencias() }, Modifier.padding(relleno)) {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    "Elige qué avisos quieres y por dónde te llegan.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                NotificacionesApagadas()
                estado.errorDeAccion?.let { Aviso(it, MaterialTheme.colorScheme.error, alCerrar = { modelo.cerrarErrorDeAccion() }) }
                carga.error?.let {
                    if (carga.datos == null) EstadoDeError(it, { modelo.cargarPreferencias() })
                    else Aviso(it, MaterialTheme.colorScheme.error, alReintentar = { modelo.cargarPreferencias() })
                }
                if (carga.datos == null && carga.cargando) Cargando()
                if (carga.datos != null && filas.isEmpty() && carga.error == null) {
                    EstadoVacio(
                        icono = R.drawable.ic_canales,
                        modulo = Modulo.AVISOS,
                        titulo = "No hay nada que elegir",
                        texto = "El colegio decide por dónde te avisa.",
                    )
                }
                filas.forEach { p ->
                    TarjetaDeCanal(p, ocupado = "canal:${p.tipo}" in estado.ocupados, modelo = modelo)
                }
            }
        }
    }
}

/**
 * «Notificación al celular» encendido aquí no suena si Android tiene apagadas las notificaciones de la app: se dice y se lleva
 * a los ajustes. Al volver de ellos se mira otra vez.
 */
@Composable
private fun NotificacionesApagadas() {
    val contexto = LocalContext.current
    val notificaciones = remember { Notificaciones(contexto) }
    var apagadas by remember { mutableStateOf(notificaciones.apagadasEnElTelefono) }
    val ciclo = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(ciclo) {
        val observador = LifecycleEventObserver { _, evento ->
            if (evento == Lifecycle.Event.ON_RESUME) apagadas = notificaciones.apagadasEnElTelefono
        }
        ciclo.addObserver(observador)
        onDispose { ciclo.removeObserver(observador) }
    }
    if (apagadas) {
        Aviso(
            "Este teléfono tiene apagadas las notificaciones de QuillSlate.",
            MaterialTheme.colorScheme.primary,
            alActivar = { contexto.startActivity(notificaciones.ajustes()) },
        )
    }
}

@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun TarjetaDeCanal(p: PreferenciaDeAviso, ocupado: Boolean, modelo: ModeloPortal) {
    val recibe = !p.bajaVoluntaria
    val (modulo, icono) = moduloDeAviso(p.tipo)
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(bottom = if (recibe && p.permitidos.isNotEmpty()) 12.dp else 0.dp)) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 68.dp)
                    .toggleable(value = recibe, enabled = !ocupado, role = Role.Switch) { modelo.recibirAviso(p.tipo, it) }
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconoDeModulo(icono, modulo, 40.dp)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(Preferencias.nombreDelTipo(p.tipo), style = MaterialTheme.typography.titleSmall)
                    Text(
                        Preferencias.procedencia(p),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                if (ocupado) {
                    CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp)
                } else {
                    Switch(checked = recibe, onCheckedChange = null)
                }
            }
            // Los canales como fichas en un par de líneas, no cinco renglones de casillas por cada tipo de aviso.
            if (recibe && p.permitidos.isNotEmpty()) {
                FlowRow(
                    Modifier.padding(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    p.permitidos.forEach { canal ->
                        val encendido = canal in p.canales
                        FichaDeFiltro(
                            seleccionada = encendido,
                            alTocar = { modelo.alternarCanal(p.tipo, canal, !encendido) },
                            texto = Preferencias.nombreDelCanal(canal),
                            conPalomita = true,
                            enabled = !ocupado,
                        )
                    }
                }
            }
        }
    }
}
