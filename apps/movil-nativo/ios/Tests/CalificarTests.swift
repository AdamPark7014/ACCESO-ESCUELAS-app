import XCTest
@testable import MiColegio

/// Calificar desde el teléfono en iOS: los mismos casos que `CalificarTest.kt`.
final class CalificarTests: XCTestCase {

    private func fila(
        _ id: String,
        nombre: String? = nil,
        entrego: Bool = true,
        nota: Double? = nil,
        borrador: Double? = nil,
        obs: String? = nil,
        obsBorrador: String? = nil,
        devuelta: Bool = false,
        enElGrupo: Bool = true,
        enviadaEn: String?? = .some("2026-12-03T18:00:00Z"),
        conIntentos: Bool = false
    ) -> FilaParaCalificar {
        FilaParaCalificar(
            alumnoId: id, nombre: nombre ?? id, enElGrupo: enElGrupo, entregaId: entrego ? "e-\(id)" : nil,
            entrego: entrego, enviadaEn: entrego ? (enviadaEn ?? nil) : nil, fueraDePlazo: false,
            calificacion: nota, calificacionBorrador: borrador, observacion: obs, observacionBorrador: obsBorrador,
            conIntentos: conIntentos, devuelta: devuelta
        )
    }

    private func ids(_ filas: [FilaParaCalificar]) -> [String] { filas.map { $0.alumnoId } }

    private func valor(_ l: LecturaDeNota) -> Double? {
        if case let .valida(v) = l { return v }
        return nil
    }

    private func esInvalida(_ l: LecturaDeNota) -> Bool {
        if case .invalida = l { return true }
        return false
    }

    // MARK: estados y orden

    func testQuienEntregoYNoTieneNotaEstaPorCalificarYElBorradorCuentaComoCalificado() {
        XCTAssertEqual(Calificar.estado(fila("a")), .porCalificar)
        XCTAssertEqual(Calificar.estado(fila("a", nota: 80)), .calificada)
        // Una nota de 0 es una nota: no es «sin calificar».
        XCTAssertEqual(Calificar.estado(fila("a", nota: 0)), .calificada)
        XCTAssertEqual(Calificar.estado(fila("a", borrador: 70)), .calificada)
        XCTAssertEqual(Calificar.estado(fila("a", devuelta: true)), .devuelta)
        XCTAssertEqual(Calificar.estado(fila("a", entrego: false)), .sinEntregar)
        // Una retroalimentación sin nota sigue sin calificar (igual que el conteo del servidor).
        XCTAssertEqual(Calificar.estado(fila("a", obs: "Falta el paso 3")), .porCalificar)
    }

    func testPrimeroLoQueHayQueCalificarLuegoLoCalificadoLaCorreccionYQuienNoEntrego() {
        let filas = [
            fila("s1", nombre: "Zoe", entrego: false),
            fila("c1", nombre: "Ana", nota: 90),
            fila("p2", nombre: "Óscar"),
            fila("d1", nombre: "Beto", devuelta: true),
            fila("p1", nombre: "Álvaro"),
            fila("s0", nombre: "Carla", entrego: false),
        ]
        XCTAssertEqual(ids(Calificar.ordenadas(filas)), ["p1", "p2", "c1", "d1", "s0", "s1"])
    }

    func testLasSeccionesDicenCuantosHayYNoInventanLasVacias() {
        let filas = [fila("a"), fila("b"), fila("c", nota: 70), fila("d", entrego: false)]
        let s = Calificar.secciones(filas)
        XCTAssertEqual(s.map { $0.titulo }, ["Por calificar · 2", "Calificadas · 1", "Sin entregar · 1"])
        XCTAssertEqual(ids(s[0].filas), ["a", "b"])
    }

    func testElResumenDelEncabezado() {
        let filas = [fila("a"), fila("b"), fila("c", nota: 70), fila("d", entrego: false), fila("e", entrego: false)]
        XCTAssertEqual(Calificar.resumen(filas), "2 por calificar · 2 sin entregar")
        XCTAssertEqual(Calificar.resumen([fila("c", nota: 70)]), "Todo calificado")
        XCTAssertEqual(Calificar.resumen([fila("a")]), "1 por calificar")
        // Quien ya no está en el grupo no cuenta como «sin entregar».
        XCTAssertEqual(Calificar.resumen([fila("c", nota: 70), fila("x", entrego: false, enElGrupo: false)]), "Todo calificado")
    }

