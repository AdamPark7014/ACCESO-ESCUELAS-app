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
    static let nombreApp = "QuillSlate"

    // Acceso
    static let accesoTitulo = "Entra con tu cuenta"
    static let accesoSubtitulo = "La misma que usas en el portal del colegio."
    static let accesoCorreo = "Correo"
    static let accesoContrasena = "Contraseña"
    static let accesoEntrar = "Entrar"
    static let accesoEntrando = "Entrando…"
    static let accesoFaltanDatos = "Escribe tu correo y tu contraseña."
    static let accesoFallo = "No pudimos entrar. Revisa tu correo y tu contraseña."
    static let accesoOlvide = "¿Olvidaste tu contraseña?"
    /// El alta (leer el QR con otra app y confirmar) se hace una vez en la web: en el mismo teléfono habría que
    /// escanear la pantalla que se está mirando.
    static let accesoActivarDosPasosEnLaWeb = "Tu colegio pide la verificación en dos pasos para tu cuenta. Actívala una vez desde una computadora, en la página del colegio, y luego vuelve a entrar aquí."
    static let accesoAppVieja = "Esta versión de la app no entendió la respuesta del colegio. Actualízala desde la tienda."
    static let accesoDemasiados = "Demasiados intentos. Espera un minuto y vuelve a intentarlo."
    static let accesoCodigoTitulo = "Escribe el código de tu aplicación"
    static let accesoCodigoSubtitulo = "Abre Google Authenticator o Microsoft Authenticator y escribe los 6 números de QuillSlate."
    static let accesoCodigoCampo = "Los 6 números"
    static let accesoRespaldoTitulo = "Escribe un código de respaldo"
    static let accesoRespaldoSubtitulo = "Son los que guardaste al activar la verificación. Cada uno sirve una sola vez."
    static let accesoRespaldoCampo = "Código de respaldo"
    static let accesoUsarRespaldo = "Usar un código de respaldo"
    static let accesoUsarAplicacion = "Usar el código de mi aplicación"
    static let accesoVolverContrasena = "Volver a la contraseña"
    static let accesoComprobando = "Comprobando…"
    static let accesoCodigoIncompleto = "Escribe los 6 números de tu aplicación."
    static let accesoRespaldoIncompleto = "Escribe las 10 letras y números del código de respaldo."
    static let accesoCodigoFallo = "No pudimos comprobar el código. Inténtalo de nuevo."
    static let accesoDesafioVencido = "Pasaron más de 5 minutos. Vuelve a escribir tu contraseña."
    static let accesoRecuperarTitulo = "Crea una contraseña nueva"
    static let accesoRecuperarSubtitulo = "Te mandamos un enlace a tu correo. Ábrelo en este teléfono o en la computadora."
    static let accesoRecuperarEnviar = "Mandarme el enlace"
    static let accesoRecuperarEnviando = "Mandando…"
    static let accesoRecuperarListo = "Si ese correo tiene cuenta en el colegio, ya te llegó el enlace. Revisa también la carpeta de correo no deseado."
    static let accesoRecuperarFalta = "Escribe el correo con el que entras."
    static let accesoRecuperarFallo = "No pudimos mandar el enlace. Inténtalo de nuevo."
    static let accesoVolverEntrar = "Volver a entrar"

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
