import XCTest
@testable import MiColegio

/// Los comunicados de la escuela y el «Enterado» (`Comunicados`) y a qué registro lleva un aviso
/// (`AvisosDeMensajeria`). Sin red ni pantalla; las fechas van en hora del colegio.
final class ComunicadosTests: XCTestCase {

    private let autor = AutorDeComunicado(nombre: "Ana Pérez", etiquetaRol: "Dirección")

    private func fila(
        _ id: String, pide: Bool = false, leido: String? = nil, enterado: String? = nil, adjuntos: Int = 0
    ) -> ComunicadoDeLista {
        ComunicadoDeLista(
            id: id, titulo: "Junta", extracto: "Habrá junta", autor: autor,
            creadoEn: "2026-12-05T18:00:00.000Z", pideConfirmacion: pide,
            leidoEn: leido, enteradoEn: enterado, adjuntos: adjuntos
        )
    }

    private func detalle(pide: Bool, leido: String? = nil, enterado: String? = nil) -> ComunicadoDetalle {
        ComunicadoDetalle(
            id: "c1", titulo: "Junta", cuerpo: "Habrá junta el viernes.", autor: autor,
            creadoEn: "2026-12-05T18:00:00.000Z", pideConfirmacion: pide, destinos: ["3.º A"],
            adjuntos: [], leidoEn: leido, enteradoEn: enterado
        )
    }

    private func aviso(_ tipo: String?, _ registro: String?) -> AvisoDelPortal {
        AvisoDelPortal(
            id: "a1", tipo: "COMUNICADO", titulo: "Nuevo comunicado", cuerpo: "Junta", canal: "INAPP",
            alumnoId: nil, leidaEn: nil, creadoEn: "2026-12-05T18:00:00.000Z",
            destinoTipo: tipo, destinoRegistroId: registro
        )
    }

    // MARK: Estado y «Enterado»

    func testElEstadoDeUnComunicadoDependeDeSiLoPidioYDeSiYaLoLeyo() {
        XCTAssertEqual(Comunicados.estado(pideConfirmacion: false, leidoEn: nil, enteradoEn: nil), .sinLeer)
        XCTAssertEqual(Comunicados.estado(pideConfirmacion: false, leidoEn: "t", enteradoEn: nil), .leido)
        XCTAssertEqual(Comunicados.estado(pideConfirmacion: true, leidoEn: "t", enteradoEn: nil), .porConfirmar)
        XCTAssertEqual(Comunicados.estado(pideConfirmacion: true, leidoEn: "t", enteradoEn: "t2"), .enterado)
        // Enterado manda aunque falte la hora de lectura.
        XCTAssertEqual(Comunicados.estado(pideConfirmacion: true, leidoEn: nil, enteradoEn: "t2"), .enterado)
        XCTAssertEqual(Comunicados.estado(fila("x", pide: true, leido: "t")), .porConfirmar)
        XCTAssertEqual(Comunicados.estado(detalle(pide: true, leido: "t", enterado: "t2")), .enterado)
    }

    func testElBotonEnteradoSoloSeOfreceSiLoPidioYFalta() {
        XCTAssertTrue(Comunicados.puedeConfirmar(detalle(pide: true)))
        XCTAssertFalse(Comunicados.puedeConfirmar(detalle(pide: false)))
        XCTAssertFalse(Comunicados.puedeConfirmar(detalle(pide: true, enterado: "2026-12-05T18:00:00.000Z")))
    }

    func testElTextoDeEnteradoLlevaLaFechaDelColegio() {
        XCTAssertNil(Comunicados.textoDeEnterado(nil))
        // 06:00 UTC del 6 = 00:00 del 6 en México; 05:59 UTC del 6 = 23:59 del 5.
        XCTAssertEqual(Comunicados.textoDeEnterado("2026-12-06T05:59:00.000Z"), "Enterado el 5 dic 2026")
        XCTAssertEqual(Comunicados.textoDeEnterado("2026-12-06T06:00:00.000Z"), "Enterado el 6 dic 2026")
    }

    func testLaInsigniaDeLaFilaDiceLoQueFalta() {
        XCTAssertEqual(Comunicados.insignia(fila("a")), .ninguna)
        XCTAssertEqual(Comunicados.insignia(fila("a", pide: true)), .pideEnterado)
        XCTAssertEqual(Comunicados.insignia(fila("a", pide: true, leido: "t", enterado: "t2")), .enterado)
    }

    func testLaEtiquetaDeLaFilaSeLeeCompleta() {
        let sinLeer = Comunicados.etiquetaDeFila(fila("a", pide: true, adjuntos: 2))
        XCTAssertTrue(sinLeer.hasPrefix("Sin leer"))
        XCTAssertTrue(sinLeer.contains("Junta"))
        XCTAssertTrue(sinLeer.contains("Ana Pérez · Dirección"))
        XCTAssertTrue(sinLeer.contains("5 dic 2026"))
        XCTAssertTrue(sinLeer.contains("2 archivos adjuntos"))
        XCTAssertTrue(sinLeer.hasSuffix("Pide enterado"))
        let leido = Comunicados.etiquetaDeFila(fila("a", leido: "t"))
        XCTAssertFalse(leido.contains("Sin leer"))
    }

