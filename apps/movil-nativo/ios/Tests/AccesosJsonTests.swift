import XCTest
@testable import MiColegio

/// Lo que manda el servidor en las rutas de avisos, justificantes y privacidad (`portal-familia.controller.ts`,
/// `justificantes.controller.ts`, `notificaciones.controller.ts`, `privacidad.controller.ts`), con los campos de más que
/// trae de verdad, y lo que la app saca de ahí. Los mismos casos que `AccesosJsonTest.kt`.
final class AccesosJsonTests: XCTestCase {

    private func lista<T: Decodable>(_ json: String, _ tipo: T.Type) throws -> [T] {
        try JSONDecoder().decode([T].self, from: Data(json.utf8))
    }

    private func uno<T: Decodable>(_ json: String, _ tipo: T.Type) throws -> T {
        try JSONDecoder().decode(T.self, from: Data(json.utf8))
    }

    /// El JSON que se manda, como diccionario: el orden de las llaves no es parte del contrato.
    private func comoDiccionario<T: Encodable>(_ valor: T) throws -> NSDictionary {
        let datos = try JSONEncoder().encode(valor)
        return try JSONSerialization.jsonObject(with: datos) as! NSDictionary
    }

    func testUnaNotificacionDeEntradaConTodosSusCampos() throws {
        let n = try lista(
            """
            [{"id":"n1","tutorId":"t1","canal":"INAPP","tipo":"ENTRADA","titulo":"Entrada al plantel",
              "cuerpo":"Tu hijo/a Mateo registró un acceso a las 7:42 a. m.","leidaEn":null,"enviadaEn":null,"error":null,
              "creadoEn":"2026-12-11T13:42:00.000Z","estado":"ENVIADO","intentos":1,"proximoIntentoEn":null,
              "claveUnica":"x","alumnoId":"a1","comunicadoId":null,"conversacionId":null,"destino":null}]
            """,
            NotificacionDto.self
        )[0].aDominio()
        XCTAssertEqual(n.tipo, "ENTRADA")
        XCTAssertEqual(n.alumnoId, "a1")
        XCTAssertNil(n.leidaEn)
        XCTAssertEqual(n.creadoEn, "2026-12-11T13:42:00.000Z")
    }

    func testUnaNotificacionConDestinoDeOtroProductoNoTumbaElLector() throws {
        let n = try lista(
            """
            [{"id":"n2","tipo":"TAREA","titulo":"t","cuerpo":"c","creadoEn":"2026-12-11T13:42:00.000Z",
              "leidaEn":"2026-12-11T14:00:00.000Z","alumnoId":null,"destino":{"tipo":"TAREA","cursoId":"c1"}}]
            """,
            NotificacionDto.self
        )[0].aDominio()
        XCTAssertEqual(n.tipo, "TAREA")
        XCTAssertNotNil(n.leidaEn)
    }

    func testLosHijosTraenElVinculoDeEsteTutor() throws {
        let h = try lista(
            """
            [{"id":"a1","nivel":"PRIMARIA","activo":true,"persona":{"id":"p1","nombre":"Mateo Pérez","hctPersonId":"h"},
              "grupo":{"id":"g1","nombre":"3A"},"tutores":[{"parentesco":"madre","puedeConsentir":true}],"credencialAlterna":false}]
            """,
            HijoDto.self
        )[0]
        XCTAssertEqual(h.tutores?.first?.puedeConsentir, true)
        XCTAssertEqual(h.tutores?.first?.parentesco, "madre")
    }

    func testUnServidorViejoSinTutoresNoHacePasarPorFirmanteAQuienNoSeSabe() throws {
        let h = try lista(
            #"[{"id":"a1","nivel":"PRIMARIA","activo":true,"persona":{"id":"p1","nombre":"Mateo"}}]"#,
            HijoDto.self
        )[0]
        XCTAssertTrue(h.tutores?.isEmpty ?? true)
        XCTAssertFalse(h.tutores?.first?.puedeConsentir ?? false)
    }

    func testLosConsentimientosSeLeenYSeEvaluanContraElAvisoVigente() throws {
        let permisos = try lista(
            """
            [{"id":"c1","tenantId":"t","alumnoId":"a1","tutorId":"tu","avisoId":"av","avisoHash":"hash1",
              "proposito":"FACIAL_BIOMETRICO","estado":"OTORGADO","medio":"PORTAL_TUTOR",
              "otorgadoEn":"2026-12-01T10:00:00.000Z","revocadoEn":null,
              "alumno":{"id":"a1","persona":{"nombre":"Mateo"}},"aviso":{"version":"2","hash":"hash1"}}]
            """,
            ConsentimientoDto.self
        ).map { $0.aDominio() }
        XCTAssertEqual(
            Privacidad.estadoDelRostro(alumnoId: "a1", puedeConsentir: true, permisos: permisos, avisoVigenteHash: "hash1"),
            .autorizado
        )
        XCTAssertEqual(
            Privacidad.estadoDelRostro(alumnoId: "a1", puedeConsentir: true, permisos: permisos, avisoVigenteHash: "hash2"),
            .versionAnterior
        )
    }

