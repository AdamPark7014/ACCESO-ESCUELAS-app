import Foundation

/// «Mi boleta» del alumno con cuenta propia, en todos los niveles (decisión de Adam, tarjeta del 05-12-2026
/// 19:59 UTC). Espejo de `dominio/BoletaDelAlumno.kt`, de `packages/dominio/src/boleta-alumno.ts` y de
/// `apps/web/app/boletas/_piezas/boleta-alumno-logica.ts`: la misma regla, la misma tabla de pruebas.
///
/// La API es la autoridad de **qué** boleta recibe el alumno (la suya y solo si está publicada); esta regla solo
/// decide **cómo se le enseña**:
///
/// | Nivel y grado                         | Versión     | Cómo se ve                                                |
/// |---------------------------------------|-------------|-----------------------------------------------------------|
/// | Preescolar y primaria de 1.º a 3.º    | `.visual`   | Colores por materia, una carita por resultado, poco texto |
/// | Primaria de 4.º a 6.º                 | `.conColor` | La calificación de cada materia con el color del resultado |
/// | Secundaria, preparatoria, universidad | `.completa` | Boleta con todos los renglones, como la de la web         |
///
/// La escala es la de siempre (0 a 100, 60 aprobatoria: `Academico.aprobatoria`). La carita y el color son una
/// **lectura** de esa cifra, no otra cifra.
enum PresentacionDeBoleta: String, Equatable, CaseIterable {
    case visual = "VISUAL"
    case conColor = "CON_COLOR"
    case completa = "COMPLETA"
}

enum ResultadoDeMateria: String, Equatable, CaseIterable {
    case excelente = "EXCELENTE"
    case muyBien = "MUY_BIEN"
    case bien = "BIEN"
    case aReforzar = "A_REFORZAR"

    var etiqueta: String {
        switch self {
        case .excelente: return "Excelente"
        case .muyBien: return "Muy bien"
        case .bien: return "Bien"
        case .aReforzar: return "A reforzar"
        }
    }
}

/// Una materia de la boleta, ya con su lectura.
struct MateriaDeBoletaPropia: Equatable, Identifiable {
    let cursoId: String
    let nombre: String
    let valor: Double
    /// Lo que escribió el maestro; `nil` si no escribió nada.
    let comentario: String?
    var id: String { cursoId }
    var resultado: ResultadoDeMateria? { BoletaDelAlumno.resultado(valor) }
}

/// Una boleta publicada del alumno, con lo que hace falta para elegir su versión.
struct BoletaPropia: Equatable, Identifiable {
    let id: String
    let periodo: String
    let ciclo: String
    let publicadaEn: String?
    let alumno: String
    let nivel: String?
    let grupo: String?
    let gradoDelGrupo: Int?
    let materias: [MateriaDeBoletaPropia]

    /// La versión que le toca a quien trae esta boleta.
    var presentacion: PresentacionDeBoleta {
        BoletaDelAlumno.presentacion(nivel: nivel, grado: BoletaDelAlumno.gradoDeGrupo(grado: gradoDelGrupo, nombre: grupo))
    }
}

enum BoletaDelAlumno {

    static let umbralExcelente: Double = 90
    static let umbralMuyBien: Double = 80

    /// Último grado de primaria que lleva la versión visual simple.
    static let ultimoGradoVisual = 3

    private static let niveles: Set<String> = ["PREESCOLAR", "PRIMARIA", "SECUNDARIA", "PREPARATORIA", "UNIVERSIDAD"]

    /// ¿Abre su propia boleta? Todo nivel que se conoce; uno que no, no (la pantalla no se la ofrece).
    static func alumnoVeSuBoleta(nivel: String?) -> Bool {
        guard let nivel = nivel else { return false }
        return niveles.contains(nivel)
    }

    private static let ordinales: [String: Int] = [
        "primero": 1, "primer": 1, "segundo": 2, "tercero": 3, "tercer": 3,
        "cuarto": 4, "quinto": 5, "sexto": 6,
    ]

