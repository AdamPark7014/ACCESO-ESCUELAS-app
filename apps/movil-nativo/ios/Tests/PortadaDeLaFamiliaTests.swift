import XCTest
@testable import MiColegio

/// La portada «Hoy» de la familia: los mismos casos que `PortadaDeLaFamiliaTest.kt`.
final class PortadaDeLaFamiliaTests: XCTestCase {
    private let zona = TimeZone(identifier: "America/Mexico_City")!
    // Martes 8 de diciembre de 2026.
    private let martes = MomentoEscolar(anio: 2026, mes: 12, dia: 8, hora: 0, minuto: 0)

    private func t(_ id: String, _ grupo: GrupoTarea, _ vence: String?, seAcepta: Bool = true) -> TareaQueSigue {
        TareaQueSigue(tareaId: id, titulo: "Tarea \(id)", curso: "Ciencias", venceEn: vence, grupo: grupo, seAcepta: seAcepta,
                      aceptaHasta: nil, devuelta: false, tipoEntrega: "ARCHIVO", enPapel: false, esCuestionario: false,
                      minutosCuestionario: nil, intentosUsados: 0, restantes: nil, observacion: nil)
    }

    private func clases(_ p: [TareaQueSigue], promedios: [Double?] = []) -> ClasesDelAlumno {
        ClasesDelAlumno(pendientes: p, recientes: [], periodo: "Bimestre 2",
                        promedios: promedios.enumerated().map { PromedioMateria(cursoId: "c\($0.offset)", curso: "M\($0.offset)", total: $0.element) })
    }

    private func hijo(_ id: String, _ nombre: String) -> HijoConSuDia {
        HijoConSuDia(alumnoId: id, nombre: nombre, grupo: "3o A", nivel: "PRIMARIA", marcajes: [], cierre: "08:00")
    }

    func testElPromedioEsLaMediaConUnDecimal() {
        XCTAssertEqual(PortadaDeLaFamilia.promedio(clases([], promedios: [90, nil, 85, 85]))!, 86.7, accuracy: 0.0001)
        XCTAssertNil(PortadaDeLaFamilia.promedio(clases([], promedios: [nil])))
        XCTAssertNil(PortadaDeLaFamilia.promedio(nil))
        XCTAssertEqual(PortadaDeLaFamilia.numero(86.7), "86.7")
        XCTAssertEqual(PortadaDeLaFamilia.numero(90), "90")
    }

    func testPorEntregarNoCuentaLoCerradoNiSinFecha() {
        let c = clases([
            t("1", .vencida, "2026-12-04T05:59:00Z", seAcepta: false),
            t("2", .vencida, "2026-12-07T05:59:00Z"),
            t("3", .hoy, "2026-12-09T05:59:00Z"),
            t("4", .sinFecha, nil),
        ])
        XCTAssertEqual(PortadaDeLaFamilia.porEntregar(c)!.map { $0.tareaId }, ["2", "3"])
        XCTAssertNil(PortadaDeLaFamilia.porEntregar(nil))
    }

    func testElPlazoSeLeeEnLaZonaDelColegio() {
        // 05:59 UTC del jueves 10 = 23:59 del miércoles 9 en Ciudad de México.
        XCTAssertEqual(PortadaDeLaFamilia.diaEnZona("2026-12-10T05:59:00Z", zona: zona)?.iso, "2026-12-09")
        XCTAssertEqual(PortadaDeLaFamilia.diaEnZona("2026-12-10T05:59:00.000Z", zona: zona)?.iso, "2026-12-09")
        XCTAssertEqual(PortadaDeLaFamilia.diaEnZona("2026-12-10", zona: zona)?.iso, "2026-12-10")
        XCTAssertNil(PortadaDeLaFamilia.diaEnZona("mañana", zona: zona))
    }

    func testLoSiguienteDiceElDiaYLaTarea() {
        let s = PortadaDeLaFamilia.loSiguiente(clases([t("9", .pronto, "2026-12-11T05:59:00Z")]), hoy: martes, zona: zona)
        XCTAssertEqual(s?.cuando, "Jueves")
        XCTAssertEqual(s?.que, "Tarea 9 · Ciencias")
        XCTAssertEqual(PortadaDeLaFamilia.loSiguiente(clases([t("2", .vencida, "2026-12-07T05:59:00Z")]), hoy: martes, zona: zona)?.cuando, "Atrasada")
        XCTAssertNil(PortadaDeLaFamilia.loSiguiente(clases([]), hoy: martes, zona: zona))
        XCTAssertEqual(PortadaDeLaFamilia.cuandoEs(martes, hoy: martes), "Hoy")
        XCTAssertEqual(PortadaDeLaFamilia.cuandoEs(martes.masDias(1), hoy: martes), "Mañana")
        XCTAssertEqual(PortadaDeLaFamilia.cuandoEs(martes.masDias(7), hoy: martes), "Martes 15")
        XCTAssertEqual(PortadaDeLaFamilia.tituloSinMateria("Ciencias: actividad 1", curso: "Ciencias"), "Actividad 1")
    }

