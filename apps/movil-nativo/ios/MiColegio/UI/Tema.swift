import SwiftUI

/* ══════════════════════════════════════════════════════════════════════════
   LOS COLORES

   Dos familias, y no se mezclan. Espejo de `ui/Tema.kt`.

   1. **La marca.** Barra, botones, acentos. Un colegio la cambia por la suya.
   2. **El semáforo de acceso.** Permitido es verde, retardo es ámbar y
      denegado es rojo, **aunque el colegio sea rojo**. Es el mismo principio
      que rige la web (`docs/PLAN.md`): una señal de seguridad no depende del
      gusto del cliente, y un padre que aprendió que el verde significa «entró»
      no puede encontrarse con que en otro colegio significa otra cosa.

   En Compose eso se garantiza dejando los tres del semáforo FUERA del
   `ColorScheme` de Material. SwiftUI no tiene un `ColorScheme` que herede
   nadie, así que la garantía aquí es otra: la marca se aplica **solo** con
   `.tint(Marca.azul)` en la raíz, y `Acceso` no deriva ni un valor de `Marca`
   ni del `accentColor` del sistema. Si alguna vez ves `Color.accentColor` en
   un renglón de llegada, es el defecto volviendo.

   Los componentes se escriben con decimales explícitos (`27.0 / 255.0`) y no
   con enteros: `Color(red:green:blue:)` toma `Double`, pero un `27 / 255`
   escrito así se lee mal y a la primera distracción alguien lo copia a un
   contexto entero, donde vale 0.
   ══════════════════════════════════════════════════════════════════════════ */

/// La marca del colegio. Cambiable.
enum Marca {
    // Identidad QuillSlate (boceto aprobado por Adam, 04-12-2026): tinta del
    // logo para lo que se toca y papel cálido de fondo. Espejo de `Tema.kt`.
    /// 0xFF0F4E96 (tinta del logo)
    static let azul = Color(red: 15.0 / 255.0, green: 78.0 / 255.0, blue: 150.0 / 255.0)
    /// 0xFF7FB0EA
    static let claro = Color(red: 127.0 / 255.0, green: 176.0 / 255.0, blue: 234.0 / 255.0)
    /// 0xFFF5F4F0 (papel)
    static let fondo = Color(red: 245.0 / 255.0, green: 244.0 / 255.0, blue: 240.0 / 255.0)
    /// 0xFFFFFFFF
    static let superficie = Color.white
    /// 0xFF1B2530
    static let tinta = Color(red: 27.0 / 255.0, green: 37.0 / 255.0, blue: 48.0 / 255.0)

    // Una sola familia de grises cálidos, la del papel (capataz, 09-12-2026). Espejo de `surfaceVariant`,
    // `surfaceContainerLow`, `outline` y `outlineVariant` de `Tema.kt`. Los grises del sistema (`tertiarySystemFill`,
    // `.bar`, `.separator`) son fríos y se veían azulados junto al papel.
    /// 0xFFECEAE4: relleno de botones grises y avisos.
    static let tonal = Color(red: 236.0 / 255.0, green: 234.0 / 255.0, blue: 228.0 / 255.0)
    /// 0xFFFAF9F6: barra de totales.
    static let barra = Color(red: 250.0 / 255.0, green: 249.0 / 255.0, blue: 246.0 / 255.0)
    /// 0xFF8B887F: orilla de controles, 3.5:1 contra blanco.
    static let orilla = Color(red: 139.0 / 255.0, green: 136.0 / 255.0, blue: 127.0 / 255.0)
    /// 0xFF4F5B66: texto secundario (6.9:1 sobre blanco); `.secondary` del sistema quedaba en 3.4:1. Espejo de `TextoTenue`.
    static let textoTenue = Color(red: 79.0 / 255.0, green: 91.0 / 255.0, blue: 102.0 / 255.0)
    /// 0xFFDAD7D0: orilla de tarjetas y divisores.
    static let orillaSuave = Color(red: 218.0 / 255.0, green: 215.0 / 255.0, blue: 208.0 / 255.0)
}

/// El semáforo. Fuera de la marca a propósito.
enum Acceso {
    /// 0xFF1B7F4B
    static let permitido = Color(red: 27.0 / 255.0, green: 127.0 / 255.0, blue: 75.0 / 255.0)
    /// 0xFFB26A00
    static let retardo = Color(red: 178.0 / 255.0, green: 106.0 / 255.0, blue: 0.0 / 255.0)
    /// 0xFFB3261E
    static let denegado = Color(red: 179.0 / 255.0, green: 38.0 / 255.0, blue: 30.0 / 255.0)
    /// Ni permitido ni denegado: nadie lo ha juzgado. Gris, nunca verde.
    /// 0xFF5A6672
    static let sinJuzgar = Color(red: 90.0 / 255.0, green: 102.0 / 255.0, blue: 114.0 / 255.0)
}

/// Los cinco tonos del círculo de iniciales. Espejo de `PALETA` del Kotlin.
enum PaletaIniciales {
    static let tonos: [Color] = [
        Color(red: 27.0 / 255.0, green: 73.0 / 255.0, blue: 101.0 / 255.0),
        Color(red: 90.0 / 255.0, green: 102.0 / 255.0, blue: 114.0 / 255.0),
        Color(red: 74.0 / 255.0, green: 109.0 / 255.0, blue: 124.0 / 255.0),
        Color(red: 107.0 / 255.0, green: 79.0 / 255.0, blue: 113.0 / 255.0),
        Color(red: 47.0 / 255.0, green: 109.0 / 255.0, blue: 91.0 / 255.0),
    ]
}

