import Foundation

/// «Hoy» de la familia (boceto aprobado por Adam el 06-12-2026,
/// `docs/bocetos/app-hoy-familia.png`): arriba lo que la familia tiene que hacer,
/// luego cada hijo con promedio del periodo, tareas por entregar y días sin
/// registro de entrada, y lo siguiente que le toca. En fin de semana: lo vencido,
/// lo atrasado, la semana que viene y los hijos en renglones.
/// Todo sale de rutas que ya existen; aquí solo se decide qué se dice.
/// **`nil` es «no lo sé», nunca cero.** Espejo de `PortadaDeLaFamilia.kt`.

/// `GET /familia/acumulado`: lo que la portada usa de él. Solo el tutor de la sesión.
struct AcumuladoDelHijo: Equatable {
    let alumnoId: String
    let periodoNombre: String
    /// Días hábiles sin registro de entrada (el torniquete, no la lista del maestro).
    let faltas: Int
    let faltasJustificadas: Int
    let retardos: Int
}

/// Lo escolar de un hijo para la portada. Cada parte puede faltar sola.
struct ResumenDelHijo: Equatable {
    let clases: ClasesDelAlumno?
    let acumulado: AcumuladoDelHijo?
}

/// El tono de la pastilla de la entrada: es el semáforo de acceso, no un color de módulo.
enum TonoDeEntrada: Equatable { case permitido, retardo, denegado, neutro }

/// Algo que un hijo tiene que entregar, ya con su día.
struct Entregable: Equatable, Identifiable {
    let alumnoId: String
    let hijo: String
    let tarea: TareaQueSigue
    /// El día de su plazo en la zona del colegio; `nil` si no tiene fecha.
    let dia: MomentoEscolar?
    var id: String { alumnoId + "|" + tarea.tareaId }
}

/// Lo que la familia debe, en una frase.
struct Deuda: Equatable {
    let totalCentavos: Int64
    let vencidoCentavos: Int64
    let vencidos: Int
    let masViejo: CargoPorPagar?
    let hijoDelMasViejo: String?
}

enum PortadaDeLaFamilia {
    /// «Esta semana»: de hoy a siete días, como la web.
    static let diasDeLaSemana = 7

    private static let nombresDia = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
    private static let mesesCortos = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    private static func mayuscula(_ s: String) -> String { s.prefix(1).uppercased() + s.dropFirst() }

    /// «2026-12-10T05:59:00Z» → el día en la zona del colegio; «2026-12-10» → ese día.
    static func diaEnZona(_ iso: String?, zona: TimeZone) -> MomentoEscolar? {
        guard let iso = iso, iso.count >= 10 else { return nil }
        if iso.count > 10, iso[iso.index(iso.startIndex, offsetBy: 10)] == "T" {
            let f = ISO8601DateFormatter()
            f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            let g = ISO8601DateFormatter()
            g.formatOptions = [.withInternetDateTime]
            guard let fecha = f.date(from: iso) ?? g.date(from: iso) else { return nil }
            let m = MomentoEscolar(fecha, zona: zona)
            return MomentoEscolar(anio: m.anio, mes: m.mes, dia: m.dia, hora: 0, minuto: 0)
        }
        return MomentoEscolar.deIso(iso)
    }

    /// La media de las materias que ya tienen promedio, con un decimal. `nil` si no hay ninguna.
    static func promedio(_ c: ClasesDelAlumno?) -> Double? {
        let notas = (c?.promedios ?? []).compactMap { $0.total }
        if notas.isEmpty { return nil }
        return (notas.reduce(0, +) / Double(notas.count) * 10).rounded() / 10
    }

    /// «86.7» / «90».
    static func numero(_ n: Double) -> String {
        n.truncatingRemainder(dividingBy: 1) == 0 ? String(Int(n)) : String(format: "%.1f", locale: Locale(identifier: "en_US"), n)
    }

    /// Lo atrasado que aún se acepta, lo de hoy y lo de los próximos días.
    static func porEntregar(_ c: ClasesDelAlumno?) -> [TareaQueSigue]? {
        c?.pendientes.filter {
            switch $0.grupo {
            case .vencida: return $0.seAcepta
            case .hoy, .pronto: return true
            case .sinFecha: return false
            }
        }
    }

    static func nombreDePila(_ nombre: String) -> String {
        nombre.split(whereSeparator: { $0.isWhitespace }).first.map(String.init) ?? nombre
    }

    /// Todo lo de todos los hijos, lo más urgente primero.
    static func entregables(_ hijos: [HijoConSuDia], _ resumen: [String: ResumenDelHijo], zona: TimeZone) -> [Entregable] {
        hijos.flatMap { h in
            (porEntregar(resumen[h.alumnoId]?.clases) ?? []).map {
                Entregable(alumnoId: h.alumnoId, hijo: nombreDePila(h.nombre), tarea: $0, dia: diaEnZona($0.venceEn, zona: zona))
            }
        }
        .enumerated()
        .sorted { a, b in
            let da = a.element.dia?.iso ?? "9999", db = b.element.dia?.iso ?? "9999"
            if da != db { return da < db }
            if a.element.hijo != b.element.hijo { return a.element.hijo < b.element.hijo }
            return a.offset < b.offset
        }
        .map { $0.element }
    }

    /// Cuántas tareas por entregar hay entre todos; `nil` si no se supo de ningún hijo.
    static func totalPorEntregar(_ hijos: [HijoConSuDia], _ resumen: [String: ResumenDelHijo]?) -> Int? {
        guard let resumen = resumen else { return nil }
        let sabidos = hijos.compactMap { porEntregar(resumen[$0.alumnoId]?.clases) }
        return sabidos.isEmpty ? nil : sabidos.reduce(0) { $0 + $1.count }
    }

