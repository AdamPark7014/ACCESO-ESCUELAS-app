import XCTest
@testable import MiColegio

/// Las mismas reglas que `SegundoPasoTest.kt` y `apps/web/lib/dos-pasos.ts`.
final class SegundoPasoTests: XCTestCase {

    func testElCodigoDeLaAplicacionDejaSoloSeisNumeros() {
        XCTAssertEqual(SegundoPaso.soloSeisNumeros("123 456"), "123456")
        XCTAssertEqual(SegundoPaso.soloSeisNumeros("123-4567"), "123456")
        XCTAssertTrue(SegundoPaso.codigoCompleto("123456"))
        XCTAssertFalse(SegundoPaso.codigoCompleto("12345"))
        XCTAssertFalse(SegundoPaso.codigoCompleto("12345a"))
    }

    func testElRespaldoTomaLaFormaABCDE12345() {
        XCTAssertEqual(SegundoPaso.formaDeRespaldo("abcde23456"), "ABCDE-23456")
        XCTAssertEqual(SegundoPaso.formaDeRespaldo("abcde 23456"), "ABCDE-23456")
        XCTAssertEqual(SegundoPaso.formaDeRespaldo("ABCDE-234567892"), "ABCDE-23456")
        XCTAssertTrue(SegundoPaso.respaldoCompleto("abcde-23456"))
        XCTAssertFalse(SegundoPaso.respaldoCompleto("abcde-2345"))
        // Sin O/0 ni I/1/L, como el servidor.
        XCTAssertEqual(SegundoPaso.formaDeRespaldo("AB0O1ILCDE"), "ABCDE")
    }

    func testQueDecirCuandoFallaElSegundoPaso() {
        XCTAssertTrue(SegundoPaso.fallo(codigoHttp: 401, mensajeDelServidor: "El desafío venció. Vuelve a entrar.", conRespaldo: false, sinSenal: false).volverALaContrasena)
        XCTAssertTrue(SegundoPaso.fallo(codigoHttp: 401, mensajeDelServidor: "Credenciales inválidas", conRespaldo: false, sinSenal: false).volverALaContrasena)
        let malo = SegundoPaso.fallo(codigoHttp: 401, mensajeDelServidor: "Código incorrecto", conRespaldo: false, sinSenal: false)
        XCTAssertFalse(malo.volverALaContrasena)
        XCTAssertTrue(malo.texto.contains("30 segundos"))
        XCTAssertTrue(SegundoPaso.fallo(codigoHttp: 429, mensajeDelServidor: nil, conRespaldo: false, sinSenal: false).texto.contains("un minuto"))
    }

    func testElDesafioVenceALosCincoMinutos() {
        let pedido = Date(timeIntervalSince1970: 1_800_000_000)
        XCTAssertFalse(SegundoPaso.desafioVencido(pedidoEn: pedido, ahora: pedido.addingTimeInterval(299)))
        XCTAssertTrue(SegundoPaso.desafioVencido(pedidoEn: pedido, ahora: pedido.addingTimeInterval(300)))
    }

    func testConDosPasosElLoginTraeElDesafioYNoTumbaElLector() throws {
        let r = try JSONDecoder().decode(RespuestaAcceso.self, from: Data(#"{"requiere2fa":true,"desafio":"d.e.f"}"#.utf8))
        XCTAssertEqual(try r.aResultado(), .pideCodigo(desafio: "d.e.f"))
    }

    func testSinDosPasosTraeLaSesion() throws {
        let json = #"{"accessToken":"t","usuario":{"id":"u1","email":"a@b.mx","nombre":"Ana","rol":"TUTOR","tenantId":"t1","tutorId":null}}"#
        let r = try JSONDecoder().decode(RespuestaAcceso.self, from: Data(json.utf8))
        guard case let .entro(sesion) = try r.aResultado() else { return XCTFail("debía entrar") }
        XCTAssertEqual(sesion.usuarioId, "u1")
    }

    func testUnaCuentaQueDebeActivarLaVerificacionNoEntra() throws {
        let json = #"{"accessToken":"t","usuario":{"id":"u1","email":"a@b.mx","nombre":"Ana","rol":"ADMIN","tenantId":"t1","tutorId":null},"debeActivar2fa":true}"#
        let r = try JSONDecoder().decode(RespuestaAcceso.self, from: Data(json.utf8))
        XCTAssertEqual(try r.aResultado(), .activarEnLaWeb)
    }

    func testSinSesionNiDesafioEsUnError() throws {
        let r = try JSONDecoder().decode(RespuestaAcceso.self, from: Data(#"{"ok":true}"#.utf8))
        XCTAssertThrowsError(try r.aResultado())
    }
}