/// La tipografía. Lo único que se toca del sistema es el cuerpo del renglón que
/// contesta la pregunta: se lee de un vistazo, con el teléfono a la altura de la
/// cadera y el pulgar en la puerta del coche.
///
/// El resto son estilos dinámicos de iOS sin tocar, que es lo que respeta el
/// tamaño de letra que el usuario configuró en el sistema. Fijar puntos a mano
/// —como hace el Kotlin con sus 17.sp— aquí rompería esa accesibilidad.
enum Tipografia {
    static let respuesta = Font.body.weight(.semibold)
    static let titulo = Font.headline
}

/// Envuelve la raíz. Es lo poco que en SwiftUI equivale a `TemaColegio`.
struct TemaColegio<Contenido: View>: View {
    private let contenido: Contenido

    init(@ViewBuilder contenido: () -> Contenido) {
        self.contenido = contenido()
    }

    var body: some View {
        contenido
            .tint(Marca.azul)
            .background(Marca.fondo)
    }
}

/// El color de cada módulo, para su ícono y su vacío. Espejo de `Modulo` en `Tema.kt`.
/// En iOS la barra de pestañas lleva un solo acento (HIG); el color del módulo
/// vive en su ilustración de vacío y en sus renglones.
enum Modulo {
    case hoy, clases, notas, avisos, mensajes, horario, pagos

    var color: Color {
        switch self {
        case .hoy: return Marca.azul
        case .clases: return Color(red: 69.0 / 255.0, green: 39.0 / 255.0, blue: 160.0 / 255.0)       // 0xFF4527A0 (el verde azulado se leía verde)
        case .notas: return Color(red: 142.0 / 255.0, green: 36.0 / 255.0, blue: 170.0 / 255.0)      // 0xFF8E24AA
        case .avisos: return Color(red: 156.0 / 255.0, green: 28.0 / 255.0, blue: 110.0 / 255.0)     // 0xFF9C1C6E (mora, lejos del rojo)
        case .mensajes: return Color(red: 2.0 / 255.0, green: 119.0 / 255.0, blue: 189.0 / 255.0)    // 0xFF0277BD
        case .horario: return Color(red: 57.0 / 255.0, green: 73.0 / 255.0, blue: 171.0 / 255.0)     // 0xFF3949AB
        case .pagos: return Color(red: 109.0 / 255.0, green: 76.0 / 255.0, blue: 65.0 / 255.0)       // 0xFF6D4C41
        }
    }
}

/// El color de identidad de cada materia (boceto del alumno aprobado el 06-12-2026).
/// Ocho tonos, ninguno verde, ámbar ni rojo. Espejo de `ColoresDeMateria` en `Tema.kt`.
enum ColoresDeMateria {
    // 07-12-2026: verde azulado → café, magenta → mora, cian → azul profundo (capataz).
    private static let tonos: [UInt32] = [0x3949AB, 0x5D4037, 0x8E24AA, 0x0277BD, 0x9C1C6E, 0x5E35B1, 0x01579B, 0x283593]

    static func de(_ curso: String) -> Color {
        let v = tonos[PortadaDelAlumno.indiceDeMateria(curso)]
        return Color(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
    }
}

/// Dos círculos del color del módulo con su ícono al centro. Espejo de `IlustracionDeVacio`.
struct IlustracionDeVacio: View {
    let icono: String
    let color: Color

    var body: some View {
        ZStack {
            Circle().fill(color.opacity(0.12)).frame(width: 112, height: 112)
            Circle().fill(color.opacity(0.18)).frame(width: 72, height: 72)
            Image(systemName: icono).font(.system(size: 34, weight: .medium)).foregroundColor(color)
        }
        .accessibilityHidden(true)
    }
}

/// Un vacío que explica qué va a aparecer aquí, con su ilustración. Espejo de `EstadoVacio`.
struct EstadoVacio: View {
    let icono: String
    let color: Color
    let titulo: String
    var mensaje: String? = nil

    var body: some View {
        VStack(spacing: 12) {
            IlustracionDeVacio(icono: icono, color: color)
            Text(titulo).font(.headline).foregroundColor(Marca.tinta).multilineTextAlignment(.center)
            if let m = mensaje {
                Text(m).font(.subheadline).foregroundColor(.secondary).multilineTextAlignment(.center)
            }
        }
        .padding(.vertical, 32).padding(.horizontal, 24)
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }
}

/// Un renglón que abre otra cosa: ícono del módulo, título, detalle y flecha. Espejo de `FilaQueAbre`.
struct FilaQueAbre: View {
    let icono: String
    let color: Color
    let titulo: String
    var detalle: String? = nil
    let alTocar: () -> Void

    var body: some View {
        Button(action: alTocar) {
            HStack(spacing: 14) {
                ZStack {
                    Circle().fill(color.opacity(0.14)).frame(width: 40, height: 40)
                    Image(systemName: icono).foregroundColor(color)
                }
                .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(titulo).font(.headline).foregroundColor(Marca.tinta)
                    if let d = detalle {
                        Text(d).font(.caption).foregroundColor(.secondary)
                    }
                }
                Spacer(minLength: 8)
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundColor(.secondary)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, 16).padding(.vertical, 12)
            .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
            .background(Marca.superficie)
            .clipShape(RoundedRectangle(cornerRadius: 12))
        }
        .buttonStyle(.plain)
    }
}
