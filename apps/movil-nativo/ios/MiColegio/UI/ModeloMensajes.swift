import Foundation
import Combine

/// Lo que hay en pantalla de «Mensajes». Espejo, en forma, de `EstadoPortal`.
struct EstadoMensajes: Equatable {

    // La lista de conversaciones. `nil` = todavía no se pide.
    var conversaciones: [ConversacionDeLista]?
    var cargandoLista = false
    var cargandoMasLista = false
    var errorLista: String?
    var listaSinPermiso = false
    /// Lo que se ve es lo último que se descargó: no hubo señal en la última petición.
    var listaSinConexion = false
    var hayMasConversaciones = false
    var paginaDeLista = 1
    /// Para la insignia de la pestaña; se mantiene aunque la lista no esté abierta.
    var totalNoLeidos = 0

    // «Nuevo mensaje»
    var contactos: ContactosDeMensajes?
    var cargandoContactos = false
    var errorContactos: String?

    // La conversación abierta (una a la vez)
    var claveAbierta: String?
    var abierta: ConversacionAbierta?
    /// Lo que el servidor confirmó, de más viejo a más nuevo.
    var mensajes: [MensajeDeChat] = []
    var cargandoConversacion = false
    var errorConversacion: String?
    var conversacionNoDisponible = false
    var conversacionSinConexion = false
    var hayMasAnteriores = false
    var cargandoAnteriores = false
    var errorAnteriores: String?
    /// Cada vez que llegan mensajes anteriores sube en uno; con `anclaDeAnteriores`
    /// la pantalla vuelve a poner a la vista el mensaje que estaba arriba.
    var cargasDeAnteriores = 0
    var anclaDeAnteriores: String?

    /// Lo que se escribió y el servidor todavía no confirmó, de todas las conversaciones.
    var salida: [MensajeEnSalida] = []

    // Acciones sobre la conversación
    var ocultando = false
    var reportando = false
    var errorReporte: String?
    /// Un renglón de resultado («Reporte enviado…», «No se pudo ocultar…»).
    var avisoDeAccion: String?
    var avisoDeAccionEsError = false
}

/// El estado de los mensajes directos.
///
/// Mismo molde que `ModeloPortal`, a propósito y por las mismas razones:
/// inyección por constructor (se prueba sin red ni llavero), sin `@MainActor`
/// (no se puede compilar aquí y ese atributo depende del modo de concurrencia),
/// y **toda** escritura de `estado` pasa por `publicar(_:)`, que salta al hilo
/// principal. Las respuestas tardías de otra sesión se descartan con `siSigue`.
///
/// ── Qué hace distinto un mensaje ──
///
/// · **Envío optimista con `clienteId`.** Lo escrito sale al instante en la
///   burbuja y se manda con un UUID. Si no hay señal, queda «No se envió» con
///   «Reintentar», y reintentar manda el MISMO UUID: el servidor devuelve el
///   mensaje que ya guardó en vez de escribir otro. Nunca se duplica.
/// · **La salida vive aparte** de lo descargado: una actualización no la toca y
///   sobrevive a cerrar la pantalla.
/// · **Sin disco.** Nada de lo que escribe una familia se guarda en el teléfono:
///   «sin señal» enseña lo último que se descargó mientras la app siga abierta.
final class ModeloMensajes: ObservableObject {

    @Published private(set) var estado = EstadoMensajes()

    private let fuente: FuenteDeMensajes
    private let almacen: AlmacenDeSesion
    private let ahora: () -> Date
    private let nuevoId: () -> String

    init(
        fuente: FuenteDeMensajes,
        almacen: AlmacenDeSesion,
        ahora: @escaping () -> Date = { Date() },
        nuevoId: @escaping () -> String = { UUID().uuidString }
    ) {
        self.fuente = fuente
        self.almacen = almacen
        self.ahora = ahora
        self.nuevoId = nuevoId
    }

    /// ¿La cuenta es de un maestro? Cambia los textos de «Nuevo mensaje».
    var esMaestro: Bool { almacen.leer()?.rol == "DOCENTE" }

    // MARK: - Sesión

    /// Borra todo: otra familia puede entrar en el mismo teléfono.
    func reiniciar() {
        publicar { _ in EstadoMensajes() }
    }

    /// Al entrar o cambiar de cuenta: se vacía y, si la cuenta escribe mensajes, se trae la insignia.
    func alCambiarDeSesion() {
        reiniciar()
        guard let rol = almacen.leer()?.rol, rol == "TUTOR" || rol == "DOCENTE" else { return }
        cargarResumen()
    }

