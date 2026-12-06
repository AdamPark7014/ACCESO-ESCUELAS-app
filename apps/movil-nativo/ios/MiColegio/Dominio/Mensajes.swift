import Foundation

/* ══════════════════════════════════════════════════════════════════════════
   MENSAJES DIRECTOS MAESTRO-FAMILIA: LA PARTE PURA

   Espejo de las reglas de `packages/dominio/src/comunicados.ts` (`extractoDe`,
   `claveDeDia`, `LIMITES_MENSAJE`, `LIMITES_REPORTE`) y de lo que la web enseña
   en la conversación. Aquí no hay red ni pantalla: todo lo que se decide
   —cómo se agrupa por día, cuándo cabe un texto, qué palomitas lleva una
   burbuja, cómo se mezcla lo que trae el servidor con lo que se mandó—
   se puede probar sin dibujar nada.

   Los tipos llevan solo lo que la pantalla usa. Los nombres de campo son los
   del JSON de la API (`ConversacionesService`), para que quien lea el otro lado
   encuentre lo mismo.
   ══════════════════════════════════════════════════════════════════════════ */

// MARK: - Tipos

/// La otra persona de una conversación: la familia (si escribe un maestro) o el
/// maestro (si escribe una familia). `detalle` es la línea de contexto que pone
/// el servidor: «Madre de Ana López», «Maestro de Ana, Luis».
struct ContraparteDeMensajes: Equatable {
    let id: String
    let nombre: String
    let detalle: String
}

/// El último mensaje que este lado ve de una conversación.
struct UltimoMensaje: Equatable {
    let extracto: String
    let creadoEn: String
    let mio: Bool
    /// Solo cuenta si el último lo escribí yo: ¿ya lo leyó la otra persona?
    let visto: Bool
}

/// Una fila de «Mensajes».
struct ConversacionDeLista: Equatable, Identifiable {
    let id: String
    let contraparte: ContraparteDeMensajes
    /// `nil` = sin ningún mensaje visible (el servidor no las manda; queda por si acaso).
    let ultimo: UltimoMensaje?
    var noLeidos: Int
}

struct PaginaDeConversaciones: Equatable {
    let totalNoLeidos: Int
    let total: Int
    let pagina: Int
    let porPagina: Int
    let items: [ConversacionDeLista]

    /// ¿Queda otra página? Se calcula con el total del servidor y no con los
    /// `items`: la API quita de la lista las conversaciones sin mensaje visible,
    /// pero las sigue contando en `total`.
    var hayMas: Bool { pagina * porPagina < total }
}

/// A quién se le puede escribir.
struct ContactoDeMensajes: Equatable, Identifiable {
    let id: String
    let nombre: String
    let detalle: String
    /// `nil` = todavía no hay conversación: la crea el primer mensaje.
    let conversacionId: String?
}

struct ContactosDeMensajes: Equatable {
    let contactos: [ContactoDeMensajes]
    /// Familias de sus alumnos que aún no tienen cuenta activa (solo para el maestro).
    let sinCuenta: Int
}

/// Dónde va un mensaje que el teléfono ya escribió.
enum EstadoDeEnvio: Equatable {
    /// El servidor ya lo guardó.
    case enviado
    /// Va en camino.
    case enviando
    /// No se sabe si llegó o el servidor lo rechazó; se puede reintentar con el MISMO `clienteId`.
    case fallido
}

/// Una burbuja.
struct MensajeDeChat: Equatable, Identifiable {
    /// La identidad en pantalla. Un mensaje mío conserva la misma `clave` desde
    /// que se escribe hasta que el servidor lo confirma, para que la burbuja no
    /// parpadee ni salte el desplazamiento.
    var clave: String
    var id: String { clave }
    /// `nil` = el servidor todavía no lo ha confirmado.
    var servidorId: String?
    /// El UUID que pone el teléfono al redactar; solo lo llevan los míos de esta sesión.
    var clienteId: String?
    let mio: Bool
    let cuerpo: String
    let creadoEn: String
    /// Cuándo lo leyó la otra persona. Solo importa en los míos.
    var leidoEn: String?
    var envio: EstadoDeEnvio
}

