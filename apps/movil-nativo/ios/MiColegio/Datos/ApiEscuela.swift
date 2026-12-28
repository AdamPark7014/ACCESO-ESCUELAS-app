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

/// Lo que une a ESTE tutor con el hijo. `puedeConsentir` decide si puede firmar permisos por él.
struct TutorDelHijoDto: Decodable {
    let parentesco: String?
    let puedeConsentir: Bool?
}

/// `GET /tenants/:id/familia/hijos`.
struct HijoDto: Decodable {
    let id: String
    let nivel: String
    let activo: Bool
    let persona: PersonaDto
    let grupo: GrupoDto?
    /// Solo el vínculo de este tutor (el servidor filtra); ausente o vacío = un servidor viejo que no lo manda.
    let tutores: [TutorDelHijoDto]?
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
    /// Con esto la pasarela regresa a una página que no pide sesión.
    var origen: String = "APP"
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

// MARK: - La cuota de acceso (pagos.controller.ts): un cargo por hijo y por ciclo, que cobra la plataforma

/// Las pasarelas que la app sabe abrir.
private let pasarelasConocidas: Set<String> = ["STRIPE", "MERCADOPAGO"]

struct CuotaDto: Decodable {
    let id: String
    let alumnoId: String
    let alumno: String?
    let descripcion: String
    let montoCentavos: Int64
    let estado: String
    let pagadoEn: String?
}

/// `GET /cobranza/cuota`: las de los hijos del TUTOR que le toca pagar a la familia.
struct CuotaDeLaFamiliaDto: Decodable {
    let cargos: [CuotaDto]?
    let mediosEnLinea: [String]?
}

struct PeticionCuota: Encodable {
    let proveedor: String
    var origen: String = "APP"
}

struct RespuestaCuota: Decodable { let checkoutUrl: String }
struct EstadoDeCuotaDto: Decodable { let estado: String }

struct ApiCuota {
    private let cliente: ClienteApi

    init(cliente: ClienteApi) { self.cliente = cliente }

    func cuota(tenantId: String) async throws -> CuotaDeLaFamiliaDto {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/cobranza/cuota")
        return try decodificar(CuotaDeLaFamiliaDto.self, datos)
    }

    func pagar(tenantId: String, cargoId: String, medio: String) async throws -> String {
        let datos = try await cliente.publicar(
            "tenants/\(segmento(tenantId))/cobranza/cargos/\(segmento(cargoId))/checkout",
            cuerpo: PeticionCuota(proveedor: medio)
        )
        return try decodificar(RespuestaCuota.self, datos).checkoutUrl
    }

    func estado(tenantId: String, cargoId: String) async throws -> String {
        let datos = try await cliente.obtener(
            "tenants/\(segmento(tenantId))/cobranza/cuota/\(segmento(cargoId))/estado"
        )
        return try decodificar(EstadoDeCuotaDto.self, datos).estado
    }
}

extension CuentaDeLaFamilia {
    /// Las colegiaturas y la cuota de acceso, en un solo estado de cuenta.
    func conCuota(_ c: CuotaDeLaFamiliaDto) -> CuentaDeLaFamilia {
        CuotaDeAcceso.unir(
            self,
            cuotas: (c.cargos ?? []).map {
                CuotaDelHijo(
                    id: $0.id, alumnoId: $0.alumnoId, alumno: $0.alumno ?? "Sin nombre", descripcion: $0.descripcion,
                    montoCentavos: $0.montoCentavos, estado: $0.estado, pagadoEn: $0.pagadoEn
                )
            },
            medios: (c.mediosEnLinea ?? []).filter { pasarelasConocidas.contains($0) }
        )
    }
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
            mediosEnLinea: (mediosEnLinea ?? []).filter { pasarelasConocidas.contains($0) }
        )
    }
}

// MARK: - El maestro: mis cursos y quién ha entrado hoy (solo consulta)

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
}

/// `POST /asistencia/manual`: el pase de lista a mano. El motivo es obligatorio (mínimo 3 letras).
struct PeticionPaseManual: Encodable {
    let alumnoIds: [String]
    let motivo: String
}

/// Lo que importa de la respuesta; `JSONDecoder` ignora el resto (`marcajes`, `bajasOmitidas`, la hora convenida…).
struct ResultadoPaseManualDto: Decodable {
    struct YaTeniaPaso: Decodable { let alumnoId: String? }
    let creados: Int?
    let yaTenianPaso: [YaTeniaPaso]?
    let familiasAvisadas: Int?
}

/// El maestro ve quién de sus grupos ha entrado hoy y, con motivo, marca presente a quien el lector no vio.
/// Desde el 11-12-2026 (QuillSlate «solo accesos») ya no se califica ni se lleva clase.
struct ApiMaestro {
    private let cliente: ClienteApi

    init(cliente: ClienteApi) { self.cliente = cliente }

