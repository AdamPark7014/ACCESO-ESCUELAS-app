package mx.accesoescuelas.movil.ui

import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.NavigationBarItemColors
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.foundation.isSystemInDarkTheme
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

/*
 * Identidad QuillSlate (boceto aprobado por Adam, 04-12-2026): pizarra + pluma.
 * Tinta del logo para lo que se toca, papel cálido de fondo, tiza solo para lo
 * activo. Antes faltaban los contenedores del esquema y Material los rellenaba
 * con su lila de fábrica: tarjetas y barra inferior se veían «de plantilla».
 */
private val Tinta = Color(0xFF0F4E96)
private val TintaClara = Color(0xFF7FB0EA)
private val Pizarra = Color(0xFF101B25)
private val Pizarra950 = Color(0xFF0B131B)
private val Papel = Color(0xFFF5F4F0)
private val Tiza = Color(0xFFF2B632)
private val Texto = Color(0xFF1B2530)
private val TextoTenue = Color(0xFF4F5B66)

/** El semáforo. Fuera de la marca a propósito. */
object Acceso {
    val Permitido = Color(0xFF1B7F4B)
    val Retardo = Color(0xFFB26A00)
    val Denegado = Color(0xFFB3261E)

    /** Ni permitido ni denegado: nadie lo ha juzgado. Gris, nunca verde. */
    val SinJuzgar = Color(0xFF5A6672)
}

private val esquema = lightColorScheme(
    primary = Tinta,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFDCE8F7),
    onPrimaryContainer = Color(0xFF0A3566),
    secondary = Pizarra,
    onSecondary = Color.White,
    // La píldora de la pestaña activa en la barra inferior.
    secondaryContainer = Color(0xFFDCE8F7),
    onSecondaryContainer = Color(0xFF0A3566),
    tertiary = Color(0xFF8A5A00),
    tertiaryContainer = Color(0xFFFCEBC2),
    onTertiaryContainer = Color(0xFF4A3000),
    background = Papel,
    onBackground = Texto,
    surface = Color.White,
    onSurface = Texto,
    surfaceVariant = Color(0xFFECEAE4),
    onSurfaceVariant = TextoTenue,
    surfaceContainerLowest = Color.White,
    surfaceContainerLow = Color(0xFFFAF9F6),
    surfaceContainer = Color.White,
    // Las tarjetas de Material usan «Highest»: blancas sobre el papel, como en la web.
    surfaceContainerHigh = Color(0xFFF0EEE9),
    surfaceContainerHighest = Color.White,
    // Una sola familia de grises cálidos, la del papel (capataz, 09-12-2026): la orilla era un gris frío (8A8F96) junto a
    // fondos cálidos. 8B887F da 3.5:1 contra blanco, lo que pide una orilla de control.
    outline = Color(0xFF8B887F),
    outlineVariant = Color(0xFFDAD7D0),
    error = Acceso.Denegado,
)

private val esquemaOscuro = darkColorScheme(
    primary = TintaClara,
    onPrimary = Color(0xFF062A52),
    primaryContainer = Color(0xFF14406F),
    onPrimaryContainer = Color(0xFFDCE8F7),
    secondary = Color(0xFFC9D3DC),
    secondaryContainer = Color(0xFF1E3A5C),
    onSecondaryContainer = Color(0xFFDCE8F7),
    tertiary = Tiza,
    background = Pizarra950,
    onBackground = Color(0xFFE7EBEF),
    surface = Pizarra,
    onSurface = Color(0xFFE7EBEF),
    surfaceVariant = Color(0xFF1C2A36),
    onSurfaceVariant = Color(0xFFAEB8C2),
    surfaceContainerLowest = Pizarra950,
    surfaceContainerLow = Pizarra,
    surfaceContainer = Color(0xFF15222E),
    surfaceContainerHigh = Color(0xFF1C2A36),
    surfaceContainerHighest = Color(0xFF243441),
    outline = Color(0xFF7D8893),
    outlineVariant = Color(0xFF2D3B48),
    error = Color(0xFFFF8A80),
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
    val oscuro = isSystemInDarkTheme()
    MaterialTheme(colorScheme = if (oscuro) esquemaOscuro else esquema, typography = tipografia, content = contenido)
}

/*
 * El color de cada módulo (capataz de apps, 06-12-2026: «íconos en grisáceo»).
 * La barra inferior pinta cada pestaña con el suyo, como el escritorio de un
 * teléfono, y el vacío de cada pantalla lleva el mismo. Ninguno es verde, ámbar
 * ni rojo: esos son del semáforo de acceso y no se prestan.
 */
enum class Modulo(private val claro: Long, private val oscuro: Long) {
    HOY(0xFF0F4E96, 0xFF8DB8EC),
    // Violeta: el verde azulado anterior se leía verde (capataz, 07-12-2026).
    CLASES(0xFF4527A0, 0xFFB39DDB),
    NOTAS(0xFF8E24AA, 0xFFD69BE6),
    // Mora, no frambuesa: el magenta anterior rozaba el rojo del semáforo.
    AVISOS(0xFF9C1C6E, 0xFFF0A0CF),
    MENSAJES(0xFF0277BD, 0xFF81C8F0),
    HORARIO(0xFF3949AB, 0xFF9FA8F0),
    PAGOS(0xFF6D4C41, 0xFFD2B4A8);

    val color: Color
        @Composable get() = Color(if (isSystemInDarkTheme()) oscuro else claro)
}

/*
 * El color de identidad de cada materia (boceto del alumno aprobado el
 * 06-12-2026: «cada materia tiene su color, el mismo en Clases, Notas y
 * Horario»). Ocho tonos, ninguno verde, ámbar ni rojo. El índice sale de
 * `PortadaDelAlumno.indiceDeMateria`. Espejo en `Tema.swift`.
 */
object ColoresDeMateria {
    // 07-12-2026: el verde azulado (2.º) pasa a café, el magenta (5.º) a mora y el
    // cian (7.º) a azul profundo; los tres se leían verde o rojo (capataz).
    private val claros = listOf(0xFF3949AB, 0xFF5D4037, 0xFF8E24AA, 0xFF0277BD, 0xFF9C1C6E, 0xFF5E35B1, 0xFF01579B, 0xFF283593)
    private val oscuros = listOf(0xFF9FA8F0, 0xFFD7B8AE, 0xFFD69BE6, 0xFF81C8F0, 0xFFF0A0CF, 0xFFB39DDB, 0xFF90CAF9, 0xFF9FA8DA)

    @Composable
    fun de(curso: String): Color {
        val i = mx.accesoescuelas.movil.dominio.PortadaDelAlumno.indiceDeMateria(curso)
        return Color(if (isSystemInDarkTheme()) oscuros[i] else claros[i])
    }

    /** Para un fondo lleno con texto blanco: siempre el tono fuerte, también en oscuro. */
    fun solido(curso: String): Color = Color(claros[mx.accesoescuelas.movil.dominio.PortadaDelAlumno.indiceDeMateria(curso)])
}

/** Los colores de una pestaña de la barra inferior con el color de su módulo. */
@Composable
fun coloresDePestana(modulo: Modulo): NavigationBarItemColors {
    val c = modulo.color
    return NavigationBarItemDefaults.colors(
        selectedIconColor = c,
        unselectedIconColor = c.copy(alpha = 0.72f),
        indicatorColor = c.copy(alpha = 0.16f),
        selectedTextColor = MaterialTheme.colorScheme.onSurface,
        unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}
