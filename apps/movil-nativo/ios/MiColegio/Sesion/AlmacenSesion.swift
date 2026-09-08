import Foundation
import Security

/// Lo que se guarda de quien entró. Nada de esto es dato de un menor.
///
/// Espejo de `data class Sesion` de `datos/AlmacenSesion.kt`.
struct Sesion: Codable, Equatable {
    let token: String
    let usuarioId: String
    let correo: String
    let nombre: String
    let rol: String
    let tenantId: String?
    let tutorId: String?
}

/// El contrato de dónde vive la sesión.
///
/// En Android `ModeloPortal` recibe la clase concreta `AlmacenSesion` y basta,
/// porque `EncryptedSharedPreferences` funciona en una prueba de unidad con
/// Robolectric. Aquí **hace falta el protocolo**: el llavero de iOS exige que
/// el proceso tenga un grupo de acceso, y un paquete de pruebas sin aplicación
/// anfitriona recibe `errSecMissingEntitlement` en cada escritura. Sin esta
/// interfaz, probar el modelo de estado obligaría a un llavero de verdad.
///
/// Es una diferencia de plataforma legítima, no un adorno de arquitectura.
protocol AlmacenDeSesion: AnyObject {
    func guardar(_ sesion: Sesion)
    func leer() -> Sesion?
    /// El token vigente, o `nil`. Es lo que lee el cliente HTTP en **cada**
    /// petición; ver `ClienteApi`.
    func token() -> String?
    func borrar()
}

/// La sesión en el teléfono, en el llavero del sistema.
///
/// ── Equivalencia con Android ──
///
/// | Android | iOS |
/// |---|---|
/// | `EncryptedSharedPreferences` + `MasterKey` del Keystore | `kSecClassGenericPassword` en el llavero |
/// | degradación a texto plano si el Keystore del fabricante está roto | **no existe, y no hace falta** |
///
/// Ese `catch` de Android está ahí porque el Keystore de algunos fabricantes
/// lanza al construir la `MasterKey` y sin el respaldo la app no abre en esos
/// teléfonos. En iOS no hay equivalente: el llavero es parte del sistema
/// operativo, no una biblioteca sobre hardware de terceros, y no tiene esa
/// clase de avería. Añadir aquí una degradación a `UserDefaults` sería copiar
/// la forma del Kotlin perdiendo su motivo, y dejaría un token de sesión en un
/// archivo legible a cambio de nada.
///
/// ── Qué NO se guarda aquí ──
///
/// La contraseña, nunca. Y ningún dato de un menor: el nombre de los hijos y su
/// asistencia se piden al servidor en cada arranque y viven en memoria. Un
/// teléfono perdido no puede ser un expediente escolar perdido.
final class AlmacenEnLlavero: AlmacenDeSesion {

    private let servicio: String
    private let cuenta = "sesionActual"

    /// La sesión leída una vez y sostenida en memoria.
    ///
    /// El llavero se consulta al arrancar y después de cada escritura, no en
    /// cada petición HTTP: `SecItemCopyMatching` es una llamada al demonio de
    /// seguridad y `token()` lo invoca el cliente en **todas** las peticiones.
    private var enMemoria: Sesion?

    init(servicio: String = "mx.accesoescuelas.movil.sesion") {
        self.servicio = servicio
        self.enMemoria = leerDelLlavero()
    }

    func guardar(_ sesion: Sesion) {
        enMemoria = sesion
        guard let datos = try? JSONEncoder().encode(sesion) else { return }
        escribirEnLlavero(datos)
    }

    func leer() -> Sesion? { enMemoria }

    func token() -> String? { enMemoria?.token }

    func borrar() {
        enMemoria = nil
        SecItemDelete(consultaBase() as CFDictionary)
    }

    // MARK: - Llavero

    private func consultaBase() -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: servicio,
            kSecAttrAccount as String: cuenta,
        ]
    }

    private func escribirEnLlavero(_ datos: Data) {
        let consulta = consultaBase()
        let cambios: [String: Any] = [kSecValueData as String: datos]
        let estado = SecItemUpdate(consulta as CFDictionary, cambios as CFDictionary)
        if estado == errSecItemNotFound {
            var nuevo = consulta
            nuevo[kSecValueData as String] = datos
            // `ThisDeviceOnly` a propósito: el token no viaja en el respaldo de
            // iCloud ni aparece en un teléfono restaurado. Es un token de ocho
            // horas contra un colegio concreto; que sobreviva a una restauración
            // no aporta nada y sí amplía dónde puede acabar.
            nuevo[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            SecItemAdd(nuevo as CFDictionary, nil)
        }
    }

    private func leerDelLlavero() -> Sesion? {
        var consulta = consultaBase()
        consulta[kSecReturnData as String] = true
        consulta[kSecMatchLimit as String] = kSecMatchLimitOne

        var resultado: CFTypeRef?
        let estado = SecItemCopyMatching(consulta as CFDictionary, &resultado)
        guard estado == errSecSuccess, let datos = resultado as? Data else { return nil }
        return try? JSONDecoder().decode(Sesion.self, from: datos)
    }
}

/// La sesión en memoria y nada más. Para las pruebas, y solo para eso.
final class AlmacenEnMemoria: AlmacenDeSesion {
    private var sesion: Sesion?

    init(sesion: Sesion? = nil) { self.sesion = sesion }

    func guardar(_ sesion: Sesion) { self.sesion = sesion }
    func leer() -> Sesion? { sesion }
    func token() -> String? { sesion?.token }
    func borrar() { sesion = nil }
}
