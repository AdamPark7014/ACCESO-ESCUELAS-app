import Foundation

/// Privacidad y entrar con la cara.
///
/// Lo que sale de `GET /privacidad/aviso-vigente` y `GET|POST /familia/consentimientos` (y `…/:id/revocar`). La app no
/// guarda ninguna foto: dar de alta la cara ocurre en el equipo del torniquete. Aquí solo se firma —o se retira— el
/// permiso. Espejo de `Privacidad.kt` y de la web, `familia/_piezas/consentimientos.tsx`.
///
/// ── «Autorizado» se dice por quien pregunta ──
///
/// La lista solo trae los permisos de **este** tutor. Que no aparezca uno no quiere decir que el niño no esté
/// autorizado —otro tutor pudo firmar—, así que el texto dice «no lo has autorizado tú», nunca «no está autorizado».

/// El aviso de privacidad vigente del plantel. `GET /privacidad/aviso-vigente`; 404 = el plantel no ha publicado uno.
struct AvisoDePrivacidad: Equatable {
    let version: String
    let hash: String
    let cuerpo: String
    let publicadoEn: String?
}

/// Un permiso firmado (o retirado) por este tutor. `GET /familia/consentimientos`.
struct PermisoFirmado: Equatable {
    let id: String
    let alumnoId: String
    /// `FACIAL_BIOMETRICO`… Solo el facial importa en este producto.
    let proposito: String
    /// `OTORGADO` o `REVOCADO`.
    let estado: String
    /// El hash del aviso que se leyó al firmar.
    let avisoHash: String?
    let otorgadoEn: String?
    let revocadoEn: String?
}

/// Lo que se sabe de privacidad: el aviso vigente (o `nil`, no hay) y los permisos de este tutor.
struct PrivacidadDeLaFamilia: Equatable {
    let aviso: AvisoDePrivacidad?
    let permisos: [PermisoFirmado]
}

/// Cómo está la cara de un hijo, para este tutor.
enum EstadoDelRostro: Equatable {
    /// Firmado sobre el aviso vigente.
    case autorizado
    /// Firmado, pero sobre una versión anterior del aviso: hay que volver a firmar.
    case versionAnterior
    /// Lo firmó y lo retiró.
    case retirado
    /// Este tutor no lo ha firmado.
    case sinAutorizar
    /// Este tutor no puede firmar por él (la abuela que recoge, el tío autorizado).
    case noTeCorresponde
    /// El plantel no ha publicado su aviso de privacidad: no hay qué firmar todavía.
    case sinAviso
}

enum Privacidad {

    static let propositoRostro = "FACIAL_BIOMETRICO"
    static let otorgado = "OTORGADO"
    static let revocado = "REVOCADO"

    private static func delRostro(_ alumnoId: String, _ permisos: [PermisoFirmado]) -> [PermisoFirmado] {
        permisos.filter { $0.alumnoId == alumnoId && $0.proposito == propositoRostro }
    }

    /// `puedeConsentir`: si este tutor firmó la inscripción de ese hijo (lo dice `GET /familia/hijos`, `tutores`).
    static func estadoDelRostro(
        alumnoId: String,
        puedeConsentir: Bool,
        permisos: [PermisoFirmado],
        avisoVigenteHash: String?
    ) -> EstadoDelRostro {
        let suyos = delRostro(alumnoId, permisos)
        let otorgados = suyos.filter { $0.estado == otorgado }
        if otorgados.contains(where: { avisoVigenteHash != nil && $0.avisoHash == avisoVigenteHash }) { return .autorizado }
        if !otorgados.isEmpty { return .versionAnterior }
        // Sin permiso en pie —nunca firmado o retirado—: lo que falta es poder o aviso.
        if !puedeConsentir { return .noTeCorresponde }
        if avisoVigenteHash == nil { return .sinAviso }
        return suyos.contains(where: { $0.estado == revocado }) ? .retirado : .sinAutorizar
    }

    /// Si se ofrece «Autorizar»: no hay permiso vigente, o es de una versión vieja del aviso, y este tutor puede firmar.
    static func puedeAutorizar(_ estado: EstadoDelRostro) -> Bool {
        estado == .sinAutorizar || estado == .retirado || estado == .versionAnterior
    }

    /// Si se ofrece «Retirar»: hay algo firmado que retirar.
    static func puedeRetirar(_ estado: EstadoDelRostro) -> Bool {
        estado == .autorizado || estado == .versionAnterior
    }

    /// Todos los permisos de cara de ese hijo que siguen en pie. Retirar uno solo no basta: firmar de nuevo crea una
    /// fila nueva sin revocar las viejas, y el servidor solo apaga el permiso de cara cuando ya no queda ninguna.
    static func idsPorRetirar(alumnoId: String, permisos: [PermisoFirmado]) -> [String] {
        delRostro(alumnoId, permisos).filter { $0.estado == otorgado }.map { $0.id }
    }

    static func titulo(_ estado: EstadoDelRostro) -> String {
        switch estado {
        case .autorizado: return "Entra con la cara"
        case .versionAnterior: return "Vuelve a autorizar"
        case .retirado: return "Retiraste el permiso"
        case .sinAutorizar: return "No lo has autorizado tú"
        case .noTeCorresponde: return "No te corresponde firmar"
        case .sinAviso: return "Aún no hay aviso de privacidad"
        }
    }

    static func detalle(_ estado: EstadoDelRostro, nombre: String) -> String {
        switch estado {
        case .autorizado:
            return "Autorizaste que \(nombre) entre con la cara. Puedes retirar el permiso cuando quieras."
        case .versionAnterior:
            return "Lo autorizaste con una versión anterior del aviso de privacidad. Léelo y vuelve a autorizar."
        case .retirado:
            return "\(nombre) entra con su credencial. Puedes volver a autorizarlo cuando quieras."
        case .sinAutorizar:
            return "Si lo autorizas, \(nombre) podrá entrar con la cara. Si otro tutor ya lo firmó, no tienes que hacer nada."
        case .noTeCorresponde:
            return "Solo quien firmó la inscripción puede autorizarlo. Habla con el colegio si hace falta."
        case .sinAviso:
            return "El colegio todavía no publica su aviso de privacidad, y sin él no se puede autorizar nada."
        }
    }

    static func preguntaDeAutorizar(_ nombre: String) -> String { "¿Autorizas que \(nombre) entre con la cara?" }

    static func explicacionDeAutorizar(_ nombre: String) -> String {
        "La cara de \(nombre) se dará de alta en el equipo del torniquete. En esta app no se guarda ninguna foto suya. "
            + "Puedes retirar este permiso cuando quieras."
    }

    static func preguntaDeRetirar(_ nombre: String) -> String { "¿Retirar «Entrar con la cara»?" }

    static func explicacionDeRetirar(_ nombre: String) -> String {
        "\(nombre) dejará de poder entrar con la cara y tendrá que pasar con su credencial. "
            + "Puedes volver a autorizarlo cuando quieras."
    }

    static let notaSinFotos =
        "El colegio no guarda fotos de tus hijos en esta app. La cara se da de alta en el equipo de la puerta, y solo "
        + "si tú lo autorizas."
}
