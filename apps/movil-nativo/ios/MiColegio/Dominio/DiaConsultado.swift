import Foundation

/// Un paso por la puerta, dicho para una persona.
struct PasoLegible: Equatable {
    /// «Entrada» o «Salida».
    let etiqueta: String
    /// «7:42 a.m.». `nil` cuando el paso lo registró una persona y no el torniquete: no se imprime una hora que nadie vio.
    let hora: String?
    /// «Con retardo», «Registrado por el colegio»… o `nil`.
    let nota: String?
    let esEntrada: Bool
}

/// El día de un hijo que se abre desde un aviso o desde su tarjeta: puede ser hoy o uno pasado.
///
/// `DiaDelHijo.estado` contesta «hoy»: con un día pasado «aún no entra» sería mentira, así que aquí un día que ya
/// terminó sin entrada es «sin entrada», haya o no hora de cierre configurada. Espejo de `DiaConsultado.kt`.
enum DiaConsultado {

    static func estado(
        marcajes: [MarcajeDelDia],
        cierreHhMm: String?,
        zona: TimeZone,
        fecha: String,
        ahora: Date
    ) -> EstadoDelDia {
        let hoy = RelojEscolar.fechaEscolarDeHoy(zona: zona, ahora: ahora)
        if fecha >= hoy { return DiaDelHijo.estado(marcajes: marcajes, cierreHhMm: cierreHhMm, zona: zona, ahora: ahora) }
        guard let dia = MomentoEscolar.deIso(fecha), let finDelDia = ultimoMinuto(de: dia, zona: zona) else {
            return DiaDelHijo.estado(marcajes: marcajes, cierreHhMm: cierreHhMm, zona: zona, ahora: ahora)
        }
        let e = DiaDelHijo.estado(marcajes: marcajes, cierreHhMm: cierreHhMm, zona: zona, ahora: finDelDia)
        if case .esperando = e { return .sinEntrada }
        return e
    }

    /// El último minuto de ese día, en la hora del colegio.
    private static func ultimoMinuto(de dia: MomentoEscolar, zona: TimeZone) -> Date? {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = zona
        return cal.date(from: DateComponents(year: dia.anio, month: dia.mes, day: dia.dia, hour: 23, minute: 59))
    }

    /// Los pasos de un hijo, del primero al último. Se omiten los que el motor descartó (`NINGUNA`: un intento fallido
    /// o un segundo paso comido por el anti-passback): para una madre son ruido, y mostrarlos diría «entró» donde no entró.
    static func pasos(_ marcajes: [MarcajeDelDia], alumnoId: String, zona: TimeZone) -> [PasoLegible] {
        marcajes
            .filter { $0.alumnoId == alumnoId && $0.clasificacion != "NINGUNA" }
            .enumerated()
            .sorted { a, b in
                let ta = RelojEscolar.instante(a.element.ocurrioEn)?.timeIntervalSince1970 ?? 0
                let tb = RelojEscolar.instante(b.element.ocurrioEn)?.timeIntervalSince1970 ?? 0
                return ta != tb ? ta < tb : a.offset < b.offset
            }
            .map { par in
                let m = par.element
                let deMaquina = (m.origen ?? "TORNIQUETE") == "TORNIQUETE"
                let entrada = m.sentido == "ENTRADA"
                let nota: String?
                if !deMaquina {
                    nota = "Registrado por el colegio"
                } else if entrada && m.clasificacion == "RETARDO" {
                    nota = "Con retardo"
                } else {
                    nota = nil
                }
                return PasoLegible(
                    etiqueta: entrada ? "Entrada" : "Salida",
                    hora: deMaquina ? RelojEscolar.hora(m.ocurrioEn, zona: zona) : nil,
                    nota: nota,
                    esEntrada: entrada
                )
            }
    }

    /// Cuántos días hacia atrás se deja navegar desde la pantalla del día (mismo tope que `DiaConsultado.kt`).
    static let diasAtras = 60

    /// El día vecino de uno que se está viendo: `delta` -1 es el anterior y +1 el siguiente. `nil` cuando quedaría en el
    /// futuro (no hay nada que ver mañana), más allá de `diasAtras` o si la fecha no se entiende.
    static func vecino(_ fecha: String, delta: Int, hoy: String) -> String? {
        guard let f = MomentoEscolar.deIso(fecha), let h = MomentoEscolar.deIso(hoy) else { return nil }
        let nuevo = f.masDias(delta)
        let atras = nuevo.diasHasta(h)
        if atras < 0 || atras > diasAtras { return nil }
        return nuevo.iso
    }

    /// «Sábado 6 de diciembre» de «2026-12-06»; el texto crudo si no se entiende.
    static func fechaLarga(_ fecha: String) -> String {
        guard let d = MomentoEscolar.deIso(fecha) else { return fecha }
        return PortadaDelMaestro.fechaLarga(d)
    }
}
