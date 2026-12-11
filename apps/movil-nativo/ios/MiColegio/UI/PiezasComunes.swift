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

/// La campana de «Hoy»: cuántos avisos faltan por leer. Lleva a la pestaña de avisos.
struct CampanaDeAvisos: View {
    let sinLeer: Int
    let alTocar: () -> Void

    var body: some View {
        Button(action: alTocar) {
            ZStack(alignment: .topTrailing) {
                Image(systemName: "bell")
                    .frame(minWidth: 44, minHeight: 44)
                if sinLeer > 0 {
                    Text(AvisosDeAcceso.cuentaParaInsignia(sinLeer))
                        .font(.caption2.weight(.bold))
                        .foregroundColor(.white)
                        .padding(.horizontal, 5)
                        .frame(minWidth: 18, minHeight: 18)
                        .background(Modulo.avisos.color)
                        .clipShape(Capsule())
                        .offset(x: -2, y: 4)
                        .accessibilityHidden(true)
                }
            }
            .contentShape(Rectangle())
        }
        .accessibilityLabel(sinLeer > 0 ? "Avisos, \(sinLeer) sin leer" : "Avisos")
    }
}

/// Una ficha para elegir una opción entre pocas (un hijo, un filtro). Mide 44 pt de alto.
struct FichaElegible: View {
    let texto: String
    let elegida: Bool
    let alTocar: () -> Void

    var body: some View {
        Button(action: alTocar) {
            Text(texto)
                .font(.subheadline.weight(.semibold))
                .foregroundColor(elegida ? .white : Marca.tinta)
                .padding(.horizontal, 14)
                .frame(minHeight: 44)
                .background(elegida ? Marca.azul : Marca.superficie)
                .clipShape(Capsule())
                .overlay(Capsule().stroke(elegida ? Marca.azul : Marca.orillaSuave, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(elegida ? .isSelected : [])
    }
}

/// Las iniciales de un nombre para el círculo de la cuenta.
func inicialesDe(_ nombre: String?) -> String {
    let letras = (nombre ?? "").split(whereSeparator: { $0.isWhitespace }).prefix(2).compactMap { $0.first }
        .map { String($0).uppercased() }.joined()
    return letras.isEmpty ? "?" : letras
}
