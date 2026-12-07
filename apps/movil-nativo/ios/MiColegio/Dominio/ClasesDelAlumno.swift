import Foundation

/// «Mis clases» del alumno con cuenta propia. Espejo de `dominio/ClasesDelAlumno.kt`
/// y de `apps/web/app/mi-aula`. La regla (vencimiento, si se acepta, intentos)
/// es del servidor; aquí solo se decide el botón y la línea que se ve.

enum GrupoTarea: String, Equatable { case vencida = "VENCIDA", hoy = "HOY", pronto = "PRONTO", sinFecha = "SIN_FECHA" }

struct TareaQueSigue: Equatable, Identifiable {
    let tareaId: String
    let titulo: String
    let curso: String
    let venceEn: String?
    let grupo: GrupoTarea
    let seAcepta: Bool
    let aceptaHasta: String?
    let devuelta: Bool
    /// ARCHIVO, TEXTO, AMBOS o PAPEL: qué pidió el maestro.
    let tipoEntrega: String
    let enPapel: Bool
    let esCuestionario: Bool
    let minutosCuestionario: Int?
    let intentosUsados: Int
    let restantes: Int?
    /// Si está devuelta: qué pidió corregir el maestro.
    let observacion: String?
    /// La materia de la tarea: con ella la pantalla de la tarea pide instrucciones y material (`GET cursos/:id`).
    var cursoId: String? = nil
    var id: String { tareaId }
}

struct CalificacionNueva: Equatable, Identifiable {
    let tareaId: String
    let titulo: String
    let curso: String
    let calificacion: Double
    let observacion: String?
    var id: String { tareaId }
}

struct PromedioMateria: Equatable, Identifiable {
    /// El curso, no la materia: dos cursos pueden llamarse igual.
    let cursoId: String
    let curso: String
    let total: Double?
    var id: String { cursoId }
}

struct ClasesDelAlumno: Equatable {
    let pendientes: [TareaQueSigue]
    let recientes: [CalificacionNueva]
    let periodo: String?
    let promedios: [PromedioMateria]
}

enum MisClases {

    /// El botón de cada tarea, o `nil` si no hay nada que hacer en la app.
    static func accion(_ t: TareaQueSigue) -> String? {
        if t.enPapel || !t.seAcepta { return nil }
        if t.esCuestionario { return "Contestar" }
        if t.devuelta { return "Corregir" }
        return t.grupo == .vencida ? "Entregar tarde" : "Entregar"
    }

    /// La línea de debajo del título: materia, cuándo y lo que hay que saber.
    static func detalle(_ t: TareaQueSigue, fecha: (String) -> String) -> String {
        var partes = [t.curso]
        switch t.grupo {
        case .vencida:
            if t.seAcepta, let h = t.aceptaHasta { partes.append("venció; se acepta hasta el \(fecha(h))") }
            else if t.seAcepta { partes.append("venció; todavía se acepta") }
            else { partes.append("venció; ya no se acepta") }
        case .hoy: partes.append("vence hoy")
        case .pronto: if let v = t.venceEn { partes.append("vence el \(fecha(v))") }
        case .sinFecha: partes.append("sin fecha")
        }
        if t.esCuestionario {
            partes.append(t.minutosCuestionario.map { "cuestionario de \($0) min" } ?? "cuestionario")
        }
        if t.enPapel { partes.append("se entrega en clase") }
        if t.seAcepta, let r = t.restantes, t.intentosUsados > 0 {
            partes.append(r == 0 ? "último intento" : "quedan \(r + 1) intentos")
        }
        if t.devuelta { partes.append(t.seAcepta ? "devuelta para corregir" : "devuelta; ya no se acepta") }
        return partes.joined(separator: " · ")
    }

    static func pideArchivo(_ t: TareaQueSigue) -> Bool { t.tipoEntrega == "ARCHIVO" || t.tipoEntrega == "AMBOS" }
    static func pideTexto(_ t: TareaQueSigue) -> Bool { t.tipoEntrega == "TEXTO" || t.tipoEntrega == "AMBOS" }

    /// Lo mismo que exige el servidor: ARCHIVO pide archivo, TEXTO pide texto, AMBOS alguno.
    static func puedeEnviar(_ t: TareaQueSigue, archivos: Int, texto: String) -> Bool {
        let hayTexto = !texto.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        switch t.tipoEntrega {
        case "ARCHIVO": return archivos > 0
        case "TEXTO": return hayTexto
        default: return archivos > 0 || hayTexto
        }
    }

    /// Lo que acepta el servidor (por firma); se revisa antes de leer el archivo.
    static let extensiones: Set<String> = [
        "pdf", "jpg", "jpeg", "png", "webp", "heic", "heif", "gif", "mp3", "m4a", "ogg", "wav",
        "mp4", "mov", "webm", "docx", "xlsx", "pptx",
    ]
    static let textoTipos = "PDF, foto, audio, video, Word, Excel o PowerPoint"

    static func extensionAceptada(_ nombre: String) -> Bool {
        let ext = (nombre as NSString).pathExtension.lowercased()
        return extensiones.contains(ext)
    }

    /// La tarea del botón principal: la primera con algo que hacer aquí (un cuestionario no).
    static func principal(_ p: [TareaQueSigue]) -> String? {
        p.first { accion($0) != nil && !$0.esCuestionario }?.tareaId
    }

    /// Promedio general: el de las materias con nota, a un decimal.
    static func promedioGeneral(_ p: [PromedioMateria]) -> Double? {
        let con = p.compactMap { $0.total }
        if con.isEmpty { return nil }
        return (con.reduce(0, +) / Double(con.count) * 10).rounded() / 10
    }

    /// Como la web: sin decimales de más («8.75» no se redondea a «8.8»).
    static func numero(_ n: Double) -> String {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "en_US")
        f.minimumFractionDigits = 0
        f.maximumFractionDigits = 2
        f.usesGroupingSeparator = false
        return f.string(from: NSNumber(value: n)) ?? String(n)
    }
}
