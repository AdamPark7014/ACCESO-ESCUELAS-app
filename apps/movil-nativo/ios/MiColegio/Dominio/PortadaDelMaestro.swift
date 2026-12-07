import Foundation

/// Lo que el maestro ve al abrir «Mi jornada» (boceto aprobado por Adam el
/// 06-12-2026, `docs/bocetos/app-mi-jornada-maestro.png`): su clase de ahora o
/// la siguiente, cuánto le falta calificar, qué cierra en la semana, quién no
/// ha entrado y, en fin de semana, cómo viene su semana. Puro: la fecha y la
/// hora llegan de fuera, ya en la zona del colegio. Espejo de `PortadaDelMaestro.kt`.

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

struct ClaseClave: Equatable {
    let bloque: BloqueHorario
    /// Está pasando en este momento.
    let ahora: Bool
    /// Días desde hoy (0 = hoy).
    let enDias: Int
    let fecha: MomentoEscolar
}

struct DiaDeSemana: Equatable, Identifiable {
    let fecha: MomentoEscolar
    let clases: Int
    let primera: String?
    let grupos: [String]
    /// Tareas con entregas sin calificar cuyo plazo cae ese día.
    let vencen: [TareaPorCalificar]
    var id: String { fecha.iso }
}

enum PortadaDelMaestro {
    /// Igual que la web (`DIAS_DE_VENCIMIENTO`).
    static let diasDeVencimiento = 7
    static let primerasPorCalificar = 3

    private static let nombresDia = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
    private static let meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio",
                                "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]

    private static func mayuscula(_ s: String) -> String { s.prefix(1).uppercased() + s.dropFirst() }
    private static func sinCero(_ h: String) -> String { h.hasPrefix("0") ? String(h.dropFirst()) : h }

    /// «07:30» → 450; `nil` si no se puede leer.
    private static func minutos(_ h: String) -> Int? {
        let p = h.split(separator: ":").compactMap { Int($0) }
        guard p.count == 2 else { return nil }
        return p[0] * 60 + p[1]
    }

    /// La que está pasando; si no, la siguiente de hoy; si ya no quedan, la
    /// primera del siguiente día con clases (hasta una semana). `nil` sin horario.
    static func claseClave(_ bloques: [BloqueHorario], ahora: MomentoEscolar) -> ClaseClave? {
        if bloques.isEmpty { return nil }
        let t = ahora.minutos
        for d in 0...7 {
            let fecha = ahora.masDias(d)
            for b in Horario.delDia(bloques, fecha.diaIso) {
                guard let ini = minutos(b.inicio) else { continue }
                let fin = minutos(b.fin) ?? ini
                if d == 0 {
                    if t >= ini && t < fin { return ClaseClave(bloque: b, ahora: true, enDias: 0, fecha: fecha) }
                    if t < ini { return ClaseClave(bloque: b, ahora: false, enDias: 0, fecha: fecha) }
                } else {
                    return ClaseClave(bloque: b, ahora: false, enDias: d, fecha: fecha)
                }
            }
        }
        return nil
    }

    /// Antes de su primera clase de hoy todavía no se espera a nadie: ni aviso
    /// del lector ni «Sin registro» en rojo (capataz, 07-12-2026). Sin clases
    /// hoy o sin horario, `false`: se queda como estaba.
    static func jornadaSinEmpezar(_ bloques: [BloqueHorario]?, ahora: MomentoEscolar) -> Bool {
        guard let bloques,
              let primera = Horario.delDia(bloques, ahora.diaIso).compactMap({ minutos($0.inicio) }).min()
        else { return false }
        return ahora.minutos < primera
    }

    /// El pase de lista empieza por el grupo de la clase de hoy que enseña la
    /// tarjeta de arriba, no por el primero del abecedario (capataz, 07-12-2026).
    static func gruposEnOrden(_ grupos: [GrupoDelMaestro], clave: ClaseClave?) -> [GrupoDelMaestro] {
        guard let c = clave, c.enDias == 0 else { return grupos }
        return grupos.filter { $0.nombre == c.bloque.grupo } + grupos.filter { $0.nombre != c.bloque.grupo }
    }

    /// Los grupos de la bandeja «Calificar», sin repetir y en orden: los filtros de arriba.
    static func gruposDeLaCola(_ cola: [TareaPorCalificar]) -> [String] {
        Array(Set(cola.compactMap { g in g.grupo.flatMap { $0.isEmpty ? nil : $0 } })).sorted()
    }

    /// La bandeja de un solo grupo; `nil` = todos.
    static func colaDelGrupo(_ cola: [TareaPorCalificar], grupo: String?) -> [TareaPorCalificar] {
        guard let grupo else { return cola }
        return cola.filter { $0.grupo == grupo }
    }

