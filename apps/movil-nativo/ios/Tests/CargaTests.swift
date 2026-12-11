import XCTest
@testable import MiColegio

/// Un 403 esconde la entrada; los demás fallos se dicen y no borran lo que ya se veía. Los mismos casos que `CargaTest.kt`.
final class CargaTests: XCTestCase {

    private func http(_ codigo: Int, _ mensaje: String) -> ErrorApi {
        .http(codigo, "{\"message\":\"\(mensaje)\"}")
    }

    func testUn403DejaLaEntradaComoNoDisponibleSinMensajeDePermiso() {
        let c = Carga<[Int]>(datos: [1, 2]).pidiendo().fallo(http(403, "No tienes permiso"), respaldo: "respaldo")
        XCTAssertTrue(c.noDisponible)
        XCTAssertFalse(c.visible)
        XCTAssertNil(c.error, "no hay texto que enseñar")
        XCTAssertNil(c.datos)
        XCTAssertFalse(c.cargando)
    }

    func testSinSenalSeDiceYSeConservaLoQueYaEstaba() {
        let c = Carga<[Int]>(datos: [1, 2]).pidiendo().fallo(ErrorApi.transporte(URLError(.notConnectedToInternet)), respaldo: "respaldo")
        XCTAssertEqual(c.error, Fallos.sinSenal)
        XCTAssertEqual(c.datos, [1, 2])
        XCTAssertTrue(c.visible)
        XCTAssertFalse(c.cargando)
    }

    func testUn500UsaElTextoDeRespaldo() {
        let c = Carga<[Int]>().pidiendo().fallo(http(500, "boom interno"), respaldo: "No pudimos traer tus avisos.")
        XCTAssertEqual(c.error, "No pudimos traer tus avisos.")
        XCTAssertTrue(c.visible)
    }

    func testUn400TraeElTextoDelServidor() {
        let c = Carga<[Int]>().fallo(http(400, "Solo se justifican hasta 5 días."), respaldo: "respaldo")
        XCTAssertEqual(c.error, "Solo se justifican hasta 5 días.")
    }

    func testLlegarBorraElErrorYElNoDisponibleDeAntes() {
        let mala = Carga<[Int]>(datos: nil, cargando: false, error: "x", noDisponible: true)
        let c = mala.llego([9])
        XCTAssertEqual(c.datos, [9])
        XCTAssertNil(c.error)
        XCTAssertFalse(c.noDisponible)
        XCTAssertFalse(c.cargando)
    }

    func testPedirConservaLosDatosYLimpiaElError() {
        let c = Carga<[Int]>(datos: [1], cargando: false, error: "viejo", noDisponible: false).pidiendo()
        XCTAssertTrue(c.cargando)
        XCTAssertNil(c.error)
        XCTAssertEqual(c.datos, [1])
    }

    func testMientrasNoLlegaLaPrimeraRespuestaLaEntradaSeVe() {
        XCTAssertTrue(Carga<[Int]>().visible)
    }

    func testUn429NoEnsenaElTextoEnInglesDelLimitador() {
        let c = Carga<[Int]>().fallo(http(429, "Too Many Requests"), respaldo: "respaldo")
        XCTAssertEqual(c.error, Textos.demasiadasConsultas)
    }
}
