package mx.accesoescuelas.movil.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.dominio.FichaDelHijo
import mx.accesoescuelas.movil.dominio.FichaMedica

/**
 * La ficha médica del hijo, de solo lectura en el teléfono. Se captura y se
 * corrige desde el portal web (expediente del alumno) o en la dirección: un
 * formulario de veinte campos con alergias y contactos en renglones es
 * trabajo de escritorio, y aquí lo que la familia necesita es comprobar lo que
 * el colegio tiene y poder llamar a un contacto con un toque.
 */
@Composable
fun HojaFichaMedica(
    nombre: String,
    ficha: FichaDelHijo?,
    cargando: Boolean,
    error: String?,
    onReintentar: () -> Unit,
    onCerrar: () -> Unit,
    /** La línea de abajo cambia según quién la lee: la familia la corrige, el maestro avisa. */
    pie: String = "Para corregirla, entra al portal web del colegio, en el expediente de tu hijo.",
) {
    AlertDialog(
        onDismissRequest = onCerrar,
        confirmButton = { TextButton(onClick = onCerrar, modifier = Modifier.heightIn(min = 48.dp)) { Text("Cerrar") } },
        title = { Text("Ficha médica de $nombre") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                when {
                    cargando -> Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                    error != null -> {
                        Text(error, color = MaterialTheme.colorScheme.error)
                        TextButton(onClick = onReintentar, modifier = Modifier.heightIn(min = 48.dp)) { Text("Reintentar") }
                    }
                    ficha == null -> {}
                    FichaMedica.estaVacia(ficha) -> Text(
                        "Todavía no tiene ficha médica. Que no haya nada escrito no quiere decir que no tenga " +
                            "alergias: quiere decir que nadie las ha anotado. Puedes llenarla en el portal web del colegio, " +
                            "en el expediente de tu hijo.",
                    )
                    else -> Contenido(ficha, pie)
                }
            }
        },
    )
}

@Composable
private fun Contenido(f: FichaDelHijo, pie: String) {
    val contexto = LocalContext.current
    FichaMedica.fraseDeAlerta(f)?.let { alerta ->
        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)) {
            Column(Modifier.padding(12.dp)) {
                Text(alerta, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onErrorContainer)
                if (f.indicaciones.isNotBlank()) {
                    Text("Qué hacer: ${f.indicaciones}", color = MaterialTheme.colorScheme.onErrorContainer)
                }
            }
        }
    }
    Bloque("Alergias") {
        if (f.alergias.isEmpty()) SinDato()
        f.alergias.forEach { Text("${it.sustancia} · ${FichaMedica.gravedadLegible(it.gravedad)}" + if (it.reaccion.isNotBlank()) " · ${it.reaccion}" else "") }
    }
    Bloque("Padecimientos") { if (f.padecimientos.isBlank()) SinDato() else Text(f.padecimientos) }
    Bloque("Medicamentos") {
        if (f.medicamentos.isEmpty()) SinDato()
        f.medicamentos.forEach { m ->
            Text(listOf(m.nombre, m.dosis, m.horario).filter { it.isNotBlank() }.joinToString(" · "))
        }
    }
    if (FichaMedica.fraseDeAlerta(f) == null) {
        Bloque("Qué hacer en una emergencia") { if (f.indicaciones.isBlank()) SinDato() else Text(f.indicaciones) }
    }
    Bloque("A quién llamar") {
        if (f.contactos.isEmpty()) SinDato("Sin contactos de emergencia: si pasa algo, se llama a sus tutores.")
        f.contactos.forEachIndexed { i, c ->
            Text("${i + 1}. ${c.nombre}" + (if (c.parentesco.isNotBlank()) " · ${c.parentesco}" else "") + (if (c.puedeRecoger) " · puede recogerlo" else ""))
            TextButton(
                onClick = { contexto.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:${c.telefono}"))) },
                modifier = Modifier.heightIn(min = 48.dp),
            ) { Text("Llamar al ${FichaMedica.telefonoLegible(c.telefono)}") }
        }
    }
    Bloque("Tipo de sangre") { if (f.tipoSangre.isNullOrBlank()) SinDato() else Text(f.tipoSangre) }
    if (!f.seguroAseguradora.isNullOrBlank() || !f.medicoNombre.isNullOrBlank()) {
        Bloque("Seguro y médico") {
            f.seguroAseguradora?.let { Text(it + (f.seguroPoliza?.let { p -> " · póliza $p" } ?: "")) }
            f.medicoNombre?.let { Text(it) }
            f.medicoTelefono?.let { t ->
                TextButton(
                    onClick = { contexto.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$t"))) },
                    modifier = Modifier.heightIn(min = 48.dp),
                ) { Text("Llamar al ${FichaMedica.telefonoLegible(t)}") }
            }
        }
    }
    Spacer(Modifier.height(4.dp))
    Text(
        pie,
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f),
    )
}

@Composable
private fun Bloque(titulo: String, contenido: @Composable () -> Unit) {
    Column {
        Text(titulo, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f))
        contenido()
    }
}

@Composable
private fun SinDato(texto: String = "Sin anotar") {
    Text(texto, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f))
}
