package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import mx.accesoescuelas.movil.dominio.BoletaDelAlumno
import mx.accesoescuelas.movil.dominio.BoletaPropia
import mx.accesoescuelas.movil.dominio.MateriaDeBoletaPropia
import mx.accesoescuelas.movil.dominio.PresentacionDeBoleta
import mx.accesoescuelas.movil.dominio.ResultadoDeMateria

/**
 * «Mi boleta» del alumno con cuenta propia, de cualquier nivel (decisión de Adam, 05-12-2026 19:59 UTC).
 * Espejo de `apps/web/app/boletas/_piezas/boleta-alumno.tsx`; la regla de qué versión toca vive en
 * `BoletaDelAlumno` (dominio, con pruebas por nivel y grado).
 *
 *  · VISUAL (preescolar y primaria de 1.º a 3.º): un cuadro de color por materia, una carita por resultado,
 *    letra grande y casi nada de texto. La cifra va chica: es la misma de siempre.
 *  · CON_COLOR (primaria de 4.º a 6.º): la calificación de cada materia, grande y en el color de su resultado.
 *  · COMPLETA (secundaria en adelante): todos los renglones, con el promedio y lo que escribió el maestro.
 *
 * El resultado nunca va solo en color: cada uno trae su carita y su palabra, y la carita nunca es triste.
 */

/** Los colores de módulo del sistema de diseño (`packages/diseno/src/modulos.ts`), para pintar las materias. */
private fun colorDeTono(tono: String): Color = when (tono) {
    "panel" -> Color(0xFF2457D6)
    "alumnos" -> Color(0xFF2563EB)
    "familias" -> Color(0xFFDB2777)
    "asistencia" -> Color(0xFF0E9384)
    "conducta" -> Color(0xFFE04F16)
    "horario" -> Color(0xFF7A5AF8)
    "aula" -> Color(0xFF4F46E5)
    "dinero" -> Color(0xFF079455)
    "avisos" -> Color(0xFF0086C9)
    "calendario" -> Color(0xFFDD2590)
    "ajustes" -> Color(0xFF8A5A32)
    else -> Color(0xFF2457D6)
}

private fun colorDeResultado(r: ResultadoDeMateria): Color = when (r) {
    ResultadoDeMateria.EXCELENTE -> Acceso.Permitido
    ResultadoDeMateria.MUY_BIEN -> Color(0xFF0F4E96)
    ResultadoDeMateria.BIEN -> Acceso.Retardo
    ResultadoDeMateria.A_REFORZAR -> Acceso.Denegado
}

/** Lo que se pinta en «Notas» cuando el alumno elige su boleta. */
@Composable
fun ContenidoDeBoleta(estado: EstadoPortal, modelo: ModeloPortal) {
    val boletas = estado.boletas
    Column(Modifier.fillMaxWidth()) {
        if (boletas == null && estado.cargandoBoletas) {
            Spacer(Modifier.height(48.dp))
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        }
        estado.errorBoletas?.let {
            Spacer(Modifier.height(12.dp))
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp)) {
                    Text(it, color = MaterialTheme.colorScheme.error)
                    TextButton(onClick = { modelo.cargarBoletas() }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Reintentar") }
                }
            }
        }
        if (boletas != null) {
            val abierta = BoletaDelAlumno.queSeAbre(boletas, estado.boletaElegida)
            if (abierta == null) {
                Spacer(Modifier.height(16.dp))
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp)) {
                        Text("Todavía no hay boleta publicada", fontWeight = FontWeight.SemiBold)
                        Text(
                            "Tu colegio la publica al cerrar cada periodo. Cuando esté lista, la vas a ver aquí y te va a llegar un aviso.",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                }
            } else {
                Spacer(Modifier.height(12.dp))
                if (boletas.size > 1) {
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        BoletaDelAlumno.delMasNuevoAlMasViejo(boletas).forEach { b ->
                            val actual = b.id == abierta.id
                            val tarea = { modelo.elegirBoleta(b.id) }
                            if (actual) Button(onClick = tarea, modifier = Modifier.heightIn(min = 48.dp)) { Text(b.periodo) }
                            else OutlinedButton(onClick = tarea, modifier = Modifier.heightIn(min = 48.dp)) { Text(b.periodo) }
                        }
                    }
                    Spacer(Modifier.height(12.dp))
                }
                BoletaAbierta(abierta)
            }
        }
        Spacer(Modifier.height(32.dp))
    }
}

