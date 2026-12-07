package mx.accesoescuelas.movil.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.AlumnoDelPaseDeClase
import mx.accesoescuelas.movil.dominio.EstadoClase
import mx.accesoescuelas.movil.dominio.EstadoEnPuerta
import mx.accesoescuelas.movil.dominio.PaseConPuerta

/** Verde, ámbar o rojo, y SOLO para lo que dijo la puerta (regla de `Tema.kt`). */
private fun colorDePuerta(p: EstadoEnPuerta): Color = when (p) {
    EstadoEnPuerta.DENTRO -> Acceso.Permitido
    EstadoEnPuerta.SIN_ENTRADA -> Acceso.Denegado
    EstadoEnPuerta.SALIO, EstadoEnPuerta.INCIERTO -> Acceso.Retardo
}

/**
 * Pase de lista de una clase de hoy, a pantalla completa (Tanda 1, boceto aprobado el 07-12-2026).
 * Si el plantel tiene torniquete, arriba sale lo que dice la puerta y «Todos presentes menos N».
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaPaseDeClase(titulo: String, subtitulo: String, modelo: ModeloPaseDeClase, alCerrar: (aviso: String?) -> Unit) {
    val e by modelo.estado.collectAsState()
    BackHandler { if (!e.guardando) alCerrar(null) }
    LaunchedEffect(e.guardado) { e.guardado?.let { alCerrar(it) } }

    Scaffold(
        topBar = {
            TopAppBar(
                navigationIcon = {
                    IconButton(onClick = { alCerrar(null) }, enabled = !e.guardando) {
                        Icon(painterResource(R.drawable.ic_atras), contentDescription = "Volver al horario")
                    }
                },
                title = {
                    Column {
                        Text("Pase · $titulo", maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(subtitulo, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                },
            )
        },
        bottomBar = {
            val pase = e.pase
            if (pase != null) {
                Surface(tonalElevation = 3.dp, shadowElevation = 6.dp) {
                    Column(Modifier.navigationBarsPadding().padding(horizontal = 16.dp, vertical = 10.dp)) {
                        e.errorAlGuardar?.let {
                            Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(bottom = 6.dp))
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                PaseConPuerta.cuenta(e.marcas.values),
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.weight(1f),
                            )
                            Button(
                                onClick = { modelo.guardar() },
                                enabled = !e.guardando && e.faltan == 0,
                                modifier = Modifier.heightIn(min = 48.dp),
                            ) { Text(PaseConPuerta.textoGuardar(e.faltan, e.guardando), maxLines = 1) }
                        }
                    }
                }
            }
        },
    ) { relleno ->
        val pase = e.pase
        when {
            e.error != null -> Column(Modifier.padding(relleno).fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(e.error!!, color = MaterialTheme.colorScheme.error)
                TextButton(onClick = { modelo.reintentar() }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Reintentar") }
            }
            pase == null -> Box(Modifier.padding(relleno).fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    CircularProgressIndicator()
                    Spacer(Modifier.height(12.dp))
                    Text("Cargando la lista…", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            pase.alumnos.isEmpty() -> EstadoVacio(
                "Este grupo no tiene alumnos",
                "Cuando dirección inscriba alumnos, aparecerán aquí.",
                modifier = Modifier.padding(relleno),
                icono = R.drawable.ic_gente,
                modulo = Modulo.HORARIO,
            )
            else -> LazyColumn(
                Modifier.padding(relleno).fillMaxSize(),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (pase.tomado) item(key = "tomado") {
                    Text(
                        "Este pase ya se había tomado; al guardar lo corriges.",
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                            .background(MaterialTheme.colorScheme.primaryContainer).padding(12.dp),
                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                    )
                }
                if (pase.conPuerta && !pase.tomado) item(key = "puerta") {
                    PuertaDeHoy(pase.alumnos, e.usoPuerta) { modelo.usarPuerta() }
                }
                PaseConPuerta.secciones(pase).forEachIndexed { i, sec ->
                    sec.titulo?.let { t ->
                        item(key = "t$i") {
                            Text(
                                t.uppercase(),
                                style = MaterialTheme.typography.labelMedium,
                                letterSpacing = 0.8.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(top = 8.dp, start = 4.dp),
                            )
                        }
                    }
                    items(sec.alumnos, key = { it.id }) { a ->
                        FilaDelPase(a, e.marcas[a.id], bloqueado = e.guardando) { modelo.marcar(a.id, it) }
                    }
                }
                item(key = "fin") { Spacer(Modifier.height(8.dp)) }
            }
        }
    }
}

@Composable
private fun PuertaDeHoy(alumnos: List<AlumnoDelPaseDeClase>, usado: Boolean, alUsar: () -> Unit) {
    val r = PaseConPuerta.resumen(alumnos)
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(14.dp)) {
                Text(
                    "LO QUE DICE LA PUERTA HOY",
                    style = MaterialTheme.typography.labelMedium,
                    letterSpacing = 0.8.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Cifra(r.dentro, "dentro", EstadoEnPuerta.DENTRO, Modifier.weight(1f))
                    Cifra(r.sinEntrada, "sin entrada", EstadoEnPuerta.SIN_ENTRADA, Modifier.weight(1f))
                    Cifra(r.salio + r.inciertos, "salió", EstadoEnPuerta.SALIO, Modifier.weight(1f))
                }
            }
        }
        if (usado) {
            OutlinedButton(onClick = alUsar, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp)) {
                Text("Listo: revisa y guarda", fontSize = 16.sp)
            }
        } else {
            Button(onClick = alUsar, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp)) {
                Text(PaseConPuerta.textoBoton(r), fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        Text(
            PaseConPuerta.ayuda(r),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun Cifra(n: Int, etiqueta: String, puerta: EstadoEnPuerta, modifier: Modifier) {
    val c = colorDePuerta(puerta)
    Column(
        modifier.clip(RoundedCornerShape(10.dp)).background(c.copy(alpha = 0.12f)).padding(vertical = 8.dp)
            .semantics(mergeDescendants = true) { contentDescription = "$n $etiqueta" },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("$n", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = c)
        Text(etiqueta, style = MaterialTheme.typography.bodySmall, color = c)
    }
}

@Composable
private fun FilaDelPase(a: AlumnoDelPaseDeClase, marca: EstadoClase?, bloqueado: Boolean, alMarcar: (EstadoClase) -> Unit) {
    val detalle = PaseConPuerta.detalle(a)
    Card(Modifier.fillMaxWidth()) {
        Row(Modifier.padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(40.dp).clip(CircleShape).background(MaterialTheme.colorScheme.surfaceVariant),
                contentAlignment = Alignment.Center,
            ) {
                Text(PaseConPuerta.iniciales(a.nombre), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(a.nombre, style = MaterialTheme.typography.bodyLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
                val texto = detalle ?: if (marca == EstadoClase.JUSTIFICADA) "justificada" else null
                if (texto != null) {
                    val p = a.puerta
                    Text(
                        texto,
                        style = MaterialTheme.typography.bodySmall,
                        color = if (p == null || p == EstadoEnPuerta.DENTRO) MaterialTheme.colorScheme.onSurfaceVariant else colorDePuerta(p),
                        fontWeight = if (p == null || p == EstadoEnPuerta.DENTRO) null else FontWeight.SemiBold,
                    )
                }
            }
            Spacer(Modifier.width(8.dp))
            Segmentos(a.nombre, marca, bloqueado, alMarcar)
        }
    }
}

/** P · R · F, como en el boceto. Seleccionado = tinta de la marca (no el semáforo). */
@Composable
private fun Segmentos(nombre: String, marca: EstadoClase?, bloqueado: Boolean, alMarcar: (EstadoClase) -> Unit) {
    val borde = MaterialTheme.colorScheme.outlineVariant
    Row(Modifier.clip(RoundedCornerShape(8.dp)).border(BorderStroke(1.dp, borde), RoundedCornerShape(8.dp))) {
        EstadoClase.EN_LA_FILA.forEachIndexed { i, est ->
            val elegido = marca == est
            if (i > 0) Box(Modifier.width(1.dp).height(44.dp).background(borde))
            Box(
                Modifier.size(width = 44.dp, height = 44.dp)
                    .background(if (elegido) MaterialTheme.colorScheme.primaryContainer else Color.Transparent)
                    .clickable(enabled = !bloqueado, role = Role.RadioButton) { alMarcar(est) }
                    .semantics { contentDescription = "${est.legible}, $nombre"; selected = elegido },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    est.corto,
                    fontWeight = if (elegido) FontWeight.Bold else FontWeight.Normal,
                    color = if (elegido) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}
