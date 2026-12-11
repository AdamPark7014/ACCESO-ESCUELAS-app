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
import androidx.compose.material3.CardDefaults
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.AlumnoEnLista
import mx.accesoescuelas.movil.dominio.EstadoEnLista
import mx.accesoescuelas.movil.dominio.Lector
import mx.accesoescuelas.movil.dominio.PaseDeLista
import mx.accesoescuelas.movil.dominio.PortadaDelMaestro
import mx.accesoescuelas.movil.dominio.RelojEscolar
import java.time.Instant
import java.time.LocalDateTime

/**
 * «Mi jornada» del maestro: quién de sus grupos ha entrado hoy y quién no. Solo consulta.
 *
 * QuillSlate «solo accesos» (11-12-2026): ya no hay clase de ahora, calificar, horario ni marcar presentes a mano.
 * La API de aula salió del producto. Espejo de `apps/web/app/docente`; en iOS: `UI/PantallaMaestro.swift`.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaMaestro(estado: EstadoPortal, modelo: ModeloPortal) {
    val jornada = estado.jornada
    var verGruposEnFinDeSemana by rememberSaveable { mutableStateOf(false) }
    val lector = jornada?.let { PaseDeLista.lector(it.grupos) } ?: Lector.Normal
    // La hora del colegio, al minuto: la alarma del lector se enciende sola al pasar la hora de cierre de entrada.
    val instante by produceState(Instant.now()) {
        while (true) {
            delay(60_000)
            value = Instant.now()
        }
    }
    val ahora = LocalDateTime.ofInstant(instante, RelojEscolar.zonaOSuplente(jornada?.zona))
    val finDeSemana = jornada?.finDeSemana == true
    // Antes de la hora de cierre de entrada nadie llega tarde todavía: sin alarma.
    val sinEmpezar = !finDeSemana && PortadaDelMaestro.jornadaSinEmpezar(jornada?.cierreDeEntrada, ahora)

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
                        Text(iniciales(estado.sesion?.nombre), color = MaterialTheme.colorScheme.onPrimary, fontWeight = FontWeight.Bold)
                    }
                },
                title = {
                    Column {
                        Text(
                            PortadaDelMaestro.fechaLarga(ahora.toLocalDate()),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Text(
                            PortadaDelMaestro.saludo(ahora, estado.sesion?.nombre, finDeSemana),
                            style = MaterialTheme.typography.titleLarge,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                },
                actions = {
                    AccionesDeCuenta(estado.cargandoJornada, { modelo.cargarJornada() }, { modelo.salir() })
                },
            )
        },
    ) { relleno ->
        ZonaDeslizable(estado.cargandoJornada, { modelo.cargarJornada() }, Modifier.padding(relleno)) {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Spacer(Modifier.height(0.dp))
                if (jornada == null && estado.cargandoJornada) {
                    Box(Modifier.fillMaxWidth().padding(top = 48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                }
                estado.errorJornada?.let {
                    Aviso(it, MaterialTheme.colorScheme.error, alReintentar = { modelo.cargarJornada() })
                }
                if (jornada != null) {
                    val entraron = PortadaDelMaestro.entraron(jornada)
                    val total = PortadaDelMaestro.totalDeAlumnos(jornada)
                    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Mosaico(
                            cifra = "$entraron de $total",
                            etiqueta = if (finDeSemana) "alumnos con entrada hoy" else if (entraron == 1) "alumno entró hoy" else "alumnos entraron hoy",
                            icono = R.drawable.ic_gente,
                            modulo = Modulo.ENTRADAS,
                            modifier = Modifier.weight(1f),
                        )
                        // En fin de semana no se espera a nadie: sin «sin entrar».
                        if (!finDeSemana) {
                            val faltan = PortadaDelMaestro.sinEntrar(jornada)
                            Mosaico(
                                cifra = "$faltan",
                                etiqueta = if (faltan == 1) "alumno sin entrar" else "alumnos sin entrar",
                                icono = R.drawable.ic_reloj,
                                modulo = Modulo.SIN_ENTRAR,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }

                    // La lista. En fin de semana es solo consulta y va plegada.
                    if (finDeSemana) {
                        TextButton(
                            onClick = { verGruposEnFinDeSemana = !verGruposEnFinDeSemana },
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) {
                            Text(if (verGruposEnFinDeSemana) "Ocultar mis grupos" else "Ver mis grupos (solo consulta)")
                        }
                    } else {
                        Encabezado("Entradas de hoy")
                        if (lector is Lector.SinSenal && !sinEmpezar) {
                            Aviso(
                                "No hay ningún paso en ninguno de tus grupos. Puede ser un día sin clases o que el lector no esté " +
                                    "funcionando. Pregunta en dirección antes de suponer que no vinieron.",
                                Acceso.Retardo,
                            )
                        }
                    }
                    if (!finDeSemana || verGruposEnFinDeSemana) {
                        if (jornada.grupos.isEmpty()) {
                            Text("Todavía no tienes grupos asignados. Pídeselo a dirección.")
                        }
                        jornada.grupos.forEach { g ->
                            Column {
                                Text(
                                    "${g.nombre} · ${g.presentes} de ${g.alumnos.size} con entrada",
                                    style = MaterialTheme.typography.titleMedium,
                                    modifier = Modifier.semantics { heading() },
                                )
                                Text(g.materias.joinToString(" · "), style = MaterialTheme.typography.bodySmall)
                                if (lector is Lector.Callados && g.grupoId in lector.grupos) {
                                    Text(
                                        "Nadie de este grupo pasó por el lector y en los otros sí: revisa la puerta antes de suponer que no vinieron.",
                                        color = Acceso.Retardo,
                                        style = MaterialTheme.typography.bodySmall,
                                    )
                                }
                                Spacer(Modifier.height(4.dp))
                                Card(Modifier.fillMaxWidth()) {
                                    g.alumnos.forEachIndexed { i, a ->
                                        if (i > 0) HorizontalDivider()
                                        RenglonAlumno(a, finDeSemana = finDeSemana || sinEmpezar)
                                    }
                                }
                            }
                        }
                    }
                }
                Spacer(Modifier.height(20.dp))
            }
        }
    }
}

/** Un número del día. Con `alTocar` abre su lista (nunca un botón que no lleva a nada: sin destino, no se toca). */
@Composable
internal fun Mosaico(cifra: String, etiqueta: String, icono: Int, modulo: Modulo, modifier: Modifier = Modifier, alTocar: (() -> Unit)? = null) {
    val c = modulo.color
    Card(
        modifier
            .fillMaxHeight()
            .then(if (alTocar != null) Modifier.clickable(role = Role.Button, onClickLabel = "Ver") { alTocar() } else Modifier)
            .semantics(mergeDescendants = true) { contentDescription = "$cifra $etiqueta" },
    ) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Box(
                Modifier.size(32.dp).background(c.copy(alpha = 0.14f), RoundedCornerShape(10.dp)),
                contentAlignment = Alignment.Center,
            ) { Icon(painterResource(icono), contentDescription = null, tint = c, modifier = Modifier.size(20.dp)) }
            Text(cifra, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
            Text(etiqueta, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
internal fun Encabezado(titulo: String, accion: String? = null, alAccionar: (() -> Unit)? = null) {
    Row(Modifier.fillMaxWidth().padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(titulo, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f).semantics { heading() })
        if (accion != null && alAccionar != null) {
            TextButton(onClick = alAccionar, modifier = Modifier.heightIn(min = 48.dp)) { Text(accion) }
        }
    }
}

internal fun iniciales(nombre: String?): String =
    nombre.orEmpty().trim().split(Regex("\\s+")).filter { it.isNotBlank() }.take(2).joinToString("") { it.take(1).uppercase() }.ifBlank { "?" }

/** El aviso con barra de color. */
@Composable
internal fun Aviso(
    texto: String,
    color: androidx.compose.ui.graphics.Color,
    alCerrar: (() -> Unit)? = null,
    alReintentar: (() -> Unit)? = null,
) {
    // Fondo teñido del color al 10 % y texto oscuro: el color va en la barra.
    // Antes el texto era del color (naranja sobre gris), por debajo de 4.5:1.
    Card(
        Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
        colors = CardDefaults.cardColors(
            containerColor = color.copy(alpha = 0.10f).compositeOver(MaterialTheme.colorScheme.surface),
        ),
    ) {
        Row(Modifier.height(IntrinsicSize.Min).padding(end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.width(4.dp).fillMaxHeight().background(color))
            Text(
                texto,
                color = MaterialTheme.colorScheme.onSurface,
                modifier = Modifier.weight(1f).padding(start = 12.dp, top = 12.dp, bottom = 12.dp),
            )
            alReintentar?.let { TextButton(onClick = it) { Text("Reintentar") } }
            alCerrar?.let { TextButton(onClick = it) { Text("Cerrar") } }
        }
    }
}

@Composable
private fun RenglonAlumno(a: AlumnoEnLista, finDeSemana: Boolean) {
    val color = when (a.estado) {
        // En fin de semana no se espera a nadie: «Sin registro» va en gris, no en rojo de alarma.
        EstadoEnLista.FALTA -> if (finDeSemana) Acceso.SinJuzgar else Acceso.Denegado
        EstadoEnLista.DESCARTADO -> Acceso.Denegado
        EstadoEnLista.RETARDO -> Acceso.Retardo
        EstadoEnLista.PRESENTE -> Acceso.Permitido
        else -> Acceso.SinJuzgar
    }
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(a.nombre, modifier = Modifier.weight(1f))
        // Estado con palabra, no solo color.
        Text(PaseDeLista.etiqueta(a.estado), color = color, style = MaterialTheme.typography.bodySmall)
    }
}
