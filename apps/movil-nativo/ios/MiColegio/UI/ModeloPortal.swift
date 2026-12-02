import Foundation
import Combine

/// Lo que hay en pantalla en cada momento. Espejo de `EstadoPortal` del Kotlin.
struct EstadoPortal: Equatable {
    var sesion: Sesion?
    var cargando: Bool = false
    var dia: DiaDeLaFamilia?
    /// Ya redactado para una persona, no el mensaje de la excepción.
    var error: String?
    /// Cuándo se trajo lo que se está viendo.
    var traidoEn: Date?
    var pestana: Pestana = .hoy
    /// Estado de cuenta de colegiaturas. `nil` = todavía no se pide.
    var cuenta: CuentaDeLaFamilia?
    var cargandoCuenta: Bool = false
    var errorCuenta: String?
    /// Cargos marcados para pagar.
    var elegidos: Set<String> = []
    var pagando: Bool = false
    /// Dirección de la pasarela que la vista debe abrir una vez.
    var abrirPasarela: URL?
}

enum Pestana: Equatable { case hoy, pagos }

/// El estado del portal.
///
/// Android usa `ViewModel + StateFlow`; aquí es `ObservableObject` con
/// `@Published`, que es la pieza equivalente de SwiftUI. Lo que **no** cambia es
/// la razón de ser de la clase:
///
/// **Inyección por constructor.** No es ceremonia: es lo que permite que la
/// decisión —qué se le enseña a un padre— tenga pruebas sin red ni llavero. En
/// NEXARA las vistas llaman a `ApiClient.shared` directamente y el resultado son
/// ~45 000 líneas de Swift sin una sola prueba.
///
/// El reloj también entra por constructor por el mismo motivo: «¿llegó hoy?»
/// depende del instante, y una prueba que dependa de `Date()` falla según a qué
/// hora se corra.
///
/// ── Por qué no lleva `@MainActor` ──
///
/// Porque no se puede compilar aquí y `@MainActor` sobre una clase que se
/// construye desde el `init` de una vista es exactamente la clase de detalle que
/// pasa o no pasa según el modo de concurrencia con que se compile. En su lugar,
/// **todas** las escrituras de `estado` pasan por `publicar(_:)`, que salta al
/// hilo principal si no está en él. Es más viejo y es verificable leyéndolo, que
/// es lo que aquí vale.
final class ModeloPortal: ObservableObject {

    @Published private(set) var estado: EstadoPortal

    private let fuente: FuenteDelPortal
    private let almacen: AlmacenDeSesion
    private let ahora: () -> Date

    init(fuente: FuenteDelPortal, almacen: AlmacenDeSesion, ahora: @escaping () -> Date = { Date() }) {
        self.fuente = fuente
        self.almacen = almacen
        self.ahora = ahora
        self.estado = EstadoPortal(sesion: almacen.leer())
    }

    func entrar(correo: String, contrasena: String) {
        if correo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || contrasena.isEmpty {
            publicar { var e = $0; e.error = Textos.accesoFaltanDatos; return e }
            return
        }
        // Segunda línea del preflight: si el paquete salió sin dirección, se
        // dice de frente en vez de dejar que parezca un fallo de cobertura.
        if !Configuracion.estaConfigurada {
            publicar { var e = $0; e.error = Textos.accesoSinConfigurar; return e }
            return
        }

        publicar { var e = $0; e.cargando = true; e.error = nil; return e }
        // `self.` explícito y no por gusto: dentro de un `Task` el cierre es
        // escapante, y ahí Swift no acepta el `self` implícito.
        Task {
            do {
                let sesion = try await self.fuente.entrar(correo: correo, contrasena: contrasena)
                self.publicar { var e = $0; e.sesion = sesion; e.cargando = false; return e }
                self.refrescar()
            } catch {
                // El servidor devuelve el mismo error para «no existe» y
                // «contraseña mala», a propósito, para no delatar qué correos
                // están dados de alta. La pantalla no lo mejora.
                self.publicar { var e = $0; e.cargando = false; e.error = Textos.accesoFallo; return e }
            }
        }
    }