    /// El primer grupo capturado por `patron` al inicio de `texto`, o `nil`.
    private static func primerGrupo(_ patron: String, en texto: String) -> String? {
        guard let re = try? NSRegularExpression(pattern: patron) else { return nil }
        let todo = NSRange(texto.startIndex..., in: texto)
        guard let m = re.firstMatch(in: texto, range: todo), m.numberOfRanges > 1,
              let r = Range(m.range(at: 1), in: texto) else { return nil }
        return String(texto[r])
    }

    /// El grado de un grupo: `grado` si existe; si no (los grupos anteriores a la estructura del colegio), se lee
    /// del nombre con las convenciones que ya tiene («1o Primaria A», «Kínder 2 A», «primero A», «1°A»).
    /// Lo que no se puede leer es `nil`: no se adivina.
    static func gradoDeGrupo(grado: Int?, nombre: String?) -> Int? {
        if let g = grado, g > 0 { return g }
        let n = (nombre ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if n.isEmpty { return nil }
        if let k = primerGrupo(#"^k[ií]nder\s+(\d{1,2})\b"#, en: n), let g = Int(k) { return g }
        if let c = primerGrupo(#"^(\d{1,2})\s*(?:o|º|°|er|ro|do|to|vo|no)?(?![a-z0-9])"#, en: n), let g = Int(c) { return g }
        if let p = primerGrupo(#"^([a-záéíóú]+)\b"#, en: n) { return ordinales[p] }
        return nil
    }

    /// Qué versión le toca a un alumno. `grado` solo importa en primaria; sin él, la primaria recibe la del medio
    /// (trae la cifra y el color: la entiende uno de primero y no estorba a uno de sexto). Un nivel que no se
    /// conoce recibe la completa.
    static func presentacion(nivel: String?, grado: Int?) -> PresentacionDeBoleta {
        switch nivel {
        case "PREESCOLAR":
            return .visual
        case "PRIMARIA":
            guard let g = grado, g >= 1 else { return .conColor }
            return g <= ultimoGradoVisual ? .visual : .conColor
        default:
            return .completa
        }
    }

    /// La lectura de una calificación. `nil` si no es un número dentro de la escala (no se pinta como nada).
    static func resultado(_ valor: Double?) -> ResultadoDeMateria? {
        guard let v = valor, !v.isNaN, !v.isInfinite else { return nil }
        if v < 0 || v > 100 { return nil }
        if v >= umbralExcelente { return .excelente }
        if v >= umbralMuyBien { return .muyBien }
        if v >= Academico.aprobatoria { return .bien }
        return .aReforzar
    }

    /// Las publicadas, la más nueva primero; las que no traen fecha, al final.
    static func delMasNuevoAlMasViejo(_ boletas: [BoletaPropia]) -> [BoletaPropia] {
        boletas.sorted { a, b in
            let fa = a.publicadaEn ?? ""
            let fb = b.publicadaEn ?? ""
            if fa != fb { return fa > fb }
            if a.periodo != b.periodo { return a.periodo > b.periodo }
            // Desempate que Kotlin no necesita: su `sortedWith` es estable y el `sorted` de Swift no lo promete.
            return a.id < b.id
        }
    }

    /// La boleta que se abre: la elegida si es suya; si no, la más nueva.
    static func queSeAbre(_ boletas: [BoletaPropia], elegida: String?) -> BoletaPropia? {
        let ordenadas = delMasNuevoAlMasViejo(boletas)
        return ordenadas.first { $0.id == elegida } ?? ordenadas.first
    }

    private static func esNumero(_ v: Double) -> Bool { !v.isNaN && !v.isInfinite }

    /// El promedio de la boleta a un decimal, igual que la boleta completa; `nil` sin materias.
    static func promedio(_ b: BoletaPropia) -> Double? {
        let validas = b.materias.map { $0.valor }.filter(esNumero)
        if validas.isEmpty { return nil }
        return (validas.reduce(0, +) / Double(validas.count) * 10).rounded() / 10
    }

    /// Las materias en orden alfabético: no se pone arriba la más baja.
    static func materiasOrdenadas(_ b: BoletaPropia) -> [MateriaDeBoletaPropia] {
        b.materias
            .filter { esNumero($0.valor) }
            .sorted { x, y in
                let nx = x.nombre.lowercased()
                let ny = y.nombre.lowercased()
                if nx != ny { return nx < ny }
                return x.cursoId < y.cursoId
            }
    }

    /// La cifra como se lee en una boleta: entera si lo es, un decimal si no.
    static func cifra(_ valor: Double) -> String {
        guard valor.isFinite else { return "—" }
        if valor == valor.rounded(.down) && abs(valor) < 1e15 { return String(Int64(valor)) }
        return String(format: "%.1f", valor)
    }

    /// El primer nombre, para saludar.
    static func primerNombre(_ completo: String) -> String {
        completo.split(whereSeparator: { $0.isWhitespace }).first.map(String.init) ?? ""
    }

    /// Cómo lo lee un lector de pantalla: «Matemáticas: Excelente, 92».
    static func frase(_ m: MateriaDeBoletaPropia) -> String {
        if let r = m.resultado { return "\(m.nombre): \(r.etiqueta), \(cifra(m.valor))" }
        return "\(m.nombre): \(cifra(m.valor))"
    }

    private static func sinAcentos(_ t: String) -> String {
        t.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).lowercased()
    }

    /// Reglas en orden: la primera que casa gana (igual que `aspectoDeMateria` de la web).
    private static let tonos: [(patron: String, tono: String)] = [
        (#"educacion fisica|deporte|atletismo|gimnasia|futbol|natacion"#, "dinero"),
        (#"ingles|english|frances|aleman|idioma|lengua extranjera"#, "avisos"),
        (#"matem|aritmet|algebra|calculo|geometr|estadistica"#, "aula"),
        (#"espanol|lengua|lectura|escritura|comunicacion|literatura|redaccion|lenguaje"#, "familias"),
        (#"ciencia|biolog|fisica|quimica|natural|naturaleza|exploracion|ambiente|laboratorio"#, "asistencia"),
        (#"historia|geograf|civica|etica|ciudadan|sociales|entidad|filosofia|derecho"#, "conducta"),
        (#"musica|canto|\bcoro\b|ritmo"#, "horario"),
        (#"\barte|dibujo|plastica|artistica|danza|teatro|pintura"#, "calendario"),
        (#"computacion|tecnolog|informatica|robotica|programacion|digital"#, "panel"),
        (#"desarrollo personal|socioemocional|convivencia|valores|tutoria|vida saludable|personal y social"#, "ajustes"),
    ]

    /// Los tonos que se reparten, por el nombre, a una materia que ninguna regla reconoce.
    private static let tonosDeRepuesto = ["aula", "horario", "alumnos", "asistencia", "familias", "conducta", "avisos"]

    /// El color de una materia, como la clave de módulo del sistema de diseño (`packages/diseno/src/modulos.ts`):
    /// la misma que le toca en la web. Una que ninguna regla reconoce recibe un tono que sale de su nombre
    /// (siempre el mismo para la misma materia).
    static func tonoDeMateria(_ nombre: String) -> String {
        let limpio = sinAcentos(nombre)
        for regla in tonos where limpio.range(of: regla.patron, options: .regularExpression) != nil {
            return regla.tono
        }
        var suma: UInt64 = 0
        for c in limpio.utf16 { suma = (suma &* 31 &+ UInt64(c)) & 0xFFFF_FFFF }
        return tonosDeRepuesto[Int(suma % UInt64(tonosDeRepuesto.count))]
    }

    /// La inicial que va en el cuadro de color de una materia.
    static func inicialDeMateria(_ nombre: String) -> String {
        nombre.trimmingCharacters(in: .whitespacesAndNewlines).first(where: { $0.isLetter }).map { String($0).uppercased() } ?? "•"
    }
}
