import XCTest
@testable import MiColegio

/// La parte pura de los mensajes directos maestro-familia (`Mensajeria`): validación,
/// iniciales, fechas en hora del colegio, agrupar por día, palomitas, mezclar lo del
/// servidor con lo que ya hay, y clasificar fallos. Sin red ni pantalla.
///
/// Los mismos casos que las pruebas del Android (`Mensajes.kt`). Ninguna aserción
/// depende del idioma ni de la zona del teléfono: todo va en `America/Mexico_City`.
final class MensajeriaTests: XCTestCase {

    /// Sábado 5 de diciembre de 2026, 12:00 en México (18:00 UTC).
    private let ahora = RelojEscolar.instante("2026-12-05T18:00:00.000Z")!

    private func msg(
        _ clave: String, sid: String? = nil, cid: String? = nil, mio: Bool = false,
        en: String = "2026-12-05T18:00:00.000Z", leido: String? = nil, envio: EstadoDeEnvio = .enviado, cuerpo: String = "hola"
    ) -> MensajeDeChat {
        MensajeDeChat(clave: clave, servidorId: sid, clienteId: cid, mio: mio, cuerpo: cuerpo, creadoEn: en, leidoEn: leido, envio: envio)
    }

    // MARK: Validación

    func testUnTextoVacioOSoloEspaciosNoSeManda() {
        XCTAssertEqual(Mensajeria.validarMensaje(""), .vacio)
        XCTAssertEqual(Mensajeria.validarMensaje("   \n\t "), .vacio)
    }

    func testElTextoSeRecortaAntesDeMandarse() {
        XCTAssertEqual(Mensajeria.validarMensaje("  hola \n"), .valido("hola"))
    }

    func testElLimiteDeMensajeEsDeDosMilYSeCuentaEnUnidadesUtf16() {
        XCTAssertEqual(Mensajeria.validarMensaje(String(repeating: "a", count: 2000)), .valido(String(repeating: "a", count: 2000)))
        XCTAssertEqual(Mensajeria.validarMensaje(String(repeating: "a", count: 2001)), .demasiadoLargo(sobran: 1))
        // 😀 pesa 2 unidades, como el `.length` de JavaScript con el que el servidor valida.
        XCTAssertEqual(Mensajeria.caracteres("\u{1F600}"), 2)
        XCTAssertEqual(Mensajeria.validarMensaje(String(repeating: "\u{1F600}", count: 1000)).esValido, true)
        XCTAssertEqual(Mensajeria.validarMensaje(String(repeating: "\u{1F600}", count: 1001)), .demasiadoLargo(sobran: 2))
    }

    func testUnEmojiDeFamiliaPesaOnceUnidadesYNoUna() {
        let familia = "\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466}"
        XCTAssertEqual(familia.count, 1)
        XCTAssertEqual(Mensajeria.caracteres(familia), 11)
        // 182 × 11 = 2002: Swift diría 182 caracteres y el servidor lo rechazaría.
        XCTAssertEqual(Mensajeria.validarMensaje(String(repeating: familia, count: 182)), .demasiadoLargo(sobran: 2))
    }

    func testElLimiteDelReporteEsDeMil() {
        XCTAssertEqual(Mensajeria.validarReporte("   "), .vacio)
        XCTAssertEqual(Mensajeria.validarReporte(String(repeating: "x", count: 1000)).esValido, true)
        XCTAssertEqual(Mensajeria.validarReporte(String(repeating: "x", count: 1001)), .demasiadoLargo(sobran: 1))
    }

    func testElContadorSoloSeEnsenaCercaDelTope() {
        XCTAssertFalse(Mensajeria.muestraContador(String(repeating: "a", count: 1799)))
        XCTAssertTrue(Mensajeria.muestraContador(String(repeating: "a", count: 1800)))
    }

