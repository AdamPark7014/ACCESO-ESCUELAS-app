import Foundation
import Combine

/// Lo que hay en pantalla de «Comunicados» (TUTOR y ALUMNO).
struct EstadoComunicados: Equatable {

    // La bandeja. `nil` = todavía no se pide.
    var lista: [ComunicadoDeLista]?
    var cargandoLista = false
    var cargandoMas = false
    var errorLista: String?
    var sinPermiso = false
    /// Lo que se ve es lo último que se descargó: no hubo señal en la última petición.
    var sinConexion = false
    var hayMas = false
    var pagina = 1
    /// Cuántos faltan por leer en TODA la bandeja (la cifra del servidor, no la de la página).
    var sinLeer = 0
    /// Los que piden «Enterado» y faltan: el pendiente que «Hoy» de la familia pone en su mosaico.
    var porConfirmar = 0
    /// «Hoy» pidió abrir este comunicado; la bandeja lo empuja al aparecer y lo olvida.
    var pedidoDeAbrir: String?

    // El comunicado abierto
    var detalleId: String?
    var detalle: ComunicadoDetalle?
    var cargandoDetalle = false
    var errorDetalle: String?
    var detalleNoDisponible = false
    var detalleSinConexion = false
    var confirmando = false
    var errorEnterado: String?

    // Adjuntos
    /// El adjunto que se está bajando; `nil` = ninguno.
    var descargando: String?
    var errorAdjunto: String?
    /// El adjunto ya bajado, listo para QuickLook.
    var archivo: ArchivoDescargado?
}

/// El estado de los comunicados recibidos.
///
/// Mismo molde que `ModeloMensajes` (ver su documentación). Lo propio de aquí:
///
/// · **Abrir es leer.** Al cargar el detalle se marca leído en el servidor; la
///   fila de la bandeja y la cifra de «sin leer» se ajustan al instante.
/// · **«Enterado» es idempotente** en el servidor (la primera hora no se pisa),
///   así que reintentar tras un corte es seguro.
/// · **Los adjuntos** se bajan con el token (no hay rutas públicas) a un archivo
///   temporal con protección de datos, y se borra al cerrar la vista previa.
final class ModeloComunicados: ObservableObject {

    @Published private(set) var estado = EstadoComunicados()

    private let fuente: FuenteDeComunicados
    private let almacen: AlmacenDeSesion

    init(fuente: FuenteDeComunicados, almacen: AlmacenDeSesion) {
        self.fuente = fuente
        self.almacen = almacen
    }

    // MARK: - Sesión

    /// Borra todo (y los archivos temporales): otra familia puede entrar en el mismo teléfono.
    func reiniciar() {
        if let archivo = estado.archivo { fuente.descartar(archivo) }
        publicar { _ in EstadoComunicados() }
    }

    /// Al entrar o cambiar de cuenta: se vacía y, si la cuenta recibe comunicados, se trae la bandeja
    /// (de ahí sale la cifra de la insignia).
    func alCambiarDeSesion() {
        reiniciar()
        guard let rol = almacen.leer()?.rol, rol == "TUTOR" || rol == "ALUMNO" else { return }
        cargarLista()
    }

    func alVolver() {
        guard let rol = almacen.leer()?.rol, rol == "TUTOR" || rol == "ALUMNO" else { return }
        cargarLista()
    }

    // MARK: - La bandeja

    func cargarLista() {
        guard !estado.cargandoLista else { return }
        Task { await self.traerLista() }
    }

    func recargarLista() async {
        await traerLista()
    }

    private func traerLista() async {
        guard let s = sesionActual() else {
            publicar { estado in var e = estado; e.errorLista = Textos.hijosSinTenant; return e }
            return
        }
        publicar { estado in var e = estado; e.cargandoLista = true; return e }
        do {
            let p = try await fuente.bandeja(tenantId: s.tenant, pagina: 1)
            siSigue(s.token) { estado in
                var e = estado
                e.lista = p.items
                e.pagina = 1
                e.hayMas = p.hayMas
                e.sinLeer = p.sinLeer
                e.porConfirmar = p.porConfirmar
                e.cargandoLista = false
                e.errorLista = nil
                e.sinConexion = false
                e.sinPermiso = false
                return e
            }
        } catch {
            let fallo = Mensajeria.clasificar(error)
            let texto = Mensajeria.textoDeError(error, respaldo: "No pudimos traer los comunicados. Inténtalo de nuevo.")
            siSigue(s.token) { estado in
                var e = estado
                e.cargandoLista = false
                switch fallo {
                case .sinConexion:
                    e.sinConexion = true
                    e.errorLista = e.lista == nil ? texto : nil
                case .sinPermiso:
                    e.sinPermiso = true
                default:
                    e.errorLista = texto
                }
                return e
            }
        }
    }