    func testElAvisoDePrivacidadVigente() throws {
        let a = try uno(
            #"{"version":"3","hash":"abc","cuerpo":"Texto del aviso","publicadoEn":"2026-11-01T00:00:00.000Z"}"#,
            AvisoDePrivacidadDto.self
        ).aDominio()
        XCTAssertEqual(a.version, "3")
        XCTAssertEqual(a.hash, "abc")
        XCTAssertEqual(a.cuerpo, "Texto del aviso")
    }

    func testUnJustificantePendienteSinComprobante() throws {
        let j = try lista(
            """
            [{"id":"j1","alumnoId":"a1","alumno":"Mateo Pérez","desde":"2026-12-11","hasta":"2026-12-12","dias":2,
              "motivo":"Enfermedad","categoria":"ENFERMEDAD","notaReservada":"Gripa","registradoPorId":"u1","tutorId":"tu",
              "tutor":"Ana","creadoEn":"2026-12-11T12:00:00.000Z","estado":"PENDIENTE","revisadoEn":null,
              "revisadoPor":null,"motivoRechazo":null,"comprobante":null}]
            """,
            JustificanteDto.self
        )[0].aDominio()
        XCTAssertEqual(j.estado, "PENDIENTE")
        XCTAssertEqual(j.categoria, "ENFERMEDAD")
        XCTAssertEqual(j.dias, 2)
        XCTAssertFalse(j.tieneComprobante)
        XCTAssertTrue(Ausencias.puedeQuitar(j, usuarioId: "u1"))
        XCTAssertFalse(Ausencias.puedeQuitar(j, usuarioId: "otro"), "solo quien lo registró")
    }

    func testUnJustificanteRechazadoTraeSuRazonYElComprobante() throws {
        let j = try lista(
            """
            [{"id":"j2","alumnoId":"a1","desde":"2026-12-01","hasta":"2026-12-01","dias":1,"motivo":"Otro motivo",
              "categoria":"OTRO","registradoPorId":"u1","creadoEn":"2026-12-01T12:00:00.000Z","estado":"RECHAZADO",
              "motivoRechazo":"La nota no se lee.","comprobante":{"nombre":"nota.pdf","tipo":"application/pdf","bytes":2048,"version":"v1"}}]
            """,
            JustificanteDto.self
        )[0].aDominio()
        XCTAssertEqual(j.estado, "RECHAZADO")
        XCTAssertEqual(j.motivoRechazo, "La nota no se lee.")
        XCTAssertTrue(j.tieneComprobante)
        XCTAssertEqual(j.comprobante?.nombre, "nota.pdf")
        XCTAssertTrue(Ausencias.puedeQuitar(j, usuarioId: "u1"), "uno rechazado se puede quitar")
        XCTAssertEqual(Ausencias.estadoLegible(j), "Rechazado")
    }

    func testUnoAprobadoNoSePuedeQuitarYUnServidorViejoSinEstadoSeLeeComoPendiente() throws {
        let aprobado = try lista(
            #"[{"id":"j3","alumnoId":"a1","desde":"2026-12-01","hasta":"2026-12-01","registradoPorId":"u1","estado":"APROBADO"}]"#,
            JustificanteDto.self
        )[0].aDominio()
        XCTAssertFalse(Ausencias.puedeQuitar(aprobado, usuarioId: "u1"))
        XCTAssertTrue(Ausencias.justificaLaFalta(aprobado))
        let sinEstado = try lista(
            #"[{"id":"j4","alumnoId":"a1","desde":"2026-12-01","hasta":"2026-12-01"}]"#,
            JustificanteDto.self
        )[0].aDominio()
        XCTAssertEqual(sinEstado.estado, "PENDIENTE")
        XCTAssertEqual(sinEstado.categoria, "OTRO")
        XCTAssertFalse(Ausencias.justificaLaFalta(sinEstado))
    }