    func testElContadorDeLimiteDiceCuantoQuedaOCuantoSePasa() {
        // Lejos del tope no se enseña nada.
        XCTAssertNil(Mensajeria.contadorDeLimite(""))
        XCTAssertNil(Mensajeria.contadorDeLimite(String(repeating: "a", count: 1799)))
        // A 200 del tope empieza: «Quedan N».
        XCTAssertEqual(Mensajeria.contadorDeLimite(String(repeating: "a", count: 1800)), "Quedan 200")
        XCTAssertEqual(Mensajeria.contadorDeLimite(String(repeating: "a", count: 1913)), "Quedan 87")
        XCTAssertEqual(Mensajeria.contadorDeLimite(String(repeating: "a", count: 2000)), "Quedan 0")
        XCTAssertEqual(Mensajeria.contadorDeLimite(String(repeating: "a", count: 2012)), "Te pasas por 12")
        // Los espacios de las orillas no cuentan, igual que al validar.
        XCTAssertEqual(Mensajeria.contadorDeLimite("  " + String(repeating: "a", count: 1900) + "  "), "Quedan 100")
    }

    func testElContadorDelReporteUsaSuPropioTope() {
        let tope = Mensajeria.limiteDeReporte
        XCTAssertEqual(tope, 1000)
        XCTAssertNil(Mensajeria.contadorDeLimite(String(repeating: "x", count: 799), maximo: tope))
        XCTAssertEqual(Mensajeria.contadorDeLimite(String(repeating: "x", count: 800), maximo: tope), "Quedan 200")
        XCTAssertEqual(Mensajeria.contadorDeLimite(String(repeating: "x", count: 1001), maximo: tope), "Te pasas por 1")
    }

    func testLosTextosDelSelectorDependenDeQuienEscribe() {
        let maestro = TextosDeMensajes.vacioDeContactos(esMaestro: true)
        let familia = TextosDeMensajes.vacioDeContactos(esMaestro: false)
        XCTAssertNotEqual(maestro.titulo, familia.titulo)
        XCTAssertTrue(maestro.titulo.contains("familias"))
        XCTAssertTrue(familia.titulo.contains("maestros"))
        XCTAssertEqual(TextosDeMensajes.sinCuenta(1), "1 familia de tus alumnos aún no tiene cuenta en el portal. Cuando la active podrás escribirle aquí.")
        XCTAssertTrue(TextosDeMensajes.sinCuenta(3).hasPrefix("3 familias"))
    }

    func testOcultarUnaConversacionExplicaQuePasa() {
        let aviso = TextosDeMensajes.ocultarConversacion("  Mtra. Laura Gómez ")
        XCTAssertTrue(aviso.contains("Mtra. Laura Gómez la sigue viendo"))
        XCTAssertTrue(aviso.contains("la escuela la conserva"))
        // Sin nombre no queda un hueco feo.
        XCTAssertTrue(TextosDeMensajes.ocultarConversacion("   ").contains("la otra persona la sigue viendo"))
    }

    func testLaInsigniaNoMuestraCeroYTopaEnNoventaYNueve() {
        XCTAssertNil(Mensajeria.insignia(0))
        XCTAssertNil(Mensajeria.insignia(-3))
        XCTAssertEqual(Mensajeria.insignia(1), "1")
        XCTAssertEqual(Mensajeria.insignia(99), "99")
        XCTAssertEqual(Mensajeria.insignia(100), "99+")
    }

    // MARK: Nombres

    func testLasInicialesIgnoranLosTitulos() {
        XCTAssertEqual(Mensajeria.iniciales("Mtra. Laura Gómez"), "LG")
        XCTAssertEqual(Mensajeria.iniciales("Ana López"), "AL")
        XCTAssertEqual(Mensajeria.iniciales("Mtro. Luis"), "L")
        XCTAssertEqual(Mensajeria.iniciales("madre"), "M")
        XCTAssertEqual(Mensajeria.iniciales("Dra."), "D")
        XCTAssertEqual(Mensajeria.iniciales("   "), "?")
        XCTAssertEqual(Mensajeria.iniciales(""), "?")
    }

