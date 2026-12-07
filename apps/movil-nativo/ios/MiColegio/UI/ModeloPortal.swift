import Foundation
import Combine

/// Lo que hay en pantalla en cada momento. Espejo de `EstadoPortal` del Kotlin.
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
    /// Mis clases del alumno. `nil` = todavía no se pide.
    var clases: ClasesDelAlumno?
    var cargandoClases: Bool = false
    var errorClases: String?
    /// Mis calificaciones del alumno (A-03). `nil` = todavía no se pide.
    var notas: MisCalificaciones?
    var cargandoNotas: Bool = false
    var errorNotas: String?
    /// Mi boleta: las publicadas del alumno, de cualquier nivel. `nil` = todavía no se piden.
    var boletas: [BoletaPropia]?
    var cargandoBoletas: Bool = false
    var errorBoletas: String?
    var vistaDeNotas: VistaDeNotas = .tareas
    /// La boleta que eligió cuando hay más de una; `nil` = la más nueva.
    var boletaElegida: String?
    /// La familia: el hijo cuyas tareas, calificaciones y boleta se ven. Mientras está abierto, `clases`, `notas`
    /// y `boletas` son de ESE hijo (el tutor no tiene las suyas, así que no se pisa nada).
    var hijoAbierto: HijoAbierto?
    /// Sube cada vez que se abre o se cierra un hijo: una respuesta de una apertura anterior no se pinta.
    var aperturaHijo: Int = 0
    var vistaDelHijo: VistaDelHijo = .tareas
    /// Mis avisos del alumno (A-01). `nil` = todavía no se piden.
    var avisos: [AvisoDelPortal]?
    var cargandoAvisos: Bool = false
    var errorAvisos: String?
    var entregando: Bool = false
    var errorEntrega: String?
    var recibo: ReciboDeEntrega?
    /// La tarea abierta a pantalla completa: instrucciones, material y lo hablado con el maestro.
    var detalleTarea: DetalleDeTarea?
    /// Qué tarea está abierta: una respuesta tardía de otra no cae en esta.
    var tareaAbiertaId: String?
    var cargandoDetalle: Bool = false
    var errorDetalle: String?
    var escribiendoAlMaestro: Bool = false
    var errorAlMaestro: String?
    var bajandoMaterial: String?
    var materialParaAbrir: ArchivoDescargado?
    var errorMaterial: String?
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
    /// Tarea abierta para calificar desde el teléfono.
    /// La portada de la familia: lo escolar de cada hijo. `nil` = todavía no llega.
    var resumenHijos: [String: ResumenDelHijo]?
    var calificando: TareaPorCalificar?
    /// Quién entregó y su nota. `nil` = todavía no llega.
    var entregas: EntregasParaCalificar?
    var cargandoEntregas: Bool = false
    var errorEntregas: String?
    /// El alumno que se está calificando en el editor; `nil` = se ve la lista.
    var calificandoAlumno: String?
    var guardandoNota: Bool = false
    /// Lo que falló al guardar; lo tecleado se queda en el editor.
    var errorNota: String?
    /// Confirmación breve del último guardado.
    var avisoNota: String?
    /// Se guardó algo en esta visita: al volver a «Mi jornada» se actualiza la cuenta.
    var huboNotas: Bool = false
}

enum ResultadoPago: Equatable { case confirmando, pagado, enProceso, sinCobro }

enum Pestana: Equatable { case hoy, clases, notas, avisos, horario, pagos, mensajes, comunicados, calificar }

/// Lo que el alumno ve dentro de «Notas»: sus tareas con el promedio al día o su boleta publicada.
enum VistaDeNotas: Equatable { case tareas, boleta }

/// Lo que la familia ve de un hijo en la app (06-12-2026). Espejo de `VistaDelHijo` en Kotlin.
enum VistaDelHijo: Equatable { case tareas, calificaciones, boleta }

