import Foundation

/* ══════════════════════════════════════════════════════════════════════════
   COMUNICADOS DE LA ESCUELA Y «ENTERADO»: LA PARTE PURA

   Lo que recibe una familia (TUTOR) o un alumno con cuenta (ALUMNO). Redactar y
   ver quién leyó es cosa de la web: en el teléfono no aplica esta ronda.

   Espejo de `GET comunicados` y `GET comunicados/:id` de `ComunicadosService`.
   ══════════════════════════════════════════════════════════════════════════ */

// MARK: - Tipos

struct AutorDeComunicado: Equatable {
    let nombre: String
    /// «Dirección», «Maestro», «Administración»: lo escribe el servidor.
    let etiquetaRol: String
}

/// Una fila de la bandeja.
struct ComunicadoDeLista: Equatable, Identifiable {
    let id: String
    let titulo: String
    let extracto: String
    let autor: AutorDeComunicado
    let creadoEn: String
    let pideConfirmacion: Bool
    /// `nil` = sin leer.
    var leidoEn: String?
    /// `nil` = no ha confirmado.
    var enteradoEn: String?
    /// Cuántos archivos lleva (en la lista el servidor manda solo la cuenta).
    let adjuntos: Int
}

struct AdjuntoDeComunicado: Equatable, Identifiable {
    let id: String
    let nombre: String
    /// El tipo real (`application/pdf`, `image/jpeg`…), el que verificó el servidor.
    let tipo: String
    let bytes: Int
}

struct ComunicadoDetalle: Equatable {
    let id: String
    let titulo: String
    let cuerpo: String
    let autor: AutorDeComunicado
    let creadoEn: String
    let pideConfirmacion: Bool
    /// A quién iba: «3.º A», «Primaria».
    let destinos: [String]
    let adjuntos: [AdjuntoDeComunicado]
    var leidoEn: String?
    var enteradoEn: String?
}

struct PaginaDeComunicados: Equatable {
    let total: Int
    /// Cuántos faltan por leer en TODA la bandeja, no solo en esta página.
    let sinLeer: Int
    let pagina: Int
    let porPagina: Int
    let items: [ComunicadoDeLista]
    /// Los que piden «Enterado» y aún no lo tienen, en toda la bandeja (lo cuenta la API).
    var porConfirmar: Int = 0

    var hayMas: Bool { pagina * porPagina < total }
}

/// Lo que contesta `POST comunicados/:id/leido` y `…/enterado`.
struct AcuseDeComunicado: Equatable {
    let leidoEn: String?
    let enteradoEn: String?
}

/// Un adjunto ya bajado a un archivo temporal, listo para QuickLook.
struct ArchivoDescargado: Equatable, Identifiable {
    let url: URL
    let nombre: String
    var id: String { url.absoluteString }
}

/// A qué comunicado se navega (valor de la ruta de `NavigationStack`). `Identifiable`
/// para poder abrirlo también en una hoja (`.sheet(item:)`).
struct ReferenciaDeComunicado: Hashable, Identifiable {
    let id: String
}

/// Cómo va un comunicado para quien lo recibe.
enum EstadoDeAcuse: Equatable {
    case sinLeer
    /// Leído y no pedía confirmación (o ya no hace falta).
    case leido
    /// Leído, pide «Enterado» y falta.
    case porConfirmar
    case enterado
}

/// La etiqueta que lleva una fila de la bandeja, además del punto de «sin leer».
enum InsigniaDeComunicado: Equatable {
    case ninguna
    case pideEnterado
    case enterado
}

// MARK: - Textos

enum TextosDeComunicados {
    static let titulo = "Comunicados"
    static let tituloDelDetalle = "Comunicado"
    static let cargando = "Cargando comunicados…"
    static let vacioTitulo = "No hay comunicados"
    static let vacioCuerpo = "Cuando la escuela mande uno, lo verás aquí."
    static let sinPermiso = "Tu cuenta no tiene acceso a los comunicados. Si crees que es un error, habla con la dirección del colegio."
    static let sinConexion = "Sin conexión. Revisa tu señal e inténtalo de nuevo."
    static let sinConexionConDatos = "Sin conexión. Estás viendo lo último que se descargó."
    static let noDisponible = "Este comunicado ya no está disponible."
    static let pideEnterado = "Pide enterado"
    static let enterado = "Enterado"
    static let botonEnterado = "Enterado"
    static let confirmaExplicacion = "La escuela pidió que confirmes que lo leíste."
    static let archivosAdjuntos = "Archivos adjuntos"
    static let abrirDesdeAviso = "Abrir el comunicado"
    static let entradaDesdeAvisos = "Comunicados de la escuela"

