import Foundation

/// Calificar desde el teléfono: el maestro pone la nota y la retroalimentación
/// de un trabajo entregado, parado en el pasillo, con una mano.
///
/// Espejo de `dominio/Calificar.kt`, de lo que la web hace en
/// `apps/web/app/aula/_piezas/entregas.tsx` y de lo que el servidor exige en
/// `apps/api/src/escuela/dominio/boleta.ts` (`validarCalificacion`). La regla de
/// negocio vive en la API: aquí solo se decide qué se le enseña al maestro y qué
/// se le manda, y se repite la escala para avisarle antes de gastar un viaje.
///
/// Tres decisiones que no son obvias:
///
/// - **Una nota vacía nunca se manda.** El servidor lee `Number("")` como 0: un
///   campo en blanco se volvería un cero en la boleta de un niño. Aquí vacío
///   significa «no toques la nota».
/// - **Solo se manda lo que cambió.** Ausente es «no lo toques», y así guardar
///   la nota no puede borrar la retroalimentación ni al revés.
/// - **El borrador manda en pantalla.** Si la tarea guarda las notas sin
///   publicar, la que el maestro acaba de poner vive en `calificacionBorrador`;
///   mostrar la publicada le diría que su trabajo se perdió.

enum EstadoDeFila: Int, Equatable {
    /// Entregó y no tiene nota (ni borrador): la cola de trabajo del maestro.
    case porCalificar = 0
    case calificada
    /// Su último intento se devolvió: espera la corrección del alumno.
    case devuelta
    case sinEntregar
}

/// Una fila de `GET /tareas/:id/entregas`, lo justo para la pantalla.
struct FilaParaCalificar: Equatable, Identifiable {
    let alumnoId: String
    let nombre: String
    /// Falso = entregó y ya no está en el grupo (cambio de grupo o baja).
    let enElGrupo: Bool
    let entregaId: String?
    let entrego: Bool
    let enviadaEn: String?
    let fueraDePlazo: Bool
    let calificacion: Double?
    /// Nota sin publicar (tarea con notas en borrador).
    let calificacionBorrador: Double?
    let observacion: String?
    let observacionBorrador: String?
    /// Entregó por la plataforma: la nota va en el intento, no en el resumen.
    let conIntentos: Bool
    let devuelta: Bool

    var id: String { alumnoId }
    /// La nota que ve quien califica: el borrador manda sobre la publicada.
    var notaVigente: Double? { calificacionBorrador ?? calificacion }
    var observacionVigente: String { observacionBorrador ?? observacion ?? "" }
    var enBorrador: Bool { calificacionBorrador != nil }
}

struct EntregasParaCalificar: Equatable {
    let tareaId: String
    let titulo: String
    let curso: String
    let grupo: String?
    let venceEn: String?
    /// La tarea tiene rúbrica: por criterio se llena en la web.
    let conRubrica: Bool
    /// Zona del colegio: «entregó el 3 de dic» es un día del colegio, no del teléfono.
    let zona: TimeZone
    let filas: [FilaParaCalificar]
}

/// Lo que el servidor devolvió al guardar (de la entrega o del intento).
struct CalificacionGuardada: Equatable {
    let calificacion: Double?
    let calificacionBorrador: Double?
    let observacion: String?
    let observacionBorrador: String?
}

/// Lo que de verdad hay que mandar. `nil` = no lo toques; `""` en la observación = bórrala.
struct PorGuardar: Equatable {
    let calificacion: Double?
    let observacion: String?
}

enum LecturaDeNota: Equatable {
    case vacia
    case valida(Double)
    case invalida(String)
}

enum Revision: Equatable {
    /// Nada que guardar: no se manda nada (el servidor contestaría 400).
    case sinCambios
    case mal(String)
    case listo(PorGuardar)
}

/// A dónde va la nota: el servidor rechaza la del resumen cuando hay intentos.
enum DestinoDeNota: Equatable { case entrega, ultimoIntento, ninguno }

struct SeccionDeEntregas: Equatable {
    let titulo: String
    let estado: EstadoDeFila
    let filas: [FilaParaCalificar]
}

enum Calificar {

    /// La escala del plantel, igual que `CALIFICACION_MINIMA/MAXIMA` del servidor.
    static let minima = 0.0
    static let maxima = 100.0
    /// `LmsService.MAX_OBSERVACION`.
    static let maxRetroalimentacion = 1000

    /// Meses a mano, por la misma razón que `RelojEscolar` escribe las horas a
    /// mano: el formato del sistema no dice «dic.» igual en todas las versiones.
    private static let meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    static func estado(_ f: FilaParaCalificar) -> EstadoDeFila {
        if !f.entrego { return .sinEntregar }
        if f.devuelta { return .devuelta }
        if f.notaVigente != nil { return .calificada }
        return .porCalificar
    }