    func cargarMas() {
        guard let s = sesionActual(), estado.hayMas, !estado.cargandoMas, !estado.cargandoLista else { return }
        let siguiente = estado.pagina + 1
        publicar { estado in var e = estado; e.cargandoMas = true; return e }
        Task {
            do {
                let p = try await self.fuente.bandeja(tenantId: s.tenant, pagina: siguiente)
                self.siSigue(s.token) { estado in
                    var e = estado
                    let ya = Set((e.lista ?? []).map { $0.id })
                    e.lista = (e.lista ?? []) + p.items.filter { !ya.contains($0.id) }
                    e.pagina = siguiente
                    e.hayMas = p.hayMas
                    e.sinLeer = p.sinLeer
                    e.porConfirmar = p.porConfirmar
                    e.cargandoMas = false
                    return e
                }
            } catch {
                let texto = Mensajeria.textoDeError(error, respaldo: "No pudimos traer más comunicados.")
                self.siSigue(s.token) { estado in
                    var e = estado
                    e.cargandoMas = false
                    e.errorLista = texto
                    return e
                }
            }
        }
    }

    // MARK: - Abrir desde «Hoy»

    /// «Hoy» quiere abrir el primero que pide «Enterado»: la bandeja lo empuja al aparecer.
    func pedirAbrirPorConfirmar() {
        guard let c = Comunicados.primeroPorConfirmar(estado.lista) else { return }
        publicar { estado in var e = estado; e.pedidoDeAbrir = c.id; return e }
    }

    func olvidarPedidoDeAbrir() {
        publicar { estado in var e = estado; e.pedidoDeAbrir = nil; return e }
    }

    // MARK: - Un comunicado

    /// Abre el detalle y, si estaba sin leer, lo marca leído.
    func abrirDetalle(_ id: String) {
        guard let s = sesionActual() else { return }
        publicar { estado in
            var e = estado
            if e.detalleId != id {
                e.detalleId = id
                e.detalle = nil
            }
            e.cargandoDetalle = e.detalle == nil
            e.errorDetalle = nil
            e.detalleNoDisponible = false
            e.detalleSinConexion = false
            e.errorEnterado = nil
            e.errorAdjunto = nil
            return e
        }
        Task {
            do {
                let d = try await self.fuente.detalle(tenantId: s.tenant, id: id)
                self.siSigue(s.token) { estado in
                    guard estado.detalleId == id else { return estado }
                    var e = estado
                    e.detalle = d
                    e.cargandoDetalle = false
                    return e
                }
                if d.leidoEn == nil { self.marcarLeido(tenant: s.tenant, token: s.token, id: id) }
            } catch {
                let fallo = Mensajeria.clasificar(error)
                let texto = Mensajeria.textoDeError(error, respaldo: "No pudimos abrir el comunicado. Inténtalo de nuevo.")
                self.siSigue(s.token) { estado in
                    guard estado.detalleId == id else { return estado }
                    var e = estado
                    e.cargandoDetalle = false
                    switch fallo {
                    case .sinConexion:
                        e.detalleSinConexion = true
                        if e.detalle == nil { e.errorDetalle = texto }
                    case .noExiste, .sinPermiso:
                        e.detalleNoDisponible = true
                    default:
                        e.errorDetalle = texto
                    }
                    return e
                }
            }
        }
    }

    /// «Reintentar» de la pantalla de error.
    func recargarDetalle() {
        guard let id = estado.detalleId else { return }
        abrirDetalle(id)
    }

