import Foundation

/// Un aviso del colegio, ya sin lo que la pantalla no mira.
///
/// Espejo de `AvisoDelPortal` de `apps/web/lib/api.ts`. `alumnoId` existe en la
/// base y el tipo del dominio de la web no lo declaraba: el campo **viaja** en
/// cada respuesta de `listarDeTutor`, simplemente nadie lo leía. Sin él, una
/// madre con tres hijos abre «14 avisos sin leer» y tiene que deducir de quién
/// es cada uno por el texto —cuando el texto lo dice, que no siempre—.
struct AvisoDelPortal: Equatable {
    let id: String
    /// `ENTRADA`, `COBRO`, `TAREA`… Texto y no `enum`: un tipo nuevo en el
    /// servidor no puede tumbar la bandeja.
    let tipo: String
    let titulo: String
    let cuerpo: String
    /// Por dónde se mandó además del portal: `INAPP`, `WHATSAPP`, `SMS`, `CORREO`.
    let canal: String
    /// `nil` = es de la familia entera, no de un hijo en concreto.
    let alumnoId: String?
    /// `nil` = sin leer. Es el filtro de la bandeja.
    var leidaEn: String?
    let creadoEn: String
    /// De los avisos del alumno: a qué lleva (`TAREA`, `CALIFICACION`…); `nil` = a ninguna parte.
    var destinoTipo: String? = nil
    /// Del aviso de un comunicado (`COMUNICADO`) o de un mensaje (`CONVERSACION`): el id del registro exacto al que lleva.
    var destinoRegistroId: String? = nil
}

/// Un aviso con el hijo del que habla, si es de alguno.
struct AvisoConHijo: Equatable {
    let aviso: AvisoDelPortal
    /// `nil` = de la familia entera, o de un alumno que ya no está.
    let hijoId: String?
    /// El nombre de pila, para la etiqueta. `nil` cuando no hay a quién ponerle.
    let hijo: String?
}

/// Cuántos avisos tiene cada hijo. El orden es el de `hijos`.
struct ConteoDeAvisos: Equatable {
    let hijoId: String?
    let hijo: String
    let sinLeer: Int
    let total: Int
}

/// Qué se enseña en la bandeja.
///
/// En TypeScript esto es `hijoId?: string | null`, donde `undefined` significa
/// «todos» y `null` significa «solo los de la familia». En Swift eso sería un
/// `String??`, que es exactamente la clase de tipo que nadie lee bien dos veces.
/// Un `enum` dice lo mismo y el `switch` obliga a agotar los tres casos.
enum FiltroDeHijo: Equatable {
    case todos
    case deLaFamilia
    case hijo(String)
}

/// La bandeja de avisos, sabiendo de qué hijo es cada uno.
///
/// Espejo de `apps/web/app/familia/_piezas/avisos.ts` (230 líneas de prueba).
///
/// ── Los avisos que no son de ningún hijo ──
///
/// Un cobro del ciclo, un aviso de consentimiento o un resumen semanal llegan
/// con `alumnoId` vacío, y eso **no es un fallo del dato**: son de la familia
/// entera. Se agrupan aparte, con su propia etiqueta, y no se reparten entre
/// los hijos ni se esconden. Repartirlos duplicaría el mismo aviso tres veces;
/// esconderlos dejaría fuera precisamente los de dinero.
///
/// ── Y los de un hijo que ya no está en el expediente ──
///
/// Un aviso puede nombrar a un alumno que hoy no aparece en `GET /familia/hijos`:
/// se dio de baja, se cambió de colegio, o el vínculo se corrigió. El aviso
/// sigue siendo suyo y sigue en la bandeja, sin etiqueta que no se puede
/// escribir. Borrar de la vista un aviso que la escuela mandó es peor que
/// enseñarlo sin nombre.
enum Avisos {

    /// La etiqueta del grupo que no es de ningún hijo.
    static let etiquetaDeLaFamilia = "De la familia"

