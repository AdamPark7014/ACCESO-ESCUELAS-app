import Foundation

/// La inscripción en línea del universitario (bloque 5), espejo de `dominio/Inscripcion.kt`. La API decide todo
/// (cita, cupo, choque, prerrequisitos, tope de créditos, bloqueos) y lo manda ya calculado en
/// `GET /mi-aula/inscripcion`; aquí solo se escribe igual que en la web y en Android, sin recalcular reglas.
struct BloqueDeSeccion: Equatable { let dia: Int; let inicio: String; let fin: String }

struct RechazoDeSeccion: Equatable { let motivo: String; let mensaje: String }

struct SeccionParaInscribir: Equatable {
    let id: String
    let nrc: String?
    let nombre: String
    let docente: String?
    let creditos: Int
    let lugares: Int?
    let horario: [BloqueDeSeccion]
    let inscrita: Bool
    let rechazos: [RechazoDeSeccion]
}

struct PrerrequisitoDeMateria: Equatable { let nombre: String; let acreditada: Bool }

struct MateriaParaInscribir: Equatable {
    let materiaId: String
    let nombre: String
    let clave: String?
    let semestre: Int
    let creditos: Int
    let obligatoria: Bool
    let acreditada: Bool
    let prerrequisitos: [PrerrequisitoDeMateria]
    let secciones: [SeccionParaInscribir]
}

struct MateriaInscrita: Equatable {
    let cursoId: String
    let nombre: String
    let nrc: String?
    let creditos: Int
    let docente: String?
    let horario: [BloqueDeSeccion]
}

struct BloqueoDeInscripcion: Equatable { let descripcion: String; let automatico: Bool }

struct ProyeccionDeInscripcion: Equatable {
    let periodo: String
    let inscripcionCierra: String
    let altasBajasCierra: String
    let creditosMax: Int
    let plan: String?
    let citaAbre: String?
    let ventanaAbierta: Bool
    let mensajeVentana: String?
    let bajasAbiertas: Bool
    let bloqueos: [BloqueoDeInscripcion]
    let inscritas: [MateriaInscrita]
    let creditos: Int
    let precioCreditoCentavos: Int64
    let estimadoCentavos: Int64
    let materias: [MateriaParaInscribir]
}

struct SemestreDeInscripcion: Equatable, Identifiable {
    let semestre: Int
    let materias: [MateriaParaInscribir]
    var id: Int { semestre }
}

/// Lo que contesta la API: un periodo abierto, o el porqué de no haberlo.
enum MiInscripcion: Equatable {
    case conPeriodo(ProyeccionDeInscripcion)
    case sinPeriodo(String)
}

enum Inscripcion {
    private static let dias = ["", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]

    /// «08:05» → «8:05». 24 h sin cero inicial, como los horarios de la web.
    static func horaSinCero(_ hhmm: String) -> String {
        hhmm.count == 5 && hhmm.hasPrefix("0") ? String(hhmm.dropFirst()) : hhmm
    }

    /// «Lun y Mié 8:00–9:30 · Vie 10:00–11:00». Agrupa los días que comparten horas.
    static func horarioLegible(_ bloques: [BloqueDeSeccion]) -> String {
        if bloques.isEmpty { return "Sin horario" }
        var orden: [String] = []
        var porHoras: [String: (String, String, [Int])] = [:]
        for b in bloques {
            let k = b.inicio + "|" + b.fin
            if porHoras[k] == nil { orden.append(k); porHoras[k] = (b.inicio, b.fin, []) }
            porHoras[k]!.2.append(b.dia)
        }
        return orden.map { k in
            let (ini, fin, ds) = porHoras[k]!
            let nombres = Array(Set(ds)).sorted().map { $0 >= 1 && $0 < dias.count ? dias[$0] : "Día \($0)" }
            let lista = nombres.count > 1 ? nombres.dropLast().joined(separator: ", ") + " y " + nombres.last! : nombres[0]
            return "\(lista) \(horaSinCero(ini))–\(horaSinCero(fin))"
        }.joined(separator: " · ")
    }

    /// «quedan 12 lugares», «queda 1 lugar», «sin lugares» o «cupo abierto».
    static func lugares(_ n: Int?) -> String {
        guard let n = n else { return "cupo abierto" }
        if n <= 0 { return "sin lugares" }
        return n == 1 ? "queda 1 lugar" : "quedan \(n) lugares"
    }

    /// Lo que impide inscribir la sección, o nil si se puede. El servidor lo vuelve a revisar al pulsar.
    static func motivo(_ s: SeccionParaInscribir) -> String? { s.rechazos.first?.mensaje }

    /// El prerrequisito ya se dice una vez en la materia: en cada sección solo los demás motivos.
    static func motivoVisible(_ s: SeccionParaInscribir) -> String? {
        s.rechazos.first { $0.motivo != "PRERREQUISITO" }?.mensaje
    }

    /// Se ofrece «Inscribirme» solo sin bloqueo, con la ventana abierta y sin ningún motivo en contra.
    static func sePuede(_ p: ProyeccionDeInscripcion, _ s: SeccionParaInscribir) -> Bool {
        p.ventanaAbierta && p.bloqueos.isEmpty && !s.inscrita && motivo(s) == nil
    }

    static func faltan(_ m: MateriaParaInscribir) -> [String] {
        m.prerrequisitos.filter { !$0.acreditada }.map { $0.nombre }
    }

    /// Por semestre, en orden. Las materias ya acreditadas no ocupan lugar.
    static func porSemestre(_ materias: [MateriaParaInscribir]) -> [SemestreDeInscripcion] {
        let grupos = Dictionary(grouping: materias.filter { !$0.acreditada }, by: { $0.semestre })
        return grupos.keys.sorted().map { SemestreDeInscripcion(semestre: $0, materias: grupos[$0]!) }
    }

    /// La fila del horario que lleva a la inscripción: título y una línea de estado.
    static func resumen(_ p: ProyeccionDeInscripcion) -> (String, String) {
        let estado: String
        if !p.bloqueos.isEmpty {
            estado = p.bloqueos.count == 1 ? "Tienes un bloqueo" : "Tienes \(p.bloqueos.count) bloqueos"
        } else if p.ventanaAbierta {
            estado = "Abierta · llevas \(p.creditos) de \(p.creditosMax) créditos"
        } else {
            estado = p.mensajeVentana ?? "Todavía no puedes inscribirte"
        }
        return ("Inscripción · \(p.periodo)", estado)
    }

    static func textoCreditos(_ p: ProyeccionDeInscripcion) -> String { "\(p.creditos) de \(p.creditosMax) créditos" }

    /// «Quedaste en Álgebra (NRC 1004). Tu costo de inscripción va en $7,600.00.»
    static func avisoInscrita(_ materia: String, nrc: String?, totalCentavos: Int64?) -> String {
        "Quedaste en \(materia)\(nrc.map { " (NRC \($0))" } ?? "")."
            + (totalCentavos.map { " Tu costo de inscripción va en \(Colegiaturas.pesos($0))." } ?? "")
    }

    static func avisoBaja(_ materia: String) -> String { "Diste de baja \(materia). Tu costo se ajusta solo." }
}