    func testElTonoDelCirculoEsEstableYEstaEnRango() {
        for nombre in ["Ana López", "Mtra. Laura Gómez", "Pedro", "", "👪"] {
            let a = Mensajeria.indiceDeTono(nombre, de: 5)
            XCTAssertEqual(a, Mensajeria.indiceDeTono(nombre, de: 5))
            XCTAssertTrue(a >= 0 && a < 5)
        }
        XCTAssertEqual(Mensajeria.indiceDeTono("x", de: 0), 0)
    }

    func testElExtractoEsDeUnaLineaYTopaEnNoventaCaracteres() {
        XCTAssertEqual(Mensajeria.extracto("hola   mundo\n\nqué tal"), "hola mundo qué tal")
        let largo = Mensajeria.extracto(String(repeating: "a", count: 200))
        XCTAssertEqual(largo.count, 90)
        XCTAssertTrue(largo.hasSuffix("…"))
        XCTAssertEqual(Mensajeria.extracto("corto"), "corto")
    }

    func testBuscarContactosNoDistingueAcentosNiMayusculas() {
        let a = ContactoDeMensajes(id: "1", nombre: "Mtra. Laura Gómez", detalle: "Maestra de Ana", conversacionId: nil)
        let b = ContactoDeMensajes(id: "2", nombre: "Pedro Núñez", detalle: "Padre de Luis", conversacionId: "c1")
        let todos = [a, b]
        XCTAssertEqual(Mensajeria.filtrarContactos(todos, texto: "gomez").map { $0.id }, ["1"])
        XCTAssertEqual(Mensajeria.filtrarContactos(todos, texto: "NUNEZ").map { $0.id }, ["2"])
        XCTAssertEqual(Mensajeria.filtrarContactos(todos, texto: "padre").map { $0.id }, ["2"])
        XCTAssertEqual(Mensajeria.filtrarContactos(todos, texto: "").count, 2)
        XCTAssertEqual(Mensajeria.filtrarContactos(todos, texto: "  ").count, 2)
        XCTAssertEqual(Mensajeria.filtrarContactos(todos, texto: "zzz").count, 0)
    }

    // MARK: Fechas en hora del colegio

    func testElDiaDelColegioNoEsElDiaUtc() {
        // 05:59 UTC = 23:59 del 4 en México; un minuto después ya es el 5.
        XCTAssertEqual(Mensajeria.claveDeDia("2026-12-05T05:59:00.000Z"), "2026-12-04")
        XCTAssertEqual(Mensajeria.claveDeDia("2026-12-05T06:00:00.000Z"), "2026-12-05")
        XCTAssertEqual(Mensajeria.claveDeDia("2026-12-06T03:30:00.000Z"), "2026-12-05")
    }

    func testUnaFechaQueNoEsFechaNoTumbaLaPantalla() {
        XCTAssertEqual(Mensajeria.claveDeDia("basura-de-servidor"), "basura-de-")
        XCTAssertEqual(Mensajeria.horaRelativa("basura", ahora: ahora), "")
    }

    func testFechasCortaYLargaEnEspanol() {
        XCTAssertEqual(Mensajeria.fechaCorta("2026-12-05T18:00:00.000Z"), "5 dic 2026")
        XCTAssertEqual(Mensajeria.fechaLarga("2026-12-05T18:00:00.000Z"), "5 de diciembre de 2026")
    }

    func testElSeparadorDeDiaDiceHoyAyerYElDiaDeLaSemana() {
        XCTAssertEqual(Mensajeria.etiquetaDeDia("2026-12-05", ahora: ahora), "Hoy")
        XCTAssertEqual(Mensajeria.etiquetaDeDia("2026-12-04", ahora: ahora), "Ayer")
        // 2 de diciembre de 2026 fue miércoles.
        XCTAssertEqual(Mensajeria.etiquetaDeDia("2026-12-02", ahora: ahora), "Miércoles")
        XCTAssertEqual(Mensajeria.etiquetaDeDia("2026-11-28", ahora: ahora), "28 de noviembre")
        XCTAssertEqual(Mensajeria.etiquetaDeDia("2025-12-25", ahora: ahora), "25 de diciembre de 2025")
        // Un reloj atrasado en el teléfono no inventa un «mañana».
        XCTAssertEqual(Mensajeria.etiquetaDeDia("2026-12-06", ahora: ahora), "Hoy")
    }

