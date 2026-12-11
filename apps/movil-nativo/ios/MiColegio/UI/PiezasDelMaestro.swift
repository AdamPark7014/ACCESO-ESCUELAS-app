import SwiftUI

/// Piezas compartidas de las portadas («Hoy» de la familia, «Mi jornada» del maestro, inicio del alumno). Espejo de
/// `Mosaico` en `PantallaMaestro.kt`.

/// Un número del día. Con `alTocar` abre su lista; sin él es solo un dato (nunca un botón que no lleva a nada).
struct Mosaico: View {
    let cifra: String
    let etiqueta: String
    let icono: String
    let color: Color
    var alTocar: (() -> Void)? = nil

    var body: some View {
        if let alTocar = alTocar {
            Button(action: alTocar) { contenido }
                .buttonStyle(.plain)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(cifra) \(etiqueta)")
                .accessibilityAddTraits(.isButton)
        } else {
            contenido
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(cifra) \(etiqueta)")
        }
    }

    private var contenido: some View {
        VStack(alignment: .leading, spacing: 6) {
            ZStack {
                RoundedRectangle(cornerRadius: 9).fill(color.opacity(0.14)).frame(width: 32, height: 32)
                Image(systemName: icono).font(.subheadline.weight(.semibold)).foregroundColor(color)
            }
            Text(cifra).font(.title2.weight(.bold)).monospacedDigit().foregroundColor(Marca.tinta)
            Text(etiqueta).font(.caption).foregroundColor(.secondary).multilineTextAlignment(.leading)
            Spacer(minLength: 0)
        }
        .padding(12)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(Marca.superficie)
        .cornerRadius(12)
    }
}