    // MARK: Autor y bandeja

    func testElAutorLlevaSuRolSiLoTiene() {
        XCTAssertEqual(Comunicados.etiquetaDeAutor(autor), "Ana Pérez · Dirección")
        XCTAssertEqual(Comunicados.etiquetaDeAutor(AutorDeComunicado(nombre: "Ana", etiquetaRol: "")), "Ana")
        XCTAssertEqual(Comunicados.etiquetaDeAutor(AutorDeComunicado(nombre: "", etiquetaRol: "Dirección")), "Dirección")
        XCTAssertEqual(Comunicados.etiquetaDeAutor(AutorDeComunicado(nombre: "  Ana ", etiquetaRol: " Maestro ")), "Ana · Maestro")
    }

    func testAbrirUnComunicadoLoMarcaLeidoSinPisarUnaHoraQueYaHabia() {
        let lista = [fila("a"), fila("b", leido: "2026-12-01T10:00:00.000Z")]
        XCTAssertEqual(Comunicados.sinLeer(lista), 1)
        let r = Comunicados.marcarLeido(lista, id: "a", leidoEn: "2026-12-05T18:00:00.000Z")
        XCTAssertEqual(r[0].leidoEn, "2026-12-05T18:00:00.000Z")
        XCTAssertEqual(Comunicados.sinLeer(r), 0)
        let otra = Comunicados.marcarLeido(r, id: "b", leidoEn: "2026-12-05T19:00:00.000Z")
        XCTAssertEqual(otra[1].leidoEn, "2026-12-01T10:00:00.000Z")
    }

    func testEnteradoGuardaLaHoraDelServidorYNoPisaLaPrimera() {
        let lista = [fila("a", pide: true)]
        let acuse = AcuseDeComunicado(leidoEn: "2026-12-05T18:00:00.000Z", enteradoEn: "2026-12-05T18:01:00.000Z")
        let r = Comunicados.marcarEnterado(lista, id: "a", acuse: acuse)
        XCTAssertEqual(r[0].leidoEn, "2026-12-05T18:00:00.000Z")
        XCTAssertEqual(r[0].enteradoEn, "2026-12-05T18:01:00.000Z")
        let segundo = AcuseDeComunicado(leidoEn: "2026-12-06T10:00:00.000Z", enteradoEn: "2026-12-06T10:00:00.000Z")
        XCTAssertEqual(Comunicados.marcarEnterado(r, id: "a", acuse: segundo)[0].enteradoEn, "2026-12-05T18:01:00.000Z")
    }

    func testLaCifraDeSinLeerSoloBajaSiLaFilaEstabaSinLeer() {
        let lista = [fila("a"), fila("b", leido: "t")]
        XCTAssertEqual(Comunicados.descuentoDeSinLeer(lista, id: "a"), 1)
        XCTAssertEqual(Comunicados.descuentoDeSinLeer(lista, id: "b"), 0)
        XCTAssertEqual(Comunicados.descuentoDeSinLeer(lista, id: "zzz"), 0)
        XCTAssertEqual(Comunicados.descuentoDeSinLeer(nil, id: "a"), 0)
    }

    /// Mismo caso que `ComunicadosTest.kt`: «Hoy» abre el primero que todavía pide «Enterado».
    func testHoyAbreElPrimeroQueTodaviaPideEnterado() {
        let lista = [fila("1"), fila("2", pide: true, enterado: "t"), fila("3", pide: true, leido: "t"), fila("4", pide: true)]
        XCTAssertEqual(Comunicados.primeroPorConfirmar(lista)?.id, "3")
        XCTAssertNil(Comunicados.primeroPorConfirmar([fila("1"), fila("2", pide: true, enterado: "x")]))
        XCTAssertNil(Comunicados.primeroPorConfirmar(nil))
        XCTAssertEqual(PaginaDeComunicados(total: 1, sinLeer: 1, pagina: 1, porPagina: 30, items: [], porConfirmar: 1).porConfirmar, 1)
    }

    func testHayMasPaginasDeComunicadosSegunElTotal() {
        XCTAssertTrue(PaginaDeComunicados(total: 31, sinLeer: 0, pagina: 1, porPagina: 30, items: []).hayMas)
        XCTAssertFalse(PaginaDeComunicados(total: 30, sinLeer: 0, pagina: 1, porPagina: 30, items: []).hayMas)
    }

    // MARK: Adjuntos