@Composable
private fun BoletaAbierta(b: BoletaPropia) {
    val presentacion = b.presentacion
    val promedio = BoletaDelAlumno.promedio(b)
    val resultado = BoletaDelAlumno.resultado(promedio)
    val materias = BoletaDelAlumno.materiasOrdenadas(b)

    Card(Modifier.fillMaxWidth()) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            if (resultado != null) {
                Carita(resultado, if (presentacion == PresentacionDeBoleta.VISUAL) 72.dp else 56.dp)
                Spacer(Modifier.width(16.dp))
            }
            Column(Modifier.weight(1f)) {
                val nombre = BoletaDelAlumno.primerNombre(b.alumno)
                Text(
                    if (resultado != null) "${resultado.etiqueta}, $nombre" else nombre,
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    listOf(b.periodo, b.ciclo.takeIf { it.isNotEmpty() }?.let { "ciclo $it" }).filterNotNull().joinToString(" · "),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            if (promedio != null && presentacion != PresentacionDeBoleta.VISUAL) {
                Column(horizontalAlignment = Alignment.End, modifier = Modifier.semantics { contentDescription = "Promedio ${BoletaDelAlumno.cifra(promedio)}" }) {
                    Text(
                        BoletaDelAlumno.cifra(promedio),
                        style = MaterialTheme.typography.headlineMedium,
                        fontWeight = FontWeight.Bold,
                        color = resultado?.let(::colorDeResultado) ?: MaterialTheme.colorScheme.onSurface,
                    )
                    Text("Promedio", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }

    if (materias.isEmpty()) {
        Spacer(Modifier.height(12.dp))
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text("Esta boleta todavía no trae materias", fontWeight = FontWeight.SemiBold)
                Text("Tu colegio la publicó sin calificaciones. Pregúntale a tu maestro o a tu maestra.", style = MaterialTheme.typography.bodyMedium)
            }
        }
        return
    }

    when (presentacion) {
        PresentacionDeBoleta.VISUAL -> materias.forEach { m ->
            Spacer(Modifier.height(12.dp))
            TarjetaVisual(m)
        }
        PresentacionDeBoleta.CON_COLOR -> materias.forEach { m ->
            Spacer(Modifier.height(12.dp))
            TarjetaConColor(m)
        }
        PresentacionDeBoleta.COMPLETA -> {
            Spacer(Modifier.height(12.dp))
            Card(Modifier.fillMaxWidth()) {
                materias.forEachIndexed { i, m ->
                    if (i > 0) HorizontalDivider()
                    RenglonCompleto(m)
                }
            }
        }
    }
}

/** Una materia de la versión visual: cuadro grande de su color con la inicial, su nombre y su carita. */
@Composable
private fun TarjetaVisual(m: MateriaDeBoletaPropia) {
    val color = colorDeTono(BoletaDelAlumno.tonoDeMateria(m.nombre))
    Card(Modifier.fillMaxWidth().semantics(mergeDescendants = true) { contentDescription = BoletaDelAlumno.frase(m) }) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                CuadroDeMateria(m.nombre, color, 64.dp)
                Spacer(Modifier.width(16.dp))
                Text(m.nombre, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            }
            m.resultado?.let { r ->
                Spacer(Modifier.height(12.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Carita(r, 48.dp)
                    Spacer(Modifier.width(12.dp))
                    Text(r.etiqueta, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = colorDeResultado(r), modifier = Modifier.weight(1f))
                    Text(BoletaDelAlumno.cifra(m.valor), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}

/** Una materia de la versión con color: la calificación grande en el color de su resultado, y lo que dijo el maestro. */
@Composable
private fun TarjetaConColor(m: MateriaDeBoletaPropia) {
    val resultado = m.resultado
    val color = resultado?.let(::colorDeResultado) ?: MaterialTheme.colorScheme.onSurface
    Card(Modifier.fillMaxWidth().semantics(mergeDescendants = true) { contentDescription = BoletaDelAlumno.frase(m) }) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(80.dp).clip(RoundedCornerShape(14.dp)).background(color.copy(alpha = 0.12f)),
                contentAlignment = Alignment.Center,
            ) {
                Text(BoletaDelAlumno.cifra(m.valor), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold, color = color)
            }
            Spacer(Modifier.width(16.dp))
            Column(Modifier.weight(1f)) {
                Text(m.nombre, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                resultado?.let { r ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Carita(r, 24.dp)
                        Spacer(Modifier.width(8.dp))
                        Text(r.etiqueta, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = colorDeResultado(r))
                    }
                }
                m.comentario?.let {
                    Spacer(Modifier.height(4.dp))
                    Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}

/** Un renglón de la versión completa: materia, lo que escribió el maestro y la calificación (en rojo si no aprueba). */
@Composable
private fun RenglonCompleto(m: MateriaDeBoletaPropia) {
    val resultado = m.resultado
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 16.dp, vertical = 12.dp).semantics(mergeDescendants = true) {
            contentDescription = BoletaDelAlumno.frase(m)
        },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(m.nombre, fontWeight = FontWeight.SemiBold)
            m.comentario?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
        Spacer(Modifier.width(12.dp))
        Text(
            BoletaDelAlumno.cifra(m.valor),
            style = MaterialTheme.typography.titleLarge,
            color = if (resultado == ResultadoDeMateria.A_REFORZAR) Acceso.Denegado else MaterialTheme.colorScheme.onSurface,
        )
    }
}

/** El cuadro de color de una materia con su inicial. Decoración: el nombre se lee al lado. */
@Composable
private fun CuadroDeMateria(nombre: String, color: Color, lado: Dp) {
    Box(
        Modifier.size(lado).clip(RoundedCornerShape(14.dp)).background(color.copy(alpha = 0.16f)).clearAndSetSemantics { },
        contentAlignment = Alignment.Center,
    ) {
        Text(BoletaDelAlumno.inicialDeMateria(nombre), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold, color = color)
    }
}

/**
 * La carita de un resultado en un círculo de su color: boca abierta (excelente), sonrisa (muy bien), sonrisa suave
 * (bien) o boca recta (a reforzar). Dibujada, sin recursos. Decoración: el resultado también se lee.
 */
@Composable
fun Carita(resultado: ResultadoDeMateria, lado: Dp) {
    val color = colorDeResultado(resultado)
    Canvas(Modifier.size(lado).clip(CircleShape).clearAndSetSemantics { }) {
        val w = size.width
        drawCircle(color.copy(alpha = 0.14f))
        val trazo = Stroke(width = w * 0.07f, cap = StrokeCap.Round)
        // Ojos
        drawCircle(color, radius = w * 0.055f, center = Offset(w * 0.36f, w * 0.40f))
        drawCircle(color, radius = w * 0.055f, center = Offset(w * 0.64f, w * 0.40f))
        when (resultado) {
            ResultadoDeMateria.EXCELENTE ->
                drawArc(color, 0f, 180f, true, Offset(w * 0.28f, w * 0.50f), Size(w * 0.44f, w * 0.30f), style = Fill)
            ResultadoDeMateria.MUY_BIEN ->
                drawArc(color, 20f, 140f, false, Offset(w * 0.27f, w * 0.40f), Size(w * 0.46f, w * 0.40f), style = trazo)
            ResultadoDeMateria.BIEN ->
                drawArc(color, 35f, 110f, false, Offset(w * 0.28f, w * 0.46f), Size(w * 0.44f, w * 0.32f), style = trazo)
            ResultadoDeMateria.A_REFORZAR ->
                drawLine(color, Offset(w * 0.36f, w * 0.68f), Offset(w * 0.64f, w * 0.68f), strokeWidth = w * 0.07f, cap = StrokeCap.Round)
        }
    }
}