    /// Entregaron y se les puede poner nota. Quien no entregó o está en corrección no tiene campo.
    static func sePuedeCalificar(_ f: FilaParaCalificar) -> Bool {
        let e = estado(f)
        return e == .porCalificar || e == .calificada
    }

    private static func antes(_ a: String, _ b: String) -> Bool {
        a.localizedStandardCompare(b) == .orderedAscending
    }

    private static func porNombre(_ filas: [FilaParaCalificar]) -> [FilaParaCalificar] {
        filas.sorted { antes($0.nombre, $1.nombre) }
    }

    /// Primero lo que hay que calificar, luego lo ya calificado, luego lo que
    /// espera corrección y al final quien no entregó. Dentro de cada grupo, por
    /// nombre en español: es el orden de la lista en papel del maestro.
    static func ordenadas(_ filas: [FilaParaCalificar]) -> [FilaParaCalificar] {
        filas.sorted { x, y in
            let ex = estado(x).rawValue, ey = estado(y).rawValue
            if ex != ey { return ex < ey }
            return antes(x.nombre, y.nombre)
        }
    }

    static func secciones(_ filas: [FilaParaCalificar]) -> [SeccionDeEntregas] {
        let ordenadas = Calificar.ordenadas(filas)
        func sec(_ e: EstadoDeFila, _ titulo: String) -> SeccionDeEntregas? {
            let f = ordenadas.filter { estado($0) == e }
            return f.isEmpty ? nil : SeccionDeEntregas(titulo: "\(titulo) · \(f.count)", estado: e, filas: f)
        }
        return [
            sec(.porCalificar, "Por calificar"),
            sec(.calificada, "Calificadas"),
            sec(.devuelta, "Esperan corrección"),
            sec(.sinEntregar, "Sin entregar"),
        ].compactMap { $0 }
    }

    static func porCalificar(_ filas: [FilaParaCalificar]) -> Int {
        filas.filter { estado($0) == .porCalificar }.count
    }

    /// Los que siguen en el grupo y no han entregado; quien ya se fue del grupo no cuenta.
    static func sinEntregar(_ filas: [FilaParaCalificar]) -> Int {
        filas.filter { estado($0) == .sinEntregar && $0.enElGrupo }.count
    }

    /// «8 por calificar · 3 sin entregar». Con todo calificado lo dice, no «0 por calificar».
    static func resumen(_ filas: [FilaParaCalificar]) -> String {
        let por = porCalificar(filas)
        let sin = sinEntregar(filas)
        var partes = [por > 0 ? "\(por) por calificar" : "Todo calificado"]
        if sin > 0 { partes.append("\(sin) sin entregar") }
        return partes.joined(separator: " · ")
    }

    /// Alguna nota está sin publicar: la familia todavía no la ve.
    static func hayBorrador(_ filas: [FilaParaCalificar]) -> Bool {
        filas.contains { $0.enBorrador }
    }

    /// El siguiente alumno por calificar **después** de `despuesDe`, en el orden
    /// de la lista en papel (por nombre), dando la vuelta al llegar al final. Se
    /// decide por nombre y no por posición en pantalla porque al guardar, el
    /// alumno cambia de sección y la posición ya no dice nada. `nil` = no queda
    /// nadie por calificar.
    static func siguiente(_ filas: [FilaParaCalificar], despuesDe: String) -> String? {
        let lista = porNombre(filas)
        let i = lista.firstIndex { $0.alumnoId == despuesDe }
        let inicio = i.map { $0 + 1 } ?? 0
        let ciclo = Array(lista.dropFirst(inicio)) + Array(lista.prefix(inicio))
        return ciclo.first { $0.alumnoId != despuesDe && estado($0) == .porCalificar }?.alumnoId
    }

    /// Lo que llegó por la plataforma se califica en su ÚLTIMO intento («Esta
    /// entrega tiene intentos: califica el intento, no el resumen»); lo demás
    /// (papel, o registrada por el maestro) en la entrega.
    static func destino(_ f: FilaParaCalificar) -> DestinoDeNota {
        if f.conIntentos { return .ultimoIntento }
        if f.entregaId != nil { return .entrega }
        return .ninguno
    }

    /// El intento de número más alto; `nil` si no hay ninguno.
    static func ultimoIntento(_ intentos: [(id: String, numero: Int)]) -> String? {
        intentos.max { $0.numero < $1.numero }?.id
    }

    /// Solo dígitos y a lo más un punto, con al menos un dígito: «85», «92.5», «85.», «.5».
    private static func esNumero(_ t: String) -> Bool {
        var punto = false
        var digitos = 0
        for c in t {
            if c == "." {
                if punto { return false }
                punto = true
            } else if ("0"..."9").contains(c) {
                digitos += 1
            } else {
                return false
            }
        }
        return digitos > 0
    }

