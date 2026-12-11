import Foundation

/// Lo que el maestro ve al abrir «Mi jornada»: quién de sus grupos ha entrado hoy y quién no. Puro: la fecha y la hora
/// llegan de fuera, ya en la zona del colegio. Espejo de `PortadaDelMaestro.kt`.
///
/// Desde el 11-12-2026 (QuillSlate «solo accesos») la portada ya no trae clase de ahora, calificar ni horario: la API
/// de aula, tareas y horario salió del producto.

/// Un día de calendario con su hora local, sin zona: lo que el colegio ve en la pared.
struct MomentoEscolar: Equatable {
    let anio: Int
    let mes: Int
    let dia: Int
    let hora: Int
    let minuto: Int

    init(anio: Int, mes: Int, dia: Int, hora: Int = 12, minuto: Int = 0) {
        self.anio = anio; self.mes = mes; self.dia = dia; self.hora = hora; self.minuto = minuto
    }

    /// El momento de `fecha` visto en la zona del colegio.
    init(_ fecha: Date, zona: TimeZone) {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = zona
        let c = cal.dateComponents([.year, .month, .day, .hour, .minute], from: fecha)
        self.init(anio: c.year ?? 2000, mes: c.month ?? 1, dia: c.day ?? 1, hora: c.hour ?? 0, minuto: c.minute ?? 0)
    }

    private static var calUTC: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC")!
        return c
    }

    private var fechaUTC: Date {
        MomentoEscolar.calUTC.date(from: DateComponents(year: anio, month: mes, day: dia, hour: 12)) ?? Date(timeIntervalSince1970: 0)
    }

    /// 1 = lunes … 7 = domingo.
    var diaIso: Int {
        let w = MomentoEscolar.calUTC.component(.weekday, from: fechaUTC)
        return w == 1 ? 7 : w - 1
    }

    var minutos: Int { hora * 60 + minuto }

    /// «2026-12-08».
    var iso: String { String(format: "%04d-%02d-%02d", anio, mes, dia) }

    func masDias(_ n: Int) -> MomentoEscolar {
        let d = MomentoEscolar.calUTC.date(byAdding: .day, value: n, to: fechaUTC) ?? fechaUTC
        let c = MomentoEscolar.calUTC.dateComponents([.year, .month, .day], from: d)
        return MomentoEscolar(anio: c.year ?? anio, mes: c.month ?? mes, dia: c.day ?? dia, hora: 0, minuto: 0)
    }

    /// Días de calendario de `self` a `otro` (negativo si `otro` es antes).
    func diasHasta(_ otro: MomentoEscolar) -> Int {
        MomentoEscolar.calUTC.dateComponents([.day], from: fechaUTC, to: otro.fechaUTC).day ?? 0
    }

    /// «2026-12-08…» → día de calendario; `nil` si no es fecha.
    static func deIso(_ texto: String?) -> MomentoEscolar? {
        guard let t = texto, t.count >= 10 else { return nil }
        let p = t.prefix(10).split(separator: "-").compactMap { Int($0) }
        guard p.count == 3, (1...12).contains(p[1]), (1...31).contains(p[2]) else { return nil }
        return MomentoEscolar(anio: p[0], mes: p[1], dia: p[2], hora: 0, minuto: 0)
    }
}

enum PortadaDelMaestro {
    private static let nombresDia = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
    private static let meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio",
                                "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]

    private static func mayuscula(_ s: String) -> String { s.prefix(1).uppercased() + s.dropFirst() }

    /// «07:30» o «7:30» → 450; `nil` si no se puede leer.
    private static func minutos(_ h: String) -> Int? {
        let p = h.split(separator: ":").compactMap { Int($0) }
        guard p.count == 2 else { return nil }
        return p[0] * 60 + p[1]
    }

    /// Antes de la hora de cierre de entrada del colegio todavía no se espera a nadie: ni aviso del lector ni «Sin
    /// registro» en rojo. Sin hora configurada, `false`: se queda como estaba.
    static func jornadaSinEmpezar(cierreDeEntrada: String?, ahora: MomentoEscolar) -> Bool {
        guard let cierre = cierreDeEntrada.flatMap(minutos) else { return false }
        return ahora.minutos < cierre
    }

    /// La más temprana de varias horas «HH:MM» de cierre; `nil` si no hay ninguna que se pueda leer.
    static func cierreMasTemprano(_ horas: [String]) -> String? {
        horas.compactMap { h in minutos(h).map { (h, $0) } }.min { $0.1 < $1.1 }?.0
    }

    /// «Sábado 6 de diciembre».
    static func fechaLarga(_ d: MomentoEscolar) -> String {
        "\(mayuscula(nombresDia[d.diaIso - 1])) \(d.dia) de \(meses[d.mes - 1])"
    }

    static func saludo(_ ahora: MomentoEscolar, nombre: String?, finDeSemana: Bool) -> String {
        if finDeSemana { return "Buen fin de semana" }
        let base: String
        switch ahora.hora {
        case 5...11: base = "Buenos días"
        case 12...18: base = "Buenas tardes"
        default: base = "Buenas noches"
        }
        let pila = nombre?.trimmingCharacters(in: .whitespaces).split(separator: " ").first.map(String.init)
        if let p = pila, !p.isEmpty { return "\(base), \(p)" }
        return base
    }

    /// Alumnos sin paso hoy. En fin de semana no se espera a nadie: 0.
    static func sinEntrar(_ j: JornadaDelMaestro) -> Int {
        j.finDeSemana ? 0 : j.grupos.reduce(0) { $0 + $1.alumnos.filter { $0.estado == .falta }.count }
    }

    /// Alumnos de sus grupos que ya tienen entrada hoy (cuenta lo mismo que `GrupoDelMaestro.presentes`).
    static func entraron(_ j: JornadaDelMaestro) -> Int { j.grupos.reduce(0) { $0 + $1.presentes } }

    /// Todos los alumnos activos de sus grupos.
    static func totalDeAlumnos(_ j: JornadaDelMaestro) -> Int { j.grupos.reduce(0) { $0 + $1.alumnos.count } }
}
