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
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.foundation.layout.offset
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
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
import mx.accesoescuelas.movil.dominio.CalificacionNueva
import mx.accesoescuelas.movil.dominio.GrupoTarea
import mx.accesoescuelas.movil.dominio.MisAvisos
import mx.accesoescuelas.movil.dominio.PortadaDeLaFamilia
import mx.accesoescuelas.movil.dominio.PortadaDelAlumno
import mx.accesoescuelas.movil.dominio.PortadaDelMaestro
import mx.accesoescuelas.movil.dominio.RelojEscolar
import mx.accesoescuelas.movil.dominio.TareaQueSigue
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId

/**
 * «Hoy» del alumno (boceto aprobado por Adam el 06-12-2026,
 * `docs/bocetos/app-portada-alumno.png`): adónde va y qué sigue, lo que tiene
 * que entregar por fecha y sus calificaciones nuevas. En fin de semana, lo del
 * primer día de clases, su promedio y cómo va en cada materia. Tocar una tarea
 * abre su entrega en «Clases». Espejo en iOS: `UI/PantallaAlumno.swift`.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaHoyAlumno(estado: EstadoPortal, modelo: ModeloPortal) {
    val zona: ZoneId = RelojEscolar.zonaOSuplente(null)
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
    val clases = estado.clases
    val sinLeer = MisAvisos.sinLeer(estado.avisos.orEmpty())
    val abrirTarea = { t: TareaQueSigue -> modelo.abrirEntregaDesdeHoy(t.tareaId) }

    Scaffold(
        topBar = {
            TopAppBar(
                navigationIcon = {
                    Box(
                        Modifier
                            .padding(start = 12.dp, end = 4.dp)
                            .size(40.dp)
                            .background(Modulo.CLASES.color, CircleShape)
                            .clearAndSetSemantics { },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(iniciales(nombre), color = Color.White, fontWeight = FontWeight.Bold)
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
                    // Los avisos de su cuenta: la campana con cuántos van sin leer.
                    // El número va en la esquina del botón, fuera de la campana: dentro del IconButton
                    // su recorte circular lo mordía y lo encimaba sobre el icono (capataz, 07-12-2026).
                    BadgedBox(badge = { if (sinLeer > 0) Badge(Modifier.offset(x = (-3).dp, y = 8.dp)) { Text(if (sinLeer > 99) "99+" else "$sinLeer") } }) {
                        IconButton(
                            onClick = { modelo.irA(Pestana.AVISOS) },
                            modifier = Modifier.semantics { contentDescription = if (sinLeer > 0) "Avisos, $sinLeer sin leer" else "Avisos" },
                        ) {
                            Icon(painterResource(R.drawable.ic_avisos), contentDescription = null, tint = Modulo.AVISOS.color)
                        }
                    }
                    AccionesDeCuenta(estado.cargandoClases, { modelo.refrescar() }, { modelo.salir() })
                },
            )
        },
    ) { relleno ->
        ZonaDeslizable(estado.cargandoClases, { modelo.refrescar() }, Modifier.padding(relleno)) {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Spacer(Modifier.height(0.dp))
                if (clases == null && estado.cargandoClases) {
                    Box(Modifier.fillMaxWidth().padding(top = 48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                }
                estado.errorClases?.let { Aviso(it, MaterialTheme.colorScheme.error, alReintentar = { modelo.refrescar() }) }

                val horario = estado.horario
                val clave = horario?.let { PortadaDelMaestro.claseClave(it, ahora) }
                if (clave != null) {
                    TarjetaDeSuClase(
                        cuando = (if (clave.ahora) "Ahora · " else "Siguiente · ") + PortadaDelMaestro.cuando(clave).removePrefix("Ahora · "),
                        aula = clave.bloque.aula,
                        materia = clave.bloque.materia,
                        detalle = PortadaDelAlumno.detalleDeClase(clave, horario),
                    ) { modelo.irA(Pestana.HORARIO) }
                }

                if (clases != null) {
                    val pendientes = PortadaDelAlumno.porEntregar(clases).orEmpty()
                    if (finDeSemana) {
                        val dia = PortadaDelAlumno.primerDiaDeClases(hoy)
                        val paraEseDia = PortadaDelAlumno.paraElDia(clases, dia, zona).orEmpty()
                        val semana = PortadaDelAlumno.enLaSemana(clases, hoy, zona)
                        val promedio = PortadaDeLaFamilia.promedio(clases)
                        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Mosaico(
                                cifra = "${paraEseDia.size}",
                                etiqueta = "para el ${PortadaDelAlumno.nombreDelDia(dia).lowercase()}",
                                icono = R.drawable.ic_reloj,
                                modulo = Modulo.HORARIO,
                                modifier = Modifier.weight(1f),
                            ) { modelo.irA(Pestana.CLASES) }
                            Mosaico(
                                cifra = semana?.toString() ?: "—",
                                etiqueta = "en la semana",
                                icono = R.drawable.ic_tarea,
                                modulo = Modulo.CLASES,
                                modifier = Modifier.weight(1f),
                            ) { modelo.irA(Pestana.CLASES) }
                            Mosaico(
                                cifra = promedio?.let { PortadaDeLaFamilia.numero(it) } ?: "—",
                                etiqueta = "tu promedio del periodo",
                                icono = R.drawable.ic_notas,
                                modulo = Modulo.NOTAS,
                                modifier = Modifier.weight(1f),
                            ) { modelo.irA(Pestana.NOTAS) }
                        }
                        Encabezado("Para el ${PortadaDelAlumno.nombreDelDia(dia).lowercase()}", accion = "Ver todo") { modelo.irA(Pestana.CLASES) }
                        ListaPorEntregar(paraEseDia.take(PortadaDelAlumno.PRIMERAS_POR_ENTREGAR), hoy, zona, vacio = "Nada para ese día. Buen descanso.", alAbrir = abrirTarea)
                        val atrasadas = PortadaDelAlumno.atrasadas(clases).orEmpty()
                        if (atrasadas.isNotEmpty()) {
                            Encabezado("Atrasadas que aún se aceptan")
                            ListaPorEntregar(atrasadas.take(PortadaDelAlumno.PRIMERAS_POR_ENTREGAR), hoy, zona, vacio = "", alAbrir = abrirTarea)
                        }
                        val materias = PortadaDelAlumno.comoVas(clases).orEmpty()
                        if (materias.isNotEmpty()) {
                            Encabezado("Cómo vas por materia", accion = "Mis notas") { modelo.irA(Pestana.NOTAS) }
                            ComoVas(materias)
                        }
                    } else {
                        Encabezado(
                            "Por entregar",
                            accion = pendientes.takeIf { it.size > PortadaDelAlumno.PRIMERAS_POR_ENTREGAR }?.let { "Ver las ${it.size}" },
                        ) { modelo.irA(Pestana.CLASES) }
                        ListaPorEntregar(
                            pendientes.take(PortadaDelAlumno.PRIMERAS_POR_ENTREGAR),
                            hoy,
                            zona,
                            vacio = "Estás al día: no tienes nada por entregar.",
                            alAbrir = abrirTarea,
                        )
                    }
                    if (clases.recientes.isNotEmpty()) {
                        // En fin de semana «Mis notas» ya está en «Cómo vas»: no se repite.
                        Encabezado("Calificaciones nuevas", accion = if (finDeSemana) null else "Mis notas") { modelo.irA(Pestana.NOTAS) }
                        NotasNuevas(clases.recientes.take(PortadaDelAlumno.NOTAS_NUEVAS)) { modelo.irA(Pestana.NOTAS) }
                    }
                }
                Spacer(Modifier.height(20.dp))
            }
        }
    }
}

@Composable
private fun TarjetaDeSuClase(cuando: String, aula: String, materia: String, detalle: String, alTocar: () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .background(ColoresDeMateria.solido(materia), RoundedCornerShape(16.dp))
            .clickable(role = Role.Button, onClickLabel = "Ver mi horario") { alTocar() }
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(Modifier.fillMaxWidth()) {
            Text(cuando, color = Color.White.copy(alpha = 0.9f), style = MaterialTheme.typography.labelLarge, modifier = Modifier.weight(1f))
            if (aula.isNotBlank()) Text(aula, color = Color.White.copy(alpha = 0.9f), style = MaterialTheme.typography.labelLarge)
        }
        Text(materia, color = Color.White, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
        if (detalle.isNotBlank()) Text(detalle, color = Color.White.copy(alpha = 0.9f), style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
private fun ListaPorEntregar(
    lista: List<TareaQueSigue>,
    hoy: LocalDate,
    zona: ZoneId,
    vacio: String,
    alAbrir: (TareaQueSigue) -> Unit,
) {
    Card(Modifier.fillMaxWidth()) {
        if (lista.isEmpty()) {
            Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(painterResource(R.drawable.ic_palomita), contentDescription = null, tint = Modulo.CLASES.color)
                Spacer(Modifier.width(12.dp))
                Text(vacio, style = MaterialTheme.typography.bodyMedium)
            }
            return@Card
        }
        lista.forEachIndexed { i, t ->
            if (i > 0) HorizontalDivider()
            // El color es el de la materia; lo urgente se marca con la pastilla llena.
            val urgente = PortadaDelAlumno.urgente(t)
            val c = ColoresDeMateria.de(t.curso)
            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 64.dp)
                    .clickable(role = Role.Button, onClickLabel = "Abrir ${t.titulo}") { alAbrir(t) }
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    Modifier.size(36.dp).background(c.copy(alpha = 0.14f), RoundedCornerShape(10.dp)),
                    contentAlignment = Alignment.Center,
                ) { Icon(painterResource(R.drawable.ic_tarea), contentDescription = null, tint = c, modifier = Modifier.size(20.dp)) }
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(PortadaDeLaFamilia.tituloSinMateria(t.titulo, t.curso), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(
                        listOfNotNull(t.curso, PortadaDelAlumno.cuandoVence(t, hoy, zona), if (t.enPapel) "se entrega en clase" else null, if (t.devuelta) "devuelta para corregir" else null)
                            .joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Spacer(Modifier.width(8.dp))
                if (t.grupo == GrupoTarea.VENCIDA) MarcaDeTarde(PortadaDelAlumno.pastilla(t, hoy, zona)) else Box(
                    Modifier
                        .background(if (urgente) MaterialTheme.colorScheme.onSurface else c.copy(alpha = 0.12f), RoundedCornerShape(12.dp))
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                ) {
                    Text(
                        PortadaDelAlumno.pastilla(t, hoy, zona),
                        color = if (urgente) MaterialTheme.colorScheme.surface else c,
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
    }
}

@Composable
private fun NotasNuevas(notas: List<CalificacionNueva>, alTocar: () -> Unit) {
    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        notas.forEach { n ->
            Card(
                Modifier
                    .weight(1f)
                    .fillMaxHeight()
                    .clickable(role = Role.Button, onClickLabel = "Ver mis notas") { alTocar() }
                    .semantics(mergeDescendants = true) { contentDescription = "${PortadaDeLaFamilia.numero(n.calificacion)} en ${n.titulo}, ${n.curso}" },
            ) {
                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(PortadaDeLaFamilia.numero(n.calificacion), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, color = ColoresDeMateria.de(n.curso))
                    Text(PortadaDeLaFamilia.tituloSinMateria(n.titulo, n.curso), style = MaterialTheme.typography.bodySmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(n.curso, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
            }
        }
        // Con menos de tres, los huecos guardan el ancho: las tarjetas no se estiran a lo loco.
        repeat(PortadaDelAlumno.NOTAS_NUEVAS - notas.size) { Spacer(Modifier.weight(1f)) }
    }
}

@Composable
private fun ComoVas(materias: List<mx.accesoescuelas.movil.dominio.PromedioDeMateria>) {
    Card(Modifier.fillMaxWidth()) {
        materias.forEachIndexed { i, m ->
            if (i > 0) HorizontalDivider()
            Column(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp)
                    .semantics(mergeDescendants = true) { contentDescription = "${m.curso}: ${PortadaDeLaFamilia.numero(m.promedio)}" },
            ) {
                Row(Modifier.fillMaxWidth()) {
                    Text(m.curso, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(PortadaDeLaFamilia.numero(m.promedio), fontWeight = FontWeight.SemiBold)
                }
                Spacer(Modifier.height(6.dp))
                val cm = ColoresDeMateria.de(m.curso)
                LinearProgressIndicator(
                    progress = { (m.promedio / 100.0).toFloat().coerceIn(0f, 1f) },
                    modifier = Modifier.fillMaxWidth().height(6.dp),
                    color = cm,
                    trackColor = cm.copy(alpha = 0.14f),
                    gapSize = 0.dp,
                    drawStopIndicator = {},
                )
            }
        }
    }
}
