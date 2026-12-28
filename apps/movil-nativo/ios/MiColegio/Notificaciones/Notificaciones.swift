import SwiftUI
import UIKit
import UserNotifications

/// Lo que el modelo necesita del teléfono para que suene. Protocolo para poder probar el modelo sin el sistema.
protocol TelefonoDeAvisos: AnyObject {
    /// Con sesión de familia: este teléfono recibe sus avisos. Se llama en cada apertura.
    func encender()
    /// Al cerrar sesión: deja de recibir los de esa cuenta.
    func apagar(_ sesion: Sesion)
}

/// Las notificaciones de «ya está en la escuela», directo por Apple y sin Firebase (`project.yml`: sin paquetes externos).
///
/// Espejo de `notificaciones/Notificaciones.kt`. El identificador lo entrega el sistema a `DelegadoDeLaApp`.
final class Notificaciones: TelefonoDeAvisos {

    static let shared = Notificaciones()

    /// La sesión se lee en el momento: el identificador llega después de pedirlo, y para entonces pudo haber salido.
    var sesionActual: () -> Sesion? = { nil }

    private let cliente = ClienteApi()
    private static let claveDelId = "notificaciones.identificador"

    func encender() {
        DispatchQueue.main.async { UIApplication.shared.registerForRemoteNotifications() }
    }

    /// El permiso se pide cuando la familia ya ve a sus hijos, no en la entrada: ahí se entiende para qué es. El
    /// sistema solo pregunta la primera vez.
    func pedirPermiso() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    func apagar(_ sesion: Sesion) {
        let id = UserDefaults.standard.string(forKey: Self.claveDelId)
        UserDefaults.standard.removeObject(forKey: Self.claveDelId)
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
        // Los dos caminos, porque cada uno falla solo: sin red el servidor no se entera, pero el teléfono sí.
        DispatchQueue.main.async { UIApplication.shared.unregisterForRemoteNotifications() }
        guard let id = id, let tenant = sesion.tenantId else { return }
        Task {
            _ = try? await cliente.publicarComo(
                sesion.token, "tenants/\(segmento(tenant))/avisos/dispositivos/retirar",
                cuerpo: PeticionRetirarTelefono(token: id)
            )
        }
    }

    /// Manda al servidor el identificador que dio Apple. Si falla, se reintenta sola la próxima vez que se abra.
    func registrarEnElServidor(_ id: String) {
        guard let sesion = sesionActual(), sesion.rol == "TUTOR", let tenant = sesion.tenantId else { return }
        UserDefaults.standard.set(id, forKey: Self.claveDelId)
        let cuerpo = PeticionRegistrarTelefono(
            token: id, plataforma: "IOS", modelo: UIDevice.current.model, appVersion: Configuracion.version
        )
        Task {
            _ = try? await cliente.publicarComo(
                sesion.token, "tenants/\(segmento(tenant))/avisos/dispositivos", cuerpo: cuerpo
            )
        }
    }
}

/// Lo que iOS solo le cuenta al delegado de la app: el identificador del teléfono y las notificaciones.
final class DelegadoDeLaApp: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate, ObservableObject {

    /// El tipo de la notificación que se tocó, hasta que la pantalla lo atiende.
    @Published var tocada: String?
    /// Cuántas llegaron con la app abierta: al cambiar, «Hoy» se recarga para no contradecir a la notificación.
    @Published var llegadas = 0

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Notificaciones.shared.registrarEnElServidor(NotificacionTocada.enHexadecimal(deviceToken))
    }

    /// Con la app abierta iOS no la enseña sola: se pide que sí.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        DispatchQueue.main.async { self.llegadas += 1 }
        completionHandler([.banner, .list, .sound])
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let tipo = NotificacionTocada.tipo(response.notification.request.content.userInfo)
        DispatchQueue.main.async { self.tocada = tipo }
        completionHandler()
    }
}