    func testElTamanoSeEscribeALaManoSinDependerDelIdiomaDelTelefono() {
        XCTAssertEqual(Comunicados.tamanoLegible(-5), "0 B")
        XCTAssertEqual(Comunicados.tamanoLegible(0), "0 B")
        XCTAssertEqual(Comunicados.tamanoLegible(1023), "1023 B")
        XCTAssertEqual(Comunicados.tamanoLegible(1024), "1 KB")
        XCTAssertEqual(Comunicados.tamanoLegible(340 * 1024), "340 KB")
        XCTAssertEqual(Comunicados.tamanoLegible(1_310_720), "1.2 MB")
        XCTAssertEqual(Comunicados.tamanoLegible(5_242_880), "5.0 MB")
    }

    func testElTipoDecideElIcono() {
        XCTAssertTrue(Comunicados.esPdf("application/pdf"))
        XCTAssertTrue(Comunicados.esPdf("Application/PDF"))
        XCTAssertTrue(Comunicados.esImagen("image/png"))
        XCTAssertFalse(Comunicados.esImagen("application/pdf"))
        XCTAssertEqual(Comunicados.icono("application/pdf"), "doc.richtext")
        XCTAssertEqual(Comunicados.icono("image/jpeg"), "photo")
        XCTAssertEqual(Comunicados.icono("application/zip"), "doc")
    }

    func testElNombreDelArchivoTemporalNuncaLlevaRutasYSiempreTieneExtension() {
        XCTAssertEqual(Comunicados.nombreParaGuardar(nombre: "informe", tipo: "application/pdf"), "informe.pdf")
        XCTAssertEqual(Comunicados.nombreParaGuardar(nombre: "foto.jpg", tipo: "image/jpeg"), "foto.jpg")
        XCTAssertEqual(Comunicados.nombreParaGuardar(nombre: "", tipo: "image/png"), "adjunto.png")
        XCTAssertEqual(Comunicados.nombreParaGuardar(nombre: "a:b*c?.pdf", tipo: "application/pdf"), "a_b_c_.pdf")
        XCTAssertEqual(Comunicados.nombreParaGuardar(nombre: "foto", tipo: "IMAGE/JPEG"), "foto.jpg")
        XCTAssertEqual(Comunicados.nombreParaGuardar(nombre: "sin-extension", tipo: "application/x-raro"), "sin-extension")

        let ataque = Comunicados.nombreParaGuardar(nombre: "../../etc/passwd", tipo: "application/pdf")
        XCTAssertFalse(ataque.contains("/"))
        XCTAssertFalse(ataque.contains("\\"))
        XCTAssertFalse(ataque.hasPrefix("."))

        let largo = Comunicados.nombreParaGuardar(nombre: String(repeating: "x", count: 300) + ".pdf", tipo: "application/pdf")
        XCTAssertLessThanOrEqual(largo.count, 120)
        XCTAssertTrue(largo.hasSuffix(".pdf"))
    }

    // MARK: Avisos que llevan a un registro

    func testUnAvisoDeComunicadoLlevaAlComunicadoExacto() {
        XCTAssertEqual(AvisosDeMensajeria.comunicadoId(aviso("COMUNICADO", "c1")), "c1")
        XCTAssertNil(AvisosDeMensajeria.conversacionId(aviso("COMUNICADO", "c1")))
    }

    func testUnAvisoDeMensajeLlevaALaConversacionExacta() {
        XCTAssertEqual(AvisosDeMensajeria.conversacionId(aviso("CONVERSACION", "k9")), "k9")
        XCTAssertNil(AvisosDeMensajeria.comunicadoId(aviso("CONVERSACION", "k9")))
    }

    func testUnDestinoSinIdODeOtroTipoNoLlevaANingunaParte() {
        XCTAssertNil(AvisosDeMensajeria.comunicadoId(aviso("COMUNICADO", nil)))
        XCTAssertNil(AvisosDeMensajeria.comunicadoId(aviso("COMUNICADO", "")))
        XCTAssertNil(AvisosDeMensajeria.comunicadoId(aviso("TAREA", "t1")))
        XCTAssertNil(AvisosDeMensajeria.comunicadoId(aviso(nil, "c1")))
        XCTAssertNil(AvisosDeMensajeria.conversacionId(aviso("TAREA", "t1")))
    }

    func testLasPreferenciasDeAvisoTienenSuNombre() {
        XCTAssertEqual(AvisosDeMensajeria.nombreDelTipo("COMUNICADO"), "Comunicados de la escuela")
        XCTAssertEqual(AvisosDeMensajeria.nombreDelTipo("MENSAJE"), "Mensajes de maestros y familias")
        XCTAssertEqual(AvisosDeMensajeria.nombreDelTipo("FALTA_A_CLASE"), "Entró pero no está en clase")
        XCTAssertEqual(AvisosDeMensajeria.nombreDelTipo("RESUMEN_DIARIO"), "Resumen del día (7 pm)")
        XCTAssertNil(AvisosDeMensajeria.nombreDelTipo("COBRO"))
    }
}