    static func enteradoEl(_ fecha: String) -> String { "Enterado el \(fecha)" }
    static func sinLeer(_ n: Int) -> String { n == 1 ? "1 sin leer" : "\(n) sin leer" }
    static func adjuntos(_ n: Int) -> String { n == 1 ? "1 archivo adjunto" : "\(n) archivos adjuntos" }
}

// MARK: - La lógica

enum Comunicados {

    static func estado(pideConfirmacion: Bool, leidoEn: String?, enteradoEn: String?) -> EstadoDeAcuse {
        if enteradoEn != nil { return .enterado }
        if leidoEn == nil { return .sinLeer }
        return pideConfirmacion ? .porConfirmar : .leido
    }

    static func estado(_ c: ComunicadoDeLista) -> EstadoDeAcuse {
        estado(pideConfirmacion: c.pideConfirmacion, leidoEn: c.leidoEn, enteradoEn: c.enteradoEn)
    }

    static func estado(_ d: ComunicadoDetalle) -> EstadoDeAcuse {
        estado(pideConfirmacion: d.pideConfirmacion, leidoEn: d.leidoEn, enteradoEn: d.enteradoEn)
    }

    /// La etiqueta de la fila: «Pide enterado» mientras falte, «Enterado» cuando ya confirmó, nada si no lo pidió.
    static func insignia(_ c: ComunicadoDeLista) -> InsigniaDeComunicado {
        if c.enteradoEn != nil { return .enterado }
        return c.pideConfirmacion ? .pideEnterado : .ninguna
    }

    /// Lo que lee VoiceOver de una fila de la bandeja.
    static func etiquetaDeFila(_ c: ComunicadoDeLista) -> String {
        var partes: [String] = []
        if c.leidoEn == nil { partes.append("Sin leer") }
        partes.append(c.titulo)
        if !c.extracto.isEmpty { partes.append(c.extracto) }
        partes.append("\(etiquetaDeAutor(c.autor)), \(Mensajeria.fechaCorta(c.creadoEn))")
        if c.adjuntos > 0 { partes.append(TextosDeComunicados.adjuntos(c.adjuntos)) }
        switch insignia(c) {
        case .pideEnterado: partes.append(TextosDeComunicados.pideEnterado)
        case .enterado: partes.append(TextosDeComunicados.enterado)
        case .ninguna: break
        }
        return partes.joined(separator: ". ")
    }

    /// «Enterado» se ofrece solo si el comunicado lo pidió y todavía falta.
    static func puedeConfirmar(_ d: ComunicadoDetalle) -> Bool {
        d.pideConfirmacion && d.enteradoEn == nil
    }

    /// «Enterado el 5 dic 2026», o `nil` si todavía no confirmó.
    static func textoDeEnterado(_ enteradoEn: String?, zona: TimeZone = RelojEscolar.zonaPorOmision) -> String? {
        guard let e = enteradoEn else { return nil }
        return TextosDeComunicados.enteradoEl(Mensajeria.fechaCorta(e, zona: zona))
    }

    /// «Ana Pérez · Dirección».
    static func etiquetaDeAutor(_ a: AutorDeComunicado) -> String {
        let nombre = a.nombre.trimmingCharacters(in: .whitespacesAndNewlines)
        let rol = a.etiquetaRol.trimmingCharacters(in: .whitespacesAndNewlines)
        if rol.isEmpty { return nombre }
        if nombre.isEmpty { return rol }
        return "\(nombre) · \(rol)"
    }

    /// El primero de la lista que todavía pide «Enterado»: «Hoy» lo abre directo, sin pasar por la bandeja.
    static func primeroPorConfirmar(_ lista: [ComunicadoDeLista]?) -> ComunicadoDeLista? {
        lista?.first { $0.pideConfirmacion && $0.enteradoEn == nil }
    }

    static func sinLeer(_ lista: [ComunicadoDeLista]) -> Int {
        lista.filter { $0.leidoEn == nil }.count
    }

    /// La lista con ese comunicado marcado como leído (no pisa una hora que ya había).
    static func marcarLeido(_ lista: [ComunicadoDeLista], id: String, leidoEn: String) -> [ComunicadoDeLista] {
        lista.map { c in
            guard c.id == id else { return c }
            var copia = c
            copia.leidoEn = c.leidoEn ?? leidoEn
            return copia
        }
    }

    static func marcarEnterado(_ lista: [ComunicadoDeLista], id: String, acuse: AcuseDeComunicado) -> [ComunicadoDeLista] {
        lista.map { c in
            guard c.id == id else { return c }
            var copia = c
            copia.leidoEn = c.leidoEn ?? acuse.leidoEn
            copia.enteradoEn = c.enteradoEn ?? acuse.enteradoEn
            return copia
        }
    }

