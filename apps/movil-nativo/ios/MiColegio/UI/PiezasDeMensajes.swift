import SwiftUI

/* ══════════════════════════════════════════════════════════════════════════
   LAS PIEZAS COMPARTIDAS DE «MENSAJES» Y «COMUNICADOS»

   Lo que las dos pantallas usan igual: el círculo de iniciales, la insignia de
   «sin leer», la tarjeta de estado (cargando / vacío / error / sin permiso), el
   aviso de «sin conexión» y las palomitas. Todo con los colores de `Marca` (el
   semáforo de `Acceso` solo dice «llegó / no llegó» y aquí no se usa para otra
   cosa), blanco sobre el papel cálido, y objetivos de toque de 44 pt o más.
   ══════════════════════════════════════════════════════════════════════════ */

/// El círculo con las iniciales de una persona. No hay foto: esta plataforma no
/// guarda rostros (ver `Iniciales` en `Pantallas.swift`, de donde sale el criterio).
/// Crece con el tamaño de letra del sistema.
struct AvatarContacto: View {
    let nombre: String
    @ScaledMetric(relativeTo: .headline) private var diametro: CGFloat = 48

    var body: some View {
        ZStack {
            Circle().fill(tono)
            Text(Mensajeria.iniciales(nombre))
                .font(.headline)
                .foregroundColor(.white)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
        }
        .frame(width: diametro, height: diametro)
        // El nombre ya se lee en la fila: repetir las iniciales sería ruido para VoiceOver.
        .accessibilityHidden(true)
    }

    private var tono: Color {
        let tonos = PaletaIniciales.tonos
        return tonos[Mensajeria.indiceDeTono(nombre, de: tonos.count)]
    }
}

/// El número de «sin leer».
struct InsigniaDeNumero: View {
    let texto: String

    var body: some View {
        Text(texto)
            .font(.caption.weight(.bold))
            .foregroundColor(.white)
            .padding(.horizontal, 7)
            .frame(minWidth: 22, minHeight: 22)
            .background(Capsule().fill(Marca.azul))
            // La cifra ya va dicha en la etiqueta de la fila.
            .accessibilityHidden(true)
    }
}

/// Un estado de pantalla completa: cargando, vacío, error, sin permiso. Siempre
/// con la salida a la vista (el botón) cuando hay algo que la persona pueda hacer.
struct TarjetaDeEstado: View {
    let icono: String
    let titulo: String
    var mensaje: String? = nil
    var accion: String? = nil
    var alAccionar: (() -> Void)? = nil
    var esError = false
    /// El color del módulo para la ilustración del vacío.
    var color: Color? = nil

    var body: some View {
        VStack(spacing: 12) {
            if esError {
                Image(systemName: icono)
                    .font(.largeTitle)
                    .foregroundColor(Acceso.denegado)
                    .accessibilityHidden(true)
            } else {
                // El vacío con su ilustración, como en Android (capataz §2g, 06-12-2026).
                IlustracionDeVacio(icono: icono, color: color ?? Marca.azul)
            }
            Text(titulo)
                .font(.headline)
                .foregroundColor(Marca.tinta)
                .multilineTextAlignment(.center)
            if let texto = mensaje {
                Text(texto)
                    .font(.subheadline)
                    .foregroundColor(.secondary)
                    .multilineTextAlignment(.center)
            }
            if let etiqueta = accion, let hacer = alAccionar {
                Button(action: hacer) {
                    Text(etiqueta)
                        .fontWeight(.semibold)
                        .frame(minHeight: 44)
                        .padding(.horizontal, 12)
                }
                .buttonStyle(.borderedProminent)
                .tint(Marca.azul)
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .contain)
    }
}

/// «Cargando…» a pantalla completa.
struct CargandoPantalla: View {
    let texto: String

    var body: some View {
        VStack(spacing: 12) {
            ProgressView()
            Text(texto).font(.subheadline).foregroundColor(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .accessibilityElement(children: .combine)
    }
}

/// La franja de aviso sobre el contenido: «Sin conexión…» o un error que no
/// tumba la pantalla porque ya hay datos. Con «Reintentar» si hay algo que repetir.
struct AvisoDeConexion: View {
    let texto: String
    var icono = "wifi.slash"
    var alReintentar: (() -> Void)? = nil

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: icono).accessibilityHidden(true)
            Text(texto)
                .font(.footnote)
                .frame(maxWidth: .infinity, alignment: .leading)
            if let reintentar = alReintentar {
                Button(action: reintentar) {
                    Text(TextosDeMensajes.reintentar)
                        .font(.footnote.weight(.semibold))
                        .frame(minHeight: 44)
                }
            }
        }
        .foregroundColor(Marca.tinta)
        .padding(.horizontal, 16)
        .padding(.vertical, 4)
        .frame(maxWidth: .infinity)
        .background(Acceso.retardo.opacity(0.16))
        .accessibilityElement(children: .contain)
    }
}

/// El renglón de resultado de una acción («Reporte enviado…», «No se pudo ocultar…»).
struct AvisoDeAccion: View {
    let texto: String
    let esError: Bool
    let alCerrar: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: esError ? "exclamationmark.triangle.fill" : "checkmark.circle.fill")
                .foregroundColor(esError ? Acceso.denegado : Marca.azul)
                .accessibilityHidden(true)
            Text(texto)
                .font(.footnote)
                .foregroundColor(Marca.tinta)
                .frame(maxWidth: .infinity, alignment: .leading)
            Button(action: alCerrar) {
                Image(systemName: "xmark")
                    .font(.footnote.weight(.semibold))
                    .frame(width: 44, height: 44)
            }
            .accessibilityLabel("Cerrar aviso")
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 2)
        .frame(maxWidth: .infinity)
        .background(Marca.superficie)
        .accessibilityElement(children: .contain)
    }
}

/// Las palomitas de una burbuja mía (y del último mensaje de una fila de la lista).
///
/// Una palomita: llegó al servidor. Dos: ya la leyó la otra persona. Un reloj:
/// va en camino. Un signo de admiración: no se envió. Se pintan con dos
/// `checkmark` encimados porque SF Symbols no trae «doble palomita» en iOS 16.
struct IconoDePalomitas: View {
    let palomitas: Palomitas
    /// «Enviado» y «enviando».
    var colorBase: Color = .secondary
    /// «Visto».
    var colorVisto: Color = Marca.azul

    var body: some View {
        Group {
            switch palomitas {
            case .ninguna:
                EmptyView()
            case .enviando:
                Image(systemName: "clock").foregroundColor(colorBase)
            case .enviado:
                Image(systemName: "checkmark").foregroundColor(colorBase)
            case .visto:
                HStack(spacing: -6) {
                    Image(systemName: "checkmark")
                    Image(systemName: "checkmark")
                }
                .foregroundColor(colorVisto)
            case .fallido:
                Image(systemName: "exclamationmark.circle.fill").foregroundColor(Acceso.denegado)
            }
        }
        .font(.caption2.weight(.bold))
        // La palabra («Enviado», «Visto»…) la dice la etiqueta de la burbuja o de la fila.
        .accessibilityHidden(true)
    }
}
