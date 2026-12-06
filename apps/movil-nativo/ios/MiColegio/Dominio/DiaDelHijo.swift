import Foundation

/// La única pregunta que trae a un papá a esta app: **¿llegó mi hijo hoy?**
///
/// Espejo exacto de `dominio/DiaDelHijo.kt`. Si algún día iOS y Android
/// contestan distinto a un mismo caso, el error está aquí: el Kotlin es el que
/// está probado y corriendo, y este archivo es la copia.
///
/// Sus reglas están ganadas a base de defectos reales en el portal web:
///
/// ── 1. La puntualidad tiene TRES estados, no dos ──
///
/// Puntual, retardo y **sin juzgar**. El tercero no es un adorno: el motor de
/// acceso guarda `clasificacion = null` cuando nadie ha mirado ese paso, y eso
/// no es «llegó puntual» ni es «llegó tarde». En la web, tratar la puntualidad
/// como booleano hizo que 1.868 de 2.440 entradas de preescolar salieran como
/// retardo — a una madre le decía que su hija llegó tarde cuando no era verdad.
/// El tipo era correcto en las dos versiones y ningún compilador dijo nada.
///
/// Por eso aquí es un `enum` y no un `Bool`, y por eso el `switch` que lo
/// consume no tiene rama `default`: si mañana aparece un cuarto estado, esto no
/// compila, que es exactamente lo que uno quiere.
///
/// ── 2. Un retardo no es una falta ──
///
/// Están separados a propósito. Contarlos juntos le diría a una madre que su
/// hijo faltó estando sentado en clase.
///
/// ── 3. «No ha cruzado» no es lo mismo antes y después de la hora de entrada ──
///
/// A las 7:10 es normal; a las 9:30 es una llamada al colegio. La diferencia la
/// marca la hora límite del nivel, que **la decide el servidor** y llega en
/// `GET /jornada`. Aquí no se escribe ninguna hora fija: una hora en el cliente
/// es una hora que el usuario puede mover cambiando el reloj del aparato.
enum Puntualidad: Equatable {
    /// El motor selló la entrada dentro de la ventana.
    case puntual

    /// El motor la selló como retardo. Cuenta en su expediente.
    case retardo

    /// Hay entrada, pero nadie la ha clasificado (`clasificacion = null`), o la
    /// hora la puso una persona y no el torniquete.
    ///
    /// **No se pinta como puntual.** «No sabemos» y «llegó a tiempo» son cosas
    /// distintas, y un portal que las confunda le está afirmando a una familia
    /// algo que nadie comprobó.
    case sinJuzgar
}

/// Qué se le enseña hoy al papá sobre un hijo.
///
/// En Kotlin esto es una `sealed interface` con cuatro implementaciones; aquí es
/// un `enum` con valores asociados, que es la misma idea con la sintaxis de
/// Swift: un conjunto cerrado que el `switch` obliga a agotar.
enum EstadoDelDia: Equatable {

    /// Fin de semana y ningún paso: no se espera a nadie. Si hay un paso (un
    /// sábado con evento), gana el paso: se enseña la entrada o la salida.
    case finDeSemana

    /// Consta la salida y no la entrada. Decisión de Adam (06-12-2026): el
    /// torniquete dice lo que pasó por la puerta; no es «estuvo» ni «no vino».
    /// `hora` solo si la vio una máquina.
    case soloSalida(hora: String?)

    /// Todavía no ha cruzado y la entrada sigue abierta. No es noticia.
    /// `cierraALas` es la hora límite de SU nivel, ya legible.
    case esperando(cierraALas: String?)

    /// No ha cruzado y la entrada ya cerró. Esto sí es noticia, y es el único
    /// caso en el que la pantalla sugiere hacer algo.
    case sinEntrada

    /// Cruzó. `hora` solo se rellena cuando de verdad la observó una máquina.
    ///
    /// `horaObservada` es `false` cuando la hora es una convención —un marcaje
    /// capturado a mano por un maestro—. La pantalla **no imprime la hora** en
    /// ese caso: decir «llegó a las 10:35» sobre algo que significa «el maestro
    /// lo tecleó a las 10:35» es afirmar lo que nadie vio. Es la misma regla que
    /// el «no tocar» del proyecto: un marcaje MANUAL cuenta como asistencia,
    /// nunca como puntualidad.
    /// `salida`: hora de su salida del día si ya consta y la vio el torniquete.
    case entro(hora: String?, puntualidad: Puntualidad, horaObservada: Bool, salida: String?)
}

