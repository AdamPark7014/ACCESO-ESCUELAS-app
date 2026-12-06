import SwiftUI

/// La cuenta en un menú «Más», con confirmación. Espejo de `AccionesDeCuenta.kt`.
///
/// Antes «Salir» vivía suelto en la barra, a un dedo de «Actualizar»: un toque
/// de más cerraba la sesión en pleno pase de lista (capataz de apps, 04-12-2026).
///
/// «Actualizar» vive también aquí (y deslizando hacia abajo): un botón de texto en
/// la barra se veía de página web y competía con el título (capataz, 06-12-2026).
struct MenuDeCuenta: View {
    var actualizando: Bool = false
    var alActualizar: (() -> Void)? = nil
    let alSalir: () -> Void
    @State private var confirmar = false

    var body: some View {
        Menu {
            if let actualizar = alActualizar {
                Button(action: actualizar) {
                    Label(actualizando ? "Actualizando…" : "Actualizar", systemImage: "arrow.clockwise")
                }
                .disabled(actualizando)
                Divider()
            }
            Button(role: .destructive) { confirmar = true } label: {
                Label("Cerrar sesión", systemImage: "rectangle.portrait.and.arrow.right")
            }
        } label: {
            // 44 × 44 pt de área táctil (Apple HIG): el ícono solo medía 34.
            Image(systemName: "ellipsis.circle")
                .frame(minWidth: 44, minHeight: 44)
                .contentShape(Rectangle())
                .accessibilityLabel("Más opciones")
        }
        .confirmationDialog("¿Cerrar sesión?", isPresented: $confirmar, titleVisibility: .visible) {
            Button("Cerrar sesión", role: .destructive) { alSalir() }
            Button("Cancelar", role: .cancel) {}
        } message: {
            Text("Tendrás que volver a escribir tu correo y contraseña.")
        }
    }
}
