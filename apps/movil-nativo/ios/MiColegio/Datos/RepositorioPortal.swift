import Foundation

/// Un hijo con lo que hoy se sabe de él.
struct HijoConSuDia: Equatable {
    let alumnoId: String
    let nombre: String
    let grupo: String?
    let nivel: String
    let marcajes: [MarcajeDelDia]
    /// Hora de cierre de entrada de SU nivel, «HH:MM». `nil` = sin configurar.
    let cierre: String?
}

/// Lo que la pantalla necesita para pintar el día entero.
struct DiaDeLaFamilia: Equatable {
    let zona: TimeZone
    let hijos: [HijoConSuDia]
}

/// Lo que contesta el servidor al correo y la contraseña.
enum ResultadoDeEntrada: Equatable {
    case entro(Sesion)
    /// La cuenta tiene verificación en dos pasos: falta el código de la aplicación (o uno de respaldo).
    case pideCodigo(desafio: String)
    /// El colegio exige la verificación a esta cuenta y aún no la activa: con esa sesión el servidor contesta 403 a
    /// todo salvo al alta, así que no se guarda. El alta se hace una vez desde la web.
    case activarEnLaWeb
}

protocol FuenteDelPortal {
    func entrar(correo: String, contrasena: String) async throws -> ResultadoDeEntrada
    /// Canjea el desafío con el código de la aplicación o, si `esRespaldo`, con un código de respaldo.
    func segundoPaso(desafio: String, codigo: String, esRespaldo: Bool) async throws -> Sesion
    /// Pide el enlace para crear una contraseña nueva (`POST /auth/recuperar`).
    func recuperar(correo: String) async throws
    func diaDeLaFamilia(tenantId: String, ahora: Date) async throws -> DiaDeLaFamilia
    /// Los días sin entrada del periodo de cada hijo (`familia/acumulado`). Vacío si no se pudo saber: nunca ceros inventados.
    func acumuladoDeLosHijos(tenantId: String) async -> [String: AcumuladoDelHijo]
    func cuentaDeLaFamilia(tenantId: String) async throws -> CuentaDeLaFamilia
    /// Crea la sesión de cobro; la app abre la dirección en el navegador.
    func pagar(tenantId: String, cargoIds: [String], medio: String) async throws -> InicioDePago
    /// `PAGADO`, `PENDIENTE`, `CANCELADO`, `FALLIDO`…
    func estadoDePago(tenantId: String, pagoId: String) async throws -> String
    /// Los grupos del maestro con quién ha entrado hoy (solo lectura).
    func jornadaDelMaestro(tenantId: String, ahora: Date) async throws -> JornadaDelMaestro
}

struct InicioDePago: Equatable {
    let pagoId: String
    let url: String
}

final class RepositorioPortal: FuenteDelPortal {

    private let almacen: AlmacenDeSesion
    private let acceso: ApiAcceso
    private let familia: ApiFamilia
    private let colegiaturas: ApiColegiaturas
    private let maestro: ApiMaestro

    init(
        almacen: AlmacenDeSesion,
        acceso: ApiAcceso = ApiAcceso(),
        familia: ApiFamilia? = nil,
        colegiaturas: ApiColegiaturas? = nil
    ) {
        self.almacen = almacen
        self.acceso = acceso
        /* El cliente autenticado se arma aquí y no en el valor por omisión del
           parámetro, porque necesita leer del almacén y el almacén llega por
           constructor. `{ almacen.token() }` es una función: se evalúa en cada
           petición, así que después de renovar o de cambiar de cuenta manda el
           token nuevo. Pasarle `almacen.token()` —el valor— habría congelado el
           primero para toda la vida del proceso. */
        self.familia = familia ?? ApiFamilia(
            cliente: ClienteApi(proveedorDeToken: { almacen.token() })
        )
        self.colegiaturas = colegiaturas ?? ApiColegiaturas(
            cliente: ClienteApi(proveedorDeToken: { almacen.token() })
        )
        self.maestro = ApiMaestro(cliente: ClienteApi(proveedorDeToken: { almacen.token() }))
    }

