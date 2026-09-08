import Combine
import SwiftUI

/// El punto de entrada.
///
/// Espejo de `ActividadPrincipal` del Android: aquí se construyen el almacén y
/// el repositorio, y se pasan al modelo por constructor. Nada de singletons —
/// es lo que permite que `ModeloPortal` tenga pruebas, y es lo que en NEXARA no
/// se hizo (`ApiClient.shared` llamado desde las vistas, ~45 000 líneas de
/// Swift sin una sola prueba).
@main
struct MiColegioApp: App {

    @StateObject private var modelo: ModeloPortal

    init() {
        let almacen = AlmacenSesion()
        let repo = RepositorioPortal(almacen: almacen)
        // `StateObject(wrappedValue:)` y no `StateObject(...)`: el envoltorio
        // exige un autoclosure para no construir el objeto en cada evaluación
        // del `body`.
        _modelo = StateObject(wrappedValue: ModeloPortal(fuente: repo, almacen: almacen))
    }

    var body: some Scene {
        WindowGroup {
            Raiz(modelo: modelo)
        }
    }
}

/// Quién se pinta: el acceso o el día.
private struct Raiz: View {
    @ObservedObject var modelo: ModeloPortal

    var body: some View {
        Group {
            if modelo.estado.sesion == nil {
                PantallaAcceso(modelo: modelo)
            } else {
                PantallaHoy(modelo: modelo)
            }
        }
        // Al abrir con sesión guardada se pide el día sin que nadie pulse nada.
        .task(id: modelo.estado.sesion?.token) {
            if modelo.estado.sesion != nil && modelo.estado.dia == nil {
                modelo.refrescar()
            }
        }
        /* Un 401 en cualquier petición cierra la sesión una sola vez. El aviso
           lo emite el interceptor de `ClienteApi`, que no puede tocar la vista.

           `AvisosDeSesion.expirada` es un `Notification.Name`, no un publicador:
           hay que envolverlo. Android usa un `SharedFlow`; aquí el equivalente
           que no arrastra Combine como dependencia propia es el centro de
           notificaciones, que ya está en Foundation. */
        .onReceive(NotificationCenter.default.publisher(for: AvisosDeSesion.expirada)) { _ in
            modelo.sesionExpirada()
        }
    }
}
