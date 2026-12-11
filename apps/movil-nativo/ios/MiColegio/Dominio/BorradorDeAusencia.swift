import Foundation

/// Lo que la familia va llenando para avisar que un hijo no vendrá.
///
/// Las reglas del colegio —de 1 a 5 días, desde ayer— las pone el servidor y salen como **guía**, no como candado
/// (`Ausencias.revisar`); aquí solo se decide si el botón puede apretarse y qué se manda. Espejo de
/// `BorradorDeAusencia.kt`.
struct BorradorDeAusencia: Equatable {
    var alumnoId: String?
    /// «YYYY-MM-DD», día de calendario del colegio.
    var desde: String
    var hasta: String
    /// `ENFERMEDAD`, `CITA_MEDICA` u `OTRO`; `nil` = todavía no elige.
    var categoria: String?
    var nota: String
}

enum NuevaAusencia {

    /// Un borrador de hoy a hoy. Con un solo hijo ya viene elegido.
    static func inicial(hoy: String, alumnoId: String?) -> BorradorDeAusencia {
        BorradorDeAusencia(alumnoId: alumnoId, desde: hoy, hasta: hoy, categoria: nil, nota: "")
    }

    /// Si cambia el inicio y el fin queda antes, el fin se va con él: nadie quiere un rango del revés.
    static func conDesde(_ b: BorradorDeAusencia, _ desde: String) -> BorradorDeAusencia {
        var n = b
        n.desde = desde
        if Ausencias.rangoImposible(desde, b.hasta) { n.hasta = desde }
        return n
    }

    static func conHasta(_ b: BorradorDeAusencia, _ hasta: String) -> BorradorDeAusencia {
        var n = b
        n.hasta = hasta
        if Ausencias.rangoImposible(b.desde, hasta) { n.desde = hasta }
        return n
    }

    /// Qué falta para poder avisar, dicho para una madre; `nil` = se puede mandar.
    static func falta(_ b: BorradorDeAusencia) -> String? {
        if b.alumnoId == nil { return "Elige a quién avisas." }
        if Ausencias.rangoImposible(b.desde, b.hasta) { return "La fecha de fin es anterior a la de inicio." }
        return Ausencias.faltaEnElMotivo(b.categoria, nota: b.nota)
    }

    /// Lo que el colegio permite, como orientación. No bloquea: el 400 del servidor es el veredicto.
    static func guia(_ b: BorradorDeAusencia, hoy: String) -> String? {
        Ausencias.rangoImposible(b.desde, b.hasta) ? nil : Ausencias.revisar(b.desde, b.hasta, hoy: hoy)
    }

    /// La nota que se manda: sin espacios de más, y `nil` si va vacía (solo `OTRO` la exige).
    static func notaParaEnviar(_ b: BorradorDeAusencia) -> String? {
        let n = b.nota.trimmingCharacters(in: .whitespacesAndNewlines)
        return n.isEmpty ? nil : n
    }

    /// «3 días» o «1 día».
    static func diasEnPalabras(_ b: BorradorDeAusencia) -> String {
        let n = Ausencias.diasInclusive(b.desde, b.hasta)
        return "\(n) \(n == 1 ? "día" : "días")"
    }
}
