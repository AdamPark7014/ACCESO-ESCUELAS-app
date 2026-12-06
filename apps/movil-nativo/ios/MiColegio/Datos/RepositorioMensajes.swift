import Foundation

/// De dónde salen los mensajes directos. Se inyecta por constructor, igual que
/// `FuenteDelPortal`, para que el modelo se pueda probar sin red y sin llavero.
/// Va aparte de `FuenteDelPortal` a propósito: ese protocolo ya es grande y
/// cada fuente falsa de las pruebas existentes tendría que aprender métodos que
/// no usa.
protocol FuenteDeMensajes {
    func conversaciones(tenantId: String, pagina: Int) async throws -> PaginaDeConversaciones
    /// Cuántos mensajes sin leer hay en total (para la insignia de la pestaña).
    func noLeidos(tenantId: String) async throws -> Int
    func contactos(tenantId: String) async throws -> ContactosDeMensajes
    /// `antes` = id del mensaje más viejo que ya se tiene.
    func abrir(tenantId: String, conversacionId: String, antes: String?) async throws -> PaginaDeMensajes
    /// Primer mensaje a un contacto sin conversación. Idempotente por `clienteId`.
    func iniciar(tenantId: String, contraparteId: String, cuerpo: String, clienteId: String) async throws -> RespuestaDeIniciar
    /// Idempotente por `clienteId`: el reintento devuelve el mensaje que ya quedó.
    func enviar(tenantId: String, conversacionId: String, cuerpo: String, clienteId: String) async throws -> MensajeDeChat
    func marcarLeida(tenantId: String, conversacionId: String) async throws
    func ocultarConversacion(tenantId: String, conversacionId: String) async throws
    func ocultarMensaje(tenantId: String, conversacionId: String, mensajeId: String) async throws
    func reportar(tenantId: String, conversacionId: String, descripcion: String) async throws -> RespuestaDeReporte
}

final class RepositorioMensajes: FuenteDeMensajes {

    private let api: ApiConversaciones

    init(almacen: AlmacenDeSesion) {
        // El token se pregunta en cada petición (ver `ClienteApi`).
        self.api = ApiConversaciones(cliente: ClienteApi(proveedorDeToken: { almacen.token() }))
    }

    init(api: ApiConversaciones) { self.api = api }

    func conversaciones(tenantId: String, pagina: Int) async throws -> PaginaDeConversaciones {
        try await api.lista(tenantId: tenantId, pagina: pagina).aDominio()
    }

    func noLeidos(tenantId: String) async throws -> Int {
        let r = try await api.resumen(tenantId: tenantId)
        return max(r.noLeidos ?? 0, 0)
    }

    func contactos(tenantId: String) async throws -> ContactosDeMensajes {
        try await api.contactos(tenantId: tenantId).aDominio()
    }

    func abrir(tenantId: String, conversacionId: String, antes: String?) async throws -> PaginaDeMensajes {
        try await api.abrir(tenantId: tenantId, conversacionId: conversacionId, antes: antes).aDominio()
    }

    func iniciar(tenantId: String, contraparteId: String, cuerpo: String, clienteId: String) async throws -> RespuestaDeIniciar {
        let r = try await api.iniciar(
            tenantId: tenantId,
            PeticionDeIniciar(contraparteId: contraparteId, cuerpo: cuerpo, clienteId: clienteId)
        )
        return RespuestaDeIniciar(conversacionId: r.conversacionId, mensaje: r.mensaje.aDominio())
    }

    func enviar(tenantId: String, conversacionId: String, cuerpo: String, clienteId: String) async throws -> MensajeDeChat {
        try await api.enviar(
            tenantId: tenantId, conversacionId: conversacionId,
            PeticionDeMensaje(cuerpo: cuerpo, clienteId: clienteId)
        ).aDominio()
    }

    func marcarLeida(tenantId: String, conversacionId: String) async throws {
        try await api.marcarLeida(tenantId: tenantId, conversacionId: conversacionId)
    }

