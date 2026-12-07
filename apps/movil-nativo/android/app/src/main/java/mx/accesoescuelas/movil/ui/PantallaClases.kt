package mx.accesoescuelas.movil.ui

import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.datos.ArchivoParaSubir
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.ClasesDelAlumno
import mx.accesoescuelas.movil.dominio.Colegiaturas
import mx.accesoescuelas.movil.dominio.GrupoTarea
import mx.accesoescuelas.movil.dominio.MisClases
import mx.accesoescuelas.movil.dominio.TareaQueSigue

internal const val MAX_ARCHIVOS = 5
internal const val MAX_BYTES = 25L * 1024 * 1024

/**
 * «Mis clases» del alumno: qué me toca, cómo me fue y cómo voy.
 * Espejo de `apps/web/app/mi-aula/page.tsx`. Se entrega aquí mismo (archivos
 * del teléfono o texto); el cuestionario se contesta en la página del colegio.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaClases(estado: EstadoPortal, modelo: ModeloPortal) {
    val clases = estado.clases
    val primera = clases?.pendientes?.let { MisClases.principal(it) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Mis clases") },
                actions = {
                    AccionesDeCuenta(estado.cargandoClases, { modelo.cargarClases() }, { modelo.salir() })
                },
            )
        },
    ) { relleno ->
        ZonaDeslizable(estado.cargandoClases, { modelo.cargarClases() }, Modifier.padding(relleno)) {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp),
            ) {
                if (clases == null && estado.cargandoClases) {
                    Spacer(Modifier.height(48.dp))
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                }
                estado.errorClases?.let {
                    Spacer(Modifier.height(12.dp))
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp)) {
                            Text(it, color = MaterialTheme.colorScheme.error)
                            TextButton(onClick = { modelo.cargarClases() }) { Text("Reintentar") }
                        }
                    }
                }
                if (clases != null) ContenidoDeClases(clases, primera, nombre = null) { modelo.abrirEntrega(it) }
                Spacer(Modifier.height(32.dp))
            }
        }
    }

    // Tocar una tarea abre la tarea a pantalla completa (PantallaTarea), no un diálogo: boceto aprobado el 07-12-2026.
}

/**
 * Lo que sigue, calificaciones nuevas y promedio por materia. Lo usan el alumno
 * («Mis clases», con su botón de entregar) y su familia (`nombre` = el del hijo,
 * sin botones: la familia mira, no entrega).
 */
