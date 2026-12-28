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
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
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
                        Column {
                            if (datos.aviso != null) {
                                FilaNavegable(
                                    icono = R.drawable.ic_candado,
                                    modulo = Modulo.ENTRADAS,
                                    titulo = "Aviso de privacidad",
                                    detalle = if (datos.aviso.version.isNotBlank()) "Versión ${datos.aviso.version} · toca para leerlo" else "Toca para leerlo",
                                ) { leyendo = true }
                            } else {
                                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                                    IconoDeModulo(R.drawable.ic_candado, Modulo.ENTRADAS, 40.dp)
                                    Spacer(Modifier.width(14.dp))
                                    Text(
                                        "El colegio todavía no publica su aviso de privacidad. Cuando lo publique, aquí podrás autorizar la entrada con la cara.",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                            Text(
                                Privacidad.NOTA_SIN_FOTOS,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(start = 70.dp, end = 16.dp, bottom = 14.dp),
                            )
                        }
                    }

                    if (hijos.isEmpty()) {
                        Text("No hay hijos en tu cuenta.", style = MaterialTheme.typography.bodyMedium)
                    }
                    // Sin aviso publicado no se puede autorizar nada: una tarjeta por hijo repetía la misma frase. Sale quien ya tenga
                    // algo firmado, para que pueda retirarlo.
                    val conRostro = hijos.withIndex().filter { (_, h) ->
                        Privacidad.estadoDelRostro(h, datos.permisos, datos.aviso?.hash) != EstadoDelRostro.SIN_AVISO
                    }
                    if (conRostro.isNotEmpty()) Encabezado("Entrar con la cara")
                    conRostro.forEach { (indice, h) ->
                        val e = Privacidad.estadoDelRostro(h, datos.permisos, datos.aviso?.hash)
                        TarjetaDeRostro(
                            hijo = h,
                            indice = indice,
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
            HojaDeConfirmacion(
                titulo = Privacidad.preguntaDeAutorizar(h.nombreDePila),
                texto = Privacidad.explicacionDeAutorizar(h.nombreDePila),
                confirmar = "Sí, autorizo",
                cancelar = "Ahora no",
                alConfirmar = {
                    autorizando = null
                    modelo.autorizarRostro(id)
                },
                alCancelar = { autorizando = null },
                extra = {
                    if (datosDelAviso(estado) != null) {
                        TextButton(onClick = { leyendo = true }, modifier = Modifier.heightIn(min = 48.dp).alineadoAlTexto()) {
                            Text("Leer el aviso de privacidad")
                        }
                    }
                },
            )
        }
    }

    retirando?.let { id ->
        val h = hijos.firstOrNull { it.id == id }
        if (h == null) {
            retirando = null
        } else {
            HojaDeConfirmacion(
                titulo = Privacidad.preguntaDeRetirar(h.nombreDePila),
                texto = Privacidad.explicacionDeRetirar(h.nombreDePila),
                confirmar = "Retirar permiso",
                cancelar = "Dejarlo como está",
                destructivo = true,
                alConfirmar = {
                    retirando = null
                    modelo.retirarRostro(id)
                },
                alCancelar = { retirando = null },
            )
        }
    }

    if (leyendo) {
        val aviso = datosDelAviso(estado)
        if (aviso == null) {
            leyendo = false
        } else {
            HojaDelAviso(aviso) { leyendo = false }
        }
    }
}

private fun datosDelAviso(estado: EstadoPortal): AvisoDePrivacidad? = estado.privacidad.datos?.aviso

/** El aviso completo en una hoja a pantalla casi completa: se lee largo, con la mano, y se cierra deslizando. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HojaDelAviso(aviso: AvisoDePrivacidad, alCerrar: () -> Unit) {
    ModalBottomSheet(onDismissRequest = alCerrar, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp)) {
            Text("Aviso de privacidad", style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
            if (aviso.version.isNotBlank()) {
                Text(
                    "Versión ${aviso.version}",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Spacer(Modifier.height(12.dp))
            Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) {
                Text(aviso.cuerpo, style = MaterialTheme.typography.bodyMedium)
            }
            TextButton(onClick = alCerrar, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Cerrar") }
            Spacer(Modifier.height(8.dp))
        }
    }
}

@Composable
private fun TarjetaDeRostro(
    hijo: HijoDelPortal,
    indice: Int,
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
                AvatarDelHijo(hijo.nombre, indice = indice)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(nombre, style = MaterialTheme.typography.titleMedium, maxLines = 1)
                    Text(
                        hijo.grupoNombre ?: "Sin grupo",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Pastilla(
                    when (estado) {
                        EstadoDelRostro.AUTORIZADO -> "Autorizado"
                        EstadoDelRostro.VERSION_ANTERIOR -> "Aviso nuevo"
                        EstadoDelRostro.RETIRADO -> "Retirado"
                        EstadoDelRostro.SIN_AUTORIZAR -> "Sin autorizar"
                        EstadoDelRostro.NO_TE_CORRESPONDE -> "Sin permiso de firma"
                        EstadoDelRostro.SIN_AVISO -> "Sin aviso"
                    },
                    tono,
                )
            }
            // Una sola frase: la pastilla ya dice el estado y el botón dice qué hacer; el título repetía las dos cosas.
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
                // Retirar es raro y serio: un texto tranquilo en rojo, no un botón grande que compita con el principal.
                if (Privacidad.puedeRetirar(estado)) {
                    TextButton(onClick = alRetirar, modifier = Modifier.heightIn(min = 48.dp).alineadoAlTexto()) {
                        Text("Retirar permiso", color = MaterialTheme.colorScheme.error)
                    }
                }
            }
        }
    }
}
