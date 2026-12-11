import XCTest
@testable import MiColegio

/// La bandeja de avisos de acceso: quién entró, quién salió y a dónde lleva cada aviso.
/// Los mismos casos que `AvisosDeAccesoTest.kt`.
final class AvisosDeAccesoTests: XCTestCase {

    private let zona = TimeZone(identifier: "America/Mexico_City")!

    /// 12:00 del 11-12-2026 en la Ciudad de México (UTC−6 en diciembre).
    private var ahora: Date { RelojEscolar.instante("2026-12-11T18:00:00Z")! }

    private let hijos = [
        HijoConSuDia(alumnoId: "a1", nombre: "Mateo Pérez López", grupo: "3A", nivel: "PRIMARIA", marcajes: [], cierre: nil),
        HijoConSuDia(alumnoId: "a2", nombre: "Sofía Pérez López", grupo: "2B", nivel: "PREESCOLAR", marcajes: [], cierre: nil),
    ]

    private func aviso(
        _ id: String,
        _ tipo: String,
        _ creadoEn: String,
        alumnoId: String? = "a1",
        leidaEn: String? = nil,
        titulo: String? = nil,
        cuerpo: String? = nil
    ) -> AvisoDelPortal {
        AvisoDelPortal(
            id: id, tipo: tipo, titulo: titulo ?? "Título \(tipo)", cuerpo: cuerpo ?? "Cuerpo \(tipo)", canal: "INAPP",
            alumnoId: alumnoId, leidaEn: leidaEn, creadoEn: creadoEn
        )
    }

    private func renglon(_ a: AvisoDelPortal) -> RenglonDeAviso {
        AvisosDeAcceso.renglon(Avisos.etiquetar([a], hijos: hijos)[0], zona: zona, ahora: ahora)
    }

    func testSoloSeEnsenanLosAvisosDeAccesoLosMasNuevosPrimero() {
        let todos = [
            aviso("viejo", "ENTRADA", "2026-12-10T13:00:00.000Z"),
            aviso("tarea", "TAREA", "2026-12-11T13:00:00.000Z"),
            aviso("nuevo", "SALIDA", "2026-12-11T20:00:00.000Z"),
            aviso("calif", "CALIFICACION", "2026-12-11T14:00:00.000Z"),
            aviso("cobro", "COBRO", "2026-12-11T15:00:00.000Z", alumnoId: nil),
            aviso("com", "COMUNICADO", "2026-12-11T16:00:00.000Z"),
        ]
        XCTAssertEqual(AvisosDeAcceso.delProducto(todos).map { $0.id }, ["nuevo", "cobro", "viejo"])
    }

    func testLaCampanaCuentaSoloLosDeAccesoSinLeer() {
        let avisos = [
            aviso("1", "ENTRADA", "2026-12-11T13:00:00.000Z"),
            aviso("2", "SALIDA", "2026-12-11T19:00:00.000Z", leidaEn: "2026-12-11T19:05:00.000Z"),
            aviso("3", "TAREA", "2026-12-11T13:00:00.000Z"),
            aviso("4", "INASISTENCIA", "2026-12-11T14:00:00.000Z"),
        ]
        XCTAssertEqual(AvisosDeAcceso.sinLeer(avisos), 2)
        XCTAssertEqual(AvisosDeAcceso.sinLeerDe(avisos, alumnoId: "a1"), 2)
        XCTAssertEqual(AvisosDeAcceso.sinLeerDe(avisos, alumnoId: "a2"), 0)
        XCTAssertEqual(AvisosDeAcceso.sinLeer([]), 0)
    }

    func testLaInsigniaNoPasaDeNueveMas() {
        XCTAssertEqual(AvisosDeAcceso.cuentaParaInsignia(0), "0")
        XCTAssertEqual(AvisosDeAcceso.cuentaParaInsignia(9), "9")
        XCTAssertEqual(AvisosDeAcceso.cuentaParaInsignia(10), "9+")
        XCTAssertEqual(AvisosDeAcceso.cuentaParaInsignia(100), "9+")
    }

