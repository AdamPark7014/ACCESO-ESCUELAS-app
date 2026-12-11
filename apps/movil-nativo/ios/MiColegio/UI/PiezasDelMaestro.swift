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

/// Una barra de avance de la altura que se pida: la pista con el color suave y el relleno encima. Espejo del
/// `LinearProgressIndicator` de Compose (sin marca de tope ni hueco).
struct BarraDeAvance: View {
    let valor: Double
    let color: Color
    var alto: CGFloat = 6

    var body: some View {
        GeometryReader { caja in
            ZStack(alignment: .leading) {
                Capsule().fill(color.opacity(0.16))
                Capsule().fill(color).frame(width: caja.size.width * CGFloat(min(max(valor, 0), 1)))
            }
        }
        .frame(height: alto)
        .accessibilityHidden(true)
    }
}

extension View {
    /// El encabezado de las portadas del maestro y del alumno: fecha pequeña y saludo grande al centro de la barra, y
    /// las iniciales de la cuenta a la izquierda. Espejo de la `TopAppBar` de `PantallaMaestro.kt`.
    func encabezadoDePortada(fecha: String, saludo: String, nombre: String?) -> some View {
        self
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    ZStack {
                        Circle().fill(Marca.azul).frame(width: 36, height: 36)
                        Text(inicialesDe(nombre)).font(.subheadline.weight(.bold)).foregroundColor(.white)
                    }
                    .accessibilityHidden(true)
                }
                ToolbarItem(placement: .principal) {
                    VStack(spacing: 0) {
                        Text(fecha).font(.caption).foregroundColor(Marca.textoTenue)
                        Text(saludo).font(.headline).foregroundColor(Marca.tinta).lineLimit(1)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
    }
}
