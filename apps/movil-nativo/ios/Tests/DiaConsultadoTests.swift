import XCTest
@testable import MiColegio

/// El día de un hijo al que se llega desde un aviso: hoy o uno ya pasado. Los mismos casos que `DiaConsultadoTest.kt`.
final class DiaConsultadoTests: XCTestCase {

    private let zona = TimeZone(identifier: "America/Mexico_City")!

    /// Viernes 11-12-2026, 12:00 en la Ciudad de México.
    private var ahora: Date { RelojEscolar.instante("2026-12-11T18:00:00Z")! }

    private func paso(
        _ sentido: String,
        _ ocurrioEn: String,
        clasificacion: String? = "ENTRADA",
        origen: String? = nil,
        alumnoId: String = "a1"
    ) -> MarcajeDelDia {
        MarcajeDelDia(alumnoId: alumnoId, ocurrioEn: ocurrioEn, sentido: sentido, clasificacion: clasificacion, origen: origen)
    }

    private func estado(_ marcajes: [MarcajeDelDia], cierre: String?, fecha: String, ahora: Date? = nil) -> EstadoDelDia {
        DiaConsultado.estado(marcajes: marcajes, cierreHhMm: cierre, zona: zona, fecha: fecha, ahora: ahora ?? self.ahora)
    }

    func testUnDiaPasadoSinEntradaEsSinEntradaConOSinHoraDeCierre() {
        XCTAssertEqual(estado([], cierre: "08:30", fecha: "2026-12-10"), .sinEntrada)
        // Sin cierre configurado, hoy dice «espera»; ayer ya no: el día terminó.
        XCTAssertEqual(estado([], cierre: nil, fecha: "2026-12-10"), .sinEntrada)
    }

    func testHoySeSigueDiciendoComoSiempre() {
        let antes = RelojEscolar.instante("2026-12-11T13:00:00Z")! // 7:00 a.m.
        if case .esperando = estado([], cierre: "08:30", fecha: "2026-12-11", ahora: antes) {
        } else {
            XCTFail("a las 7:00 todavía se espera la entrada")
        }
        XCTAssertEqual(estado([], cierre: "08:30", fecha: "2026-12-11"), .sinEntrada)
    }

    func testUnDiaPasadoConEntradaDiceCuandoEntro() {
        let e = estado(
            [paso("ENTRADA", "2026-12-10T13:42:00.000Z"), paso("SALIDA", "2026-12-10T20:10:00.000Z", clasificacion: nil)],
            cierre: "08:30", fecha: "2026-12-10"
        )
        guard case let .entro(hora, _, _, salida) = e else { return XCTFail("debía decir que entró, dijo \(e)") }
        XCTAssertEqual(hora, "7:42 a.m.")
        XCTAssertEqual(salida, "2:10 p.m.")
    }

    func testUnSabadoPasadoSinPasosNoEsFalta() {
        // El sábado 5-12-2026.
        XCTAssertEqual(estado([], cierre: "08:30", fecha: "2026-12-05"), .finDeSemana)
    }

    func testLosPasosSalenEnOrdenYSinLosQueElMotorDescarto() {
        let pasos = DiaConsultado.pasos(
            [
                paso("SALIDA", "2026-12-11T20:10:00.000Z", clasificacion: nil),
                paso("ENTRADA", "2026-12-11T13:42:00.000Z", clasificacion: "RETARDO"),
                paso("ENTRADA", "2026-12-11T13:40:00.000Z", clasificacion: "NINGUNA"),
                paso("ENTRADA", "2026-12-11T13:30:00.000Z", alumnoId: "a2"),
            ],
            alumnoId: "a1", zona: zona
        )
        XCTAssertEqual(pasos.map { $0.etiqueta }, ["Entrada", "Salida"])
        XCTAssertEqual(pasos.map { $0.hora }, ["7:42 a.m.", "2:10 p.m."])
        XCTAssertEqual(pasos[0].nota, "Con retardo")
        XCTAssertNil(pasos[1].nota)
    }

    func testUnPasoCapturadoAManoNoImprimeUnaHoraQueNadieVio() {
        let p = DiaConsultado.pasos(
            [paso("ENTRADA", "2026-12-11T16:35:00.000Z", clasificacion: nil, origen: "MANUAL")],
            alumnoId: "a1", zona: zona
        )
        XCTAssertEqual(p.count, 1)
        XCTAssertNil(p[0].hora)
        XCTAssertEqual(p[0].nota, "Registrado por el colegio")
    }

    func testLaFechaLargaSeDiceEnEspanolYLoIlegibleSeRespeta() {
        XCTAssertEqual(DiaConsultado.fechaLarga("2026-12-11"), "Viernes 11 de diciembre")
        XCTAssertEqual(DiaConsultado.fechaLarga("pronto"), "pronto")
    }

    func testElDiaVecinoVaUnDiaAtrasOAdelanteYNuncaAlFuturo() {
        XCTAssertEqual(DiaConsultado.vecino("2026-12-11", delta: -1, hoy: "2026-12-11"), "2026-12-10")
        XCTAssertEqual(DiaConsultado.vecino("2026-12-10", delta: 1, hoy: "2026-12-11"), "2026-12-11")
        // Mañana no existe todavía: el botón de «siguiente» se apaga.
        XCTAssertNil(DiaConsultado.vecino("2026-12-11", delta: 1, hoy: "2026-12-11"))
    }

    func testElDiaVecinoSeDetieneALosSesentaDiasYNoInventaFechas() {
        // 60 días atrás todavía se puede ver; 61 ya no.
        XCTAssertEqual(DiaConsultado.vecino("2026-10-13", delta: -1, hoy: "2026-12-11"), "2026-10-12")
        XCTAssertNil(DiaConsultado.vecino("2026-10-12", delta: -1, hoy: "2026-12-11"))
        XCTAssertNil(DiaConsultado.vecino("pronto", delta: -1, hoy: "2026-12-11"))
        XCTAssertNil(DiaConsultado.vecino("2026-12-10", delta: -1, hoy: "hoy"))
        // Cruza el cambio de mes y de año sin tropezar.
        XCTAssertEqual(DiaConsultado.vecino("2026-12-01", delta: -1, hoy: "2026-12-11"), "2026-11-30")
        XCTAssertEqual(DiaConsultado.vecino("2026-12-31", delta: 1, hoy: "2027-01-05"), "2027-01-01")
    }
}
