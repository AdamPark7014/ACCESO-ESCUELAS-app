import XCTest
@testable import MiColegio

/// El contrato con la API de mensajes y comunicados: el JSON de ejemplo se decodifica con los
/// DTO y pasa al dominio. Son las formas que devuelven `ConversacionesService` y
/// `ComunicadosService`; lo que se prueba es que un campo ausente o `null` no tumba la pantalla
/// y que cada nombre del JSON llega a donde debe.
final class MensajesJsonTests: XCTestCase {

    private func decodificar<T: Decodable>(_ tipo: T.Type, _ json: String) throws -> T {
        try JSONDecoder().decode(tipo, from: Data(json.utf8))
    }

    // MARK: Lista de conversaciones

    func testLaListaDeConversacionesPasaAlDominio() throws {
        let json = """
        {
          "totalNoLeidos": 3, "total": 2, "pagina": 1, "porPagina": 50,
          "items": [
            { "id": "c1",
              "contraparte": { "id": "u1", "nombre": "Madre de Ana", "detalle": "Madre de Ana López" },
              "ultimo": { "extracto": "Gracias", "creadoEn": "2026-12-05T18:00:00.000Z", "mio": false },
              "noLeidos": 2 },
            { "id": "c2",
              "contraparte": { "id": "u2", "nombre": "Pedro Núñez", "detalle": null },
              "ultimo": { "extracto": "Nos vemos", "creadoEn": "2026-12-04T18:00:00.000Z", "mio": true, "visto": true },
              "noLeidos": 0 },
            { "id": "c3",
              "contraparte": { "id": "u3", "nombre": "Sin mensajes" },
              "ultimo": null }
          ]
        }
        """
        let p = try decodificar(PaginaDeConversacionesDto.self, json).aDominio()
        XCTAssertEqual(p.totalNoLeidos, 3)
        XCTAssertEqual(p.total, 2)
        XCTAssertFalse(p.hayMas)
        XCTAssertEqual(p.items.map { $0.id }, ["c1", "c2", "c3"])
        XCTAssertEqual(p.items[0].contraparte.detalle, "Madre de Ana López")
        XCTAssertEqual(p.items[0].noLeidos, 2)
        // `visto` ausente = todavía no.
        XCTAssertEqual(p.items[0].ultimo?.visto, false)
        XCTAssertEqual(p.items[0].ultimo?.mio, false)
        // `detalle: null` = línea vacía, no «nil» en pantalla.
        XCTAssertEqual(p.items[1].contraparte.detalle, "")
        XCTAssertEqual(p.items[1].ultimo?.visto, true)
        // `ultimo: null` y `noLeidos` ausente.
        XCTAssertNil(p.items[2].ultimo)
        XCTAssertEqual(p.items[2].noLeidos, 0)
    }

    func testUnaListaSinCamposNoTumbaLaRespuesta() throws {
        let p = try decodificar(PaginaDeConversacionesDto.self, "{}").aDominio()
        XCTAssertEqual(p.items.count, 0)
        XCTAssertEqual(p.totalNoLeidos, 0)
        XCTAssertEqual(p.pagina, 1)
        XCTAssertEqual(p.porPagina, 50)
        XCTAssertFalse(p.hayMas)
    }

    func testElResumenYLosContactos() throws {
        XCTAssertEqual(try decodificar(ResumenDeMensajesDto.self, "{\"noLeidos\": 7}").noLeidos, 7)
        let json = """
        { "contactos": [
            { "id": "u1", "nombre": "Mtra. Laura Gómez", "detalle": "Maestra de Ana", "conversacionId": "c1" },
            { "id": "u2", "nombre": "Pedro Núñez", "detalle": "Padre de Luis", "conversacionId": null }
          ],
          "sinCuenta": 2 }
        """
        let c = try decodificar(ContactosDto.self, json).aDominio()
        XCTAssertEqual(c.contactos.map { $0.id }, ["u1", "u2"])
        XCTAssertEqual(c.contactos[0].conversacionId, "c1")
        XCTAssertNil(c.contactos[1].conversacionId)
        XCTAssertEqual(c.sinCuenta, 2)
    }

    // MARK: Una conversación