    func testLaHoraRelativaDeLaListaVaDeLaHoraALaFecha() {
        XCTAssertEqual(Mensajeria.horaRelativa("2026-12-05T13:45:00.000Z", ahora: ahora), "7:45 a.m.")
        XCTAssertEqual(Mensajeria.horaRelativa("2026-12-04T20:00:00.000Z", ahora: ahora), "Ayer")
        XCTAssertEqual(Mensajeria.horaRelativa("2026-12-02T20:00:00.000Z", ahora: ahora), "mié")
        XCTAssertEqual(Mensajeria.horaRelativa("2026-11-20T20:00:00.000Z", ahora: ahora), "20 nov")
        XCTAssertEqual(Mensajeria.horaRelativa("2025-11-20T20:00:00.000Z", ahora: ahora), "20 nov 2025")
    }

    func testLaHoraDeUnaBurbujaEsLaDelColegio() {
        XCTAssertEqual(Mensajeria.hora("2026-12-05T13:45:00.000Z"), "7:45 a.m.")
        XCTAssertEqual(Mensajeria.hora("2026-12-05T20:05:00.000Z"), "2:05 p.m.")
    }

    // MARK: Burbujas

    func testLasBurbujasSeAgrupanPorDiaDelColegioEnElOrdenQueLlegan() {
        let m1 = msg("1", sid: "1", en: "2026-12-05T05:30:00.000Z")   // 4 dic, 23:30 local
        let m2 = msg("2", sid: "2", en: "2026-12-05T06:30:00.000Z")   // 5 dic, 00:30 local
        let m3 = msg("3", sid: "3", en: "2026-12-05T18:00:00.000Z")
        let grupos = Mensajeria.agruparPorDia([m1, m2, m3])
        XCTAssertEqual(grupos.map { $0.clave }, ["2026-12-04", "2026-12-05"])
        XCTAssertEqual(grupos[0].mensajes.map { $0.clave }, ["1"])
        XCTAssertEqual(grupos[1].mensajes.map { $0.clave }, ["2", "3"])
        XCTAssertTrue(Mensajeria.agruparPorDia([]).isEmpty)
    }

    func testLasPalomitasDicenEnQueVaMiMensaje() {
        XCTAssertEqual(Mensajeria.palomitas(msg("a", mio: true, envio: .enviando)), .enviando)
        XCTAssertEqual(Mensajeria.palomitas(msg("a", mio: true, envio: .fallido)), .fallido)
        XCTAssertEqual(Mensajeria.palomitas(msg("a", sid: "1", mio: true)), .enviado)
        XCTAssertEqual(Mensajeria.palomitas(msg("a", sid: "1", mio: true, leido: "2026-12-05T19:00:00.000Z")), .visto)
        XCTAssertEqual(Mensajeria.palomitas(msg("a", sid: "1", mio: false)), .ninguna)
        XCTAssertNil(Mensajeria.textoDePalomitas(.ninguna))
        XCTAssertEqual(Mensajeria.textoDePalomitas(.visto), "Visto")
    }

    func testLaEtiquetaDeUnaBurbujaDiceQuienLaHoraYElEstado() {
        let mia = msg("a", sid: "1", mio: true, en: "2026-12-05T20:05:00.000Z", cuerpo: "Gracias")
        let deMia = Mensajeria.etiquetaDeBurbuja(mia, contraparte: "Laura")
        XCTAssertTrue(deMia.hasPrefix("Tú, 2:05 p.m."))
        XCTAssertTrue(deMia.contains("Gracias"))
        XCTAssertTrue(deMia.hasSuffix("Enviado"))
        let suya = msg("b", sid: "2", mio: false, en: "2026-12-05T20:05:00.000Z", cuerpo: "De nada")
        let deLaOtra = Mensajeria.etiquetaDeBurbuja(suya, contraparte: "Laura")
        XCTAssertTrue(deLaOtra.hasPrefix("Laura, 2:05 p.m."))
        XCTAssertTrue(deLaOtra.hasSuffix("De nada"))
    }

