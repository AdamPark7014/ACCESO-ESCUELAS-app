import Foundation

/// El pase de lista del maestro desde el teléfono. Espejo de `dominio/PaseDeLista.kt`
/// y de `apps/web/app/docente/_piezas/mi-jornada.ts`.
///
/// - Un retardo no es una falta.
/// - Un paso a mano cuenta como asistencia, nunca como puntualidad.
/// - Solo se ofrece marcar a quien no tiene entrada (o el lector la descartó).

enum EstadoEnLista: Int, Equatable { case falta = 0, descartado, sinEntrada, retardo, marcadoAMano, presente }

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
    var id: String { alumnoId }
}

struct GrupoDelMaestro: Equatable, Identifiable {
    let grupoId: String
    let nombre: String
    let materias: [String]
    let alumnos: [AlumnoEnLista]
    var id: String { grupoId }
    var presentes: Int { alumnos.filter { $0.estado != .falta && $0.estado != .descartado }.count }
}

struct TareaPorCalificar: Equatable, Identifiable {
    let tareaId: String
    let titulo: String
    let curso: String
    let grupo: String?
    let porCalificar: Int
    var id: String { tareaId }
}

struct JornadaDelMaestro: Equatable {
    let fecha: String
    let grupos: [GrupoDelMaestro]
    let porCalificar: [TareaPorCalificar]
}

enum PaseDeLista {

    static func estado(_ pasos: [PasoDelAlumno]) -> EstadoEnLista {
        if pasos.isEmpty { return .falta }
        let entradas = pasos.filter { $0.sentido == "ENTRADA" }.sorted { $0.ocurrioEn < $1.ocurrioEn }
        guard let entrada = entradas.first(where: { $0.clasificacion != "NINGUNA" }) ?? entradas.first else {
            return .sinEntrada
        }
        // El origen manda sobre la clasificación: un manual llega sin clasificar.
        if (entrada.origen ?? "TORNIQUETE") != "TORNIQUETE" { return .marcadoAMano }
        switch entrada.clasificacion {
        case "RETARDO": return .retardo
        case "NINGUNA": return .descartado
        default: return .presente
        }
    }

    /// La lista del grupo: primero quien falta, luego por nombre.
    static func lista(_ alumnos: [(id: String, nombre: String)], _ pasos: [PasoDelAlumno]) -> [AlumnoEnLista] {
        let porAlumno = Dictionary(grouping: pasos, by: { $0.alumnoId })
        return alumnos.map { a in
            let e = estado(porAlumno[a.id] ?? [])
            return AlumnoEnLista(alumnoId: a.id, nombre: a.nombre, estado: e, marcable: e == .falta || e == .descartado)
        }.sorted { ($0.estado.rawValue, $0.nombre) < ($1.estado.rawValue, $1.nombre) }
    }

    static func etiqueta(_ e: EstadoEnLista) -> String {
        switch e {
        case .falta: return "Sin paso hoy"
        case .sinEntrada: return "Solo salida"
        case .descartado: return "El lector lo descartó"
        case .retardo: return "Retardo"
        case .presente: return "Presente"
        case .marcadoAMano: return "Marcado a mano"
        }
    }

    /// El servidor exige motivo de al menos 3 letras.
    static func motivoValido(_ m: String) -> Bool { m.trimmingCharacters(in: .whitespacesAndNewlines).count >= 3 }
}
