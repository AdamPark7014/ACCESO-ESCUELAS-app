import Foundation

/* ══════════════════════════════════════════════════════════════════════════
   EL CONTRATO CON EL SERVIDOR

   Espejo de `datos/ApiEscuela.kt`. Una estructura por dominio, y los DTO justo
   al lado de quien los usa. Estos tipos son un espejo a mano de
   `packages/dominio/src/respuestas.ts`: no hay generación desde OpenAPI, así
   que la única cosa que los mantiene sincronizados es que alguien lea el otro
   lado antes de tocar este. Cuando el espejo se desincronice, `JSONDecoder` lo
   dirá en tiempo de ejecución y no en compilación — de ahí que todo lo que no
   sea estrictamente necesario venga como opcional.

   Se declara SOLO lo que la pantalla usa. El servidor manda bastante más en
   cada fila; modelar campos que nadie lee es una superficie más de ruptura.

   ── Un opcional de Swift no es un `= null` de Kotlin ──

   Moshi, con un `val x: String? = null`, tolera que la clave falte. El
   `Decodable` sintetizado de Swift **también** tolera la ausencia, pero solo
   si el tipo es opcional: un `String` no opcional cuya clave no venga tumba la
   decodificación entera, no solo ese campo. Por eso aquí es opcional todo lo
   que en el Kotlin lleva `= null`, y solo lo que allí es obligatorio se deja
   obligatorio: así los dos fallan en los mismos casos.

   Las fechas viajan como texto y se quedan como texto. No hay
   `dateDecodingStrategy`: `RelojEscolar` es quien las interpreta, con la zona
   del colegio, y ese es justo el paso que no se puede delegar.
   ══════════════════════════════════════════════════════════════════════════ */

struct PeticionAcceso: Encodable {
    let email: String
    let password: String
}

struct UsuarioDeLaSesion: Decodable {
    let id: String
    let email: String
    let nombre: String
    let rol: String
    let tenantId: String?
    let tutorId: String?
}

/// `POST /auth/login` y `POST /auth/2fa/verificar`. Con la verificación en dos pasos activa el login no trae sesión
/// sino `{ requiere2fa: true, desafio }`: por eso todo es opcional. Antes `accessToken` era obligatorio y esa respuesta
/// fallaba al decodificar con «No pudimos entrar», sin decir por qué.
struct RespuestaAcceso: Decodable {
    let accessToken: String?
    let usuario: UsuarioDeLaSesion?
    let requiere2fa: Bool?
    let desafio: String?
    /// El colegio exige verificación en dos pasos a este rol y la cuenta aún no la activa (`DOS_PASOS_OBLIGATORIO`).
    var debeActivar2fa: Bool? = nil
}

/// `POST /auth/2fa/verificar`: el código de la aplicación (`codigo`) o uno de respaldo (`respaldo`), nunca los dos.
struct PeticionSegundoPaso: Encodable {
    let desafio: String
    var codigo: String? = nil
    var respaldo: String? = nil
}

/// `POST /auth/recuperar`: contesta lo mismo exista o no el correo.
struct PeticionRecuperar: Encodable {
    let email: String
}

struct PersonaDto: Decodable {
    let id: String
    let nombre: String
}

struct GrupoDto: Decodable {
    let id: String
    let nombre: String
    let nivel: String?
}

/// `GET /tenants/:id/familia/hijos`.
struct HijoDto: Decodable {
    let id: String
    let nivel: String
    let activo: Bool
    let persona: PersonaDto
    let grupo: GrupoDto?
}

/// Un alumno tal como viaja dentro de un marcaje.
struct AlumnoDeMarcajeDto: Decodable {
    let id: String
    let persona: PersonaDto?
    let grupo: GrupoDto?
}

/// `GET /tenants/:id/asistencia?fecha=` — al TUTOR le llegan solo los de sus hijos.
struct MarcajeDto: Decodable {
    let id: String
    let alumnoId: String
    let ocurrioEn: String
    let sentido: String
    let clasificacion: String?
    /// Nace en la migración `20260907120000`. Ausente = TORNIQUETE.
    let origen: String?
    let alumno: AlumnoDeMarcajeDto?
}

/// Una fila de `GET /tenants/:id/jornada`: la hora de entrada de un nivel.
struct NivelDeJornadaDto: Decodable {
    let nivel: String
    let entradaDesde: String?
    let entradaHasta: String?
    let configurada: Bool?
}

struct JornadaDto: Decodable {
    /// Zona horaria del plantel. **Esta es la buena**, no la del teléfono.
    let zona: String?
    /// Opcional aunque en Kotlin sea `emptyList()`: si la clave no viniera, un
    /// array no opcional se llevaría por delante toda la respuesta.
    let niveles: [NivelDeJornadaDto]?
}

