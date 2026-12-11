import Foundation

/// Lo que la pantalla sabe de algo que se pide al servidor. Espejo de `datos/Carga.kt`.
///
/// ── Un 403 no es un error: es «esto no es para ti» ──
///
/// Cuando el colegio no le da a esta cuenta los avisos, los justificantes o los permisos, el servidor contesta 403. La
/// pantalla **no** pinta una tarjeta de «no tienes permiso»: la entrada simplemente no existe (`noDisponible`). Los
/// demás fallos —sin señal, un 500— sí se dicen, con «Reintentar», y lo que ya estaba a la vista no se borra.
struct Carga<T: Equatable>: Equatable {
    var datos: T? = nil
    var cargando: Bool = false
    /// Ya redactado para una persona.
    var error: String? = nil
    /// El servidor contestó 403: la entrada no se muestra.
    var noDisponible: Bool = false

    /// Si la entrada debe verse: todo menos un 403 conocido. Mientras llega la primera respuesta, se ve.
    var visible: Bool { !noDisponible }

    /// Se empieza a pedir: lo anterior se queda a la vista.
    func pidiendo() -> Carga<T> {
        var c = self
        c.cargando = true
        c.error = nil
        return c
    }

    /// Llegó. Borra cualquier error y cualquier «no disponible» de antes.
    func llego(_ datos: T) -> Carga<T> {
        Carga<T>(datos: datos, cargando: false, error: nil, noDisponible: false)
    }

    /// No llegó: un 403 esconde la entrada; lo demás se dice y conserva lo que había.
    func fallo(_ error: Error, respaldo: String) -> Carga<T> {
        if Colegiaturas.codigo(de: error) == 403 {
            return Carga<T>(datos: nil, cargando: false, error: nil, noDisponible: true)
        }
        var c = self
        c.cargando = false
        c.error = Fallos.de(error, respaldo: respaldo)
        return c
    }
}

/// El texto de un fallo de red, dicho para una persona. Espejo de `Fallos` de `FalloDeRed.kt`.
enum Fallos {
    static let sinSenal = "No hay conexión. Revisa tu señal e inténtalo de nuevo."

    /// Sin señal se dice; un 5xx usa el texto de respaldo (lo que el servidor escribió ahí no es para una madre); un 4xx
    /// trae el texto que el servidor ya redactó.
    static func de(_ error: Error, respaldo: String) -> String {
        if case .transporte? = error as? ErrorApi { return sinSenal }
        if let c = Colegiaturas.codigo(de: error), c >= 500 { return respaldo }
        return Colegiaturas.mensaje(de: error, respaldo: respaldo)
    }
}