@Composable
internal fun ContenidoDeClases(
    clases: ClasesDelAlumno,
    primera: String?,
    nombre: String?,
    alAbrir: ((String) -> Unit)?,
) {
    Spacer(Modifier.height(16.dp))
    Text("Lo que sigue", style = MaterialTheme.typography.titleMedium)
    Spacer(Modifier.height(8.dp))
    if (clases.pendientes.isEmpty()) {
        EstadoVacio(
            if (nombre == null) "Estás al día" else "Al día",
            if (nombre == null) "No tienes tareas pendientes. Cuando tus maestros dejen algo nuevo aparecerá aquí."
            else "$nombre no tiene tareas pendientes. Cuando sus maestros dejen algo nuevo aparecerá aquí.",
            icono = R.drawable.ic_clases,
            modulo = Modulo.CLASES,
        )
    } else {
        Card(Modifier.fillMaxWidth()) {
            clases.pendientes.forEachIndexed { i, t ->
                if (i > 0) HorizontalDivider()
                RenglonTarea(t, principal = t.tareaId == primera, abrir = alAbrir?.let { a -> { a(t.tareaId) } })
            }
        }
    }

    if (clases.recientes.isNotEmpty()) {
        Spacer(Modifier.height(24.dp))
        Text("Calificaciones nuevas", style = MaterialTheme.typography.titleMedium)
        Spacer(Modifier.height(8.dp))
        clases.recientes.forEach { r ->
            Card(Modifier.fillMaxWidth().padding(bottom = 8.dp)) {
                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(r.titulo, fontWeight = FontWeight.SemiBold)
                        Text(r.curso, style = MaterialTheme.typography.bodySmall)
                        r.observacion?.let {
                            Text("«$it»", fontStyle = FontStyle.Italic, style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                    Spacer(Modifier.width(12.dp))
                    Text(numero(r.calificacion), style = MaterialTheme.typography.headlineSmall)
                }
            }
        }
    }

    if (clases.promedios.isNotEmpty()) {
        Spacer(Modifier.height(24.dp))
        Text("Promedio por materia", style = MaterialTheme.typography.titleMedium)
        Text(
            listOfNotNull(clases.periodo, MisClases.promedioGeneral(clases.promedios)?.let { "general ${numero(it)}" })
                .joinToString(" · "),
            style = MaterialTheme.typography.bodySmall,
        )
        Spacer(Modifier.height(8.dp))
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                clases.promedios.forEachIndexed { i, p ->
                    if (i > 0) HorizontalDivider()
                    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            p.curso,
                            // Dos renglones: «Cálculo Diferencial» se cortaba en «Cálculo Difer…».
                            modifier = Modifier.width(132.dp).padding(vertical = 6.dp),
                            maxLines = 2,
                            style = MaterialTheme.typography.bodyMedium,
                            overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                        )
                        LinearProgressIndicator(
                            progress = { ((p.total ?: 0.0) / 100.0).toFloat().coerceIn(0f, 1f) },
                            modifier = Modifier
                                .weight(1f)
                                .padding(horizontal = 8.dp)
                                .semantics { contentDescription = "Promedio de ${p.curso}" },
                        )
                        Text(p.total?.let { numero(it) } ?: "—", fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

/** Como la web: sin decimales de más («8.75» no se redondea a «8.8»). */
private fun numero(n: Double): String =
    java.math.BigDecimal(n).setScale(2, java.math.RoundingMode.HALF_UP).stripTrailingZeros().toPlainString()

@Composable
private fun RenglonTarea(t: TareaQueSigue, principal: Boolean, abrir: (() -> Unit)?) {
    // Sin `abrir` (la familia) no hay botón ni instrucciones de entrega.
    val accion = if (abrir == null) null else MisClases.accion(t)
    Column(Modifier.fillMaxWidth().padding(16.dp)) {
        // La materia ya va en la línea de abajo: el título no la repite. Lo atrasado lleva la misma
        // pastilla ámbar que en «Hoy»; el ámbar de la puerta no se usa en texto (capataz, 07-12-2026).
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                mx.accesoescuelas.movil.dominio.PortadaDeLaFamilia.tituloSinMateria(t.titulo, t.curso),
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f, fill = false),
            )
            if (t.grupo == GrupoTarea.VENCIDA) MarcaDeTarde("Atrasada")
        }
        Text(
            MisClases.detalle(t) { Colegiaturas.fechaCorta(it) },
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (t.devuelta && t.observacion != null) {
            Text("«${t.observacion}»", fontStyle = FontStyle.Italic, style = MaterialTheme.typography.bodyMedium)
        }
        if (accion != null && t.esCuestionario) {
            Text(
                "El cuestionario se contesta en la página del colegio, con el reloj a la vista.",
                style = MaterialTheme.typography.bodySmall,
            )
        } else if (accion != null) {
            Spacer(Modifier.height(8.dp))
            // Un solo botón principal: el de lo más urgente.
            if (principal && abrir != null) {
                Button(onClick = abrir, modifier = Modifier.heightIn(min = 48.dp)) { Text(accion) }
            } else {
                OutlinedButton(onClick = { abrir?.invoke() }, modifier = Modifier.heightIn(min = 48.dp)) { Text(accion) }
            }
        }
    }
}

internal sealed class Lectura {
    class Bien(val archivo: ArchivoParaSubir) : Lectura()
    class Mal(val motivo: String) : Lectura()
}

/** Revisa nombre, tipo y tamaño ANTES de leer; lee con tope aunque el proveedor no diga el tamaño. */
internal fun leerArchivo(contexto: android.content.Context, u: Uri): Lectura {
    var nombre = "archivo"
    var tamano = -1L
    contexto.contentResolver.query(u, null, null, null, null)?.use { c ->
        val n = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
        val s = c.getColumnIndex(OpenableColumns.SIZE)
        if (c.moveToFirst()) {
            if (n >= 0) nombre = c.getString(n) ?: "archivo"
            if (s >= 0 && !c.isNull(s)) tamano = c.getLong(s)
        }
    }
    if (!MisClases.extensionAceptada(nombre)) {
        return Lectura.Mal("«$nombre» no se puede entregar. Se aceptan: ${MisClases.TEXTO_TIPOS}.")
    }
    val muyGrande = Lectura.Mal("«$nombre» pasa de 25 MB. Comprímelo o elige otro.")
    if (tamano > MAX_BYTES) return muyGrande
    val entrada = runCatching { contexto.contentResolver.openInputStream(u) }.getOrNull()
        ?: return Lectura.Mal("No se pudo leer «$nombre».")
    val salida = java.io.ByteArrayOutputStream()
    try {
        entrada.use {
            val buf = ByteArray(64 * 1024)
            var total = 0L
            while (true) {
                val leidos = it.read(buf)
                if (leidos < 0) break
                total += leidos
                if (total > MAX_BYTES) return muyGrande
                salida.write(buf, 0, leidos)
            }
        }
    } catch (e: java.io.IOException) {
        return Lectura.Mal("No se pudo leer «$nombre».")
    }
    val tipo = contexto.contentResolver.getType(u) ?: "application/octet-stream"
    return Lectura.Bien(ArchivoParaSubir(nombre, tipo, salida.toByteArray()))
}
