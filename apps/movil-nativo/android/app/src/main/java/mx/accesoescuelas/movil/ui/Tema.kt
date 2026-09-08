package mx.accesoescuelas.movil.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/* ══════════════════════════════════════════════════════════════════════════
   LOS COLORES

   Dos familias, y no se mezclan.

   1. **La marca.** Barra, botones, acentos. Un colegio la cambia por la suya.
   2. **El semáforo de acceso.** Permitido es verde, retardo es ámbar y
      denegado es rojo, **aunque el colegio sea rojo**. Es el mismo principio
      que rige la web (`docs/PLAN.md`): una señal de seguridad no depende del
      gusto del cliente, y un padre que aprendió que el verde significa «entró»
      no puede encontrarse con que en otro colegio significa otra cosa.

   Por eso los tres del semáforo NO están en el `ColorScheme` de Material: si
   estuvieran, un cambio de marca los arrastraría. Viven aparte, en `Acceso`.
   ══════════════════════════════════════════════════════════════════════════ */

private val MarcaAzul = Color(0xFF1B4965)
private val MarcaClaro = Color(0xFF5FA8D3)
private val Fondo = Color(0xFFF7F8FA)
private val Superficie = Color(0xFFFFFFFF)
private val Tinta = Color(0xFF11202B)

/** El semáforo. Fuera de la marca a propósito. */
object Acceso {
    val Permitido = Color(0xFF1B7F4B)
    val Retardo = Color(0xFFB26A00)
    val Denegado = Color(0xFFB3261E)

    /** Ni permitido ni denegado: nadie lo ha juzgado. Gris, nunca verde. */
    val SinJuzgar = Color(0xFF5A6672)
}

private val esquema = lightColorScheme(
    primary = MarcaAzul,
    onPrimary = Color.White,
    primaryContainer = MarcaClaro,
    background = Fondo,
    onBackground = Tinta,
    surface = Superficie,
    onSurface = Tinta,
    error = Acceso.Denegado,
)

private val tipografia = Typography().let { base ->
    base.copy(
        headlineSmall = base.headlineSmall.copy(fontWeight = FontWeight.SemiBold, fontSize = 22.sp),
        titleMedium = base.titleMedium.copy(fontWeight = FontWeight.SemiBold),
        // El renglón que contesta la pregunta se lee de un vistazo, con el
        // teléfono a la altura de la cadera y el pulgar en la puerta del coche.
        bodyLarge = base.bodyLarge.copy(fontSize = 17.sp),
    )
}

@Composable
fun TemaColegio(contenido: @Composable () -> Unit) {
    MaterialTheme(colorScheme = esquema, typography = tipografia, content = contenido)
}
