import Foundation

/// «Mis calificaciones» del alumno con cuenta propia (A-03). Espejo de
/// `dominio/MisCalificaciones.kt` y de `apps/web/app/mi-aula/calificaciones`
/// (`_piezas/calificaciones.ts`).
///
/// Cada tarea del periodo con lo que el maestro YA publicó y el promedio al día
/// de cada materia. La cuenta es del servidor (la misma del libro del maestro y
/// de «Mis clases»): aquí no se recalcula nada. La nota y el comentario en
/// borrador no salen de la API, así que esta pantalla no los puede enseñar.
///
/// Es el promedio **en vivo**, no la calificación de la boleta: la boleta la
/// captura el maestro por periodo y puede ser otra cifra (A-08).

enum EstadoDeTarea: String, Equatable, CaseIterable {
    case calificada = "CALIFICADA"
    case porCalificar = "POR_CALIFICAR"
    case devuelta = "DEVUELTA"
    case exenta = "EXENTA"
    case sinEntregar = "SIN_ENTREGAR"
    case conProrroga = "CON_PRORROGA"
    case pendiente = "PENDIENTE"

    /// Un estado que esta versión de la app no conoce se trata como pendiente, sin tumbar la pantalla.
    static func de(_ clave: String) -> EstadoDeTarea { EstadoDeTarea(rawValue: clave) ?? .pendiente }
}

struct TareaConNota: Equatable, Identifiable {
    let tareaId: String
    let titulo: String
    let categoria: String?
    let venceEn: String?
    let puntos: Double?
    let estado: EstadoDeTarea
    /// Solo la publicada; nunca el borrador.
    let calificacion: Double?
    let observacion: String?
    var id: String { tareaId }
}

struct MateriaConNotas: Equatable, Identifiable {
    /// El curso, no la materia: dos cursos pueden llamarse igual.
    let cursoId: String
    let curso: String
    /// Promedio en vivo de la materia; `nil` = todavía no hay nada que contar.
    let total: Double?
    let tareas: [TareaConNota]
    var id: String { cursoId }
}

struct MisCalificaciones: Equatable {
    let periodo: String?
    let materias: [MateriaConNotas]
}

enum Notas {
    /// Cómo se llama cada estado en el chip. Los mismos textos que la web.
    static func etiqueta(_ e: EstadoDeTarea) -> String {
        switch e {
        case .calificada: return "Calificada"
        case .porCalificar: return "Entregada · por calificar"
        case .devuelta: return "Devuelta para corregir"
        case .exenta: return "Exenta"
        case .sinEntregar: return "Sin entregar · cuenta 0"
        case .conProrroga: return "Con prórroga"
        case .pendiente: return "Pendiente"
        }
    }

    /// ¿Pide atención? (devuelta o sin entregar): el texto va en tono de aviso.
    static func pideAtencion(_ e: EstadoDeTarea) -> Bool { e == .devuelta || e == .sinEntregar }

    /// El promedio de las materias que ya tienen nota, a un decimal; `nil` si ninguna. Igual que «Mis clases».
    static func promedioGeneral(_ materias: [MateriaConNotas]) -> Double? {
        let con = materias.compactMap { $0.total }
        if con.isEmpty { return nil }
        return (con.reduce(0, +) / Double(con.count) * 10).rounded() / 10
    }

    /// Cuántas tareas hay en cada estado, de todas las materias.
    static func contar(_ materias: [MateriaConNotas]) -> [EstadoDeTarea: Int] {
        var cuenta: [EstadoDeTarea: Int] = [:]
        for e in EstadoDeTarea.allCases { cuenta[e] = 0 }
        for m in materias { for t in m.tareas { cuenta[t.estado, default: 0] += 1 } }
        return cuenta
    }

    /// Lo que aún espera la calificación del maestro: entregadas y devueltas.
    static func porCalificar(_ c: [EstadoDeTarea: Int]) -> Int {
        (c[.porCalificar] ?? 0) + (c[.devuelta] ?? 0)
    }
}

/// A dónde lleva un aviso: lo de tareas, a «Clases»; lo de calificaciones, a «Notas»; la boleta, a «Notas» con la
/// boleta abierta (la abre todo nivel desde el 05-12-2026).
enum DestinoDeAviso: Equatable { case clases, notas, boleta }

/// «Mis avisos» del alumno: los de SU cuenta (tarea nueva, calificación, comentario, boleta), no los de la
/// familia. Es la misma fila que ve el tutor (`AvisoDelPortal`), así que se reutiliza.
enum MisAvisos {
    static func sinLeer(_ avisos: [AvisoDelPortal]) -> Int { avisos.filter { $0.leidaEn == nil }.count }

    /// Los sin leer antes que los leídos y, dentro de cada grupo, los más nuevos arriba.
    static func ordenados(_ avisos: [AvisoDelPortal]) -> [AvisoDelPortal] {
        avisos.sorted { a, b in
            let leidoA = a.leidaEn != nil
            let leidoB = b.leidaEn != nil
            if leidoA != leidoB { return !leidoA }
            return a.creadoEn > b.creadoEn
        }
    }

    /// El aviso `id` queda leído en `ahora`; los demás no cambian. Uno ya leído conserva su hora.
    static func marcado(_ a: AvisoDelPortal, id: String, en ahora: String) -> AvisoDelPortal {
        guard a.id == id, a.leidaEn == nil else { return a }
        var leido = a
        leido.leidaEn = ahora
        return leido
    }

    static func destino(_ a: AvisoDelPortal) -> DestinoDeAviso? {
        switch a.destinoTipo {
        case "TAREA": return .clases
        case "CALIFICACION": return .notas
        case "BOLETA": return .boleta
        default: return nil
        }
    }
}