/// Una conversación tal como la abre `GET conversaciones/:id`.
struct ConversacionAbierta: Equatable {
    /// `nil` = conversación nueva: todavía no existe en el servidor.
    let id: String?
    let contraparte: ContraparteDeMensajes
    let puedeEscribir: Bool
    /// Por qué no se puede escribir (el vínculo con la familia terminó). Solo si `puedeEscribir` es falso.
    let motivoBloqueo: String?
    /// Lo que la escuela dice a los dos lados, siempre, bajo el título.
    let avisoEscuela: String

    func conId(_ nuevo: String) -> ConversacionAbierta {
        ConversacionAbierta(id: nuevo, contraparte: contraparte, puedeEscribir: puedeEscribir,
                            motivoBloqueo: motivoBloqueo, avisoEscuela: avisoEscuela)
    }

    func bloqueada(_ motivo: String?) -> ConversacionAbierta {
        ConversacionAbierta(id: id, contraparte: contraparte, puedeEscribir: false,
                            motivoBloqueo: motivo ?? Mensajeria.motivoDeBloqueoPorOmision, avisoEscuela: avisoEscuela)
    }
}

struct PaginaDeMensajes: Equatable {
    let conversacion: ConversacionAbierta
    /// De más viejo a más nuevo, como los manda el servidor.
    let mensajes: [MensajeDeChat]
    /// ¿Hay mensajes más viejos que los de esta página?
    let hayMas: Bool
}

/// Lo que contesta `POST conversaciones` (crea o reutiliza la conversación y manda el primer mensaje).
struct RespuestaDeIniciar: Equatable {
    let conversacionId: String
    let mensaje: MensajeDeChat
}

/// Lo que contesta `POST conversaciones/:id/reportar`.
struct RespuestaDeReporte: Equatable {
    /// Un segundo toque no abre un segundo reporte: el servidor devuelve el que ya estaba.
    let yaReportada: Bool
}

/// A qué conversación se navega. `Hashable` porque es el valor de la ruta de `NavigationStack`.
struct ReferenciaDeConversacion: Hashable {
    /// `nil` = todavía no existe: la crea el primer mensaje.
    let conversacionId: String?
    let contraparteId: String
    let nombre: String
    let detalle: String

    /// Identifica la pantalla (no la conversación): una nueva conserva su clave
    /// aunque el servidor ya le haya puesto id.
    var clave: String { conversacionId ?? "nueva-\(contraparteId)" }
}

/// Un mensaje que el teléfono escribió y que el servidor todavía no confirmó.
/// Viven aparte de los mensajes descargados: no los toca ninguna actualización
/// y sobreviven a que se cierre la pantalla de la conversación.
struct MensajeEnSalida: Equatable {
    /// La pantalla (`ReferenciaDeConversacion.clave`) donde se escribió.
    let claveDeConversacion: String
    /// `nil` = conversación nueva: el envío es un `POST conversaciones`.
    let conversacionId: String?
    let contraparteId: String
    var mensaje: MensajeDeChat
    /// Por qué falló, si el servidor lo dijo (un 422, un 403). `nil` = cortó la señal.
    var motivo: String?
}

/// Los días de una conversación, para pintar el separador «Hoy», «Ayer»…
struct GrupoDeDia: Equatable {
    /// `AAAA-MM-DD` en la hora del colegio.
    let clave: String
    var mensajes: [MensajeDeChat]
}

/// Las palomitas de una burbuja mía.
enum Palomitas: Equatable {
    /// No es mía: no lleva.
    case ninguna
    case enviando
    case enviado
    case visto
    case fallido
}

/// Qué clase de fallo fue, para decidir qué se le dice a la persona.
enum FalloDeRed: Equatable {
    /// No hubo respuesta (sin señal, tiempo agotado).
    case sinConexion
    case sesionVencida
    case sinPermiso
    case noExiste
    /// Un 4xx con motivo (texto demasiado largo, vínculo terminado…).
    case rechazado
    /// Un 5xx o una respuesta que no se entiende.
    case otro
}

