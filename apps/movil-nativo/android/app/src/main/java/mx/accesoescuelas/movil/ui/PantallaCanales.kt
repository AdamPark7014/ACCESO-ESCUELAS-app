package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.AvisosDeAcceso
import mx.accesoescuelas.movil.dominio.PreferenciaDeAviso
import mx.accesoescuelas.movil.dominio.Preferencias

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
                estado.errorDeAccion?.let { Aviso(it, MaterialTheme.colorScheme.error, alCerrar = { modelo.cerrarErrorDeAccion() }) }
                carga.error?.let { Aviso(it, MaterialTheme.colorScheme.error, alReintentar = { modelo.cargarPreferencias() }) }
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

@Composable
private fun TarjetaDeCanal(p: PreferenciaDeAviso, ocupado: Boolean, modelo: ModeloPortal) {
    val recibe = !p.bajaVoluntaria
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(vertical = 8.dp)) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 56.dp)
                    .toggleable(value = recibe, enabled = !ocupado, role = Role.Switch) { modelo.recibirAviso(p.tipo, it) }
                    .padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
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
            if (recibe && p.permitidos.isNotEmpty()) {
                HorizontalDivider(Modifier.padding(horizontal = 16.dp))
                p.permitidos.forEach { canal ->
                    val encendido = canal in p.canales
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .toggleable(value = encendido, enabled = !ocupado, role = Role.Checkbox) {
                                modelo.alternarCanal(p.tipo, canal, it)
                            }
                            .padding(horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Checkbox(checked = encendido, onCheckedChange = null)
                        Spacer(Modifier.width(12.dp))
                        Text(Preferencias.nombreDelCanal(canal), style = MaterialTheme.typography.bodyLarge)
                    }
                }
            }
        }
    }
}
