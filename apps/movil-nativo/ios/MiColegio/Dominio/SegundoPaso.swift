import Foundation

/// Reglas del segundo paso al entrar (verificación en dos pasos). Espejo de `dominio/SegundoPaso.kt` y de
/// `apps/web/lib/dos-pasos.ts`: el código de la aplicación son 6 números y uno de respaldo, 10 letras o números con
/// forma `ABCDE-12345`. El servidor normaliza los dos; aquí solo se decide cuándo dejar apretar «Entrar».
enum SegundoPaso {

    /// Lo que dura el desafío en el servidor (`expiresIn: '5m'` en `auth.service.ts`).
    static let vigencia: TimeInterval = 5 * 60

    /// Si pegan «123 456» o «123-456» queda `123456`.
    static func soloSeisNumeros(_ texto: String) -> String {
        String(texto.filter { ("0"..."9").contains($0) }.prefix(6))
    }

    static func codigoCompleto(_ texto: String) -> Bool {
        texto.count == 6 && texto.allSatisfy { ("0"..."9").contains($0) }
    }

    /// Las letras y números de un código de respaldo (`codigos-respaldo.ts`): sin 0/O, 1/I/L, que se confunden.
    private static let alfabetoRespaldo = Set("ABCDEFGHJKMNPQRSTUVWXYZ23456789")

    /// «abcde23456», «ABCDE 23456» o «abcde-23456» se ven como `ABCDE-23456`. Lo que no puede estar en un código no
    /// entra: mandarlo solo sumaría un intento fallido hacia el bloqueo de la cuenta.
    static func formaDeRespaldo(_ texto: String) -> String {
        let limpio = String(texto.uppercased().filter { alfabetoRespaldo.contains($0) }.prefix(10))
        guard limpio.count > 5 else { return limpio }
        return String(limpio.prefix(5)) + "-" + String(limpio.dropFirst(5))
    }

    static func respaldoCompleto(_ texto: String) -> Bool {
        formaDeRespaldo(texto).range(of: "^[A-Z0-9]{5}-[A-Z0-9]{5}$", options: .regularExpression) != nil
    }

    /// Pasados 5 minutos el servidor ya no acepta el desafío: se vuelve a pedir la contraseña sin gastar un intento.
    static func desafioVencido(pedidoEn: Date, ahora: Date) -> Bool {
        ahora.timeIntervalSince(pedidoEn) >= vigencia
    }

    /// Qué decir cuando el segundo paso falla, y si hay que volver a la contraseña. Mismo criterio que la web
    /// (`mensajeDelSegundoPaso`) y que `SegundoPaso.kt`, más un caso: con la cuenta bloqueada o cerrada el servidor
    /// contesta «Credenciales inválidas» a cualquier código; quedarse aquí sería un callejón sin salida.
    struct Fallo: Equatable {
        let texto: String
        let volverALaContrasena: Bool
    }

    static func fallo(codigoHttp: Int?, mensajeDelServidor: String?, conRespaldo: Bool, sinSenal: Bool) -> Fallo {
        if sinSenal { return Fallo(texto: TextosDeMensajes.sinConexion, volverALaContrasena: false) }
        let m = (mensajeDelServidor ?? "").lowercased()
        if (m.contains("venci") || m.contains("inválido")) && m.contains("desaf") {
            return Fallo(texto: "Pasaron más de 5 minutos. Vuelve a escribir tu correo y tu contraseña.", volverALaContrasena: true)
        }
        switch codigoHttp {
        case 401:
            if m.contains("credenciales") {
                return Fallo(texto: "No pudimos entrar. Vuelve a escribir tu correo y tu contraseña.", volverALaContrasena: true)
            }
            return Fallo(
                texto: conRespaldo
                    ? "Ese código de respaldo no sirve: está mal escrito o ya lo usaste. Cada uno sirve una sola vez."
                    : "Ese número no coincide. Escribe el que se ve ahora en tu aplicación: cambia cada 30 segundos.",
                volverALaContrasena: false
            )
        case 403:
            return Fallo(texto: "Tu cuenta quedó bloqueada unos minutos por tantos intentos. Espera 15 minutos y vuelve a entrar.", volverALaContrasena: true)
        case 429:
            return Fallo(texto: "Demasiados intentos seguidos. Espera un minuto y vuelve a probar.", volverALaContrasena: false)
        default:
            return Fallo(texto: "No pudimos comprobarlo. Revisa tu conexión y vuelve a intentar.", volverALaContrasena: false)
        }
    }

    /// Texto de un fallo al entrar, al canjear el código o al pedir el enlace: sin señal, demasiados intentos (429) o
    /// lo que el servidor ya redactó. El 401 del login se queda con el respaldo: el servidor contesta lo mismo para
    /// «no existe» y «contraseña mala», a propósito.
    static func textoDeFallo(_ error: Error, respaldo: String, esLogin: Bool = false) -> String {
        if case .transporte? = error as? ErrorApi { return TextosDeMensajes.sinConexion }
        // Ni sesión ni desafío: un servidor más nuevo que esta versión de la app.
        if case .respuestaIncompleta? = error as? ErrorDeEntrada { return Textos.accesoAppVieja }
        let codigo = Colegiaturas.codigo(de: error)
        if codigo == 429 { return Textos.accesoDemasiados }
        if esLogin && codigo == 401 { return respaldo }
        return Colegiaturas.mensaje(de: error, respaldo: respaldo)
    }
}