    func testElTotalDeEntregasNoInventaCeros() {
        let hijos = [hijo("a", "Mateo Flores"), hijo("b", "Valeria Flores")]
        XCTAssertNil(PortadaDeLaFamilia.totalPorEntregar(hijos, nil))
        XCTAssertNil(PortadaDeLaFamilia.totalPorEntregar(hijos, ["a": ResumenDelHijo(clases: nil, acumulado: nil)]))
        let r = [
            "a": ResumenDelHijo(clases: clases([t("1", .hoy, "2026-12-09T05:59:00Z")]), acumulado: nil),
            "b": ResumenDelHijo(clases: clases([t("2", .pronto, "2026-12-08T05:59:00Z"), t("3", .pronto, nil)]), acumulado: nil),
        ]
        XCTAssertEqual(PortadaDeLaFamilia.totalPorEntregar(hijos, r), 3)
        XCTAssertEqual(PortadaDeLaFamilia.entregables(hijos, r, zona: zona).map { $0.hijo }, ["Valeria", "Mateo", "Valeria"])
    }

    func testLaPastillaSoloHablaDelTorniquete() {
        XCTAssertNil(PortadaDeLaFamilia.pastilla(.finDeSemana))
        XCTAssertEqual(PortadaDeLaFamilia.pastilla(.esperando(cierraALas: "8:00 a.m."))?.texto, "Aún no entra")
        XCTAssertEqual(PortadaDeLaFamilia.pastilla(.sinEntrada)?.tono, .denegado)
        let entro = PortadaDeLaFamilia.pastilla(.entro(hora: "7:42 a.m.", puntualidad: .puntual, horaObservada: true, salida: nil))
        XCTAssertEqual(entro?.texto, "Entró 7:42 a.m.")
        XCTAssertEqual(entro?.tono, .permitido)
        // A mano no se imprime la hora: nadie la observó.
        let aMano = PortadaDeLaFamilia.pastilla(.entro(hora: "10:35 a.m.", puntualidad: .sinJuzgar, horaObservada: false, salida: nil))
        XCTAssertEqual(aMano?.texto, "Entró")
        XCTAssertEqual(aMano?.tono, .neutro)
    }

    func testLaDeudaDiceCuantoYCuantosVencidos() {
        func cargo(_ id: String, _ vence: String, _ total: Int64, _ vencido: Bool) -> CargoPorPagar {
            CargoPorPagar(id: id, descripcion: "Colegiatura \(id)", venceEn: vence, moneda: "MXN", baseCentavos: total,
                          descuentoCentavos: 0, recargoCentavos: 0, totalCentavos: total, vencido: vencido)
        }
        let cuenta = CuentaDeLaFamilia(
            hijos: [HijoConCuenta(alumnoId: "a", nombre: "Mateo Flores", grupo: "3o A",
                                  pendientes: [cargo("dic", "2026-12-05", 488_000, true), cargo("ene", "2027-01-05", 488_000, false)], pagados: [])],
            totalHoyCentavos: 976_000, vencidoCentavos: 488_000, mediosEnLinea: []
        )
        let d = PortadaDeLaFamilia.deuda(cuenta)!
        XCTAssertEqual(d.vencidos, 1)
        XCTAssertEqual(d.masViejo?.id, "dic")
        XCTAssertEqual(d.hijoDelMasViejo, "Mateo")
        XCTAssertEqual(PortadaDeLaFamilia.pesosCortos(d.totalCentavos), "$9,760")
        XCTAssertEqual(PortadaDeLaFamilia.textoDeuda(d), "por pagar · 1 vencido")
        XCTAssertNil(PortadaDeLaFamilia.deuda(nil))
    }

    func testMientrasNoEntraDiceAQueHoraEsSuEntrada() {
        XCTAssertEqual(PortadaDeLaFamilia.lineaDeEntrada(.esperando(cierraALas: "8:00 a.m.")), "Su entrada es a las 8:00 a.m.")
        XCTAssertNil(PortadaDeLaFamilia.lineaDeEntrada(.esperando(cierraALas: nil)))
        XCTAssertNil(PortadaDeLaFamilia.lineaDeEntrada(.sinEntrada))
    }
}