    func testLaFilaDeLaListaSeLeeCompleta() {
        let c = ConversacionDeLista(
            id: "c1",
            contraparte: ContraparteDeMensajes(id: "u1", nombre: "Pedro Núñez", detalle: "Padre de Luis"),
            ultimo: UltimoMensaje(extracto: "Gracias", creadoEn: "2026-12-04T20:00:00.000Z", mio: false, visto: false),
            noLeidos: 2
        )
        let etiqueta = Mensajeria.etiquetaDeFila(c, ahora: ahora)
        XCTAssertTrue(etiqueta.contains("Pedro Núñez"))
        XCTAssertTrue(etiqueta.contains("Padre de Luis"))
        XCTAssertTrue(etiqueta.contains("2 mensajes sin leer"))
        XCTAssertTrue(etiqueta.contains("Gracias"))
        XCTAssertTrue(etiqueta.contains("Ayer"))
    }

    // MARK: Enviar sin duplicar

    func testUnMensajeNuevoNaceEnviandoConLaClaveDelClienteId() {
        let p = Mensajeria.crearPendiente(cuerpo: "Hola", clienteId: "uuid-1", ahora: ahora)
        XCTAssertEqual(p.clave, "uuid-1")
        XCTAssertEqual(p.clienteId, "uuid-1")
        XCTAssertNil(p.servidorId)
        XCTAssertTrue(p.mio)
        XCTAssertEqual(p.envio, .enviando)
        XCTAssertEqual(p.cuerpo, "Hola")
    }

    func testConfirmarConservaLaBurbujaYTomaLoDelServidor() {
        let p = Mensajeria.crearPendiente(cuerpo: "Hola", clienteId: "uuid-1", ahora: ahora)
        let servidor = msg("srv-9", sid: "srv-9", mio: true, en: "2026-12-05T18:00:05.000Z", leido: nil, cuerpo: "Hola")
        let c = Mensajeria.confirmar(p, con: servidor)
        XCTAssertEqual(c.clave, "uuid-1")
        XCTAssertEqual(c.servidorId, "srv-9")
        XCTAssertEqual(c.clienteId, "uuid-1")
        XCTAssertEqual(c.creadoEn, "2026-12-05T18:00:05.000Z")
        XCTAssertEqual(c.envio, .enviado)
    }

    func testInsertarPoneElMensajeEnSuLugarYNoRepiteUnoQueYaEsta() {
        let a = msg("a", sid: "1", en: "2026-12-05T10:00:00.000Z")
        let c = msg("c", sid: "3", en: "2026-12-05T12:00:00.000Z")
        let b = msg("b", sid: "2", en: "2026-12-05T11:00:00.000Z")
        XCTAssertEqual(Mensajeria.insertar(b, en: [a, c]).map { $0.clave }, ["a", "b", "c"])
        // El mismo id de servidor con otra clave: no queda repetido.
        let repetido = msg("otra", sid: "2", en: "2026-12-05T11:00:00.000Z")
        XCTAssertEqual(Mensajeria.insertar(repetido, en: [a, b, c]).map { $0.servidorId }, ["1", "2", "3"])
    }

    // MARK: Mezclar lo del servidor con lo que ya hay

    func testActualizarTomaLoNuevoDelServidorYConservaLaClaveDeLaBurbuja() {
        let antes = [msg("k-b", sid: "2", mio: true, en: "2026-12-05T11:00:00.000Z", leido: nil)]
        let servidor = [
            msg("2", sid: "2", mio: true, en: "2026-12-05T11:00:00.000Z", leido: "2026-12-05T11:30:00.000Z"),
            msg("3", sid: "3", en: "2026-12-05T12:00:00.000Z"),
        ]
        let r = Mensajeria.unirRecientes(actuales: antes, servidor: servidor)
        XCTAssertEqual(r.map { $0.servidorId }, ["2", "3"])
        XCTAssertEqual(r[0].clave, "k-b")
        XCTAssertNotNil(r[0].leidoEn)
        XCTAssertEqual(r[0].envio, .enviado)
    }