    func ocultarConversacion(tenantId: String, conversacionId: String) async throws {
        try await api.ocultar(tenantId: tenantId, conversacionId: conversacionId)
    }

    func ocultarMensaje(tenantId: String, conversacionId: String, mensajeId: String) async throws {
        try await api.ocultarMensaje(tenantId: tenantId, conversacionId: conversacionId, mensajeId: mensajeId)
    }

    func reportar(tenantId: String, conversacionId: String, descripcion: String) async throws -> RespuestaDeReporte {
        let r = try await api.reportar(tenantId: tenantId, conversacionId: conversacionId, PeticionDeReporte(descripcion: descripcion))
        return RespuestaDeReporte(yaReportada: r.yaReportada ?? false)
    }
}

// MARK: - Comunicados

protocol FuenteDeComunicados {
    func bandeja(tenantId: String, pagina: Int) async throws -> PaginaDeComunicados
    func detalle(tenantId: String, id: String) async throws -> ComunicadoDetalle
    func marcarLeido(tenantId: String, id: String) async throws -> AcuseDeComunicado
    func enterado(tenantId: String, id: String) async throws -> AcuseDeComunicado
    /// Baja el adjunto con el token y lo deja en un archivo temporal para verlo.
    func descargarAdjunto(tenantId: String, comunicadoId: String, adjunto: AdjuntoDeComunicado) async throws -> ArchivoDescargado
    /// Borra el archivo temporal y su carpeta. Se llama al cerrar la vista previa.
    func descartar(_ archivo: ArchivoDescargado)
}

final class RepositorioComunicados: FuenteDeComunicados {

    private let api: ApiComunicados

    init(almacen: AlmacenDeSesion) {
        self.api = ApiComunicados(cliente: ClienteApi(proveedorDeToken: { almacen.token() }))
    }

    init(api: ApiComunicados) { self.api = api }

    func bandeja(tenantId: String, pagina: Int) async throws -> PaginaDeComunicados {
        try await api.bandeja(tenantId: tenantId, pagina: pagina).aDominio()
    }

    func detalle(tenantId: String, id: String) async throws -> ComunicadoDetalle {
        try await api.detalle(tenantId: tenantId, id: id).aDominio()
    }

    func marcarLeido(tenantId: String, id: String) async throws -> AcuseDeComunicado {
        try await api.marcarLeido(tenantId: tenantId, id: id).aDominio()
    }

    func enterado(tenantId: String, id: String) async throws -> AcuseDeComunicado {
        try await api.enterado(tenantId: tenantId, id: id).aDominio()
    }

    func descargarAdjunto(tenantId: String, comunicadoId: String, adjunto: AdjuntoDeComunicado) async throws -> ArchivoDescargado {
        let datos = try await api.adjunto(tenantId: tenantId, id: comunicadoId, adjuntoId: adjunto.id)
        let nombre = Comunicados.nombreParaGuardar(nombre: adjunto.nombre, tipo: adjunto.tipo)
        // Una carpeta propia por descarga: dos adjuntos con el mismo nombre no se pisan,
        // y borrar la carpeta borra el archivo sin tocar nada más.
        let carpeta = FileManager.default.temporaryDirectory
            .appendingPathComponent("comunicados", isDirectory: true)
            .appendingPathComponent(UUID().uuidString, isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: carpeta, withIntermediateDirectories: true)
            let destino = carpeta.appendingPathComponent(nombre, isDirectory: false)
            // Protegido mientras el teléfono esté bloqueado: es el documento de una familia.
            try datos.write(to: destino, options: [.atomic, .completeFileProtection])
            return ArchivoDescargado(url: destino, nombre: nombre)
        } catch {
            try? FileManager.default.removeItem(at: carpeta)
            throw ErrorApi.transporte(error)
        }
    }

    func descartar(_ archivo: ArchivoDescargado) {
        let carpeta = archivo.url.deletingLastPathComponent()
        try? FileManager.default.removeItem(at: carpeta)
    }
}