    func testUnaEntradaDiceQuienEntroYAQueHoraEnLaHoraDelColegio() {
        let r = renglon(aviso("n1", "ENTRADA", "2026-12-11T13:42:00.000Z"))
        XCTAssertEqual(r.titulo, "Mateo entró")
        XCTAssertNil(r.detalle, "la hora ya va en «cuando»")
        XCTAssertEqual(r.cuando, "Hoy · 7:42 a.m.")
        XCTAssertFalse(r.leido)
        XCTAssertEqual(r.destino, .diaDelHijo)
        XCTAssertEqual(r.alumnoId, "a1")
        XCTAssertEqual(r.fecha, "2026-12-11")
    }

    func testUnaSalidaDeAyerDiceAyer() {
        let r = renglon(aviso("n2", "SALIDA", "2026-12-10T19:05:00.000Z", alumnoId: "a2"))
        XCTAssertEqual(r.titulo, "Sofía salió")
        XCTAssertEqual(r.cuando, "Ayer · 1:05 p.m.")
        XCTAssertEqual(r.fecha, "2026-12-10")
    }

    func testUnAvisoDeHaceDiasLlevaSuFecha() {
        XCTAssertEqual(renglon(aviso("n3", "ENTRADA", "2026-12-05T13:42:00.000Z")).cuando, "5 dic · 7:42 a.m.")
    }

    func testElDiaQueAbreEsElDelColegioNoElDelServidor() {
        // 03:30 UTC del 12 son las 21:30 del 11 en la Ciudad de México.
        let r = renglon(aviso("n4", "SALIDA", "2026-12-12T03:30:00.000Z"))
        XCTAssertEqual(r.fecha, "2026-12-11")
        XCTAssertEqual(r.cuando, "Hoy · 9:30 p.m.")
    }

    func testUnAvisoDeUnHijoQueYaNoEstaNoAbreNingunDiaYConservaElTituloDelColegio() {
        let r = renglon(aviso("n5", "ENTRADA", "2026-12-11T13:42:00.000Z", alumnoId: "otro", titulo: "Entrada al plantel"))
        XCTAssertEqual(r.titulo, "Entrada al plantel")
        XCTAssertEqual(r.destino, .ninguno)
        XCTAssertNil(r.fecha)
        XCTAssertNil(r.alumnoId)
    }

    func testLaInasistenciaAbreElDiaDelHijoYDiceLoQueDijoElColegio() {
        let r = renglon(aviso(
            "n6", "INASISTENCIA", "2026-12-11T15:00:00.000Z",
            titulo: "Sin registro de entrada", cuerpo: "Mateo no registró entrada hoy."
        ))
        XCTAssertEqual(r.titulo, "Sin registro de entrada")
        XCTAssertEqual(r.detalle, "Mateo no registró entrada hoy.")
        XCTAssertEqual(r.destino, .diaDelHijo)
    }

    func testElCobroLlevaAPagosYElConsentimientoAPrivacidad() {
        XCTAssertEqual(renglon(aviso("c", "COBRO", "2026-12-11T15:00:00.000Z", alumnoId: nil)).destino, .pagos)
        XCTAssertEqual(renglon(aviso("p", "CONSENTIMIENTO", "2026-12-11T15:00:00.000Z", alumnoId: nil)).destino, .privacidad)
    }

    func testUnaMarcaDeTiempoIlegibleNoTumbaLaFilaNiInventaUnDia() {
        let r = renglon(aviso("x", "ENTRADA", "no es una fecha"))
        XCTAssertEqual(r.destino, .ninguno)
        XCTAssertNil(r.fecha)
        XCTAssertEqual(r.cuando, "no es una fecha")
    }

    func testMarcarLeidoEsIdempotenteYSePuedeDeshacer() {
        let lista = [
            aviso("1", "ENTRADA", "2026-12-11T13:00:00.000Z"),
            aviso("2", "SALIDA", "2026-12-11T19:00:00.000Z", leidaEn: "2026-12-11T19:05:00.000Z"),
        ]
        let leida = AvisosDeAcceso.conLeido(lista, id: "1", leidaEn: "2026-12-11T18:00:00Z")
        XCTAssertEqual(leida[0].leidaEn, "2026-12-11T18:00:00Z")
        // Uno que ya estaba leído conserva su hora.
        XCTAssertEqual(AvisosDeAcceso.conLeido(leida, id: "2", leidaEn: "2026-12-12T00:00:00Z")[1].leidaEn, "2026-12-11T19:05:00.000Z")
        XCTAssertNil(AvisosDeAcceso.conSinLeer(leida, id: "1")[0].leidaEn)
    }
}
