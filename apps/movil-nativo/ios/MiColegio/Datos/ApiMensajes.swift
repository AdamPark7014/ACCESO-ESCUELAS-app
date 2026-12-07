import Foundation

/* ══════════════════════════════════════════════════════════════════════════
   EL CONTRATO CON EL SERVIDOR: MENSAJES DIRECTOS Y COMUNICADOS

   Espejo a mano de `ConversacionesController` y `ComunicadosController`
   (`apps/api/src/escuela/comunicacion/`) y de los `return` de sus servicios.
   Las mismas reglas que `ApiEscuela.swift`: solo lo que la pantalla usa, y
   opcional todo lo que no sea estrictamente necesario, porque un campo que
   falta en un `Decodable` no opcional tumba la respuesta entera.

   Las fechas viajan como texto y se quedan como texto; `RelojEscolar` las
   interpreta con la zona del colegio.

   El cuerpo de un mensaje nunca se registra ni se imprime: este archivo no
   tiene un solo `print`.
   ══════════════════════════════════════════════════════════════════════════ */

// MARK: - DTO de conversaciones

struct ContraparteDto: Decodable {
    let id: String
    let nombre: String
    let detalle: String?
}

struct UltimoMensajeDto: Decodable {
    let extracto: String
    let creadoEn: String
    let mio: Bool
    let visto: Bool?
}

struct ConversacionDeListaDto: Decodable {
    let id: String
    let contraparte: ContraparteDto
    let ultimo: UltimoMensajeDto?
    let noLeidos: Int?
}

/// `GET conversaciones`.
struct PaginaDeConversacionesDto: Decodable {
    let totalNoLeidos: Int?
    let total: Int?
    let pagina: Int?
    let porPagina: Int?
    let items: [ConversacionDeListaDto]?
}

/// Distinto de `ContactoDto` (contactos de emergencia de la ficha, en `ApiEscuela.swift`).
struct ContactoDeMensajesDto: Decodable {
    let id: String
    let nombre: String
    let detalle: String?
    let conversacionId: String?
}

/// `GET conversaciones/contactos`.
struct ContactosDto: Decodable {
    let contactos: [ContactoDeMensajesDto]?
    let sinCuenta: Int?
}

/// `GET conversaciones/resumen`.
struct ResumenDeMensajesDto: Decodable {
    let noLeidos: Int?
}

struct MensajeDto: Decodable {
    let id: String
    let mio: Bool
    let cuerpo: String
    let creadoEn: String
    let leidoEn: String?
}

struct ConversacionAbiertaDto: Decodable {
    let id: String
    let contraparte: ContraparteDto
    let puedeEscribir: Bool?
    let motivoBloqueo: String?
    let avisoEscuela: String?
}

/// `GET conversaciones/:id`.
struct PaginaDeMensajesDto: Decodable {
    let conversacion: ConversacionAbiertaDto
    let mensajes: [MensajeDto]?
    let hayMas: Bool?
}

/// `POST conversaciones`.
struct RespuestaDeIniciarDto: Decodable {
    let conversacionId: String
    let mensaje: MensajeDto
}

/// `POST conversaciones/:id/reportar`.
struct RespuestaDeReporteDto: Decodable {
    let yaReportada: Bool?
}

struct PeticionDeMensaje: Encodable {
    let cuerpo: String
    let clienteId: String
}

struct PeticionDeIniciar: Encodable {
    let contraparteId: String
    let cuerpo: String
    let clienteId: String
}

struct PeticionDeReporte: Encodable {
    let descripcion: String
}

// MARK: - DTO de comunicados

struct AutorDeComunicadoDto: Decodable {
    let nombre: String
    let etiquetaRol: String?
}

struct ComunicadoDeListaDto: Decodable {
    let id: String
    let titulo: String
    let extracto: String?
    let autor: AutorDeComunicadoDto
    let creadoEn: String
    let pideConfirmacion: Bool?
    let leidoEn: String?
    let enteradoEn: String?
    /// En la lista el servidor manda solo cuántos son.
    let adjuntos: Int?
}

