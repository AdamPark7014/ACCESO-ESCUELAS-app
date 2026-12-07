import Foundation

/// El pase por clase del maestro con «pase en un toque» (Tanda 1, boceto aprobado
/// por Adam el 07-12-2026: `docs/bocetos/tanda1-pase-y-avisos.png`).
///
/// Espejo de `apps/web/app/horario/_piezas/pase-con-puerta.ts` y de `PaseDeClase.kt`:
/// mismas reglas y mismos textos. La puerta solo sugiere; nada se guarda hasta que el
/// maestro toca «Guardar pase». Es distinto del pase del día por torniquete
/// (`PaseDeLista.swift`): este es por materia (`/cursos/:id/pase/:fecha`).

enum EstadoClase: String, CaseIterable, Equatable {
    case presente = "PRESENTE"
    case retardo = "RETARDO"
    case falta = "FALTA"
    case justificada = "JUSTIFICADA"

    var corto: String {
        switch self {
        case .presente: return "P"
        case .retardo: return "R"
        case .falta: return "F"
        case .justificada: return "J"
        }
    }

    var legible: String {
        switch self {
        case .presente: return "Presente"
        case .retardo: return "Retardo"
        case .falta: return "Falta"
        case .justificada: return "Justificada"
        }
    }

    /// Los que se tocan en la fila, como en el boceto. Una justificada guardada se respeta.
    static let enLaFila: [EstadoClase] = [.presente, .retardo, .falta]

    static func de(_ s: String?) -> EstadoClase? { s.flatMap { EstadoClase(rawValue: $0) } }
}

/// Lo que dijo el torniquete de un alumno hoy (`dominio/puerta-y-clase.ts` de la API).
enum EstadoEnPuerta: String, Equatable {
    case dentro = "DENTRO"
    case salio = "SALIO"
    case sinEntrada = "SIN_ENTRADA"
    case incierto = "INCIERTO"

    static func de(_ s: String?) -> EstadoEnPuerta? { s.flatMap { EstadoEnPuerta(rawValue: $0) } }
}

struct AlumnoDelPaseDeClase: Equatable, Identifiable {
    let id: String
    let nombre: String
    /// Lo ya guardado; `nil` = este pase no se ha tomado para él.
    var estado: EstadoClase?
    var puerta: EstadoEnPuerta? = nil
    var horaEntrada: String? = nil
    var horaSalida: String? = nil
    /// Lo que propone la puerta (solo presente o falta); nunca se guarda solo.
    var sugerido: EstadoClase? = nil
}

struct PaseDeClase: Equatable {
    let cursoId: String
    let curso: String
    let fecha: String
    let enHorario: Bool
    let tomado: Bool
    /// Solo hoy y si alguien del grupo pasó el torniquete. Sin puerta, la pantalla no sugiere nada.
    let conPuerta: Bool
    let alumnos: [AlumnoDelPaseDeClase]
}

struct ResumenDePuerta: Equatable {
    let dentro: Int
    let sinEntrada: Int
    let salio: Int
    let inciertos: Int
}

struct SeccionDelPase: Equatable {
    let titulo: String?
    let alumnos: [AlumnoDelPaseDeClase]
}

typealias MarcasDelPase = [String: EstadoClase?]

enum PaseConPuerta {
    /// Todos arrancan presentes; lo ya guardado se respeta.
    static func marcasIniciales(_ alumnos: [AlumnoDelPaseDeClase]) -> MarcasDelPase {
        var m = MarcasDelPase()
        for a in alumnos { m[a.id] = .some(a.estado ?? .presente) }
        return m
    }

    static func resumen(_ alumnos: [AlumnoDelPaseDeClase]) -> ResumenDePuerta {
        ResumenDePuerta(
            dentro: alumnos.filter { $0.puerta == .dentro }.count,
            sinEntrada: alumnos.filter { $0.puerta == .sinEntrada }.count,
            salio: alumnos.filter { $0.puerta == .salio }.count,
            inciertos: alumnos.filter { $0.puerta == .incierto }.count
        )
    }

    private static func peso(_ p: EstadoEnPuerta) -> Int {
        switch p {
        case .sinEntrada: return 0
        case .salio: return 1
        case .incierto: return 2
        case .dentro: return 3
        }
    }

    /// Quienes el maestro debe mirar (todo lo que no es «dentro»): sin entrada primero, luego quien salió.
    static func porRevisar(_ alumnos: [AlumnoDelPaseDeClase]) -> (revisa: [AlumnoDelPaseDeClase], dentro: [AlumnoDelPaseDeClase]) {
        // Orden estable: `sorted` de Swift no lo garantiza, así que se desempata con la posición original.
        let revisa = alumnos.enumerated()
            .filter { $0.element.puerta != nil && $0.element.puerta != .dentro }
            .sorted { (peso($0.element.puerta!), $0.offset) < (peso($1.element.puerta!), $1.offset) }
            .map { $0.element }
        return (revisa, alumnos.filter { $0.puerta == .dentro })
    }

