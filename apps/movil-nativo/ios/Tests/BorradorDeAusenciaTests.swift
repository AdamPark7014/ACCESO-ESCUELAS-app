import XCTest
@testable import MiColegio

/// El formulario de «Avisar que no va»: qué falta, qué se manda y qué se orienta sin bloquear.
/// Los mismos casos que `BorradorDeAusenciaTest.kt` y `AusenciasTest.kt`.
final class BorradorDeAusenciaTests: XCTestCase {

    private let hoy = "2026-12-11"

    private func completo(_ categoria: String? = Ausencias.categoriaEnfermedad, nota: String = "") -> BorradorDeAusencia {
        BorradorDeAusencia(alumnoId: "a1", desde: hoy, hasta: hoy, categoria: categoria, nota: nota)
    }

    func testNaceDeHoyAHoyYSinMotivo() {
        let b = NuevaAusencia.inicial(hoy: hoy, alumnoId: "a1")
        XCTAssertEqual(b.desde, hoy)
        XCTAssertEqual(b.hasta, hoy)
        XCTAssertNil(b.categoria)
        XCTAssertNotNil(NuevaAusencia.falta(b), "falta elegir el motivo")
    }

    func testFaltaDecirQuien() {
        var b = completo()
        b.alumnoId = nil
        XCTAssertEqual(NuevaAusencia.falta(b), "Elige a quién avisas.")
    }

    func testEnfermedadYCitaMedicaNoPidenNotaOtroMotivoSi() {
        XCTAssertNil(NuevaAusencia.falta(completo(Ausencias.categoriaEnfermedad)))
        XCTAssertNil(NuevaAusencia.falta(completo(Ausencias.categoriaCitaMedica)))
        XCTAssertNotNil(NuevaAusencia.falta(completo(Ausencias.categoriaOtro)))
        XCTAssertNotNil(NuevaAusencia.falta(completo(Ausencias.categoriaOtro, nota: "   ")), "la nota en blanco no cuenta")
        XCTAssertNil(NuevaAusencia.falta(completo(Ausencias.categoriaOtro, nota: "Viaje familiar")))
    }

    func testLaNotaNoPasaDe300() {
        XCTAssertNotNil(NuevaAusencia.falta(completo(Ausencias.categoriaOtro, nota: String(repeating: "x", count: 301))))
        XCTAssertNil(NuevaAusencia.falta(completo(Ausencias.categoriaOtro, nota: String(repeating: "x", count: 300))))
    }

    func testUnRangoDelRevesNoSeManda() {
        var b = completo()
        b.desde = "2026-12-12"
        b.hasta = "2026-12-10"
        XCTAssertEqual(NuevaAusencia.falta(b), "La fecha de fin es anterior a la de inicio.")
        XCTAssertNil(NuevaAusencia.guia(b, hoy: hoy), "y no hay guía que repetir")
    }

    func testMoverElInicioMasAllaDelFinArrastraElFin() {
        let b = NuevaAusencia.conDesde(completo(), "2026-12-14")
        XCTAssertEqual(b.desde, "2026-12-14")
        XCTAssertEqual(b.hasta, "2026-12-14")
        // Mover el fin antes del inicio arrastra el inicio.
        let c = NuevaAusencia.conHasta(completo(), "2026-12-09")
        XCTAssertEqual(c.desde, "2026-12-09")
        XCTAssertEqual(c.hasta, "2026-12-09")
        // Un movimiento que deja el rango en orden no toca el otro extremo.
        let d = NuevaAusencia.conHasta(completo(), "2026-12-13")
        XCTAssertEqual(d.desde, hoy)
        XCTAssertEqual(d.hasta, "2026-12-13")
    }

    func testLaGuiaOrientaPeroNoBloquea() {
        var largo = completo()
        largo.hasta = "2026-12-20"
        XCTAssertNil(NuevaAusencia.falta(largo), "mandarlo no está bloqueado")
        XCTAssertNotNil(NuevaAusencia.guia(largo, hoy: hoy))
        var viejo = completo()
        viejo.desde = "2026-12-01"
        viejo.hasta = "2026-12-01"
        XCTAssertNil(NuevaAusencia.falta(viejo))
        XCTAssertNotNil(NuevaAusencia.guia(viejo, hoy: hoy))
        XCTAssertNil(NuevaAusencia.guia(completo(), hoy: hoy))
    }

    func testLaNotaQueSeMandaVaRecortadaYVaciaEsNula() {
        XCTAssertNil(NuevaAusencia.notaParaEnviar(completo(nota: "   ")))
        XCTAssertEqual(NuevaAusencia.notaParaEnviar(completo(nota: "  Fiebre ")), "Fiebre")
    }

    func testLosDiasSeDicenEnSingularYPlural() {
        XCTAssertEqual(NuevaAusencia.diasEnPalabras(completo()), "1 día")
        var tres = completo()
        tres.hasta = "2026-12-13"
        XCTAssertEqual(NuevaAusencia.diasEnPalabras(tres), "3 días")
    }

    // MARK: - Ausencias

    func testLasEtiquetasSonLasDeLaWebYLoDesconocidoSeLeeComoOtroMotivo() {
        XCTAssertEqual(Ausencias.etiquetaDeCategoria("ENFERMEDAD"), "Enfermedad")
        XCTAssertEqual(Ausencias.etiquetaDeCategoria("CITA_MEDICA"), "Cita médica")
        XCTAssertEqual(Ausencias.etiquetaDeCategoria("OTRO"), "Otro motivo")
        XCTAssertEqual(Ausencias.etiquetaDeCategoria("VARICELA"), "Otro motivo")
        XCTAssertEqual(Ausencias.etiquetaDeCategoria(nil), "Otro motivo")
    }

    func testSinCategoriaNoSeAvisaYOtroMotivoExigeLaNota() {
        XCTAssertTrue(Ausencias.faltaEnElMotivo(nil, nota: "Gripa")!.contains("Elige el motivo"))
        XCTAssertTrue(Ausencias.faltaEnElMotivo("VARICELA", nota: "")!.contains("Elige el motivo"))
        XCTAssertTrue(Ausencias.faltaEnElMotivo("OTRO", nota: "   ")!.contains("nota"))
        XCTAssertNil(Ausencias.faltaEnElMotivo("OTRO", nota: "Viaje familiar"))
        XCTAssertNil(Ausencias.faltaEnElMotivo("ENFERMEDAD", nota: ""))
        XCTAssertNil(Ausencias.faltaEnElMotivo("CITA_MEDICA", nota: "Pediatra a las 9"))
        XCTAssertTrue(Ausencias.faltaEnElMotivo("ENFERMEDAD", nota: String(repeating: "a", count: 301))!.contains("300"))
    }

    func testUnServidorViejoSinCategoriaNoHacePasarElMotivoPorEnfermedad() {
        let j = Justificante(
            id: "j1", alumnoId: "a1", alumno: nil, desde: "2026-12-05", hasta: "2026-12-05", dias: 1,
            motivo: "Gripa", registradoPorId: nil, tutor: nil, creadoEn: "2026-12-05T12:00:00.000Z"
        )
        XCTAssertEqual(j.categoria, "OTRO")
        XCTAssertNil(j.notaReservada)
        XCTAssertEqual(j.estado, "PENDIENTE")
    }
}
