package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.AlcanceDeAvisos
import mx.accesoescuelas.movil.dominio.AvisosDeAcceso
import mx.accesoescuelas.movil.dominio.Avisos
import mx.accesoescuelas.movil.dominio.DestinoDeAviso
import mx.accesoescuelas.movil.dominio.RelojEscolar
import mx.accesoescuelas.movil.dominio.RenglonDeAviso
import java.time.Instant

/**
 * «Avisos»: quién entró y quién salió, la inasistencia, lo que toca pagar y los permisos. Lo sin leer va en negrita y
 * con un punto; tocar un aviso lo marca leído y, si habla de un hijo, abre su día.
 *
 * Espejo en iOS: `UI/PantallaAvisos.swift`. Lista de la web: `apps/web/app/familia/avisos/page.tsx`.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaAvisos(estado: EstadoPortal, modelo: ModeloPortal) {
    val zona = RelojEscolar.zonaOSuplente(estado.dia?.zona?.id)
    val hijos = estado.hijosDelPortal()
    val carga = estado.avisos
    // La hora de «Hoy / Ayer» se fija cuando llegan datos nuevos: no cambia el texto de una fila mientras se lee.
    val ahora = remember(carga.datos) { Instant.now() }
    var hijoElegido by rememberSaveable { mutableStateOf<String?>(null) }

    val etiquetados = remember(carga.datos, hijos) {
        Avisos.etiquetar(AvisosDeAcceso.delProducto(carga.datos.orEmpty()), hijos)
    }
    val conteo = remember(etiquetados, hijos) { Avisos.conteoPorHijo(etiquetados, hijos).filter { it.hijoId != null } }
    val visibles = remember(etiquetados, hijoElegido) {
        Avisos.filtrar(etiquetados, hijoElegido?.let { AlcanceDeAvisos.DeUnHijo(it) } ?: AlcanceDeAvisos.Todos)
    }
    val renglones = remember(visibles, zona, ahora) { visibles.map { AvisosDeAcceso.renglon(it, zona, ahora) } }

    Scaffold(
        topBar = {
            BarraDePestana("Avisos") {
                // «Cómo te avisamos» vive en la barra: antes era un enlace suelto debajo de la lista.
                if (estado.preferencias.visible) {
                    IconButton(onClick = { modelo.abrir(Ruta.Canales) }, modifier = Modifier.size(48.dp)) {
                        Icon(
                            painterResource(R.drawable.ic_canales),
                            contentDescription = "Elegir cómo te avisamos",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                AccionesDeCuenta(carga.cargando, { modelo.cargarAvisos() }, { modelo.salir() })
            }
        },
    ) { relleno ->
        ZonaDeslizable(carga.cargando, { modelo.cargarAvisos() }, Modifier.padding(relleno)) {
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                carga.error?.let { texto ->
                    item {
                        if (carga.datos == null) EstadoDeError(texto, { modelo.cargarAvisos() })
                        else Aviso(texto, MaterialTheme.colorScheme.error, alReintentar = { modelo.cargarAvisos() })
                    }
                }
                if (carga.datos == null && carga.cargando) {
                    item { Cargando() }
                }
                if (hijos.size > 1 && conteo.isNotEmpty() && carga.datos != null) {
                    item {
                        Row(
                            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            FichaDeFiltro(hijoElegido == null, { hijoElegido = null }, "Todos")
                            conteo.forEach { c ->
                                FichaDeFiltro(
                                    hijoElegido == c.hijoId,
                                    { hijoElegido = c.hijoId },
                                    if (c.sinLeer > 0) "${c.hijo} (${c.sinLeer})" else c.hijo,
                                )
                            }
                        }
                    }
                }
                if (carga.datos != null && renglones.isEmpty() && carga.error == null) {
                    item {
                        EstadoVacio(
                            icono = R.drawable.ic_avisos,
                            modulo = Modulo.AVISOS,
                            titulo = "Todavía no hay avisos",
                            texto = "Aquí verás cuándo entra y sale tu hijo de la escuela.",
                        )
                    }
                }
                // Por día, como una conversación: «Hoy», «Ayer», «5 dic». Dentro, solo la hora.
                val porDia = renglones.groupBy { it.cuando.substringBefore(" · ") }
                porDia.forEach { (dia, delDia) ->
                    item(key = "dia-$dia") {
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                dia,
                                style = MaterialTheme.typography.labelLarge,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(start = 4.dp).semantics { heading() },
                            )
                            Card(Modifier.fillMaxWidth()) {
                                Column {
                                    delDia.forEachIndexed { i, r ->
                                        if (i > 0) HorizontalDivider(Modifier.padding(start = 76.dp))
                                        val navega = when (r.destino) {
                                            DestinoDeAviso.DIA_DEL_HIJO, DestinoDeAviso.PAGOS -> true
                                            DestinoDeAviso.PRIVACIDAD -> estado.privacidad.visible
                                            DestinoDeAviso.NINGUNO -> false
                                        }
                                        RenglonDeAvisoUi(r, navega) { alTocarAviso(r, modelo, estado) }
                                    }
                                }
                            }
                        }
                    }
                }
                item { Spacer(Modifier.height(12.dp)) }
            }
        }
    }
}

private fun alTocarAviso(r: RenglonDeAviso, modelo: ModeloPortal, estado: EstadoPortal) {
    modelo.marcarLeido(r.id)
    when (r.destino) {
        DestinoDeAviso.DIA_DEL_HIJO -> {
            val alumno = r.alumnoId
            val fecha = r.fecha
            if (alumno != null && fecha != null) modelo.abrir(Ruta.DiaDelHijo(alumno, fecha))
        }
        DestinoDeAviso.PAGOS -> modelo.irA(Pestana.PAGOS)
        DestinoDeAviso.PRIVACIDAD -> if (estado.privacidad.visible) modelo.abrir(Ruta.Privacidad)
        DestinoDeAviso.NINGUNO -> Unit
    }
}

internal fun moduloDeAviso(tipo: String): Pair<Modulo, Int> = when (tipo) {
    // La flecha dice el sentido: entrar y salir ya no son el mismo reloj.
    "ENTRADA" -> Modulo.ENTRADAS to R.drawable.ic_entrada
    "SALIDA" -> Modulo.SIN_ENTRAR to R.drawable.ic_salida
    "INASISTENCIA" -> Modulo.SIN_ENTRAR to R.drawable.ic_gente
    "COBRO" -> Modulo.PAGOS to R.drawable.ic_pagos
    else -> Modulo.MAS to R.drawable.ic_candado
}

@Composable
private fun RenglonDeAvisoUi(r: RenglonDeAviso, navega: Boolean, alTocar: () -> Unit) {
    val (modulo, icono) = moduloDeAviso(r.tipo)
    val punto = modulo.color
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 64.dp)
            .clickable(
                role = Role.Button,
                onClickLabel = if (navega) "Abrir" else "Marcar como leído",
            ) { alTocar() }
            .padding(horizontal = 16.dp, vertical = 10.dp)
            .semantics(mergeDescendants = true) { stateDescription = if (r.leido) "Leído" else "Sin leer" },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // El punto de «sin leer»: además de la negrita, para quien no distingue el peso del texto.
        Box(Modifier.size(10.dp).background(if (r.leido) Color.Transparent else punto, CircleShape).clearAndSetSemantics { })
        Spacer(Modifier.width(10.dp))
        IconoDeModulo(icono, modulo, 40.dp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(
                r.titulo,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = if (r.leido) FontWeight.Normal else FontWeight.Bold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            r.detalle?.let {
                Text(
                    it,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            // El día ya está en el encabezado del grupo: aquí solo la hora.
            Text(
                r.cuando.substringAfter(" · ", r.cuando),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        if (navega) {
            Icon(
                painterResource(R.drawable.ic_siguiente),
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(24.dp),
            )
        }
    }
}