    func refrescar() {
        guard let sesion = estado.sesion else { return }
        guard let tenant = sesion.tenantId else {
            publicar { var e = $0; e.error = Textos.hijosSinTenant; return e }
            return
        }

        publicar { var e = $0; e.cargando = true; e.error = nil; return e }
        let instante = ahora()
        Task {
            do {
                let dia = try await self.fuente.diaDeLaFamilia(tenantId: tenant, ahora: instante)
                self.publicar {
                    var e = $0
                    e.dia = dia
                    e.cargando = false
                    e.error = nil
                    e.traidoEn = instante
                    return e
                }
            } catch {
                // Lo que ya estaba en pantalla NO se borra: un papá que pierde
                // cobertura en el estacionamiento prefiere ver el dato de hace
                // dos minutos con un aviso que una pantalla vacía.
                self.publicar {
                    var e = $0
                    e.cargando = false
                    e.error = Textos.hijosFalloRefresco
                    return e
                }
            }
        }
    }

    func irA(_ p: Pestana) {
        publicar { var e = $0; e.pestana = p; return e }
        if p == .pagos && estado.cuenta == nil { cargarCuenta() }
    }

    /// Pide el estado de cuenta. Al volver de la pasarela también se llama.
    func cargarCuenta() {
        guard let tenant = estado.sesion?.tenantId else { return }
        publicar { var e = $0; e.cargandoCuenta = true; e.errorCuenta = nil; return e }
        Task {
            do {
                let c = try await self.fuente.cuentaDeLaFamilia(tenantId: tenant)
                self.publicar {
                    var e = $0
                    // La primera vez se marca lo vencido; después se respeta lo
                    // que la familia eligió, menos lo que ya no está.
                    e.elegidos = e.cuenta == nil ? Colegiaturas.seleccionInicial(c) : Colegiaturas.depurar(c, e.elegidos)
                    e.cuenta = c
                    e.cargandoCuenta = false
                    return e
                }
            } catch {
                self.publicar {
                    var e = $0
                    e.cargandoCuenta = false
                    e.errorCuenta = "No pudimos traer tu estado de cuenta. Revisa tu conexión."
                    return e
                }
            }
        }
    }

    func alternar(_ cargoId: String) {
        publicar {
            var e = $0
            if e.elegidos.contains(cargoId) { e.elegidos.remove(cargoId) } else { e.elegidos.insert(cargoId) }
            return e
        }
    }

    /// Crea la sesión de cobro y deja la dirección para que la vista la abra.
    func pagar(medio: String) {
        guard let tenant = estado.sesion?.tenantId, let cuenta = estado.cuenta else { return }
        if estado.pagando { return } // doble toque
        let elegidos = estado.elegidos
        let total = Colegiaturas.totalElegido(cuenta, elegidos)
        if let motivo = Colegiaturas.impedimento(medio: medio, totalCentavos: total, elegidos: elegidos.count) {
            publicar { var e = $0; e.errorCuenta = motivo; return e }
            return
        }
        publicar { var e = $0; e.pagando = true; e.errorCuenta = nil; return e }
        Task {
            do {
                let url = try await self.fuente.pagar(tenantId: tenant, cargoIds: Array(elegidos), medio: medio)
                self.publicar { var e = $0; e.pagando = false; e.abrirPasarela = URL(string: url); return e }
            } catch {
                self.publicar {
                    var e = $0
                    e.pagando = false
                    e.errorCuenta = "No se pudo iniciar el pago. Puede que algún cargo ya esté pagado: actualiza e inténtalo de nuevo."
                    return e
                }
            }
        }
    }

    /// La vista ya abrió la pasarela: no se vuelve a abrir.
    func pasarelaAbierta() {
        publicar { var e = $0; e.abrirPasarela = nil; return e }
    }

    func salir() {
        almacen.borrar()
        publicar { _ in EstadoPortal() }
    }

    /// Lo que llama el aviso global cuando el servidor contesta 401.
    ///
    /// Idempotente a propósito: `NotificationCenter` no colapsa avisos como sí
    /// hace el `SharedFlow` de Android, así que tres 401 simultáneos llegan tres
    /// veces. Si la sesión ya está cerrada, esto no vuelve a pisar el mensaje.
    func sesionExpirada() {
        guard estado.sesion != nil else { return }
        almacen.borrar()
        publicar { _ in EstadoPortal(error: Textos.hijosSesionExpirada) }
    }

    // MARK: - Cocina interna

    /// La única puerta por la que se escribe `estado`.
    ///
    /// `@Published` avisa a SwiftUI por `objectWillChange`, y eso tiene que
    /// ocurrir en el hilo principal. Las continuaciones de un `Task` no
    /// garantizan estarlo, así que se comprueba.
    private func publicar(_ cambio: @escaping (EstadoPortal) -> EstadoPortal) {
        if Thread.isMainThread {
            estado = cambio(estado)
        } else {
            DispatchQueue.main.async { [weak self] in
                guard let self = self else { return }
                self.estado = cambio(self.estado)
            }
        }
    }
}
