import Foundation

/// Quién ha entrado hoy de los grupos del maestro, para verlo desde el teléfono, y marcar presente a mano a quien el
/// lector no vio. Espejo de `dominio/PaseDeLista.kt` y de `apps/web/app/_panel/jornada-docente.ts`: mismos estados,
/// orden y textos.
///
/// - Un retardo no es una falta.
/// - Un paso a mano (el pase de lista del maestro) cuenta como asistencia, nunca como puntualidad.
/// - Una entrada del torniquete sin juzgar es «Sin clasificar», no «Presente».
///
/// El pase a mano (`POST /asistencia/manual`, vuelve el 11-12-2026): una sola escritura, con confirmación, motivo
/// obligatorio, autor y origen MANUAL; avisa a la familia de que el niño entró (nunca como falta) y no cuenta como
/// puntualidad de torniquete.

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

/// Lo que contestó el servidor al marcar presente a mano: cuántos se crearon, cuántos ya tenían paso y a cuántas
/// familias se avisó.
struct ResultadoDelPase: Equatable {
    let creados: Int
    let yaTenian: Int
    let familiasAvisadas: Int
}

enum PaseDeLista {

    static let minimoParaSospechar = 5

    /// Letras mínimas del motivo: el servidor exige 3 y la pantalla no debe ir más floja.
    static let minimoMotivo = 3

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

    /// ¿Se le ofrece «Marcar presente»? A quien no tiene ningún paso y a quien el lector descartó: ahí el sistema no
    /// sabe si vino y el maestro sí. Quien ya tiene entrada (del torniquete o a mano) no se vuelve a marcar.
    static func sePuedeMarcar(_ e: EstadoEnLista) -> Bool { e == .falta || e == .descartado }

    static func motivoValido(_ motivo: String) -> Bool {
        motivo.trimmingCharacters(in: .whitespacesAndNewlines).count >= minimoMotivo
    }

    /// Lo que se le dice al maestro cuando el servidor contestó. Honesto si no se avisó o si ya tenía registro.
    static func textoDeResultado(nombre: String, _ r: ResultadoDelPase) -> String {
        if r.creados == 0 && r.yaTenian > 0 { return "\(nombre) ya tenía registro de hoy: no se duplicó." }
        if r.creados == 0 { return "No se registró a \(nombre)." }
        if r.familiasAvisadas > 0 { return "\(nombre) quedó presente. Se avisó a su familia." }
        return "\(nombre) quedó presente."
    }
}