    private func marcarLeido(tenant: String, token: String, id: String) {
        Task {
            do {
                let acuse = try await self.fuente.marcarLeido(tenantId: tenant, id: id)
                let leidoEn = acuse.leidoEn ?? Mensajeria.iso(Date())
                self.siSigue(token) { estado in
                    var e = estado
                    // Solo baja la cifra si la fila estaba sin leer: abrirlo dos veces no la baja dos.
                    let descuento = Comunicados.descuentoDeSinLeer(e.lista, id: id)
                    e.sinLeer = max(0, e.sinLeer - descuento)
                    e.lista = e.lista.map { Comunicados.marcarLeido($0, id: id, leidoEn: leidoEn) }
                    if e.detalleId == id, var d = e.detalle {
                        d.leidoEn = d.leidoEn ?? leidoEn
                        e.detalle = d
                    }
                    return e
                }
            } catch {
                // De mejor esfuerzo: la próxima vez que lo abra se vuelve a intentar.
            }
        }
    }

    /// ¿Se puede pulsar «Enterado» ahora?
    var puedeConfirmar: Bool {
        guard let d = estado.detalle else { return false }
        return Comunicados.puedeConfirmar(d) && !estado.confirmando
    }

    /// «Enterado». Idempotente en el servidor: reintentar tras un corte no repite nada.
    func confirmarEnterado() {
        guard let s = sesionActual(), puedeConfirmar, let id = estado.detalleId else { return }
        publicar { estado in var e = estado; e.confirmando = true; e.errorEnterado = nil; return e }
        Task {
            do {
                let acuse = try await self.fuente.enterado(tenantId: s.tenant, id: id)
                self.siSigue(s.token) { estado in
                    var e = estado
                    e.confirmando = false
                    // `puedeConfirmar` aseguró que faltaba: baja uno, nunca de cero.
                    e.porConfirmar = max(0, e.porConfirmar - 1)
                    let descuento = Comunicados.descuentoDeSinLeer(e.lista, id: id)
                    e.sinLeer = max(0, e.sinLeer - descuento)
                    e.lista = e.lista.map { Comunicados.marcarEnterado($0, id: id, acuse: acuse) }
                    if e.detalleId == id, var d = e.detalle {
                        d.leidoEn = d.leidoEn ?? acuse.leidoEn
                        d.enteradoEn = d.enteradoEn ?? acuse.enteradoEn
                        e.detalle = d
                    }
                    return e
                }
            } catch {
                let sinRespuesta = Mensajeria.clasificar(error) == .sinConexion
                let texto = sinRespuesta
                    ? "Sin conexión: no se guardó tu «Enterado». Inténtalo de nuevo; repetirlo es seguro."
                    : Mensajeria.textoDeError(error, respaldo: "No se pudo guardar tu «Enterado». Inténtalo de nuevo.")
                self.siSigue(s.token) { estado in var e = estado; e.confirmando = false; e.errorEnterado = texto; return e }
            }
        }
    }

    // MARK: - Adjuntos

    /// Baja el adjunto con el token; al terminar queda en `estado.archivo` y la pantalla lo muestra.
    func verAdjunto(_ adjunto: AdjuntoDeComunicado) {
        guard let s = sesionActual(), let id = estado.detalleId, estado.descargando == nil else { return }
        publicar { estado in var e = estado; e.descargando = adjunto.id; e.errorAdjunto = nil; return e }
        Task {
            do {
                let a = try await self.fuente.descargarAdjunto(tenantId: s.tenant, comunicadoId: id, adjunto: adjunto)
                self.siSigue(s.token) { estado in
                    var e = estado
                    e.descargando = nil
                    e.archivo = a
                    return e
                }
            } catch {
                let texto = Mensajeria.textoDeError(error, respaldo: "No pudimos bajar el archivo. Revisa tu conexión e inténtalo de nuevo.")
                self.siSigue(s.token) { estado in var e = estado; e.descargando = nil; e.errorAdjunto = texto; return e }
            }
        }
    }

    /// Al cerrar la vista previa: se borra el archivo temporal.
    func cerrarArchivo() {
        guard let archivo = estado.archivo else { return }
        fuente.descartar(archivo)
        publicar { estado in var e = estado; e.archivo = nil; return e }
    }

    // MARK: - Cocina interna

    private func sesionActual() -> (tenant: String, token: String)? {
        guard let s = almacen.leer(), let tenant = s.tenantId, !tenant.isEmpty else { return nil }
        return (tenant, s.token)
    }

    private func siSigue(_ token: String, _ cambio: @escaping (EstadoComunicados) -> EstadoComunicados) {
        publicar { [weak self] actual in
            guard let self = self, self.almacen.leer()?.token == token else { return actual }
            return cambio(actual)
        }
    }

    private func publicar(_ cambio: @escaping (EstadoComunicados) -> EstadoComunicados) {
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
