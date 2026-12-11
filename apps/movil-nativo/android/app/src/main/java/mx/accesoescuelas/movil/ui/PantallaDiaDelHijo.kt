package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.DiaConsultado
import mx.accesoescuelas.movil.dominio.EstadoDelDia
import mx.accesoescuelas.movil.dominio.FechasLegibles
import mx.accesoescuelas.movil.dominio.PortadaDeLaFamilia
import mx.accesoescuelas.movil.dominio.RelojEscolar
import java.time.Instant

/**
 * El día de un hijo: cómo quedó su entrada y, uno por uno, sus pasos por la puerta con la hora del colegio. Se llega
 * tocando su tarjeta en «Hoy» o un aviso de entrada o salida.
 *
 * Espejo en iOS: `UI/PantallaDiaDelHijo.swift`.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaDiaDelHijo(estado: EstadoPortal, modelo: ModeloPortal, ruta: Ruta.DiaDelHijo) {
    val dia = estado.dia
    val hijo = dia?.hijos?.firstOrNull { it.alumnoId == ruta.alumnoId }
    val zona = RelojEscolar.zonaOSuplente(dia?.zona?.id)
    val ahora = remember(estado.diaAbierto.datos) { Instant.now() }
    val hoy = RelojEscolar.fechaEscolarDeHoy(zona, ahora)
    val carga = estado.diaAbierto
    val nombre = hijo?.let { PortadaDeLaFamilia.nombreDePila(it.nombre) } ?: "Tu hijo"
    val cuando = FechasLegibles.diaEnPalabras(ruta.fecha, hoy)

    // Un 403 aquí no se explica: la pantalla se cierra y la entrada no se enseña.
    LaunchedEffect(carga.noDisponible) { if (carga.noDisponible) modelo.volver() }

    Scaffold(topBar = { BarraDePantalla("$nombre · ${cuando.lowercase()}", { modelo.volver() }) }) { relleno ->
        ZonaDeslizable(carga.cargando, { modelo.reintentarDia() }, Modifier.padding(relleno)) {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    DiaConsultado.fechaLarga(ruta.fecha),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                carga.error?.let { Aviso(it, MaterialTheme.colorScheme.error, alReintentar = { modelo.reintentarDia() }) }
                if (carga.datos == null && carga.cargando) Cargando()

                val pasos = carga.datos
                if (pasos != null && hijo != null) {
                    val e = DiaConsultado.estado(pasos.filter { it.alumnoId == hijo.alumnoId }, hijo.cierre, zona, ruta.fecha, ahora)
                    val pastilla = PortadaDeLaFamilia.pastilla(e)
                    val lista = DiaConsultado.pasos(pasos, hijo.alumnoId, zona)

                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                AvatarDelHijo(hijo.nombre)
                                Spacer(Modifier.width(12.dp))
                                Column(Modifier.weight(1f)) {
                                    Text(nombre, style = MaterialTheme.typography.titleMedium, maxLines = 1)
                                    Text(
                                        hijo.grupo ?: "Sin grupo",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                if (pastilla != null) Pastilla(pastilla.first, pastilla.second)
                            }
                            Text(resumenDelDia(e), style = MaterialTheme.typography.bodyLarge)
                        }
                    }

                    if (lista.isNotEmpty()) {
                        Text("Pasos por la puerta", style = MaterialTheme.typography.titleMedium)
                        Card(Modifier.fillMaxWidth()) {
                            Column {
                                lista.forEachIndexed { i, p ->
                                    if (i > 0) HorizontalDivider()
                                    Row(
                                        Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 16.dp, vertical = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column(Modifier.weight(1f)) {
                                            Text(p.etiqueta, style = MaterialTheme.typography.titleSmall)
                                            p.nota?.let {
                                                Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            }
                                        }
                                        Text(
                                            p.hora ?: "—",
                                            style = MaterialTheme.typography.titleSmall,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    if (ruta.fecha == hoy && estado.justificantes.visible && e !is EstadoDelDia.Entro) {
                        Button(
                            onClick = { modelo.abrir(Ruta.NuevoJustificante(hijo.alumnoId)) },
                            modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                        ) { Text("Avisar que $nombre no va") }
                    }
                } else if (pasos != null) {
                    Text("Ese hijo ya no aparece en tu cuenta.", style = MaterialTheme.typography.bodyMedium)
                }
            }
        }
    }
}

/** Una frase que contesta «¿entró?» sin tener que leer la pastilla. */
private fun resumenDelDia(e: EstadoDelDia): String = when (e) {
    is EstadoDelDia.FinDeSemana -> "Fin de semana: no se espera a nadie en la escuela."
    is EstadoDelDia.Esperando -> e.cierraALas?.let { oracion("Todavía no entra. Su entrada es a las $it") } ?: "Todavía no entra."
    is EstadoDelDia.SinEntrada -> "No hay registro de entrada ese día."
    is EstadoDelDia.SoloSalida -> e.hora?.let { oracion("Hay registro de salida a las $it, pero no de entrada") }
        ?: "Hay registro de salida, pero no de entrada."
    is EstadoDelDia.Entro -> buildString {
        append(if (e.horaObservada && e.hora != null) oracion("Entró a las ${e.hora}") else "Entró (lo registró el colegio).")
        e.salida?.let { append(" "); append(oracion("Salió a las $it")) }
    }
}

/** Las horas ya traen su punto («8:05 a.m.»): la oración no lo repite. */
private fun oracion(texto: String): String = if (texto.endsWith(".")) texto else "$texto."