    /// Lo que el maestro tecleó: coma o punto, sin signo ni letras. Valida la
    /// escala antes de redondear, como el servidor, y redondea a un decimal
    /// («como se lee en una boleta»; así lo guarda el intento).
    static func leerNota(_ texto: String) -> LecturaDeNota {
        let t = texto.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: ",", with: ".")
        if t.isEmpty { return .vacia }
        guard esNumero(t) else { return .invalida("Escribe un número, por ejemplo 85 o 92.5.") }
        let normal = (t.hasPrefix(".") ? "0" : "") + t + (t.hasSuffix(".") ? "0" : "")
        guard let n = Double(normal), n.isFinite else { return .invalida("Escribe un número, por ejemplo 85 o 92.5.") }
        if n < minima || n > maxima {
            // Mismo texto que el servidor (`validarCalificacion`).
            return .invalida("Fuera de la escala del colegio, que va de \(notaLegible(minima)) a \(notaLegible(maxima)).")
        }
        return .valida((n * 10).rounded() / 10)
    }

    /// «85», «92.5». Siempre con punto: es la boleta, no el idioma del teléfono.
    static func notaLegible(_ v: Double) -> String {
        v == v.rounded(.down) ? String(Int(v)) : String(format: "%.1f", v)
    }

    /// Qué mandar al guardar: solo lo que cambió. Una nota igual a la que ya
    /// tiene no se manda; una retroalimentación igual tampoco.
    static func revisar(_ f: FilaParaCalificar, notaTexto: String, retroTexto: String) -> Revision {
        var nota: Double?
        switch leerNota(notaTexto) {
        case .invalida(let m): return .mal(m)
        case .vacia: nota = nil
        case .valida(let v): nota = (v == f.notaVigente) ? nil : v
        }
        let retro = retroTexto.trimmingCharacters(in: .whitespacesAndNewlines)
        if retro.count > maxRetroalimentacion {
            return .mal("La retroalimentación no puede pasar de \(maxRetroalimentacion) caracteres; llevas \(retro.count).")
        }
        let cambioRetro = retro != f.observacionVigente.trimmingCharacters(in: .whitespacesAndNewlines)
        if nota == nil && !cambioRetro { return .sinCambios }
        return .listo(PorGuardar(calificacion: nota, observacion: cambioRetro ? retro : nil))
    }

    /// Pone en la fila lo que el servidor confirmó, sin volver a pedir la lista entera.
    static func aplicarGuardado(_ filas: [FilaParaCalificar], alumnoId: String, _ g: CalificacionGuardada) -> [FilaParaCalificar] {
        filas.map {
            guard $0.alumnoId == alumnoId else { return $0 }
            return FilaParaCalificar(
                alumnoId: $0.alumnoId, nombre: $0.nombre, enElGrupo: $0.enElGrupo, entregaId: $0.entregaId,
                entrego: $0.entrego, enviadaEn: $0.enviadaEn, fueraDePlazo: $0.fueraDePlazo,
                calificacion: g.calificacion, calificacionBorrador: g.calificacionBorrador,
                observacion: g.observacion, observacionBorrador: g.observacionBorrador,
                conIntentos: $0.conIntentos, devuelta: $0.devuelta
            )
        }
    }

    /// La confirmación breve de después de guardar. Dice la verdad sobre el borrador.
    static func textoDeGuardado(nombre: String, _ g: CalificacionGuardada) -> String {
        let nota = g.calificacionBorrador ?? g.calificacion
        if g.calificacionBorrador != nil, let n = nota {
            return "Borrador guardado: \(nombre) · \(notaLegible(n)). La familia lo verá cuando lo publiques desde la web."
        }
        if let n = nota { return "Guardada: \(nombre) · \(notaLegible(n))" }
        return "Retroalimentación guardada: \(nombre)"
    }

    /// «3 dic» en el calendario del colegio. `nil` si la fecha no se puede leer.
    static func diaYMes(_ iso: String, zona: TimeZone) -> String? {
        guard let fecha = RelojEscolar.instante(iso) else { return nil }
        var calendario = Calendar(identifier: .gregorian)
        calendario.timeZone = zona
        let c = calendario.dateComponents([.day, .month], from: fecha)
        guard let dia = c.day, let mes = c.month, (1...12).contains(mes) else { return nil }
        return "\(dia) \(meses[mes - 1])"
    }

    /// El renglón de debajo del nombre.
    static func textoDeEntrega(_ f: FilaParaCalificar, zona: TimeZone) -> String {
        switch estado(f) {
        case .sinEntregar: return "Sin entregar"
        case .devuelta: return "Devuelta: espera la corrección"
        case .porCalificar, .calificada:
            let dia = f.enviadaEn.flatMap { diaYMes($0, zona: zona) }
            return dia.map { "Entregó \($0)" } ?? "Entregó"
        }
    }

    /// Va en su propia línea: junto a «Fuera de plazo» no cabe en un teléfono
    /// angosto y la insignia se partía en dos renglones.
    static func avisoDeGrupo(_ f: FilaParaCalificar) -> String? {
        f.enElGrupo ? nil : "Ya no está en el grupo"
    }
}
