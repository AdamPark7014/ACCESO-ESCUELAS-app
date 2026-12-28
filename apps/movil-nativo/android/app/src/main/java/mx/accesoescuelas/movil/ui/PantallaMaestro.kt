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
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.AlumnoEnLista
import mx.accesoescuelas.movil.dominio.EstadoEnLista
import mx.accesoescuelas.movil.dominio.GrupoDelMaestro
import mx.accesoescuelas.movil.dominio.Lector
import mx.accesoescuelas.movil.dominio.PaseDeLista
import mx.accesoescuelas.movil.dominio.PortadaDelMaestro
import mx.accesoescuelas.movil.dominio.RelojEscolar
import java.time.Instant
import java.time.LocalDateTime

/**
 * «Mi jornada» del maestro: quién de sus grupos ha entrado hoy y quién no, y «Marcar presente» para quien el lector no
 * vio y el maestro sí.
 *
 * QuillSlate «solo accesos» (11-12-2026): ya no hay clase de ahora, calificar ni horario; la API de aula salió del
 * producto. El pase a mano vuelve con confirmación, motivo obligatorio y aviso a la familia de que entró. Espejo de
 * `apps/web/app/_panel/portada-docente.tsx`; en iOS: `UI/PantallaMaestro.swift`.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaMaestro(estado: EstadoPortal, modelo: ModeloPortal) {
    val jornada = estado.jornada
    var verGruposEnFinDeSemana by rememberSaveable { mutableStateOf(false) }
    var filtro by rememberSaveable { mutableStateOf(PortadaDelMaestro.Filtro.TODOS) }
    // Los grupos que el maestro abrió (con varios, empiezan plegados: son 100 renglones).
    var abiertos by rememberSaveable { mutableStateOf(listOf<String>()) }
    // «Marcar presente»: [alumnoId, nombre] mientras la hoja de confirmación está abierta (vacía = cerrada) y el motivo que se escribe.
    var porMarcar by rememberSaveable { mutableStateOf(listOf<String>()) }
    var motivo by rememberSaveable { mutableStateOf("") }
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
                estado.presenteMarcado?.let { Aviso(it, Acceso.Permitido, alCerrar = { modelo.cerrarAvisoDelPase() }) }
                estado.errorDeAccion?.let { Aviso(it, MaterialTheme.colorScheme.error, alCerrar = { modelo.cerrarAvisoDelPase() }) }
                if (jornada != null && jornada.grupos.isEmpty()) {
                    // Sin grupos no hay nada que contar: «0 de 0 alumnos» y tres filtros en cero solo estorbaban.
                    EstadoVacio(
                        icono = R.drawable.ic_gente,
                        modulo = Modulo.ENTRADAS,
                        titulo = "Todavía no tienes grupos",
                        texto = "Pídele a dirección que te asigne tus grupos y aquí verás quién entra cada día.",
                    )
                } else if (jornada != null) {
                    val entraron = PortadaDelMaestro.entraron(jornada)
                    val total = PortadaDelMaestro.totalDeAlumnos(jornada)
                    val faltan = PortadaDelMaestro.sinEntrar(jornada)
                    val tarde = PortadaDelMaestro.conRetardo(jornada)
                    ResumenDeJornada(entraron, total, faltan, finDeSemana, sinSenal = lector is Lector.SinSenal && !sinEmpezar)

                    if (finDeSemana) {
                        // En fin de semana es solo consulta y va plegada.
                        TextButton(
                            onClick = { verGruposEnFinDeSemana = !verGruposEnFinDeSemana },
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) {
                            Text(if (verGruposEnFinDeSemana) "Ocultar mis grupos" else "Ver mis grupos (solo consulta)")
                        }
                    } else {
                        if (lector is Lector.SinSenal && !sinEmpezar) {
                            Aviso(
                                "Sin entradas hoy. ¿Día sin clases o lector sin señal? " +
                                    "Pregunta en dirección antes de suponer que faltan.",
                                Acceso.Retardo,
                            )
                        }
                        // Con 100 alumnos la pregunta es «¿quién falta?», no recorrer la lista entera.
                        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FichaDeFiltro(filtro == PortadaDelMaestro.Filtro.TODOS, { filtro = PortadaDelMaestro.Filtro.TODOS }, "Todos ($total)")
                            FichaDeFiltro(
                                filtro == PortadaDelMaestro.Filtro.SIN_ENTRAR,
                                { filtro = PortadaDelMaestro.Filtro.SIN_ENTRAR },
                                "Sin entrar ($faltan)",
                            )
                            FichaDeFiltro(
                                filtro == PortadaDelMaestro.Filtro.CON_RETARDO,
                                { filtro = PortadaDelMaestro.Filtro.CON_RETARDO },
                                "Con retardo ($tarde)",
                            )
                        }
                    }
                    if (!finDeSemana || verGruposEnFinDeSemana) {
                        val mostrando = jornada.grupos
                            .map { it to PortadaDelMaestro.filtrar(it.alumnos, filtro) }
                            .filter { filtro == PortadaDelMaestro.Filtro.TODOS || it.second.isNotEmpty() }
                        if (mostrando.isEmpty()) {
                            EstadoVacio(
                                icono = R.drawable.ic_check,
                                modulo = Modulo.ENTRADAS,
                                titulo = if (filtro == PortadaDelMaestro.Filtro.SIN_ENTRAR) "Todos entraron" else "Nadie entró tarde",
                                texto = "No hay nadie en esta lista.",
                            )
                        }
                        mostrando.forEach { (g, alumnos) ->
                            val abierto = filtro != PortadaDelMaestro.Filtro.TODOS || jornada.grupos.size == 1 || g.grupoId in abiertos
                            TarjetaDeGrupo(
                                grupo = g,
                                alumnos = alumnos,
                                abierto = abierto,
                                sinSenal = lector is Lector.Callados && g.grupoId in lector.grupos,
                                aviso = finDeSemana || sinEmpezar,
                                // En fin de semana no se espera a nadie: no hay a quién marcar.
                                puedeMarcar = !finDeSemana,
                                ocupados = estado.ocupados,
                                alMarcar = { a ->
                                    motivo = ""
                                    porMarcar = listOf(a.alumnoId, a.nombre)
                                },
                                alAlternar = {
                                    abiertos = if (g.grupoId in abiertos) abiertos - g.grupoId else abiertos + g.grupoId
                                },
                            )
                        }
                    }
                }
                Spacer(Modifier.height(20.dp))
            }
        }
    }

    if (porMarcar.size == 2) {
        val (alumnoId, nombre) = porMarcar
        HojaDeConfirmacion(
            titulo = "¿Marcar presente a $nombre?",
            texto = "Se registra su entrada con tu nombre y el motivo, y su familia recibe el aviso de que entró. " +
                "Una entrada a mano no cuenta como puntualidad del torniquete.",
            confirmar = "Marcar presente",
            cancelar = "Cancelar",
            confirmarHabilitado = PaseDeLista.motivoValido(motivo),
            alConfirmar = {
                // Un solo envío: el modelo ignora un segundo toque mientras el primero va en vuelo.
                modelo.marcarPresente(alumnoId, nombre, motivo)
                porMarcar = emptyList()
                motivo = ""
            },
            alCancelar = {
                porMarcar = emptyList()
                motivo = ""
            },
        ) {
            OutlinedTextField(
                value = motivo,
                onValueChange = { if (it.length <= 200) motivo = it },
                label = { Text("Motivo (por ejemplo: el lector no lo registró)") },
                supportingText = { Text("Queda registrado con tu nombre. Mínimo ${PaseDeLista.MINIMO_MOTIVO} letras.") },
                modifier = Modifier.fillMaxWidth(),
                minLines = 2,
                maxLines = 4,
            )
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
    alActivar: (() -> Unit)? = null,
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
            alActivar?.let { TextButton(onClick = it) { Text("Activar") } }
            alCerrar?.let { TextButton(onClick = it) { Text("Cerrar") } }
        }
    }
}

/** Cuántos entraron de cuántos, con barra de avance; y quién falta. Antes eran dos mosaicos que repetían el mismo dato. */
@Composable
private fun ResumenDeJornada(entraron: Int, total: Int, faltan: Int, finDeSemana: Boolean, sinSenal: Boolean = false) {
    val frase = if (finDeSemana) "$entraron de $total alumnos con entrada hoy"
    else if (entraron == 1) "$entraron de $total alumno entró hoy" else "$entraron de $total alumnos entraron hoy"
    val c = Modulo.ENTRADAS.color
    Card(Modifier.fillMaxWidth().semantics(mergeDescendants = true) { contentDescription = frase }) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconoDeModulo(R.drawable.ic_gente, Modulo.ENTRADAS, 40.dp)
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    Text(frase, style = MaterialTheme.typography.titleSmall)
                    if (!finDeSemana) {
                        Text(
                            // Sin ninguna entrada en todo el plantel no se dice «faltan 103»: probablemente es el lector, no los alumnos.
                            if (sinSenal) "Todavía no hay registros hoy" else if (faltan == 0) "Nadie falta por entrar" else if (faltan == 1) "Falta 1 por entrar" else "Faltan $faltan por entrar",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
            LinearProgressIndicator(
                progress = { if (total == 0) 0f else entraron.toFloat() / total },
                modifier = Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)),
                color = c,
                trackColor = c.copy(alpha = 0.16f),
                gapSize = 0.dp,
                drawStopIndicator = {},
            )
        }
    }
}

