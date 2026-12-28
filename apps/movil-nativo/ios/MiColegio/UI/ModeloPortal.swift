import Foundation
import Combine

/// Lo que hay en pantalla en cada momento. Espejo de `EstadoPortal` del Kotlin.
///
/// QuillSlate «solo accesos» (11-12-2026): sin clases, notas, boletas, avisos de aula, horario, tareas, fichas ni
/// reportes. Quedan la entrada, el día de la familia, los pagos y la jornada del maestro; la familia suma los avisos
/// (quién entró y salió), los justificantes y la privacidad.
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
    /// Lo mismo para una cuota de acceso: su cargo. Nunca los dos a la vez.
    var cuotaEnCurso: String?
    var resultadoPago: ResultadoPago?
    /// La portada de la familia: los días sin entrada del periodo de cada hijo. `nil` = todavía no llega.
    var acumulados: [String: AcumuladoDelHijo]?
    /// La jornada del maestro. `nil` = todavía no se pide.
    var jornada: JornadaDelMaestro?
    var cargandoJornada: Bool = false
    var errorJornada: String?
    /// Lo que se abrió encima de la pestaña. Vacía = se ve la pestaña.
    var ruta: [Ruta] = []
    /// Todas las notificaciones del tutor (la app enseña solo las de acceso: `AvisosDeAcceso`).
    var avisos: Carga<[AvisoDelPortal]> = Carga()
    var preferencias: Carga<[PreferenciaDeAviso]> = Carga()
    var justificantes: Carga<[Justificante]> = Carga()
    var privacidad: Carga<PrivacidadDeLaFamilia> = Carga()
    /// Los pasos del día que se está viendo (`Ruta.diaDelHijo`), de todos los hijos: la pantalla filtra.
    var diaAbierto: Carga<[MarcajeDelDia]> = Carga()
    /// Lo que está en vuelo, para que un doble toque no mande dos veces: «leer:id», «quitar:id», «comprobante:id»,
    /// «canal:TIPO», «rostro:alumnoId».
    var ocupados: Set<String> = []
    var enviandoAusencia: Bool = false
    /// El error del formulario de aviso de ausencia, ya redactado.
    var errorDeAusencia: String?
    /// Lo que se dice arriba de la lista de justificantes después de avisar.
    var ausenciaEnviada: String?
    /// Un fallo de una acción suelta (quitar, retirar, guardar un canal…), ya redactado.
    var errorDeAccion: String?
    /// Lo que se le dice al maestro tras marcar presente a mano («Ana quedó presente. Se avisó a su familia.»).
    var presenteMarcado: String?
}

enum ResultadoPago: Equatable { case confirmando, pagado, enProceso, sinCobro }

/// Las pestañas de la barra de abajo: «Hoy» (la familia: sus hijos; el maestro: sus grupos; el alumno: su inicio) y
/// «Pagos». Lo académico salió con la API. La familia suma «Avisos» (quién entró y quién salió) y «Más» (justificantes,
/// privacidad y canales de aviso); cada una solo se ve si el servidor se la da.
enum Pestana: Equatable { case hoy, avisos, pagos, mas }

