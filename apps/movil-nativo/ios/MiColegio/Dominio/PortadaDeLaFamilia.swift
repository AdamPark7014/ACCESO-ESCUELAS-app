import Foundation

/// «Hoy» de la familia: arriba cuántos de sus hijos ya entraron y lo que la familia debe; luego cada hijo con su
/// entrada de hoy y los días sin registro de entrada del periodo. En fin de semana se agrega lo vencido arriba.
/// Todo sale de rutas que existen (`familia/hijos`, `asistencia`, `jornada`, `familia/acumulado`,
/// `colegiaturas/estado-de-cuenta`); aquí solo se decide qué se dice.
/// **`nil` es «no lo sé», nunca cero.** Espejo de `PortadaDeLaFamilia.kt`.
///
/// Desde el 11-12-2026 (QuillSlate «solo accesos») la portada ya no lleva promedio, tareas ni ficha médica: la API de
/// aula, calificaciones y ficha salió del producto.

/// `GET /familia/acumulado`: lo que la portada usa de él. Solo el tutor de la sesión.
struct AcumuladoDelHijo: Equatable {
    let alumnoId: String
    let periodoNombre: String
    /// Días hábiles sin registro de entrada (el torniquete, no la lista del maestro).
    let faltas: Int
    let faltasJustificadas: Int
    let retardos: Int
}

/// El tono de la pastilla de la entrada: es el semáforo de acceso, no un color de módulo.
enum TonoDeEntrada: Equatable { case permitido, retardo, denegado, neutro }

/// Lo que la familia debe, en una frase.
struct Deuda: Equatable {
    let totalCentavos: Int64
    let vencidoCentavos: Int64
    let vencidos: Int
    let masViejo: CargoPorPagar?
    let hijoDelMasViejo: String?
}

enum PortadaDeLaFamilia {
    private static let mesesCortos = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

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

    static func nombreDePila(_ nombre: String) -> String {
        nombre.split(whereSeparator: { $0.isWhitespace }).first.map(String.init) ?? nombre
    }

    /// Cuántos hijos ya entraron hoy (con o sin salida). Quien solo tiene salida no cuenta como entrado.
    static func entraron(_ estados: [EstadoDelDia]) -> Int {
        var n = 0
        for e in estados {
            if case .entro = e { n += 1 }
        }
        return n
    }

    /// «2 de 3» para la cifra de la portada.
    static func entraronDeTodos(_ entraron: Int, _ total: Int) -> String { "\(entraron) de \(total)" }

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
            // El retardo se dice con palabras: el ámbar solo no lo ve quien no distingue colores.
            let entro = puntualidad == .retardo ? "Entró tarde" : "Entró"
            if let s = salida { texto = "Salió \(s)" }
            else if let h = hora, horaObservada { texto = "\(entro) \(h)" }
            else { texto = entro }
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
            // La cuota de acceso vencida también cuenta; no tiene fecha, así que nunca es «el más viejo».
            vencidos: vencidos.count + cuenta.hijos.flatMap { $0.cuotas }.filter { $0.vencido }.count,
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

    /// «Entró todos los días» / «1 día sin entrada» / «3 días sin entrada»: el renglón compacto del fin de semana.
    static func renglonCompacto(_ a: AcumuladoDelHijo?) -> String {
        guard let d = diasSinEntrada(a) else { return "Sin datos del periodo todavía" }
        return d == 0 ? "Entró todos los días" : d == 1 ? "1 día sin entrada" : "\(d) días sin entrada"
    }
}