    func jornadaDelMaestro(tenantId: String, ahora: Date) async throws -> JornadaDelMaestro {
        // El día es el del colegio, no el del teléfono.
        let jornada = try? await maestro.jornada(tenantId: tenantId)
        let zona = RelojEscolar.zonaOSuplente(jornada?.zona)
        let fecha = RelojEscolar.fechaEscolarDeHoy(zona: zona, ahora: ahora)
        let cursos = try await maestro.misCursos(tenantId: tenantId)
        let porGrupo = Dictionary(grouping: cursos, by: { $0.grupoId })
        var grupos: [GrupoDelMaestro] = []
        // Una petición por grupo, no por alumno.
        try await withThrowingTaskGroup(of: GrupoDelMaestro.self) { grupo in
            for (gid, cs) in porGrupo {
                grupo.addTask {
                    async let roster = self.maestro.roster(tenantId: tenantId, grupoId: gid)
                    async let pasos = self.maestro.asistencia(tenantId: tenantId, fecha: fecha, grupoId: gid)
                    let activos = try await roster.filter { $0.activo ?? true }
                    let alumnos = activos.map { (id: $0.id, nombre: $0.persona.nombre) }
                    let marcajes = try await pasos.map {
                        PasoDelAlumno(alumnoId: $0.alumnoId, ocurrioEn: $0.ocurrioEn, sentido: $0.sentido,
                                      clasificacion: $0.clasificacion, origen: $0.origen)
                    }
                    var materias: [String] = []
                    for c in cs {
                        let m = c.materia?.nombre ?? c.nombre
                        if !materias.contains(m) { materias.append(m) }
                    }
                    return GrupoDelMaestro(
                        grupoId: gid,
                        nombre: cs.first?.grupo?.nombre ?? "Sin grupo",
                        materias: materias,
                        alumnos: PaseDeLista.lista(alumnos, marcajes)
                    )
                }
            }
            for try await g in grupo { grupos.append(g) }
        }
        let cierres = (jornada?.niveles ?? []).compactMap { $0.entradaHasta }
        return JornadaDelMaestro(
            fecha: fecha,
            grupos: PaseDeLista.ordenarPorNombre(grupos),
            finDeSemana: RelojEscolar.esFinDeSemana(zona: zona, ahora: ahora),
            zona: zona.identifier,
            cierreDeEntrada: PortadaDelMaestro.cierreMasTemprano(cierres)
        )
    }

    func acumuladoDeLosHijos(tenantId: String) async -> [String: AcumuladoDelHijo] {
        let filas = (try? await familia.acumulado(tenantId: tenantId)) ?? []
        return Dictionary(filas.map { ($0.alumnoId, $0.aDominio()) }, uniquingKeysWith: { a, _ in a })
    }

    func cuentaDeLaFamilia(tenantId: String) async throws -> CuentaDeLaFamilia {
        try await colegiaturas.estadoDeCuenta(tenantId: tenantId).aDominio()
    }

    func pagar(tenantId: String, cargoIds: [String], medio: String) async throws -> InicioDePago {
        let r = try await colegiaturas.pagar(tenantId: tenantId, cargoIds: cargoIds, medio: medio)
        return InicioDePago(pagoId: r.pagoId, url: r.checkoutUrl)
    }

    func estadoDePago(tenantId: String, pagoId: String) async throws -> String {
        try await colegiaturas.estadoDePago(tenantId: tenantId, pagoId: pagoId)
    }

    func entrar(correo: String, contrasena: String) async throws -> ResultadoDeEntrada {
        let r = try await acceso.entrar(
            PeticionAcceso(
                email: correo.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(),
                password: contrasena
            )
        )
        let resultado = try r.aResultado()
        if case let .entro(sesion) = resultado { almacen.guardar(sesion) }
        return resultado
    }

