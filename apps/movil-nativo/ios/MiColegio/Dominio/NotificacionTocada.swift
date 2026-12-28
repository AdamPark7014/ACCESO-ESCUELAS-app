import Foundation

/// Lo que se decide de una notificación sin tocar el sistema. Espejo de `destinoDeNotificacion` en `ModeloPortal.kt`.
enum NotificacionTocada {
    /// El dato que manda el servidor con cada notificación (`cargaApns` en `push-apns.ts`).
    static let claveDelTipo = "tipo"

    static func tipo(_ carga: [AnyHashable: Any]) -> String? {
        carga[claveDelTipo] as? String
    }

    /// «Pagos» si habla de dinero; lo demás está en la lista de avisos.
    static func abrePagos(_ tipo: String) -> Bool { tipo == "COBRO" }

    /// Apple da el identificador del teléfono en bytes; el servidor lo espera en hexadecimal.
    static func enHexadecimal(_ identificador: Data) -> String {
        identificador.map { String(format: "%02x", $0) }.joined()
    }
}