// MARK: - Los dos clientes

/// Sin token: solo el acceso.
struct ApiAcceso {
    private let cliente: ClienteApi

    init(cliente: ClienteApi = ClienteApi()) { self.cliente = cliente }

    func entrar(_ cuerpo: PeticionAcceso) async throws -> RespuestaAcceso {
        let datos = try await cliente.publicar("auth/login", cuerpo: cuerpo)
        return try decodificar(RespuestaAcceso.self, datos)
    }

    func segundoPaso(_ cuerpo: PeticionSegundoPaso) async throws -> RespuestaAcceso {
        let datos = try await cliente.publicar("auth/2fa/verificar", cuerpo: cuerpo)
        return try decodificar(RespuestaAcceso.self, datos)
    }

    /// Manda el enlace para crear una contraseña nueva; la respuesta no dice si el correo existe.
    func recuperar(_ cuerpo: PeticionRecuperar) async throws {
        _ = try await cliente.publicar("auth/recuperar", cuerpo: cuerpo)
    }
}

/// Con token vigente en cada petición.
struct ApiFamilia {
    private let cliente: ClienteApi

    init(cliente: ClienteApi) { self.cliente = cliente }

    func hijos(tenantId: String) async throws -> [HijoDto] {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/familia/hijos")
        return try decodificar([HijoDto].self, datos)
    }

    /// `fecha` es día de calendario **del colegio**, no ISO con hora, y se
    /// calcula con `RelojEscolar` contra la zona del plantel. Mandar aquí el día
    /// del aparato es cómo un papá de viaje acaba pidiendo la asistencia de
    /// mañana y leyendo que su hijo no ha llegado.
    func asistenciaDelDia(tenantId: String, fecha: String) async throws -> [MarcajeDto] {
        let datos = try await cliente.obtener(
            "tenants/\(segmento(tenantId))/asistencia",
            consulta: ["fecha": fecha]
        )
        return try decodificar([MarcajeDto].self, datos)
    }

    func jornada(tenantId: String) async throws -> JornadaDto {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/jornada")
        return try decodificar(JornadaDto.self, datos)
    }

    /// Horario. `mio` para el maestro: sus clases, no las de sus grupos.
    func horario(tenantId: String, mio: Bool) async throws -> [BloqueHorarioDto] {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/horario", consulta: mio ? ["mio": "1"] : [:])
        return try decodificar([BloqueHorarioDto].self, datos)
    }

    /// Reportes de conducta que la escuela ya avisó a la familia.
    func incidencias(tenantId: String) async throws -> [IncidenciaDto] {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/incidencias")
        return try decodificar([IncidenciaDto].self, datos)
    }

    func enterado(tenantId: String, id: String) async throws {
        _ = try await cliente.publicar("tenants/\(segmento(tenantId))/incidencias/\(segmento(id))/enterado", cuerpo: [String: String]())
    }

    /// Ficha médica del hijo. Cada lectura queda en la bitácora: se pide al abrirla, no en cada refresco.
    func fichaMedica(tenantId: String, alumnoId: String) async throws -> FichaMedicaDto {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/alumnos/\(segmento(alumnoId))/ficha-medica")
        return try decodificar(FichaMedicaDto.self, datos)
    }

    /// Días sin registro de entrada del periodo, por hijo. Solo el tutor de la sesión.
    func acumulado(tenantId: String) async throws -> [AcumuladoDto] {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/familia/acumulado")
        return try decodificar([AcumuladoDto].self, datos)
    }
}

struct AcumuladoDto: Decodable {
    struct Periodo: Decodable { let nombre: String? }
    let alumnoId: String
    let periodo: Periodo?
    let faltas: Int?
    let faltasJustificadas: Int?
    let retardos: Int?

    func aDominio() -> AcumuladoDelHijo {
        AcumuladoDelHijo(
            alumnoId: alumnoId,
            periodoNombre: periodo?.nombre ?? "",
            faltas: faltas ?? 0,
            faltasJustificadas: faltasJustificadas ?? 0,
            retardos: retardos ?? 0
        )
    }
}

struct NombreDto: Decodable { let id: String?; let nombre: String }

/// `GET /tenants/:id/horario`.
struct BloqueHorarioDto: Decodable {
    let id: String
    let dia: Int
    let inicio: String
    let fin: String
    let aula: String?
    let curso: NombreDto
    /// Nil en las secciones universitarias (oferta libre): no pertenecen a un grupo.
    let grupo: NombreDto?
    let docentes: [String]?
}

struct PuedeIncidenciaDto: Decodable { let enterado: Bool? }