    func testLasPreferenciasDeCanal() throws {
        let p = try lista(
            """
            [{"tipo":"ENTRADA","canales":["INAPP","PUSH"],"origen":"preferencia","bajaVoluntaria":false,
              "permitidos":["INAPP","WHATSAPP","SMS","CORREO","PUSH"]},
             {"tipo":"COBRO","canales":[],"origen":"preferencia","bajaVoluntaria":true,"permitidos":["INAPP","CORREO"]}]
            """,
            PreferenciaDeAvisoDto.self
        ).map { $0.aDominio() }
        XCTAssertEqual(p[0].canales, ["INAPP", "PUSH"])
        XCTAssertTrue(p[1].bajaVoluntaria)
        // Apagar y encender respeta el orden del catálogo del plantel.
        XCTAssertEqual(Preferencias.alternar(p[0], canal: "SMS", encendido: true), ["INAPP", "SMS", "PUSH"])
        XCTAssertEqual(Preferencias.alternar(p[0], canal: "INAPP", encendido: false), ["PUSH"])
    }

    func testLoQueSeManda() throws {
        XCTAssertEqual(
            try comoDiccionario(PeticionConsentimiento(alumnoId: "a1", proposito: "FACIAL_BIOMETRICO")),
            ["alumnoId": "a1", "proposito": "FACIAL_BIOMETRICO"] as NSDictionary
        )
        // Sin nota, la llave ni viaja.
        XCTAssertEqual(
            try comoDiccionario(PeticionJustificante(alumnoId: "a1", desde: "2026-12-11", hasta: "2026-12-12", categoria: "ENFERMEDAD")),
            ["alumnoId": "a1", "desde": "2026-12-11", "hasta": "2026-12-12", "categoria": "ENFERMEDAD"] as NSDictionary
        )
        XCTAssertEqual(
            try comoDiccionario(PeticionJustificante(
                alumnoId: "a1", desde: "2026-12-11", hasta: "2026-12-11", categoria: "OTRO", notaReservada: "Viaje"
            )),
            ["alumnoId": "a1", "desde": "2026-12-11", "hasta": "2026-12-11", "categoria": "OTRO", "notaReservada": "Viaje"] as NSDictionary
        )
        XCTAssertEqual(try comoDiccionario(PeticionPreferencia(canales: [])), ["canales": [String]()] as NSDictionary)
        XCTAssertEqual(try comoDiccionario(CuerpoVacio()), NSDictionary())
    }

    func testLasEtiquetasDeLaBandejaUsanLosHijosDeLaSesion() throws {
        let hijos = [HijoConSuDia(alumnoId: "a1", nombre: "Mateo Pérez", grupo: "3A", nivel: "PRIMARIA", marcajes: [], cierre: nil)]
        let n = try lista(
            #"[{"id":"n1","tipo":"ENTRADA","creadoEn":"2026-12-11T13:42:00.000Z","alumnoId":"a1"}]"#,
            NotificacionDto.self
        ).map { $0.aDominio() }
        XCTAssertEqual(Avisos.etiquetar(n, hijos: hijos)[0].hijo, "Mateo")
    }

    func testLaRespuestaDelPaseAManoConTodosSusCamposYLaPeticionQueSale() throws {
        let r = try uno(
            """
            {"fecha":"2026-12-11","zona":"America/Mexico_City","sentido":"ENTRADA","origen":"MANUAL","motivo":"El lector no lo registró",
             "registradoPor":{"id":"u1","email":"d@x.mx"},"ocurrioEn":"2026-12-11T19:42:00.000Z","horaEsConvencion":true,
             "creados":1,"marcajes":[{"id":"m1","alumnoId":"a1","alumno":"Ana"}],"familiasAvisadas":2,
             "yaTenianPaso":[{"alumnoId":"a2","alumno":"Beto","origen":"TORNIQUETE","ocurrioEn":"2026-12-11T13:42:00.000Z"}],
             "bajasOmitidas":[],"advertencia":"x"}
            """,
            ResultadoPaseManualDto.self
        )
        XCTAssertEqual(r.creados, 1)
        XCTAssertEqual(r.familiasAvisadas, 2)
        XCTAssertEqual(r.yaTenianPaso?.compactMap { $0.alumnoId }, ["a2"])
        // Un servidor sin el campo nuevo no tumba la app: se lee como «no se avisó».
        XCTAssertNil(try uno(#"{"creados":1}"#, ResultadoPaseManualDto.self).familiasAvisadas)
        XCTAssertEqual(
            try comoDiccionario(PeticionPaseManual(alumnoIds: ["a1"], motivo: "lector")),
            ["alumnoIds": ["a1"], "motivo": "lector"] as NSDictionary
        )
    }
}
