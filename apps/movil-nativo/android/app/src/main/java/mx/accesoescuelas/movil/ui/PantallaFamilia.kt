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
import androidx.compose.material3.VerticalDivider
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
import mx.accesoescuelas.movil.dominio.DiaDelHijo
import mx.accesoescuelas.movil.dominio.PortadaDeLaFamilia
import mx.accesoescuelas.movil.dominio.PortadaDelMaestro
import mx.accesoescuelas.movil.dominio.RelojEscolar
import mx.accesoescuelas.movil.dominio.ResumenDelHijo
import mx.accesoescuelas.movil.dominio.TonoDeEntrada
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId

/**
 * «Hoy» de la familia (boceto aprobado por Adam el 06-12-2026,
 * `docs/bocetos/app-hoy-familia.png`). Arriba lo que la familia tiene que
 * hacer; luego cada hijo con su entrada, promedio, tareas y días sin entrada, y
 * lo siguiente que le toca. En fin de semana: lo vencido, la semana que viene y
 * los hijos en renglones. Cada número abre su lista exacta.
 * Espejo en iOS: `UI/PantallaFamilia.swift`.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaHoyFamilia(
    estado: EstadoPortal,
    modelo: ModeloPortal,
    comunicadosSinLeer: Int,
    comunicadosPorConfirmar: Int,
    alComunicados: () -> Unit,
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
                actions = { AccionesDeCuenta(estado.cargando, { modelo.refrescar() }, { modelo.salir() }) },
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
                if (estado.reportesAbiertos) HojaReportes(estado, modelo)

                if (dia != null && dia.hijos.isNotEmpty()) {
                    val resumen = estado.resumenHijos
                    val deuda = PortadaDeLaFamilia.deuda(estado.cuenta)
                    val entregables = resumen?.let { PortadaDeLaFamilia.entregables(dia.hijos, it, zona) }
                    val totalEntregas = PortadaDeLaFamilia.totalPorEntregar(dia.hijos, resumen)
                    // «Por entregar» abre al hijo que tiene lo más urgente.
                    val abrirMasUrgente = {
                        val id = entregables?.firstOrNull()?.alumnoId ?: dia.hijos.first().alumnoId
                        val h = dia.hijos.first { it.alumnoId == id }
                        modelo.abrirHijo(h.alumnoId, h.nombre)
                    }

                    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        // Un permiso que espera tu «Enterado» pesa más que uno sin leer: es lo que se pone arriba.
                        val porConfirmar = comunicadosPorConfirmar > 0
                        Mosaico(
                            cifra = if (porConfirmar) "$comunicadosPorConfirmar" else "$comunicadosSinLeer",
                            etiqueta = when {
                                porConfirmar -> if (comunicadosPorConfirmar == 1) "aviso por confirmar" else "avisos por confirmar"
                                comunicadosSinLeer == 1 -> "aviso sin leer"
                                else -> "avisos sin leer"
                            },
                            icono = R.drawable.ic_comunicados,
                            modulo = Modulo.AVISOS,
                            modifier = Modifier.weight(1f),
                            alTocar = alComunicados,
                        )
                        Mosaico(
                            cifra = deuda?.let { PortadaDeLaFamilia.pesosCortos(it.totalCentavos) } ?: "—",
                            etiqueta = deuda?.let { PortadaDeLaFamilia.textoDeuda(it) } ?: "por pagar",
                            icono = R.drawable.ic_pagos,
                            modulo = Modulo.PAGOS,
                            modifier = Modifier.weight(1f),
                        ) { modelo.irA(Pestana.PAGOS) }
                        Mosaico(
                            cifra = totalEntregas?.toString() ?: "—",
                            etiqueta = if (totalEntregas == 1) "tarea por entregar" else "tareas por entregar",
                            icono = R.drawable.ic_tarea,
                            modulo = Modulo.NOTAS,
                            modifier = Modifier.weight(1f),
                            alTocar = abrirMasUrgente,
                        )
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
                        val todo = entregables.orEmpty()
                        val atrasadas = todo.filter { it.tarea.grupo == mx.accesoescuelas.movil.dominio.GrupoTarea.VENCIDA }
                        val semana = todo.filter { e ->
                            e.tarea.grupo != mx.accesoescuelas.movil.dominio.GrupoTarea.VENCIDA && e.dia != null &&
                                !e.dia.isBefore(hoy) && !e.dia.isAfter(hoy.plusDays(PortadaDeLaFamilia.DIAS_DE_LA_SEMANA.toLong()))
                        }
                        val abrir = { id: String ->
                            val h = dia.hijos.first { it.alumnoId == id }
                            modelo.abrirHijo(h.alumnoId, h.nombre)
                        }
                        if (atrasadas.isNotEmpty()) {
                            Encabezado("Atrasadas que aún se aceptan")
                            ListaDeEntregables(atrasadas.take(3), hoy, atrasadas = true, alAbrir = abrir)
                        }
                        Encabezado("La semana que viene")
                        if (semana.isEmpty()) {
                            SinNadaQueEntregar(cargando = resumen == null)
                        } else {
                            ListaDeEntregables(semana.take(5), hoy, atrasadas = false, alAbrir = abrir)
                        }
                        Encabezado("Tus hijos")
                        Card(Modifier.fillMaxWidth()) {
                            dia.hijos.forEachIndexed { i, h ->
                                if (i > 0) HorizontalDivider()
                                RenglonDeHijo(
                                    h,
                                    resumen?.get(h.alumnoId),
                                    cargando = resumen == null,
                                    alFicha = { modelo.abrirFicha(h.alumnoId) },
                                ) {
                                    if (h.nivel != "UNIVERSIDAD") modelo.abrirHijo(h.alumnoId, h.nombre)
                                }
                            }
                        }
                    } else {
                        dia.hijos.forEach { h ->
                            TarjetaDelHijo(
                                hijo = h,
                                resumen = resumen?.get(h.alumnoId),
                                cargando = resumen == null,
                                zona = zona,
                                ahora = estado.traidoEn ?: Instant.now(),
                                hoy = hoy,
                                alAbrir = { modelo.abrirHijo(h.alumnoId, h.nombre) },
                                alFicha = { modelo.abrirFicha(h.alumnoId) },
                            )
                        }
                    }

                    FilaQueAbre(
                        icono = R.drawable.ic_comunicados,
                        modulo = Modulo.AVISOS,
                        titulo = "Reportes de la escuela",
                        detalle = "Los de conducta que la escuela te compartió",
                        alTocar = { modelo.abrirReportes() },
                    )
                }

                estado.fichaAbierta?.let { abierta ->
                    HojaFichaMedica(
                        nombre = dia?.hijos?.firstOrNull { it.alumnoId == abierta }?.nombre?.substringBefore(' ') ?: "tu hijo",
                        ficha = estado.ficha,
                        cargando = estado.cargandoFicha,
                        error = estado.errorFicha,
                        onReintentar = { modelo.abrirFicha(abierta) },
                        onCerrar = { modelo.cerrarFicha() },
                    )
                }
                Spacer(Modifier.height(20.dp))
            }
        }
    }
}

private val TONOS_DE_HIJO = listOf(Modulo.CLASES, Modulo.NOTAS, Modulo.HORARIO, Modulo.MENSAJES, Modulo.PAGOS)

@Composable
private fun AvatarDelHijo(nombre: String, tamano: Int = 44) {
    val m = TONOS_DE_HIJO[(nombre.hashCode() and 0x7fffffff) % TONOS_DE_HIJO.size]
    Box(
        Modifier.size(tamano.dp).background(m.color.copy(alpha = 0.16f), CircleShape).clearAndSetSemantics { },
        contentAlignment = Alignment.Center,
    ) {
        Text(iniciales(nombre), color = m.color, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun Pastilla(texto: String, tono: TonoDeEntrada) {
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
    resumen: ResumenDelHijo?,
    cargando: Boolean,
    zona: ZoneId,
    ahora: Instant,
    hoy: LocalDate,
    alAbrir: () -> Unit,
    alFicha: () -> Unit,
) {
    val universidad = hijo.nivel == "UNIVERSIDAD"
    val estadoDia = DiaDelHijo.estado(hijo.marcajes, hijo.cierre, zona, ahora)
    val pastilla = PortadaDeLaFamilia.pastilla(estadoDia)
    Card(Modifier.fillMaxWidth()) {
        Column(
            Modifier
                .fillMaxWidth()
                .clickable(enabled = !universidad, role = Role.Button, onClickLabel = "Ver tareas y calificaciones") { alAbrir() }
                .padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 0.dp),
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
            if (universidad) {
                Text(
                    "En universidad tu hijo decide quién ve sus tareas y calificaciones.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            } else {
                HorizontalDivider()
                val promedio = PortadaDeLaFamilia.promedio(resumen?.clases)
                val tareas = PortadaDeLaFamilia.porEntregar(resumen?.clases)?.size
                val sinEntrada = PortadaDeLaFamilia.diasSinEntrada(resumen?.acumulado)
                val vacio = if (cargando) "…" else "—"
                Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
                    Dato(promedio?.let { PortadaDeLaFamilia.numero(it) } ?: vacio, "promedio", "promedio del periodo", Modifier.weight(1f))
                    VerticalDivider()
                    Dato(
                        tareas?.toString() ?: vacio,
                        "por entregar",
                        if (tareas == 1) "tarea por entregar" else "tareas por entregar",
                        Modifier.weight(1f).padding(start = 12.dp),
                    )
                    VerticalDivider()
                    Dato(
                        sinEntrada?.toString() ?: vacio,
                        "sin entrada",
                        if (sinEntrada == 1) "día sin registro de entrada en el periodo" else "días sin registro de entrada en el periodo",
                        Modifier.weight(1f).padding(start = 12.dp),
                    )
                }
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
                } else PortadaDeLaFamilia.loSiguiente(resumen?.clases, hoy, zona)?.let { (cuando, que) ->
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f), RoundedCornerShape(10.dp))
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(painterResource(R.drawable.ic_tarea), contentDescription = null, tint = Modulo.NOTAS.color, modifier = Modifier.size(20.dp))
                        Spacer(Modifier.width(10.dp))
                        Text(
                            buildString { append(cuando); append(": "); append(que) },
                            style = MaterialTheme.typography.bodyMedium,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
            // Dos salidas a la vista: tocar la tarjeta abre lo mismo que el primer botón.
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                if (!universidad) {
                    TextButton(onClick = alAbrir, modifier = Modifier.heightIn(min = 48.dp), contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 0.dp)) {
                        Text("Tareas y calificaciones")
                    }
                } else {
                    Spacer(Modifier.width(0.dp))
                }
                TextButton(onClick = alFicha, modifier = Modifier.heightIn(min = 48.dp), contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 0.dp)) {
                    Text("Ficha médica")
                }
            }
        }
    }
}

@Composable
private fun Dato(cifra: String, etiqueta: String, completa: String, modifier: Modifier) {
    Column(modifier.clearAndSetSemantics { contentDescription = "$cifra $completa" }) {
        Text(cifra, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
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
private fun SinNadaQueEntregar(cargando: Boolean) {
    Card(Modifier.fillMaxWidth()) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            if (cargando) {
                CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
                Spacer(Modifier.width(12.dp))
                Text("Revisando las tareas de tus hijos…", style = MaterialTheme.typography.bodyMedium)
            } else {
                Icon(painterResource(R.drawable.ic_palomita), contentDescription = null, tint = Modulo.NOTAS.color)
                Spacer(Modifier.width(12.dp))
                Text("Nada por entregar en los próximos siete días.", style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

/** Tareas de los hijos: el día a la izquierda, la tarea y de quién es. Todo el renglón abre al hijo. */
@Composable
private fun ListaDeEntregables(
    lista: List<mx.accesoescuelas.movil.dominio.Entregable>,
    hoy: LocalDate,
    atrasadas: Boolean,
    alAbrir: (String) -> Unit,
) {
    Card(Modifier.fillMaxWidth()) {
        lista.forEachIndexed { i, e ->
            if (i > 0) HorizontalDivider()
            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 64.dp)
                    .clickable(role = Role.Button, onClickLabel = "Ver las tareas de ${e.hijo}") { alAbrir(e.alumnoId) }
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    e.dia?.let { if (atrasadas) PortadaDeLaFamilia.fechaCorta(it) else PortadaDeLaFamilia.diaCorto(it) } ?: "—",
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.width(56.dp),
                )
                Column(Modifier.weight(1f)) {
                    Text(
                        PortadaDeLaFamilia.tituloSinMateria(e.tarea.titulo, e.tarea.curso),
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        listOfNotNull(
                            e.hijo,
                            e.tarea.curso,
                            if (!atrasadas) e.dia?.let { PortadaDeLaFamilia.cuandoEs(it, hoy).lowercase() } else null,
                            if (e.tarea.enPapel) "se entrega en clase" else null,
                        ).joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

@Composable
private fun RenglonDeHijo(hijo: HijoConSuDia, resumen: ResumenDelHijo?, cargando: Boolean, alFicha: () -> Unit, alTocar: () -> Unit) {
    val universidad = hijo.nivel == "UNIVERSIDAD"
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 64.dp)
            .clickable(enabled = !universidad, role = Role.Button, onClickLabel = "Ver tareas y calificaciones") { alTocar() }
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
                when {
                    universidad -> "En universidad decide quién ve sus datos"
                    cargando && resumen == null -> "Consultando…"
                    else -> PortadaDeLaFamilia.renglonCompacto(resumen)
                },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        // La ficha médica también el fin de semana: es lo que se busca en una urgencia.
        TextButton(onClick = alFicha, modifier = Modifier.heightIn(min = 48.dp)) { Text("Ficha") }
    }
}
