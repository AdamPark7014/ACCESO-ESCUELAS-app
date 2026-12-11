import Foundation

/// Las fechas como las dice una persona: «8 dic», «Hoy · 7:42 a.m.». Espejo de `FechasLegibles.kt`.
///
/// El servidor manda días de calendario («2026-12-08») y marcas de tiempo en UTC. Aquí se vuelven texto **en la zona
/// del colegio**, nunca en la del teléfono (`RelojEscolar`): un papá de viaje ve la hora a la que su hijo cruzó la
/// puerta, no la que marcaba su reloj. Sin `DateFormatter`, por lo mismo que `RelojEscolar`: depende del idioma del
/// aparato.
enum FechasLegibles {

    private static let mesesCortos = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    private static let utc: TimeZone = TimeZone(identifier: "UTC") ?? .gmt

    /// «8 dic». Con `hoy`, el año solo sale cuando es otro («8 dic 2025»). Lo que no se entiende se devuelve tal cual:
    /// mejor un texto feo que un día inventado.
    static func corta(_ iso: String, hoy: String? = nil) -> String {
        guard let f = MomentoEscolar.deIso(iso) else { return iso }
        let base = "\(f.dia) \(mesesCortos[f.mes - 1])"
        if let h = MomentoEscolar.deIso(hoy), h.anio != f.anio { return "\(base) \(f.anio)" }
        return base
    }

    /// «8 dic», «8 al 10 dic» (mismo mes) o «30 nov al 2 dic». Con «al» y no con una flecha: se lee igual con VoiceOver.
    static func rango(_ desde: String, _ hasta: String, hoy: String? = nil) -> String {
        guard let a = MomentoEscolar.deIso(desde), let b = MomentoEscolar.deIso(hasta) else { return "\(desde) al \(hasta)" }
        if a.anio == b.anio && a.mes == b.mes && a.dia == b.dia { return corta(desde, hoy: hoy) }
        if a.anio == b.anio && a.mes == b.mes { return "\(a.dia) al \(corta(hasta, hoy: hoy))" }
        return "\(corta(desde, hoy: hoy)) al \(corta(hasta, hoy: hoy))"
    }

    /// El día de calendario del colegio al que pertenece un instante: «2026-12-08». `nil` si la marca no se entiende.
    static func diaEscolar(_ iso: String, zona: TimeZone) -> String? {
        guard let i = RelojEscolar.instante(iso) else { return nil }
        return RelojEscolar.fechaEscolarDeHoy(zona: zona, ahora: i)
    }

    /// «Hoy · 7:42 a.m.», «Ayer · 1:05 p.m.» o «5 dic · 7:42 a.m.», en la hora del colegio.
    static func cuando(_ iso: String, zona: TimeZone, ahora: Date) -> String {
        guard let instante = RelojEscolar.instante(iso) else { return iso }
        let dia = RelojEscolar.fechaEscolarDeHoy(zona: zona, ahora: instante)
        let hoy = RelojEscolar.fechaEscolarDeHoy(zona: zona, ahora: ahora)
        let dicho: String
        switch Calendario.diferenciaEnDias(desde: dia, hasta: hoy) {
        case 0: dicho = "Hoy"
        case 1: dicho = "Ayer"
        default: dicho = corta(dia, hoy: hoy)
        }
        return "\(dicho) · \(RelojEscolar.hora(iso, zona: zona))"
    }

    /// «Hoy», «Ayer» o «5 dic» para un día de calendario del colegio.
    static func diaEnPalabras(_ fecha: String, hoy: String) -> String {
        guard MomentoEscolar.deIso(fecha) != nil else { return fecha }
        guard MomentoEscolar.deIso(hoy) != nil else { return corta(fecha) }
        switch Calendario.diferenciaEnDias(desde: fecha, hasta: hoy) {
        case 0: return "Hoy"
        case 1: return "Ayer"
        default: return corta(fecha, hoy: hoy)
        }
    }

    /// Un día de calendario como `Date` para el selector de fechas: a mediodía UTC, y el selector se dibuja con un
    /// calendario UTC (`calendarioDelSelector`), así que el día que se ve es el que se mandó, sin saltos por la zona.
    static func fechaDelSelector(_ iso: String) -> Date {
        RelojEscolar.instante("\(String(iso.prefix(10)))T12:00:00.000Z") ?? Date()
    }

    /// Lo contrario: el día que eligió el selector, «YYYY-MM-DD».
    static func isoDelSelector(_ fecha: Date) -> String {
        RelojEscolar.fechaEscolarDeHoy(zona: utc, ahora: fecha)
    }

    /// El calendario con el que se dibuja el selector.
    static var calendarioDelSelector: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = utc
        c.locale = Locale(identifier: "es_MX")
        return c
    }
}