    // MARK: la nota

    func testLaNotaAceptaComaOPuntoYSeRedondeaAUnDecimal() {
        XCTAssertEqual(valor(Calificar.leerNota("85")), 85)
        XCTAssertEqual(valor(Calificar.leerNota("92,5")), 92.5)
        XCTAssertEqual(valor(Calificar.leerNota(" 92.5 ")), 92.5)
        XCTAssertEqual(valor(Calificar.leerNota("92.46")), 92.5)
        XCTAssertEqual(valor(Calificar.leerNota("0")), 0)
        XCTAssertEqual(valor(Calificar.leerNota("100")), 100)
        XCTAssertEqual(valor(Calificar.leerNota(".5")), 0.5)
        XCTAssertEqual(valor(Calificar.leerNota("85.")), 85)
    }

    func testUnaNotaVaciaNoEsUnCero() {
        XCTAssertEqual(Calificar.leerNota(""), .vacia)
        XCTAssertEqual(Calificar.leerNota("   "), .vacia)
    }

    func testLoQueNoEsUnNumeroOEstaFueraDeLaEscalaSeRechazaConElTextoDelServidor() {
        for malo in ["abc", "8,5,5", "-3", "1e2", "0x10", "85%", "--", "."] {
            XCTAssertTrue(esInvalida(Calificar.leerNota(malo)), "«\(malo)» debía rechazarse")
        }
        XCTAssertEqual(Calificar.leerNota("101"), .invalida("Fuera de la escala del colegio, que va de 0 a 100."))
        XCTAssertTrue(esInvalida(Calificar.leerNota("100.1")))
    }

    func testLaNotaSeEscribeConPuntoYSinDecimalesDeMas() {
        XCTAssertEqual(Calificar.notaLegible(85), "85")
        XCTAssertEqual(Calificar.notaLegible(92.5), "92.5")
        XCTAssertEqual(Calificar.notaLegible(0), "0")
    }

    // MARK: qué se manda

    func testSinTocarNadaNoHayNadaQueGuardar() {
        XCTAssertEqual(Calificar.revisar(fila("a"), notaTexto: "", retroTexto: ""), .sinCambios)
        XCTAssertEqual(Calificar.revisar(fila("a", nota: 80, obs: "Bien"), notaTexto: "80", retroTexto: "Bien"), .sinCambios)
        // Espacios al final no son un cambio.
        XCTAssertEqual(Calificar.revisar(fila("a", obs: "Bien"), notaTexto: "", retroTexto: "  Bien "), .sinCambios)
    }

    func testSoloSeMandaLoQueCambio() {
        XCTAssertEqual(
            Calificar.revisar(fila("a", obs: "Bien"), notaTexto: "90", retroTexto: "Bien"),
            .listo(PorGuardar(calificacion: 90, observacion: nil))
        )
        XCTAssertEqual(
            Calificar.revisar(fila("a", nota: 80), notaTexto: "80", retroTexto: "Revisa el paso 3"),
            .listo(PorGuardar(calificacion: nil, observacion: "Revisa el paso 3"))
        )
        XCTAssertEqual(
            Calificar.revisar(fila("a"), notaTexto: "7,5", retroTexto: " Muy bien "),
            .listo(PorGuardar(calificacion: 7.5, observacion: "Muy bien"))
        )
    }

    func testBorrarLaRetroalimentacionMandaCadenaVaciaYVaciarLaNotaNoLaBorra() {
        XCTAssertEqual(
            Calificar.revisar(fila("a", nota: 80, obs: "Bien"), notaTexto: "80", retroTexto: ""),
            .listo(PorGuardar(calificacion: nil, observacion: ""))
        )
        // Con la nota vacía y la misma retroalimentación no se toca nada: una nota nunca se manda en blanco.
        XCTAssertEqual(Calificar.revisar(fila("a", nota: 80, obs: "Bien"), notaTexto: "", retroTexto: "Bien"), .sinCambios)
    }

