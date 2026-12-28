import XCTest

/// Capturas de la app de iOS contra el servidor simulado (06-12-2026).
///
/// No es una prueba de comportamiento: recorre las pantallas de la familia, del alumno y del maestro y guarda una
/// captura de cada una, para revisarlas a ojo igual que las del emulador de Android. QuillSlate «solo accesos»
/// (11-12-2026): quedan entradas, jornada, pagos, avisos, justificantes y privacidad. Las respuestas salen de
/// `scripts/capturas-ios/respuestas.json` (datos de simulación, ficticios) que sirve el flujo `ios-capturas.yml`.
///
/// Cada rol entra, recorre y cierra sesión, así el siguiente empieza en la pantalla de acceso. Las capturas van como
/// adjuntos (se ven en el `.xcresult`) y, si existe `CAPTURAS_DIR`, también como PNG en esa carpeta.
final class CapturasUITests: XCTestCase {
    private var app: XCUIApplication!

    override func setUp() {
        continueAfterFailure = true
        app = XCUIApplication()
        // iOS pregunta por las notificaciones al entrar como familia: se contesta para que no tape la captura. `aceptarNotificaciones`
        // lo hace en cuanto sale; este vigilante queda por si tarda más.
        addUIInterruptionMonitor(withDescription: "Permiso de notificaciones") { alerta in
            let permitir = alerta.buttons.element(boundBy: 1)
            guard permitir.exists else { return false }
            permitir.tap()
            return true
        }
        app.launch()
    }

    func test1Familia() {
        entrar("patricia.flores0@familia.sim.quillslate.com")
        capturar("familia-1-hoy")
        app.swipeUp()
        capturar("familia-1b-hoy-abajo")
        app.swipeDown()
        // La fila «por pagar» de Hoy y la pestaña llevan a lo mismo: el estado de cuenta.
        tocarPestana("Pagos")
        capturar("familia-2-pagos")
        // La cuota de acceso de Héctor, con su botón, queda más abajo que lo vencido de Rafael.
        app.swipeUp()
        capturar("familia-2b-pagos-cuota")
        app.swipeDown()
        salir()
    }

    /// El servidor simulado le contesta 403 en Pagos a este alumno (su familia paga): una sola pantalla y sin barra.
    func test2Alumno() {
        entrar("iker.ruiz.012@alumnos.sim.quillslate.com")
        capturar("alumno-1-hoy")
        salir()
    }

