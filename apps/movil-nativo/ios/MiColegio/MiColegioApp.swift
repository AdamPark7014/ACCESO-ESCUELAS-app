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

    @UIApplicationDelegateAdaptor(DelegadoDeLaApp.self) private var delegado
    @StateObject private var modelo: ModeloPortal

    init() {
        BarraDePestanas.vestir()
        let almacen = AlmacenEnLlavero()
        let repo = RepositorioPortal(almacen: almacen)
        Notificaciones.shared.sesionActual = { almacen.leer() }
        // `StateObject(wrappedValue:)` y no `StateObject(...)`: el envoltorio
        // exige un autoclosure para no construir el objeto en cada evaluación
        // del `body`.
        _modelo = StateObject(wrappedValue: ModeloPortal(
            fuente: repo, almacen: almacen, telefono: Notificaciones.shared
        ))
    }

    var body: some Scene {
        WindowGroup {
            // `TemaColegio` pone la tinta de la marca; sin él, enlaces y pestañas salían en el azul de iOS (28-12-2026).
            TemaColegio { Raiz(modelo: modelo, delegado: delegado) }
        }
    }
}

/// Quién se pinta: el acceso o el día.
private struct Raiz: View {
    @ObservedObject var modelo: ModeloPortal
    @ObservedObject var delegado: DelegadoDeLaApp
    @Environment(\.openURL) private var abrir
    @Environment(\.scenePhase) private var fase

    var body: some View {
        Group {
            if modelo.estado.sesion == nil {
                PantallaAcceso(modelo: modelo)
            } else if modelo.estado.sesion?.rol == "ALUMNO" {
                // Lo único que el alumno tiene en la API es su estado de cuenta, y solo si su nivel paga él
                // (universidad). «Pagos» aparece cuando ya se sabe que le aplica (o falló por otra cosa); si no,
                // una sola pantalla y sin barra: una barra de un solo botón es una barra muerta.
                if !modelo.estado.pagosNoAplican && (modelo.estado.cuenta != nil || modelo.estado.errorCuenta != nil) {
                    TabView(selection: Binding(
                        get: { modelo.estado.pestana },
                        set: { modelo.irA($0) }
                    )) {
                        PantallaInicioAlumno(modelo: modelo)
                            .tabItem { Label("Hoy", systemImage: "house") }
                            .tag(Pestana.hoy)
                        PantallaPagos(modelo: modelo)
                            .tabItem { Label("Pagos", systemImage: "doc.text") }
                            .tag(Pestana.pagos)
                    }
                } else {
                    PantallaInicioAlumno(modelo: modelo)
                }
            } else if modelo.estado.sesion?.rol == "DOCENTE" {
                // El maestro: quién de sus grupos ha entrado hoy. Una sola pantalla, sin barra.
                PantallaMaestro(modelo: modelo)
            } else if modelo.estado.sesion?.rol == "TUTOR" {
                // Mismo permiso que la web: paga el tutor. Hoy, Avisos, Pagos y Más, y encima las pantallas de la
                // familia (el día de un hijo, justificantes, privacidad, canales).
                PortalDeLaFamilia(modelo: modelo)
            } else {
                PantallaHoy(modelo: modelo)
            }
        }
        // La pasarela se abre en el navegador (Stripe o Mercado Pago); la app no
        // toca datos de tarjeta. Se abre una vez y se marca como abierta.
        .onChange(of: modelo.estado.abrirPasarela) { url in
            guard let url = url else { return }
            modelo.pasarelaAbierta()
            abrir(url) { abierto in
                if !abierto { modelo.pasarelaNoSeAbrio() }
            }
        }
        // Al volver de la pasarela con Pagos a la vista, se recarga solo.
        .onChange(of: fase) { nueva in
            if nueva == .active {
                modelo.alVolver()
            }
        }
        // Solo tema claro por ahora: las superficies son blancas y en modo
        // oscuro el texto del sistema quedaba blanco sobre blanco (montos
        // invisibles). Cuando haya tema oscuro de verdad, se quita.
        .preferredColorScheme(.light)
        // Al abrir con sesión guardada se pide el día sin que nadie pulse nada.
        .task(id: modelo.estado.sesion?.token) {
            modelo.encenderNotificaciones()
            atenderTocada()
            if modelo.estado.sesion != nil && modelo.estado.dia == nil {
                modelo.refrescar()
            }
        }
        .onChange(of: modelo.estado.dia != nil) { hayDia in
            if hayDia && modelo.estado.sesion?.rol == "TUTOR" { Notificaciones.shared.pedirPermiso() }
        }
        .onChange(of: delegado.tocada) { _ in atenderTocada() }
        .onChange(of: delegado.llegadas) { _ in modelo.refrescar() }
        /* Un 401 en cualquier petición cierra la sesión una sola vez. El aviso
           lo emite el interceptor de `ClienteApi`, que no puede tocar la vista.

           `AvisosDeSesion.expirada` es un `Notification.Name`, no un publicador:
           hay que envolverlo. Android usa un `SharedFlow`; aquí el equivalente
           que no arrastra Combine como dependencia propia es el centro de
           notificaciones, que ya está en Foundation. */
        .onReceive(NotificationCenter.default.publisher(for: AvisosDeSesion.expirada)) { _ in
            modelo.sesionExpirada()
        }
        .onReceive(NotificationCenter.default.publisher(for: AvisosDeSesion.pideDosPasos)) { _ in
            modelo.sesionPideDosPasos()
        }
    }

    /// Sin sesión de familia se queda pendiente: al entrar se abre.
    private func atenderTocada() {
        guard let tipo = delegado.tocada, modelo.estado.sesion?.rol == "TUTOR" else { return }
        delegado.tocada = nil
        modelo.abrirDesdeNotificacion(tipo)
    }
}