    func testUnBorradorSeCompareContraElBorradorYUnaNotaMalaAvisaAntesDeMandar() {
        // La tarea guarda las notas sin publicar: lo que hay en pantalla es el borrador.
        let f = fila("a", nota: 60, borrador: 75, obsBorrador: "Casi")
        XCTAssertEqual(Calificar.revisar(f, notaTexto: "75", retroTexto: "Casi"), .sinCambios)
        XCTAssertEqual(Calificar.revisar(f, notaTexto: "76", retroTexto: "Casi"), .listo(PorGuardar(calificacion: 76, observacion: nil)))
        if case .mal = Calificar.revisar(fila("a"), notaTexto: "250", retroTexto: "") {} else { XCTFail("250 debía ser mala") }
        if case .mal = Calificar.revisar(fila("a"), notaTexto: "", retroTexto: String(repeating: "x", count: 1001)) {} else {
            XCTFail("1001 caracteres debía ser malo")
        }
    }

    // MARK: quién sigue

    func testDespuesDeGuardarSigueElSiguientePorCalificarConVueltaAlPrincipio() {
        let filas = [fila("a", nombre: "Ana"), fila("b", nombre: "Beto", nota: 80), fila("c", nombre: "Carla"), fila("d", nombre: "Dani")]
        XCTAssertEqual(Calificar.siguiente(filas, despuesDe: "a"), "c")
        XCTAssertEqual(Calificar.siguiente(filas, despuesDe: "c"), "d")
        // Al llegar al final da la vuelta y salta a los ya calificados.
        XCTAssertEqual(Calificar.siguiente(filas, despuesDe: "d"), "a")
    }

    func testSiNoQuedaNadieNoHaySiguiente() {
        XCTAssertNil(Calificar.siguiente([fila("a", nombre: "Ana", nota: 70), fila("b", nombre: "Beto", entrego: false)], despuesDe: "a"))
        // Quien se acaba de guardar no se ofrece a sí mismo aunque siga sin nota (solo retroalimentación).
        XCTAssertNil(Calificar.siguiente([fila("a", nombre: "Ana")], despuesDe: "a"))
        // Un alumno que ya no está en la lista no rompe nada.
        XCTAssertEqual(Calificar.siguiente([fila("a", nombre: "Ana")], despuesDe: "nadie"), "a")
    }

    func testElSiguienteSeDecidePorNombreYNoPorLaPosicionEnPantalla() {
        // «Beto» se guardó y ya salió de «por calificar»; sigue «Carla», no el primero de la lista.
        let antes = [fila("a", nombre: "Ana"), fila("b", nombre: "Beto"), fila("c", nombre: "Carla")]
        let despues = Calificar.aplicarGuardado(antes, alumnoId: "b", CalificacionGuardada(calificacion: 80, calificacionBorrador: nil, observacion: nil, observacionBorrador: nil))
        XCTAssertEqual(Calificar.siguiente(despues, despuesDe: "b"), "c")
    }

    // MARK: lo que confirma el servidor

    func testAlGuardarLaFilaTomaLoQueElServidorConfirmo() {
        let filas = [fila("a"), fila("b")]
        let g = CalificacionGuardada(calificacion: 88, calificacionBorrador: nil, observacion: "Bien", observacionBorrador: nil)
        let nuevas = Calificar.aplicarGuardado(filas, alumnoId: "a", g)
        XCTAssertEqual(nuevas[0].calificacion, 88)
        XCTAssertEqual(nuevas[0].observacion, "Bien")
        XCTAssertEqual(Calificar.estado(nuevas[0]), .calificada)
        XCTAssertEqual(Calificar.estado(nuevas[1]), .porCalificar)
        XCTAssertEqual(Calificar.porCalificar(nuevas), 1)
    }