enum ValidacionDeTexto: Equatable {
    case valido(String)
    case vacio
    case demasiadoLargo(sobran: Int)
}

// MARK: - Textos

enum TextosDeMensajes {
    static let titulo = "Mensajes"
    static let nuevoMensaje = "Nuevo mensaje"
    static let cargando = "Cargando mensajes…"
    static let vacioTitulo = "Todavía no hay conversaciones"
    static let vacioDeMaestro = "Escríbele a la familia de un alumno de tus grupos. Verás aquí sus respuestas."
    static let vacioDeFamilia = "Escríbele al maestro de tu hijo. Verás aquí sus respuestas."
    static let todaviaSinMensajes = "Todavía sin mensajes"
    static let yaHablan = "Ya hablan"
    static let sinPermiso = "Tu cuenta no tiene acceso a los mensajes. Si crees que es un error, habla con la dirección del colegio."
    static let sinConexion = "Sin conexión. Revisa tu señal e inténtalo de nuevo."
    static let sinConexionConDatos = "Sin conexión. Estás viendo lo último que se descargó."
    static let noDisponible = "Esta conversación ya no está disponible."
    static let escribe = "Escribe un mensaje"
    static let noSeEnvio = "No se envió"
    static let reintentar = "Reintentar"
    static let descartar = "Descartar"
    static let cargarAnteriores = "Cargar mensajes anteriores"
    static let reportarTitulo = "Reportar esta conversación"
    static let enviarReporte = "Enviar reporte"
    /// Quién leerá y que queda registrado. Mismas palabras que Android (`AVISO_DEL_REPORTE`).
    static let reportarExplicacion =
        "La dirección del colegio podrá leer esta conversación completa, también los mensajes que ocultaste. "
        + "Cada vez que la abra quedará registrado quién la leyó, cuándo y cuál conversación."
    /// Cuándo usar «Reportar»: no es para cualquier desacuerdo (`AVISO_DE_USO_DEL_REPORTE`).
    static let reportarUso = "Úsalo solo si algo no se siente bien. Cuéntale a la dirección qué pasó."
    static let reporteEnviado = "Reporte enviado. La dirección lo revisará."
    static let reporteYaEnviado = "Ya habías reportado esta conversación. La dirección ya la tiene."
    static let ocultarParaMi = "Ocultar para mí"
    static let ocultarMensajeConfirmacion = "Solo tú dejas de verlo: la otra persona y la escuela lo conservan."

    /// Lo que se le explica a quien oculta una conversación (`avisoDeOcultarConversacion`).
    static func ocultarConversacion(_ nombre: String) -> String {
        let quien = nombre.trimmingCharacters(in: .whitespacesAndNewlines)
        return "Solo la ocultas tú: \(quien.isEmpty ? "la otra persona" : quien) la sigue viendo y la escuela la conserva. "
            + "Si vuelve a escribirte, verás únicamente los mensajes nuevos."
    }

    /// El aviso del selector: las familias sin cuenta no se pueden contactar por aquí.
    static func sinCuenta(_ n: Int) -> String {
        n == 1 ? "1 familia de tus alumnos aún no tiene cuenta en el portal. Cuando la active podrás escribirle aquí."
               : "\(n) familias de tus alumnos aún no tienen cuenta en el portal. Cuando la activen podrás escribirles aquí."
    }

    /// Lo que dice el vacío del selector, según de qué lado está quien escribe.
    static func vacioDeContactos(esMaestro: Bool) -> (titulo: String, cuerpo: String) {
        if esMaestro {
            return (
                titulo: "Aún no hay familias a quienes escribir",
                cuerpo: "Aquí aparecen las familias de los alumnos de los grupos que atiendes, en cuanto activan su cuenta en el portal."
            )
        }
        return (
            titulo: "Aún no hay maestros a quienes escribir",
            cuerpo: "Aquí aparecen los maestros que atienden a tus hijos en este ciclo."
        )
    }
}

// MARK: - La lógica

