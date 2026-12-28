import XCTest
@testable import MiColegio

final class NotificacionTocadaTests: XCTestCase {
    func testElIdentificadorDeAppleVaEnHexadecimalConSusCeros() {
        XCTAssertEqual(NotificacionTocada.enHexadecimal(Data([0x00, 0x0a, 0xff, 0x10])), "000aff10")
    }

    func testUnaNotificacionDePagoAbrePagosYLasDemasAvisos() {
        XCTAssertTrue(NotificacionTocada.abrePagos("COBRO"))
        for tipo in ["ENTRADA", "SALIDA", "INASISTENCIA", "ALGO_NUEVO"] {
            XCTAssertFalse(NotificacionTocada.abrePagos(tipo), tipo)
        }
    }

    func testSinTipoNoSeAbreNada() {
        XCTAssertNil(NotificacionTocada.tipo(["aps": ["alert": "x"]]))
        XCTAssertEqual(NotificacionTocada.tipo(["tipo": "ENTRADA"]), "ENTRADA")
    }

    /// Los nombres que valida `RegistrarDispositivoDto`: con uno de más, el servidor contesta 400.
    func testElAltaDelTelefonoMandaLoQueElServidorEspera() throws {
        let datos = try JSONEncoder().encode(
            PeticionRegistrarTelefono(token: "00ff", plataforma: "IOS", modelo: "iPhone", appVersion: "0.1.0")
        )
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: datos) as? [String: Any])
        XCTAssertEqual(Set(json.keys), ["token", "plataforma", "modelo", "appVersion"])
    }
}
