import XCTest
@testable import MiColegio

/// El comprobante opcional: solo fotos y PDF, hasta 25 MB. El servidor decide; aquí se evita subir en balde.
/// Los mismos casos que `ComprobantesTest.kt`.
final class ComprobantesTests: XCTestCase {

    private let mb: Int64 = 1024 * 1024

    func testUnaFotoOUnPdfRazonablesSirven() {
        XCTAssertNil(Comprobantes.revisar(nombre: "nota.jpg", tipo: "image/jpeg", bytes: 2 * mb))
        XCTAssertNil(Comprobantes.revisar(nombre: "receta.pdf", tipo: "application/pdf", bytes: 300 * 1024))
        XCTAssertNil(Comprobantes.revisar(nombre: "foto.heic", tipo: "image/heic", bytes: 25 * mb))
    }

    func testVacioODeMasDe25MBNoSirve() {
        XCTAssertEqual(Comprobantes.revisar(nombre: "a.pdf", tipo: "application/pdf", bytes: 0), "Ese archivo está vacío.")
        XCTAssertNotNil(Comprobantes.revisar(nombre: "gigante.pdf", tipo: "application/pdf", bytes: 25 * mb + 1))
        XCTAssertNil(Comprobantes.revisar(nombre: "justo.pdf", tipo: "application/pdf", bytes: 25 * mb))
    }

    func testLoQueNoEsFotoNiPdfNoSirve() {
        XCTAssertEqual(
            Comprobantes.revisar(nombre: "a.docx", tipo: "application/vnd.openxmlformats", bytes: 1000),
            "Solo se aceptan fotos y PDF."
        )
        XCTAssertNotNil(Comprobantes.revisar(nombre: "a.mp4", tipo: "video/mp4", bytes: 1000))
    }

    func testElTipoDelSistemaMandaSalvoQueNoDigaNada() {
        XCTAssertEqual(Comprobantes.tipoDeContenido(nombre: "x.bin", tipoDelSistema: "image/png"), "image/png")
        XCTAssertEqual(Comprobantes.tipoDeContenido(nombre: "receta.PDF", tipoDelSistema: nil), "application/pdf")
        XCTAssertEqual(Comprobantes.tipoDeContenido(nombre: "foto.jpeg", tipoDelSistema: "application/octet-stream"), "image/jpeg")
        XCTAssertEqual(Comprobantes.tipoDeContenido(nombre: "raro", tipoDelSistema: nil), "application/octet-stream")
    }

    func testElNombreSaleSinRutaYConRespaldo() {
        XCTAssertEqual(Comprobantes.nombreLimpio(" /storage/emulated/0/nota.pdf ", tipo: "application/pdf"), "nota.pdf")
        XCTAssertEqual(Comprobantes.nombreLimpio(nil, tipo: "application/pdf"), "comprobante.pdf")
        XCTAssertEqual(Comprobantes.nombreLimpio("", tipo: "image/jpeg"), "comprobante.jpg")
    }

    func testElTamanoSeLeeFacil() {
        XCTAssertEqual(Comprobantes.tamanoLegible(340 * 1024), "340 KB")
        XCTAssertEqual(Comprobantes.tamanoLegible(Int64(1.5 * Double(mb))), "1.5 MB")
        XCTAssertEqual(Comprobantes.tamanoLegible(900), "900 B")
    }
}
