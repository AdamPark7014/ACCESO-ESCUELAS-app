import Foundation

/// Avisar que un hijo no vendrá. Espejo de `Ausencias.kt` y de `apps/web/app/familia/justificantes/page.tsx`.
///
/// ── Los topes los pone el servidor ──
///
/// El contrato de paridad es explícito: «De 1 a 5 días, desde ayer. Los topes los pone el servidor: no los repitas».
/// Por eso `revisar` devuelve un **aviso** y no un veredicto, y la pantalla lo enseña sin bloquear el botón salvo cuando
/// el rango está del revés —que no es un tope, es un dato imposible—. El día que la dirección amplíe el margen a diez
/// días, un cliente que validara por su cuenta seguiría negándose con un mensaje inventado.

/// Una ausencia ya avisada, tal como la devuelve `GET /justificantes`.
struct Justificante: Equatable {
    let id: String
    let alumnoId: String
    let alumno: String?
    let desde: String
    let hasta: String
    let dias: Int
    /// La etiqueta de la categoría («Enfermedad»…): lo único que sale en avisos y expediente.
    let motivo: String
    /// `ENFERMEDAD`, `CITA_MEDICA` u `OTRO`. Por omisión `OTRO`: un servidor viejo que no manda el campo no hace pasar
    /// por enfermedad un motivo que no se sabe.
    var categoria: String = Ausencias.categoriaOtro
    /// Nota libre y reservada: la leen quien revisa y la familia; nunca sale en avisos ni en la bitácora.
    var notaReservada: String? = nil
    /// Quién lo capturó. Solo quien lo registró puede quitarlo.
    let registradoPorId: String?
    let tutor: String?
    let creadoEn: String
    /// `PENDIENTE` hasta que prefectura o control escolar lo revisa; `APROBADO` o `RECHAZADO`. **Solo el aprobado
    /// vale**: uno pendiente no justifica la falta ni apaga el aviso de inasistencia. Por omisión `PENDIENTE`.
    var estado: String = "PENDIENTE"
    /// Por qué se rechazó; la familia lo lee.
    var motivoRechazo: String? = nil
    /// El comprobante (nota del médico…) si lo lleva; `nil` si no.
    var comprobante: ComprobanteDeJustificante? = nil

    var tieneComprobante: Bool { comprobante != nil }
}

/// Lo que la API cuenta del comprobante: nunca la llave del almacén ni el archivo.
struct ComprobanteDeJustificante: Equatable {
    var nombre: String = ""
    var tipo: String = ""
    var bytes: Int64 = 0
    var version: String = ""
}

enum Ausencias {

    /// Lo que el portal admite hoy. Es una **guía**, no el veredicto.
    static let diasMaximosOrientativos = 5

    /// Hasta cuántos días atrás se puede avisar desde el portal.
    static let retroactivoOrientativo = 1

    /// Lo que cabe en la nota reservada.
    static let notaMaxima = 300

    /// Las tres categorías del motivo, con el mismo orden y las mismas palabras que la web.
    static let categoriaEnfermedad = "ENFERMEDAD"
    static let categoriaCitaMedica = "CITA_MEDICA"
    static let categoriaOtro = "OTRO"
    static let categorias = [categoriaEnfermedad, categoriaCitaMedica, categoriaOtro]

    /// «Enfermedad», «Cita médica» u «Otro motivo». Una categoría desconocida se lee como «Otro motivo».
    static func etiquetaDeCategoria(_ categoria: String?) -> String {
        if categoria == categoriaEnfermedad { return "Enfermedad" }
        if categoria == categoriaCitaMedica { return "Cita médica" }
        return "Otro motivo"
    }

    /// Qué falta para avisar el motivo, dicho para una madre; `nil` si está completo. La misma regla que el servidor:
    /// categoría de la lista, y nota solo obligatoria con «Otro motivo».
    static func faltaEnElMotivo(_ categoria: String?, nota: String) -> String? {
        let limpia = nota.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let c = categoria, categorias.contains(c) else {
            return "Elige por qué faltó: enfermedad, cita médica u otro motivo."
        }
        if limpia.count > notaMaxima { return "La nota no puede pasar de \(notaMaxima) caracteres." }
        if c == categoriaOtro && limpia.isEmpty {
            return "Con «Otro motivo» cuenta en la nota qué pasó: sin ella nadie sabrá dentro de seis meses por qué faltó."
        }
        return nil
    }

    /// Cuántos días de calendario cubre el rango, contando los dos extremos. 0 si alguna fecha no se entiende.
    static func diasInclusive(_ desde: String, _ hasta: String) -> Int {
        guard let a = RelojEscolar.instante("\(desde)T12:00:00.000Z"),
              let b = RelojEscolar.instante("\(hasta)T12:00:00.000Z") else { return 0 }
        return Int((b.timeIntervalSince(a) / 86_400).rounded()) + 1
    }

    /// Qué tiene de raro el rango, dicho para una madre. `nil` = nada que decir.
    ///
    /// No decide si se manda: eso lo decide el servidor. Solo pone delante lo que es previsible, para que no haya que
    /// mandar una petición para enterarse.
    static func revisar(_ desde: String, _ hasta: String, hoy: String) -> String? {
        let dias = diasInclusive(desde, hasta)
        if dias < 1 { return "La fecha de fin es anterior a la de inicio." }
        if dias > diasMaximosOrientativos {
            return "Desde el portal se cubren hasta \(diasMaximosOrientativos) días seguidos. "
                + "Para una ausencia más larga, llama al colegio."
        }
        if let limite = MomentoEscolar.deIso(hoy)?.masDias(-retroactivoOrientativo).iso, desde < limite {
            return "Desde el portal se avisa a partir de ayer. Para una falta más antigua, llama al colegio."
        }
        return nil
    }

    /// El único caso en que la app se niega sola: un rango del revés no es un tope del colegio, es un dato que no
    /// significa nada.
    static func rangoImposible(_ desde: String, _ hasta: String) -> Bool { diasInclusive(desde, hasta) < 1 }

    /// Si este usuario puede quitar el justificante.
    ///
    /// Solo quien lo registró, y mientras el colegio no lo apruebe: uno aprobado vale en el expediente y lo quita el
    /// colegio (la API contesta 403 si la familia lo intenta). Los que capturó la dirección se ven pero no se borran
    /// desde aquí.
    static func puedeQuitar(_ j: Justificante, usuarioId: String?) -> Bool {
        guard let u = usuarioId else { return false }
        return j.registradoPorId == u && j.estado != "APROBADO"
    }

    /// Solo un justificante aprobado justifica la falta.
    static func justificaLaFalta(_ j: Justificante) -> Bool { j.estado == "APROBADO" }

    /// Lo que dice la etiqueta de la lista, en palabras de una madre.
    static func estadoLegible(_ j: Justificante) -> String {
        switch j.estado {
        case "APROBADO": return "Aprobado"
        case "RECHAZADO": return "Rechazado"
        default: return "Por revisar"
        }
    }
}
