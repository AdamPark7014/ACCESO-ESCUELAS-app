package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInParent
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
import kotlinx.coroutines.launch
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.AlumnoEnLista
import mx.accesoescuelas.movil.dominio.ClaseClave
import mx.accesoescuelas.movil.dominio.EstadoEnLista
import mx.accesoescuelas.movil.dominio.JornadaDelMaestro
import mx.accesoescuelas.movil.dominio.Lector
import mx.accesoescuelas.movil.dominio.PaseDeLista
import mx.accesoescuelas.movil.dominio.PortadaDelMaestro
import mx.accesoescuelas.movil.dominio.RelojEscolar
import mx.accesoescuelas.movil.dominio.TareaPorCalificar
import java.time.Instant
import java.time.LocalDateTime
import androidx.compose.material3.OutlinedButton
import androidx.compose.foundation.BorderStroke
import androidx.compose.material3.FilterChip
import androidx.compose.foundation.horizontalScroll

/**
 * «Mi jornada» del maestro (boceto aprobado por Adam el 06-12-2026,
 * `docs/bocetos/app-mi-jornada-maestro.png`). Al abrir contesta lo que el
 * maestro necesita: su clase de ahora o la siguiente, cuánto le falta
 * calificar, qué vence y quién no ha entrado. En fin de semana, en lugar de
 * una lista de «Sin registro», enseña su lunes y su semana. El pase de lista
 * sigue aquí, debajo, y «Pasar lista» lleva a él. Espejo de `apps/web/app/docente`.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaMaestro(estado: EstadoPortal, modelo: ModeloPortal, mensajesSinLeer: Int = 0) {
    val jornada = estado.jornada
    // Lo marcado vive en ids (sobrevive a girar el teléfono). No se borra al
    // pulsar «Marcar»: si falla, sigue elegido; si funciona, esos alumnos dejan
    // de ser marcables y salen solos de la selección.
    var elegidos by rememberSaveable { mutableStateOf(setOf<String>()) }
    var pidiendoMotivo by rememberSaveable { mutableStateOf(false) }
    var motivo by rememberSaveable { mutableStateOf("") }
    var verGruposEnFinDeSemana by rememberSaveable { mutableStateOf(false) }
    val marcables = jornada?.grupos?.flatMap { it.sinPaso }.orEmpty().toSet()
    val seleccion = elegidos.intersect(marcables)
    val lector = jornada?.let { PaseDeLista.lector(it.grupos) } ?: Lector.Normal
    val desplazamiento = rememberScrollState()
    val alcance = rememberCoroutineScope()
    var yDelPase by rememberSaveable { mutableIntStateOf(0) }
    // La hora del colegio, al minuto: «Ahora · hasta 9:50» cambia sola a la siguiente clase.
    val instante by produceState(Instant.now()) {
        while (true) {
            delay(60_000)
            value = Instant.now()
        }
    }
    val ahora = LocalDateTime.ofInstant(instante, RelojEscolar.zonaOSuplente(jornada?.zona))
    val finDeSemana = jornada?.finDeSemana == true
    // Antes de la primera clase de hoy nadie llega tarde todavía: sin alarma.
    val sinEmpezar = !finDeSemana && PortadaDelMaestro.jornadaSinEmpezar(jornada?.horario, ahora)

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
        bottomBar = {
            if (seleccion.isNotEmpty()) {
                Surface(tonalElevation = 3.dp, shadowElevation = 6.dp) {
                    Button(
                        onClick = { pidiendoMotivo = true },
                        enabled = !estado.marcando,
                        modifier = Modifier.fillMaxWidth().padding(16.dp).heightIn(min = 48.dp),
                    ) {
                        Text(
                            if (estado.marcando) "Marcando…"
                            else if (seleccion.size == 1) "Registrar entrada de 1 alumno"
                            else "Registrar entrada de ${seleccion.size} alumnos",
                        )
                    }
                }
            }
        },
    ) { relleno ->
        ZonaDeslizable(estado.cargandoJornada, { modelo.cargarJornada() }, Modifier.padding(relleno)) {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(desplazamiento)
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
                estado.avisoPase?.let {
                    Aviso(
                        it,
                        if (estado.avisoPaseError) MaterialTheme.colorScheme.error else Acceso.Permitido,
                        alCerrar = { modelo.cerrarAvisoPase() },
                    )
                }
                if (jornada != null) {
                    val hoy = ahora.toLocalDate()
                    val clave = jornada.horario?.let { PortadaDelMaestro.claseClave(it, ahora) }
                    TarjetaDeClase(
                        jornada = jornada,
                        clave = clave,
                        finDeSemana = finDeSemana,
                        alPasarLista = { alcance.launch { desplazamiento.animateScrollTo(yDelPase) } },
                        alCalificar = { modelo.irA(Pestana.CALIFICAR) },
                        alVerSemana = { modelo.irA(Pestana.HORARIO) },
                    )

                    val total = PortadaDelMaestro.totalPorCalificar(jornada.porCalificar)
                    val vencen = PortadaDelMaestro.vencenPronto(jornada.porCalificar, hoy)
                    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Mosaico(
                            cifra = total?.toString() ?: "—",
                            etiqueta = if (total == 1) "entrega por calificar" else "entregas por calificar",
                            icono = R.drawable.ic_calificar,
                            modulo = Modulo.NOTAS,
                            modifier = Modifier.weight(1f),
                        ) { modelo.irA(Pestana.CALIFICAR) }
                        Mosaico(
                            cifra = vencen?.size?.toString() ?: "—",
                            etiqueta = if (vencen?.size == 1) "cierra en 7 días" else "cierran en 7 días",
                            icono = R.drawable.ic_reloj,
                            modulo = Modulo.HORARIO,
                            modifier = Modifier.weight(1f),
                        ) { modelo.irA(Pestana.CALIFICAR) }
                        if (finDeSemana) {
                            Mosaico(
                                cifra = "$mensajesSinLeer",
                                etiqueta = if (mensajesSinLeer == 1) "mensaje sin leer" else "mensajes sin leer",
                                icono = R.drawable.ic_mensajes,
                                modulo = Modulo.MENSAJES,
                                modifier = Modifier.weight(1f),
                            ) { modelo.irA(Pestana.MENSAJES) }
                        } else {
                            val faltan = PortadaDelMaestro.sinEntrar(jornada)
                            Mosaico(
                                cifra = "$faltan",
                                etiqueta = if (faltan == 1) "alumno sin entrar" else "alumnos sin entrar",
                                icono = R.drawable.ic_gente,
                                modulo = Modulo.CLASES,
                                modifier = Modifier.weight(1f),
                            ) { alcance.launch { desplazamiento.animateScrollTo(yDelPase) } }
                        }
                    }

                    // Lo primero por calificar: tocarlo abre la hoja de calificar.
                    Encabezado("Por calificar", accion = jornada.porCalificar?.takeIf { it.size > PortadaDelMaestro.PRIMERAS_POR_CALIFICAR }?.let { "Ver las ${it.size}" }) {
                        modelo.irA(Pestana.CALIFICAR)
                    }
                    ListaPorCalificar(jornada.porCalificar, hoy, PortadaDelMaestro.PRIMERAS_POR_CALIFICAR) { modelo.abrirCalificar(it) }

                    if (finDeSemana) {
                        val semana = jornada.horario?.let { PortadaDelMaestro.proximaSemana(it, jornada.porCalificar, hoy) }.orEmpty()
                        if (semana.isNotEmpty()) {
                            Encabezado("Tu próxima semana", accion = "Horario") { modelo.irA(Pestana.HORARIO) }
                            Card(Modifier.fillMaxWidth()) {
                                semana.forEachIndexed { i, d ->
                                    if (i > 0) HorizontalDivider()
                                    Row(
                                        Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 16.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            PortadaDelMaestro.diaCorto(d.fecha),
                                            style = MaterialTheme.typography.labelLarge,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.width(48.dp),
                                        )
                                        Column(Modifier.weight(1f)) {
                                            Text(PortadaDelMaestro.resumenDelDia(d))
                                            val detalle = listOfNotNull(
                                                d.primera?.let { "Primera a las $it" },
                                                d.vencen.firstOrNull()?.let { "cierra «${it.titulo}»" },
                                            ).joinToString(" · ")
                                            if (detalle.isNotBlank()) {
                                                Text(detalle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // El pase de lista. En fin de semana es solo consulta y va plegado.
                    Box(Modifier.onGloballyPositioned { yDelPase = it.positionInParent().y.toInt() })
                    if (finDeSemana) {
                        TextButton(
                            onClick = { verGruposEnFinDeSemana = !verGruposEnFinDeSemana },
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) {
                            Text(if (verGruposEnFinDeSemana) "Ocultar mis grupos" else "Ver mis grupos (solo consulta)")
                        }
                    } else {
                        Encabezado("Pase de lista de hoy")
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
                        PortadaDelMaestro.gruposEnOrden(jornada.grupos, jornada.horario?.let { PortadaDelMaestro.claseClave(it, ahora) }).forEach { g ->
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
                                val sinPaso = g.sinPaso.filter { it !in seleccion }
                                if (sinPaso.isNotEmpty() && !finDeSemana) {
                                    TextButton(onClick = { elegidos = elegidos + sinPaso }, enabled = !estado.marcando) {
                                        Text(if (sinPaso.size == 1) "Elegir al que no tiene paso" else "Elegir a los ${sinPaso.size} sin paso")
                                    }
                                }
                                Spacer(Modifier.height(4.dp))
                                Card(Modifier.fillMaxWidth()) {
                                    g.alumnos.forEachIndexed { i, a ->
                                        if (i > 0) HorizontalDivider()
                                        RenglonAlumno(
                                            a,
                                            a.alumnoId in seleccion,
                                            !estado.marcando && !finDeSemana,
                                            finDeSemana = finDeSemana || sinEmpezar,
                                            alAbrirFicha = { modelo.abrirFicha(a.alumnoId) },
                                        ) {
                                            elegidos = if (a.alumnoId in elegidos) elegidos - a.alumnoId else elegidos + a.alumnoId
                                        }
                                    }
                                }
                            }
                        }
                        if (!finDeSemana) {
                            Text(
                                "Registrar a mano deja tu nombre y el motivo. La hora que se guarda no cuenta como puntualidad.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
                Spacer(Modifier.height(20.dp))
            }
        }
    }

    // La ficha del alumno con alerta, desde el pase de lista (plan D, 04-12-2026).
    estado.fichaAbierta?.let { abierta ->
        val nombre = jornada?.grupos?.flatMap { it.alumnos }?.firstOrNull { it.alumnoId == abierta }?.nombre
        HojaFichaMedica(
            nombre = nombre?.substringBefore(' ') ?: "el alumno",
            ficha = estado.ficha,
            cargando = estado.cargandoFicha,
            error = estado.errorFicha,
            onReintentar = { modelo.abrirFicha(abierta) },
            onCerrar = { modelo.cerrarFicha() },
            pie = "La llena su familia. Si algo no cuadra con lo que ves en clase, avisa a dirección.",
        )
    }

    // Sin selección (se refrescó o se restauró la app) no hay nada que confirmar.
    if (pidiendoMotivo && seleccion.isNotEmpty()) {
        AlertDialog(
            onDismissRequest = { pidiendoMotivo = false },
            title = { Text(if (seleccion.size == 1) "Registrar la entrada de un alumno" else "Registrar la entrada de ${seleccion.size} alumnos") },
            text = {
                Column {
                    Text("Queda registrada su entrada, con tu nombre y el motivo.")
                    Spacer(Modifier.height(12.dp))
                    OutlinedTextField(
                        value = motivo,
                        onValueChange = { if (it.length <= 200) motivo = it },
                        label = { Text("Por qué se marca a mano") },
                        placeholder = { Text("Lector apagado en el acceso norte") },
                        isError = motivo.isNotEmpty() && !PaseDeLista.motivoValido(motivo),
                        supportingText = { Text("Al menos 3 letras") },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        modelo.marcarPresentes(seleccion.toList(), motivo)
                        pidiendoMotivo = false
                    },
                    enabled = PaseDeLista.motivoValido(motivo) && !estado.marcando,
                ) { Text("Marcar") }
            },
            dismissButton = { TextButton(onClick = { pidiendoMotivo = false }) { Text("Cancelar") } },
        )
    }
}

/**
 * La bandeja completa de calificar (pestaña «Calificar» del maestro). Lo más
 * atrasado primero; tocar una tarea abre sus entregas y la hoja de calificar.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaPorCalificar(estado: EstadoPortal, modelo: ModeloPortal) {
    val jornada = estado.jornada
    val cola = jornada?.porCalificar
    val hoy = LocalDateTime.ofInstant(Instant.now(), RelojEscolar.zonaOSuplente(jornada?.zona)).toLocalDate()
    var filtroDeGrupo by rememberSaveable { mutableStateOf<String?>(null) }
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Calificar") },
                actions = { AccionesDeCuenta(estado.cargandoJornada, { modelo.cargarJornada() }, { modelo.salir() }) },
            )
        },
    ) { relleno ->
        ZonaDeslizable(estado.cargandoJornada, { modelo.cargarJornada() }, Modifier.padding(relleno)) {
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                when {
                    jornada == null && estado.cargandoJornada ->
                        Box(Modifier.fillMaxWidth().padding(top = 48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                    estado.errorJornada != null && cola == null ->
                        Aviso(estado.errorJornada, MaterialTheme.colorScheme.error, alReintentar = { modelo.cargarJornada() })
                    jornada != null && cola == null -> Aviso(
                        "No se pudo saber qué hay por calificar. Desliza hacia abajo para intentarlo otra vez.",
                        Acceso.Retardo,
                        alReintentar = { modelo.cargarJornada() },
                    )
                    cola != null && cola.isEmpty() -> EstadoVacio(
                        "Estás al corriente",
                        "Cuando un alumno entregue una tarea de tus cursos, aparecerá aquí para calificarla.",
                        icono = R.drawable.ic_calificar,
                        modulo = Modulo.NOTAS,
                    )
                    cola != null -> {
                        // Filtro por grupo: con muchos grupos, el maestro califica uno a la vez.
                        val grupos = PortadaDelMaestro.gruposDeLaCola(cola)
                        val elegido = filtroDeGrupo?.takeIf { it in grupos }
                        val vista = PortadaDelMaestro.colaDelGrupo(cola, elegido)
                        if (grupos.size > 1) {
                            Row(
                                Modifier.horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                FilterChip(selected = elegido == null, onClick = { filtroDeGrupo = null }, label = { Text("Todos") })
                                grupos.forEach { g ->
                                    FilterChip(selected = elegido == g, onClick = { filtroDeGrupo = g }, label = { Text(g) })
                                }
                            }
                        }
                        val total = vista.sumOf { it.porCalificar }
                        Text(
                            "$total ${if (total == 1) "entrega" else "entregas"} en ${vista.size} ${if (vista.size == 1) "tarea" else "tareas"}. " +
                                "Lo más atrasado va primero.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        ListaPorCalificar(vista, hoy, Int.MAX_VALUE) { modelo.abrirCalificar(it) }
                        Text(
                            "La nota y el comentario se ponen aquí. La rúbrica y los archivos grandes se califican en la página del colegio.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                Spacer(Modifier.height(20.dp))
            }
        }
    }
}

/** La clase de ahora (o la siguiente), con lo que se hace en ese momento. */
@Composable
private fun TarjetaDeClase(
    jornada: JornadaDelMaestro,
    clave: ClaseClave?,
    finDeSemana: Boolean,
    alPasarLista: () -> Unit,
    alCalificar: () -> Unit,
    alVerSemana: () -> Unit,
) {
    // La tarjeta lleva el color de la materia de esa clase, igual que la del alumno (capataz, 07-12-2026).
    val fondo = clave?.let { ColoresDeMateria.solido(it.bloque.materia) } ?: MaterialTheme.colorScheme.primary
    val tinta = if (clave != null) Color.White else MaterialTheme.colorScheme.onPrimary
    Card(
        Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = fondo, contentColor = tinta),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            if (clave == null) {
                Text(
                    if (jornada.horario == null) "No pudimos traer tu horario" else "Aún no tienes horario",
                    style = MaterialTheme.typography.titleMedium,
                )
                Text(
                    if (jornada.horario == null) "Desliza hacia abajo para intentarlo otra vez." else "Cuando dirección lo arme, aquí verás tu clase de ahora y la siguiente.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = tinta.copy(alpha = 0.88f),
                )
            } else {
                val b = clave.bloque
                Row {
                    Text(
                        (if (clave.ahora) "" else "Siguiente · ") + PortadaDelMaestro.cuando(clave),
                        style = MaterialTheme.typography.labelLarge,
                        color = tinta.copy(alpha = 0.88f),
                        modifier = Modifier.weight(1f),
                    )
                    if (b.aula.isNotBlank()) Text(b.aula, style = MaterialTheme.typography.labelLarge, color = tinta.copy(alpha = 0.88f))
                }
                Text("${b.materia} · ${b.grupo}", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
                val entrada = PortadaDelMaestro.entradaDelGrupo(jornada, clave)
                if (entrada == null) {
                    val ese = jornada.horario.orEmpty().count { it.dia == clave.fecha.dayOfWeek.value }
                    Text(
                        if (ese <= 1) "Es tu única clase de ese día" else "La primera de tus $ese clases de ese día",
                        style = MaterialTheme.typography.bodyMedium,
                        color = tinta.copy(alpha = 0.88f),
                    )
                }
                if (entrada != null) {
                    val (presentes, total) = entrada
                    val faltan = total - presentes
                    Text(
                        "$total alumnos · $presentes entraron hoy" + if (faltan > 0) " · $faltan sin entrar" else "",
                        style = MaterialTheme.typography.bodyMedium,
                        color = tinta.copy(alpha = 0.88f),
                    )
                }
            }
            Spacer(Modifier.height(4.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                val (primero, alPrimero) = if (finDeSemana || clave == null || clave.enDias > 0) "Calificar ahora" to alCalificar else "Pasar lista" to alPasarLista
                val (segundo, alSegundo) = if (finDeSemana || clave == null || clave.enDias > 0) "Mi semana" to alVerSemana else "Calificar" to alCalificar
                Button(
                    onClick = alPrimero,
                    modifier = Modifier.weight(1f).heightIn(min = 48.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = tinta, contentColor = fondo),
                    contentPadding = PaddingValues(horizontal = 12.dp),
                ) { Text(primero, maxLines = 1) }
                // Contorno blanco, no relleno translúcido: el translúcido parecía deshabilitado.
                OutlinedButton(
                    onClick = alSegundo,
                    modifier = Modifier.weight(1f).heightIn(min = 48.dp),
                    colors = ButtonDefaults.outlinedButtonColors(contentColor = tinta),
                    border = BorderStroke(1.5.dp, tinta.copy(alpha = 0.9f)),
                    contentPadding = PaddingValues(horizontal = 12.dp),
                ) { Text(segundo, maxLines = 1) }
            }
        }
    }
}

