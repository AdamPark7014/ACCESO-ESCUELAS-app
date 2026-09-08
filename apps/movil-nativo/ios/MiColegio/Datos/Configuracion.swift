import Foundation

/// De dónde sale la dirección de la API.
///
/// ── Por qué no está escrita en el código ──
///
/// Este producto se despliega **por plantel**: `deploy/docker-compose…yml` monta
/// la API detrás de Traefik con `API_HOST`, que es distinto en cada instalación.
/// Un literal aquí sería el dominio de la primera escuela viajando dentro del
/// paquete de la segunda.
///
/// El iOS de NEXARA hace justo lo contrario y su propio informe lo marca como
/// defecto: `ApiClient.swift` tiene
///
/// ```swift
/// // TODO: pasar a xcconfig / Info.plist por entorno (Debug/Release).
/// #if DEBUG
/// self.baseURL = URL(string: "http://localhost:3001/api")!
/// ```
///
/// En el simulador funciona —`localhost` del simulador **sí** es la máquina
/// anfitriona— y en un iPhone físico apunta al propio teléfono, donde no
/// escucha nadie. Para cambiarlo hay que editar Swift y volver a compilar.
///
/// Aquí se hace como en Android, que lo resuelve con `buildConfigField`: el
/// valor entra como **ajuste de compilación**, `project.yml` le da uno por
/// configuración, `Info.plist` lo expone con `$(API_BASE_URL)` y el flujo de CI
/// lo inyecta por línea de órdenes:
///
/// ```
/// xcodebuild … API_BASE_URL=https://api.colegio.mx/api
/// ```
///
/// ── El aviso del `.xcconfig` ──
///
/// La tentación es poner esto en un archivo `.xcconfig`. **No.** En un
/// `.xcconfig` la secuencia `//` empieza un comentario, así que
/// `https://api.colegio.mx/api` se convierte en `https:` sin que nada avise. Por
/// eso el valor vive en `project.yml` y en la línea de órdenes, donde `//` es
/// literal.
enum Configuracion {

    /// El mismo centinela que usa el `build.gradle.kts` de Android. No es una
    /// dirección real: es lo que queda cuando nadie definió `API_BASE_URL`, y su
    /// única función es que el fallo se note antes de que un papá lo sufra.
    static let urlSinDefinir = "https://api.sin-definir.invalid/api"

    /// Lo que puso `Info.plist`, sin interpretar.
    static var textoDeLaUrlBase: String {
        let crudo = Bundle.main.object(forInfoDictionaryKey: "URLBaseApi") as? String ?? ""
        return crudo.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// `false` cuando el paquete salió sin dirección, o con el centinela.
    ///
    /// La pantalla de acceso lo consulta para decir «esta app no está
    /// configurada» en vez de dejar que el papá vea un error de red y crea que
    /// es su cobertura. En Android el equivalente rompe la compilación de
    /// release (el preflight de Gradle); aquí eso vive en el flujo de CI, porque
    /// Swift no puede abortar su propia construcción. Este `Bool` es la segunda
    /// línea, para el caso en que alguien compile a mano saltándose el flujo.
    static var estaConfigurada: Bool {
        let texto = textoDeLaUrlBase
        if texto.isEmpty || texto == urlSinDefinir { return false }
        return urlBase() != nil
    }

    /// La base, siempre con barra final: `URL(string:relativeTo:)` descarta el
    /// último segmento de la base cuando no la lleva, y «/api» se perdería.
    static func urlBase() -> URL? {
        var texto = textoDeLaUrlBase
        if texto.isEmpty { return nil }
        while texto.hasSuffix("/") { texto.removeLast() }
        return URL(string: texto + "/")
    }

    /// Versión visible, para el `User-Agent`. Espejo de `BuildConfig.VERSION_NAME`.
    static var version: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0.0.0"
    }
}
