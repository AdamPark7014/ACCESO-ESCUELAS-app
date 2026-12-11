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
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.AvisoDePrivacidad
import mx.accesoescuelas.movil.dominio.EstadoDelRostro
import mx.accesoescuelas.movil.dominio.HijoDelPortal
import mx.accesoescuelas.movil.dominio.Privacidad
import mx.accesoescuelas.movil.dominio.TonoDeEntrada
import androidx.compose.material3.Icon
import androidx.compose.ui.res.painterResource

/**
 * Privacidad y rostro: el aviso de privacidad del colegio y, por cada hijo, el permiso para entrar con la cara. Se
 * puede ver, autorizar y retirar. Autorizar y retirar piden confirmación, y retirar dice qué pasa: el hijo pasa a
 * entrar con su credencial.
 *
 * La app no guarda ninguna foto: la cara se da de alta en el equipo del torniquete.
 * Espejo en iOS: `UI/PantallaPrivacidad.swift`. Web: `apps/web/app/familia/_piezas/consentimientos.tsx`.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaPrivacidad(estado: EstadoPortal, modelo: ModeloPortal) {
    val carga = estado.privacidad
    val datos = carga.datos
    val hijos = estado.hijosDelPortal()
    var autorizando by rememberSaveable { mutableStateOf<String?>(null) }
    var retirando by rememberSaveable { mutableStateOf<String?>(null) }
    var leyendo by rememberSaveable { mutableStateOf(false) }

    Scaffold(topBar = { BarraDePantalla("Privacidad y rostro", { modelo.volver() }) }) { relleno ->
        ZonaDeslizable(carga.cargando, { modelo.cargarPrivacidad() }, Modifier.padding(relleno)) {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                estado.errorDeAccion?.let { Aviso(it, MaterialTheme.colorScheme.error, alCerrar = { modelo.cerrarErrorDeAccion() }) }
                carga.error?.let { Aviso(it, MaterialTheme.colorScheme.error, alReintentar = { modelo.cargarPrivacidad() }) }
                if (datos == null && carga.cargando) Cargando()

                if (datos != null) {
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                IconoDeModulo(R.drawable.ic_candado, Modulo.MAS, 36.dp)
                                Spacer(Modifier.width(12.dp))
                                Text("Aviso de privacidad", style = MaterialTheme.typography.titleMedium)
                            }
                            Text(Privacidad.NOTA_SIN_FOTOS, style = MaterialTheme.typography.bodyMedium)
                            if (datos.aviso != null) {
                                TextButton(onClick = { leyendo = true }, modifier = Modifier.heightIn(min = 48.dp).alineadoAlTexto()) {
                                    Text("Leer el aviso de privacidad")
                                }
                            } else {
                                Text(
                                    "El colegio todavía no publica su aviso de privacidad.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }

                    if (hijos.isEmpty()) {
                        Text("No hay hijos en tu cuenta.", style = MaterialTheme.typography.bodyMedium)
                    }
                    hijos.forEach { h ->
                        val e = Privacidad.estadoDelRostro(h, datos.permisos, datos.aviso?.hash)
                        TarjetaDeRostro(
                            hijo = h,
                            estado = e,
                            ocupado = "rostro:${h.id}" in estado.ocupados,
                            alAutorizar = { autorizando = h.id },
                            alRetirar = { retirando = h.id },
                        )
                    }
                }
                Spacer(Modifier.height(16.dp))
            }
        }
    }

    autorizando?.let { id ->
        val h = hijos.firstOrNull { it.id == id }
        if (h == null) {
            autorizando = null
        } else {
            AlertDialog(
                onDismissRequest = { autorizando = null },
                title = { Text(Privacidad.preguntaDeAutorizar(h.nombreDePila)) },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(Privacidad.explicacionDeAutorizar(h.nombreDePila))
                        if (datosDelAviso(estado) != null) {
                            TextButton(onClick = { leyendo = true }, modifier = Modifier.heightIn(min = 48.dp)) {
                                Text("Leer el aviso de privacidad")
                            }
                        }
                    }
                },
                confirmButton = {
                    TextButton(onClick = {
                        autorizando = null
                        modelo.autorizarRostro(id)
                    }) { Text("Sí, autorizo") }
                },
                dismissButton = { TextButton(onClick = { autorizando = null }) { Text("Ahora no") } },
            )
        }
    }

    retirando?.let { id ->
        val h = hijos.firstOrNull { it.id == id }
        if (h == null) {
            retirando = null
        } else {
            AlertDialog(
                onDismissRequest = { retirando = null },
                title = { Text(Privacidad.preguntaDeRetirar(h.nombreDePila)) },
                text = { Text(Privacidad.explicacionDeRetirar(h.nombreDePila)) },
                confirmButton = {
                    TextButton(onClick = {
                        retirando = null
                        modelo.retirarRostro(id)
                    }) { Text("Retirar", color = MaterialTheme.colorScheme.error) }
                },
                dismissButton = { TextButton(onClick = { retirando = null }) { Text("Dejarlo como está") } },
            )
        }
    }

    if (leyendo) {
        val aviso = datosDelAviso(estado)
        if (aviso == null) {
            leyendo = false
        } else {
            DialogoDelAviso(aviso) { leyendo = false }
        }
    }
}

private fun datosDelAviso(estado: EstadoPortal): AvisoDePrivacidad? = estado.privacidad.datos?.aviso

@Composable
private fun DialogoDelAviso(aviso: AvisoDePrivacidad, alCerrar: () -> Unit) {
    AlertDialog(
        onDismissRequest = alCerrar,
        title = { Text("Aviso de privacidad") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                if (aviso.version.isNotBlank()) {
                    Text(
                        "Versión ${aviso.version}",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Spacer(Modifier.height(8.dp))
                }
                Text(aviso.cuerpo, style = MaterialTheme.typography.bodyMedium)
            }
        },
        confirmButton = { TextButton(onClick = alCerrar) { Text("Cerrar") } },
    )
}

@Composable
private fun TarjetaDeRostro(
    hijo: HijoDelPortal,
    estado: EstadoDelRostro,
    ocupado: Boolean,
    alAutorizar: () -> Unit,
    alRetirar: () -> Unit,
) {
    val nombre = hijo.nombreDePila
    val tono = when (estado) {
        EstadoDelRostro.AUTORIZADO -> TonoDeEntrada.PERMITIDO
        EstadoDelRostro.VERSION_ANTERIOR -> TonoDeEntrada.RETARDO
        else -> TonoDeEntrada.NEUTRO
    }
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                AvatarDelHijo(hijo.nombre)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(nombre, style = MaterialTheme.typography.titleMedium, maxLines = 1)
                    Text(
                        "Entrar con la cara",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Pastilla(
                    when (estado) {
                        EstadoDelRostro.AUTORIZADO -> "Autorizado"
                        EstadoDelRostro.VERSION_ANTERIOR -> "Vuelve a autorizar"
                        EstadoDelRostro.RETIRADO -> "Retirado"
                        EstadoDelRostro.SIN_AUTORIZAR -> "Sin autorizar"
                        EstadoDelRostro.NO_TE_CORRESPONDE -> "Sin permiso de firma"
                        EstadoDelRostro.SIN_AVISO -> "Sin aviso"
                    },
                    tono,
                )
            }
            Text(Privacidad.titulo(estado), style = MaterialTheme.typography.titleSmall)
            Text(
                Privacidad.detalle(estado, nombre),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (ocupado) {
                Row(Modifier.heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
                    Spacer(Modifier.width(10.dp))
                    Text("Guardando…", style = MaterialTheme.typography.bodyMedium)
                }
            } else {
                if (Privacidad.puedeAutorizar(estado)) {
                    Button(onClick = alAutorizar, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                        Text(if (estado == EstadoDelRostro.VERSION_ANTERIOR) "Volver a autorizar" else "Autorizar")
                    }
                }
                if (Privacidad.puedeRetirar(estado)) {
                    OutlinedButton(onClick = alRetirar, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                        Text("Retirar permiso", color = MaterialTheme.colorScheme.error)
                    }
                }
            }
        }
    }
}