    /// El título sin la materia repetida: «Exploración del mundo: actividad 1» → «Actividad 1».
    static func tituloSinMateria(_ titulo: String, curso: String) -> String {
        let prefijo = curso + ":"
        guard titulo.lowercased().hasPrefix(prefijo.lowercased()) else { return titulo }
        let resto = titulo.dropFirst(prefijo.count).trimmingCharacters(in: .whitespaces)
        return resto.isEmpty ? titulo : mayuscula(resto)
    }

    /// («Jueves», «Maqueta · Ciencias»). `nil` si no hay nada que entregar.
    static func loSiguiente(_ c: ClasesDelAlumno?, hoy: MomentoEscolar, zona: TimeZone) -> (cuando: String, que: String)? {
        guard let t = porEntregar(c)?.first else { return nil }
        let dia = diaEnZona(t.venceEn, zona: zona)
        let cuando: String
        if t.grupo == .vencida { cuando = "Atrasada" }
        else if let d = dia { cuando = cuandoEs(d, hoy: hoy) }
        else { cuando = "Pendiente" }
        return (cuando, "\(tituloSinMateria(t.titulo, curso: t.curso)) · \(t.curso)")
    }

    /// «Hoy», «Mañana», «Jueves», «Martes 15».
    static func cuandoEs(_ dia: MomentoEscolar, hoy: MomentoEscolar) -> String {
        let n = hoy.diasHasta(dia)
        if n < 0 { return "Atrasada" }
        if n == 0 { return "Hoy" }
        if n == 1 { return "Mañana" }
        let nombre = mayuscula(nombresDia[dia.diaIso - 1])
        return n < 7 ? nombre : "\(nombre) \(dia.dia)"
    }

    /// «Lun», «Mar»…
    static func diaCorto(_ d: MomentoEscolar) -> String { mayuscula(String(nombresDia[d.diaIso - 1].prefix(3))) }

    /// «3 dic».
    static func fechaCorta(_ d: MomentoEscolar) -> String { "\(d.dia) \(mesesCortos[d.mes - 1])" }

    /// La pastilla de la entrada de hoy. Solo el torniquete (decisión de Adam, 06-12-2026).
    static func pastilla(_ e: EstadoDelDia) -> (texto: String, tono: TonoDeEntrada)? {
        switch e {
        case .finDeSemana: return nil
        case .esperando: return ("Aún no entra", .neutro)
        case .sinEntrada: return ("Sin entrada", .denegado)
        case let .soloSalida(hora): return (hora.map { "Salió \($0)" } ?? "Salió", .neutro)
        case let .entro(hora, puntualidad, horaObservada, salida):
            let texto: String
            if let s = salida { texto = "Salió \(s)" }
            else if let h = hora, horaObservada { texto = "Entró \(h)" }
            else { texto = "Entró" }
            switch puntualidad {
            case .puntual: return (texto, .permitido)
            case .retardo: return (texto, .retardo)
            case .sinJuzgar: return (texto, .neutro)
            }
        }
    }

    /// Mientras no entra y el colegio tiene hora de cierre, a qué hora es su entrada (boceto aprobado de «Hoy»).
    /// Sin hora configurada, `nil`: no se inventa.
    static func lineaDeEntrada(_ e: EstadoDelDia) -> String? {
        if case let .esperando(cierraALas) = e, let h = cierraALas { return "Su entrada es a las \(h)" }
        return nil
    }

    /// Lo que la familia debe hoy. `nil` si la cuenta no ha llegado.
    static func deuda(_ cuenta: CuentaDeLaFamilia?) -> Deuda? {
        guard let cuenta = cuenta else { return nil }
        let vencidos = cuenta.hijos.flatMap { h in h.pendientes.filter { $0.vencido }.map { (h, $0) } }
        let viejo = vencidos.min { $0.1.venceEn < $1.1.venceEn }
        return Deuda(
            totalCentavos: cuenta.totalHoyCentavos,
            vencidoCentavos: cuenta.vencidoCentavos,
            vencidos: vencidos.count,
            masViejo: viejo?.1,
            hijoDelMasViejo: viejo.map { nombreDePila($0.0.nombre) }
        )
    }

    /// «$9,760» sin centavos si son cero (el monto exacto está en Pagos).
    static func pesosCortos(_ centavos: Int64) -> String {
        let completo = Colegiaturas.pesos(centavos)
        return completo.hasSuffix(".00") ? String(completo.dropLast(3)) : completo
    }

    static func textoDeuda(_ d: Deuda) -> String {
        if d.totalCentavos <= 0 { return "Estás al día" }
        if d.vencidos == 1 { return "por pagar · 1 vencido" }
        if d.vencidos > 1 { return "por pagar · \(d.vencidos) vencidos" }
        return "por pagar"
    }

    static func diasSinEntrada(_ a: AcumuladoDelHijo?) -> Int? { a?.faltas }

    /// «Promedio 86.5 · 2 tareas · 1 día sin entrada».
    static func renglonCompacto(_ r: ResumenDelHijo?) -> String {
        var partes: [String] = []
        if let p = promedio(r?.clases) { partes.append("Promedio \(numero(p))") }
        if let n = porEntregar(r?.clases)?.count {
            partes.append(n == 0 ? "sin tareas pendientes" : n == 1 ? "1 tarea" : "\(n) tareas")
        }
        if let d = diasSinEntrada(r?.acumulado) {
            partes.append(d == 0 ? "entró todos los días" : d == 1 ? "1 día sin entrada" : "\(d) días sin entrada")
        }
        return partes.isEmpty ? "Toca para ver sus tareas y calificaciones" : partes.joined(separator: " · ")
    }
}
