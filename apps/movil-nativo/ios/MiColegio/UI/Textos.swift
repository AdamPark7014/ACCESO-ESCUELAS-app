import Foundation

/// Todo el texto de pantalla, en español y en un solo sitio.
///
/// Es el equivalente de `res/values/strings.xml` del Android. No hay
/// `Localizable.strings` ni `NSLocalizedString` a propósito: hoy hay un idioma,
/// y un catálogo de traducciones vacío es ceremonia sin lector. El día que haya
/// dos idiomas, este archivo es lo único que hay que convertir.
///
/// Los que llevan hueco son funciones, no cadenas con `%@`: el compilador
/// comprueba que se les pasa el argumento, cosa que un formato no hace.
enum Textos {
    static let nombreApp = "Mi colegio"

    // Acceso
    static let accesoTitulo = "Entra con tu cuenta"
    static let accesoSubtitulo = "La misma que usas en el portal del colegio."
    static let accesoCorreo = "Correo"
    static let accesoContrasena = "Contraseña"
    static let accesoEntrar = "Entrar"
    static let accesoEntrando = "Entrando…"
    static let accesoFaltanDatos = "Escribe tu correo y tu contraseña."
    static let accesoFallo = "No pudimos entrar. Revisa tu correo y tu contraseña."

    /// Cuando el paquete salió sin `API_BASE_URL`. Ver `Configuracion`.
    ///
    /// Se dice en voz alta y no se disfraza de error de red: un papá que lee
    /// «revisa tu conexión» va a culpar a su teléfono de un fallo de quien
    /// compiló la app.
    static let accesoSinConfigurar =
        "Esta copia de la app no tiene configurada la dirección del colegio. "
        + "No es tu conexión: avisa a quien te la instaló."

    // Hijos
    static let hijosTitulo = "Hoy"
    static let hijosSalir = "Salir"
    static let hijosReintentar = "Reintentar"
    static let hijosSinHijos =
        "No hay ningún alumno asociado a tu cuenta. Habla con la dirección del colegio."
    static let hijosSinGrupo = "Sin grupo asignado"
    static let hijosSinFoto =
        "Este colegio no guarda fotografías de menores. El círculo con las iniciales es la "
        + "decisión, no una carencia."
    static let hijosSinTenant =
        "Tu cuenta no está asociada a ningún colegio. Habla con la dirección."
    static let hijosFalloRefresco = "No pudimos actualizar. Revisa tu conexión."
    static let hijosSesionExpirada = "Tu sesión terminó. Vuelve a entrar."

    static func hijosActualizado(_ hora: String) -> String { "Actualizado a las \(hora)" }

    // El renglón que contesta la pregunta
    static let diaFinDeSemana = "Hoy no hay clases."
    static let diaEsperandoSinHora = "Todavía no ha cruzado."
    static func diaEsperando(_ cierre: String) -> String {
        "Todavía no ha cruzado. La entrada cierra a las \(cierre)."
    }
    static let diaNoLlego = "No ha cruzado y la entrada ya cerró."
    static func diaLlegoPuntual(_ hora: String) -> String { "Llegó a las \(hora)." }
    static func diaLlegoConRetardo(_ hora: String) -> String { "Llegó a las \(hora), con retardo." }
    static func diaCruzo(_ hora: String) -> String { "Cruzó a las \(hora)." }
    /// Sin hora: la puso una persona. Ver `EstadoDelDia.llego`.
    static let diaConfirmadoSinHora = "El colegio confirmó que vino."
}