/// El hijo cuya parte escolar está abierta.
struct HijoAbierto: Equatable {
    let alumnoId: String
    let nombre: String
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
        // El día de los hijos no aplica al alumno (el servidor le daría 403).
        if sesion.rol == "ALUMNO" {
            cargarClases()
            // Los avisos también: la campana de «Hoy» muestra cuántos hay sin leer sin abrirlos.
            cargarAvisos()
            // Y su horario: «Hoy» dice adónde va ahora o qué clase sigue.
            cargarHorario()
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
                self.cargarResumenDeLosHijos(tenant, dia)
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
        // «Notas» abre en lo que el alumno dejó: sus tareas o su boleta.
        if p == .notas { if estado.vistaDeNotas == .boleta { cargarBoletas() } else { cargarNotas() } }
        if p == .avisos { cargarAvisos() }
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

    /// Como `siSigue`, y además que siga la misma apertura: lo de Diego no cae en la pantalla de Héctor, ni lo de
    /// antes de cerrar en la de volver a abrir a Diego. `apertura` es `aperturaHijo` al lanzar la petición.
    private func siSigueDe(_ token: String?, _ apertura: Int, _ cambio: @escaping (EstadoPortal) -> EstadoPortal) {
        publicar { e in
            guard let token = token, e.sesion?.token == token, e.aperturaHijo == apertura else { return e }
            return cambio(e)
        }
    }

    /// La familia abre la parte escolar de un hijo: empieza por sus tareas.
    func abrirHijo(alumnoId: String, nombre: String) {
        publicar {
            var e = $0
            e.hijoAbierto = HijoAbierto(alumnoId: alumnoId, nombre: nombre)
            e.aperturaHijo += 1
            e.vistaDelHijo = .tareas
            e.clases = nil; e.errorClases = nil
            e.notas = nil; e.errorNotas = nil
            e.boletas = nil; e.errorBoletas = nil; e.boletaElegida = nil
            return e
        }
        cargarClases()
    }

    /// Cambia entre tareas, calificaciones y boleta; cada una se pide al verla por primera vez.
    func verDelHijo(_ vista: VistaDelHijo) {
        let e = estado
        publicar { var n = $0; n.vistaDelHijo = vista; return n }
        switch vista {
        case .tareas: if e.clases == nil && !e.cargandoClases { cargarClases() }
        case .calificaciones: if e.notas == nil && !e.cargandoNotas { cargarNotas() }
        case .boleta: if e.boletas == nil && !e.cargandoBoletas { cargarBoletas() }
        }
    }

    /// Recarga lo que se está viendo del hijo (deslizar o el menú).
    func recargarHijo() {
        switch estado.vistaDelHijo {
        case .tareas: cargarClases()
        case .calificaciones: cargarNotas()
        case .boleta: cargarBoletas()
        }
    }

    func cerrarHijo() {
        publicar {
            var e = $0
            e.hijoAbierto = nil
            e.aperturaHijo += 1
            e.clases = nil; e.cargandoClases = false; e.errorClases = nil
            e.notas = nil; e.cargandoNotas = false; e.errorNotas = nil
            e.boletas = nil; e.cargandoBoletas = false; e.errorBoletas = nil; e.boletaElegida = nil
            return e
        }
    }

    /// Pide el estado de cuenta. Al volver de la pasarela también se llama.
    /// Promedio, tareas y días sin entrada de cada hijo, y lo que se debe: la portada «Hoy».
    private func cargarResumenDeLosHijos(_ tenant: String, _ dia: DiaDeLaFamilia) {
        let token = estado.sesion?.token
        cargarCuenta()
        Task {
            let r = await self.fuente.resumenDeLosHijos(tenantId: tenant, hijos: dia.hijos)
            self.siSigue(token) { var e = $0; e.resumenHijos = r; return e }
        }
    }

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
                    // Su familia paga: la pestaña se quita y, si estaba en ella, vuelve a sus clases.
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
            // El alumno vuelve a la app: «vence hoy» de ayer ya no vale.
            else if estado.sesion?.rol == "ALUMNO" && !estado.entregando {
                switch estado.pestana {
                case .notas: if estado.vistaDeNotas == .boleta { cargarBoletas() } else { cargarNotas() }
                case .avisos: cargarAvisos()
                default: cargarClases()
                }
            }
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
        let hijo = estado.hijoAbierto?.alumnoId
        let apertura = estado.aperturaHijo
        publicar { var e = $0; e.cargandoClases = true; e.errorClases = nil; return e }
        Task {
            do {
                let c: ClasesDelAlumno
                if let hijo = hijo {
                    c = try await self.fuente.clasesDeHijo(tenantId: tenant, alumnoId: hijo)
                } else {
                    c = try await self.fuente.clasesDelAlumno(tenantId: tenant)
                }
                self.siSigueDe(token, apertura) { var e = $0; e.clases = c; e.cargandoClases = false; return e }
            } catch {
                let m = Colegiaturas.mensaje(de: error, respaldo: hijo != nil
                    ? "No pudimos traer sus tareas. Revisa tu conexión."
                    : "No pudimos traer tus tareas. Revisa tu conexión.")
                self.siSigueDe(token, apertura) { var e = $0; e.cargandoClases = false; e.errorClases = m; return e }
            }
        }
    }