/// `GET /tenants/:id/incidencias` (la familia: solo lo avisado).
struct IncidenciaDto: Decodable {
    let id: String
    let alumno: NombreDto
    let tipo: String
    let gravedad: String
    let ocurrioEn: String
    let descripcion: String?
    let medidas: String?
    let estado: String
    let cierre: String?
    let enteradoEn: String?
}

struct AlergiaDto: Decodable { let sustancia: String; let reaccion: String?; let gravedad: String? }
struct MedicamentoDto: Decodable { let nombre: String; let dosis: String?; let horario: String? }
struct ContactoDto: Decodable { let nombre: String; let parentesco: String?; let telefono: String; let puedeRecoger: Bool? }

/// `GET /tenants/:id/alumnos/:alumnoId/ficha-medica` (ficha-medica.controller.ts).
struct FichaMedicaDto: Decodable {
    let alumnoId: String
    let tipoSangre: String?
    let alergias: [AlergiaDto]?
    let padecimientos: String?
    let medicamentos: [MedicamentoDto]?
    let indicaciones: String?
    let contactos: [ContactoDto]?
    let seguroAseguradora: String?
    let seguroPoliza: String?
    let medicoNombre: String?
    let medicoTelefono: String?
    let actualizadaEn: String?
}

// MARK: - Colegiaturas (colegiaturas.controller.ts)
//
// Todo monto llega en centavos enteros y lo calcula el servidor: la app solo
// elige qué cargos pagar y con qué pasarela. Opcionales donde Kotlin pone un
// valor por omisión: una clave ausente no debe tumbar toda la respuesta.

struct PendienteColegioDto: Decodable {
    let id: String
    let descripcion: String
    let tipo: String?
    let venceEn: String
    let moneda: String?
    let baseCentavos: Int64
    let descuentoCentavos: Int64?
    let recargoCentavos: Int64?
    let totalCentavos: Int64
    let vencido: Bool?
}

struct PagadoColegioDto: Decodable {
    let id: String
    let descripcion: String
    let pagadoEn: String?
    let pagoId: String?
    let montoCentavos: Int64
}

struct HijoEnCuentaDto: Decodable {
    let alumnoId: String
    let nombre: String?
    let grupo: String?
    let pendientes: [PendienteColegioDto]?
    let pagados: [PagadoColegioDto]?
}

/// `GET /colegiaturas/estado-de-cuenta`: al TUTOR le llegan solo sus hijos.
struct EstadoDeCuentaDto: Decodable {
    let hijos: [HijoEnCuentaDto]?
    let totalHoyCentavos: Int64?
    let vencidoCentavos: Int64?
    let mediosEnLinea: [String]?
}

struct PeticionPago: Encodable {
    let cargoIds: [String]
    let medio: String
}

struct RespuestaPago: Decodable {
    let pagoId: String
    let checkoutUrl: String
}

struct ApiColegiaturas {
    private let cliente: ClienteApi

    init(cliente: ClienteApi) { self.cliente = cliente }

    func estadoDeCuenta(tenantId: String) async throws -> EstadoDeCuentaDto {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/colegiaturas/estado-de-cuenta")
        return try decodificar(EstadoDeCuentaDto.self, datos)
    }

    /// Crea (o reutiliza) la sesión de cobro; la app abre `checkoutUrl` en el navegador.
    func pagar(tenantId: String, cargoIds: [String], medio: String) async throws -> RespuestaPago {
        let datos = try await cliente.publicar(
            "tenants/\(segmento(tenantId))/colegiaturas/pagar",
            cuerpo: PeticionPago(cargoIds: cargoIds, medio: medio)
        )
        return try decodificar(RespuestaPago.self, datos)
    }

    func estadoDePago(tenantId: String, pagoId: String) async throws -> String {
        let datos = try await cliente.obtener(
            "tenants/\(segmento(tenantId))/colegiaturas/pagos/\(segmento(pagoId))"
        )
        return try decodificar(EstadoDePagoDto.self, datos).estado
    }
}

struct EstadoDePagoDto: Decodable {
    let pagoId: String
    let estado: String
}