/// Las pantallas que se abren encima de una pestaña, con flecha de regreso y sin barra de abajo. Una pila: «atrás»
/// saca la de arriba, y con la pila vacía se ve la pestaña.
enum Ruta: Equatable {
    /// Los pasos por la puerta de un hijo en un día de calendario del colegio («YYYY-MM-DD»).
    case diaDelHijo(alumnoId: String, fecha: String)
    case justificantes
    case nuevoJustificante(alumnoId: String?)
    case privacidad
    case canales
}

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
    private weak var telefono: TelefonoDeAvisos?
    private let ahora: () -> Date

    init(
        fuente: FuenteDelPortal,
        almacen: AlmacenDeSesion,
        telefono: TelefonoDeAvisos? = nil,
        ahora: @escaping () -> Date = { Date() }
    ) {
        self.fuente = fuente
        self.almacen = almacen
        self.telefono = telefono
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
        publicar { var e = $0; e.pestana = p; e.ruta = []; e.errorDeAccion = nil; return e }
        // Siempre se recarga al entrar: la cuenta de ayer trae recargos viejos. Lo anterior se queda a la vista
        // mientras llega lo nuevo.
        if p == .pagos { cargarCuenta() }
        if p == .avisos { cargarAvisos() }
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
        // Avisos, justificantes y privacidad: cada uno falla solo, y un 403 esconde SU entrada, no las demás.
        cargarAvisos()
        cargarJustificantes()
        cargarPrivacidad()
        cargarPreferencias()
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
                        e.cuotaEnCurso = nil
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

    /// La cuota de acceso de un hijo: un cargo, un cobro. Va a la cuenta de la plataforma, no a la del colegio.
    func pagarCuota(_ cargoId: String, medio: String) {
        guard let tenant = estado.sesion?.tenantId, let cuenta = estado.cuenta,
              let cuota = CuotaDeAcceso.buscar(cuenta, id: cargoId) else { return }
        if estado.pagando { return } // doble toque
        let token = estado.sesion?.token
        if let motivo = Colegiaturas.impedimento(medio: medio, totalCentavos: cuota.totalCentavos, elegidos: 1) {
            publicar { var e = $0; e.errorCuenta = motivo; return e }
            return
        }
        publicar { var e = $0; e.pagando = true; e.errorCuenta = nil; e.resultadoPago = nil; return e }
        Task {
            do {
                let direccion = try await self.fuente.pagarCuota(tenantId: tenant, cargoId: cargoId, medio: medio)
                self.siSigue(token) {
                    var e = $0
                    e.pagando = false
                    if let url = URL(string: direccion), Colegiaturas.esPasarelaValida(url) {
                        e.abrirPasarela = url
                        e.pagoEnCurso = nil
                        e.cuotaEnCurso = cargoId
                    } else {
                        e.errorCuenta = "La dirección de pago no es de una pasarela conocida. No se abrió."
                    }
                    return e
                }
            } catch {
                let mensaje = Colegiaturas.mensaje(de: error, respaldo: "No se pudo iniciar el pago. Actualiza e inténtalo de nuevo.")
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
            e.cuotaEnCurso = nil
            e.errorCuenta = "No pudimos abrir el navegador para pagar. Inténtalo de nuevo."
            return e
        }
    }

    /// Al volver a la app con un pago en curso se pregunta unas veces si ya se
    /// acreditó (el webhook puede tardar), igual que la web.
    func alVolver() {
        let pagoId = estado.pagoEnCurso
        let cuotaId = estado.cuotaEnCurso
        guard pagoId != nil || cuotaId != nil, let tenant = estado.sesion?.tenantId else {
            if estado.pestana == .pagos { cargarCuenta() }
            else if estado.sesion?.rol == "DOCENTE" { cargarJornada() }
            return
        }
        let token = estado.sesion?.token
        publicar { var e = $0; e.pagoEnCurso = nil; e.cuotaEnCurso = nil; e.resultadoPago = .confirmando; return e }
        Task {
            var resultado = ResultadoPago.sinCobro
            for _ in 0..<6 {
                var estadoPago: String?
                if let id = cuotaId {
                    estadoPago = try? await self.fuente.estadoDeCuota(tenantId: tenant, cargoId: id)
                } else if let id = pagoId {
                    estadoPago = try? await self.fuente.estadoDePago(tenantId: tenant, pagoId: id)
                }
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

    /// «Marcar presente» (pase de lista a mano): el maestro ya confirmó y escribió el motivo. Una sola petición por
    /// alumno aunque se toque dos veces (`ocupados`), y al terminar —bien o mal— se vuelve a leer la jornada para que
    /// la lista diga lo que el servidor tiene, sin que el maestro recargue.
    func marcarPresente(alumnoId: String, nombre: String, motivo: String) {
        guard PaseDeLista.motivoValido(motivo) else { return }
        let antes = estado
        guard let tenant = antes.sesion?.tenantId, let token = antes.sesion?.token else { return }
        let clave = "presente:\(alumnoId)"
        if antes.ocupados.contains(clave) { return } // doble toque
        publicar { var e = $0; e.ocupados.insert(clave); e.errorDeAccion = nil; e.presenteMarcado = nil; return e }
        let limpio = motivo.trimmingCharacters(in: .whitespacesAndNewlines)
        Task {
            var texto: String? = nil
            var fallo: String? = nil
            do {
                let r = try await self.fuente.marcarPresente(tenantId: tenant, alumnoId: alumnoId, motivo: limpio)
                texto = PaseDeLista.textoDeResultado(nombre: nombre, r)
            } catch {
                fallo = Fallos.de(error, respaldo: "No pudimos marcarlo presente. Inténtalo de nuevo.")
            }
            let dicho = texto
            let error = fallo
            self.siSigue(token) { var e = $0; e.ocupados.remove(clave); e.errorDeAccion = error; e.presenteMarcado = dicho; return e }
            self.cargarJornada()
        }
    }

    func cerrarAvisoDelPase() {
        publicar { var e = $0; e.presenteMarcado = nil; e.errorDeAccion = nil; return e }
    }

    // MARK: - Avisos, justificantes y privacidad (solo la familia)
    //
    // Cada pieza se pide sola y falla sola. Un 403 en una de ellas deja su `Carga` en `noDisponible`: la entrada
    // desaparece (nunca una tarjeta de «no tienes permiso») y las demás siguen como si nada.

    /// Pide algo al servidor y lo deja en su `Carga`. Si ya hay una petición igual en vuelo no manda otra: un doble
    /// toque o dos eventos seguidos no duplican la consulta.
    private func traer<T: Equatable>(
        _ campo: WritableKeyPath<EstadoPortal, Carga<T>>,
        respaldo: String,
        pedir: @escaping (String) async throws -> T
    ) {
        enPrincipal {
            let antes = self.estado
            guard let tenant = antes.sesion?.tenantId, let token = antes.sesion?.token else { return }
            if antes[keyPath: campo].cargando { return }
            self.publicar { var e = $0; e[keyPath: campo] = e[keyPath: campo].pidiendo(); return e }
            Task {
                do {
                    let r = try await pedir(tenant)
                    self.siSigue(token) { var e = $0; e[keyPath: campo] = e[keyPath: campo].llego(r); return e }
                } catch {
                    self.siSigue(token) {
                        var e = $0
                        e[keyPath: campo] = e[keyPath: campo].fallo(error, respaldo: respaldo)
                        return e
                    }
                }
            }
        }
    }

    func cargarAvisos() {
        traer(\.avisos, respaldo: "No pudimos traer tus avisos. Revisa tu conexión.") {
            try await self.fuente.avisos(tenantId: $0)
        }
    }

    func cargarJustificantes() {
        traer(\.justificantes, respaldo: "No pudimos traer tus justificantes. Revisa tu conexión.") {
            try await self.fuente.justificantes(tenantId: $0)
        }
    }

    func cargarPrivacidad() {
        traer(\.privacidad, respaldo: "No pudimos traer tus permisos. Revisa tu conexión.") {
            try await self.fuente.privacidad(tenantId: $0)
        }
    }

    func cargarPreferencias() {
        traer(\.preferencias, respaldo: "No pudimos traer tus canales de aviso. Revisa tu conexión.") {
            try await self.fuente.preferenciasDeAviso(tenantId: $0)
        }
    }

    /// Abre una pantalla encima de la pestaña. Abrir dos veces la misma seguida (doble toque) no la apila dos veces.
    func abrir(_ ruta: Ruta) {
        if estado.ruta.last == ruta { return }
        publicar { var e = $0; e.ruta.append(ruta); e.errorDeAccion = nil; e.errorDeAusencia = nil; return e }
        switch ruta {
        case .diaDelHijo: cargarDia(ruta)
        case .justificantes: cargarJustificantes()
        case .privacidad: cargarPrivacidad()
        case .canales: cargarPreferencias()
        case .nuevoJustificante: break
        }
    }

    /// Atrás: saca la pantalla de arriba.
    func volver() {
        guard let saliendo = estado.ruta.last else { return }
        publicar {
            var e = $0
            if !e.ruta.isEmpty { e.ruta.removeLast() }
            e.errorDeAccion = nil
            e.errorDeAusencia = nil
            if saliendo == .justificantes { e.ausenciaEnviada = nil }
            return e
        }
    }

    func cerrarAvisoDeAusencia() {
        publicar { var e = $0; e.ausenciaEnviada = nil; return e }
    }

    func cerrarErrorDeAccion() {
        publicar { var e = $0; e.errorDeAccion = nil; return e }
    }

    /// El día de un hijo: sus pasos por la puerta. Hoy se enseña al instante con lo que ya se trajo y se refresca por debajo.
    private func cargarDia(_ r: Ruta) {
        guard case let .diaDelHijo(alumnoId, fecha) = r else { return }
        let antes = estado
        guard let tenant = antes.sesion?.tenantId, let token = antes.sesion?.token else { return }
        let hoy = antes.dia.map { RelojEscolar.fechaEscolarDeHoy(zona: $0.zona, ahora: ahora()) }
        let sembrado: [MarcajeDelDia]? = fecha == hoy
            ? antes.dia?.hijos.first(where: { $0.alumnoId == alumnoId })?.marcajes
            : nil
        publicar { var e = $0; e.diaAbierto = Carga(datos: sembrado, cargando: true); return e }
        Task {
            do {
                let pasos = try await self.fuente.pasosDelDia(tenantId: tenant, fecha: fecha)
                self.siSigue(token) {
                    var e = $0
                    if e.ruta.last == r { e.diaAbierto = Carga(datos: pasos) }
                    return e
                }
            } catch {
                self.siSigue(token) {
                    var e = $0
                    if e.ruta.last == r {
                        e.diaAbierto = e.diaAbierto.fallo(error, respaldo: "No pudimos traer los pasos de ese día. Revisa tu conexión.")
                    }
                    return e
                }
            }
        }
    }

    /// Cambia el día que se está viendo (ayer, mañana) sin apilar otra pantalla: la ruta de arriba se reemplaza y
    /// «atrás» sigue sacando de un solo golpe la pantalla del hijo. Espejo de `ModeloPortal.cambiarDia`.
    func cambiarDia(_ fecha: String) {
        guard let actual = estado.ruta.last, case let .diaDelHijo(alumnoId, fechaActual) = actual, fechaActual != fecha else { return }
        let nueva = Ruta.diaDelHijo(alumnoId: alumnoId, fecha: fecha)
        publicar { var e = $0; if !e.ruta.isEmpty { e.ruta[e.ruta.count - 1] = nueva }; return e }
        cargarDia(nueva)
    }

    func reintentarDia() {
        if let r = estado.ruta.last, case .diaDelHijo = r { cargarDia(r) }
    }

    /// Marca un aviso como leído: se ve leído al instante y, si el servidor no lo pudo guardar, vuelve a verse sin leer.
    func marcarLeido(_ id: String) {
        let antes = estado
        guard let tenant = antes.sesion?.tenantId, let token = antes.sesion?.token, let lista = antes.avisos.datos else { return }
        let clave = "leer:\(id)"
        if antes.ocupados.contains(clave) || !lista.contains(where: { $0.id == id && $0.leidaEn == nil }) { return }
        let marca = ModeloPortal.iso(ahora())
        publicar {
            var e = $0
            e.avisos.datos = e.avisos.datos.map { AvisosDeAcceso.conLeido($0, id: id, leidaEn: marca) }
            e.ocupados.insert(clave)
            return e
        }
        Task {
            var guardado = true
            do { try await self.fuente.marcarAvisoLeido(tenantId: tenant, avisoId: id) } catch { guardado = false }
            let ok = guardado
            self.siSigue(token) {
                var e = $0
                e.ocupados.remove(clave)
                if !ok { e.avisos.datos = e.avisos.datos.map { AvisosDeAcceso.conSinLeer($0, id: id) } }
                return e
            }
        }
    }

    /// Avisa que un hijo no vendrá y, si se eligió un comprobante, lo sube. El justificante nace por revisar. Si el
    /// comprobante falla, el justificante YA existe: se dice y se puede agregar el archivo después desde la lista.
    func avisarAusencia(_ borrador: BorradorDeAusencia, archivo: ArchivoPorSubir?) {
        let antes = estado
        if antes.enviandoAusencia { return } // doble toque
        guard let tenant = antes.sesion?.tenantId, let token = antes.sesion?.token else { return }
        if let falta = NuevaAusencia.falta(borrador) {
            publicar { var e = $0; e.errorDeAusencia = falta; return e }
            return
        }
        guard let alumnoId = borrador.alumnoId, let categoria = borrador.categoria else { return }
        let nombre = antes.dia?.hijos.first(where: { $0.alumnoId == alumnoId }).map { PortadaDeLaFamilia.nombreDePila($0.nombre) }
        let nota = NuevaAusencia.notaParaEnviar(borrador)
        publicar { var e = $0; e.enviandoAusencia = true; e.errorDeAusencia = nil; return e }
        Task {
            let creado: Justificante
            do {
                creado = try await self.fuente.avisarAusencia(
                    tenantId: tenant, alumnoId: alumnoId, desde: borrador.desde, hasta: borrador.hasta,
                    categoria: categoria, nota: nota
                )
            } catch {
                let texto = Fallos.de(error, respaldo: "No pudimos mandar el aviso. Inténtalo de nuevo.")
                self.siSigue(token) { var e = $0; e.enviandoAusencia = false; e.errorDeAusencia = texto; return e }
                return
            }
            var sinComprobante: String? = nil
            if let archivo = archivo {
                do {
                    try await self.fuente.subirComprobante(tenantId: tenant, justificanteId: creado.id, archivo: archivo)
                } catch {
                    sinComprobante = Fallos.de(error, respaldo: "No pudimos subir el comprobante.")
                }
            }
            let rango = FechasLegibles.rango(borrador.desde, borrador.hasta)
            var texto = "Listo: avisaste que \(nombre ?? "tu hijo") no irá (\(rango)). El colegio lo revisará."
            if let s = sinComprobante { texto += " El comprobante no se subió: \(s) Agrégalo desde aquí." }
            let aviso = texto
            self.siSigue(token) {
                var e = $0
                let base = Array(e.ruta.dropLast())
                e.enviandoAusencia = false
                e.errorDeAusencia = nil
                e.ausenciaEnviada = aviso
                e.ruta = base.last == .justificantes ? base : base + [.justificantes]
                return e
            }
            self.cargarJustificantes()
        }
    }

    /// Agrega (o reemplaza) el comprobante de un justificante que sigue por revisar.
    func agregarComprobante(_ justificanteId: String, archivo: ArchivoPorSubir) {
        let antes = estado
        guard let tenant = antes.sesion?.tenantId, let token = antes.sesion?.token else { return }
        let clave = "comprobante:\(justificanteId)"
        if antes.ocupados.contains(clave) { return }
        publicar { var e = $0; e.ocupados.insert(clave); e.errorDeAccion = nil; return e }
        Task {
            var texto: String? = nil
            do {
                try await self.fuente.subirComprobante(tenantId: tenant, justificanteId: justificanteId, archivo: archivo)
            } catch {
                texto = Fallos.de(error, respaldo: "No pudimos subir el comprobante. Inténtalo de nuevo.")
            }
            let fallo = texto
            self.siSigue(token) { var e = $0; e.ocupados.remove(clave); e.errorDeAccion = fallo; return e }
            if fallo == nil { self.cargarJustificantes() }
        }
    }

    /// Quita un justificante por revisar (o rechazado). Uno aprobado lo quita el colegio.
    func quitarJustificante(_ justificanteId: String) {
        let antes = estado
        guard let tenant = antes.sesion?.tenantId, let token = antes.sesion?.token else { return }
        let clave = "quitar:\(justificanteId)"
        if antes.ocupados.contains(clave) { return }
        publicar { var e = $0; e.ocupados.insert(clave); e.errorDeAccion = nil; return e }
        Task {
            var texto: String? = nil
            do {
                try await self.fuente.quitarJustificante(tenantId: tenant, justificanteId: justificanteId)
            } catch {
                texto = Fallos.de(error, respaldo: "No pudimos quitarlo. Inténtalo de nuevo.")
            }
            let fallo = texto
            self.siSigue(token) {
                var e = $0
                e.ocupados.remove(clave)
                e.errorDeAccion = fallo
                if fallo == nil { e.justificantes.datos = e.justificantes.datos.map { lista in lista.filter { $0.id != justificanteId } } }
                return e
            }
            self.cargarJustificantes()
        }
    }

    /// Firma el permiso de cara de un hijo (ya confirmado por la persona en el diálogo).
    func autorizarRostro(_ alumnoId: String) {
        cambiarRostro(alumnoId) { tenant in
            try await self.fuente.autorizarRostro(tenantId: tenant, alumnoId: alumnoId)
        }
    }

    /// Retira TODOS los permisos de cara vigentes de ese hijo: dejar uno vivo mantendría su cara dada de alta.
    func retirarRostro(_ alumnoId: String) {
        let ids = estado.privacidad.datos.map { Privacidad.idsPorRetirar(alumnoId: alumnoId, permisos: $0.permisos) } ?? []
        if ids.isEmpty { return }
        cambiarRostro(alumnoId) { tenant in
            try await self.fuente.retirarPermisos(tenantId: tenant, permisoIds: ids)
        }
    }

    private func cambiarRostro(_ alumnoId: String, accion: @escaping (String) async throws -> Void) {
        let antes = estado
        guard let tenant = antes.sesion?.tenantId, let token = antes.sesion?.token else { return }
        let clave = "rostro:\(alumnoId)"
        if antes.ocupados.contains(clave) { return } // doble toque
        publicar { var e = $0; e.ocupados.insert(clave); e.errorDeAccion = nil; return e }
        Task {
            var texto: String? = nil
            do {
                try await accion(tenant)
            } catch {
                texto = Fallos.de(error, respaldo: "No pudimos guardar el cambio. Inténtalo de nuevo.")
            }
            let fallo = texto
            self.siSigue(token) { var e = $0; e.ocupados.remove(clave); e.errorDeAccion = fallo; return e }
            // Pase lo que pase se vuelve a leer: tras un fallo a medias, la pantalla dice lo que el servidor tiene.
            self.cargarPrivacidad()
        }
    }

    /// Enciende o apaga un canal de un tipo de aviso.
    func alternarCanal(_ tipo: String, canal: String, encendido: Bool) {
        guard let pref = estado.preferencias.datos?.first(where: { $0.tipo == tipo }) else { return }
        let canales = Preferencias.alternar(pref, canal: canal, encendido: encendido)
        guardarCanales(tipo) { tenant in
            try await self.fuente.guardarPreferencia(tenantId: tenant, tipo: tipo, canales: canales)
        }
    }

    /// «No quiero este aviso» (sin ningún canal) o, al volver a encenderlo, los canales por omisión del colegio.
    func recibirAviso(_ tipo: String, recibir: Bool) {
        guardarCanales(tipo) { tenant in
            if recibir {
                return try await self.fuente.restablecerPreferencia(tenantId: tenant, tipo: tipo)
            }
            return try await self.fuente.guardarPreferencia(tenantId: tenant, tipo: tipo, canales: [])
        }
    }

    private func guardarCanales(_ tipo: String, accion: @escaping (String) async throws -> PreferenciaDeAviso) {
        let antes = estado
        guard let tenant = antes.sesion?.tenantId, let token = antes.sesion?.token else { return }
        let clave = "canal:\(tipo)"
        if antes.ocupados.contains(clave) { return }
        publicar { var e = $0; e.ocupados.insert(clave); e.errorDeAccion = nil; return e }
        Task {
            do {
                let nueva = try await accion(tenant)
                self.siSigue(token) {
                    var e = $0
                    e.ocupados.remove(clave)
                    e.preferencias.datos = e.preferencias.datos.map { lista in lista.map { $0.tipo == tipo ? nueva : $0 } }
                    return e
                }
            } catch {
                let texto = Fallos.de(error, respaldo: "No pudimos guardar tu elección. Inténtalo de nuevo.")
                self.siSigue(token) { var e = $0; e.ocupados.remove(clave); e.errorDeAccion = texto; return e }
            }
        }
    }

    /// «2026-12-11T18:30:00Z».
    private static func iso(_ fecha: Date) -> String {
        ISO8601DateFormatter().string(from: fecha)
    }

    /// En cada apertura con sesión de familia: el identificador del teléfono puede haber cambiado.
    func encenderNotificaciones() {
        if estado.sesion?.rol == "TUTOR" { telefono?.encender() }
    }

    /// Tocó una notificación: se abre donde está lo que decía. Con la sesión vencida gana la entrada.
    func abrirDesdeNotificacion(_ tipo: String) {
        guard estado.sesion?.rol == "TUTOR" else { return }
        irA(NotificacionTocada.abrePagos(tipo) ? .pagos : .avisos)
    }

    func salir() {
        if let sesion = estado.sesion { telefono?.apagar(sesion) }
        almacen.borrar()
        publicar { _ in EstadoPortal() }
    }

    /// Lo que llama el aviso global cuando el servidor contesta 401. El teléfono sigue recibiendo: la familia no salió.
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

    /// Corre `trabajo` en el hilo principal: ahí se lee `estado` y se decide, sin que dos peticiones se crucen entre la
    /// lectura y la escritura.
    private func enPrincipal(_ trabajo: @escaping () -> Void) {
        if Thread.isMainThread { trabajo() } else { DispatchQueue.main.async(execute: trabajo) }
    }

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