/// `GET comunicados`.
struct PaginaDeComunicadosDto: Decodable {
    let total: Int?
    let sinLeer: Int?
    /// Los que piden «Enterado» y esta cuenta aún no lo da (todas las páginas).
    let porConfirmar: Int?
    let pagina: Int?
    let porPagina: Int?
    let items: [ComunicadoDeListaDto]?
}

struct AdjuntoDeComunicadoDto: Decodable {
    let id: String
    let nombre: String
    let tipo: String?
    let bytes: Int?
}

/// `GET comunicados/:id`.
struct ComunicadoDetalleDto: Decodable {
    let id: String
    let titulo: String
    let cuerpo: String
    let autor: AutorDeComunicadoDto
    let creadoEn: String
    let pideConfirmacion: Bool?
    let destinos: [String]?
    /// En el detalle son los archivos (en la lista era un número).
    let adjuntos: [AdjuntoDeComunicadoDto]?
    let leidoEn: String?
    let enteradoEn: String?
}

/// `POST comunicados/:id/leido` y `…/enterado`.
struct AcuseDeComunicadoDto: Decodable {
    let leidoEn: String?
    let enteradoEn: String?
}

// MARK: - Los clientes

/// Mensajes directos (DOCENTE y TUTOR).
struct ApiConversaciones {
    private let cliente: ClienteApi

    init(cliente: ClienteApi) { self.cliente = cliente }

    func lista(tenantId: String, pagina: Int) async throws -> PaginaDeConversacionesDto {
        let datos = try await cliente.obtener(
            "tenants/\(rutaCodificada(tenantId))/conversaciones",
            consulta: pagina > 1 ? ["pagina": String(pagina)] : [:]
        )
        return try leerJson(PaginaDeConversacionesDto.self, datos)
    }

    func resumen(tenantId: String) async throws -> ResumenDeMensajesDto {
        let datos = try await cliente.obtener("tenants/\(rutaCodificada(tenantId))/conversaciones/resumen")
        return try leerJson(ResumenDeMensajesDto.self, datos)
    }

    func contactos(tenantId: String) async throws -> ContactosDto {
        let datos = try await cliente.obtener("tenants/\(rutaCodificada(tenantId))/conversaciones/contactos")
        return try leerJson(ContactosDto.self, datos)
    }

    /// `antes` = id del mensaje más viejo que ya se tiene: trae los anteriores.
    func abrir(tenantId: String, conversacionId: String, antes: String?) async throws -> PaginaDeMensajesDto {
        let datos = try await cliente.obtener(
            "tenants/\(rutaCodificada(tenantId))/conversaciones/\(rutaCodificada(conversacionId))",
            consulta: antes.map { ["antes": $0] } ?? [:]
        )
        return try leerJson(PaginaDeMensajesDto.self, datos)
    }

    /// Crea o reutiliza la conversación y manda el primer mensaje. Idempotente por `clienteId`.
    func iniciar(tenantId: String, _ cuerpo: PeticionDeIniciar) async throws -> RespuestaDeIniciarDto {
        let datos = try await cliente.publicar("tenants/\(rutaCodificada(tenantId))/conversaciones", cuerpo: cuerpo)
        return try leerJson(RespuestaDeIniciarDto.self, datos)
    }

    /// Idempotente por `clienteId`: reintentar tras un corte devuelve el mensaje que ya quedó, sin escribir otro.
    func enviar(tenantId: String, conversacionId: String, _ cuerpo: PeticionDeMensaje) async throws -> MensajeDto {
        let datos = try await cliente.publicar(
            "tenants/\(rutaCodificada(tenantId))/conversaciones/\(rutaCodificada(conversacionId))/mensajes",
            cuerpo: cuerpo
        )
        return try leerJson(MensajeDto.self, datos)
    }

    func marcarLeida(tenantId: String, conversacionId: String) async throws {
        _ = try await cliente.publicar(
            "tenants/\(rutaCodificada(tenantId))/conversaciones/\(rutaCodificada(conversacionId))/leido",
            cuerpo: [String: String]()
        )
    }