    func segundoPaso(desafio: String, codigo: String, esRespaldo: Bool) async throws -> Sesion {
        let cuerpo = esRespaldo
            ? PeticionSegundoPaso(desafio: desafio, respaldo: codigo)
            : PeticionSegundoPaso(desafio: desafio, codigo: codigo)
        guard case let .entro(sesion) = try await acceso.segundoPaso(cuerpo).aResultado() else {
            throw ErrorDeEntrada.respuestaIncompleta
        }
        almacen.guardar(sesion)
        return sesion
    }

    func recuperar(correo: String) async throws {
        try await acceso.recuperar(
            PeticionRecuperar(email: correo.trimmingCharacters(in: .whitespacesAndNewlines).lowercased())
        )
    }

    /// Los hijos, su jornada y sus pasos de hoy.
    ///
    /// El orden importa: **primero la jornada**, porque de ahí sale la zona del
    /// colegio, y sin la zona no se puede saber qué día pedir. Preguntar la
    /// asistencia con el día del teléfono es el defecto que `RelojEscolar`
    /// existe para evitar.
    ///
    /// Si la jornada falla se sigue con la zona de respaldo y sin hora de
    /// cierre: la pantalla entonces nunca dirá «no llegó», que es la única
    /// degradación honesta —sin hora de corte no hay forma de saber si ya es
    /// tarde—.
    func diaDeLaFamilia(tenantId: String, ahora: Date) async throws -> DiaDeLaFamilia {
        let jornada = try? await familia.jornada(tenantId: tenantId)
        let zona = RelojEscolar.zonaOSuplente(jornada?.zona)

        var cierrePorNivel: [String: String] = [:]
        for nivel in jornada?.niveles ?? [] {
            if let hasta = nivel.entradaHasta {
                cierrePorNivel[nivel.nivel] = hasta
            }
        }

        let hoy = RelojEscolar.fechaEscolarDeHoy(zona: zona, ahora: ahora)
        let hijos = try await familia.hijos(tenantId: tenantId).filter { $0.activo }
        let marcajes = try await familia.asistenciaDelDia(tenantId: tenantId, fecha: hoy)

        let porAlumno = Dictionary(grouping: marcajes, by: { $0.alumnoId })

        return DiaDeLaFamilia(
            zona: zona,
            hijos: hijos.map { hijo in
                HijoConSuDia(
                    alumnoId: hijo.id,
                    nombre: hijo.persona.nombre,
                    grupo: hijo.grupo?.nombre,
                    nivel: hijo.nivel,
                    marcajes: (porAlumno[hijo.id] ?? []).map {
                        MarcajeDelDia(
                            alumnoId: $0.alumnoId,
                            ocurrioEn: $0.ocurrioEn,
                            sentido: $0.sentido,
                            clasificacion: $0.clasificacion,
                            origen: $0.origen
                        )
                    },
                    cierre: cierrePorNivel[hijo.nivel]
                )
            }
        )
    }
}

enum ErrorDeEntrada: Error {
    /// Ni sesión ni desafío: un servidor que no se entiende con esta versión de la app.
    case respuestaIncompleta
}

extension RespuestaAcceso {
    /// La respuesta del login, leída: sesión, o desafío del segundo paso.
    func aResultado() throws -> ResultadoDeEntrada {
        if debeActivar2fa == true { return .activarEnLaWeb }
        if let token = accessToken, let u = usuario {
            return .entro(Sesion(
                token: token,
                usuarioId: u.id,
                correo: u.email,
                nombre: u.nombre,
                rol: u.rol,
                tenantId: u.tenantId,
                tutorId: u.tutorId
            ))
        }
        if requiere2fa == true, let d = desafio, !d.isEmpty { return .pideCodigo(desafio: d) }
        throw ErrorDeEntrada.respuestaIncompleta
    }
}
