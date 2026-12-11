import XCTest
@testable import MiColegio

/// Los avisos y los canales se nombran como en la web y como en Android (`PreferenciasDeComunicacionTest.kt`).
final class PreferenciasDeComunicacionTests: XCTestCase {
    private func pref(origen: String, baja: Bool = false) -> PreferenciaDeAviso {
        PreferenciaDeAviso(tipo: "ENTRADA", canales: ["INAPP"], origen: origen, bajaVoluntaria: baja, permitidos: ["INAPP", "EMAIL"])
    }

    func testComunicadosYMensajesTienenNombreEnEspanol() {
        XCTAssertEqual(Preferencias.nombreDelTipo("COMUNICADO"), "Comunicados de la escuela")
        XCTAssertEqual(Preferencias.nombreDelTipo("MENSAJE"), "Mensajes de los maestros")
    }

    func testUnTipoQueAunNoSeConoceSeEnseniaTalCual() {
        XCTAssertEqual(Preferencias.nombreDelTipo("OTRO_NUEVO"), "OTRO_NUEVO")
    }

    func testDeDondeSaleLaEleccionSeDiceEnHablaDeFamilia() {
        XCTAssertEqual(Preferencias.procedencia(pref(origen: "preferencia")), "Tu elección")
        XCTAssertEqual(Preferencias.procedencia(pref(origen: "omision")), "Como lo dejó el colegio")
        XCTAssertEqual(Preferencias.procedencia(pref(origen: "preferencia", baja: true)), "No te llegará nada de esto")
    }

    func testElCanalDeLaAppSeLlamaEnLaApp() {
        XCTAssertEqual(Preferencias.nombreDelCanal("INAPP"), "En la app")
    }
}
