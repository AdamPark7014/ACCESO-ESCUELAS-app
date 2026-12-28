package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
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
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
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
import mx.accesoescuelas.movil.dominio.Deuda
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
                    // Sin campana: la pestaña «Avisos» de abajo ya lleva la cuenta de lo no leído (antes salía dos veces).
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
                estado.error?.let {
                    if (dia == null) EstadoDeError(it, { modelo.refrescar() })
                    else Aviso(it, MaterialTheme.colorScheme.error, alReintentar = { modelo.refrescar() })
                }
                if (dia != null && dia.hijos.isEmpty()) {
                    EstadoVacio(
                        icono = R.drawable.ic_gente,
                        modulo = Modulo.ENTRADAS,
                        titulo = androidx.compose.ui.res.stringResource(R.string.hijos_sin_hijos_titulo),
                        texto = androidx.compose.ui.res.stringResource(R.string.hijos_sin_hijos),
                    )
                }

                if (dia != null && dia.hijos.isNotEmpty()) {
                    val acumulados = estado.acumulados
                    val deuda = PortadaDeLaFamilia.deuda(estado.cuenta)
                    val estadosDeHoy = dia.hijos.map { DiaDelHijo.estado(it.marcajes, it.cierre, zona, estado.traidoEn ?: Instant.now()) }
                    val entraron = PortadaDeLaFamilia.entraron(estadosDeHoy)

                    ResumenDeHoy(
                        entraron = entraron,
                        total = dia.hijos.size,
                        // En fin de semana no se espera a nadie: sin «entraron hoy».
                        mostrarEntradas = !finDeSemana,
                        deuda = deuda,
                        alPagar = { modelo.irA(Pestana.PAGOS) },
                    )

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
                                RenglonDeHijo(h, i, acumulados?.get(h.alumnoId), cargando = acumulados == null) {
                                    modelo.abrir(Ruta.DiaDelHijo(h.alumnoId, RelojEscolar.fechaEscolarDeHoy(zona, ahoraDelDia)))
                                }
                            }
                        }
                    } else {
                        dia.hijos.forEachIndexed { indice, h ->
                            TarjetaDelHijo(
                                hijo = h,
                                indice = indice,
                                acumulado = acumulados?.get(h.alumnoId),
                                cargando = acumulados == null,
                                zona = zona,
                                ahora = estado.traidoEn ?: Instant.now(),
                                alTocar = { modelo.abrir(Ruta.DiaDelHijo(h.alumnoId, RelojEscolar.fechaEscolarDeHoy(zona, ahoraDelDia))) },
                                // «Avisar que no va»: solo si todavía no entró y el servidor le deja avisar a esta cuenta.
                                alAvisar = if (estado.justificantes.visible) {
                                    { modelo.abrir(Ruta.NuevoJustificante(h.alumnoId)) }
                                } else null,
                                // Los días sin entrada llevan a donde se justifican, no a ninguna parte.
                                alVerJustificantes = if (estado.justificantes.visible) {
                                    { modelo.abrir(Ruta.Justificantes) }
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

// Sin el café de Pagos: el dinero tiene su color y un hijo no debe parecer un cobro.
private val TONOS_DE_HIJO = listOf(Modulo.ENTRADAS, Modulo.HOY, Modulo.AVISOS, Modulo.SIN_ENTRAR, Modulo.MAS)

/**
 * La inicial del hijo sobre su color. Con `indice` (su lugar en la lista de hijos) dos hermanos nunca comparten color;
 * sin él, el color sale del nombre.
 */
@Composable
internal fun AvatarDelHijo(nombre: String, tamano: Int = 44, indice: Int = -1) {
    val m = TONOS_DE_HIJO[(if (indice >= 0) indice else (nombre.hashCode() and 0x7fffffff)) % TONOS_DE_HIJO.size]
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
    // En oscuro el semáforo se aclara para el texto: rojo sobre rojo oscuro daba menos de 3:1.
    val oscuro = isSystemInDarkTheme()
    val tinta = if (oscuro) lerp(c, Color.White, 0.55f) else c
    Box(
        Modifier.background(c.copy(alpha = if (oscuro) 0.22f else 0.12f), RoundedCornerShape(12.dp)).padding(horizontal = 10.dp, vertical = 4.dp),
    ) {
        Text(texto, color = tinta, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, maxLines = 1)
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
    indice: Int,
    acumulado: AcumuladoDelHijo?,
    cargando: Boolean,
    zona: ZoneId,
    ahora: Instant,
    alTocar: () -> Unit,
    alAvisar: (() -> Unit)?,
    alVerJustificantes: (() -> Unit)?,
) {
    val estadoDia = DiaDelHijo.estado(hijo.marcajes, hijo.cierre, zona, ahora)
    val pastilla = PortadaDeLaFamilia.pastilla(estadoDia)
    val letraGrande = conLetraGrande()
    Card(Modifier.fillMaxWidth().clickable(role = Role.Button, onClickLabel = "Ver su día") { alTocar() }) {
        Column(
            Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                AvatarDelHijo(hijo.nombre, indice = indice)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(PortadaDeLaFamilia.nombreDePila(hijo.nombre), style = MaterialTheme.typography.titleMedium, maxLines = 1)
                    Text(
                        listOfNotNull(hijo.grupo, nivelLegible(hijo.nivel)).joinToString(" · ").ifEmpty { "Sin grupo" },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                if (pastilla != null && !letraGrande) Pastilla(pastilla.first, pastilla.second)
            }
            // Con la letra grande del teléfono la pastilla le quitaba el sitio al nombre («Valenti»): baja a su renglón.
            if (pastilla != null && letraGrande) Pastilla(pastilla.first, pastilla.second)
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
            // Solo si hay algo que decir: «0 días sin entrada» en cada tarjeta era ruido. Con días, lleva a justificarlos.
            val sinEntrada = PortadaDeLaFamilia.diasSinEntrada(acumulado)
            if (sinEntrada != null && sinEntrada > 0) {
                DiasSinEntrada(sinEntrada, alVerJustificantes)
            }
            if (alAvisar != null && estadoDia !is EstadoDelDia.Entro && estadoDia !is EstadoDelDia.SoloSalida) {
                FilledTonalButton(onClick = alAvisar, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                    Text("Avisar que no va")
                }
            }
        }
    }
}

/** «3 días sin entrada este periodo · Justificar ›»: se toca para ver y justificar. Sin justificantes en la cuenta, es solo el dato. */
@Composable
private fun DiasSinEntrada(dias: Int, alTocar: (() -> Unit)?) {
    val texto = if (dias == 1) "1 día sin entrada este periodo" else "$dias días sin entrada este periodo"
    val c = Acceso.Retardo
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .background(c.copy(alpha = 0.10f), RoundedCornerShape(10.dp))
            .then(if (alTocar != null) Modifier.clickable(role = Role.Button, onClickLabel = "Ver justificantes") { alTocar() } else Modifier)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(texto, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
        if (alTocar != null) {
            Text("Justificar", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold)
            Icon(painterResource(R.drawable.ic_siguiente), contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
        }
    }
}

/**
 * Lo primero que contesta «Hoy»: cuántos de mis hijos ya entraron y cuánto debo, en un solo bloque bajo (antes eran dos
 * mosaicos de 150 dp). Lo de pagar se toca y lleva a Pagos; lo de las entradas es un dato, no un botón.
 */
@Composable
private fun ResumenDeHoy(entraron: Int, total: Int, mostrarEntradas: Boolean, deuda: Deuda?, alPagar: () -> Unit) {
    val hayDeuda = deuda != null && deuda.totalCentavos > 0
    if (!mostrarEntradas && !hayDeuda) return
    Card(Modifier.fillMaxWidth()) {
        Column {
            if (mostrarEntradas) {
                val todos = entraron == total && total > 0
                val frase = PortadaDeLaFamilia.entraronDeTodos(entraron, total) +
                    if (total == 1) " hijo ya entró" else " hijos ya entraron"
                Row(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = 64.dp)
                        .padding(horizontal = 16.dp, vertical = 10.dp)
                        .semantics(mergeDescendants = true) { contentDescription = frase },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconoDeModulo(if (todos) R.drawable.ic_check else R.drawable.ic_gente, Modulo.ENTRADAS, 40.dp)
                    Spacer(Modifier.width(14.dp))
                    Column(Modifier.weight(1f)) {
                        Text(frase, style = MaterialTheme.typography.titleSmall)
                        Text(
                            when {
                                todos -> "Todos llegaron a la escuela"
                                total - entraron == 1 -> "Falta 1 por entrar"
                                else -> "Faltan ${total - entraron} por entrar"
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
            if (mostrarEntradas && hayDeuda) HorizontalDivider(Modifier.padding(start = 70.dp))
            if (hayDeuda) {
                FilaNavegable(
                    icono = R.drawable.ic_pagos,
                    modulo = Modulo.PAGOS,
                    titulo = "${PortadaDeLaFamilia.pesosCortos(deuda.totalCentavos)} ${PortadaDeLaFamilia.textoDeuda(deuda)}",
                    detalle = "Toca para pagar",
                    alTocar = alPagar,
                )
            }
        }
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
private fun RenglonDeHijo(hijo: HijoConSuDia, indice: Int, acumulado: AcumuladoDelHijo?, cargando: Boolean, alTocar: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 64.dp)
            .clickable(role = Role.Button, onClickLabel = "Ver su día") { alTocar() }
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AvatarDelHijo(hijo.nombre, 40, indice)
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
