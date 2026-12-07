import Foundation

/// El horario de la semana y los reportes de conducta. Puro; mismas reglas que
/// la web y que `Horario.kt`.
struct BloqueHorario: Equatable {
    let id: String
    let dia: Int
    let inicio: String
    let fin: String
    let aula: String
    let materia: String
    let grupo: String
    let docentes: [String]
    /// Para abrir el pase por clase desde el horario del maestro (Tanda 1).
    var cursoId: String = ""
}

enum Horario {
    static let dias = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]

    static func diasVisibles(_ bloques: [BloqueHorario]) -> [Int] {
        [1, 2, 3, 4, 5] + [6, 7].filter { d in bloques.contains { $0.dia == d } }
    }

    static func delDia(_ bloques: [BloqueHorario], _ dia: Int) -> [BloqueHorario] {
        bloques.filter { $0.dia == dia }.sorted { $0.inicio < $1.inicio }
    }

    static func rango(_ b: BloqueHorario) -> String {
        func sinCero(_ h: String) -> String { h.hasPrefix("0") ? String(h.dropFirst()) : h }
        return "\(sinCero(b.inicio)) a \(sinCero(b.fin))"
    }

    static func diaInicial(_ hoy: Int, _ bloques: [BloqueHorario]) -> Int {
        diasVisibles(bloques).contains(hoy) ? hoy : 1
    }

    /// Día ISO (1 = lunes) de hoy en la zona del colegio.
    static func hoyIso(zona: TimeZone = TimeZone(identifier: "America/Mexico_City") ?? .current) -> Int {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = zona
        let d = cal.component(.weekday, from: Date()) // 1 = domingo
        return d == 1 ? 7 : d - 1
    }
}

struct ReporteDelHijo: Equatable {
    let id: String
    let alumno: String
    let tipo: String
    let gravedad: String
    let ocurrioEn: String
    let descripcion: String
    let medidas: String
    let estado: String
    let cierre: String
    let enterado: Bool
}

enum Reportes {
    static func tipoLegible(_ t: String) -> String {
        switch t {
        case "CONDUCTA": return "Conducta"
        case "ACOSO": return "Acoso"
        case "DANO_MATERIAL": return "Daño material"
        case "ACADEMICA": return "Académica"
        case "SALUD": return "Salud"
        default: return "Otra"
        }
    }

    static func gravedadLegible(_ g: String) -> String {
        g == "GRAVE" ? "Grave" : g == "MODERADA" ? "Moderada" : "Leve"
    }

    static func estadoLegible(_ e: String) -> String {
        e == "CERRADA" ? "Cerrada" : e == "EN_SEGUIMIENTO" ? "En seguimiento" : "Abierta"
    }

    static func pendientes(_ rs: [ReporteDelHijo]) -> Int { rs.filter { !$0.enterado }.count }
}