    func test3Maestro() {
        entrar("docente01@sim.quillslate.com")
        capturar("maestro-1-jornada")
        app.swipeUp()
        capturar("maestro-1b-jornada-abajo")
        app.swipeDown()
        // El encabezado de un grupo dice «N de M con entrada»: tocarlo abre su lista de alumnos.
        let grupo = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "con entrada")).firstMatch
        if grupo.waitForExistence(timeout: 5) {
            tocar(grupo)
            esperarCalma()
            capturar("maestro-2-grupo-abierto")
        }
        salir()
    }

    /// Avisos, justificantes y privacidad de la familia (QuillSlate «solo accesos», bloque 2, 11-12-2026): la bandeja,
    /// «Más» y cada pantalla que abre. Termina en «Hoy» para que `salir()` encuentre el menú de la cuenta.
    func test4FamiliaAccesos() {
        entrar("patricia.flores0@familia.sim.quillslate.com")
        tocarPestana("Avisos")
        capturar("familia-3-avisos")
        tocarPestana("Más")
        capturar("familia-4-mas")
        abrirFila("Justificantes")
        capturar("familia-5-justificantes")
        volver()
        abrirFila("Privacidad y rostro")
        capturar("familia-6-privacidad")
        volver()
        abrirFila("Cómo te avisamos")
        capturar("familia-7-canales")
        volver()
        tocarPestana("Hoy")
        salir()
    }

    /// El día de un hijo (con su selector de día) y el formulario de «Avisar que no va», las dos pantallas que más se
    /// usan después de «Hoy». Termina en «Hoy» para que `salir()` encuentre el menú de la cuenta.
    func test5FamiliaDiaYAusencia() {
        entrar("patricia.flores0@familia.sim.quillslate.com")
        let tarjeta = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Diego")).firstMatch
        if tarjeta.waitForExistence(timeout: 10) {
            tocar(tarjeta)
            esperarCalma()
            capturar("familia-8-dia-del-hijo")
            volver()
        }
        let avisar = app.buttons["Avisar que no va"].firstMatch
        if avisar.waitForExistence(timeout: 5) {
            tocar(avisar)
            esperarCalma()
            capturar("familia-9-avisar-que-no-va")
            volver()
        }
        salir()
    }

    // MARK: - Pasos

    /// Una fila de «Más»: su texto empieza con el título (el resto es la descripción).
    private func abrirFila(_ titulo: String) {
        let fila = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", titulo)).firstMatch
        XCTAssertTrue(fila.waitForExistence(timeout: 10), "Falta la fila \(titulo)")
        tocar(fila)
        esperarCalma()
    }

    private func volver() {
        let atras = app.buttons["Volver"].firstMatch
        XCTAssertTrue(atras.waitForExistence(timeout: 10), "Falta la flecha de regreso")
        tocar(atras)
        esperarCalma()
    }

    private func entrar(_ correo: String) {
        let campo = app.textFields.firstMatch
        if !campo.waitForExistence(timeout: 15) {
            // Quedó una sesión abierta de una corrida anterior.
            salir()
            XCTAssertTrue(campo.waitForExistence(timeout: 10), "No apareció la pantalla de acceso")
        }
        capturarUnaVez("acceso")
        campo.tap()
        campo.typeText(correo)
        let clave = app.secureTextFields.firstMatch
        clave.tap()
        // El servidor simulado no mira la contraseña: no hace falta ninguna real.
        clave.typeText("simulada")
        app.buttons["Entrar"].firstMatch.tap()
        // El maestro y el alumno sin pagos no traen barra de pestañas: «Más opciones» está en la portada de los tres.
        XCTAssertTrue(app.buttons["Más opciones"].firstMatch.waitForExistence(timeout: 20), "No entró: sigue en acceso")
        if correo.contains("@familia.") { aceptarNotificaciones() }
        esperarCalma()
    }

    /// El aviso del permiso no es de la app sino de iOS: se busca en la pantalla de inicio del sistema. Solo sale la primera vez.
    private func aceptarNotificaciones() {
        let alerta = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
        guard !Self.permisoContestado, alerta.waitForExistence(timeout: 8) else { return }
        Self.permisoContestado = true
        capturar("familia-0-permiso")
        alerta.buttons.element(boundBy: 1).tap()
    }

    private static var permisoContestado = false

    private func salir() {
        let mas = app.buttons["Más opciones"].firstMatch
        guard mas.waitForExistence(timeout: 5) else { return }
        tocar(mas)
        let cerrar = app.buttons["Cerrar sesión"].firstMatch
        guard cerrar.waitForExistence(timeout: 5) else { return }
        cerrar.tap()
        // La confirmación repite «Cerrar sesión».
        let confirmar = app.sheets.buttons["Cerrar sesión"].firstMatch
        if confirmar.waitForExistence(timeout: 3) { confirmar.tap() } else if app.buttons["Cerrar sesión"].firstMatch.exists {
            app.buttons["Cerrar sesión"].firstMatch.tap()
        }
        _ = app.textFields.firstMatch.waitForExistence(timeout: 10)
    }

    private func tocarPestana(_ nombre: String) {
        let b = app.tabBars.buttons[nombre].firstMatch
        XCTAssertTrue(b.waitForExistence(timeout: 10), "Falta la pestaña \(nombre)")
        tocar(b)
        esperarCalma()
    }

    /// Un botón de barra o de menú a veces no acepta «desplazar hasta verlo»: se toca en su centro.
    private func tocar(_ e: XCUIElement) {
        if e.isHittable { e.tap() } else { e.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
    }

    /// Las cargas son de un servidor local: un par de segundos bastan para que se pinte lo que llega.
    private func esperarCalma() {
        _ = app.activityIndicators.firstMatch.waitForNonExistence(timeout: 8)
        Thread.sleep(forTimeInterval: 1.5)
    }

    private static var yaCapturadas = Set<String>()

    private func capturarUnaVez(_ nombre: String) {
        guard !Self.yaCapturadas.contains(nombre) else { return }
        Self.yaCapturadas.insert(nombre)
        capturar(nombre)
    }

    private func capturar(_ nombre: String) {
        let foto = XCUIScreen.main.screenshot()
        let adjunto = XCTAttachment(screenshot: foto)
        adjunto.name = nombre
        adjunto.lifetime = .keepAlways
        add(adjunto)
        if let dir = ProcessInfo.processInfo.environment["CAPTURAS_DIR"], !dir.isEmpty {
            try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
            try? foto.pngRepresentation.write(to: URL(fileURLWithPath: dir).appendingPathComponent("\(nombre).png"))
        }
    }
}

private extension XCUIElement {
    func waitForNonExistence(timeout: TimeInterval) -> Bool {
        let fin = Date().addingTimeInterval(timeout)
        while exists && Date() < fin { Thread.sleep(forTimeInterval: 0.2) }
        return !exists
    }
}
