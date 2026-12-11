package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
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

    Scaffold(topBar = { BarraDePantalla("Entradas y salidas", { modelo.volver() }) }) { relleno ->
        ZonaDeslizable(carga.cargando, { modelo.reintentarDia() }, Modifier.padding(relleno)) {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                // «‹ Hoy · viernes 11 de diciembre ›»: ayer y mañana a un toque, sin salir de la pantalla del hijo.
                SelectorDeDia(
                    etiqueta = cuando,
                    fecha = DiaConsultado.fechaLarga(ruta.fecha),
                    anterior = DiaConsultado.vecino(ruta.fecha, -1, hoy),
                    siguiente = DiaConsultado.vecino(ruta.fecha, 1, hoy),
                    alElegir = { modelo.cambiarDia(it) },
                )
                carga.error?.let {
                    if (carga.datos == null) EstadoDeError(it, { modelo.reintentarDia() })
                    else Aviso(it, MaterialTheme.colorScheme.error, alReintentar = { modelo.reintentarDia() })
                }
                if (carga.datos == null && carga.cargando) Cargando()

                val pasos = carga.datos
                if (pasos != null && hijo != null) {
                    val e = DiaConsultado.estado(pasos.filter { it.alumnoId == hijo.alumnoId }, hijo.cierre, zona, ruta.fecha, ahora)
                    val pastilla = PortadaDeLaFamilia.pastilla(e)
                    val lista = DiaConsultado.pasos(pasos, hijo.alumnoId, zona)
                    val esHoy = ruta.fecha == hoy

                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                AvatarDelHijo(hijo.nombre, indice = estado.hijosDelPortal().indexOfFirst { it.id == hijo.alumnoId })
                                Spacer(Modifier.width(12.dp))
                                Column(Modifier.weight(1f)) {
                                    Text(PortadaDeLaFamilia.nombreDePila(hijo.nombre), style = MaterialTheme.typography.titleMedium, maxLines = 1)
                                    Text(
                                        hijo.grupo ?: "Sin grupo",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                if (pastilla != null) Pastilla(pastilla.first, pastilla.second)
                            }
                            // Con pasos, la línea de tiempo de abajo ya lo dice todo: la frase solo explica un día sin pasos.
                            if (lista.isEmpty()) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    IconoDeModulo(R.drawable.ic_reloj, Modulo.ENTRADAS, 36.dp)
                                    Spacer(Modifier.width(12.dp))
                                    Text(resumenDelDia(e, esHoy), style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
                                }
                            }
                        }
                    }

                    if (lista.isNotEmpty()) {
                        Card(Modifier.fillMaxWidth()) {
                            Column {
                                lista.forEachIndexed { i, p ->
                                    if (i > 0) HorizontalDivider(Modifier.padding(start = 72.dp))
                                    Row(
                                        Modifier.fillMaxWidth().heightIn(min = 64.dp).padding(horizontal = 16.dp, vertical = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        IconoDeModulo(
                                            if (p.esEntrada) R.drawable.ic_entrada else R.drawable.ic_salida,
                                            if (p.esEntrada) Modulo.ENTRADAS else Modulo.SIN_ENTRAR,
                                            40.dp,
                                        )
                                        Spacer(Modifier.width(14.dp))
                                        Column(Modifier.weight(1f)) {
                                            Text(p.etiqueta, style = MaterialTheme.typography.titleSmall)
                                            p.nota?.let {
                                                Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            }
                                        }
                                        Text(
                                            p.hora ?: "—",
                                            style = MaterialTheme.typography.titleMedium,
                                            fontWeight = FontWeight.Bold,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    if (esHoy && estado.justificantes.visible && e !is EstadoDelDia.Entro) {
                        Button(
                            onClick = { modelo.abrir(Ruta.NuevoJustificante(hijo.alumnoId)) },
                            modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                        ) { Text("Avisar que ${PortadaDeLaFamilia.nombreDePila(hijo.nombre)} no va") }
                    }
                } else if (pasos != null) {
                    Text("Ese hijo ya no aparece en tu cuenta.", style = MaterialTheme.typography.bodyMedium)
                }
                Spacer(Modifier.height(16.dp))
            }
        }
    }
}

/** Las flechas de ayer y mañana con el día en medio. Una flecha sin día al que ir se apaga, no desaparece. */
@Composable
private fun SelectorDeDia(etiqueta: String, fecha: String, anterior: String?, siguiente: String?, alElegir: (String) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = { anterior?.let(alElegir) }, enabled = anterior != null, modifier = Modifier.size(48.dp)) {
            // Una flecha de regreso ya está arriba a la izquierda: aquí, chevrones, para no confundir «atrás» con «ayer».
            Icon(painterResource(R.drawable.ic_siguiente), contentDescription = "Día anterior", modifier = Modifier.rotate(180f))
        }
        Column(Modifier.weight(1f).semantics(mergeDescendants = true) { }, horizontalAlignment = Alignment.CenterHorizontally) {
            Text(etiqueta, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Text(fecha, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        IconButton(onClick = { siguiente?.let(alElegir) }, enabled = siguiente != null, modifier = Modifier.size(48.dp)) {
            Icon(painterResource(R.drawable.ic_siguiente), contentDescription = "Día siguiente")
        }
    }
}

/** Una frase que contesta «¿entró?» sin tener que leer la pastilla. */
private fun resumenDelDia(e: EstadoDelDia, esHoy: Boolean): String = when (e) {
    is EstadoDelDia.FinDeSemana -> "Fin de semana: no se espera a nadie en la escuela."
    is EstadoDelDia.Esperando -> e.cierraALas?.let { oracion("Todavía no entra. Su entrada es a las $it") } ?: "Todavía no entra."
    is EstadoDelDia.SinEntrada -> if (esHoy) "Todavía no registra entrada hoy." else "No hay registro de entrada ese día."
    is EstadoDelDia.SoloSalida -> e.hora?.let { oracion("Hay registro de salida a las $it, pero no de entrada") }
        ?: "Hay registro de salida, pero no de entrada."
    is EstadoDelDia.Entro -> buildString {
        append(if (e.horaObservada && e.hora != null) oracion("Entró a las ${e.hora}") else "Entró (lo registró el colegio).")
        e.salida?.let { append(" "); append(oracion("Salió a las $it")) }
    }
}

/** Las horas ya traen su punto («8:05 a.m.»): la oración no lo repite. */
private fun oracion(texto: String): String = if (texto.endsWith(".")) texto else "$texto."
