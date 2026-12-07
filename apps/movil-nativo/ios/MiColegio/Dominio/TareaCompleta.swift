import Foundation

/// La tarea a pantalla completa del alumno (boceto `docs/bocetos/app-tarea-alumno`, visto bueno de Adam por tarjeta
/// el 07-12-2026). Sale de dos rutas que ya existían: `GET cursos/:id` (instrucciones, puntos, intentos, material y
/// quién da la materia) y `GET tareas/:id/privados` (lo que el alumno y su maestro se escribieron de esa tarea).
/// Espejo de `DetalleDeTarea.kt`.
///
/// El hilo público de la tarea ya no lo leen el alumno ni la familia (decisión de Adam, 05-12-2026, d): por eso los
/// comentarios de esta pantalla son los privados con el maestro, no «de la clase».
struct DetalleDeTarea: Equatable {
    let tareaId: String
    let docente: String?
    let descripcion: String?
    let puntos: Double?
    let intentosMax: Int?
    let materiales: [MaterialDeTarea]
    var comentarios: [ComentarioDeTarea]
    /// No se pudo leer lo hablado con el maestro: la pantalla lo dice en vez de enseñar la conversación vacía.
    var comentariosFallaron: Bool = false
}

struct MaterialDeTarea: Equatable, Identifiable {
    let id: String
    let titulo: String
    /// Un enlace (se abre en el navegador) o `nil` si es un archivo subido (se baja con la sesión).
    let url: String?
    let nombreArchivo: String?
    let tipoArchivo: String?
    let bytes: Int64?
    /// `true` si el maestro lo colgó en esta tarea; `false` si es material general del curso.
    let deLaTarea: Bool
}

struct ComentarioDeTarea: Equatable, Identifiable {
    let id: String
    let autor: String
    let cuerpo: String
    let creadoEn: String
    let mio: Bool
}

enum TareaCompleta {
    static let materialesDelCurso = 3

    /// Lo que el maestro colgó en la tarea; si no colgó nada, lo más reciente del curso (no todo el programa).
    static func materialesAMostrar(_ todos: [MaterialDeTarea]) -> [MaterialDeTarea] {
        let propios = todos.filter { $0.deLaTarea }
        return propios.isEmpty ? Array(todos.prefix(materialesDelCurso)) : propios
    }

    /// Las pastillas de la cabecera: cuándo vence, cuánto vale y cuántos intentos le quedan.
    static func chips(_ t: TareaQueSigue, _ d: DetalleDeTarea?, hoy: MomentoEscolar, zona: TimeZone) -> [String] {
        var r: [String] = []
        if let c = PortadaDelAlumno.cuandoVence(t, hoy: hoy, zona: zona) {
            r.append(c.hasPrefix("venció") ? c.prefix(1).uppercased() + c.dropFirst() : "Vence \(c)")
        }
        if let p = d?.puntos { r.append("\(MisClases.numero(p)) \(p == 1 ? "punto" : "puntos")") }
        if let i = intentos(t, d) { r.append(i) }
        return r
    }

    static func intentos(_ t: TareaQueSigue, _ d: DetalleDeTarea?) -> String? {
        guard let max = d?.intentosMax else { return nil }
        let quedan = t.restantes ?? Swift.max(max - t.intentosUsados, 0)
        if max == 1 && t.intentosUsados == 0 { return "1 intento" }
        if t.intentosUsados == 0 { return "\(max) intentos" }
        if quedan == 1 { return "Te queda 1 intento" }
        return "Te quedan \(quedan) intentos"
    }

    /// El botón de la hoja dice qué se va a mandar: «Entregar 2 fotos», «Entregar 1 foto y 1 archivo»,
    /// «Entregar tu respuesta». Sin nada todavía, solo «Entregar» (y apagado).
    static func textoDelBoton(fotos: Int, archivos: Int, conTexto: Bool) -> String {
        var partes: [String] = []
        if fotos > 0 { partes.append(fotos == 1 ? "1 foto" : "\(fotos) fotos") }
        if archivos > 0 { partes.append(archivos == 1 ? "1 archivo" : "\(archivos) archivos") }
        if conTexto { partes.append(partes.isEmpty ? "tu respuesta" : "texto") }
        switch partes.count {
        case 0: return "Entregar"
        case 1: return "Entregar \(partes[0])"
        default: return "Entregar " + partes.dropLast().joined(separator: ", ") + " y " + partes.last!
        }
    }

    /// Lo que se avisa ANTES de mandar: que va tarde, corregida o como otro intento.
    static func avisoAntesDeEnviar(_ t: TareaQueSigue) -> String? {
        if t.devuelta { return "Tu maestro te la devolvió: esta entrega va con tus correcciones." }
        if t.grupo == .vencida { return "Ya venció: se entrega como tarde." }
        if t.intentosUsados > 0 {
            return "Ya la entregaste \(t.intentosUsados == 1 ? "una vez" : "\(t.intentosUsados) veces"): esto cuenta como otro intento."
        }
        return nil
    }

    /// «JA» de «Jorge Aguilar López»; el título de cortesía solo cuenta si no quedan dos palabras («Mtra. Ramírez» → «MR»).
    static func iniciales(_ nombre: String) -> String {
        let cortesia: Set<String> = ["prof.", "profa.", "mtro.", "mtra.", "dr.", "dra.", "lic.", "ing."]
        let todas = nombre.split(whereSeparator: { $0.isWhitespace }).map(String.init)
        let sinCortesia = todas.filter { !cortesia.contains($0.lowercased()) }
        let palabras = sinCortesia.count >= 2 ? sinCortesia : todas
        let r = palabras.prefix(2).compactMap { $0.first.map { String($0).uppercased() } }.joined()
        return r.isEmpty ? "?" : r
    }

    /// Un enlace (sin archivo): el cuadrito lleva el ícono del eslabón, no la palabra «LINK».
    static func esEnlace(_ m: MaterialDeTarea) -> Bool { m.url != nil && m.nombreArchivo == nil }

    /// «PDF», «JPG», «LINK»: la etiqueta del cuadrito del material.
    static func etiqueta(_ m: MaterialDeTarea) -> String {
        if m.url != nil && m.nombreArchivo == nil { return "LINK" }
        let base = m.nombreArchivo ?? m.titulo
        guard let punto = base.lastIndex(of: ".") else { return "DOC" }
        let ext = base[base.index(after: punto)...].uppercased()
        return (2...4).contains(ext.count) ? ext : "DOC"
    }
}