enum Mensajeria {

    /// Lo que admite el servidor (`LIMITES_MENSAJE`, `LIMITES_REPORTE`). Cuentan en
    /// unidades UTF-16, igual que el `.length` de JavaScript con el que el
    /// servidor las valida: un emoji de familia pesa 11 aquí y 1 en `String.count`.
    static let limiteDeMensaje = 2000
    static let limiteDeReporte = 1000
    /// Desde dónde se enseña el contador de caracteres (90 %).
    static let umbralDeContador = 1800
    static let topeDeInsignia = 99

    /// El texto que la escuela pone bajo el título de toda conversación
    /// (`AVISO_ESCUELA_CONSERVA_LA_CONVERSACION`). El servidor lo manda en cada
    /// respuesta; esto es el respaldo para una conversación que todavía no existe.
    static let avisoDeLaEscuela =
        "La escuela conserva esta conversación. Si algo no se siente bien, usa «Reportar»: solo entonces la dirección puede revisarla."

    static let motivoDeBloqueoPorOmision = "Esta conversación ya no admite mensajes nuevos."

    // MARK: Validación

    static func validarMensaje(_ crudo: String) -> ValidacionDeTexto {
        validar(crudo, limite: limiteDeMensaje)
    }

    static func validarReporte(_ crudo: String) -> ValidacionDeTexto {
        validar(crudo, limite: limiteDeReporte)
    }

    private static func validar(_ crudo: String, limite: Int) -> ValidacionDeTexto {
        let texto = crudo.trimmingCharacters(in: .whitespacesAndNewlines)
        if texto.isEmpty { return .vacio }
        let n = texto.utf16.count
        return n > limite ? .demasiadoLargo(sobran: n - limite) : .valido(texto)
    }

    /// Cuántos caracteres lleva lo escrito, en la misma unidad que el límite.
    static func caracteres(_ crudo: String) -> Int {
        crudo.trimmingCharacters(in: .whitespacesAndNewlines).utf16.count
    }

    /// ¿Se enseña el contador? Solo cerca del tope: antes es ruido.
    static func muestraContador(_ crudo: String, umbral: Int = umbralDeContador) -> Bool {
        caracteres(crudo) >= umbral
    }

    /// El contador junto al campo: solo cuando ya quedan 200 o menos («Quedan 87») o ya se pasó
    /// («Te pasas por 12»). Antes sería ruido. Mismas palabras y mismo umbral que Android.
    static func contadorDeLimite(_ crudo: String, maximo: Int = limiteDeMensaje) -> String? {
        let restantes = maximo - caracteres(crudo)
        if restantes < 0 { return "Te pasas por \(-restantes)" }
        if restantes <= 200 { return "Quedan \(restantes)" }
        return nil
    }

    /// El número de la insignia: nada si no hay, «99+» si son muchos.
    static func insignia(_ n: Int) -> String? {
        if n <= 0 { return nil }
        return n > topeDeInsignia ? "\(topeDeInsignia)+" : "\(n)"
    }

    // MARK: Nombres

    private static let titulos: Set<String> = [
        "mtra", "mtro", "prof", "profa", "profr", "lic", "ing", "dr", "dra", "sra", "sr", "srita", "arq",
    ]