    func testUnaNotaEnBorradorSeDiceComoBorrador() {
        let g = CalificacionGuardada(calificacion: nil, calificacionBorrador: 90, observacion: nil, observacionBorrador: nil)
        XCTAssertTrue(Calificar.textoDeGuardado(nombre: "Ana Ruiz", g).hasPrefix("Borrador guardado: Ana Ruiz · 90"))
        XCTAssertEqual(
            Calificar.textoDeGuardado(nombre: "Ana Ruiz", CalificacionGuardada(calificacion: 90, calificacionBorrador: nil, observacion: nil, observacionBorrador: nil)),
            "Guardada: Ana Ruiz · 90"
        )
        XCTAssertEqual(
            Calificar.textoDeGuardado(nombre: "Ana Ruiz", CalificacionGuardada(calificacion: nil, calificacionBorrador: nil, observacion: "Bien", observacionBorrador: nil)),
            "Retroalimentación guardada: Ana Ruiz"
        )
        let filas = Calificar.aplicarGuardado([fila("a")], alumnoId: "a", g)
        XCTAssertTrue(Calificar.hayBorrador(filas))
        XCTAssertEqual(Calificar.estado(filas[0]), .calificada)
        XCTAssertFalse(Calificar.hayBorrador([fila("a", nota: 90)]))
    }

    // MARK: el renglón

    func testLaFechaDeEntregaEsElDiaDelColegioYNoElDelTelefono() {
        // 05:30 UTC del 4 de diciembre son las 23:30 del 3 en la Ciudad de México.
        let iso = "2026-12-04T05:30:00Z"
        XCTAssertEqual(Calificar.diaYMes(iso, zona: TimeZone(identifier: "America/Mexico_City")!), "3 dic")
        XCTAssertEqual(Calificar.diaYMes(iso, zona: TimeZone(identifier: "UTC")!), "4 dic")
        XCTAssertNil(Calificar.diaYMes("no es fecha", zona: TimeZone(identifier: "UTC")!))
    }

    func testElRenglonDiceQuePasoConCadaUno() {
        let mx = TimeZone(identifier: "America/Mexico_City")!
        XCTAssertEqual(Calificar.textoDeEntrega(fila("a", enviadaEn: "2026-12-03T18:00:00Z"), zona: mx), "Entregó 3 dic")
        XCTAssertEqual(Calificar.textoDeEntrega(fila("a", enviadaEn: .some(nil)), zona: mx), "Entregó")
        XCTAssertEqual(Calificar.textoDeEntrega(fila("a", entrego: false), zona: mx), "Sin entregar")
        XCTAssertEqual(Calificar.textoDeEntrega(fila("a", devuelta: true), zona: mx), "Devuelta: espera la corrección")
        // Quien ya no está en el grupo lo dice aparte, no pegado a la fecha.
        XCTAssertEqual(Calificar.textoDeEntrega(fila("a", enElGrupo: false, enviadaEn: "2026-12-03T18:00:00Z"), zona: mx), "Entregó 3 dic")
        XCTAssertEqual(Calificar.avisoDeGrupo(fila("a", enElGrupo: false)), "Ya no está en el grupo")
        XCTAssertNil(Calificar.avisoDeGrupo(fila("a")))
    }

    func testSoloSePuedeCalificarAQuienEntregoYNoEstaEnCorreccion() {
        XCTAssertTrue(Calificar.sePuedeCalificar(fila("a")))
        XCTAssertTrue(Calificar.sePuedeCalificar(fila("a", nota: 90)))
        XCTAssertFalse(Calificar.sePuedeCalificar(fila("a", entrego: false)))
        XCTAssertFalse(Calificar.sePuedeCalificar(fila("a", devuelta: true)))
    }

    // MARK: a dónde va la nota

    func testLoEntregadoPorLaPlataformaSeCalificaEnElUltimoIntentoYLoDemasEnLaEntrega() {
        XCTAssertEqual(Calificar.destino(fila("a", conIntentos: true)), .ultimoIntento)
        XCTAssertEqual(Calificar.destino(fila("a")), .entrega)
        XCTAssertEqual(Calificar.destino(fila("a", entrego: false)), .ninguno)
        XCTAssertEqual(Calificar.ultimoIntento([(id: "i1", numero: 1), (id: "i3", numero: 3), (id: "i2", numero: 2)]), "i3")
        XCTAssertNil(Calificar.ultimoIntento([]))
    }
}
