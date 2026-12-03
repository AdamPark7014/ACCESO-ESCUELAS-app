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
    /// Pago abierto en la pasarela: al volver se pregunta cómo quedó.
    var pagoEnCurso: String?
    var resultadoPago: ResultadoPago?
    /// Mis clases del alumno. `nil` = todavía no se pide.
    var clases: ClasesDelAlumno?
    var cargandoClases: Bool = false
    var errorClases: String?
    var entregando: Bool = false
    var errorEntrega: String?
    var recibo: ReciboDeEntrega?
    /// La jornada del maestro. `nil` = todavía no se pide.
    var jornada: JornadaDelMaestro?
    var cargandoJornada: Bool = false
    var errorJornada: String?
    /// Hijo con la ficha médica abierta. Se pide al abrirla: cada lectura queda en la bitácora.
    var fichaAbierta: String?
    /// Horario de la semana (`nil` = todavía no se pide).
    var horario: [BloqueHorario]?
    var cargandoHorario: Bool = false
    var errorHorario: String?
    /// Reportes de conducta avisados; se piden al abrirlos (cada lectura se audita).
    var reportesAbiertos: Bool = false
    var reportes: [ReporteDelHijo]?
    var cargandoReportes: Bool = false
    var errorReportes: String?
    var ficha: FichaDelHijo?
    var cargandoFicha: Bool = false
    var errorFicha: String?
    var marcando: Bool = false
    var avisoPase: String?
    var avisoPaseError: Bool = false
}

enum ResultadoPago: Equatable { case confirmando, pagado, enProceso, sinCobro }