extension EstadoDeCuentaDto {
    /// Del contrato del servidor al modelo de la pantalla.
    func aDominio() -> CuentaDeLaFamilia {
        CuentaDeLaFamilia(
            hijos: (hijos ?? []).map { h in
                HijoConCuenta(
                    alumnoId: h.alumnoId,
                    nombre: h.nombre ?? "Sin nombre",
                    grupo: h.grupo,
                    pendientes: (h.pendientes ?? []).map { c in
                        CargoPorPagar(
                            id: c.id,
                            descripcion: c.descripcion,
                            venceEn: c.venceEn,
                            moneda: c.moneda ?? "MXN",
                            baseCentavos: c.baseCentavos,
                            descuentoCentavos: c.descuentoCentavos ?? 0,
                            recargoCentavos: c.recargoCentavos ?? 0,
                            totalCentavos: c.totalCentavos,
                            vencido: c.vencido ?? false
                        )
                    },
                    pagados: (h.pagados ?? []).map {
                        PagoHecho(id: $0.id, descripcion: $0.descripcion, pagadoEn: $0.pagadoEn, montoCentavos: $0.montoCentavos)
                    }
                )
            },
            totalHoyCentavos: totalHoyCentavos ?? 0,
            vencidoCentavos: vencidoCentavos ?? 0,
            mediosEnLinea: (mediosEnLinea ?? []).filter { $0 == "STRIPE" || $0 == "MERCADOPAGO" }
        )
    }
}

// MARK: - Mis clases del alumno (mi-aula.controller.ts / libro.controller.ts)

struct CuestionarioDeItemDto: Decodable { let minutos: Int? }

struct ItemSigueDto: Decodable {
    let tareaId: String
    let titulo: String
    let curso: String
    let cursoId: String?
    let venceEn: String?
    let grupo: String
    let seAcepta: Bool?
    let aceptaHasta: String?
    let devuelta: Bool?
    let tipoEntrega: String?
    let cuestionario: CuestionarioDeItemDto?
    let intentosUsados: Int?
    let restantes: Int?
    let observacion: String?
}

struct RecienteDto: Decodable {
    let tareaId: String
    let titulo: String
    let curso: String
    let calificacion: Double
    let observacion: String?
}

struct LoQueSigueDto: Decodable {
    let vencidas: [ItemSigueDto]?
    let hoy: [ItemSigueDto]?
    let pronto: [ItemSigueDto]?
    let sinFecha: [ItemSigueDto]?
    let recientes: [RecienteDto]?
}

struct PeriodoDto: Decodable { let id: String; let nombre: String }
struct PromedioCursoDto: Decodable { let cursoId: String; let curso: String; let total: Double? }
struct PromediosDto: Decodable { let periodo: PeriodoDto?; let cursos: [PromedioCursoDto]? }
struct ReciboDeEntregaDto: Decodable { let recibo: String; let tarde: Bool? }

/// `GET /mi-aula/calificaciones`: cada tarea del periodo con lo publicado y el promedio en vivo.
struct TareaConNotaDto: Decodable {
    let tareaId: String
    let titulo: String
    let categoria: String?
    let venceEn: String?
    let puntos: Double?
    let estado: String?
    let calificacion: Double?
    let observacion: String?
}

struct MateriaConNotasDto: Decodable {
    let cursoId: String
    let curso: String
    let total: Double?
    let tareas: [TareaConNotaDto]?
}

struct CalificacionesDto: Decodable {
    let periodo: PeriodoDto?
    let cursos: [MateriaConNotasDto]?
}

/// `GET /boletas` con la cuenta del alumno: la API manda solo la suya y solo si está publicada, de cualquier nivel
/// (decisión de Adam, 05-12-2026 19:59 UTC).
struct FilaDeBoletaDto: Decodable {
    let cursoId: String
    let cursoNombre: String
    let valor: Double
    let comentario: String?
}

struct PersonaDeBoletaDto: Decodable { let nombre: String? }
struct GrupoDeBoletaDto: Decodable { let nombre: String?; let grado: Int? }

struct AlumnoDeBoletaDto: Decodable {
    let nivel: String?
    let persona: PersonaDeBoletaDto?
    let grupo: GrupoDeBoletaDto?
}

struct CicloDeBoletaDto: Decodable { let nombre: String? }
/// El periodo del catálogo (`periodoEval`): su nombre manda sobre la cadena libre `periodo`.
struct PeriodoDeBoletaDto: Decodable { let nombre: String? }

struct BoletaPropiaDto: Decodable {
    let id: String
    let periodo: String
    let publicadaEn: String?
    let snapshot: [FilaDeBoletaDto]?
    let alumno: AlumnoDeBoletaDto?
    let ciclo: CicloDeBoletaDto?
    let periodoEval: PeriodoDeBoletaDto?

    private enum CodingKeys: String, CodingKey {
        case id, periodo, publicadaEn, snapshot, alumno, ciclo, periodoEval
    }

    /// El `snapshot` es JSON libre en la base: uno que no es una lista de renglones (una boleta anterior a
    /// `armarSnapshot`) llega como boleta sin materias, no como una pantalla de error (igual que la web).
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        periodo = try c.decode(String.self, forKey: .periodo)
        publicadaEn = try c.decodeIfPresent(String.self, forKey: .publicadaEn)
        snapshot = try? c.decode([FilaDeBoletaDto].self, forKey: .snapshot)
        alumno = try c.decodeIfPresent(AlumnoDeBoletaDto.self, forKey: .alumno)
        ciclo = try c.decodeIfPresent(CicloDeBoletaDto.self, forKey: .ciclo)
        periodoEval = try c.decodeIfPresent(PeriodoDeBoletaDto.self, forKey: .periodoEval)
    }
}

