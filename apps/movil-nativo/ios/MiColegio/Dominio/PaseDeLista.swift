import Foundation

/// El pase de lista del maestro desde el teléfono. Espejo de `dominio/PaseDeLista.kt`
/// y de `apps/web/app/docente/_piezas/mi-jornada.ts`: mismos estados, orden y textos.
///
/// - Un retardo no es una falta.
/// - Un paso a mano cuenta como asistencia, nunca como puntualidad.
/// - Una entrada del torniquete sin juzgar es «Sin clasificar», no «Presente».
/// - Solo se ofrece marcar a quien no tiene entrada o el lector la descartó.

enum EstadoEnLista: Int, Equatable {
    case falta = 0, retardo, descartado, sinClasificar, sinEntrada, marcadoAMano, presente
}

struct PasoDelAlumno: Equatable {
    let alumnoId: String
    let ocurrioEn: String
    let sentido: String
    let clasificacion: String?
    let origen: String?
}

struct AlumnoEnLista: Equatable, Identifiable {
    let alumnoId: String
    let nombre: String
    let estado: EstadoEnLista
    let marcable: Bool
    /// Su ficha médica tiene una alergia grave o un padecimiento.
    var alertaMedica: Bool = false
    var id: String { alumnoId }
}

struct GrupoDelMaestro: Equatable, Identifiable {
    let grupoId: String
    let nombre: String
    let materias: [String]
    let alumnos: [AlumnoEnLista]
    var id: String { grupoId }
    var presentes: Int { alumnos.filter { $0.estado != .falta && $0.estado != .descartado }.count }
    var descartados: Int { alumnos.filter { $0.estado == .descartado }.count }
    var sinPaso: [String] { alumnos.filter { $0.marcable }.map { $0.alumnoId } }
}

struct TareaPorCalificar: Equatable, Identifiable {
    let tareaId: String
    let titulo: String
    let curso: String
    let grupo: String?
    let porCalificar: Int
    let venceEn: String?
    var id: String { tareaId }
}

struct JornadaDelMaestro: Equatable {
    let fecha: String
    let grupos: [GrupoDelMaestro]
    /// `nil` = no se pudo saber (falló la consulta), que no es «nada pendiente».
    let porCalificar: [TareaPorCalificar]?
    var finDeSemana: Bool = false
    /// Sus clases de la semana (`horario?mio=1`). `nil` si no se pudo traer: la portada no inventa una clase.
    var horario: [BloqueHorario]? = nil
    /// Zona del plantel (IANA). La hora de la portada se calcula con ella, no con la del teléfono.
    var zona: String? = nil
}

/// ¿El lector funciona? Un grupo «callado» no es lo mismo que cero presentes.
enum Lector: Equatable {
    case normal
    /// Ningún grupo tiene paso: día sin clases o lector apagado, no se distingue.
    case sinSenal
    /// Estos grupos (con alumnos) no tienen ni un paso, y el resto sí.
    case callados([String])
}

enum PaseDeLista {

    static let minimoParaSospechar = 5
    static let maxPorCalificar = 6

    static func estado(_ pasos: [PasoDelAlumno]) -> EstadoEnLista {
        if pasos.isEmpty { return .falta }
        let entradas = pasos.filter { $0.sentido == "ENTRADA" }.sorted { $0.ocurrioEn < $1.ocurrioEn }
        guard let entrada = entradas.first(where: { $0.clasificacion != "NINGUNA" }) ?? entradas.first else {
            return .sinEntrada
        }
        if (entrada.origen ?? "TORNIQUETE") != "TORNIQUETE" { return .marcadoAMano }
        switch entrada.clasificacion {
        case "RETARDO": return .retardo
        case "ENTRADA": return .presente
        case "NINGUNA": return .descartado
        default: return .sinClasificar
        }
    }

    /// Por estado (primero quien falta) y luego por nombre en español.
    static func lista(
        _ alumnos: [(id: String, nombre: String)],
        _ pasos: [PasoDelAlumno],
        conAlertaMedica: Set<String> = []
    ) -> [AlumnoEnLista] {
        let porAlumno = Dictionary(grouping: pasos, by: { $0.alumnoId })
        return alumnos.map { a in
            let e = estado(porAlumno[a.id] ?? [])
            return AlumnoEnLista(
                alumnoId: a.id, nombre: a.nombre, estado: e, marcable: e == .falta || e == .descartado,
                alertaMedica: conAlertaMedica.contains(a.id)
            )
        }.sorted { x, y in
            if x.estado != y.estado { return x.estado.rawValue < y.estado.rawValue }
            return x.nombre.localizedStandardCompare(y.nombre) == .orderedAscending
        }
    }

    static func ordenarPorNombre(_ g: [GrupoDelMaestro]) -> [GrupoDelMaestro] {
        g.sorted { $0.nombre.localizedStandardCompare($1.nombre) == .orderedAscending }
    }

    static func etiqueta(_ e: EstadoEnLista) -> String {
        switch e {
        case .falta: return "Sin registro"
        case .retardo: return "Entró tarde"
        case .descartado: return "Paso descartado"
        case .sinClasificar: return "Sin clasificar"
        case .sinEntrada: return "Solo salida"
        case .marcadoAMano: return "Entrada a mano"
        case .presente: return "Entró"
        }
    }

    static func lector(_ grupos: [GrupoDelMaestro]) -> Lector {
        let conAlumnos = grupos.filter { $0.alumnos.count >= minimoParaSospechar }
        let hablo: (GrupoDelMaestro) -> Bool = { $0.presentes > 0 || $0.descartados > 0 }
        let callados = conAlumnos.filter { !hablo($0) }
        if callados.isEmpty { return .normal }
        if !conAlumnos.contains(where: hablo) { return .sinSenal }
        return .callados(callados.map { $0.grupoId })
    }

    /// Lo más atrasado primero, como la web; las que no vencen, al final.
    static func colaPorCalificar(_ t: [TareaPorCalificar]) -> [TareaPorCalificar] {
        t.filter { $0.porCalificar > 0 }.sorted { a, b in
            switch (a.venceEn, b.venceEn) {
            case let (x?, y?): return x < y
            case (.some, .none): return true
            default: return false
            }
        }
    }

    /// El servidor exige motivo de al menos 3 letras.
    static func motivoValido(_ m: String) -> Bool { m.trimmingCharacters(in: .whitespacesAndNewlines).count >= 3 }

    static func textoResultado(creados: Int, yaTenian: Int) -> String {
        let a = creados == 1 ? "Entrada registrada a 1 alumno." : "Entrada registrada a \(creados) alumnos."
        if yaTenian == 0 { return a }
        let b = yaTenian == 1 ? "1 ya tenía paso y no se duplicó." : "\(yaTenian) ya tenían paso y no se duplicaron."
        return "\(a) \(b)"
    }
}
