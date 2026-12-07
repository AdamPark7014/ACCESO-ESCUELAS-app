import SwiftUI
import UIKit

/// Lo tardío se pinta igual en toda la app (capataz, 07-12-2026): «Atrasada», «Fuera de plazo» y «Llegó tarde» son la
/// misma pastilla ámbar con palabra, nunca solo un color, ni cápsula negra ni frase entera en ámbar.
/// El ámbar es el `tertiary` de Android: 0xFF8A5A00 en claro y 0xFFF2B632 en oscuro. Espejo: `ui/MarcaDeTarde.kt`.
struct MarcaDeTarde: View {
    let texto: String
    init(_ texto: String) { self.texto = texto }

    static let ambar = Color(UIColor { rasgos in
        rasgos.userInterfaceStyle == .dark
            ? UIColor(red: 242.0 / 255.0, green: 182.0 / 255.0, blue: 50.0 / 255.0, alpha: 1)
            : UIColor(red: 138.0 / 255.0, green: 90.0 / 255.0, blue: 0, alpha: 1)
    })

    var body: some View {
        Text(texto)
            .font(.caption.weight(.semibold))
            .foregroundColor(Self.ambar)
            .lineLimit(1)
            .fixedSize()
            .padding(.horizontal, 10).padding(.vertical, 4)
            .background(Capsule().fill(Self.ambar.opacity(0.20)).background(Capsule().fill(Color(.systemBackground))))
    }
}