    func testActualizarConservaLosViejosYalDescargadosYLosMiosDeEstaSesion() {
        let viejo = msg("1", sid: "1", en: "2026-12-01T10:00:00.000Z")
        let mioDeAhora = msg("k", sid: "7", cid: "k", mio: true, en: "2026-12-05T17:59:00.000Z")
        let servidor = [msg("5", sid: "5", en: "2026-12-05T10:00:00.000Z")]
        let r = Mensajeria.unirRecientes(actuales: [viejo, mioDeAhora], servidor: servidor)
        XCTAssertEqual(r.map { $0.servidorId }, ["1", "5", "7"])
    }

    func testActualizarSoltaLoNuevoQueElServidorYaNoTrae() {
        // Un mensaje más nuevo que la página, sin clienteId y que el servidor no devuelve (se ocultó): se va.
        let fantasma = msg("9", sid: "9", en: "2026-12-05T17:00:00.000Z")
        let servidor = [msg("5", sid: "5", en: "2026-12-05T10:00:00.000Z")]
        XCTAssertEqual(Mensajeria.unirRecientes(actuales: [fantasma], servidor: servidor).map { $0.servidorId }, ["5"])
    }

    func testLosAnterioresVanAlPrincipioSinRepetirse() {
        let actuales = [msg("5", sid: "5", en: "2026-12-05T10:00:00.000Z")]
        let anteriores = [
            msg("3", sid: "3", en: "2026-12-03T10:00:00.000Z"),
            msg("5", sid: "5", en: "2026-12-05T10:00:00.000Z"),
        ]
        XCTAssertEqual(Mensajeria.unirAnteriores(actuales: actuales, anteriores: anteriores).map { $0.servidorId }, ["3", "5"])
    }

    func testElPrimerIdDelServidorSaltaLosQueNoHanLlegado() {
        let lista = [msg("p", cid: "p", mio: true, envio: .enviando), msg("1", sid: "1"), msg("2", sid: "2")]
        XCTAssertEqual(Mensajeria.primerIdDelServidor(lista), "1")
        XCTAssertNil(Mensajeria.primerIdDelServidor([]))
    }

    func testSoloSeMarcaComoLeidoSiHayAlgoSinLeerDeLaOtraPersona() {
        XCTAssertTrue(Mensajeria.hayNoLeidosDeLaOtraParte([msg("1", sid: "1", mio: false, leido: nil)]))
        XCTAssertFalse(Mensajeria.hayNoLeidosDeLaOtraParte([msg("1", sid: "1", mio: false, leido: "2026-12-05T10:00:00.000Z")]))
        XCTAssertFalse(Mensajeria.hayNoLeidosDeLaOtraParte([msg("1", sid: "1", mio: true, leido: nil)]))
        XCTAssertFalse(Mensajeria.hayNoLeidosDeLaOtraParte([]))
    }

    func testLoQueSeVeEsLoDescargadoMasLoQueSigueEnCamino() {
        let descargado = [msg("1", sid: "1")]
        let aqui = MensajeEnSalida(
            claveDeConversacion: "c1", conversacionId: "c1", contraparteId: "u1",
            mensaje: msg("p", cid: "p", mio: true, envio: .enviando), motivo: nil
        )
        let otra = MensajeEnSalida(
            claveDeConversacion: "c2", conversacionId: "c2", contraparteId: "u2",
            mensaje: msg("q", cid: "q", mio: true, envio: .fallido), motivo: "x"
        )
        XCTAssertEqual(Mensajeria.visibles(servidor: descargado, salida: [aqui, otra], clave: "c1").map { $0.clave }, ["1", "p"])
    }

