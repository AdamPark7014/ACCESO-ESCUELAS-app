import Foundation

/// El reloj del colegio. Espejo de `dominio/RelojEscolar.kt` del Android, que a
/// su vez traduce `apps/web/lib/reloj.ts`, con la misma regla innegociable:
///
/// **Nada de calcular «qué día es hoy» con la zona del aparato.** En la web ese
/// fallo era el navegador en UTC: a partir de las 18:00 de México ya era el día
/// siguiente y la jornada de la mañana desaparecía de la pantalla. En el
/// teléfono es peor, porque el aparato viaja: un papá en un vuelo a Madrid abre
/// la app a las ocho de la mañana de allí, el teléfono dice que son las 8:00 del
/// día 9, y la app le pediría al servidor la asistencia de mañana —que no
/// existe— en vez de la de hoy. Le diría que su hijo no ha llegado.
///
/// Por eso todas las funciones toman una `zona` explícita y **ninguna llama a
/// `TimeZone.current`**. Es el equivalente exacto del `ZoneId.systemDefault()`
/// que el Kotlin también tiene prohibido.
///
/// ── De dónde sale la zona ──
///
/// `GET /tenants/:id/jornada` la publica en `zona`. Esa es la buena y es la que
/// usa la pantalla. La constante de abajo es el respaldo para cuando esa
/// petición falla —es opcional a propósito— y para el arranque en frío.
///
/// ── Por qué las horas se escriben a mano ──
///
/// `DateFormatter` con `"h:mm a"` depende del `Locale`, y el mismo código da
/// «7:45 a. m.», «7:45 a.m.» o «7:45 AM» según el idioma del teléfono y la
/// versión de iOS. La misma prueba pasaría en un simulador y fallaría en el
/// teléfono de una familia. Doce líneas de aritmética valen más que eso. Es la
/// misma decisión que en Kotlin, y por el mismo motivo.
enum RelojEscolar {

    /// El respaldo, no la verdad. Igual que en `RelojEscolar.kt`: la zona la
    /// manda el plantel. Un colegio de Tijuana va en otro huso y con esta
    /// constante vería las horas de la Ciudad de México.
    ///
    /// `TimeZone(identifier:)` puede devolver `nil`, así que hay un respaldo del
    /// respaldo. Se cae a GMT y **no** a `TimeZone.current`: si la base de husos
    /// del sistema no tuviera México, tomar la del aparato sería exactamente el
    /// defecto que este archivo existe para evitar. GMT está mal en todas partes
    /// por igual, que es lo honesto.
    static let zonaPorOmision: TimeZone = TimeZone(identifier: "America/Mexico_City") ?? .gmt

    /// «America/Tijuana» → la zona; texto inválido o nulo → el respaldo.
    static func zonaOSuplente(_ zona: String?) -> TimeZone {
        guard let zona = zona, !zona.isEmpty else { return zonaPorOmision }
        return TimeZone(identifier: zona) ?? zonaPorOmision
    }

    /// Un instante ISO del servidor. Devuelve `nil` si el texto no es una fecha:
    /// un campo con basura no puede tumbar la pantalla del papá.
    ///
    /// Se prueban dos formatos porque la API manda los dos. Prisma serializa
    /// `DateTime` a través de `JSON.stringify`, que produce
    /// `2026-09-09T13:43:00.000Z` —con milésimas—, y un `ISO8601DateFormatter`
    /// por omisión **no** las acepta: devolvería `nil` para toda fila real. El
    /// otro formato, sin milésimas, es el que se escribe en las pruebas y el que
    /// sale de un `toISOString()` truncado. En Kotlin este doble intento existía
    /// por otra razón (la «Z» estricta de Android 7), pero cubre lo mismo.
    static func instante(_ iso: String) -> Date? {
        if let d = conMilesimas.date(from: iso) { return d }
        return sinMilesimas.date(from: iso)
    }

    /// «2026-09-08» del día escolar de hoy. Es lo que espera `?fecha=`.
    static func fechaEscolarDeHoy(zona: TimeZone, ahora: Date) -> String {
        let p = partes(zona: zona, instante: ahora)
        return cuatroDigitos(p.year) + "-" + dosDigitos(p.month) + "-" + dosDigitos(p.day)
    }

