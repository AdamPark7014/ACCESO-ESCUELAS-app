import Foundation

/// El estado de cuenta de colegiaturas de la familia, por hijo.
///
/// Espejo de `dominio/Colegiaturas.kt` (Android) y de
/// `apps/web/app/colegiaturas/_piezas/familia.tsx`. La regla de negocio vive en
/// el servidor (beca, recargo, vencido, total): aquí solo se decide qué se
/// preselecciona y cuánto suma lo elegido.
///
/// - Centavos enteros (`Int64`) de punta a punta; nada pasa a `Double`.
/// - Por hijo, nunca una lista plana.
/// - Lo vencido se preselecciona; lo que no vence todavía, no.

struct CargoPorPagar: Equatable, Identifiable {
    let id: String
    let descripcion: String
    /// «AAAA-MM-DD…» tal como lo manda el servidor.
    let venceEn: String
    let moneda: String
    let baseCentavos: Int64
    let descuentoCentavos: Int64
    let recargoCentavos: Int64
    let totalCentavos: Int64
    let vencido: Bool
}

struct PagoHecho: Equatable, Identifiable {
    let id: String
    let descripcion: String
    let pagadoEn: String?
    let montoCentavos: Int64
}

struct HijoConCuenta: Equatable, Identifiable {
    let alumnoId: String
    let nombre: String
    let grupo: String?
    let pendientes: [CargoPorPagar]
    let pagados: [PagoHecho]
    var id: String { alumnoId }
}

struct CuentaDeLaFamilia: Equatable {
    let hijos: [HijoConCuenta]
    let totalHoyCentavos: Int64
    let vencidoCentavos: Int64
    /// Pasarelas conectadas por el colegio. Vacía = solo se paga en caja.
    let mediosEnLinea: [String]
}

enum Colegiaturas {

    /// Mínimo de Stripe para cobrar con tarjeta: $10.00 (el servidor lo exige igual).
    static let minimoTarjetaCentavos: Int64 = 1_000

    static func seleccionInicial(_ cuenta: CuentaDeLaFamilia) -> Set<String> {
        Set(cuenta.hijos.flatMap { h in h.pendientes.filter { $0.vencido }.map { $0.id } })
    }

    static func totalElegido(_ cuenta: CuentaDeLaFamilia, _ elegidos: Set<String>) -> Int64 {
        cuenta.hijos.reduce(0) { suma, h in
            suma + h.pendientes.filter { elegidos.contains($0.id) }.reduce(0) { $0 + $1.totalCentavos }
        }
    }

    /// Se quita lo que ya no está pendiente (se pagó en otra pestaña o en caja).
    static func depurar(_ cuenta: CuentaDeLaFamilia, _ elegidos: Set<String>) -> Set<String> {
        let vivos = Set(cuenta.hijos.flatMap { h in h.pendientes.map { $0.id } })
        return elegidos.intersection(vivos)
    }

    /// Si el medio no admite el monto, por qué; `nil` = se puede.
    static func impedimento(medio: String, totalCentavos: Int64, elegidos: Int) -> String? {
        if elegidos == 0 { return "Elige al menos un cargo." }
        if elegidos > 24 { return "Puedes pagar hasta 24 cargos a la vez." }
        if medio == "STRIPE" && totalCentavos < minimoTarjetaCentavos {
            return "Con tarjeta el mínimo es $10.00. Págalo en caja o junta otro cargo."
        }
        return nil
    }

    static func etiquetaMedio(_ medio: String) -> String {
        switch medio {
        case "STRIPE": return "Tarjeta"
        case "MERCADOPAGO": return "Mercado Pago"
        default: return medio
        }
    }

    /// `123456` → «$1,234.56». Sin coma flotante: pesos y centavos por separado.
    static func pesos(_ centavos: Int64) -> String {
        let signo = centavos < 0 ? "-" : ""
        let abs = centavos < 0 ? -centavos : centavos
        let formato = NumberFormatter()
        formato.numberStyle = .decimal
        formato.locale = Locale(identifier: "en_US")
        formato.maximumFractionDigits = 0
        let enteros = formato.string(from: NSNumber(value: abs / 100)) ?? String(abs / 100)
        let resto = String(format: "%02lld", abs % 100)
        return "\(signo)$\(enteros).\(resto)"
    }
}
