import SwiftUI

/* ══════════════════════════════════════════════════════════════════════════
   LAS PIEZAS DE LAS PANTALLAS DE ACCESOS DE LA FAMILIA

   Avisos, justificantes, privacidad y canales comparten estas piezas. Espejo de `ui/PiezasComunes.kt` y del `Aviso`
   de `PantallaMaestro.kt`. Todo toque mide al menos 44 pt (HIG); lo que se hace con el pulgar va abajo.
   ══════════════════════════════════════════════════════════════════════════ */

/// El aviso con barra de color. El color va en la barra y el texto es de tinta: naranja sobre gris no llegaba a 4.5:1.
struct AvisoEnLinea: View {
    let texto: String
    let color: Color
    var alReintentar: (() -> Void)? = nil
    var alCerrar: (() -> Void)? = nil
    var alActivar: (() -> Void)? = nil

    var body: some View {
        HStack(alignment: .center, spacing: 0) {
            Rectangle().fill(color).frame(width: 4)
            Text(texto)
                .font(.subheadline)
                .foregroundColor(Marca.tinta)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.leading, 12)
                .padding(.vertical, 12)
                .padding(.trailing, 4)
            if let alReintentar = alReintentar {
                Button(Textos.hijosReintentar, action: alReintentar)
                    .font(.subheadline.weight(.semibold))
                    .frame(minWidth: 44, minHeight: 44)
            }
            if let alActivar = alActivar {
                Button("Activar", action: alActivar)
                    .font(.subheadline.weight(.semibold))
                    .frame(minWidth: 44, minHeight: 44)
            }
            if let alCerrar = alCerrar {
                Button("Cerrar", action: alCerrar)
                    .font(.subheadline.weight(.semibold))
                    .frame(minWidth: 44, minHeight: 44)
            }
        }
        .background(ZStack { Marca.superficie; color.opacity(0.10) })
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .accessibilityElement(children: .contain)
    }
}

/// Datos cortos en un renglón, separados con « · ». Si no caben van uno por renglón: partido, el punto quedaba colgado.
struct Detalles: View {
    let partes: [String]

    var body: some View {
        ViewThatFits(in: .horizontal) {
            Text(partes.joined(separator: " · ")).lineLimit(1)
            VStack(alignment: .leading, spacing: 0) {
                ForEach(Array(partes.enumerated()), id: \.offset) { _, parte in Text(parte) }
            }
        }
    }
}

/// Mientras llega la primera respuesta.
struct IndicadorDeCarga: View {
    var body: some View {
        ProgressView()
            .frame(maxWidth: .infinity)
            .padding(.top, 48)
            .accessibilityLabel("Cargando")
    }
}

/// Un cuadrito redondeado con el ícono del módulo, del color del módulo.
struct IconoDeModulo: View {
    let simbolo: String
    let modulo: Modulo
    var tamano: CGFloat = 40

    var body: some View {
        let c = modulo.color
        ZStack {
            RoundedRectangle(cornerRadius: 12).fill(c.opacity(0.14)).frame(width: tamano, height: tamano)
            Image(systemName: simbolo).font(.system(size: tamano * 0.42, weight: .semibold)).foregroundColor(c)
        }
        .accessibilityHidden(true)
    }
}

/// Una lista sin nada: qué es, y qué va a pasar aquí. Nunca una pantalla en blanco.
struct EstadoVacio: View {
    let simbolo: String
    let modulo: Modulo
    let titulo: String
    let texto: String

    var body: some View {
        VStack(spacing: 8) {
            IconoDeModulo(simbolo: simbolo, modulo: modulo, tamano: 64)
            Text(titulo).font(.headline).foregroundColor(Marca.tinta).multilineTextAlignment(.center).padding(.top, 4)
            Text(texto).font(.subheadline).foregroundColor(Marca.textoTenue).multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 32)
        .padding(.vertical, 48)
        .accessibilityElement(children: .combine)
    }
}

/// Una pantalla abierta encima de la pestaña: con flecha de regreso, sin barra de abajo. Atrás también se hace
/// deslizando desde el borde izquierdo, como en cualquier pantalla de iOS.
struct PantallaDeRuta<Contenido: View>: View {
    let titulo: String
    let alVolver: () -> Void
    private let contenido: Contenido

    init(titulo: String, alVolver: @escaping () -> Void, @ViewBuilder contenido: () -> Contenido) {
        self.titulo = titulo
        self.alVolver = alVolver
        self.contenido = contenido()
    }

    var body: some View {
        NavigationStack {
            contenido
                .background(Marca.fondo.ignoresSafeArea())
                .navigationTitle(titulo)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .navigationBarLeading) {
                        Button(action: alVolver) {
                            HStack(spacing: 4) {
                                Image(systemName: "chevron.left").font(.body.weight(.semibold))
                                Text("Volver")
                            }
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                        }
                        .accessibilityLabel("Volver")
                    }
                }
        }
        .background(Marca.fondo.ignoresSafeArea())
        .gesture(
            DragGesture(minimumDistance: 24).onEnded { gesto in
                if gesto.startLocation.x < 28 && gesto.translation.width > 90 && abs(gesto.translation.height) < 80 {
                    alVolver()
                }
            }
        )
    }
}

/// Una ficha para elegir una opción entre pocas (un hijo, un filtro, un canal). Mide 44 pt de alto. Espejo de
/// `FichaDeFiltro`: elegida es un relleno suave de la marca con tinta oscura y, si se pide, una palomita; sin elegir,
/// una orilla fina. Antes la elegida era un azul pleno que pesaba más que el botón de la pantalla.
struct FichaElegible: View {
    let texto: String
    let elegida: Bool
    var conPalomita: Bool = false
    var habilitada: Bool = true
    let alTocar: () -> Void