/** Un grupo: nombre, cuántos entraron y su barra; se toca para abrir su lista. */
@Composable
private fun TarjetaDeGrupo(
    grupo: GrupoDelMaestro,
    alumnos: List<AlumnoEnLista>,
    abierto: Boolean,
    sinSenal: Boolean,
    aviso: Boolean,
    puedeMarcar: Boolean,
    ocupados: Set<String>,
    alMarcar: (AlumnoEnLista) -> Unit,
    alAlternar: () -> Unit,
) {
    val c = Modulo.ENTRADAS.color
    Card(Modifier.fillMaxWidth()) {
        Column {
            Column(
                Modifier
                    .fillMaxWidth()
                    .clickable(role = Role.Button, onClickLabel = if (abierto) "Plegar" else "Abrir", onClick = alAlternar)
                    .padding(start = 16.dp, end = 8.dp, top = 8.dp, bottom = 14.dp)
                    .semantics(mergeDescendants = true) { stateDescription = if (abierto) "Abierto" else "Plegado" },
            ) {
                Row(Modifier.heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(grupo.nombre, style = MaterialTheme.typography.titleMedium, modifier = Modifier.semantics { heading() })
                        Text(
                            PortadaDelMaestro.subtituloDelGrupo(grupo),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Icon(
                        painterResource(R.drawable.ic_desplegar),
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(24.dp).rotate(if (abierto) 180f else 0f),
                    )
                }
                LinearProgressIndicator(
                    progress = { PortadaDelMaestro.avance(grupo) },
                    modifier = Modifier.fillMaxWidth().padding(end = 8.dp, top = 4.dp).height(4.dp).clip(RoundedCornerShape(2.dp)),
                    color = c,
                    trackColor = c.copy(alpha = 0.14f),
                    gapSize = 0.dp,
                    drawStopIndicator = {},
                )
            }
            if (sinSenal) {
                Text(
                    "Nadie de este grupo pasó por el lector y en los otros sí: revisa la puerta antes de suponer que no vinieron.",
                    color = MaterialTheme.colorScheme.onSurface,
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Acceso.Retardo.copy(alpha = 0.12f))
                        .padding(horizontal = 16.dp, vertical = 8.dp),
                )
            }
            if (abierto) {
                alumnos.forEachIndexed { i, a ->
                    if (i > 0) HorizontalDivider(Modifier.padding(start = 56.dp))
                    RenglonAlumno(a, finDeSemana = aviso, puedeMarcar = puedeMarcar, enVuelo = "presente:${a.alumnoId}" in ocupados, alMarcar = { alMarcar(a) })
                }
            }
        }
    }
}