    /// Sábado o domingo **en el calendario del colegio**, no en el del teléfono.
    ///
    /// Ojo con el mapeo, que no es el de Kotlin: `DayOfWeek.value` de Java es
    /// 1 = lunes … 7 = domingo, y el componente `weekday` de `Calendar` es
    /// 1 = domingo … 7 = sábado. Los dos códigos dicen lo mismo con números
    /// distintos; copiar el `6 || 7` del Kotlin habría marcado como fin de
    /// semana el viernes y el sábado.
    static func esFinDeSemana(zona: TimeZone, ahora: Date) -> Bool {
        var calendario = Calendar(identifier: .gregorian)
        calendario.timeZone = zona
        let dia = calendario.component(.weekday, from: ahora)
        return dia == 1 || dia == 7
    }

    /// «7:45 a.m.» — la hora del colegio. Devuelve el crudo si no se puede leer.
    static func hora(_ iso: String, zona: TimeZone) -> String {
        guard let i = instante(iso) else { return iso }
        let p = partes(zona: zona, instante: i)
        return reloj12(hora24: p.hour, minuto: p.minute)
    }

    /// Minutos desde la medianoche del colegio, para comparar con la jornada.
    static func minutosDelDia(zona: TimeZone, ahora: Date) -> Int {
        let p = partes(zona: zona, instante: ahora)
        return p.hour * 60 + p.minute
    }

    /// «08:15» → 495. `nil` si el campo viene vacío o con basura.
    ///
    /// A mano y sin expresiones regulares: son doce líneas legibles frente a un
    /// patrón que hay que leer dos veces, y aquí no hay compilador que avise si
    /// el patrón está mal escrito.
    static func minutosDeHhMm(_ hhmm: String) -> Int? {
        let limpio = hhmm.trimmingCharacters(in: .whitespacesAndNewlines)
        let partes = limpio.split(separator: ":", omittingEmptySubsequences: false)
        guard partes.count == 2 else { return nil }

        let textoHora = String(partes[0])
        let textoMinuto = String(partes[1])
        guard (1...2).contains(textoHora.count), textoMinuto.count == 2 else { return nil }
        guard let h = enteroDeDigitos(textoHora), let m = enteroDeDigitos(textoMinuto) else { return nil }
        guard h <= 23, m <= 59 else { return nil }
        return h * 60 + m
    }

    /// «08:00» → «8:00 a.m.», para escribir el criterio en cristiano.
    static func hhmmLegible(_ hhmm: String) -> String {
        guard let minutos = minutosDeHhMm(hhmm) else { return hhmm }
        return reloj12(hora24: minutos / 60, minuto: minutos % 60)
    }

    // MARK: - Cocina interna

    /// `Int(texto)` acepta «+7», « 7» y «７» (dígitos anchos). Aquí solo valen
    /// los diez dígitos ASCII: «+8:00» no es una hora de entrada.
    private static func enteroDeDigitos(_ texto: String) -> Int? {
        guard !texto.isEmpty else { return nil }
        var valor = 0
        for caracter in texto.unicodeScalars {
            guard caracter.value >= 48, caracter.value <= 57 else { return nil }
            valor = valor * 10 + Int(caracter.value - 48)
        }
        return valor
    }

    private static func partes(
        zona: TimeZone,
        instante: Date
    ) -> (year: Int, month: Int, day: Int, hour: Int, minute: Int) {
        var calendario = Calendar(identifier: .gregorian)
        calendario.timeZone = zona
        let c = calendario.dateComponents([.year, .month, .day, .hour, .minute], from: instante)
        return (c.year ?? 0, c.month ?? 0, c.day ?? 0, c.hour ?? 0, c.minute ?? 0)
    }

    private static func reloj12(hora24: Int, minuto: Int) -> String {
        let sufijo = hora24 < 12 ? "a.m." : "p.m."
        let h = hora24 % 12 == 0 ? 12 : hora24 % 12
        return "\(h):\(dosDigitos(minuto)) \(sufijo)"
    }

    /// Relleno a mano en vez de `String(format:)`. No es manía: `%d` en un
    /// `String(format:)` de Swift lee 32 bits de un `Int` de 64, y el relleno de
    /// ceros de `%02d` depende de la configuración regional del proceso. Para
    /// dos dígitos no compensa ninguna de las dos dudas.
    private static func dosDigitos(_ n: Int) -> String {
        n < 10 && n >= 0 ? "0\(n)" : "\(n)"
    }

    private static func cuatroDigitos(_ n: Int) -> String {
        var texto = "\(n)"
        while texto.count < 4 { texto = "0" + texto }
        return texto
    }

    private static let conMilesimas: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    private static let sinMilesimas: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()
}