/// Un aviso de «Mis avisos» del alumno (`GET /mi-aula/avisos`): la misma fila de Notificacion de la familia.
struct DestinoDeAvisoDto: Decodable {
    let tipo: String?
    /// Del aviso de un comunicado (`tipo` `COMUNICADO`).
    let comunicadoId: String?
    /// Del aviso de un mensaje directo (`tipo` `CONVERSACION`).
    let conversacionId: String?
}

struct AvisoDelAlumnoDto: Decodable {
    let id: String
    let tipo: String
    let titulo: String
    let cuerpo: String
    let canal: String?
    let leidaEn: String?
    let creadoEn: String
    let destino: DestinoDeAvisoDto?
}

// MARK: La tarea a pantalla completa (07-12-2026): rutas que ya existían, el servidor recorta por alcance.

struct CursoDeTareaDto: Decodable {
    let id: String
    let docentes: [DocenteDeCursoDto]?
    let materiales: [MaterialDeCursoDto]?
    let tareas: [TareaDeCursoDto]?
}

struct DocenteDeCursoDto: Decodable { let papel: String?; let hasta: String?; let usuario: UsuarioDeDocenteDto? }
struct UsuarioDeDocenteDto: Decodable { let nombre: String? }

struct MaterialDeCursoDto: Decodable {
    let id: String
    let tareaId: String?
    let titulo: String?
    let url: String?
    let nombreArchivo: String?
    let tipoArchivo: String?
    let bytes: Int64?
}

struct TareaDeCursoDto: Decodable {
    let id: String
    let descripcion: String?
    let puntos: Double?
    let intentosMax: Int?
}

struct PrivadoDto: Decodable { let id: String; let cuerpo: String; let creadoEn: String; let autor: AutorDePrivadoDto? }
struct AutorDePrivadoDto: Decodable { let id: String?; let nombre: String?; let rol: String? }
struct PeticionPrivado: Encodable { let cuerpo: String }

struct ApiMiAula {
    private let cliente: ClienteApi

    init(cliente: ClienteApi) { self.cliente = cliente }

    func loQueSigue(tenantId: String) async throws -> LoQueSigueDto {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/mi-aula/lo-que-sigue")
        return try decodificar(LoQueSigueDto.self, datos)
    }

    func promedios(tenantId: String) async throws -> PromediosDto {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/mi-aula/promedios")
        return try decodificar(PromediosDto.self, datos)
    }

    func calificaciones(tenantId: String) async throws -> CalificacionesDto {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/mi-aula/calificaciones")
        return try decodificar(CalificacionesDto.self, datos)
    }

    /// Sus boletas publicadas. La consulta del servidor lleva su `alumnoId` y `publicada = true`.
    func boletas(tenantId: String) async throws -> [BoletaPropiaDto] {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/boletas")
        return try decodificar([BoletaPropiaDto].self, datos)
    }

    // ── Lo mismo, de un hijo, para su familia (06-12-2026) ──
    // El servidor revisa que sea hijo del tutor de la sesión y que no sea de universidad.

    func loQueSigueDeHijo(tenantId: String, alumnoId: String) async throws -> LoQueSigueDto {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/familia/hijos/\(segmento(alumnoId))/lo-que-sigue")
        return try decodificar(LoQueSigueDto.self, datos)
    }

    func promediosDeHijo(tenantId: String, alumnoId: String) async throws -> PromediosDto {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/familia/hijos/\(segmento(alumnoId))/promedios")
        return try decodificar(PromediosDto.self, datos)
    }

    func calificacionesDeHijo(tenantId: String, alumnoId: String) async throws -> CalificacionesDto {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/familia/hijos/\(segmento(alumnoId))/calificaciones")
        return try decodificar(CalificacionesDto.self, datos)
    }

    /// Al tutor solo le llegan las publicadas de sus hijos.
    func boletasDeHijo(tenantId: String, alumnoId: String) async throws -> [BoletaPropiaDto] {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/boletas", consulta: ["alumnoId": alumnoId])
        return try decodificar([BoletaPropiaDto].self, datos)
    }

    func avisos(tenantId: String) async throws -> [AvisoDelAlumnoDto] {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/mi-aula/avisos")
        return try decodificar([AvisoDelAlumnoDto].self, datos)
    }

