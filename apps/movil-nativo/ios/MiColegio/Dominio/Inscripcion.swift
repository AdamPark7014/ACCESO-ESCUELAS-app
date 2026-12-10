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
        Horas.sinCero(hhmm)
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
            return "\(lista) \(Horas.rango(ini, fin))"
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

    /// ¿El motivo visible es un choque de horario? Lleva otro ícono que «lleno» o «tope»: se distingue sin color.
    static func esChoque(_ s: SeccionParaInscribir) -> Bool {
        s.rechazos.first { $0.motivo != "PRERREQUISITO" }?.motivo == "CHOQUE"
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

    /// «12 dic 2026» → «12 dic»: en el renglón de la ventana el año sobra.
    private static func diaYMes(_ iso: String) -> String {
        Colegiaturas.fechaCorta(iso).replacingOccurrences(of: #" \d{4}$"#, with: "", options: .regularExpression)
    }

    /// El estado de la inscripción en un solo renglón, arriba de todo: «Abierta hasta el 12 dic · bajas al 17 dic», o
    /// por qué todavía no (rediseño aprobado por Adam, 09-12-2026). Igual que `Inscripcion.lineaDeVentana` en Android.
    static func lineaDeVentana(_ p: ProyeccionDeInscripcion) -> String {
        p.ventanaAbierta
            ? "Abierta hasta el \(diaYMes(p.inscripcionCierra)) · bajas al \(diaYMes(p.altasBajasCierra))"
            : (p.mensajeVentana ?? "Todavía no puedes inscribirte")
    }

    /// «Cálculo I y Álgebra · 14 créditos»: lo que se lee con «Mis materias inscritas» plegado.
    static func resumenInscritas(_ p: ProyeccionDeInscripcion) -> String {
        let nombres = p.inscritas.map { $0.nombre }
        let lista = nombres.count > 1 ? nombres.dropLast().joined(separator: ", ") + " y " + nombres[nombres.count - 1] : (nombres.first ?? "")
        return "\(lista) · \(p.creditos) créditos"
    }

    /// El único botón lleno de la pantalla: la primera sección que se puede tomar, en el orden del plan. Las demás
    /// llevan botón tonal (capataz, 07-12-2026: «un solo botón lleno por pantalla»).
    static func sugerida(_ p: ProyeccionDeInscripcion) -> String? {
        for grupo in porSemestre(p.materias) {
            for m in grupo.materias {
                if let s = m.secciones.first(where: { sePuede(p, $0) }) { return s.id }
            }
        }
        return nil
    }

    /// Si la sección choca de horario, otra sección de la misma materia que sí se puede tomar; si no, nil. Se ofrece
    /// una sola vez por materia (en la primera sección que choca), para no repetir el mismo botón.
    static func alternativa(_ p: ProyeccionDeInscripcion, _ m: MateriaParaInscribir, _ s: SeccionParaInscribir) -> SeccionParaInscribir? {
        let primera = m.secciones.first { c in c.rechazos.contains { $0.motivo == "CHOQUE" } }
        guard primera?.id == s.id else { return nil }
        return m.secciones.first { $0.id != s.id && sePuede(p, $0) }
    }

    /// «Arriba está la NRC 1006 (Mar y Jue 8:00–9:30), que sí cabe en tu semana.» La alternativa siempre va arriba, con
    /// su botón (`seccionesVisibles` pone primero las que se pueden tomar): aquí solo se dice cuál es, sin otro botón.
    static func textoAlternativa(_ otra: SeccionParaInscribir) -> String {
        "Sí cabe " + (otra.nrc.map { "la NRC \($0)" } ?? otra.nombre) + " (\(horarioLegible(otra.horario)))."
    }

    /// «Deshacer» solo si volver a inscribirse se puede: inscripción abierta y sin bloqueos.
    static func sePuedeDeshacer(_ p: ProyeccionDeInscripcion?) -> Bool {
        guard let p = p else { return false }
        return p.ventanaAbierta && p.bloqueos.isEmpty
    }

    /// En una materia ya inscrita solo se enseña la sección propia: las otras dirían todas «Ya llevas esta materia». Si
    /// no, primero las que se pueden tomar (con su botón) y después las que chocan o están llenas, con su porqué.
    static func seccionesVisibles(_ p: ProyeccionDeInscripcion, _ m: MateriaParaInscribir) -> [SeccionParaInscribir] {
        let propias = m.secciones.filter { $0.inscrita }
        if !propias.isEmpty { return propias }
        // Orden estable: dentro de cada grupo se respeta el orden de la API.
        return m.secciones.filter { sePuede(p, $0) } + m.secciones.filter { !sePuede(p, $0) }
    }

    /// Antes de confirmar la baja, las cifras: créditos y costo estimado, de antes y de después. El costo nuevo resta
    /// solo los créditos de la materia al precio por crédito; la API lo vuelve a calcular al soltarla.
    static func textoBaja(_ p: ProyeccionDeInscripcion, _ m: MateriaInscrita) -> String {
        let despues = estimadoTrasBaja(p, m)
        let costo = p.precioCreditoCentavos > 0
            ? " y tu costo estimado baja de \(Colegiaturas.pesos(p.estimadoCentavos)) a \(Colegiaturas.pesos(despues))"
            : ""
        return "Pasas de \(p.creditos) a \(max(p.creditos - m.creditos, 0)) créditos\(costo). Si la sección se llena, "
            + "puede que ya no vuelvas a entrar."
    }

    /// El costo estimado tras soltar la materia: resta sus créditos al precio por crédito; la API lo recalcula.
    static func estimadoTrasBaja(_ p: ProyeccionDeInscripcion, _ m: MateriaInscrita) -> Int64 {
        max(p.estimadoCentavos - Int64(m.creditos) * p.precioCreditoCentavos, 0)
    }

    /// «Ya llevas Álgebra · 14 de 20 créditos»: cabe en un renglón del aviso (la NRC ya se ve en la tarjeta).
    static func avisoInscrita(_ materia: String, _ p: ProyeccionDeInscripcion?) -> String {
        "Ya llevas \(materia)" + (p.map { " · \(textoCreditos($0))" } ?? "")
    }

    /// «Baja de Álgebra · 8 de 20 créditos». Corto para que quepa en un renglón junto a «Deshacer» (capataz, 09-12-2026).
    static func avisoBaja(_ materia: String, _ p: ProyeccionDeInscripcion?) -> String {
        "Baja de \(materia)" + (p.map { " · \(textoCreditos($0))" } ?? "")
    }

    /// Tras «Deshacer»: «Volvió Álgebra · 14 de 20 créditos» (no suena a inscripción nueva y cabe en un renglón).
    static func avisoDeshecho(_ materia: String, _ p: ProyeccionDeInscripcion?) -> String {
        "Volvió \(materia)" + (p.map { " · \(textoCreditos($0))" } ?? "")
    }
}

/// Lo que hace falta para volver a inscribir una sección recién soltada («Deshacer»).
struct DeshacerBaja: Equatable {
    let cursoId: String
    let materia: String
    let nrc: String?
}

/// Aviso de una sola vez; tras una baja trae «Deshacer».
struct AvisoDeInscripcion: Equatable {
    let texto: String
    var deshacer: DeshacerBaja? = nil
}