    /// Cuántos se descuentan de «sin leer» al marcar uno: 1 si estaba sin leer en la lista, 0 si no.
    static func descuentoDeSinLeer(_ lista: [ComunicadoDeLista]?, id: String) -> Int {
        guard let c = lista?.first(where: { $0.id == id }) else { return 0 }
        return c.leidoEn == nil ? 1 : 0
    }

    // MARK: Adjuntos

    static func esImagen(_ tipo: String) -> Bool { tipo.lowercased().hasPrefix("image/") }
    static func esPdf(_ tipo: String) -> Bool { tipo.lowercased() == "application/pdf" }

    /// El símbolo del sistema para la fila del adjunto.
    static func icono(_ tipo: String) -> String {
        if esPdf(tipo) { return "doc.richtext" }
        if esImagen(tipo) { return "photo" }
        return "doc"
    }

    /// «340 KB», «1.2 MB». A mano: `ByteCountFormatter` cambia con el idioma del teléfono.
    static func tamanoLegible(_ bytes: Int) -> String {
        if bytes < 1024 { return "\(max(bytes, 0)) B" }
        if bytes < 1_048_576 { return "\(bytes / 1024) KB" }
        let decimas = bytes * 10 / 1_048_576
        return "\(decimas / 10).\(decimas % 10) MB"
    }

    private static let extensionPorTipo: [String: String] = [
        "application/pdf": "pdf",
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/gif": "gif",
        "image/webp": "webp",
        "image/heic": "heic",
    ]

    /// El nombre con el que se guarda el archivo temporal. QuickLook decide por
    /// la extensión: un adjunto que llega sin ella no se abriría, así que se le
    /// pone la que corresponde al tipo real. Nada de rutas: solo un nombre.
    static func nombreParaGuardar(nombre: String, tipo: String) -> String {
        let prohibidos = CharacterSet(charactersIn: "/\\:*?\"<>|").union(.controlCharacters)
        var limpio = nombre.components(separatedBy: prohibidos).joined(separator: "_")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        while limpio.hasPrefix(".") { limpio.removeFirst() }
        if limpio.isEmpty { limpio = "adjunto" }
        let tieneExtension = limpio.contains(".") && !limpio.hasSuffix(".")
        if !tieneExtension, let ext = extensionPorTipo[tipo.lowercased()] {
            limpio = (limpio.hasSuffix(".") ? String(limpio.dropLast()) : limpio) + "." + ext
        }
        if limpio.count > 120 {
            // Se recorta el cuerpo y se conserva la extensión.
            let partes = limpio.split(separator: ".", omittingEmptySubsequences: false).map { String($0) }
            if partes.count >= 2, let ext = partes.last, ext.count <= 8 {
                let cuerpo = partes.dropLast().joined(separator: ".")
                limpio = String(cuerpo.prefix(120 - ext.count - 1)) + "." + ext
            } else {
                limpio = String(limpio.prefix(120))
            }
        }
        return limpio
    }
}

// MARK: - Avisos que llevan a un registro

/// Un aviso de la campana puede llevar a un comunicado (`destino.tipo` `COMUNICADO`)
/// o a una conversación (`destino.tipo` `CONVERSACION`); ver `DestinoAviso` en
/// `packages/dominio/src/entidades.ts`. Aquí solo se lee el id.
enum AvisosDeMensajeria {

    static func comunicadoId(_ aviso: AvisoDelPortal) -> String? {
        guard aviso.destinoTipo == "COMUNICADO", let id = aviso.destinoRegistroId, !id.isEmpty else { return nil }
        return id
    }

    static func conversacionId(_ aviso: AvisoDelPortal) -> String? {
        guard aviso.destinoTipo == "CONVERSACION", let id = aviso.destinoRegistroId, !id.isEmpty else { return nil }
        return id
    }

    /// Cómo se llama cada tipo de aviso nuevo en las preferencias de aviso.
    /// iOS todavía no tiene esa pantalla; las etiquetas quedan aquí para el día
    /// que la tenga, con las mismas palabras que la web y Android.
    static func nombreDelTipo(_ tipo: String) -> String? {
        switch tipo {
        case "COMUNICADO": return "Comunicados de la escuela"
        case "MENSAJE": return "Mensajes de maestros y familias"
        case "FALTA_A_CLASE": return "Entró pero no está en clase"
        case "RESUMEN_DIARIO": return "Resumen del día (7 pm)"
        default: return nil
        }
    }
}