    /// Con puerta: «Revisa estos N» arriba y «Dentro del plantel · N» abajo. Sin puerta, una sola lista sin título.
    static func secciones(_ pase: PaseDeClase) -> [SeccionDelPase] {
        guard pase.conPuerta else {
            return pase.alumnos.isEmpty ? [] : [SeccionDelPase(titulo: nil, alumnos: pase.alumnos)]
        }
        let (revisa, dentro) = porRevisar(pase.alumnos)
        let sinPuerta = pase.alumnos.filter { $0.puerta == nil }
        return [
            SeccionDelPase(titulo: revisa.isEmpty ? nil : (revisa.count == 1 ? "Revisa a 1" : "Revisa estos \(revisa.count)"), alumnos: revisa),
            SeccionDelPase(titulo: dentro.isEmpty ? nil : "Dentro del plantel · \(dentro.count)", alumnos: dentro),
            SeccionDelPase(titulo: nil, alumnos: sinPuerta),
        ].filter { !$0.alumnos.isEmpty }
    }

    /// «Todos presentes menos N»: dentro → presente, sin entrada → falta, y quien salió
    /// (o no se sabe) queda sin marcar para que decida el maestro. Lo ya guardado no se pisa.
    static func aplicarPuerta(_ alumnos: [AlumnoDelPaseDeClase], _ marcas: MarcasDelPase) -> MarcasDelPase {
        var out = marcas
        for a in alumnos where a.estado == nil {
            if let s = a.sugerido {
                out[a.id] = .some(s)
            } else if a.puerta == .salio || a.puerta == .incierto {
                out[a.id] = .some(nil)
            }
        }
        return out
    }

    /// La marca de un alumno; `nil` = sin decidir.
    static func marca(_ marcas: MarcasDelPase, _ id: String) -> EstadoClase? { marcas[id] ?? nil }

    /// Cuántos quedan sin decidir; «Guardar pase» espera a que sean 0.
    static func sinDecidir(_ alumnos: [AlumnoDelPaseDeClase], _ marcas: MarcasDelPase) -> Int {
        alumnos.filter { marca(marcas, $0.id) == nil }.count
    }

    /// Texto bajo el nombre: «entró 7:18», «sin entrada hoy», «salió 9:40 · decide tú».
    static func detalle(_ a: AlumnoDelPaseDeClase) -> String? {
        switch a.puerta {
        case .dentro: return a.horaEntrada.map { "entró \(sinCero($0))" } ?? "dentro del plantel"
        case .sinEntrada: return "sin entrada hoy"
        case .salio: return a.horaSalida.map { "salió \(sinCero($0)) · decide tú" } ?? "salió · decide tú"
        case .incierto: return "la puerta no lo deja claro · decide tú"
        case nil: return nil
        }
    }

    /// El botón dice cuántos quedan en falta.
    static func textoBoton(_ r: ResumenDePuerta) -> String {
        r.sinEntrada == 0 ? "Todos presentes" : "Todos presentes menos \(r.sinEntrada)"
    }

    /// La ayuda bajo el botón, con las mismas palabras que la web.
    static func ayuda(_ r: ResumenDePuerta) -> String {
        (r.sinEntrada > 0
            ? "Marca falta a quienes no pasaron la puerta. Puedes cambiar a cualquiera antes de guardar."
            : "Puedes cambiar a cualquiera antes de guardar.")
            + (r.salio + r.inciertos > 0 ? " Quien salió queda sin marcar: decides tú." : "")
    }

    /// «Falta decidir N» mientras alguien esté sin marcar; si no, «Guardar pase».
    static func textoGuardar(_ faltan: Int, guardando: Bool) -> String {
        if guardando { return "Guardando…" }
        return faltan > 0 ? "Falta decidir \(faltan)" : "Guardar pase"
    }

    /// «2 faltas · 1 retardo».
    static func cuenta(_ marcas: [EstadoClase?]) -> String {
        let f = marcas.filter { $0 == .falta }.count
        let r = marcas.filter { $0 == .retardo }.count
        return "\(f) \(f == 1 ? "falta" : "faltas") · \(r) \(r == 1 ? "retardo" : "retardos")"
    }

    /// El aviso tras guardar, como en la web.
    static func avisoGuardado(_ guardado: [AlumnoDelPaseDeClase]) -> String {
        let faltas = guardado.filter { $0.estado == .falta }.count
        return faltas == 0 ? "Pase guardado: todos presentes." : "Pase guardado: \(faltas) \(faltas == 1 ? "falta" : "faltas")."
    }

    /// Lo que va al `PUT`: un estado por alumno (nadie sin decidir llega aquí).
    static func marcasParaGuardar(_ alumnos: [AlumnoDelPaseDeClase], _ marcas: MarcasDelPase) -> [(String, EstadoClase)] {
        alumnos.map { ($0.id, marca(marcas, $0.id) ?? .presente) }
    }

    /// Iniciales del avatar: «Diego Ramírez» → «DR».
    static func iniciales(_ nombre: String) -> String {
        nombre.split(whereSeparator: { $0.isWhitespace }).prefix(2).compactMap { $0.first.map { String($0).uppercased() } }.joined()
    }

    /// La fecha de hoy en la zona del colegio, como la pide la API («2026-12-07»).
    static func fechaDeHoy(_ ahora: Date = Date(), zona: TimeZone = TimeZone(identifier: "America/Mexico_City") ?? .current) -> String {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = zona
        let c = cal.dateComponents([.year, .month, .day], from: ahora)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    /// «07:18» → «7:18», como en el boceto.
    private static func sinCero(_ hora: String) -> String {
        if hora.count >= 3, hora.hasPrefix("0"), hora[hora.index(hora.startIndex, offsetBy: 2)] == ":" {
            return String(hora.dropFirst())
        }
        return hora
    }
}