    func ocultar(tenantId: String, conversacionId: String) async throws {
        _ = try await cliente.publicar(
            "tenants/\(rutaCodificada(tenantId))/conversaciones/\(rutaCodificada(conversacionId))/ocultar",
            cuerpo: [String: String]()
        )
    }

    func ocultarMensaje(tenantId: String, conversacionId: String, mensajeId: String) async throws {
        _ = try await cliente.publicar(
            "tenants/\(rutaCodificada(tenantId))/conversaciones/\(rutaCodificada(conversacionId))/mensajes/\(rutaCodificada(mensajeId))/ocultar",
            cuerpo: [String: String]()
        )
    }

    func reportar(tenantId: String, conversacionId: String, _ cuerpo: PeticionDeReporte) async throws -> RespuestaDeReporteDto {
        let datos = try await cliente.publicar(
            "tenants/\(rutaCodificada(tenantId))/conversaciones/\(rutaCodificada(conversacionId))/reportar",
            cuerpo: cuerpo
        )
        return try leerJson(RespuestaDeReporteDto.self, datos)
    }
}

/// Comunicados recibidos (TUTOR y ALUMNO).
struct ApiComunicados {
    private let cliente: ClienteApi

    init(cliente: ClienteApi) { self.cliente = cliente }

    func bandeja(tenantId: String, pagina: Int) async throws -> PaginaDeComunicadosDto {
        let datos = try await cliente.obtener(
            "tenants/\(rutaCodificada(tenantId))/comunicados",
            consulta: pagina > 1 ? ["pagina": String(pagina)] : [:]
        )
        return try leerJson(PaginaDeComunicadosDto.self, datos)
    }

    func detalle(tenantId: String, id: String) async throws -> ComunicadoDetalleDto {
        let datos = try await cliente.obtener("tenants/\(rutaCodificada(tenantId))/comunicados/\(rutaCodificada(id))")
        return try leerJson(ComunicadoDetalleDto.self, datos)
    }

    /// Idempotente: abrirlo otra vez no mueve la hora.
    func marcarLeido(tenantId: String, id: String) async throws -> AcuseDeComunicadoDto {
        let datos = try await cliente.publicar("tenants/\(rutaCodificada(tenantId))/comunicados/\(rutaCodificada(id))/leido", cuerpo: [String: String]())
        return try leerJson(AcuseDeComunicadoDto.self, datos)
    }

    /// Idempotente. 422 si el comunicado no pedía confirmación.
    func enterado(tenantId: String, id: String) async throws -> AcuseDeComunicadoDto {
        let datos = try await cliente.publicar("tenants/\(rutaCodificada(tenantId))/comunicados/\(rutaCodificada(id))/enterado", cuerpo: [String: String]())
        return try leerJson(AcuseDeComunicadoDto.self, datos)
    }

    /// El archivo, descifrado por el servidor al vuelo. Siempre con el token: no hay rutas públicas.
    func adjunto(tenantId: String, id: String, adjuntoId: String) async throws -> Data {
        try await cliente.descargar("tenants/\(rutaCodificada(tenantId))/comunicados/\(rutaCodificada(id))/adjuntos/\(rutaCodificada(adjuntoId))")
    }
}

// MARK: - Del DTO al dominio

extension ContraparteDto {
    func aDominio() -> ContraparteDeMensajes {
        ContraparteDeMensajes(id: id, nombre: nombre, detalle: detalle ?? "")
    }
}

extension MensajeDto {
    func aDominio() -> MensajeDeChat {
        MensajeDeChat(
            clave: id, servidorId: id, clienteId: nil, mio: mio,
            cuerpo: cuerpo, creadoEn: creadoEn, leidoEn: leidoEn, envio: .enviado
        )
    }
}

extension PaginaDeConversacionesDto {
    func aDominio() -> PaginaDeConversaciones {
        let filas: [ConversacionDeLista] = (items ?? []).map { (c: ConversacionDeListaDto) -> ConversacionDeLista in
            let ultimo: UltimoMensaje? = c.ultimo.map {
                UltimoMensaje(extracto: $0.extracto, creadoEn: $0.creadoEn, mio: $0.mio, visto: $0.visto ?? false)
            }
            return ConversacionDeLista(
                id: c.id, contraparte: c.contraparte.aDominio(), ultimo: ultimo, noLeidos: max(c.noLeidos ?? 0, 0)
            )
        }
        return PaginaDeConversaciones(
            totalNoLeidos: max(totalNoLeidos ?? 0, 0), total: total ?? filas.count,
            pagina: pagina ?? 1, porPagina: porPagina ?? 50, items: filas
        )
    }
}

