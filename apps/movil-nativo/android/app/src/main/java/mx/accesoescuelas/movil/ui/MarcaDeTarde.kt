package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/**
 * Lo tardío se pinta igual en toda la app (capataz, 07-12-2026): «Atrasada»,
 * «Fuera de plazo» y «Llegó tarde» son la misma pastilla ámbar con palabra,
 * nunca solo un color, ni píldora negra ni frase entera en ámbar.
 * Espejo en iOS: `UI/MarcaDeTarde.swift`.
 */
@Composable
fun MarcaDeTarde(texto: String, modifier: Modifier = Modifier) {
    val color = MaterialTheme.colorScheme.tertiary
    Box(
        modifier
            .background(color.copy(alpha = 0.14f).compositeOver(MaterialTheme.colorScheme.surface), RoundedCornerShape(12.dp))
            .padding(horizontal = 10.dp, vertical = 4.dp),
    ) {
        Text(texto, color = color, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, softWrap = false, maxLines = 1)
    }
}
