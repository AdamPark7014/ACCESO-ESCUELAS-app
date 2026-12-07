import Foundation

/// La inscripción en línea del universitario (`MiInscripcionController`, bloque 5), espejo de `ApiInscripcion.kt`.
/// Lo que en Kotlin lleva valor por omisión aquí es opcional.
struct BloqueDeSeccionDto: Decodable { let dia: Int; let inicio: String; let fin: String }
struct RechazoDto: Decodable { let motivo: String; let mensaje: String }

struct SeccionParaInscribirDto: Decodable {
    let id: String
    let nrc: String?
    let nombre: String?
    let docente: String?
    let creditos: Int?
    let lugares: Int?
    let horario: [BloqueDeSeccionDto]?
    let inscrita: Bool?
    let rechazos: [RechazoDto]?
}

struct PrerrequisitoDto: Decodable { let nombre: String; let acreditada: Bool? }

struct MateriaParaInscribirDto: Decodable {
    let materiaId: String
    let nombre: String
    let clave: String?
    let semestre: Int?
    let creditos: Int?
    let obligatoria: Bool?
    let acreditada: Bool?
    let prerrequisitos: [PrerrequisitoDto]?
    let secciones: [SeccionParaInscribirDto]?
}

struct MateriaInscritaDto: Decodable {
    let cursoId: String
    let nombre: String
    let nrc: String?
    let creditos: Int?
    let docente: String?
    let horario: [BloqueDeSeccionDto]?
}

struct PeriodoDeInscripcionDto: Decodable {
    let nombre: String
    let inscripcionCierra: String
    let altasBajasCierra: String
    let creditosMax: Int
}

struct PlanDeInscripcionDto: Decodable { let clave: String; let nombre: String }
struct CitaDto: Decodable { let abre: String }
struct VentanaDto: Decodable { let abierta: Bool?; let mensaje: String? }
struct BloqueoDto: Decodable { let descripcion: String; let automatico: Bool? }
struct PolizaEstimadaDto: Decodable { let precioCreditoCentavos: Int64?; let estimadoCentavos: Int64? }

/// Con periodo trae todo; sin periodo, solo `mensaje`.
struct ProyeccionInscripcionDto: Decodable {
    let periodo: PeriodoDeInscripcionDto?
    let mensaje: String?
    let plan: PlanDeInscripcionDto?
    let cita: CitaDto?
    let ventana: VentanaDto?
    let bajasAbiertas: Bool?
    let bloqueos: [BloqueoDto]?
    let inscritas: [MateriaInscritaDto]?
    let creditos: Int?
    let poliza: PolizaEstimadaDto?
    let materias: [MateriaParaInscribirDto]?
}

struct PolizaDto: Decodable { let totalCentavos: Int64? }
struct ResultadoInscripcionDto: Decodable { let poliza: PolizaDto? }

private func bloques(_ l: [BloqueDeSeccionDto]?) -> [BloqueDeSeccion] {
    (l ?? []).map { BloqueDeSeccion(dia: $0.dia, inicio: $0.inicio, fin: $0.fin) }
}

extension ProyeccionInscripcionDto {
    func aDominio() -> MiInscripcion {
        guard let p = periodo else { return .sinPeriodo(mensaje ?? "Por ahora no hay periodo de inscripción.") }
        return .conPeriodo(ProyeccionDeInscripcion(
            periodo: p.nombre,
            inscripcionCierra: p.inscripcionCierra,
            altasBajasCierra: p.altasBajasCierra,
            creditosMax: p.creditosMax,
            plan: plan.map { "\($0.nombre) (\($0.clave))" },
            citaAbre: cita?.abre,
            ventanaAbierta: ventana?.abierta ?? false,
            mensajeVentana: ventana?.mensaje,
            bajasAbiertas: bajasAbiertas ?? false,
            bloqueos: (bloqueos ?? []).map { BloqueoDeInscripcion(descripcion: $0.descripcion, automatico: $0.automatico ?? false) },
            inscritas: (inscritas ?? []).map {
                MateriaInscrita(cursoId: $0.cursoId, nombre: $0.nombre, nrc: $0.nrc, creditos: $0.creditos ?? 0, docente: $0.docente, horario: bloques($0.horario))
            },
            creditos: creditos ?? 0,
            precioCreditoCentavos: poliza?.precioCreditoCentavos ?? 0,
            estimadoCentavos: poliza?.estimadoCentavos ?? 0,
            materias: (materias ?? []).map { m in
                MateriaParaInscribir(
                    materiaId: m.materiaId,
                    nombre: m.nombre,
                    clave: m.clave,
                    semestre: m.semestre ?? 1,
                    creditos: m.creditos ?? 0,
                    obligatoria: m.obligatoria ?? true,
                    acreditada: m.acreditada ?? false,
                    prerrequisitos: (m.prerrequisitos ?? []).map { PrerrequisitoDeMateria(nombre: $0.nombre, acreditada: $0.acreditada ?? false) },
                    secciones: (m.secciones ?? []).map { s in
                        SeccionParaInscribir(
                            id: s.id,
                            nrc: s.nrc,
                            nombre: s.nombre ?? "",
                            docente: s.docente,
                            creditos: s.creditos ?? 0,
                            lugares: s.lugares,
                            horario: bloques(s.horario),
                            inscrita: s.inscrita ?? false,
                            rechazos: (s.rechazos ?? []).map { RechazoDeSeccion(motivo: $0.motivo, mensaje: $0.mensaje) }
                        )
                    }
                )
            }
        ))
    }
}

/// De dónde sale la inscripción. Un protocolo para probar el modelo sin red.
protocol FuenteDeInscripcion {
    func ver(tenantId: String) async throws -> MiInscripcion
    /// Devuelve el total de la póliza ya rehecha, si el plantel cobra por crédito.
    func inscribir(tenantId: String, cursoId: String) async throws -> Int64?
    func baja(tenantId: String, cursoId: String) async throws -> Int64?
}

struct RepositorioInscripcion: FuenteDeInscripcion {
    let cliente: ClienteApi

    private func ruta(_ tenantId: String, _ cursoId: String? = nil) -> String {
        func seg(_ v: String) -> String { v.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? v }
        return "tenants/\(seg(tenantId))/mi-aula/inscripcion" + (cursoId.map { "/\(seg($0))" } ?? "")
    }

    private func decodificar<T: Decodable>(_ tipo: T.Type, _ datos: Data) throws -> T {
        do { return try JSONDecoder().decode(tipo, from: datos) } catch { throw ErrorApi.decodificacion(error) }
    }

    func ver(tenantId: String) async throws -> MiInscripcion {
        try decodificar(ProyeccionInscripcionDto.self, try await cliente.obtener(ruta(tenantId))).aDominio()
    }

    func inscribir(tenantId: String, cursoId: String) async throws -> Int64? {
        let datos = try await cliente.publicar(ruta(tenantId, cursoId), cuerpo: [String: String]())
        return try decodificar(ResultadoInscripcionDto.self, datos).poliza?.totalCentavos
    }

    func baja(tenantId: String, cursoId: String) async throws -> Int64? {
        try decodificar(ResultadoInscripcionDto.self, try await cliente.borrar(ruta(tenantId, cursoId))).poliza?.totalCentavos
    }
}