extension ContactosDto {
    func aDominio() -> ContactosDeMensajes {
        ContactosDeMensajes(
            contactos: (contactos ?? []).map {
                ContactoDeMensajes(id: $0.id, nombre: $0.nombre, detalle: $0.detalle ?? "", conversacionId: $0.conversacionId)
            },
            sinCuenta: max(sinCuenta ?? 0, 0)
        )
    }
}

extension PaginaDeMensajesDto {
    func aDominio() -> PaginaDeMensajes {
        let puede = conversacion.puedeEscribir ?? true
        let abierta = ConversacionAbierta(
            id: conversacion.id,
            contraparte: conversacion.contraparte.aDominio(),
            puedeEscribir: puede,
            motivoBloqueo: puede ? nil : (conversacion.motivoBloqueo ?? Mensajeria.motivoDeBloqueoPorOmision),
            avisoEscuela: conversacion.avisoEscuela ?? Mensajeria.avisoDeLaEscuela
        )
        return PaginaDeMensajes(
            conversacion: abierta,
            mensajes: (mensajes ?? []).map { $0.aDominio() },
            hayMas: hayMas ?? false
        )
    }
}

extension AutorDeComunicadoDto {
    func aDominio() -> AutorDeComunicado {
        AutorDeComunicado(nombre: nombre, etiquetaRol: etiquetaRol ?? "")
    }
}

extension PaginaDeComunicadosDto {
    func aDominio() -> PaginaDeComunicados {
        let filas: [ComunicadoDeLista] = (items ?? []).map { (c: ComunicadoDeListaDto) -> ComunicadoDeLista in
            ComunicadoDeLista(
                id: c.id, titulo: c.titulo, extracto: c.extracto ?? "", autor: c.autor.aDominio(),
                creadoEn: c.creadoEn, pideConfirmacion: c.pideConfirmacion ?? false,
                leidoEn: c.leidoEn, enteradoEn: c.enteradoEn, adjuntos: max(c.adjuntos ?? 0, 0)
            )
        }
        return PaginaDeComunicados(
            total: total ?? filas.count, sinLeer: max(sinLeer ?? 0, 0),
            pagina: pagina ?? 1, porPagina: porPagina ?? 30, items: filas,
            porConfirmar: max(porConfirmar ?? 0, 0)
        )
    }
}

extension ComunicadoDetalleDto {
    func aDominio() -> ComunicadoDetalle {
        ComunicadoDetalle(
            id: id, titulo: titulo, cuerpo: cuerpo, autor: autor.aDominio(), creadoEn: creadoEn,
            pideConfirmacion: pideConfirmacion ?? false, destinos: destinos ?? [],
            adjuntos: (adjuntos ?? []).map {
                AdjuntoDeComunicado(id: $0.id, nombre: $0.nombre, tipo: $0.tipo ?? "application/octet-stream", bytes: max($0.bytes ?? 0, 0))
            },
            leidoEn: leidoEn, enteradoEn: enteradoEn
        )
    }
}

extension AcuseDeComunicadoDto {
    func aDominio() -> AcuseDeComunicado { AcuseDeComunicado(leidoEn: leidoEn, enteradoEn: enteradoEn) }
}

// MARK: - Cocina del archivo

/// El identificador entra en la ruta, así que se codifica (igual que `segmento` de `ApiEscuela`).
private func rutaCodificada(_ valor: String) -> String {
    valor.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? valor
}

private func leerJson<T: Decodable>(_ tipo: T.Type, _ datos: Data) throws -> T {
    do {
        return try JSONDecoder().decode(tipo, from: datos)
    } catch {
        throw ErrorApi.decodificacion(error)
    }
}