    func misCursos(tenantId: String) async throws -> [CursoQueDoyDto] {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/docentes/mis-cursos")
        return try decodificar(MisCursosDto.self, datos).cursos ?? []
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

    func marcarPresente(tenantId: String, cuerpo: PeticionPaseManual) async throws -> ResultadoPaseManualDto {
        let datos = try await cliente.publicar("tenants/\(segmento(tenantId))/asistencia/manual", cuerpo: cuerpo)
        return try decodificar(ResultadoPaseManualDto.self, datos)
    }
}

// MARK: - Avisos a la familia (portal-familia.controller.ts, notificaciones.controller.ts)
//
// `GET familia/notificaciones` trae las últimas 100 del tutor, con más campos de los que aquí se leen (`destino`,
// `intentos`, `error`…): `JSONDecoder` ignora lo que no se declara.

struct NotificacionDto: Decodable {
    let id: String
    let tipo: String
    let titulo: String?
    let cuerpo: String?
    let canal: String?
    let alumnoId: String?
    let leidaEn: String?
    let creadoEn: String

    func aDominio() -> AvisoDelPortal {
        AvisoDelPortal(
            id: id,
            tipo: tipo,
            titulo: titulo ?? "",
            cuerpo: cuerpo ?? "",
            canal: canal ?? "INAPP",
            alumnoId: alumnoId,
            leidaEn: leidaEn,
            creadoEn: creadoEn
        )
    }
}

/// Una fila de `GET avisos/preferencias`: los canales de un tipo de aviso, ya resueltos con las omisiones.
struct PreferenciaDeAvisoDto: Decodable {
    let tipo: String
    let canales: [String]?
    let origen: String?
    let bajaVoluntaria: Bool?
    let permitidos: [String]?

    func aDominio() -> PreferenciaDeAviso {
        PreferenciaDeAviso(
            tipo: tipo,
            canales: canales ?? [],
            origen: origen ?? "omision",
            bajaVoluntaria: bajaVoluntaria ?? false,
            permitidos: permitidos ?? []
        )
    }
}

/// `PUT avisos/preferencias/:tipo`. Vacío = «no quiero este aviso».
struct PeticionPreferencia: Encodable {
    let canales: [String]
}

/// `POST avisos/dispositivos`: este teléfono recibe las notificaciones de la cuenta.
struct PeticionRegistrarTelefono: Encodable {
    let token: String
    let plataforma: String
    let modelo: String
    let appVersion: String
}

struct PeticionRetirarTelefono: Encodable {
    let token: String
}

/// Un cuerpo `{}` para las peticiones que el servidor no lee (`PATCH …/leer`, `POST …/revocar`).
struct CuerpoVacio: Encodable {}

struct ApiAvisos {
    private let cliente: ClienteApi

    init(cliente: ClienteApi) { self.cliente = cliente }

    func notificaciones(tenantId: String) async throws -> [NotificacionDto] {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/familia/notificaciones")
        return try decodificar([NotificacionDto].self, datos)
    }

    func marcarLeida(tenantId: String, id: String) async throws {
        _ = try await cliente.modificar(
            "tenants/\(segmento(tenantId))/familia/notificaciones/\(segmento(id))/leer",
            cuerpo: CuerpoVacio()
        )
    }

    func preferencias(tenantId: String) async throws -> [PreferenciaDeAvisoDto] {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/avisos/preferencias")
        return try decodificar([PreferenciaDeAvisoDto].self, datos)
    }

    func guardarPreferencia(tenantId: String, tipo: String, canales: [String]) async throws -> PreferenciaDeAvisoDto {
        let datos = try await cliente.reemplazar(
            "tenants/\(segmento(tenantId))/avisos/preferencias/\(segmento(tipo))",
            cuerpo: PeticionPreferencia(canales: canales)
        )
        return try decodificar(PreferenciaDeAvisoDto.self, datos)
    }

    func restablecerPreferencia(tenantId: String, tipo: String) async throws -> PreferenciaDeAvisoDto {
        let datos = try await cliente.borrar("tenants/\(segmento(tenantId))/avisos/preferencias/\(segmento(tipo))")
        return try decodificar(PreferenciaDeAvisoDto.self, datos)
    }
}

// MARK: - Justificantes (justificantes.controller.ts)
//
// El TUTOR solo ve y toca los de sus hijos. Los topes (1 a 5 días, desde ayer) los pone el servidor con un 400.

struct ComprobanteDto: Decodable {
    let nombre: String?
    let tipo: String?
    let bytes: Int64?
    let version: String?

    func aDominio() -> ComprobanteDeJustificante {
        ComprobanteDeJustificante(nombre: nombre ?? "", tipo: tipo ?? "", bytes: bytes ?? 0, version: version ?? "")
    }
}

struct JustificanteDto: Decodable {
    let id: String
    let alumnoId: String
    let alumno: String?
    let desde: String
    let hasta: String
    let dias: Int?
    let motivo: String?
    let categoria: String?
    let notaReservada: String?
    let registradoPorId: String?
    let tutor: String?
    let creadoEn: String?
    let estado: String?
    let motivoRechazo: String?
    let comprobante: ComprobanteDto?

