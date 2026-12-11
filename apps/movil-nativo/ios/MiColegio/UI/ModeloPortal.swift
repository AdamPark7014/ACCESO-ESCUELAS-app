import Foundation
import Combine

/// Lo que hay en pantalla en cada momento. Espejo de `EstadoPortal` del Kotlin.
///
/// QuillSlate «solo accesos» (11-12-2026): sin clases, notas, boletas, avisos de aula, horario, tareas, fichas ni
/// reportes. Quedan la entrada, el día de la familia, los pagos y la jornada del maestro.
struct EstadoPortal: Equatable {
    var sesion: Sesion?
    var cargando: Bool = false
    /// Desafío del segundo paso: con él la entrada pide el código de la aplicación en vez de la contraseña.
    var desafio: String?
    /// Cuándo llegó el desafío: a los 5 minutos el servidor ya no lo acepta.
    var desafioEn: Date?
    /// «¿Olvidaste tu contraseña?»: la entrada pide el correo para mandar el enlace.
    var recuperando: Bool = false
    /// Ya se pidió el enlace (exista o no la cuenta, el servidor contesta igual).
    var enlaceEnviado: Bool = false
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
    /// El alumno cuya escuela no le cobra a él (403): no se le muestra «Pagos».
    var pagosNoAplican: Bool = false
    /// Cargos marcados para pagar.
    var elegidos: Set<String> = []
    var pagando: Bool = false
    /// Dirección de la pasarela que la vista debe abrir una vez.
    var abrirPasarela: URL?
    /// Pago abierto en la pasarela: al volver se pregunta cómo quedó.
    var pagoEnCurso: String?
    var resultadoPago: ResultadoPago?
    /// La portada de la familia: los días sin entrada del periodo de cada hijo. `nil` = todavía no llega.
    var acumulados: [String: AcumuladoDelHijo]?
    /// La jornada del maestro. `nil` = todavía no se pide.
    var jornada: JornadaDelMaestro?
    var cargandoJornada: Bool = false
    var errorJornada: String?
}

enum ResultadoPago: Equatable { case confirmando, pagado, enProceso, sinCobro }

