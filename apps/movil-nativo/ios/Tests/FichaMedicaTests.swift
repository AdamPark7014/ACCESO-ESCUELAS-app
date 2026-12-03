import XCTest
@testable import MiColegio

/// La ficha médica en iOS: los mismos casos que `FichaMedicaTest.kt`.
final class FichaMedicaTests: XCTestCase {
    private let vacia = FichaDelHijo(
        alumnoId: "a1", tipoSangre: nil, alergias: [], padecimientos: "", medicamentos: [], indicaciones: "",
        contactos: [], seguroAseguradora: nil, seguroPoliza: nil, medicoNombre: nil, medicoTelefono: nil, actualizadaEn: nil
    )

    private func con(alergias: [AlergiaDelHijo] = [], padecimientos: String = "", indicaciones: String = "") -> FichaDelHijo {
        FichaDelHijo(
            alumnoId: "a1", tipoSangre: nil, alergias: alergias, padecimientos: padecimientos, medicamentos: [],
            indicaciones: indicaciones, contactos: [], seguroAseguradora: nil, seguroPoliza: nil, medicoNombre: nil,
            medicoTelefono: nil, actualizadaEn: nil
        )
    }

    func testLaAlertaNombraSoloLasAlergiasGraves() {
        let f = con(alergias: [
            AlergiaDelHijo(sustancia: "Penicilina", reaccion: "", gravedad: "GRAVE"),
            AlergiaDelHijo(sustancia: "Polvo", reaccion: "", gravedad: "LEVE"),
            AlergiaDelHijo(sustancia: "Nuez", reaccion: "", gravedad: "GRAVE"),
        ], padecimientos: "Asma")
        XCTAssertEqual(FichaMedica.fraseDeAlerta(f), "Alergias graves a Penicilina y Nuez y tiene un padecimiento.")
        XCTAssertNil(FichaMedica.fraseDeAlerta(con(alergias: [AlergiaDelHijo(sustancia: "Polvo", reaccion: "", gravedad: "LEVE")])))
        XCTAssertEqual(FichaMedica.fraseDeAlerta(con(padecimientos: "Epilepsia")), "Tiene un padecimiento.")
    }

    func testElTelefonoSeLeeComoSeMarca() {
        XCTAssertEqual(FichaMedica.telefonoLegible("2221234567"), "222 123 4567")
        XCTAssertEqual(FichaMedica.telefonoLegible("522221234567"), "+52 222 123 4567")
    }

    func testSinNadaEscritoEstaVacia() {
        XCTAssertTrue(FichaMedica.estaVacia(vacia))
        XCTAssertFalse(FichaMedica.estaVacia(con(indicaciones: "Llamar a la mamá")))
    }
}
