import Foundation

/// Pase por clase (`horario.controller.ts`), espejo de `ApiPaseDeClase.kt`. Con «pase en un toque»
/// (Tanda 1) la respuesta trae lo que dijo la puerta. Lo que en Kotlin lleva `= null` aquí es opcional.
struct PaseDeClaseDto: Decodable {
    let curso: NombreDto
    let fecha: String
    let enHorario: Bool?
    let tomado: Bool?
    let conPuerta: Bool?
    let alumnos: [AlumnoDelPaseDto]?
}

struct AlumnoDelPaseDto: Decodable {
    let id: String
    let nombre: String
    let estado: String?
    let puerta: String?
    let horaEntrada: String?
    let horaSalida: String?
    let sugerido: String?
}

struct MarcaDePaseDto: Encodable { let alumnoId: String; let estado: String }
struct PeticionPaseDeClase: Encodable { let marcas: [MarcaDePaseDto] }

extension PaseDeClaseDto {
    func aDominio() -> PaseDeClase {
        PaseDeClase(
            cursoId: curso.id ?? "",
            curso: curso.nombre,
            fecha: fecha,
            enHorario: enHorario ?? false,
            tomado: tomado ?? false,
            conPuerta: conPuerta ?? false,
            alumnos: (alumnos ?? []).map {
                let s = EstadoClase.de($0.sugerido)
                return AlumnoDelPaseDeClase(
                    id: $0.id,
                    nombre: $0.nombre,
                    estado: EstadoClase.de($0.estado),
                    puerta: EstadoEnPuerta.de($0.puerta),
                    horaEntrada: $0.horaEntrada,
                    horaSalida: $0.horaSalida,
                    // La puerta solo propone presente o falta; cualquier otra cosa se ignora.
                    sugerido: (s == .presente || s == .falta) ? s : nil
                )
            }
        )
    }
}

/// De dónde sale el pase por clase. Un protocolo para probar el modelo sin red.
protocol FuenteDePaseDeClase {
    func pase(tenantId: String, cursoId: String, fecha: String) async throws -> PaseDeClase
    func guardar(tenantId: String, cursoId: String, fecha: String, marcas: [(String, EstadoClase)]) async throws -> PaseDeClase
}

struct RepositorioPaseDeClase: FuenteDePaseDeClase {
    let cliente: ClienteApi

    private func ruta(_ tenantId: String, _ cursoId: String, _ fecha: String) -> String {
        func seg(_ v: String) -> String { v.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? v }
        return "tenants/\(seg(tenantId))/cursos/\(seg(cursoId))/pase/\(seg(fecha))"
    }

    private func decodificar(_ datos: Data) throws -> PaseDeClase {
        do {
            return try JSONDecoder().decode(PaseDeClaseDto.self, from: datos).aDominio()
        } catch {
            throw ErrorApi.decodificacion(error)
        }
    }

    func pase(tenantId: String, cursoId: String, fecha: String) async throws -> PaseDeClase {
        try decodificar(try await cliente.obtener(ruta(tenantId, cursoId, fecha)))
    }

    func guardar(tenantId: String, cursoId: String, fecha: String, marcas: [(String, EstadoClase)]) async throws -> PaseDeClase {
        let cuerpo = PeticionPaseDeClase(marcas: marcas.map { MarcaDePaseDto(alumnoId: $0.0, estado: $0.1.rawValue) })
        return try decodificar(try await cliente.reemplazar(ruta(tenantId, cursoId, fecha), cuerpo: cuerpo))
    }
}