    /// Solo el nombre de pila: en una etiqueta de móvil no cabe el completo.
    ///
    /// El `split(/\s+/)` de JavaScript sobre un nombre que empieza por espacio
    /// devuelve una primera pieza vacía; el de Swift la descarta. La diferencia
    /// solo se nota con datos sucios, y en ese caso Swift acierta más: enseña el
    /// primer nombre de verdad en vez de una etiqueta en blanco.
    static func nombreDePila(_ nombre: String) -> String {
        let partes = nombre.split(whereSeparator: { $0.isWhitespace })
        guard let primera = partes.first else { return nombre }
        return String(primera)
    }

    /// Le pone a cada aviso el hijo del que habla, si es de alguno.
    static func etiquetar(
        _ avisos: [AvisoDelPortal],
        hijos: [HijoConSuDia]
    ) -> [AvisoConHijo] {
        var nombreDe: [String: String] = [:]
        for h in hijos { nombreDe[h.alumnoId] = nombreDePila(h.nombre) }

        return avisos.map { aviso in
            // Un `alumnoId` que no está entre los hijos de hoy se trata como los
            // de la familia: el aviso se queda, sin etiqueta.
            let nombre = aviso.alumnoId.flatMap { nombreDe[$0] }
            return AvisoConHijo(
                aviso: aviso,
                hijoId: nombre == nil ? nil : aviso.alumnoId,
                hijo: nombre
            )
        }
    }

    /// El conteo por hijo, para los filtros de la bandeja.
    ///
    /// Los hijos sin un solo aviso salen igual, con cero. Un filtro que aparece
    /// y desaparece según el día es un filtro que no se aprende a usar.
    ///
    /// La fila de «la familia» solo sale si de verdad hay avisos sin hijo: un
    /// botón que siempre enseña «(0)» ocupa una línea de un móvil para nada.
    ///
    /// El orden es el de `hijos`, y por eso las filas se construyen en un
    /// arreglo y no en un diccionario: un `Dictionary` de Swift **no conserva el
    /// orden de inserción**, al revés que el `Map` de JavaScript que usa la web.
    /// Copiar aquel código con un diccionario habría dejado los filtros bailando
    /// entre arranques.
    static func conteoPorHijo(
        _ etiquetados: [AvisoConHijo],
        hijos: [HijoConSuDia]
    ) -> [ConteoDeAvisos] {
        var sinLeerDe: [Int] = Array(repeating: 0, count: hijos.count)
        var totalDe: [Int] = Array(repeating: 0, count: hijos.count)
        var posicion: [String: Int] = [:]
        for (i, h) in hijos.enumerated() { posicion[h.alumnoId] = i }

        var sinLeerFamilia = 0
        var totalFamilia = 0

        for e in etiquetados {
            let indice = e.hijoId.flatMap { posicion[$0] }
            if let i = indice {
                totalDe[i] += 1
                if e.aviso.leidaEn == nil { sinLeerDe[i] += 1 }
            } else {
                totalFamilia += 1
                if e.aviso.leidaEn == nil { sinLeerFamilia += 1 }
            }
        }

        var filas: [ConteoDeAvisos] = []
        for (i, h) in hijos.enumerated() {
            filas.append(
                ConteoDeAvisos(
                    hijoId: h.alumnoId,
                    hijo: nombreDePila(h.nombre),
                    sinLeer: sinLeerDe[i],
                    total: totalDe[i]
                )
            )
        }
        if totalFamilia > 0 {
            filas.append(
                ConteoDeAvisos(
                    hijoId: nil,
                    hijo: etiquetaDeLaFamilia,
                    sinLeer: sinLeerFamilia,
                    total: totalFamilia
                )
            )
        }
        return filas
    }

    /// Aplica los dos filtros de la bandeja en una sola pasada.
    static func filtrar(
        _ etiquetados: [AvisoConHijo],
        de quien: FiltroDeHijo = .todos,
        soloSinLeer: Bool = false
    ) -> [AvisoConHijo] {
        etiquetados.filter { e in
            if soloSinLeer && e.aviso.leidaEn != nil { return false }
            switch quien {
            case .todos: return true
            case .deLaFamilia: return e.hijoId == nil
            case let .hijo(id): return e.hijoId == id
            }
        }
    }

    /// Cuántos quedan por leer. Es la cifra de la portada.
    static func sinLeer(_ avisos: [AvisoDelPortal]) -> [AvisoDelPortal] {
        avisos.filter { $0.leidaEn == nil }
    }
}