/// Un paso por la puerta, tal como llega del servidor.
struct MarcajeDelDia: Equatable {
    let alumnoId: String
    let ocurrioEn: String
    let sentido: String
    /// `ENTRADA`, `RETARDO`, `NINGUNA` o `nil` si nadie lo ha juzgado.
    let clasificacion: String?
    /// `TORNIQUETE`, `MANUAL` o `IMPORTADO`. Ausente = TORNIQUETE.
    let origen: String?
}

enum DiaDelHijo {

    /// El estado de un hijo hoy.
    ///
    /// - Parameters:
    ///   - marcajes: solo los suyos, del día escolar en curso.
    ///   - cierreHhMm: hora límite de entrada de SU nivel, «HH:MM», la que
    ///     publica el servidor. `nil` = el colegio no la tiene configurada, y
    ///     entonces **nunca** se dice «no llegó»: sin hora de corte no hay forma
    ///     honesta de saber si ya es tarde.
    static func estado(
        marcajes: [MarcajeDelDia],
        cierreHhMm: String?,
        zona: TimeZone,
        ahora: Date
    ) -> EstadoDelDia {
        // El paso manda sobre el calendario: un sábado con evento se enseña la
        // entrada (decisión de Adam, 06-12-2026). Sin pasos, el fin de semana
        // no espera a nadie.
        let salida = salidaDelDia(marcajes)
        var horaDeSalida: String?
        if let s = salida, origenDe(s) == "TORNIQUETE" {
            horaDeSalida = RelojEscolar.hora(s.ocurrioEn, zona: zona)
        }
        if let entrada = entradaDelDia(marcajes) {
            let deMaquina = origenDe(entrada) == "TORNIQUETE"
            return .entro(
                hora: deMaquina ? RelojEscolar.hora(entrada.ocurrioEn, zona: zona) : nil,
                puntualidad: puntualidadDe(entrada),
                horaObservada: deMaquina,
                salida: horaDeSalida
            )
        }
        if salida != nil { return .soloSalida(hora: horaDeSalida) }

        if RelojEscolar.esFinDeSemana(zona: zona, ahora: ahora) { return .finDeSemana }

        let cierre = cierreHhMm.flatMap { RelojEscolar.minutosDeHhMm($0) }
        let legible = cierreHhMm.map { RelojEscolar.hhmmLegible($0) }
        // Sin hora de corte no se afirma que no llegó: se dice que se espera.
        guard let cierre = cierre else { return .esperando(cierraALas: legible) }

        if RelojEscolar.minutosDelDia(zona: zona, ahora: ahora) > cierre {
            return .sinEntrada
        }
        return .esperando(cierraALas: legible)
    }

    /// Su entrada del día: la primera, saltando las que el motor descartó.
    ///
    /// `NINGUNA` es el motor diciendo con todas las letras que ese paso no
    /// cuenta —intento fallido, o segundo paso comido por el anti-passback—.
    /// Un `nil` **no** se salta: nadie lo ha mirado, y saltarlo sería la app
    /// decidiendo por su cuenta qué paso vale.
    static func entradaDelDia(_ marcajes: [MarcajeDelDia]) -> MarcajeDelDia? {
        marcajes
            .filter { $0.sentido == "ENTRADA" && $0.clasificacion != "NINGUNA" }
            .min { $0.ocurrioEn < $1.ocurrioEn }
    }

    /// Su salida del día: la última, saltando las descartadas (`NINGUNA`).
    static func salidaDelDia(_ marcajes: [MarcajeDelDia]) -> MarcajeDelDia? {
        marcajes
            .filter { $0.sentido == "SALIDA" && $0.clasificacion != "NINGUNA" }
            .max { $0.ocurrioEn < $1.ocurrioEn }
    }

    /// Los marcajes de cada alumno, agrupados.
    static func porAlumno(_ marcajes: [MarcajeDelDia]) -> [String: [MarcajeDelDia]] {
        Dictionary(grouping: marcajes, by: { $0.alumnoId })
    }

    // MARK: - Cocina interna

    private static func origenDe(_ m: MarcajeDelDia) -> String { m.origen ?? "TORNIQUETE" }

    private static func puntualidadDe(_ m: MarcajeDelDia) -> Puntualidad {
        // El origen manda sobre la clasificación: un marcaje manual llega con
        // `clasificacion = null` y sin esto sería indistinguible de un paso del
        // torniquete que nadie ha juzgado.
        if origenDe(m) != "TORNIQUETE" { return .sinJuzgar }
        switch m.clasificacion {
        case "ENTRADA": return .puntual
        case "RETARDO": return .retardo
        default: return .sinJuzgar
        }
    }
}