    // MARK: Referencias y páginas

    func testUnaConversacionNuevaTieneClaveAunqueNoTengaId() {
        let nueva = ReferenciaDeConversacion(conversacionId: nil, contraparteId: "u1", nombre: "Ana", detalle: "")
        XCTAssertEqual(nueva.clave, "nueva-u1")
        let vieja = ReferenciaDeConversacion(conversacionId: "c9", contraparteId: "u1", nombre: "Ana", detalle: "")
        XCTAssertEqual(vieja.clave, "c9")
    }

    func testHayMasPaginasSegunElTotalDelServidor() {
        func pagina(_ total: Int) -> PaginaDeConversaciones {
            PaginaDeConversaciones(totalNoLeidos: 0, total: total, pagina: 1, porPagina: 50, items: [])
        }
        XCTAssertTrue(pagina(51).hayMas)
        XCTAssertFalse(pagina(50).hayMas)
        XCTAssertFalse(pagina(0).hayMas)
    }

    func testUnaConversacionBloqueadaSeQuedaSinEscribirYConMotivo() {
        let abierta = ConversacionAbierta(
            id: nil, contraparte: ContraparteDeMensajes(id: "u1", nombre: "Ana", detalle: ""),
            puedeEscribir: true, motivoBloqueo: nil, avisoEscuela: "aviso"
        )
        XCTAssertEqual(abierta.conId("c1").id, "c1")
        let bloqueada = abierta.bloqueada(nil)
        XCTAssertFalse(bloqueada.puedeEscribir)
        XCTAssertEqual(bloqueada.motivoBloqueo, Mensajeria.motivoDeBloqueoPorOmision)
        XCTAssertEqual(abierta.bloqueada("El vínculo terminó.").motivoBloqueo, "El vínculo terminó.")
    }

    // MARK: Errores

    func testLosFallosSeClasificanPorLoQueLaPersonaPuedeHacer() {
        XCTAssertEqual(Mensajeria.clasificar(ErrorApi.transporte(URLError(.notConnectedToInternet))), .sinConexion)
        XCTAssertEqual(Mensajeria.clasificar(ErrorApi.http(401, nil)), .sesionVencida)
        XCTAssertEqual(Mensajeria.clasificar(ErrorApi.http(403, nil)), .sinPermiso)
        XCTAssertEqual(Mensajeria.clasificar(ErrorApi.http(404, nil)), .noExiste)
        XCTAssertEqual(Mensajeria.clasificar(ErrorApi.http(422, nil)), .rechazado)
        XCTAssertEqual(Mensajeria.clasificar(ErrorApi.http(500, nil)), .otro)
        XCTAssertEqual(Mensajeria.clasificar(ErrorApi.decodificacion(URLError(.cannotDecodeContentData))), .otro)
        XCTAssertEqual(Mensajeria.clasificar(NSError(domain: "x", code: 1)), .otro)
    }

    func testElTextoDelErrorEsElMotivoDelServidorSoloSiEsUnRechazo() {
        let respaldo = "No se pudo."
        let motivo = ErrorApi.http(422, "{\"message\":\"Texto demasiado largo\"}")
        XCTAssertEqual(Mensajeria.textoDeError(motivo, respaldo: respaldo), "Texto demasiado largo")
        // Un 500 trae «Internal server error»: eso no se le enseña a una familia.
        let interno = ErrorApi.http(500, "{\"message\":\"Internal server error\"}")
        XCTAssertEqual(Mensajeria.textoDeError(interno, respaldo: respaldo), respaldo)
        XCTAssertEqual(Mensajeria.textoDeError(ErrorApi.http(401, nil), respaldo: respaldo), respaldo)
        XCTAssertEqual(
            Mensajeria.textoDeError(ErrorApi.transporte(URLError(.timedOut)), respaldo: respaldo),
            TextosDeMensajes.sinConexion
        )
    }
}

private extension ValidacionDeTexto {
    var esValido: Bool {
        if case .valido = self { return true }
        return false
    }
}