    func testUnaConversacionAbiertaConSusMensajes() throws {
        let json = """
        {
          "conversacion": {
            "id": "c1",
            "contraparte": { "id": "u1", "nombre": "Madre de Ana", "detalle": "Madre de Ana López" },
            "puedeEscribir": true, "motivoBloqueo": null,
            "avisoEscuela": "La escuela conserva esta conversación."
          },
          "mensajes": [
            { "id": "m1", "mio": false, "cuerpo": "Hola", "creadoEn": "2026-12-05T17:00:00.000Z", "leidoEn": null },
            { "id": "m2", "mio": true, "cuerpo": "Buenas", "creadoEn": "2026-12-05T17:05:00.000Z", "leidoEn": "2026-12-05T17:10:00.000Z" }
          ],
          "hayMas": true
        }
        """
        let p = try decodificar(PaginaDeMensajesDto.self, json).aDominio()
        XCTAssertEqual(p.conversacion.id, "c1")
        XCTAssertTrue(p.conversacion.puedeEscribir)
        XCTAssertNil(p.conversacion.motivoBloqueo)
        XCTAssertEqual(p.conversacion.avisoEscuela, "La escuela conserva esta conversación.")
        XCTAssertTrue(p.hayMas)
        XCTAssertEqual(p.mensajes.map { $0.servidorId }, ["m1", "m2"])
        // Un mensaje del servidor nace confirmado y con la clave de su id.
        XCTAssertEqual(p.mensajes[0].clave, "m1")
        XCTAssertEqual(p.mensajes[0].envio, .enviado)
        XCTAssertNil(p.mensajes[0].clienteId)
        XCTAssertNil(p.mensajes[0].leidoEn)
        XCTAssertEqual(Mensajeria.palomitas(p.mensajes[1]), .visto)
    }

    func testUnaConversacionSinEscrituraTraeSuMotivoOElDeRespaldo() throws {
        let conMotivo = """
        { "conversacion": { "id": "c1", "contraparte": { "id": "u1", "nombre": "Ana" },
          "puedeEscribir": false, "motivoBloqueo": "Ya no eres maestro de Ana." }, "mensajes": [] }
        """
        let a = try decodificar(PaginaDeMensajesDto.self, conMotivo).aDominio()
        XCTAssertFalse(a.conversacion.puedeEscribir)
        XCTAssertEqual(a.conversacion.motivoBloqueo, "Ya no eres maestro de Ana.")
        XCTAssertFalse(a.hayMas)
        // Sin `avisoEscuela` el aviso de la escuela no desaparece.
        XCTAssertEqual(a.conversacion.avisoEscuela, Mensajeria.avisoDeLaEscuela)

        let sinMotivo = """
        { "conversacion": { "id": "c1", "contraparte": { "id": "u1", "nombre": "Ana" },
          "puedeEscribir": false, "motivoBloqueo": null }, "mensajes": [] }
        """
        let b = try decodificar(PaginaDeMensajesDto.self, sinMotivo).aDominio()
        XCTAssertEqual(b.conversacion.motivoBloqueo, Mensajeria.motivoDeBloqueoPorOmision)
    }

    func testIniciarDevuelveLaConversacionYElPrimerMensaje() throws {
        let json = """
        { "conversacionId": "c9",
          "mensaje": { "id": "m1", "mio": true, "cuerpo": "Hola", "creadoEn": "2026-12-05T18:00:00.000Z", "leidoEn": null } }
        """
        let r = try decodificar(RespuestaDeIniciarDto.self, json)
        XCTAssertEqual(r.conversacionId, "c9")
        XCTAssertEqual(r.mensaje.aDominio().servidorId, "m1")
        XCTAssertTrue(r.mensaje.aDominio().mio)
    }

    func testElReporteDiceSiYaEstabaReportada() throws {
        XCTAssertEqual(try decodificar(RespuestaDeReporteDto.self, "{\"yaReportada\": true}").yaReportada, true)
        XCTAssertNil(try decodificar(RespuestaDeReporteDto.self, "{}").yaReportada)
    }

    // MARK: Lo que se manda

    func testLasPeticionesLlevanLosNombresDelServidor() throws {
        func claves<T: Encodable>(_ valor: T) throws -> [String: String] {
            let datos = try JSONEncoder().encode(valor)
            return try XCTUnwrap(JSONSerialization.jsonObject(with: datos) as? [String: String])
        }
        XCTAssertEqual(
            try claves(PeticionDeMensaje(cuerpo: "Hola", clienteId: "uuid-1")),
            ["cuerpo": "Hola", "clienteId": "uuid-1"]
        )
        XCTAssertEqual(
            try claves(PeticionDeIniciar(contraparteId: "u1", cuerpo: "Hola", clienteId: "uuid-1")),
            ["contraparteId": "u1", "cuerpo": "Hola", "clienteId": "uuid-1"]
        )
        XCTAssertEqual(try claves(PeticionDeReporte(descripcion: "Insultos")), ["descripcion": "Insultos"])
    }

    // MARK: Comunicados

