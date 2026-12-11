import Foundation

/// Quién ha entrado hoy de los grupos del maestro, para verlo desde el teléfono (solo lectura). Espejo de
/// `dominio/PaseDeLista.kt` y de `apps/web/app/docente/_piezas/mi-jornada.ts`: mismos estados, orden y textos.
///
/// - Un retardo no es una falta.
/// - Un paso a mano (de antes del 11-12-2026, cuando la API aún lo permitía) cuenta como asistencia, nunca como
///   puntualidad.
/// - Una entrada del torniquete sin juzgar es «Sin clasificar», no «Presente».
///
/// Desde el 11-12-2026 (QuillSlate «solo accesos») el maestro ya no marca presentes a mano desde la app: la API quitó
/// `POST /asistencia/manual`. La lista solo informa.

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
}

struct JornadaDelMaestro: Equatable {
    let fecha: String
    let grupos: [GrupoDelMaestro]
    var finDeSemana: Bool = false
    /// Zona del plantel (IANA). La hora de la portada se calcula con ella, no con la del teléfono.
    var zona: String? = nil
    /// La hora de cierre de entrada más temprana de los niveles del colegio, «HH:MM». Antes de ella nadie llega tarde
    /// todavía: sin alarma. `nil` = sin configurar (la alarma se queda como estaba).
    var cierreDeEntrada: String? = nil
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
    static func lista(_ alumnos: [(id: String, nombre: String)], _ pasos: [PasoDelAlumno]) -> [AlumnoEnLista] {
        let porAlumno = Dictionary(grouping: pasos, by: { $0.alumnoId })
        return alumnos.map { a in
            AlumnoEnLista(alumnoId: a.id, nombre: a.nombre, estado: estado(porAlumno[a.id] ?? []))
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
}
