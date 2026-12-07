import XCTest

/// Capturas de la app de iOS contra el servidor simulado (06-12-2026).
///
/// No es una prueba de comportamiento: recorre las pantallas de la familia, del alumno y del maestro y guarda una
/// captura de cada una, para revisarlas a ojo igual que las del emulador de Android. Las respuestas salen de
/// `scripts/capturas-ios/respuestas.json` (datos de simulación, ficticios) que sirve el flujo `ios-capturas.yml`.
///
/// Cada rol entra, recorre y cierra sesión, así el siguiente empieza en la pantalla de acceso. Las capturas van como
/// adjuntos (se ven en el `.xcresult`) y, si existe `CAPTURAS_DIR`, también como PNG en esa carpeta.
final class CapturasUITests: XCTestCase {
    private var app: XCUIApplication!

    override func setUp() {
        continueAfterFailure = true
        app = XCUIApplication()
        app.launch()
    }

    func test1Familia() {
        entrar("patricia.flores0@familia.sim.quillslate.com")
        capturar("familia-1-hoy")
        // Un toque del mosaico al permiso que espera «Enterado» (07-12-2026).
        let porConfirmar = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "por confirmar")).firstMatch
        if porConfirmar.waitForExistence(timeout: 5) {
            tocar(porConfirmar)
            esperarCalma()
            capturar("familia-1c-permiso")
            let volver = app.navigationBars.buttons.firstMatch
            if volver.exists { tocar(volver); esperarCalma() }
            tocarPestana("Hoy")
        }
        app.swipeUp()
        capturar("familia-1b-hoy-abajo")
        app.swipeDown()
        // Entre semana la tarjeta trae el botón; en fin de semana se abre el renglón del hijo.
        if app.buttons["Tareas y calificaciones"].firstMatch.waitForExistence(timeout: 5) {
            tocarBoton("Tareas y calificaciones")
        } else {
            let mosaico = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "por entregar")).firstMatch
            XCTAssertTrue(mosaico.waitForExistence(timeout: 10), "Falta el mosaico de tareas por entregar")
            if mosaico.exists { tocar(mosaico) }
            esperarCalma()
        }
        capturar("familia-2-hijo-tareas")
        tocarBoton("Calificaciones")
        capturar("familia-3-hijo-calificaciones")
        tocarBoton("Boleta")
        capturar("familia-4-hijo-boleta")
        tocarBoton("Volver a Hoy")
        tocarPestana("Mensajes")
        capturar("familia-5-mensajes")
        tocarPestana("Avisos")
        capturar("familia-6-avisos")
        tocarPestana("Horario")
        capturar("familia-7-horario")
        tocarPestana("Pagos")
        capturar("familia-8-pagos")
        salir()
    }

    func test2Alumno() {
        entrar("iker.ruiz.012@alumnos.sim.quillslate.com")
        capturar("alumno-1-hoy")
        app.swipeUp()
        capturar("alumno-1b-hoy-abajo")
        app.swipeDown()
        // La tarea a pantalla completa y su hoja de entrega (boceto aprobado el 07-12-2026).
        let tarea = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Actividad'")).firstMatch
        if tarea.waitForExistence(timeout: 10) {
            tocar(tarea)
            esperarCalma()
            capturar("alumno-5-tarea")
            app.swipeUp()
            capturar("alumno-5b-tarea-abajo")
            let entregar = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Entregar'")).firstMatch
            if entregar.waitForExistence(timeout: 5) {
                tocar(entregar)
                esperarCalma()
                capturar("alumno-6-hoja")
                // Una respuesta escrita y su recibo (la respuesta del envío está grabada en `respuestas.json`).
                let escribir = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Escribir")).firstMatch
                if escribir.waitForExistence(timeout: 5) {
                    tocar(escribir)
                    let campo = app.textFields.matching(NSPredicate(format: "placeholderValue BEGINSWITH %@", "Tu respuesta")).firstMatch
                    if campo.waitForExistence(timeout: 5) {
                        campo.tap()
                        campo.typeText("Resolví las páginas 12 a 15.")
                        capturar("alumno-6b-hoja-escrita")
                        let enviar = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Entregar tu")).firstMatch
                        if enviar.waitForExistence(timeout: 5) {
                            tocar(enviar)
                            if app.buttons["Listo"].firstMatch.waitForExistence(timeout: 10) {
                                esperarCalma()
                                capturar("alumno-7-recibo")
                                tocarBoton("Listo")
                            }
                        }
                    }
                }
                if app.buttons["Cancelar"].firstMatch.exists { tocarBoton("Cancelar") }
            }
            let atras = app.navigationBars.buttons.firstMatch
            if atras.waitForExistence(timeout: 5) { tocar(atras) }
            esperarCalma()
        }
        // Los avisos van en la campana de «Hoy» (su etiqueta empieza con «Avisos»).
        let campana = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Avisos'")).firstMatch
        if campana.waitForExistence(timeout: 10) {
            tocar(campana)
            esperarCalma()
            capturar("alumno-3-avisos")
            tocarBoton("Listo")
            esperarCalma()
        }
        tocarPestana("Clases")
        capturar("alumno-1c-clases")
        tocarPestana("Notas")
        capturar("alumno-2-notas")
        tocarPestana("Horario")
        capturar("alumno-4-horario")
        salir()
    }

    func test3Maestro() {
        entrar("docente01@sim.quillslate.com")
        capturar("maestro-1-jornada")
        app.swipeUp()
        capturar("maestro-1b-jornada-abajo")
        tocarPestana("Calificar")
        capturar("maestro-2-calificar")
        // Filtro por grupo (07-12-2026).
        let grupo = app.buttons["2o Primaria A"].firstMatch
        if grupo.waitForExistence(timeout: 5) {
            tocar(grupo)
            esperarCalma()
            capturar("maestro-2b-calificar-filtro")
        }
        tocarPestana("Mensajes")
        capturar("maestro-3-mensajes")
        tocarPestana("Horario")
        capturar("maestro-4-horario")
        salir()
    }

    // MARK: - Pasos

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
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 20), "No entró: sigue en acceso")
        esperarCalma()
    }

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

    private func tocarBoton(_ nombre: String) {
        let b = app.buttons[nombre].firstMatch
        XCTAssertTrue(b.waitForExistence(timeout: 10), "Falta el botón \(nombre)")
        if b.exists { tocar(b) }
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
