package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.datos.HijoConSuDia
import mx.accesoescuelas.movil.dominio.AcumuladoDelHijo
import mx.accesoescuelas.movil.dominio.AvisosDeAcceso
import mx.accesoescuelas.movil.dominio.DiaDelHijo
import mx.accesoescuelas.movil.dominio.EstadoDelDia
import mx.accesoescuelas.movil.dominio.PortadaDeLaFamilia
import mx.accesoescuelas.movil.dominio.PortadaDelMaestro
import mx.accesoescuelas.movil.dominio.RelojEscolar
import mx.accesoescuelas.movil.dominio.TonoDeEntrada
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

/**
 * «Hoy» de la familia. Arriba cuántos de sus hijos ya entraron y lo que se debe; luego cada hijo con su entrada de
 * hoy y los días sin registro de entrada del periodo. En fin de semana: lo vencido y los hijos en renglones.
 *
 * QuillSlate «solo accesos» (11-12-2026): ya no hay promedio, tareas, ficha médica ni reportes de conducta; la API
 * de aula salió del producto.
 * Espejo en iOS: `UI/PantallaFamilia.swift`.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaHoyFamilia(
    estado: EstadoPortal,
    modelo: ModeloPortal,
) {
    val dia = estado.dia
    val zona = RelojEscolar.zonaOSuplente(dia?.zona?.id)
    val instante by produceState(Instant.now()) {
        while (true) {
            delay(60_000)
            value = Instant.now()
        }
    }
    val ahora = LocalDateTime.ofInstant(instante, zona)
    val hoy = ahora.toLocalDate()
    val ahoraDelDia = estado.traidoEn ?: instante
    val finDeSemana = hoy.dayOfWeek == DayOfWeek.SATURDAY || hoy.dayOfWeek == DayOfWeek.SUNDAY
    val nombre = estado.sesion?.nombre

    Scaffold(
        topBar = {
            TopAppBar(
                navigationIcon = {
                    Box(
                        Modifier
                            .padding(start = 12.dp, end = 4.dp)
                            .size(40.dp)
                            .background(MaterialTheme.colorScheme.primary, CircleShape)
                            .clearAndSetSemantics { },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(iniciales(nombre), color = MaterialTheme.colorScheme.onPrimary, fontWeight = FontWeight.Bold)
                    }
                },
                title = {
                    Column {
                        Text(
                            PortadaDelMaestro.fechaLarga(hoy),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Text(
                            PortadaDelMaestro.saludo(ahora, nombre, finDeSemana),
                            style = MaterialTheme.typography.titleLarge,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                },
                actions = {
                    // La campana: cuántos avisos faltan por leer. Solo si el servidor le da los avisos a esta cuenta.
                    if (estado.avisos.visible && estado.avisos.datos != null) {
                        CampanaDeAvisos(AvisosDeAcceso.sinLeer(estado.avisos.datos)) { modelo.irA(Pestana.AVISOS) }
                    }
                    AccionesDeCuenta(estado.cargando, { modelo.refrescar() }, { modelo.salir() })
                },
            )
        },
    ) { relleno ->
        ZonaDeslizable(estado.cargando, { modelo.refrescar() }, Modifier.padding(relleno)) {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Spacer(Modifier.height(0.dp))
                if (dia == null && estado.cargando) {
                    Box(Modifier.fillMaxWidth().padding(top = 48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                }
                estado.error?.let { Aviso(it, MaterialTheme.colorScheme.error, alReintentar = { modelo.refrescar() }) }
                if (dia != null && dia.hijos.isEmpty()) {
                    Text(androidx.compose.ui.res.stringResource(R.string.hijos_sin_hijos))
                }

                if (dia != null && dia.hijos.isNotEmpty()) {
                    val acumulados = estado.acumulados
                    val deuda = PortadaDeLaFamilia.deuda(estado.cuenta)
                    val estadosDeHoy = dia.hijos.map { DiaDelHijo.estado(it.marcajes, it.cierre, zona, estado.traidoEn ?: Instant.now()) }
                    val entraron = PortadaDeLaFamilia.entraron(estadosDeHoy)

                    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        // En fin de semana no se espera a nadie: sin «entraron hoy».
                        if (!finDeSemana) {
                            Mosaico(
                                cifra = PortadaDeLaFamilia.entraronDeTodos(entraron, dia.hijos.size),
                                etiqueta = if (dia.hijos.size == 1) "hijo entró hoy" else "hijos entraron hoy",
                                icono = R.drawable.ic_gente,
                                modulo = Modulo.ENTRADAS,
                                modifier = Modifier.weight(1f),
                            )
                        }
                        Mosaico(
                            cifra = deuda?.let { PortadaDeLaFamilia.pesosCortos(it.totalCentavos) } ?: "—",
                            etiqueta = deuda?.let { PortadaDeLaFamilia.textoDeuda(it) } ?: "por pagar",
                            icono = R.drawable.ic_pagos,
                            modulo = Modulo.PAGOS,
                            modifier = Modifier.weight(1f),
                        ) { modelo.irA(Pestana.PAGOS) }
                    }

                    if (finDeSemana) {
                        val viejo = deuda?.masViejo
                        if (viejo != null) {
                            TarjetaDeVencido(
                                titulo = "${viejo.descripcion} · ${PortadaDeLaFamilia.pesosCortos(viejo.totalCentavos)}",
                                detalle = listOfNotNull(
                                    "Venció el ${mx.accesoescuelas.movil.dominio.Colegiaturas.fechaCorta(viejo.venceEn, zona)}",
                                    deuda.hijoDelMasViejo,
                                    "toca para pagar",
                                ).joinToString(" · "),
                            ) { modelo.irA(Pestana.PAGOS) }
                        }
                        Encabezado("Tus hijos")
                        Card(Modifier.fillMaxWidth()) {
                            dia.hijos.forEachIndexed { i, h ->
                                if (i > 0) HorizontalDivider()
                                RenglonDeHijo(h, acumulados?.get(h.alumnoId), cargando = acumulados == null) {
                                    modelo.abrir(Ruta.DiaDelHijo(h.alumnoId, RelojEscolar.fechaEscolarDeHoy(zona, ahoraDelDia)))
                                }
                            }
                        }
                    } else {
                        dia.hijos.forEach { h ->
                            TarjetaDelHijo(
                                hijo = h,
                                acumulado = acumulados?.get(h.alumnoId),
                                cargando = acumulados == null,
                                zona = zona,
                                ahora = estado.traidoEn ?: Instant.now(),
                                alTocar = { modelo.abrir(Ruta.DiaDelHijo(h.alumnoId, RelojEscolar.fechaEscolarDeHoy(zona, ahoraDelDia))) },
                                // «Avisar que no va»: solo si todavía no entró y el servidor le deja avisar a esta cuenta.
                                alAvisar = if (estado.justificantes.visible) {
                                    { modelo.abrir(Ruta.NuevoJustificante(h.alumnoId)) }
                                } else null,
                            )
                        }
                    }
                }
                Spacer(Modifier.height(20.dp))
            }
        }
    }
}

private val TONOS_DE_HIJO = listOf(Modulo.ENTRADAS, Modulo.SIN_ENTRAR, Modulo.AVISOS, Modulo.PAGOS)

@Composable
internal fun AvatarDelHijo(nombre: String, tamano: Int = 44) {
    val m = TONOS_DE_HIJO[(nombre.hashCode() and 0x7fffffff) % TONOS_DE_HIJO.size]
    Box(
        Modifier.size(tamano.dp).background(m.color.copy(alpha = 0.16f), CircleShape).clearAndSetSemantics { },
        contentAlignment = Alignment.Center,
    ) {
        Text(iniciales(nombre), color = m.color, fontWeight = FontWeight.Bold)
    }
}

@Composable
internal fun Pastilla(texto: String, tono: TonoDeEntrada) {
    val c = when (tono) {
        TonoDeEntrada.PERMITIDO -> Acceso.Permitido
        TonoDeEntrada.RETARDO -> Acceso.Retardo
        TonoDeEntrada.DENEGADO -> Acceso.Denegado
        TonoDeEntrada.NEUTRO -> Acceso.SinJuzgar
    }
    Box(
        Modifier.background(c.copy(alpha = 0.12f), RoundedCornerShape(12.dp)).padding(horizontal = 10.dp, vertical = 4.dp),
    ) {
        Text(texto, color = c, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, maxLines = 1)
    }
}

private fun nivelLegible(nivel: String?): String? = when (nivel) {
    null, "" -> null
    "PREESCOLAR" -> "Preescolar"
    "PRIMARIA" -> "Primaria"
    "SECUNDARIA" -> "Secundaria"
    "PREPARATORIA", "BACHILLERATO" -> "Preparatoria"
    "UNIVERSIDAD" -> "Universidad"
    else -> nivel.lowercase().replaceFirstChar { it.uppercase() }
}

@Composable
private fun TarjetaDelHijo(
    hijo: HijoConSuDia,
    acumulado: AcumuladoDelHijo?,
    cargando: Boolean,
    zona: ZoneId,
    ahora: Instant,
    alTocar: () -> Unit,
    alAvisar: (() -> Unit)?,
) {
    val estadoDia = DiaDelHijo.estado(hijo.marcajes, hijo.cierre, zona, ahora)
    val pastilla = PortadaDeLaFamilia.pastilla(estadoDia)
    Card(Modifier.fillMaxWidth().clickable(role = Role.Button, onClickLabel = "Ver su día") { alTocar() }) {
        Column(
            Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                AvatarDelHijo(hijo.nombre)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(PortadaDeLaFamilia.nombreDePila(hijo.nombre), style = MaterialTheme.typography.titleMedium, maxLines = 1)
                    Text(
                        listOfNotNull(hijo.grupo, nivelLegible(hijo.nivel)).joinToString(" · ").ifEmpty { "Sin grupo" },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                if (pastilla != null) Pastilla(pastilla.first, pastilla.second)
            }
            HorizontalDivider()
            val sinEntrada = PortadaDeLaFamilia.diasSinEntrada(acumulado)
            val vacio = if (cargando) "…" else "—"
            Dato(
                sinEntrada?.toString() ?: vacio,
                if (sinEntrada == 1) "día sin entrada en el periodo" else "días sin entrada en el periodo",
                if (sinEntrada == 1) "día sin registro de entrada en el periodo" else "días sin registro de entrada en el periodo",
                Modifier.fillMaxWidth(),
            )
            val lineaDeEntrada = PortadaDeLaFamilia.lineaDeEntrada(estadoDia)
            if (lineaDeEntrada != null) {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f), RoundedCornerShape(10.dp))
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(painterResource(R.drawable.ic_reloj), contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.width(10.dp))
                    Text(lineaDeEntrada, style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
            }
            if (alAvisar != null && estadoDia !is EstadoDelDia.Entro && estadoDia !is EstadoDelDia.SoloSalida) {
                TextButton(onClick = alAvisar, modifier = Modifier.heightIn(min = 48.dp).alineadoAlTexto()) {
                    Text("Avisar que no va")
                }
            }
        }
    }
}

@Composable
private fun Dato(cifra: String, etiqueta: String, completa: String, modifier: Modifier) {
    Row(modifier.clearAndSetSemantics { contentDescription = "$cifra $completa" }, verticalAlignment = Alignment.CenterVertically) {
        Text(cifra, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        Spacer(Modifier.width(8.dp))
        Text(etiqueta, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun TarjetaDeVencido(titulo: String, detalle: String, alTocar: () -> Unit) {
    val c = Modulo.PAGOS.color
    Card(Modifier.fillMaxWidth()) {
        Row(
            Modifier
                .fillMaxWidth()
                .height(IntrinsicSize.Min)
                .clickable(role = Role.Button, onClickLabel = "Ir a pagos") { alTocar() },
        ) {
            Box(Modifier.width(4.dp).fillMaxHeight().background(c))
            Row(Modifier.padding(14.dp), verticalAlignment = Alignment.Top) {
                Box(
                    Modifier.size(36.dp).background(c.copy(alpha = 0.14f), RoundedCornerShape(10.dp)),
                    contentAlignment = Alignment.Center,
                ) { Icon(painterResource(R.drawable.ic_pagos), contentDescription = null, tint = c, modifier = Modifier.size(20.dp)) }
                Spacer(Modifier.width(12.dp))
                Column {
                    Text(titulo, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                    Text(detalle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}

@Composable
private fun RenglonDeHijo(hijo: HijoConSuDia, acumulado: AcumuladoDelHijo?, cargando: Boolean, alTocar: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 64.dp)
            .clickable(role = Role.Button, onClickLabel = "Ver su día") { alTocar() }
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AvatarDelHijo(hijo.nombre, 40)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(
                listOfNotNull(PortadaDeLaFamilia.nombreDePila(hijo.nombre), hijo.grupo).joinToString(" · "),
                style = MaterialTheme.typography.titleSmall,
            )
            Text(
                if (cargando && acumulado == null) "Consultando…" else PortadaDeLaFamilia.renglonCompacto(acumulado),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