enum Pestana: Equatable { case hoy, clases, horario, pagos }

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
        // El día de los hijos no aplica al alumno (el servidor le daría 403).
        if sesion.rol == "ALUMNO" {
            cargarClases()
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
        if p == .clases { cargarClases() }
        if p == .horario { cargarHorario() }
    }

    func cargarHorario() {
        guard let tenant = estado.sesion?.tenantId else { return }
        let token = estado.sesion?.token
        let mio = estado.sesion?.rol == "DOCENTE"
        publicar { var e = $0; e.cargandoHorario = true; e.errorHorario = nil; return e }
        Task {
            do {
                let h = try await self.fuente.horario(tenantId: tenant, mio: mio)
                self.siSigue(token) { var e = $0; e.horario = h; e.cargandoHorario = false; return e }
            } catch {
                let m = Colegiaturas.mensaje(de: error, respaldo: "No pudimos traer el horario. Revisa tu conexión.")
                self.siSigue(token) { var e = $0; e.cargandoHorario = false; e.errorHorario = m; return e }
            }
        }
    }

    func abrirReportes() {
        guard let tenant = estado.sesion?.tenantId else { return }
        let token = estado.sesion?.token
        publicar { var e = $0; e.reportesAbiertos = true; e.cargandoReportes = true; e.errorReportes = nil; return e }
        Task {
            do {
                let r = try await self.fuente.reportes(tenantId: tenant)
                self.siSigue(token) { var e = $0; e.reportes = r; e.cargandoReportes = false; return e }
            } catch {
                let m = Colegiaturas.mensaje(de: error, respaldo: "No pudimos traer los reportes. Revisa tu conexión.")
                self.siSigue(token) { var e = $0; e.cargandoReportes = false; e.errorReportes = m; return e }
            }
        }
    }

    func cerrarReportes() {
        publicar { var e = $0; e.reportesAbiertos = false; return e }
    }

    /// «Estoy enterado». El servidor deja la primera constancia y no la pisa.
    func marcarEnterado(_ id: String) {
        guard let tenant = estado.sesion?.tenantId else { return }
        let token = estado.sesion?.token
        Task {
            do {
                try await self.fuente.enterado(tenantId: tenant, id: id)
                self.siSigue(token) { var e = $0
                    e.reportes = e.reportes?.map { r in
                        r.id == id ? ReporteDelHijo(id: r.id, alumno: r.alumno, tipo: r.tipo, gravedad: r.gravedad, ocurrioEn: r.ocurrioEn,
                                                    descripcion: r.descripcion, medidas: r.medidas, estado: r.estado, cierre: r.cierre, enterado: true) : r
                    }
                    return e
                }
            } catch {
                let m = Colegiaturas.mensaje(de: error, respaldo: "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.")
                self.siSigue(token) { var e = $0; e.errorReportes = m; return e }
            }
        }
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
                    return e
                }
            } catch {
                let mensaje = esAlumno && Colegiaturas.codigo(de: error) == 403
                    ? "Los pagos de tu colegiatura los ve tu familia."
                    : Colegiaturas.mensaje(de: error, respaldo: "No pudimos traer tu estado de cuenta. Revisa tu conexión.")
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
            // El alumno vuelve a la app: «vence hoy» de ayer ya no vale.
            else if estado.sesion?.rol == "ALUMNO" && !estado.entregando { cargarClases() }
            else if estado.sesion?.rol == "DOCENTE" && !estado.marcando { cargarJornada() }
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

    func cargarClases() {
        guard let tenant = estado.sesion?.tenantId else {
            publicar { var e = $0; e.errorClases = Textos.hijosSinTenant; return e }
            return
        }
        let token = estado.sesion?.token
        publicar { var e = $0; e.cargandoClases = true; e.errorClases = nil; return e }
        Task {
            do {
                let c = try await self.fuente.clasesDelAlumno(tenantId: tenant)
                self.siSigue(token) { var e = $0; e.clases = c; e.cargandoClases = false; return e }
            } catch {
                let m = Colegiaturas.mensaje(de: error, respaldo: "No pudimos traer tus tareas. Revisa tu conexión.")
                self.siSigue(token) { var e = $0; e.cargandoClases = false; e.errorClases = m; return e }
            }
        }
    }

    /// Manda el intento. Bloquea el doble toque; el recibo es la prueba de qué y cuándo.
    func entregar(tareaId: String, archivos: [ArchivoParaSubir], texto: String?) {
        guard let tenant = estado.sesion?.tenantId, !estado.entregando else { return }
        let token = estado.sesion?.token
        publicar { var e = $0; e.entregando = true; e.errorEntrega = nil; e.recibo = nil; return e }
        Task {
            do {
                let r = try await self.fuente.entregar(tenantId: tenant, tareaId: tareaId, archivos: archivos, texto: texto)
                self.siSigue(token) { var e = $0; e.entregando = false; e.recibo = r; return e }
                // La lista se pone al día ya: la tarea entregada deja de ofrecer «Entregar».
                self.cargarClases()
            } catch {
                // Sin respuesta (señal, tiempo) no se sabe si llegó: se revisa la
                // lista antes de ofrecer reintentar, para no duplicar el intento.
                let sinRespuesta = Colegiaturas.codigo(de: error) == nil
                let m = sinRespuesta
                    ? "Se cortó la conexión y no sabemos si llegó. Revisa la lista antes de volver a entregar."
                    : Colegiaturas.mensaje(de: error, respaldo: "No se pudo entregar. Inténtalo de nuevo.")
                self.siSigue(token) { var e = $0; e.entregando = false; e.errorEntrega = m; return e }
                if sinRespuesta { self.cargarClases() }
            }
        }
    }

    /// Se cierra la entrega; si hubo recibo, se recargan las tareas.
    func cerrarEntrega() {
        let hubo = estado.recibo != nil
        publicar { var e = $0; e.recibo = nil; e.errorEntrega = nil; return e }
        if hubo { cargarClases() }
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

    /// Marca presentes a mano. Idempotente en el servidor; aquí se evita el doble toque.
    func marcarPresentes(alumnoIds: [String], motivo: String) {
        guard let tenant = estado.sesion?.tenantId, let fecha = estado.jornada?.fecha,
              !estado.marcando, !alumnoIds.isEmpty, PaseDeLista.motivoValido(motivo) else { return }
        let token = estado.sesion?.token
        publicar { var e = $0; e.marcando = true; e.avisoPase = nil; return e }
        Task {
            do {
                let r = try await self.fuente.marcarPresentes(tenantId: tenant, fecha: fecha, alumnoIds: alumnoIds, motivo: motivo)
                let texto = PaseDeLista.textoResultado(creados: r.creados, yaTenian: r.yaTenian)
                self.siSigue(token) { var e = $0; e.marcando = false; e.avisoPase = texto; e.avisoPaseError = false; return e }
                if self.estado.sesion?.token == token { self.cargarJornada() }
            } catch {
                let m = Colegiaturas.codigo(de: error) == nil
                    ? "Se cortó la conexión. Revisa la lista: puede que sí se hayan marcado."
                    : Colegiaturas.mensaje(de: error, respaldo: "No se pudo marcar. Revisa la lista e inténtalo de nuevo.")
                self.siSigue(token) { var e = $0; e.marcando = false; e.avisoPase = m; e.avisoPaseError = true; return e }
                // Con o sin respuesta, la lista se pone al día antes de reintentar.
                if self.estado.sesion?.token == token { self.cargarJornada() }
            }
        }
    }

    func cerrarAvisoPase() {
        publicar { var e = $0; e.avisoPase = nil; return e }
    }

    func abrirFicha(_ alumnoId: String) {
        guard let tenant = estado.sesion?.tenantId else { return }
        let token = estado.sesion?.token
        publicar { var e = $0; e.fichaAbierta = alumnoId; e.ficha = nil; e.cargandoFicha = true; e.errorFicha = nil; return e }
        Task {
            do {
                let f = try await self.fuente.fichaMedica(tenantId: tenant, alumnoId: alumnoId)
                self.siSigue(token) { var e = $0; if e.fichaAbierta == alumnoId { e.ficha = f; e.cargandoFicha = false }; return e }
            } catch {
                let mensaje = Colegiaturas.mensaje(de: error, respaldo: "No pudimos traer la ficha médica. Revisa tu conexión.")
                self.siSigue(token) { var e = $0; if e.fichaAbierta == alumnoId { e.cargandoFicha = false; e.errorFicha = mensaje }; return e }
            }
        }
    }

    func cerrarFicha() {
        publicar { var e = $0; e.fichaAbierta = nil; e.ficha = nil; e.cargandoFicha = false; e.errorFicha = nil; return e }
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
