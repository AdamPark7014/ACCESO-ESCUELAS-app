import XCTest
@testable import MiColegio

/// El permiso de entrar con la cara, dicho por quien pregunta: este tutor. Los mismos casos que `PrivacidadTest.kt`.
final class PrivacidadTests: XCTestCase {

    private let vigente = "hash-vigente"

    private func permiso(
        _ id: String,
        _ estado: String,
        hash: String? = "hash-vigente",
        alumnoId: String = "a1",
        proposito: String = Privacidad.propositoRostro
    ) -> PermisoFirmado {
        PermisoFirmado(
            id: id, alumnoId: alumnoId, proposito: proposito, estado: estado, avisoHash: hash,
            otorgadoEn: "2026-12-01T10:00:00.000Z", revocadoEn: nil
        )
    }

    private func estado(
        _ permisos: [PermisoFirmado],
        alumnoId: String = "a1",
        puedeConsentir: Bool = true,
        hash: String? = "hash-vigente"
    ) -> EstadoDelRostro {
        Privacidad.estadoDelRostro(alumnoId: alumnoId, puedeConsentir: puedeConsentir, permisos: permisos, avisoVigenteHash: hash)
    }

    func testFirmadoSobreElAvisoVigenteEsAutorizadoYSePuedeRetirarNoVolverAAutorizar() {
        let e = estado([permiso("p1", "OTORGADO")])
        XCTAssertEqual(e, .autorizado)
        XCTAssertTrue(Privacidad.puedeRetirar(e))
        XCTAssertFalse(Privacidad.puedeAutorizar(e))
    }

    func testFirmadoSobreUnAvisoViejoPideVolverAAutorizarYTambienSePuedeRetirar() {
        let e = estado([permiso("p1", "OTORGADO", hash: "hash-viejo")])
        XCTAssertEqual(e, .versionAnterior)
        XCTAssertTrue(Privacidad.puedeAutorizar(e))
        XCTAssertTrue(Privacidad.puedeRetirar(e))
    }

    func testRetiradoSePuedeVolverAAutorizarYNoHayNadaQueRetirar() {
        let e = estado([permiso("p1", "REVOCADO")])
        XCTAssertEqual(e, .retirado)
        XCTAssertTrue(Privacidad.puedeAutorizar(e))
        XCTAssertFalse(Privacidad.puedeRetirar(e))
    }

    func testSinPermisosDeEsteTutorSeDiceQueNoLoHaAutorizadoElNoQueNoEsteAutorizado() {
        let e = estado([])
        XCTAssertEqual(e, .sinAutorizar)
        XCTAssertTrue(Privacidad.puedeAutorizar(e))
        XCTAssertTrue(Privacidad.titulo(e).contains("tú"))
        XCTAssertFalse(Privacidad.titulo(e).lowercased().contains("no está autorizado"))
    }

    func testQuienNoPuedeFirmarPorElHijoNoVeNingunBoton() {
        let e = estado([], puedeConsentir: false)
        XCTAssertEqual(e, .noTeCorresponde)
        XCTAssertFalse(Privacidad.puedeAutorizar(e))
        XCTAssertFalse(Privacidad.puedeRetirar(e))
    }

    func testSinAvisoDePrivacidadPublicadoNoHayNadaQueAutorizar() {
        let e = estado([], hash: nil)
        XCTAssertEqual(e, .sinAviso)
        XCTAssertFalse(Privacidad.puedeAutorizar(e))
    }

    func testSinAvisoLoYaFirmadoSeSiguePudiendoRetirar() {
        let e = estado([permiso("p1", "OTORGADO", hash: "x")], hash: nil)
        XCTAssertEqual(e, .versionAnterior)
        XCTAssertTrue(Privacidad.puedeRetirar(e))
    }

    func testLosPermisosDeOtroHijoODeOtroPropositoNoCuentan() {
        let permisos = [
            permiso("p1", "OTORGADO", alumnoId: "a2"),
            permiso("p2", "OTORGADO", proposito: "IMAGEN_ALUMNO"),
        ]
        XCTAssertEqual(estado(permisos, alumnoId: "a1"), .sinAutorizar)
        XCTAssertEqual(estado(permisos, alumnoId: "a2"), .autorizado)
    }

    func testRetirarQuitaTodosLosPermisosDeCaraVigentesDeEseHijoYSoloEsos() {
        let permisos = [
            permiso("viejo", "OTORGADO", hash: "hash-viejo"),
            permiso("nuevo", "OTORGADO"),
            permiso("ya-retirado", "REVOCADO"),
            permiso("otro-hijo", "OTORGADO", alumnoId: "a2"),
            permiso("otra-cosa", "OTORGADO", proposito: "COMUNICACIONES"),
        ]
        XCTAssertEqual(Privacidad.idsPorRetirar(alumnoId: "a1", permisos: permisos), ["viejo", "nuevo"])
        XCTAssertEqual(estado(permisos), .autorizado)
    }

    func testLoQueSeLeDiceALaPersonaExplicaQuePasa() {
        XCTAssertTrue(Privacidad.explicacionDeRetirar("Mateo").contains("credencial"))
        XCTAssertTrue(Privacidad.explicacionDeRetirar("Mateo").contains("Mateo dejará de poder entrar con la cara"))
        XCTAssertTrue(Privacidad.explicacionDeAutorizar("Mateo").contains("ninguna foto"))
        XCTAssertEqual(Privacidad.preguntaDeAutorizar("Mateo"), "¿Autorizas que Mateo entre con la cara?")
    }
}