    func testLaBandejaDeComunicadosPasaAlDominio() throws {
        let json = """
        {
          "total": 2, "sinLeer": 1, "pagina": 1, "porPagina": 30,
          "items": [
            { "id": "k1", "titulo": "Junta de padres", "extracto": "El viernes a las 8",
              "autor": { "nombre": "Ana Pérez", "etiquetaRol": "Dirección" },
              "creadoEn": "2026-12-05T18:00:00.000Z", "pideConfirmacion": true,
              "leidoEn": null, "enteradoEn": null, "adjuntos": 2 },
            { "id": "k2", "titulo": "Vacaciones",
              "autor": { "nombre": "Luis", "etiquetaRol": null },
              "creadoEn": "2026-12-01T18:00:00.000Z",
              "leidoEn": "2026-12-02T10:00:00.000Z" }
          ]
        }
        """
        let p = try decodificar(PaginaDeComunicadosDto.self, json).aDominio()
        XCTAssertEqual(p.sinLeer, 1)
        XCTAssertEqual(p.total, 2)
        XCTAssertFalse(p.hayMas)
        XCTAssertEqual(p.items[0].id, "k1")
        XCTAssertTrue(p.items[0].pideConfirmacion)
        XCTAssertNil(p.items[0].leidoEn)
        // En la lista los adjuntos son un número.
        XCTAssertEqual(p.items[0].adjuntos, 2)
        XCTAssertEqual(Comunicados.estado(p.items[0]), .sinLeer)
        // Campos ausentes: extracto vacío, rol vacío, no pide confirmación, sin adjuntos.
        XCTAssertEqual(p.items[1].extracto, "")
        XCTAssertEqual(p.items[1].autor.etiquetaRol, "")
        XCTAssertFalse(p.items[1].pideConfirmacion)
        XCTAssertEqual(p.items[1].adjuntos, 0)
        XCTAssertEqual(Comunicados.estado(p.items[1]), .leido)
    }

    func testElDetalleDeUnComunicadoLlevaSusArchivos() throws {
        let json = """
        {
          "id": "k1", "titulo": "Junta de padres", "cuerpo": "El viernes a las 8 en el patio.",
          "autor": { "nombre": "Ana Pérez", "etiquetaRol": "Dirección" },
          "creadoEn": "2026-12-05T18:00:00.000Z", "pideConfirmacion": true,
          "destinos": ["3.º A", "Primaria"],
          "adjuntos": [
            { "id": "a1", "nombre": "orden-del-dia.pdf", "tipo": "application/pdf", "bytes": 348160 },
            { "id": "a2", "nombre": "sin-tipo" }
          ],
          "leidoEn": "2026-12-05T19:00:00.000Z", "enteradoEn": null
        }
        """
        let d = try decodificar(ComunicadoDetalleDto.self, json).aDominio()
        XCTAssertEqual(d.destinos, ["3.º A", "Primaria"])
        XCTAssertEqual(d.adjuntos.count, 2)
        XCTAssertEqual(d.adjuntos[0].tipo, "application/pdf")
        XCTAssertEqual(Comunicados.tamanoLegible(d.adjuntos[0].bytes), "340 KB")
        // Un adjunto sin tipo ni tamaño no tumba el detalle.
        XCTAssertEqual(d.adjuntos[1].tipo, "application/octet-stream")
        XCTAssertEqual(d.adjuntos[1].bytes, 0)
        XCTAssertEqual(Comunicados.estado(d), .porConfirmar)
        XCTAssertTrue(Comunicados.puedeConfirmar(d))
    }

    func testElAcuseDeLeidoYDeEnterado() throws {
        let a = try decodificar(
            AcuseDeComunicadoDto.self,
            "{\"leidoEn\": \"2026-12-05T19:00:00.000Z\", \"enteradoEn\": \"2026-12-05T19:01:00.000Z\"}"
        ).aDominio()
        XCTAssertEqual(a.leidoEn, "2026-12-05T19:00:00.000Z")
        XCTAssertEqual(a.enteradoEn, "2026-12-05T19:01:00.000Z")
        let vacio = try decodificar(AcuseDeComunicadoDto.self, "{}").aDominio()
        XCTAssertNil(vacio.leidoEn)
        XCTAssertNil(vacio.enteradoEn)
    }

    // MARK: El destino de un aviso

    func testElDestinoDeUnAvisoLlevaElIdDelComunicadoOLaConversacion() throws {
        let comunicado = try decodificar(
            DestinoDeAvisoDto.self, "{\"tipo\": \"COMUNICADO\", \"comunicadoId\": \"k1\"}"
        )
        XCTAssertEqual(comunicado.tipo, "COMUNICADO")
        XCTAssertEqual(comunicado.comunicadoId, "k1")
        XCTAssertNil(comunicado.conversacionId)

        let conversacion = try decodificar(
            DestinoDeAvisoDto.self, "{\"tipo\": \"CONVERSACION\", \"conversacionId\": \"c1\"}"
        )
        XCTAssertEqual(conversacion.conversacionId, "c1")

        // Los destinos de antes (solo `tipo`) siguen leyéndose.
        let tarea = try decodificar(DestinoDeAvisoDto.self, "{\"tipo\": \"TAREA\"}")
        XCTAssertEqual(tarea.tipo, "TAREA")
        XCTAssertNil(tarea.comunicadoId)
    }
}