    /// Al volver a la app.
    func alVolver() {
        guard let rol = almacen.leer()?.rol, rol == "TUTOR" || rol == "DOCENTE" else { return }
        cargarResumen()
    }

    /// Solo la cifra de la insignia: una petición pequeña, sin errores a la vista.
    func cargarResumen() {
        guard let s = sesionActual() else { return }
        Task {
            do {
                let n = try await self.fuente.noLeidos(tenantId: s.tenant)
                self.siSigue(s.token) { estado in var e = estado; e.totalNoLeidos = n; return e }
            } catch {
                // La insignia es de cortesía: si falla, se queda la que había.
            }
        }
    }

    // MARK: - La lista

    func cargarLista() {
        guard !estado.cargandoLista else { return }
        Task { await self.traerLista() }
    }

    /// Para `.refreshable`: espera a que termine para que el círculo gire el tiempo justo.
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
            let p = try await fuente.conversaciones(tenantId: s.tenant, pagina: 1)
            siSigue(s.token) { estado in
                var e = estado
                e.conversaciones = p.items
                e.paginaDeLista = 1
                e.hayMasConversaciones = p.hayMas
                e.totalNoLeidos = p.totalNoLeidos
                e.cargandoLista = false
                e.errorLista = nil
                e.listaSinConexion = false
                e.listaSinPermiso = false
                return e
            }
        } catch {
            let fallo = Mensajeria.clasificar(error)
            let texto = Mensajeria.textoDeError(error, respaldo: "No pudimos traer tus mensajes. Inténtalo de nuevo.")
            siSigue(s.token) { estado in
                var e = estado
                e.cargandoLista = false
                switch fallo {
                case .sinConexion:
                    e.listaSinConexion = true
                    // Con datos a la vista basta el aviso de «sin conexión»; sin datos hace falta la pantalla de error.
                    e.errorLista = e.conversaciones == nil ? texto : nil
                case .sinPermiso:
                    e.listaSinPermiso = true
                default:
                    e.errorLista = texto
                }
                return e
            }
        }
    }

    func cargarMasConversaciones() {
        guard let s = sesionActual(), estado.hayMasConversaciones, !estado.cargandoMasLista, !estado.cargandoLista else { return }
        let siguiente = estado.paginaDeLista + 1
        publicar { estado in var e = estado; e.cargandoMasLista = true; return e }
        Task {
            do {
                let p = try await self.fuente.conversaciones(tenantId: s.tenant, pagina: siguiente)
                self.siSigue(s.token) { estado in
                    var e = estado
                    let ya = Set((e.conversaciones ?? []).map { $0.id })
                    e.conversaciones = (e.conversaciones ?? []) + p.items.filter { !ya.contains($0.id) }
                    e.paginaDeLista = siguiente
                    e.hayMasConversaciones = p.hayMas
                    e.cargandoMasLista = false
                    return e
                }
            } catch {
                let texto = Mensajeria.textoDeError(error, respaldo: "No pudimos traer más conversaciones.")
                self.siSigue(s.token) { estado in
                    var e = estado
                    e.cargandoMasLista = false
                    e.avisoDeAccion = texto
                    e.avisoDeAccionEsError = true
                    return e
                }
            }
        }
    }

    /// Oculta una conversación desde la lista (deslizar). No se borra: la otra persona y la escuela la conservan.
    func ocultarDeLaLista(_ id: String) {
        guard let s = sesionActual() else { return }
        Task {
            do {
                try await self.fuente.ocultarConversacion(tenantId: s.tenant, conversacionId: id)
                self.siSigue(s.token) { estado in
                    var e = estado
                    if let previa = e.conversaciones?.first(where: { $0.id == id }) {
                        e.totalNoLeidos = max(0, e.totalNoLeidos - previa.noLeidos)
                    }
                    e.conversaciones = e.conversaciones?.filter { $0.id != id }
                    return e
                }
            } catch {
                let texto = Mensajeria.textoDeError(error, respaldo: "No se pudo ocultar la conversación. Inténtalo de nuevo.")
                self.siSigue(s.token) { estado in
                    var e = estado
                    e.avisoDeAccion = texto
                    e.avisoDeAccionEsError = true
                    return e
                }
            }
        }
    }

    // MARK: - Nuevo mensaje

    func cargarContactos() {
        guard let s = sesionActual() else {
            publicar { estado in var e = estado; e.errorContactos = Textos.hijosSinTenant; return e }
            return
        }
        publicar { estado in var e = estado; e.cargandoContactos = true; e.errorContactos = nil; return e }
        Task {
            do {
                let c = try await self.fuente.contactos(tenantId: s.tenant)
                self.siSigue(s.token) { estado in var e = estado; e.contactos = c; e.cargandoContactos = false; return e }
            } catch {
                let texto = Mensajeria.textoDeError(error, respaldo: "No pudimos traer tus contactos. Inténtalo de nuevo.")
                self.siSigue(s.token) { estado in var e = estado; e.cargandoContactos = false; e.errorContactos = texto; return e }
            }
        }
    }

    // MARK: - Una conversación

    /// Abre (o vuelve a la vista de) una conversación. Si ya era la abierta, solo se pone al día.
    func abrir(_ ref: ReferenciaDeConversacion) {
        guard let s = sesionActual() else { return }
        if estado.claveAbierta == ref.clave {
            ponerAlDia(silencioso: true)
            return
        }
        let inicial = ConversacionAbierta(
            id: ref.conversacionId,
            contraparte: ContraparteDeMensajes(id: ref.contraparteId, nombre: ref.nombre, detalle: ref.detalle),
            puedeEscribir: true,
            motivoBloqueo: nil,
            avisoEscuela: Mensajeria.avisoDeLaEscuela
        )
        let existe = ref.conversacionId != nil
        publicar { estado in
            var e = estado
            e.claveAbierta = ref.clave
            e.abierta = inicial
            e.mensajes = []
            e.cargandoConversacion = existe
            e.errorConversacion = nil
            e.conversacionNoDisponible = false
            e.conversacionSinConexion = false
            e.hayMasAnteriores = false
            e.cargandoAnteriores = false
            e.errorAnteriores = nil
            e.anclaDeAnteriores = nil
            e.errorReporte = nil
            e.avisoDeAccion = nil
            return e
        }
        guard let id = ref.conversacionId else { return }
        Task {
            await self.traerConversacion(tenant: s.tenant, token: s.token, id: id, clave: ref.clave, inicial: true, silencioso: false)
        }
    }

    /// Cada pocos segundos mientras la conversación está a la vista: mensajes nuevos y «visto».
    func actualizarConversacion() {
        ponerAlDia(silencioso: true)
    }

    /// «Reintentar» de la pantalla de error.
    func recargarConversacion() {
        ponerAlDia(silencioso: false)
    }

    private func ponerAlDia(silencioso: Bool) {
        guard let s = sesionActual(), let clave = estado.claveAbierta, let id = estado.abierta?.id else { return }
        let inicial = estado.mensajes.first(where: { $0.servidorId != nil }) == nil
        if !silencioso {
            publicar { estado in var e = estado; e.cargandoConversacion = true; e.errorConversacion = nil; return e }
        }
        Task {
            await self.traerConversacion(tenant: s.tenant, token: s.token, id: id, clave: clave, inicial: inicial, silencioso: silencioso)
        }
    }

    private func traerConversacion(tenant: String, token: String, id: String, clave: String, inicial: Bool, silencioso: Bool) async {
        do {
            let pagina = try await fuente.abrir(tenantId: tenant, conversacionId: id, antes: nil)
            siSigue(token) { estado in
                // Si ya cerró esta pantalla y abrió otra, la respuesta es de la anterior.
                guard estado.claveAbierta == clave else { return estado }
                var e = estado
                e.abierta = pagina.conversacion
                e.mensajes = Mensajeria.unirRecientes(actuales: e.mensajes, servidor: pagina.mensajes)
                // Solo la primera carga dice si hay más atrás: una actualización trae la página más nueva
                // y ya se pueden haber bajado otras anteriores.
                if inicial { e.hayMasAnteriores = pagina.hayMas }
                e.cargandoConversacion = false
                e.errorConversacion = nil
                e.conversacionSinConexion = false
                e.conversacionNoDisponible = false
                return e
            }
            if Mensajeria.hayNoLeidosDeLaOtraParte(pagina.mensajes) {
                marcarLeida(tenant: tenant, token: token, id: id)
            }
        } catch {
            let fallo = Mensajeria.clasificar(error)
            let texto = Mensajeria.textoDeError(error, respaldo: "No pudimos abrir la conversación. Inténtalo de nuevo.")
            siSigue(token) { estado in
                guard estado.claveAbierta == clave else { return estado }
                var e = estado
                e.cargandoConversacion = false
                switch fallo {
                case .sinConexion:
                    e.conversacionSinConexion = true
                    if e.mensajes.isEmpty && !silencioso { e.errorConversacion = texto }
                case .noExiste, .sinPermiso:
                    e.conversacionNoDisponible = true
                default:
                    if !silencioso { e.errorConversacion = texto }
                }
                return e
            }
        }
    }

    /// Los de la otra persona pasan a «visto» para ella; la insignia baja.
    private func marcarLeida(tenant: String, token: String, id: String) {
        Task {
            do {
                try await self.fuente.marcarLeida(tenantId: tenant, conversacionId: id)
                self.siSigue(token) { estado in
                    var e = estado
                    if let previa = e.conversaciones?.first(where: { $0.id == id }), previa.noLeidos > 0 {
                        e.totalNoLeidos = max(0, e.totalNoLeidos - previa.noLeidos)
                        e.conversaciones = e.conversaciones?.map { (c: ConversacionDeLista) -> ConversacionDeLista in
                            guard c.id == id else { return c }
                            var copia = c
                            copia.noLeidos = 0
                            return copia
                        }
                    }
                    return e
                }
                self.cargarResumen()
            } catch {
                // De mejor esfuerzo: la siguiente actualización lo vuelve a intentar.
            }
        }
    }

    /// «Cargar mensajes anteriores».
    func cargarAnteriores() {
        guard let s = sesionActual(), let clave = estado.claveAbierta, let id = estado.abierta?.id,
              estado.hayMasAnteriores, !estado.cargandoAnteriores,
              let antes = Mensajeria.primerIdDelServidor(estado.mensajes) else { return }
        let ancla = estado.mensajes.first?.clave
        publicar { estado in var e = estado; e.cargandoAnteriores = true; e.errorAnteriores = nil; return e }
        Task {
            do {
                let p = try await self.fuente.abrir(tenantId: s.tenant, conversacionId: id, antes: antes)
                self.siSigue(s.token) { estado in
                    guard estado.claveAbierta == clave else { return estado }
                    var e = estado
                    e.mensajes = Mensajeria.unirAnteriores(actuales: e.mensajes, anteriores: p.mensajes)
                    e.hayMasAnteriores = p.hayMas
                    e.cargandoAnteriores = false
                    e.anclaDeAnteriores = ancla
                    e.cargasDeAnteriores += 1
                    return e
                }
            } catch {
                let texto = Mensajeria.textoDeError(error, respaldo: "No pudimos traer los mensajes anteriores. Inténtalo de nuevo.")
                self.siSigue(s.token) { estado in
                    guard estado.claveAbierta == clave else { return estado }
                    var e = estado
                    e.cargandoAnteriores = false
                    e.errorAnteriores = texto
                    return e
                }
            }
        }
    }

    // MARK: - Escribir

    /// ¿Se puede mandar otro mensaje ahora? Una conversación nueva admite un envío a la vez:
    /// el segundo espera a que el primero la haya creado.
    var puedeEnviar: Bool {
        guard let abierta = estado.abierta, abierta.puedeEscribir, let clave = estado.claveAbierta else { return false }
        if abierta.id == nil {
            return !estado.salida.contains { $0.claveDeConversacion == clave && $0.mensaje.envio == .enviando }
        }
        return true
    }

    /// Manda un mensaje. Devuelve `false` si no se aceptó (vacío, demasiado largo, no se puede escribir):
    /// la pantalla solo vacía el campo cuando devuelve `true`.
    @discardableResult
    func enviar(_ texto: String) -> Bool {
        guard case let .valido(cuerpo) = Mensajeria.validarMensaje(texto),
              puedeEnviar, let clave = estado.claveAbierta, let abierta = estado.abierta else { return false }
        let clienteId = nuevoId()
        let item = MensajeEnSalida(
            claveDeConversacion: clave,
            conversacionId: abierta.id,
            contraparteId: abierta.contraparte.id,
            mensaje: Mensajeria.crearPendiente(cuerpo: cuerpo, clienteId: clienteId, ahora: ahora()),
            motivo: nil
        )
        publicar { estado in var e = estado; e.salida.append(item); e.avisoDeAccion = nil; return e }
        transmitir(item)
        return true
    }

    /// «Reintentar»: el MISMO `clienteId`. Si el primero sí había llegado, el servidor devuelve ese mensaje.
    func reintentar(_ clave: String) {
        guard let i = estado.salida.firstIndex(where: { $0.mensaje.clave == clave }),
              estado.salida[i].mensaje.envio == .fallido else { return }
        var item = estado.salida[i]
        item.mensaje.envio = .enviando
        item.motivo = nil
        let nuevo = item
        publicar { estado in
            var e = estado
            if let j = e.salida.firstIndex(where: { $0.mensaje.clave == clave }) { e.salida[j] = nuevo }
            return e
        }
        transmitir(nuevo)
    }

    /// «Descartar» un mensaje que no se envió.
    func descartar(_ clave: String) {
        publicar { estado in
            var e = estado
            e.salida.removeAll { $0.mensaje.clave == clave && $0.mensaje.envio != .enviando }
            return e
        }
    }

    private func transmitir(_ item: MensajeEnSalida) {
        guard let s = sesionActual(), let clienteId = item.mensaje.clienteId else { return }
        Task {
            do {
                let servidor: MensajeDeChat
                var idDeLaConversacion = item.conversacionId
                if let id = item.conversacionId {
                    servidor = try await self.fuente.enviar(
                        tenantId: s.tenant, conversacionId: id, cuerpo: item.mensaje.cuerpo, clienteId: clienteId
                    )
                } else {
                    let r = try await self.fuente.iniciar(
                        tenantId: s.tenant, contraparteId: item.contraparteId, cuerpo: item.mensaje.cuerpo, clienteId: clienteId
                    )
                    idDeLaConversacion = r.conversacionId
                    servidor = r.mensaje
                }
                let confirmado = Mensajeria.confirmar(item.mensaje, con: servidor)
                let conversacionId = idDeLaConversacion
                self.siSigue(s.token) { estado in
                    var e = estado
                    e.salida.removeAll { $0.mensaje.clienteId == clienteId }
                    if e.claveAbierta == item.claveDeConversacion {
                        if let id = conversacionId, e.abierta?.id == nil {
                            e.abierta = e.abierta?.conId(id)
                        }
                        e.mensajes = Mensajeria.insertar(confirmado, en: e.mensajes)
                    }
                    return e
                }
            } catch {
                let fallo = Mensajeria.clasificar(error)
                // Sin respuesta no hay motivo que dar: la señal se cortó y el mensaje puede haber llegado.
                let motivo: String? = fallo == .sinConexion
                    ? nil
                    : Mensajeria.textoDeError(error, respaldo: "No se pudo enviar. Inténtalo de nuevo.")
                self.siSigue(s.token) { estado in
                    var e = estado
                    if let i = e.salida.firstIndex(where: { $0.mensaje.clienteId == clienteId }) {
                        e.salida[i].mensaje.envio = .fallido
                        e.salida[i].motivo = motivo
                    }
                    // El vínculo con la familia terminó mientras se escribía: el servidor ya dio el motivo.
                    if fallo == .sinPermiso, e.claveAbierta == item.claveDeConversacion {
                        e.abierta = e.abierta?.bloqueada(motivo)
                    }
                    return e
                }
            }
        }
    }

    // MARK: - Ocultar y reportar

    /// Oculta un mensaje para mí (no se borra). Con confirmación en la pantalla.
    func ocultarMensaje(_ clave: String) {
        guard let s = sesionActual(), let id = estado.abierta?.id,
              let mensajeId = estado.mensajes.first(where: { $0.clave == clave })?.servidorId else { return }
        Task {
            do {
                try await self.fuente.ocultarMensaje(tenantId: s.tenant, conversacionId: id, mensajeId: mensajeId)
                self.siSigue(s.token) { estado in
                    var e = estado
                    e.mensajes.removeAll { $0.clave == clave }
                    return e
                }
            } catch {
                let texto = Mensajeria.textoDeError(error, respaldo: "No se pudo ocultar el mensaje. Inténtalo de nuevo.")
                self.siSigue(s.token) { estado in
                    var e = estado
                    e.avisoDeAccion = texto
                    e.avisoDeAccionEsError = true
                    return e
                }
            }
        }
    }

    /// Oculta la conversación abierta; al terminar, la pantalla se cierra.
    func ocultarConversacionAbierta(alTerminar: @escaping () -> Void) {
        guard let s = sesionActual(), let id = estado.abierta?.id, let clave = estado.claveAbierta, !estado.ocultando else { return }
        publicar { estado in var e = estado; e.ocultando = true; return e }
        Task {
            do {
                try await self.fuente.ocultarConversacion(tenantId: s.tenant, conversacionId: id)
                self.siSigue(s.token) { estado in
                    var e = estado
                    e.ocultando = false
                    if let previa = e.conversaciones?.first(where: { $0.id == id }) {
                        e.totalNoLeidos = max(0, e.totalNoLeidos - previa.noLeidos)
                    }
                    e.conversaciones = e.conversaciones?.filter { $0.id != id }
                    e.salida.removeAll { $0.claveDeConversacion == clave }
                    return e
                }
                self.enPrincipal(alTerminar)
            } catch {
                let texto = Mensajeria.textoDeError(error, respaldo: "No se pudo ocultar la conversación. Inténtalo de nuevo.")
                self.siSigue(s.token) { estado in
                    var e = estado
                    e.ocultando = false
                    e.avisoDeAccion = texto
                    e.avisoDeAccionEsError = true
                    return e
                }
            }
        }
    }

    /// «Reportar»: descripción de 1 a 1000 caracteres. Solo entonces la dirección puede leer la conversación.
    func reportar(_ descripcion: String, alTerminar: @escaping () -> Void) {
        guard let s = sesionActual(), let id = estado.abierta?.id, !estado.reportando else { return }
        switch Mensajeria.validarReporte(descripcion) {
        case .vacio:
            publicar { estado in var e = estado; e.errorReporte = "Cuéntale a la dirección qué pasó."; return e }
        case let .demasiadoLargo(sobran):
            let texto = "El reporte admite hasta \(Mensajeria.limiteDeReporte) caracteres: te sobran \(sobran)."
            publicar { estado in var e = estado; e.errorReporte = texto; return e }
        case let .valido(texto):
            publicar { estado in var e = estado; e.reportando = true; e.errorReporte = nil; return e }
            Task {
                do {
                    let r = try await self.fuente.reportar(tenantId: s.tenant, conversacionId: id, descripcion: texto)
                    self.siSigue(s.token) { estado in
                        var e = estado
                        e.reportando = false
                        e.avisoDeAccion = r.yaReportada ? TextosDeMensajes.reporteYaEnviado : TextosDeMensajes.reporteEnviado
                        e.avisoDeAccionEsError = false
                        return e
                    }
                    self.enPrincipal(alTerminar)
                } catch {
                    let m = Mensajeria.textoDeError(error, respaldo: "No se pudo enviar el reporte. Inténtalo de nuevo.")
                    self.siSigue(s.token) { estado in var e = estado; e.reportando = false; e.errorReporte = m; return e }
                }
            }
        }
    }

    func limpiarErrorDeReporte() {
        publicar { estado in var e = estado; e.errorReporte = nil; return e }
    }

    func cerrarAvisoDeAccion() {
        publicar { estado in var e = estado; e.avisoDeAccion = nil; e.avisoDeAccionEsError = false; return e }
    }

    // MARK: - Cocina interna

    private func sesionActual() -> (tenant: String, token: String)? {
        guard let s = almacen.leer(), let tenant = s.tenantId, !tenant.isEmpty else { return nil }
        return (tenant, s.token)
    }

    /// Escribe el resultado solo si la sesión sigue siendo la que lo pidió: en un
    /// teléfono compartido, la respuesta tardía de una familia no puede quedar
    /// en la pantalla de la siguiente.
    private func siSigue(_ token: String, _ cambio: @escaping (EstadoMensajes) -> EstadoMensajes) {
        publicar { [weak self] actual in
            guard let self = self, self.almacen.leer()?.token == token else { return actual }
            return cambio(actual)
        }
    }

    /// La única puerta por la que se escribe `estado` (ver `ModeloPortal.publicar`).
    private func publicar(_ cambio: @escaping (EstadoMensajes) -> EstadoMensajes) {
        if Thread.isMainThread {
            estado = cambio(estado)
        } else {
            DispatchQueue.main.async { [weak self] in
                guard let self = self else { return }
                self.estado = cambio(self.estado)
            }
        }
    }

    private func enPrincipal(_ accion: @escaping () -> Void) {
        if Thread.isMainThread {
            accion()
        } else {
            DispatchQueue.main.async(execute: accion)
        }
    }
}