/// Las pestañas de la barra de abajo: «Hoy» (la familia: sus hijos; el maestro: sus grupos; el alumno: su inicio) y
/// «Pagos». Lo académico salió con la API.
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
                switch try await self.fuente.entrar(correo: correo, contrasena: contrasena) {
                case let .entro(sesion):
                    self.publicar { var e = $0; e.sesion = sesion; e.cargando = false; return e }
                    self.refrescar()
                case let .pideCodigo(desafio):
                    let en = self.ahora()
                    self.publicar { var e = $0; e.cargando = false; e.desafio = desafio; e.desafioEn = en; return e }
                case .activarEnLaWeb:
                    self.publicar { var e = $0; e.cargando = false; e.error = Textos.accesoActivarDosPasosEnLaWeb; return e }
                }
            } catch {
                // El servidor devuelve el mismo error para «no existe» y
                // «contraseña mala», a propósito, para no delatar qué correos
                // están dados de alta. La pantalla no lo mejora; sí distingue
                // «no hay señal» y «demasiados intentos».
                let texto = SegundoPaso.textoDeFallo(error, respaldo: Textos.accesoFallo, esLogin: true)
                self.publicar { var e = $0; e.cargando = false; e.error = texto; return e }
            }
        }
    }

    /// Segundo paso: los 6 números de la aplicación o, con `esRespaldo`, un código de respaldo. Si el desafío ya
    /// venció no se gasta un intento: se vuelve a pedir la contraseña.
    func verificarCodigo(_ codigo: String, esRespaldo: Bool) {
        guard let desafio = estado.desafio, !estado.cargando else { return }
        let enviar = esRespaldo ? SegundoPaso.formaDeRespaldo(codigo) : SegundoPaso.soloSeisNumeros(codigo)
        let completo = esRespaldo ? SegundoPaso.respaldoCompleto(enviar) : SegundoPaso.codigoCompleto(enviar)
        guard completo else {
            publicar { var e = $0; e.error = esRespaldo ? Textos.accesoRespaldoIncompleto : Textos.accesoCodigoIncompleto; return e }
            return
        }
        if let en = estado.desafioEn, SegundoPaso.desafioVencido(pedidoEn: en, ahora: ahora()) {
            publicar { var e = $0; e.desafio = nil; e.desafioEn = nil; e.error = Textos.accesoDesafioVencido; return e }
            return
        }
        publicar { var e = $0; e.cargando = true; e.error = nil; return e }
        tareaSegundoPaso = Task {
            do {
                let sesion = try await self.fuente.segundoPaso(desafio: desafio, codigo: enviar, esRespaldo: esRespaldo)
                // Si mientras tanto tocó «Volver a la contraseña», no se entra por detrás.
                guard !Task.isCancelled else { return }
                self.publicar {
                    guard $0.desafio == desafio else { return $0 }
                    var e = $0; e.sesion = sesion; e.cargando = false; e.desafio = nil; e.desafioEn = nil; return e
                }
                self.refrescar()
            } catch {
                guard !Task.isCancelled else { return }
                var sinSenal = false
                if case .transporte? = error as? ErrorApi { sinSenal = true }
                let f = SegundoPaso.fallo(
                    codigoHttp: Colegiaturas.codigo(de: error),
                    mensajeDelServidor: Colegiaturas.mensaje(de: error, respaldo: ""),
                    conRespaldo: esRespaldo,
                    sinSenal: sinSenal
                )
                self.publicar {
                    guard $0.desafio == desafio else { return $0 }
                    var e = $0
                    e.cargando = false
                    if f.volverALaContrasena { e.desafio = nil; e.desafioEn = nil }
                    e.error = f.texto
                    return e
                }
            }
        }
    }

    private var tareaSegundoPaso: Task<Void, Never>?

    /// «Volver a la contraseña» desde el segundo paso; si había una comprobación en camino, se cancela.
    func cancelarSegundoPaso() {
        tareaSegundoPaso?.cancel()
        tareaSegundoPaso = nil
        publicar { var e = $0; e.desafio = nil; e.desafioEn = nil; e.error = nil; e.cargando = false; return e }
    }

    /// Al cambiar entre el código de la aplicación y el de respaldo, el error del otro modo ya no aplica.
    func limpiarError() {
        publicar { var e = $0; e.error = nil; return e }
    }

    func abrirRecuperacion(_ abrir: Bool) {
        publicar { var e = $0; e.recuperando = abrir; e.enlaceEnviado = false; e.error = nil; return e }
    }

    /// Pide el enlace para crear una contraseña nueva; el enlace abre la página del colegio.
    func recuperar(correo: String) {
        let limpio = correo.trimmingCharacters(in: .whitespacesAndNewlines)
        guard limpio.contains("@") else {
            publicar { var e = $0; e.error = Textos.accesoRecuperarFalta; return e }
            return
        }
        guard !estado.cargando else { return }
        publicar { var e = $0; e.cargando = true; e.error = nil; return e }
        Task {
            do {
                try await self.fuente.recuperar(correo: limpio)
                self.publicar { var e = $0; e.cargando = false; e.enlaceEnviado = true; return e }
            } catch {
                let texto = SegundoPaso.textoDeFallo(error, respaldo: Textos.accesoRecuperarFallo)
                self.publicar { var e = $0; e.cargando = false; e.error = texto; return e }
            }
        }
    }

    func refrescar() {
        guard let sesion = estado.sesion else { return }
        // El día de los hijos no aplica al alumno (el servidor le daría 403): lo único que tiene en la API es su
        // estado de cuenta, y solo si su nivel paga.
        if sesion.rol == "ALUMNO" {
            cargarCuenta()
            return
        }
        if sesion.rol == "DOCENTE" {
            cargarJornada()
            return
        }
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
                self.cargarComplementosDeLaFamilia(tenant)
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
        // Siempre se recarga al entrar: la cuenta de ayer trae recargos viejos.
        if p == .pagos { cargarCuenta() }
    }

    /// Escribe el resultado solo si la sesión sigue siendo la que lo pidió:
    /// en un teléfono compartido, la respuesta tardía de una familia no puede
    /// quedar en la pantalla de la siguiente.
    private func siSigue(_ token: String?, _ cambio: @escaping (EstadoPortal) -> EstadoPortal) {
        publicar { e in
            guard let token = token, e.sesion?.token == token else { return e }
            return cambio(e)
        }
    }

    /// Los días sin entrada de cada hijo y lo que se debe: la portada «Hoy». Cada parte falla sola.
    private func cargarComplementosDeLaFamilia(_ tenant: String) {
        let token = estado.sesion?.token
        cargarCuenta()
        Task {
            let r = await self.fuente.acumuladoDeLosHijos(tenantId: tenant)
            self.siSigue(token) { var e = $0; e.acumulados = r; return e }
        }
    }

    /// Pide el estado de cuenta. Al volver de la pasarela también se llama.
    func cargarCuenta() {
        guard let tenant = estado.sesion?.tenantId else {
            publicar { var e = $0; e.errorCuenta = Textos.hijosSinTenant; return e }
            return
        }
        let token = estado.sesion?.token
        let esAlumno = estado.sesion?.rol == "ALUMNO"
        publicar { var e = $0; e.cargandoCuenta = true; e.errorCuenta = nil; return e }
        Task {
            do {
                let c = try await self.fuente.cuentaDeLaFamilia(tenantId: tenant)
                self.siSigue(token) {
                    var e = $0
                    e.elegidos = e.cuenta == nil ? Colegiaturas.seleccionInicial(c) : Colegiaturas.depurar(c, e.elegidos)
                    e.cuenta = c
                    e.cargandoCuenta = false
                    e.pagosNoAplican = false
                    return e
                }
            } catch {
                if esAlumno && Colegiaturas.codigo(de: error) == 403 {
                    // Su familia paga: la pestaña se quita y, si estaba en ella, vuelve a Hoy.
                    self.siSigue(token) {
                        var e = $0
                        e.cargandoCuenta = false; e.errorCuenta = nil; e.pagosNoAplican = true
                        if e.pestana == .pagos { e.pestana = .hoy }
                        return e
                    }
                    return
                }
                let mensaje = Colegiaturas.mensaje(de: error, respaldo: "No pudimos traer tu estado de cuenta. Revisa tu conexión.")
                self.siSigue(token) { var e = $0; e.cargandoCuenta = false; e.errorCuenta = mensaje; return e }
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
        let token = estado.sesion?.token
        let elegidos = estado.elegidos
        let total = Colegiaturas.totalElegido(cuenta, elegidos)
        if let motivo = Colegiaturas.impedimento(medio: medio, totalCentavos: total, elegidos: elegidos.count) {
            publicar { var e = $0; e.errorCuenta = motivo; return e }
            return
        }
        publicar { var e = $0; e.pagando = true; e.errorCuenta = nil; e.resultadoPago = nil; return e }
        Task {
            do {
                let inicio = try await self.fuente.pagar(tenantId: tenant, cargoIds: Array(elegidos), medio: medio)
                self.siSigue(token) {
                    var e = $0
                    e.pagando = false
                    if let url = URL(string: inicio.url), Colegiaturas.esPasarelaValida(url) {
                        e.abrirPasarela = url
                        e.pagoEnCurso = inicio.pagoId
                    } else {
                        e.errorCuenta = "La dirección de pago no es de una pasarela conocida. No se abrió."
                    }
                    return e
                }
            } catch {
                let mensaje = Colegiaturas.mensaje(
                    de: error,
                    respaldo: "No se pudo iniciar el pago. Puede que algún cargo ya esté pagado: actualiza e inténtalo de nuevo."
                )
                self.siSigue(token) { var e = $0; e.pagando = false; e.errorCuenta = mensaje; return e }
            }
        }
    }

    /// La vista ya abrió la pasarela: no se vuelve a abrir.
    func pasarelaAbierta() {
        publicar { var e = $0; e.abrirPasarela = nil; return e }
    }

    /// No hubo forma de abrirla: se dice, y el pago queda sin cobrar.
    func pasarelaNoSeAbrio() {
        publicar {
            var e = $0
            e.pagoEnCurso = nil
            e.errorCuenta = "No pudimos abrir el navegador para pagar. Inténtalo de nuevo."
            return e
        }
    }

    /// Al volver a la app con un pago en curso se pregunta unas veces si ya se
    /// acreditó (el webhook puede tardar), igual que la web.
    func alVolver() {
        guard let pagoId = estado.pagoEnCurso, let tenant = estado.sesion?.tenantId else {
            if estado.pestana == .pagos { cargarCuenta() }
            else if estado.sesion?.rol == "DOCENTE" { cargarJornada() }
            return
        }
        let token = estado.sesion?.token
        publicar { var e = $0; e.pagoEnCurso = nil; e.resultadoPago = .confirmando; return e }
        Task {
            var resultado = ResultadoPago.sinCobro
            for _ in 0..<6 {
                let estadoPago = try? await self.fuente.estadoDePago(tenantId: tenant, pagoId: pagoId)
                if estadoPago == "PAGADO" { resultado = .pagado; break }
                if estadoPago == "CANCELADO" || estadoPago == "FALLIDO" { resultado = .sinCobro; break }
                if estadoPago == "PENDIENTE" { resultado = .enProceso }
                try? await Task.sleep(nanoseconds: 2_500_000_000)
            }
            let final = resultado
            self.siSigue(token) { var e = $0; e.resultadoPago = final; return e }
            self.cargarCuenta()
        }
    }

    func cargarJornada() {
        guard let tenant = estado.sesion?.tenantId else {
            publicar { var e = $0; e.errorJornada = Textos.hijosSinTenant; return e }
            return
        }
        let token = estado.sesion?.token
        let instante = ahora()
        publicar { var e = $0; e.cargandoJornada = true; e.errorJornada = nil; return e }
        Task {
            do {
                let j = try await self.fuente.jornadaDelMaestro(tenantId: tenant, ahora: instante)
                self.siSigue(token) { var e = $0; e.jornada = j; e.cargandoJornada = false; return e }
            } catch {
                let m = Colegiaturas.mensaje(de: error, respaldo: "No pudimos traer tus grupos. Revisa tu conexión.")
                self.siSigue(token) { var e = $0; e.cargandoJornada = false; e.errorJornada = m; return e }
            }
        }
    }

    func cerrarResultado() {
        publicar { var e = $0; e.resultadoPago = nil; return e }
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

    /// 403 `DOS_PASOS_REQUERIDO` con una sesión guardada: se cierra y se dice qué hacer. Idempotente, como la de arriba.
    func sesionPideDosPasos() {
        guard estado.sesion != nil else { return }
        almacen.borrar()
        publicar { _ in EstadoPortal(error: Textos.accesoActivarDosPasosEnLaWeb) }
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