    func cargarNotas() {
        guard let tenant = estado.sesion?.tenantId else {
            publicar { var e = $0; e.errorNotas = Textos.hijosSinTenant; return e }
            return
        }
        let token = estado.sesion?.token
        let hijo = estado.hijoAbierto?.alumnoId
        let apertura = estado.aperturaHijo
        publicar { var e = $0; e.cargandoNotas = true; e.errorNotas = nil; return e }
        Task {
            do {
                let n: MisCalificaciones
                if let hijo = hijo {
                    n = try await self.fuente.calificacionesDeHijo(tenantId: tenant, alumnoId: hijo)
                } else {
                    n = try await self.fuente.calificacionesDelAlumno(tenantId: tenant)
                }
                self.siSigueDe(token, apertura) { var e = $0; e.notas = n; e.cargandoNotas = false; return e }
            } catch {
                let m = Colegiaturas.mensaje(de: error, respaldo: hijo != nil
                    ? "No pudimos traer sus calificaciones. Revisa tu conexión."
                    : "No pudimos traer tus calificaciones. Revisa tu conexión.")
                self.siSigueDe(token, apertura) { var e = $0; e.cargandoNotas = false; e.errorNotas = m; return e }
            }
        }
    }

    /// Cambia lo que se ve en «Notas»; la boleta se pide al abrirla.
    func verEnNotas(_ vista: VistaDeNotas) {
        publicar { var e = $0; e.vistaDeNotas = vista; return e }
        if vista == .boleta { cargarBoletas() }
    }

    /// Del aviso «Tu boleta ya está disponible»: «Notas» con la boleta abierta.
    func verMiBoleta() {
        publicar { var e = $0; e.pestana = .notas; e.vistaDeNotas = .boleta; return e }
        cargarBoletas()
    }

    func elegirBoleta(_ id: String) {
        publicar { var e = $0; e.boletaElegida = id; return e }
    }

    /// «Mi boleta»: lo que ya estaba en pantalla no se borra mientras llega lo nuevo. La API manda solo la suya y
    /// solo la publicada, de cualquier nivel; qué versión se pinta lo decide `BoletaPropia.presentacion`.
    func cargarBoletas() {
        guard let tenant = estado.sesion?.tenantId else {
            publicar { var e = $0; e.errorBoletas = Textos.hijosSinTenant; return e }
            return
        }
        let token = estado.sesion?.token
        let hijo = estado.hijoAbierto?.alumnoId
        let apertura = estado.aperturaHijo
        publicar { var e = $0; e.cargandoBoletas = true; e.errorBoletas = nil; return e }
        Task {
            do {
                let b: [BoletaPropia]
                if let hijo = hijo {
                    b = try await self.fuente.boletasDeHijo(tenantId: tenant, alumnoId: hijo)
                } else {
                    b = try await self.fuente.boletasDelAlumno(tenantId: tenant)
                }
                let ordenadas = BoletaDelAlumno.delMasNuevoAlMasViejo(b)
                self.siSigueDe(token, apertura) { var e = $0; e.boletas = ordenadas; e.cargandoBoletas = false; return e }
            } catch {
                let m = Colegiaturas.mensaje(de: error, respaldo: hijo != nil
                    ? "No pudimos traer su boleta. Revisa tu conexión."
                    : "No pudimos traer tu boleta. Revisa tu conexión.")
                self.siSigueDe(token, apertura) { var e = $0; e.cargandoBoletas = false; e.errorBoletas = m; return e }
            }
        }
    }