    /// Uno ajeno es un 404: el servidor solo deja leer los de la cuenta.
    func marcarAvisoLeido(tenantId: String, avisoId: String) async throws {
        _ = try await cliente.modificar("tenants/\(segmento(tenantId))/mi-aula/avisos/\(segmento(avisoId))/leer", cuerpo: [String: String]())
    }

    func cursoDeTarea(tenantId: String, cursoId: String) async throws -> CursoDeTareaDto {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/cursos/\(segmento(cursoId))")
        return try decodificar(CursoDeTareaDto.self, datos)
    }

    /// Lo que el alumno y su maestro se escribieron de esa tarea (el hilo público ya no lo lee el alumno).
    func privados(tenantId: String, tareaId: String) async throws -> [PrivadoDto] {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/tareas/\(segmento(tareaId))/privados")
        return try decodificar([PrivadoDto].self, datos)
    }

    /// El servidor contesta con toda la conversación, ya con el mensaje nuevo.
    func escribirPrivado(tenantId: String, tareaId: String, cuerpo: String) async throws -> [PrivadoDto] {
        let datos = try await cliente.publicar("tenants/\(segmento(tenantId))/tareas/\(segmento(tareaId))/privados", cuerpo: PeticionPrivado(cuerpo: cuerpo))
        return try decodificar([PrivadoDto].self, datos)
    }

    /// El archivo de un material, con la sesión.
    func archivoDeMaterial(tenantId: String, materialId: String) async throws -> Data {
        try await cliente.descargar("tenants/\(segmento(tenantId))/materiales/\(segmento(materialId))/archivo")
    }

    /// El servidor revisa el tipo real, el antivirus, los intentos y el cierre.
    func entregar(tenantId: String, tareaId: String, archivos: [ClienteApi.ParteArchivo], texto: String?) async throws -> ReciboDeEntregaDto {
        var campos: [String: String] = [:]
        if let t = texto, !t.isEmpty { campos["texto"] = t }
        let datos = try await cliente.publicarFormulario(
            "tenants/\(segmento(tenantId))/tareas/\(segmento(tareaId))/intentos",
            archivos: archivos,
            campos: campos
        )
        return try decodificar(ReciboDeEntregaDto.self, datos)
    }
}

private extension ItemSigueDto {
    func aDominio() -> TareaQueSigue {
        TareaQueSigue(
            tareaId: tareaId, titulo: titulo, curso: curso, venceEn: venceEn,
            grupo: GrupoTarea(rawValue: grupo) ?? .sinFecha,
            seAcepta: seAcepta ?? false, aceptaHasta: aceptaHasta, devuelta: devuelta ?? false,
            tipoEntrega: tipoEntrega ?? "ARCHIVO", enPapel: tipoEntrega == "PAPEL", esCuestionario: cuestionario != nil,
            minutosCuestionario: cuestionario?.minutos, intentosUsados: intentosUsados ?? 0,
            restantes: restantes, observacion: observacion, cursoId: cursoId
        )
    }
}

extension LoQueSigueDto {
    /// Mismo orden que la web: lo atrasado que se acepta, hoy, pronto, sin fecha y, al final, lo cerrado.
    func aDominio(promedios: PromediosDto?) -> ClasesDelAlumno {
        let v = vencidas ?? []
        // Por partes: en una sola suma el verificador de tipos de Swift se rinde por tiempo.
        var orden: [ItemSigueDto] = v.filter { $0.seAcepta == true }
        orden.append(contentsOf: hoy ?? [])
        orden.append(contentsOf: pronto ?? [])
        orden.append(contentsOf: sinFecha ?? [])
        orden.append(contentsOf: v.filter { $0.seAcepta != true })
        return ClasesDelAlumno(
            pendientes: orden.map { $0.aDominio() },
            recientes: (recientes ?? []).map {
                CalificacionNueva(tareaId: $0.tareaId, titulo: $0.titulo, curso: $0.curso, calificacion: $0.calificacion, observacion: $0.observacion)
            },
            periodo: promedios?.periodo?.nombre,
            promedios: (promedios?.cursos ?? []).map { PromedioMateria(cursoId: $0.cursoId, curso: $0.curso, total: $0.total) }
        )
    }
}

extension CalificacionesDto {
    func aDominio() -> MisCalificaciones {
        MisCalificaciones(
            periodo: periodo?.nombre,
            materias: (cursos ?? []).map { c in
                MateriaConNotas(
                    cursoId: c.cursoId, curso: c.curso, total: c.total,
                    tareas: (c.tareas ?? []).map { t in
                        TareaConNota(
                            tareaId: t.tareaId, titulo: t.titulo, categoria: t.categoria, venceEn: t.venceEn,
                            puntos: t.puntos, estado: EstadoDeTarea.de(t.estado ?? "PENDIENTE"),
                            calificacion: t.calificacion, observacion: t.observacion
                        )
                    }
                )
            }
        )
    }
}

