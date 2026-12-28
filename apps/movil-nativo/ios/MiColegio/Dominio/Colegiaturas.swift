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
    var pagados: [PagoHecho]
    /// La cuota de acceso sin pagar de este hijo. Se cobra aparte: entra a otra cuenta que la colegiatura.
    var cuotas: [CuotaPorPagar] = []
    var id: String { alumnoId }
    var debeAlgo: Bool { !pendientes.isEmpty || !cuotas.isEmpty }
    var debeVencido: Bool { pendientes.contains { $0.vencido } || cuotas.contains { $0.vencido } }
}

struct CuentaDeLaFamilia: Equatable {
    let hijos: [HijoConCuenta]
    let totalHoyCentavos: Int64
    let vencidoCentavos: Int64
    /// Pasarelas conectadas por el colegio. Vacía = solo se paga en caja.
    let mediosEnLinea: [String]
    /// Con qué se paga la cuota de acceso. No son los de la colegiatura: la cobra la plataforma, no el colegio.
    var mediosDeCuota: [String] = []
}

enum Colegiaturas {

    /// Mínimo de Stripe para cobrar con tarjeta: $10.00 (el servidor lo exige igual).
    static let minimoTarjetaCentavos: Int64 = 1_000

    static func seleccionInicial(_ cuenta: CuentaDeLaFamilia) -> Set<String> {
        Set(cuenta.hijos.flatMap { h in h.pendientes.filter { $0.vencido }.map { $0.id } })
    }

    /// Primero los hijos con algo vencido (es lo que viene marcado para pagar y tiene que verse), luego los que deben algo
    /// que no vence todavía y, entre iguales, en el orden que ya traían: lo que hay que pagar va antes que un historial de «Sin pagos pendientes». Se ordena a mano porque `sorted` de Swift no es estable.
    static func conPendientesPrimero(_ hijos: [HijoConCuenta]) -> [HijoConCuenta] {
        hijos.filter { $0.debeVencido } + hijos.filter { $0.debeAlgo && !$0.debeVencido } + hijos.filter { !$0.debeAlgo }
    }

    static func totalElegido(_ cuenta: CuentaDeLaFamilia, _ elegidos: Set<String>) -> Int64 {
        cuenta.hijos.reduce(0) { suma, h in
            suma + h.pendientes.filter { elegidos.contains($0.id) }.reduce(0) { $0 + $1.totalCentavos }
        }
    }

    /// Lo elegido en palabras: «Rafael · Colegiatura noviembre 2026» si es uno, «3 cargos» si son más.
    static func queSePaga(_ cuenta: CuentaDeLaFamilia, _ elegidos: Set<String>) -> String {
        let cargos = cuenta.hijos.flatMap { h in h.pendientes.filter { elegidos.contains($0.id) }.map { (h, $0) } }
        guard cargos.count == 1, let (hijo, cargo) = cargos.first else { return "\(cargos.count) cargos" }
        return "\(PortadaDeLaFamilia.nombreDePila(hijo.nombre)) · \(cargo.descripcion)"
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
        case "STRIPE": return "tarjeta"
        case "MERCADOPAGO": return "Mercado Pago"
        default: return medio
        }
    }

    /// «2026-12-10T05:59:59Z» → «9 dic 2026», en la zona del colegio. Cortar la
    /// cadena decía un día de más (el servidor guarda el fin del día en México,
    /// que en UTC ya es el día siguiente).
    static func fechaCorta(_ iso: String, zona: TimeZone = TimeZone(identifier: "America/Mexico_City")!) -> String {
        let lector = ISO8601DateFormatter()
        lector.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let fecha = lector.date(from: iso) ?? ISO8601DateFormatter().date(from: iso)
        guard let fecha = fecha else { return String(iso.prefix(10)) }
        let f = DateFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.timeZone = zona
        f.dateFormat = "d MMM yyyy"
        return f.string(from: fecha).replacingOccurrences(of: ".", with: "")
    }

    /// Solo se abre una pasarela conocida y por https.
    static func esPasarelaValida(_ url: URL) -> Bool {
        guard url.scheme == "https", let host = url.host?.lowercased() else { return false }
        let conocidos = ["stripe.com", "mercadopago.com.mx", "mercadopago.com", "mercadolibre.com"]
        return conocidos.contains { host == $0 || host.hasSuffix("." + $0) }
    }

    /// El texto que el servidor ya redactó (`message` de Nest), o el de respaldo.
    static func mensaje(de error: Error, respaldo: String) -> String {
        // El limitador de la API contesta en inglés («Too Many Requests»): igual que Android.
        if codigo(de: error) == 429 { return Textos.demasiadasConsultas }
        guard case let .http(_, cuerpo)? = error as? ErrorApi,
              let datos = cuerpo?.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: datos) as? [String: Any]
        else { return respaldo }
        // `message` puede venir como lista (validación); un texto largo se recorta
        // en vez de cambiarse por un genérico que no ayuda a corregir.
        let crudo: String
        if let m = json["message"] as? String { crudo = m }
        else if let l = json["message"] as? [String] { crudo = l.joined(separator: ". ") }
        else { return respaldo }
        let m = crudo.trimmingCharacters(in: .whitespacesAndNewlines)
        if m.isEmpty { return respaldo }
        return m.count > 600 ? String(m.prefix(600)) + "…" : m
    }

    static func codigo(de error: Error) -> Int? {
        if case let .http(c, _)? = error as? ErrorApi { return c }
        return nil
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