    func cargarAvisos() {
        guard let tenant = estado.sesion?.tenantId else {
            publicar { var e = $0; e.errorAvisos = Textos.hijosSinTenant; return e }
            return
        }
        let token = estado.sesion?.token
        publicar { var e = $0; e.cargandoAvisos = true; e.errorAvisos = nil; return e }
        Task {
            do {
                let a = try await self.fuente.avisosDelAlumno(tenantId: tenant)
                let ordenados = MisAvisos.ordenados(a)
                self.siSigue(token) { var e = $0; e.avisos = ordenados; e.cargandoAvisos = false; return e }
            } catch {
                let m = Colegiaturas.mensaje(de: error, respaldo: "No pudimos traer tus avisos. Revisa tu conexión.")
                self.siSigue(token) { var e = $0; e.cargandoAvisos = false; e.errorAvisos = m; return e }
            }
        }
    }

    /// Marca leído al instante en pantalla y avisa al servidor; si falla, vuelve a pedir la bandeja real.
    func marcarAvisoLeido(_ avisoId: String) {
        guard let tenant = estado.sesion?.tenantId else { return }
        let ahora = ISO8601DateFormatter().string(from: Date())
        publicar { var e = $0; e.avisos = e.avisos?.map { MisAvisos.marcado($0, id: avisoId, en: ahora) }; return e }
        Task {
            do {
                try await self.fuente.marcarAvisoLeido(tenantId: tenant, avisoId: avisoId)
            } catch {
                self.cargarAvisos()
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

    /// Abre la tarea a pantalla completa y pide su detalle (lo que ya se sabe se ve desde el primer instante).
    func abrirTarea(_ t: TareaQueSigue) {
        cerrarMaterial()
        publicar { var e = $0
            e.tareaAbiertaId = t.tareaId; e.detalleTarea = nil; e.errorDetalle = nil; e.errorAlMaestro = nil; e.errorMaterial = nil
            e.bajandoMaterial = nil; e.escribiendoAlMaestro = false
            return e
        }
        cargarDetalle(t)
    }

    func cargarDetalle(_ t: TareaQueSigue) {
        guard let tenant = estado.sesion?.tenantId else { return }
        let token = estado.sesion?.token
        publicar { var e = $0; e.cargandoDetalle = true; e.errorDetalle = nil; return e }
        Task {
            do {
                let d = try await self.fuente.detalleDeTarea(tenantId: tenant, cursoId: t.cursoId, tareaId: t.tareaId)
                self.siSigue(token) { var e = $0
                    guard e.tareaAbiertaId == t.tareaId else { return e }
                    e.cargandoDetalle = false; e.detalleTarea = d; return e
                }
            } catch {
                let m = Colegiaturas.mensaje(de: error, respaldo: "No pudimos traer las instrucciones. Revisa tu conexión.")
                self.siSigue(token) { var e = $0
                    guard e.tareaAbiertaId == t.tareaId else { return e }
                    e.cargandoDetalle = false; e.errorDetalle = m; return e
                }
            }
        }
    }

    /// Le escribe al maestro de esa tarea; `alLlegar` limpia el campo solo si el mensaje llegó.
    func escribirAlMaestro(_ t: TareaQueSigue, cuerpo: String, alLlegar: @escaping () -> Void) {
        let texto = cuerpo.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let tenant = estado.sesion?.tenantId, !texto.isEmpty, !estado.escribiendoAlMaestro else { return }
        let token = estado.sesion?.token
        publicar { var e = $0; e.escribiendoAlMaestro = true; e.errorAlMaestro = nil; return e }
        Task {
            do {
                // El servidor acepta hasta 1,000 caracteres; el campo ya no deja escribir más.
                let todos = try await self.fuente.escribirAlMaestro(tenantId: tenant, tareaId: t.tareaId, cuerpo: String(texto.prefix(1000)))
                self.siSigue(token) { var e = $0
                    e.escribiendoAlMaestro = false
                    if e.tareaAbiertaId == t.tareaId, e.detalleTarea?.tareaId == t.tareaId { e.detalleTarea?.comentarios = todos; e.detalleTarea?.comentariosFallaron = false }
                    return e
                }
                DispatchQueue.main.async { if self.estado.tareaAbiertaId == t.tareaId { alLlegar() } }
            } catch {
                let m = Colegiaturas.mensaje(de: error, respaldo: "No se mandó tu mensaje. Inténtalo de nuevo.")
                self.siSigue(token) { var e = $0
                    e.escribiendoAlMaestro = false
                    if e.tareaAbiertaId == t.tareaId { e.errorAlMaestro = m }
                    return e
                }
            }
        }
    }

    /// Baja el archivo de un material y lo deja listo para la vista previa del sistema.
    func abrirMaterial(_ m: MaterialDeTarea) {
        guard let tenant = estado.sesion?.tenantId, estado.bajandoMaterial == nil, let tareaId = estado.tareaAbiertaId else { return }
        let token = estado.sesion?.token
        publicar { var e = $0; e.bajandoMaterial = m.id; e.errorMaterial = nil; return e }
        Task {
            do {
                let a = try await self.fuente.bajarMaterial(tenantId: tenant, material: m)
                // Si ya se salió de esa tarea, el archivo no se abre encima de otra: se borra.
                let sigue = self.estado.tareaAbiertaId == tareaId && self.estado.bajandoMaterial == m.id
                if !sigue { try? FileManager.default.removeItem(at: a.url.deletingLastPathComponent()); return }
                self.siSigue(token) { var e = $0; e.bajandoMaterial = nil; e.materialParaAbrir = a; return e }
            } catch {
                let t = Colegiaturas.mensaje(de: error, respaldo: "No pudimos bajar el archivo. Revisa tu conexión.")
                self.siSigue(token) { var e = $0
                    guard e.tareaAbiertaId == tareaId, e.bajandoMaterial == m.id else { return e }
                    e.bajandoMaterial = nil; e.errorMaterial = t; return e
                }
            }
        }
    }

    /// Al cerrar la vista previa se borra el archivo: era una copia temporal.
    func cerrarMaterial() {
        if let a = estado.materialParaAbrir { try? FileManager.default.removeItem(at: a.url.deletingLastPathComponent()) }
        publicar { var e = $0; e.materialParaAbrir = nil; return e }
    }

    func cerrarTarea() {
        cerrarMaterial()
        publicar { var e = $0
            e.detalleTarea = nil; e.tareaAbiertaId = nil; e.cargandoDetalle = false; e.errorDetalle = nil; e.errorAlMaestro = nil
            e.errorMaterial = nil; e.bajandoMaterial = nil; e.escribiendoAlMaestro = false
            return e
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

    /// Abre la pantalla de calificar de una tarea; las entregas se piden al entrar.
    func abrirCalificar(_ tarea: TareaPorCalificar) {
        guard estado.sesion?.tenantId != nil else { return }
        publicar {
            var e = $0
            e.calificando = tarea; e.entregas = nil; e.errorEntregas = nil; e.calificandoAlumno = nil
            e.guardandoNota = false; e.errorNota = nil; e.avisoNota = nil; e.huboNotas = false
            return e
        }
        cargarEntregas()
    }

    func cargarEntregas() {
        guard let tarea = estado.calificando, let tenant = estado.sesion?.tenantId else { return }
        let token = estado.sesion?.token
        publicar { var e = $0; e.cargandoEntregas = true; e.errorEntregas = nil; return e }
        Task {
            do {
                let r = try await self.fuente.entregasDeLaTarea(tenantId: tenant, tareaId: tarea.tareaId)
                // Si ya la cerró (o abrió otra), esta respuesta es de otra pantalla.
                self.siSigue(token) {
                    var e = $0
                    if e.calificando?.tareaId == tarea.tareaId { e.entregas = r; e.cargandoEntregas = false }
                    return e
                }
            } catch {
                let m = Colegiaturas.mensaje(de: error, respaldo: "No pudimos traer las entregas. Revisa tu conexión.")
                self.siSigue(token) {
                    var e = $0
                    if e.calificando?.tareaId == tarea.tareaId { e.cargandoEntregas = false; e.errorEntregas = m }
                    return e
                }
            }
        }
    }

    func elegirAlumno(_ alumnoId: String) {
        guard let fila = estado.entregas?.filas.first(where: { $0.alumnoId == alumnoId }),
              !estado.guardandoNota, Calificar.sePuedeCalificar(fila) else { return }
        publicar { var e = $0; e.calificandoAlumno = alumnoId; e.errorNota = nil; e.avisoNota = nil; return e }
    }

    /// Del editor a la lista, sin guardar. Nunca a medio guardado.
    func volverALaLista() {
        guard !estado.guardandoNota else { return }
        publicar { var e = $0; e.calificandoAlumno = nil; e.errorNota = nil; return e }
    }

    /// «Saltar»: al siguiente por calificar sin guardar este.
    func saltarAlumno() {
        guard let actual = estado.calificandoAlumno, !estado.guardandoNota else { return }
        let siguiente = estado.entregas.flatMap { Calificar.siguiente($0.filas, despuesDe: actual) }
        publicar { var e = $0; e.calificandoAlumno = siguiente; e.errorNota = nil; e.avisoNota = nil; return e }
    }

    /// Guarda la nota y/o la retroalimentación de un alumno. Idempotente en el
    /// servidor (mandar lo mismo deja lo mismo), así que reintentar tras un corte
    /// es seguro; aquí se evita el doble toque. Al guardar, si era de los
    /// pendientes, pasa solo al siguiente: es el flujo rápido de calificar.
    func guardarNota(alumnoId: String, cambios: PorGuardar) {
        guard let tenant = estado.sesion?.tenantId, let tarea = estado.calificando,
              let fila = estado.entregas?.filas.first(where: { $0.alumnoId == alumnoId }),
              !estado.guardandoNota else { return }
        let token = estado.sesion?.token
        publicar { var e = $0; e.guardandoNota = true; e.errorNota = nil; e.avisoNota = nil; return e }
        Task {
            do {
                let g = try await self.fuente.calificar(tenantId: tenant, tareaId: tarea.tareaId, fila: fila, cambios: cambios)
                self.siSigue(token) {
                    var e = $0
                    guard e.calificando?.tareaId == tarea.tareaId, let entregas = e.entregas else {
                        e.guardandoNota = false
                        return e
                    }
                    let filas = Calificar.aplicarGuardado(entregas.filas, alumnoId: alumnoId, g)
                    // Solo en el flujo de calificar se avanza; corregir una nota ya puesta regresa a la lista.
                    let sigue = Calificar.estado(fila) == .porCalificar ? Calificar.siguiente(filas, despuesDe: alumnoId) : nil
                    e.entregas = EntregasParaCalificar(
                        tareaId: entregas.tareaId, titulo: entregas.titulo, curso: entregas.curso, grupo: entregas.grupo,
                        venceEn: entregas.venceEn, conRubrica: entregas.conRubrica, zona: entregas.zona, filas: filas
                    )
                    e.guardandoNota = false
                    e.calificandoAlumno = sigue
                    e.avisoNota = Calificar.textoDeGuardado(nombre: fila.nombre, g)
                    e.huboNotas = true
                    return e
                }
            } catch {
                let sinNada = error is ErrorCalificar
                let sinRespuesta = Colegiaturas.codigo(de: error) == nil && !sinNada
                let m: String
                if sinRespuesta {
                    m = "Sin conexión: no sabemos si se guardó. Toca Reintentar; repetirlo es seguro."
                } else if sinNada {
                    m = "Esta entrega no se puede calificar desde el teléfono. Ábrela en la página del colegio."
                } else {
                    m = Colegiaturas.mensaje(de: error, respaldo: "No se pudo guardar. Inténtalo de nuevo.")
                }
                self.siSigue(token) { var e = $0; e.guardandoNota = false; e.errorNota = m; return e }
            }
        }
    }

    func cerrarAvisoNota() {
        publicar { var e = $0; e.avisoNota = nil; return e }
    }

    /// Vuelve a «Mi jornada»; si se calificó algo, la cuenta de «por calificar» se pone al día.
    func cerrarCalificar() {
        guard !estado.guardandoNota else { return }
        let hubo = estado.huboNotas
        publicar {
            var e = $0
            e.calificando = nil; e.entregas = nil; e.cargandoEntregas = false; e.errorEntregas = nil
            e.calificandoAlumno = nil; e.errorNota = nil; e.avisoNota = nil; e.huboNotas = false
            return e
        }
        if hubo { cargarJornada() }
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