extension BoletaPropiaDto {
    /// El periodo que se le dice al alumno es el del catálogo, y si no hay, la cadena con la que se capturó.
    func aDominio() -> BoletaPropia {
        let delCatalogo = periodoEval?.nombre.flatMap { $0.trimmingCharacters(in: .whitespaces).isEmpty ? nil : $0 }
        return BoletaPropia(
            id: id,
            periodo: delCatalogo ?? periodo,
            ciclo: ciclo?.nombre ?? "",
            publicadaEn: publicadaEn,
            alumno: alumno?.persona?.nombre ?? "",
            nivel: alumno?.nivel,
            grupo: alumno?.grupo?.nombre,
            gradoDelGrupo: alumno?.grupo?.grado,
            materias: (snapshot ?? []).map { f in
                let comentario = f.comentario?.trimmingCharacters(in: .whitespacesAndNewlines)
                return MateriaDeBoletaPropia(
                    cursoId: f.cursoId, nombre: f.cursoNombre, valor: f.valor,
                    comentario: (comentario?.isEmpty ?? true) ? nil : comentario
                )
            }
        )
    }
}

extension AvisoDelAlumnoDto {
    func aDominio() -> AvisoDelPortal {
        AvisoDelPortal(
            id: id, tipo: tipo, titulo: titulo, cuerpo: cuerpo, canal: canal ?? "INAPP", alumnoId: nil,
            leidaEn: leidaEn, creadoEn: creadoEn, destinoTipo: destino?.tipo,
            destinoRegistroId: destino?.comunicadoId ?? destino?.conversacionId
        )
    }
}

// MARK: - El maestro: mis cursos, pase de lista y por calificar

struct MateriaDto: Decodable { let nombre: String }

struct CursoQueDoyDto: Decodable {
    let id: String
    let grupoId: String
    let nombre: String
    let grupo: GrupoDto?
    let materia: MateriaDto?
}

struct MisCursosDto: Decodable { let cursos: [CursoQueDoyDto]? }

struct AlumnoDelRosterDto: Decodable {
    let id: String
    let activo: Bool?
    let persona: PersonaDto
    /// Alergia grave o padecimiento en su ficha. Solo la bandera.
    let alertaMedica: Bool?
}

struct TareaDeBandejaDto: Decodable {
    let id: String
    let titulo: String
    let curso: String
    let grupo: String?
    let porCalificar: Int?
    let venceEn: String?
}

struct BandejaDto: Decodable { let tareas: [TareaDeBandejaDto]? }

struct PeticionPaseManual: Encodable {
    let alumnoIds: [String]
    let fecha: String
    let sentido: String
    let motivo: String
}

struct YaTeniaPasoDto: Decodable { let alumnoId: String }
struct RespuestaPaseManual: Decodable { let creados: Int?; let yaTenianPaso: [YaTeniaPasoDto]? }

// MARK: - Calificar desde el teléfono (aula.controller.ts y entregas.controller.ts)

/* La regla (escala, borrador, intentos) la aplica el servidor; esto es solo lo
   que la pantalla lee. `apps/web/lib/api.ts` (`EntregasDeTarea`) es el otro lado.
   Espejo de los DTO de `ApiEscuela.kt`. */

struct FilaDeEntregaDto: Decodable {
    let alumnoId: String
    let nombre: String
    let enElGrupo: Bool?
    let entregaId: String?
    let entrego: Bool?
    let enviadaEn: String?
    /// `nil` = la tarea no vence.
    let fueraDePlazo: Bool?
    let calificacion: Double?
    /// Nota sin publicar (tarea con notas en borrador): solo la ve quien califica.
    let calificacionBorrador: Double?
    let observacion: String?
    let observacionBorrador: String?
    /// Entregó por la plataforma: la nota se pone en el intento, no en la entrega.
    let conIntentos: Bool?
    let devuelta: Bool?
}

struct CursoDeEntregasDto: Decodable {
    let id: String?
    let nombre: String?
    let grupo: NombreDto?
}

/// Solo se pregunta si hay rúbrica; su contenido se llena en la web.
struct RubricaDeEntregasDto: Decodable { let id: String? }

struct EntregasDeTareaDto: Decodable {
    let tareaId: String
    let titulo: String
    let venceEn: String?
    let curso: CursoDeEntregasDto?
    let rubrica: RubricaDeEntregasDto?
    let filas: [FilaDeEntregaDto]?
}