/** Un número que se toca y abre su lista (nunca una cifra suelta sin destino). */
@Composable
internal fun Mosaico(cifra: String, etiqueta: String, icono: Int, modulo: Modulo, modifier: Modifier = Modifier, alTocar: () -> Unit) {
    val c = modulo.color
    Card(
        modifier
            .fillMaxHeight()
            .clickable(role = Role.Button, onClickLabel = "Ver") { alTocar() }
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

/** Tareas con entregas sin nota. Todo el renglón se toca (≥ 64 dp): calificar es lo que más se hace aquí. */
@Composable
private fun ListaPorCalificar(cola: List<TareaPorCalificar>?, hoy: java.time.LocalDate, maximo: Int, alAbrir: (TareaPorCalificar) -> Unit) {
    when {
        cola == null -> Text(
            "No se pudo saber qué hay por calificar. Desliza hacia abajo para actualizar.",
            color = Acceso.Retardo,
            style = MaterialTheme.typography.bodySmall,
        )
        cola.isEmpty() -> Card(Modifier.fillMaxWidth()) {
            Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(painterResource(R.drawable.ic_palomita), contentDescription = null, tint = Acceso.Permitido)
                Spacer(Modifier.width(12.dp))
                Text("Estás al corriente: no hay entregas sin calificar.")
            }
        }
        else -> Card(Modifier.fillMaxWidth()) {
            cola.take(maximo).forEachIndexed { i, t ->
                if (i > 0) HorizontalDivider()
                // Cada materia con su color: «Actividad 1» de Matemáticas no se confunde con la de Ética.
                val c = ColoresDeMateria.de(t.curso)
                Row(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = 64.dp)
                        .clickable(role = Role.Button, onClickLabel = "Calificar ${t.titulo}") { alAbrir(t) }
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        Modifier.size(36.dp).background(c.copy(alpha = 0.14f), RoundedCornerShape(10.dp)),
                        contentAlignment = Alignment.Center,
                    ) { Icon(painterResource(R.drawable.ic_tarea), contentDescription = null, tint = c, modifier = Modifier.size(20.dp)) }
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        // «Lenguaje y comunicación: actividad 1» se cortaba en lo que importa: la materia va abajo.
                        Text(
                            mx.accesoescuelas.movil.dominio.PortadaDeLaFamilia.tituloSinMateria(t.titulo, t.curso),
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                        val plazo = PortadaDelMaestro.plazo(t.venceEn, hoy)
                        Text(
                            listOfNotNull(t.curso, t.grupo, if (t.porCalificar == 1) "1 entrega" else "${t.porCalificar} entregas", plazo).joinToString(" · "), // el «·» no empieza renglón
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Text(
                        "›",
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(start = 8.dp).clearAndSetSemantics {},
                    )
                }
            }
        }
    }
}

internal fun iniciales(nombre: String?): String =
    nombre.orEmpty().trim().split(Regex("\\s+")).filter { it.isNotBlank() }.take(2).joinToString("") { it.take(1).uppercase() }.ifBlank { "?" }

/** Compartido con `PantallaCalificar`: el mismo aviso con barra de color. */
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
private fun RenglonAlumno(
    a: AlumnoEnLista,
    elegido: Boolean,
    activo: Boolean,
    finDeSemana: Boolean,
    alAbrirFicha: () -> Unit,
    alternar: () -> Unit,
) {
    val color = when (a.estado) {
        // En fin de semana no se espera a nadie: «Sin registro» va en gris, no en rojo de alarma.
        EstadoEnLista.FALTA -> if (finDeSemana) Acceso.SinJuzgar else Acceso.Denegado
        EstadoEnLista.DESCARTADO -> Acceso.Denegado
        EstadoEnLista.RETARDO -> Acceso.Retardo
        EstadoEnLista.PRESENTE -> Acceso.Permitido
        else -> Acceso.SinJuzgar
    }
    val base = Modifier.fillMaxWidth().heightIn(min = 56.dp)
    Row(
        (if (a.marcable) base.toggleable(value = elegido, enabled = activo, role = Role.Checkbox, onValueChange = { alternar() }) else base)
            .padding(end = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // El mismo ancho con o sin casilla: los nombres quedan alineados.
        Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) {
            if (a.marcable) Checkbox(checked = elegido, onCheckedChange = null, enabled = activo)
        }
        Text(a.nombre, modifier = Modifier.weight(1f))
        // Alerta médica: se ve sin abrir nada y se toca para leer la ficha.
        if (a.alertaMedica) {
            TextButton(
                onClick = alAbrirFicha,
                modifier = Modifier.heightIn(min = 48.dp).semantics { contentDescription = "Alerta médica de ${a.nombre}: abrir ficha" },
                contentPadding = PaddingValues(horizontal = 8.dp),
            ) {
                Text("✚ Salud", color = Acceso.Denegado, style = MaterialTheme.typography.labelLarge)
            }
        }
        // Estado con palabra, no solo color.
        Text(PaseDeLista.etiqueta(a.estado), color = color, style = MaterialTheme.typography.bodySmall)
    }
}