    /// «Ahora · hasta 9:50», «Hoy · 11:00», «Mañana · 7:30», «Lunes 8 · 7:30».
    static func cuando(_ c: ClaseClave) -> String {
        let ini = sinCero(c.bloque.inicio)
        if c.ahora { return "Ahora · hasta \(sinCero(c.bloque.fin))" }
        if c.enDias == 0 { return "Hoy · \(ini)" }
        if c.enDias == 1 { return "Mañana · \(ini)" }
        return "\(mayuscula(nombresDia[c.fecha.diaIso - 1])) \(c.fecha.dia) · \(ini)"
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

    /// Entregas por calificar en total. `nil` si no se pudo saber.
    static func totalPorCalificar(_ cola: [TareaPorCalificar]?) -> Int? {
        cola.map { $0.reduce(0) { $0 + $1.porCalificar } }
    }

    /// Plazo de hoy a 7 días; lo vencido ya está arriba en «por calificar».
    static func vencenPronto(_ cola: [TareaPorCalificar]?, hoy: MomentoEscolar) -> [TareaPorCalificar]? {
        cola.map { lista in
            lista.filter { t in
                guard let d = MomentoEscolar.deIso(t.venceEn) else { return false }
                let dias = hoy.diasHasta(d)
                return dias >= 0 && dias <= diasDeVencimiento
            }
            .sorted { ($0.venceEn ?? "") < ($1.venceEn ?? "") }
        }
    }

    /// Alumnos sin paso hoy. En fin de semana no se espera a nadie: 0.
    static func sinEntrar(_ j: JornadaDelMaestro) -> Int {
        j.finDeSemana ? 0 : j.grupos.reduce(0) { $0 + $1.alumnos.filter { $0.estado == .falta }.count }
    }

    /// Cuántos entraron hoy del grupo de la clase clave (solo si es hoy).
    static func entradaDelGrupo(_ j: JornadaDelMaestro, _ c: ClaseClave) -> (presentes: Int, total: Int)? {
        if c.enDias != 0 || j.finDeSemana { return nil }
        guard let g = j.grupos.first(where: { $0.nombre == c.bloque.grupo }) else { return nil }
        return (g.presentes, g.alumnos.count)
    }

    /// La semana que empieza el siguiente lunes, día por día.
    static func proximaSemana(_ bloques: [BloqueHorario], cola: [TareaPorCalificar]?, hoy: MomentoEscolar) -> [DiaDeSemana] {
        let lunes = hoy.masDias(8 - hoy.diaIso)
        return Horario.diasVisibles(bloques).map { dia -> DiaDeSemana in
            let fecha = lunes.masDias(dia - 1)
            let delDia = Horario.delDia(bloques, dia)
            var grupos: [String] = []
            for b in delDia where !grupos.contains(b.grupo) { grupos.append(b.grupo) }
            return DiaDeSemana(
                fecha: fecha,
                clases: delDia.count,
                primera: delDia.first.map { sinCero($0.inicio) },
                grupos: grupos,
                vencen: (cola ?? []).filter { ($0.venceEn ?? "").prefix(10) == fecha.iso }
            )
        }
        .filter { $0.clases > 0 || !$0.vencen.isEmpty }
    }

    /// «4 clases · 2.° A y 2.° B».
    static func resumenDelDia(_ d: DiaDeSemana) -> String {
        let clases = d.clases == 0 ? "Sin clases" : d.clases == 1 ? "1 clase" : "\(d.clases) clases"
        if d.grupos.isEmpty { return clases }
        let grupos = d.grupos.count <= 2 ? d.grupos.joined(separator: " y ") : "\(d.grupos.count) grupos"
        return "\(clases) · \(grupos)"
    }

    /// «Lun», «Mar»…
    static func diaCorto(_ d: MomentoEscolar) -> String { mayuscula(String(nombresDia[d.diaIso - 1].prefix(3))) }

    /// «cerró ayer», «cierra hoy», «cierra el viernes», «cerró hace 5 días».
    static func plazo(_ venceEn: String?, hoy: MomentoEscolar) -> String? {
        guard let d = MomentoEscolar.deIso(venceEn) else { return nil }
        let dias = hoy.diasHasta(d)
        if dias < -1 { return "cerró hace \(-dias) días" }
        if dias == -1 { return "cerró ayer" }
        if dias == 0 { return "cierra hoy" }
        if dias == 1 { return "cierra mañana" }
        if dias < 7 { return "cierra el \(nombresDia[d.diaIso - 1])" }
        return "cierra el \(d.dia) de \(meses[d.mes - 1])"
    }
}