/// Lo que se manda al calificar. Un campo `nil` NO viaja (el `Encodable`
/// sintetizado no escribe los opcionales vacíos): para el servidor ausente es
/// «no lo toques», que es lo que se quiere. La retroalimentación vacía (`""`) sí
/// viaja y el servidor la entiende como borrarla.
struct PeticionCalificacion: Encodable {
    let calificacion: Double?
    let observacion: String?
}

/// Lo que vuelve de `PATCH` (la entrega o el intento): solo los campos de la nota.
struct CalificacionGuardadaDto: Decodable {
    let calificacion: Double?
    let observacion: String?
    let calificacionBorrador: Double?
    let observacionBorrador: String?
}

struct IntentoDeAlumnoDto: Decodable {
    let id: String
    let numero: Int?
    let estado: String?
}

struct IntentosDeAlumnoDto: Decodable { let intentos: [IntentoDeAlumnoDto]? }

struct ApiMaestro {
    private let cliente: ClienteApi

    init(cliente: ClienteApi) { self.cliente = cliente }

    /// Quién entregó y quién no, con su nota (solo el docente del curso o dirección).
    func entregasDeTarea(tenantId: String, tareaId: String) async throws -> EntregasDeTareaDto {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/tareas/\(segmento(tareaId))/entregas")
        return try decodificar(EntregasDeTareaDto.self, datos)
    }

    /// Entrega sin intentos (papel, o registrada por el maestro). Si tiene intentos
    /// el servidor contesta 400: se califica el intento. Idempotente: mandar lo
    /// mismo dos veces deja lo mismo.
    func calificarEntrega(tenantId: String, tareaId: String, entregaId: String, _ cuerpo: PeticionCalificacion) async throws -> CalificacionGuardadaDto {
        let datos = try await cliente.modificar(
            "tenants/\(segmento(tenantId))/tareas/\(segmento(tareaId))/entregas/\(segmento(entregaId))",
            cuerpo: cuerpo
        )
        return try decodificar(CalificacionGuardadaDto.self, datos)
    }

    func intentosDelAlumno(tenantId: String, tareaId: String, alumnoId: String) async throws -> IntentosDeAlumnoDto {
        let datos = try await cliente.obtener(
            "tenants/\(segmento(tenantId))/tareas/\(segmento(tareaId))/intentos",
            consulta: ["alumnoId": alumnoId]
        )
        return try decodificar(IntentosDeAlumnoDto.self, datos)
    }

    func calificarIntento(tenantId: String, intentoId: String, _ cuerpo: PeticionCalificacion) async throws -> CalificacionGuardadaDto {
        let datos = try await cliente.modificar("tenants/\(segmento(tenantId))/intentos/\(segmento(intentoId))", cuerpo: cuerpo)
        return try decodificar(CalificacionGuardadaDto.self, datos)
    }

    func misCursos(tenantId: String) async throws -> [CursoQueDoyDto] {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/docentes/mis-cursos")
        return try decodificar(MisCursosDto.self, datos).cursos ?? []
    }

    func miBandeja(tenantId: String) async throws -> [TareaDeBandejaDto] {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/docentes/mi-bandeja")
        return try decodificar(BandejaDto.self, datos).tareas ?? []
    }

    func roster(tenantId: String, grupoId: String) async throws -> [AlumnoDelRosterDto] {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/asistencia/roster", consulta: ["grupoId": grupoId])
        return try decodificar([AlumnoDelRosterDto].self, datos)
    }

    func asistencia(tenantId: String, fecha: String, grupoId: String) async throws -> [MarcajeDto] {
        let datos = try await cliente.obtener(
            "tenants/\(segmento(tenantId))/asistencia",
            consulta: ["fecha": fecha, "grupoId": grupoId]
        )
        return try decodificar([MarcajeDto].self, datos)
    }

    func jornada(tenantId: String) async throws -> JornadaDto {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/jornada")
        return try decodificar(JornadaDto.self, datos)
    }

    /// Idempotente por alumno, día y sentido: pulsar dos veces no duplica.
    func paseManual(tenantId: String, _ cuerpo: PeticionPaseManual) async throws -> RespuestaPaseManual {
        let datos = try await cliente.publicar("tenants/\(segmento(tenantId))/asistencia/manual", cuerpo: cuerpo)
        return try decodificar(RespuestaPaseManual.self, datos)
    }
}

// MARK: - Cocina compartida

/// El identificador de plantel entra en la ruta, así que se codifica. Hoy son
/// cuid y no lo necesitan; el día que sea otra cosa, esto ya está puesto.
private func segmento(_ valor: String) -> String {
    valor.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? valor
}

private func decodificar<T: Decodable>(_ tipo: T.Type, _ datos: Data) throws -> T {
    do {
        return try JSONDecoder().decode(tipo, from: datos)
    } catch {
        throw ErrorApi.decodificacion(error)
    }
}