    func aDominio() -> Justificante {
        Justificante(
            id: id,
            alumnoId: alumnoId,
            alumno: alumno,
            desde: desde,
            hasta: hasta,
            dias: dias ?? 1,
            motivo: motivo ?? "",
            categoria: categoria ?? Ausencias.categoriaOtro,
            notaReservada: notaReservada,
            registradoPorId: registradoPorId,
            tutor: tutor,
            creadoEn: creadoEn ?? "",
            estado: estado ?? "PENDIENTE",
            motivoRechazo: motivoRechazo,
            comprobante: comprobante?.aDominio()
        )
    }
}

struct PeticionJustificante: Encodable {
    let alumnoId: String
    let desde: String
    let hasta: String
    let categoria: String
    var notaReservada: String? = nil
}

struct ApiJustificantes {
    private let cliente: ClienteApi

    init(cliente: ClienteApi) { self.cliente = cliente }

    func listar(tenantId: String) async throws -> [JustificanteDto] {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/justificantes")
        return try decodificar([JustificanteDto].self, datos)
    }

    func registrar(tenantId: String, cuerpo: PeticionJustificante) async throws -> JustificanteDto {
        let datos = try await cliente.publicar("tenants/\(segmento(tenantId))/justificantes", cuerpo: cuerpo)
        return try decodificar(JustificanteDto.self, datos)
    }

    /// El campo del archivo se llama `archivo`. Solo mientras el justificante está por revisar; 25 MB como máximo.
    func subirComprobante(tenantId: String, id: String, nombre: String, tipo: String, datos: Data) async throws {
        _ = try await cliente.publicarFormulario(
            "tenants/\(segmento(tenantId))/justificantes/\(segmento(id))/comprobante",
            archivos: [ClienteApi.ParteArchivo(campo: "archivo", nombre: nombre, tipo: tipo, datos: datos)],
            campos: [:]
        )
    }

    func quitar(tenantId: String, id: String) async throws {
        _ = try await cliente.borrar("tenants/\(segmento(tenantId))/justificantes/\(segmento(id))")
    }
}

// MARK: - Privacidad y rostro (privacidad.controller.ts, portal-familia.controller.ts)

struct AvisoDePrivacidadDto: Decodable {
    let version: String?
    let hash: String?
    let cuerpo: String?
    let publicadoEn: String?

    func aDominio() -> AvisoDePrivacidad {
        AvisoDePrivacidad(version: version ?? "", hash: hash ?? "", cuerpo: cuerpo ?? "", publicadoEn: publicadoEn)
    }
}

struct ConsentimientoDto: Decodable {
    let id: String
    let alumnoId: String
    let proposito: String
    let estado: String
    let avisoHash: String?
    let otorgadoEn: String?
    let revocadoEn: String?

    func aDominio() -> PermisoFirmado {
        PermisoFirmado(
            id: id,
            alumnoId: alumnoId,
            proposito: proposito,
            estado: estado,
            avisoHash: avisoHash,
            otorgadoEn: otorgadoEn,
            revocadoEn: revocadoEn
        )
    }
}

/// `POST familia/consentimientos`. Sin `medio`, el servidor pone `PORTAL_TUTOR`.
struct PeticionConsentimiento: Encodable {
    let alumnoId: String
    let proposito: String
}

struct ApiPrivacidad {
    private let cliente: ClienteApi

    init(cliente: ClienteApi) { self.cliente = cliente }

    /// 404 = el plantel no ha publicado su aviso de privacidad.
    func avisoVigente(tenantId: String) async throws -> AvisoDePrivacidadDto {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/privacidad/aviso-vigente")
        return try decodificar(AvisoDePrivacidadDto.self, datos)
    }

    func consentimientos(tenantId: String) async throws -> [ConsentimientoDto] {
        let datos = try await cliente.obtener("tenants/\(segmento(tenantId))/familia/consentimientos")
        return try decodificar([ConsentimientoDto].self, datos)
    }

    /// La respuesta es la fila nueva; no se lee: la pantalla vuelve a pedir la lista para decir lo que el servidor tiene.
    func otorgar(tenantId: String, cuerpo: PeticionConsentimiento) async throws {
        _ = try await cliente.publicar("tenants/\(segmento(tenantId))/familia/consentimientos", cuerpo: cuerpo)
    }

    func revocar(tenantId: String, id: String) async throws {
        _ = try await cliente.publicar(
            "tenants/\(segmento(tenantId))/familia/consentimientos/\(segmento(id))/revocar",
            cuerpo: CuerpoVacio()
        )
    }
}

// MARK: - Cocina compartida

/// El identificador de plantel entra en la ruta, así que se codifica. Hoy son
/// cuid y no lo necesitan; el día que sea otra cosa, esto ya está puesto.
func segmento(_ valor: String) -> String {
    valor.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? valor
}

private func decodificar<T: Decodable>(_ tipo: T.Type, _ datos: Data) throws -> T {
    do {
        return try JSONDecoder().decode(tipo, from: datos)
    } catch {
        throw ErrorApi.decodificacion(error)
    }
}