    var body: some View {
        Button(action: alTocar) {
            HStack(spacing: 6) {
                if conPalomita && elegida {
                    Image(systemName: "checkmark.circle.fill").font(.subheadline).accessibilityHidden(true)
                }
                Text(texto).font(.subheadline.weight(.semibold))
            }
            .foregroundColor(elegida ? Marca.sobreContenedor : Marca.textoTenue)
            .padding(.horizontal, 14)
            .frame(minHeight: 44)
            .background(elegida ? Marca.contenedor : Marca.superficie)
            .clipShape(Capsule())
            .overlay(Capsule().stroke(elegida ? Color.clear : Marca.orillaSuave, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .disabled(!habilitada)
        .accessibilityAddTraits(elegida ? .isSelected : [])
    }
}

/// Un renglón que lleva a otra pantalla: ícono del módulo, título, detalle y flecha. Mide 64 pt de alto. Espejo de
/// `FilaNavegable`.
struct FilaNavegable: View {
    let simbolo: String
    let modulo: Modulo
    let titulo: String
    var detalle: String? = nil
    let alTocar: () -> Void

    var body: some View {
        Button(action: alTocar) {
            HStack(spacing: 14) {
                IconoDeModulo(simbolo: simbolo, modulo: modulo, tamano: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text(titulo).font(.subheadline.weight(.semibold)).foregroundColor(Marca.tinta)
                    if let d = detalle { Text(d).font(.caption).foregroundColor(Marca.textoTenue) }
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundColor(Marca.textoTenue)
                    .accessibilityHidden(true)
            }
            .frame(minHeight: 64)
            .padding(.horizontal, 16)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
    }
}

/// Cuando no hay nada que mostrar porque falló la carga (sin señal, servidor caído): ícono, el mensaje y un solo
/// botón. Antes era una pantalla en blanco con una barra roja arriba. Con datos viejos a la vista se sigue usando
/// `AvisoEnLinea`. Espejo de `EstadoDeError`.
struct EstadoDeError: View {
    let texto: String
    let alReintentar: () -> Void

    var body: some View {
        VStack(spacing: 12) {
            IconoDeModulo(simbolo: "wifi.slash", modulo: .mas, tamano: 64)
            Text(texto).font(.headline).foregroundColor(Marca.tinta).multilineTextAlignment(.center).padding(.top, 4)
            Button(action: alReintentar) {
                Text(Textos.hijosReintentar).font(.body.weight(.semibold)).padding(.horizontal, 20).frame(minHeight: 48)
            }
            .foregroundColor(Marca.sobreContenedor)
            .background(Marca.contenedor)
            .clipShape(Capsule())
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 32)
        .padding(.vertical, 48)
        .accessibilityElement(children: .contain)
    }
}

/// Fichas una tras otra que saltan de renglón cuando ya no caben (el `FlowRow` de Compose). iOS 16 trae el protocolo
/// `Layout`, que es el piso de este proyecto.
struct FlujoDeFichas: Layout {
    var separacion: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        medir(ancho: proposal.width ?? .infinity, subviews: subviews).tamano
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let m = medir(ancho: bounds.width, subviews: subviews)
        for (i, punto) in m.puntos.enumerated() {
            subviews[i].place(at: CGPoint(x: bounds.minX + punto.x, y: bounds.minY + punto.y), proposal: .unspecified)
        }
    }

    private func medir(ancho: CGFloat, subviews: Subviews) -> (tamano: CGSize, puntos: [CGPoint]) {
        var puntos: [CGPoint] = []
        var x: CGFloat = 0, y: CGFloat = 0, altoDeRenglon: CGFloat = 0, maximoX: CGFloat = 0
        for sub in subviews {
            let t = sub.sizeThatFits(.unspecified)
            if x > 0 && x + t.width > ancho {
                x = 0
                y += altoDeRenglon + separacion
                altoDeRenglon = 0
            }
            puntos.append(CGPoint(x: x, y: y))
            x += t.width + separacion
            altoDeRenglon = max(altoDeRenglon, t.height)
            maximoX = max(maximoX, x - separacion)
        }
        return (CGSize(width: maximoX, height: y + altoDeRenglon), puntos)
    }
}

extension View {
    /// La confirmación de algo que no se deshace o que cambia un permiso: una hoja que sube desde abajo (el
    /// `confirmationDialog` de iOS), no una alerta al centro. Espejo de `HojaDeConfirmacion` de Android.
    func hojaDeConfirmacion(
        presentada: Binding<Bool>,
        titulo: String,
        texto: String,
        confirmar: String,
        cancelar: String,
        destructivo: Bool = false,
        alConfirmar: @escaping () -> Void
    ) -> some View {
        confirmationDialog(titulo, isPresented: presentada, titleVisibility: .visible) {
            Button(confirmar, role: destructivo ? .destructive : nil, action: alConfirmar)
            Button(cancelar, role: .cancel) {}
        } message: {
            Text(texto)
        }
    }
}

/// Las iniciales de un nombre para el círculo de la cuenta.
func inicialesDe(_ nombre: String?) -> String {
    let letras = (nombre ?? "").split(whereSeparator: { $0.isWhitespace }).prefix(2).compactMap { $0.first }
        .map { String($0).uppercased() }.joined()
    return letras.isEmpty ? "?" : letras
}