    /// «Mtra. Laura Gómez» → «LG». Los títulos no cuentan: ponerle «M» a media
    /// plantilla de maestras no ayuda a distinguirlas.
    static func iniciales(_ nombre: String) -> String {
        let palabras = nombre.split(whereSeparator: { $0.isWhitespace }).map { String($0) }
        let sinTitulos = palabras.filter { palabra in
            let limpia = palabra.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "."))
            return !titulos.contains(limpia)
        }
        let base = sinTitulos.isEmpty ? palabras : sinTitulos
        let letras = base.prefix(2).compactMap { $0.first }.map { String($0).uppercased() }
        let unidas = letras.joined()
        return unidas.isEmpty ? "?" : unidas
    }

    /// Un tono estable para el círculo de iniciales. La suma de los escalares y
    /// no `hashValue`: ese lleva una semilla distinta en cada arranque.
    static func indiceDeTono(_ nombre: String, de cuantos: Int) -> Int {
        if cuantos <= 0 { return 0 }
        let suma = nombre.unicodeScalars.reduce(0) { $0 &+ Int($1.value) }
        return abs(suma) % cuantos
    }

    /// Igual que `extractoDe` del dominio compartido: una línea, 90 caracteres.
    static func extracto(_ texto: String, maximo: Int = 90) -> String {
        let limpio = texto.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
        if limpio.count <= maximo { return limpio }
        let corte = String(limpio.prefix(maximo - 1)).trimmingCharacters(in: .whitespaces)
        return corte + "…"
    }

    static func filtrarContactos(_ contactos: [ContactoDeMensajes], texto: String) -> [ContactoDeMensajes] {
        let buscado = normalizar(texto)
        if buscado.isEmpty { return contactos }
        return contactos.filter { normalizar($0.nombre).contains(buscado) || normalizar($0.detalle).contains(buscado) }
    }

    private static func normalizar(_ texto: String) -> String {
        texto
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    // MARK: Fechas (hora del colegio, escritas a mano; ver `RelojEscolar`)

    static let mesesLargos = [
        "enero", "febrero", "marzo", "abril", "mayo", "junio",
        "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    ]
    static let mesesCortos = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
    /// El orden es el de `Calendar.weekday`: 1 = domingo.
    static let diasLargos = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]
    static let diasCortos = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"]

    private static let formatoIso: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    /// El instante como lo escribe el servidor, con milésimas.
    static func iso(_ fecha: Date) -> String { formatoIso.string(from: fecha) }

    private static func calendario(_ zona: TimeZone) -> Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = zona
        return c
    }

    private static func dos(_ n: Int) -> String { n < 10 && n >= 0 ? "0\(n)" : "\(n)" }

    private static func cuatro(_ n: Int) -> String {
        var t = "\(n)"
        while t.count < 4 { t = "0" + t }
        return t
    }

    /// `AAAA-MM-DD` del día del colegio al que pertenece el instante. Igual que
    /// `claveDeDia` del dominio compartido (que usa `America/Mexico_City`).
    static func claveDeDia(_ fecha: Date, zona: TimeZone = RelojEscolar.zonaPorOmision) -> String {
        let c = calendario(zona).dateComponents([.year, .month, .day], from: fecha)
        return cuatro(c.year ?? 0) + "-" + dos(c.month ?? 1) + "-" + dos(c.day ?? 1)
    }

    /// La misma clave desde el texto ISO del servidor. Un texto que no es fecha
    /// cae en sus diez primeros caracteres: no tumba la pantalla.
    static func claveDeDia(_ iso: String, zona: TimeZone = RelojEscolar.zonaPorOmision) -> String {
        guard let i = RelojEscolar.instante(iso) else { return String(iso.prefix(10)) }
        return claveDeDia(i, zona: zona)
    }

    /// El día de la clave, al mediodía del colegio (a esa hora no hay cambio de día que valga).
    private static func alMediodia(_ clave: String, zona: TimeZone) -> Date? {
        let partes = clave.split(separator: "-").compactMap { Int($0) }
        guard partes.count == 3 else { return nil }
        let cal = calendario(zona)
        return cal.date(from: DateComponents(
            calendar: cal, timeZone: zona, year: partes[0], month: partes[1], day: partes[2], hour: 12
        ))
    }

    /// Días de calendario entre la clave y hoy. Negativo = es de «mañana» (reloj del teléfono atrasado).
    private static func diasHasta(hoy ahora: Date, desde clave: String, zona: TimeZone) -> Int? {
        guard let dia = alMediodia(clave, zona: zona), let hoy = alMediodia(claveDeDia(ahora, zona: zona), zona: zona) else {
            return nil
        }
        return calendario(zona).dateComponents([.day], from: dia, to: hoy).day
    }

    private static func mayuscula(_ texto: String) -> String {
        guard let primera = texto.first else { return texto }
        return String(primera).uppercased() + String(texto.dropFirst())
    }

    /// «5 dic 2026».
    static func fechaCorta(_ iso: String, zona: TimeZone = RelojEscolar.zonaPorOmision) -> String {
        guard let i = RelojEscolar.instante(iso) else { return String(iso.prefix(10)) }
        let c = calendario(zona).dateComponents([.year, .month, .day], from: i)
        return "\(c.day ?? 1) \(mesesCortos[((c.month ?? 1) - 1) % 12]) \(c.year ?? 0)"
    }

    /// «5 de diciembre de 2026».
    static func fechaLarga(_ iso: String, zona: TimeZone = RelojEscolar.zonaPorOmision) -> String {
        guard let i = RelojEscolar.instante(iso) else { return String(iso.prefix(10)) }
        let c = calendario(zona).dateComponents([.year, .month, .day], from: i)
        return "\(c.day ?? 1) de \(mesesLargos[((c.month ?? 1) - 1) % 12]) de \(c.year ?? 0)"
    }

    /// El separador entre días de una conversación.
    static func etiquetaDeDia(_ clave: String, ahora: Date, zona: TimeZone = RelojEscolar.zonaPorOmision) -> String {
        guard let dia = alMediodia(clave, zona: zona), let diferencia = diasHasta(hoy: ahora, desde: clave, zona: zona) else {
            return clave
        }
        if diferencia <= 0 { return "Hoy" }
        if diferencia == 1 { return "Ayer" }
        let cal = calendario(zona)
        if diferencia <= 6 { return mayuscula(diasLargos[(cal.component(.weekday, from: dia) - 1) % 7]) }
        let d = cal.dateComponents([.year, .month, .day], from: dia)
        let hoy = cal.component(.year, from: ahora)
        let base = "\(d.day ?? 1) de \(mesesLargos[((d.month ?? 1) - 1) % 12])"
        return d.year == hoy ? base : "\(base) de \(d.year ?? 0)"
    }

    /// La hora de una burbuja: «2:32 p.m.».
    static func hora(_ iso: String, zona: TimeZone = RelojEscolar.zonaPorOmision) -> String {
        RelojEscolar.hora(iso, zona: zona)
    }

    /// Lo que va a la derecha de una fila de la lista: la hora si es de hoy,
    /// «Ayer», el día de la semana si es de esta semana y la fecha si es más viejo.
    static func horaRelativa(_ iso: String, ahora: Date, zona: TimeZone = RelojEscolar.zonaPorOmision) -> String {
        guard let instante = RelojEscolar.instante(iso) else { return "" }
        let clave = claveDeDia(instante, zona: zona)
        guard let diferencia = diasHasta(hoy: ahora, desde: clave, zona: zona), let dia = alMediodia(clave, zona: zona) else {
            return ""
        }
        if diferencia <= 0 { return RelojEscolar.hora(iso, zona: zona) }
        if diferencia == 1 { return "Ayer" }
        let cal = calendario(zona)
        if diferencia <= 6 { return diasCortos[(cal.component(.weekday, from: dia) - 1) % 7] }
        let c = cal.dateComponents([.year, .month, .day], from: dia)
        let base = "\(c.day ?? 1) \(mesesCortos[((c.month ?? 1) - 1) % 12])"
        return c.year == cal.component(.year, from: ahora) ? base : "\(base) \(c.year ?? 0)"
    }

    // MARK: Burbujas

    /// Las burbujas agrupadas por día. Recorre en el orden que llegan: la
    /// conversación ya viene cronológica, y reordenar aquí escondería un fallo de arriba.
    static func agruparPorDia(_ mensajes: [MensajeDeChat], zona: TimeZone = RelojEscolar.zonaPorOmision) -> [GrupoDeDia] {
        var grupos: [GrupoDeDia] = []
        for m in mensajes {
            let clave = claveDeDia(m.creadoEn, zona: zona)
            if let ultimo = grupos.last, ultimo.clave == clave {
                grupos[grupos.count - 1].mensajes.append(m)
            } else {
                grupos.append(GrupoDeDia(clave: clave, mensajes: [m]))
            }
        }
        return grupos
    }

    static func palomitas(_ m: MensajeDeChat) -> Palomitas {
        if !m.mio { return .ninguna }
        switch m.envio {
        case .enviando: return .enviando
        case .fallido: return .fallido
        case .enviado: return m.leidoEn == nil ? .enviado : .visto
        }
    }

    /// Lo que dice VoiceOver de las palomitas; `nil` si no hay nada que decir.
    static func textoDePalomitas(_ p: Palomitas) -> String? {
        switch p {
        case .ninguna: return nil
        case .enviando: return "Enviando"
        case .enviado: return "Enviado"
        case .visto: return "Visto"
        case .fallido: return "No se envió"
        }
    }

    /// La frase que lee VoiceOver de una burbuja.
    static func etiquetaDeBurbuja(_ m: MensajeDeChat, contraparte: String) -> String {
        let quien = m.mio ? "Tú" : contraparte
        var partes = ["\(quien), \(hora(m.creadoEn))", m.cuerpo]
        if let estado = textoDePalomitas(palomitas(m)) { partes.append(estado) }
        return partes.joined(separator: ". ")
    }

    /// Lo que lee VoiceOver de una fila de «Mensajes».
    static func etiquetaDeFila(_ c: ConversacionDeLista, ahora: Date, zona: TimeZone = RelojEscolar.zonaPorOmision) -> String {
        var partes = [c.contraparte.nombre]
        if !c.contraparte.detalle.isEmpty { partes.append(c.contraparte.detalle) }
        if c.noLeidos > 0 { partes.append(c.noLeidos == 1 ? "1 mensaje sin leer" : "\(c.noLeidos) mensajes sin leer") }
        if let u = c.ultimo {
            partes.append((u.mio ? "Tú: " : "") + u.extracto)
            let h = horaRelativa(u.creadoEn, ahora: ahora, zona: zona)
            if !h.isEmpty { partes.append(h) }
        }
        return partes.joined(separator: ". ")
    }

    // MARK: Mensajes: mezclar lo del servidor con lo que ya hay

    /// El orden del servidor: por hora y, a igual hora, por id.
    private static func esAnterior(_ a: MensajeDeChat, _ b: MensajeDeChat) -> Bool {
        if let ia = RelojEscolar.instante(a.creadoEn), let ib = RelojEscolar.instante(b.creadoEn), ia != ib {
            return ia < ib
        }
        return (a.servidorId ?? "") < (b.servidorId ?? "")
    }

    /// Un mensaje que acaba de escribirse en este teléfono.
    static func crearPendiente(cuerpo: String, clienteId: String, ahora: Date) -> MensajeDeChat {
        MensajeDeChat(
            clave: clienteId, servidorId: nil, clienteId: clienteId, mio: true,
            cuerpo: cuerpo, creadoEn: iso(ahora), leidoEn: nil, envio: .enviando
        )
    }

    /// El servidor confirmó el mensaje: conserva la `clave` de la burbuja y toma la hora y el id de él.
    static func confirmar(_ local: MensajeDeChat, con servidor: MensajeDeChat) -> MensajeDeChat {
        MensajeDeChat(
            clave: local.clave, servidorId: servidor.servidorId, clienteId: local.clienteId, mio: true,
            cuerpo: servidor.cuerpo, creadoEn: servidor.creadoEn, leidoEn: servidor.leidoEn, envio: .enviado
        )
    }

    /// Mete un mensaje en su lugar cronológico, sin repetir uno que ya esté (mismo id de servidor o misma burbuja).
    static func insertar(_ m: MensajeDeChat, en lista: [MensajeDeChat]) -> [MensajeDeChat] {
        var base = lista.filter { existente in
            if existente.clave == m.clave { return false }
            if let sid = m.servidorId, existente.servidorId == sid { return false }
            return true
        }
        base.append(m)
        return base.sorted(by: esAnterior)
    }

    /// Lo que trajo el servidor en la página más reciente, sobre lo que ya se tenía.
    ///
    /// · Lo del servidor manda (la hora de «visto» llega por aquí), pero una
    ///   burbuja que ya estaba conserva su `clave`.
    /// · Se guardan los mensajes viejos ya descargados que esta página no vuelve a traer.
    /// · Se guardan los que mandé en esta sesión aunque la página no los traiga:
    ///   la petición pudo salir antes de que se confirmara el envío.
    static func unirRecientes(actuales: [MensajeDeChat], servidor: [MensajeDeChat]) -> [MensajeDeChat] {
        let idsDelServidor = Set(servidor.compactMap { $0.servidorId })
        let previos: [String: MensajeDeChat] = Dictionary(
            actuales.compactMap { m in m.servidorId.map { ($0, m) } },
            uniquingKeysWith: { primero, _ in primero }
        )
        let delServidor: [MensajeDeChat] = servidor.map { (s: MensajeDeChat) -> MensajeDeChat in
            guard let sid = s.servidorId, let p = previos[sid] else { return s }
            return MensajeDeChat(
                clave: p.clave, servidorId: sid, clienteId: p.clienteId, mio: s.mio,
                cuerpo: s.cuerpo, creadoEn: s.creadoEn, leidoEn: s.leidoEn, envio: .enviado
            )
        }
        let masViejo = servidor.first
        let conservados = actuales.filter { (m: MensajeDeChat) -> Bool in
            guard let sid = m.servidorId, !idsDelServidor.contains(sid) else { return false }
            if m.clienteId != nil { return true }
            guard let viejo = masViejo else { return false }
            return esAnterior(m, viejo)
        }
        return (conservados + delServidor).sorted(by: esAnterior)
    }

    /// Los mensajes más viejos que trajo «Cargar anteriores», delante de lo que ya había.
    static func unirAnteriores(actuales: [MensajeDeChat], anteriores: [MensajeDeChat]) -> [MensajeDeChat] {
        let ids = Set(actuales.compactMap { $0.servidorId })
        let nuevos = anteriores.filter { m in
            guard let sid = m.servidorId else { return true }
            return !ids.contains(sid)
        }
        return nuevos + actuales
    }

    /// El id del mensaje más viejo que ya se tiene: lo que se manda como `?antes=`.
    static func primerIdDelServidor(_ mensajes: [MensajeDeChat]) -> String? {
        mensajes.first(where: { $0.servidorId != nil })?.servidorId
    }

    /// ¿Hay algo de la otra persona que todavía no se marcó como leído?
    static func hayNoLeidosDeLaOtraParte(_ mensajes: [MensajeDeChat]) -> Bool {
        mensajes.contains { !$0.mio && $0.leidoEn == nil && $0.servidorId != nil }
    }

    /// Lo que se ve en pantalla: lo descargado y, al final, lo que sigue en camino o falló.
    static func visibles(servidor: [MensajeDeChat], salida: [MensajeEnSalida], clave: String) -> [MensajeDeChat] {
        servidor + salida.filter { $0.claveDeConversacion == clave }.map { $0.mensaje }
    }

    // MARK: Errores

    static func clasificar(_ error: Error) -> FalloDeRed {
        guard let e = error as? ErrorApi else { return .otro }
        switch e {
        case .transporte:
            return .sinConexion
        case .sinConfigurar, .url, .decodificacion:
            return .otro
        case let .http(codigo, _):
            switch codigo {
            case 401: return .sesionVencida
            case 403: return .sinPermiso
            case 404: return .noExiste
            case 400..<500: return .rechazado
            default: return .otro
            }
        }
    }

    /// El texto para la persona. Un 4xx trae su motivo en español (lo escribe
    /// el servidor); un 5xx trae «Internal server error», y eso no se enseña.
    static func textoDeError(_ error: Error, respaldo: String) -> String {
        switch clasificar(error) {
        case .sinConexion:
            return TextosDeMensajes.sinConexion
        case .sinPermiso, .rechazado, .noExiste:
            return Colegiaturas.mensaje(de: error, respaldo: respaldo)
        case .sesionVencida, .otro:
            return respaldo
        }
    }
}