@Composable
private fun RenglonAlumno(a: AlumnoEnLista, finDeSemana: Boolean, puedeMarcar: Boolean, enVuelo: Boolean, alMarcar: () -> Unit) {
    val deFabrica = when (a.estado) {
        // En fin de semana no se espera a nadie: «Sin registro» va en gris, no en rojo de alarma.
        EstadoEnLista.FALTA -> if (finDeSemana) Acceso.SinJuzgar else Acceso.Denegado
        EstadoEnLista.DESCARTADO -> Acceso.Denegado
        EstadoEnLista.RETARDO -> Acceso.Retardo
        EstadoEnLista.PRESENTE, EstadoEnLista.MARCADO_A_MANO -> Acceso.Permitido
        else -> Acceso.SinJuzgar
    }
    // En oscuro el semáforo se aclara, igual que en las pastillas: verde sobre pizarra no se leía.
    val color = if (isSystemInDarkTheme()) lerp(deFabrica, Color.White, 0.55f) else deFabrica
    val entro = a.estado == EstadoEnLista.PRESENTE || a.estado == EstadoEnLista.RETARDO || a.estado == EstadoEnLista.MARCADO_A_MANO
    Column(Modifier.fillMaxWidth()) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 52.dp).padding(horizontal = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            // Un ícono con su color por estado (la palabra va al lado): se recorre con la vista sin leer cada renglón.
            Box(Modifier.size(24.dp), contentAlignment = Alignment.Center) {
                if (entro) {
                    Icon(painterResource(R.drawable.ic_check), contentDescription = null, tint = color, modifier = Modifier.size(20.dp))
                } else {
                    Box(Modifier.size(10.dp).background(color, CircleShape))
                }
            }
            Spacer(Modifier.width(16.dp))
            // Estado con palabra, no solo color. El «Sin registro» va en el texto normal: solo el punto alarma.
            val palabra = @Composable {
                Text(
                    PaseDeLista.etiqueta(a.estado),
                    color = if (a.estado == EstadoEnLista.FALTA) MaterialTheme.colorScheme.onSurfaceVariant else color,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            if (conLetraGrande()) {
                // Al lado partía el nombre a media palabra («Cuauhté-moc»): va debajo.
                Column(Modifier.weight(1f).padding(vertical = 6.dp)) {
                    Text(a.nombre)
                    palabra()
                }
            } else {
                Text(a.nombre, modifier = Modifier.weight(1f).padding(vertical = 4.dp), maxLines = 2, overflow = TextOverflow.Ellipsis)
                Spacer(Modifier.width(8.dp))
                palabra()
            }
        }
        // «Marcar presente»: a quien no tiene paso o el lector descartó. Texto y no botón lleno: una lista de quince no se vuelve una pared.
        if (puedeMarcar && PaseDeLista.sePuedeMarcar(a.estado)) {
            TextButton(
                onClick = alMarcar,
                enabled = !enVuelo,
                modifier = Modifier
                    .padding(start = 44.dp)
                    .heightIn(min = 48.dp)
                    .semantics { contentDescription = "Marcar presente a ${a.nombre}" },
            ) { Text(if (enVuelo) "Marcando…" else "Marcar presente") }
        }
    }
}
