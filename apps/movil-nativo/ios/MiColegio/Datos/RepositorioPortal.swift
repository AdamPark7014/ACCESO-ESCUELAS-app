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
    /// Si ESTE tutor puede firmar permisos por el hijo (`familia/hijos` → `tutores[0].puedeConsentir`).
    var puedeConsentir: Bool = false
    /// «madre», «abuela»…
    var parentesco: String? = nil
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
    /// La cuota de acceso: un cargo por cobro. Devuelve la dirección de la pasarela.
    func pagarCuota(tenantId: String, cargoId: String, medio: String) async throws -> String
    /// Los mismos estados que `estadoDePago`.
    func estadoDeCuota(tenantId: String, cargoId: String) async throws -> String
    /// Los grupos del maestro con quién ha entrado hoy (solo lectura).
    func jornadaDelMaestro(tenantId: String, ahora: Date) async throws -> JornadaDelMaestro

    /// El pase a mano: marca presente a un alumno que el lector no vio. Con motivo; avisa a la familia de que entró.
    func marcarPresente(tenantId: String, alumnoId: String, motivo: String) async throws -> ResultadoDelPase

    /// Los pasos por la puerta de un día de calendario del colegio («YYYY-MM-DD»), solo de los hijos de la sesión.
    func pasosDelDia(tenantId: String, fecha: String) async throws -> [MarcajeDelDia]

    // MARK: Avisos a la familia

    /// Las últimas 100 notificaciones del tutor, tal como salen del servidor (la app filtra las suyas).
    func avisos(tenantId: String) async throws -> [AvisoDelPortal]
    func marcarAvisoLeido(tenantId: String, avisoId: String) async throws
    func preferenciasDeAviso(tenantId: String) async throws -> [PreferenciaDeAviso]
    func guardarPreferencia(tenantId: String, tipo: String, canales: [String]) async throws -> PreferenciaDeAviso
    func restablecerPreferencia(tenantId: String, tipo: String) async throws -> PreferenciaDeAviso

    // MARK: Justificantes

    func justificantes(tenantId: String) async throws -> [Justificante]
    func avisarAusencia(
        tenantId: String, alumnoId: String, desde: String, hasta: String, categoria: String, nota: String?
    ) async throws -> Justificante
    func subirComprobante(tenantId: String, justificanteId: String, archivo: ArchivoPorSubir) async throws
    func quitarJustificante(tenantId: String, justificanteId: String) async throws

    // MARK: Privacidad y rostro

    /// El aviso vigente (`nil` si el plantel no ha publicado uno) y los permisos firmados por este tutor.
    func privacidad(tenantId: String) async throws -> PrivacidadDeLaFamilia
    func autorizarRostro(tenantId: String, alumnoId: String) async throws
    func retirarPermisos(tenantId: String, permisoIds: [String]) async throws
}

/// Un archivo ya leído en memoria, listo para subirse como comprobante.
struct ArchivoPorSubir: Equatable {
    let nombre: String
    let tipo: String
    let datos: Data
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
    private let cuota: ApiCuota
    private let maestro: ApiMaestro
    // Con otro nombre que sus métodos (`avisos(tenantId:)`…): así `avisos.algo` nunca es ambiguo.
    private let apiAvisos: ApiAvisos
    private let apiJustificantes: ApiJustificantes
    private let apiPrivacidad: ApiPrivacidad

    init(
        almacen: AlmacenDeSesion,
        acceso: ApiAcceso = ApiAcceso(),
        familia: ApiFamilia? = nil,
        colegiaturas: ApiColegiaturas? = nil,
        avisos: ApiAvisos? = nil,
        justificantes: ApiJustificantes? = nil,
        privacidad: ApiPrivacidad? = nil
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
        self.cuota = ApiCuota(cliente: ClienteApi(proveedorDeToken: { almacen.token() }))
        self.maestro = ApiMaestro(cliente: ClienteApi(proveedorDeToken: { almacen.token() }))
        self.apiAvisos = avisos ?? ApiAvisos(cliente: ClienteApi(proveedorDeToken: { almacen.token() }))
        self.apiJustificantes = justificantes ?? ApiJustificantes(cliente: ClienteApi(proveedorDeToken: { almacen.token() }))
        self.apiPrivacidad = privacidad ?? ApiPrivacidad(cliente: ClienteApi(proveedorDeToken: { almacen.token() }))
    }

    func pasosDelDia(tenantId: String, fecha: String) async throws -> [MarcajeDelDia] {
        try await familia.asistenciaDelDia(tenantId: tenantId, fecha: fecha).map {
            MarcajeDelDia(
                alumnoId: $0.alumnoId,
                ocurrioEn: $0.ocurrioEn,
                sentido: $0.sentido,
                clasificacion: $0.clasificacion,
                origen: $0.origen
            )
        }
    }

    func avisos(tenantId: String) async throws -> [AvisoDelPortal] {
        try await apiAvisos.notificaciones(tenantId: tenantId).map { $0.aDominio() }
    }

    func marcarAvisoLeido(tenantId: String, avisoId: String) async throws {
        try await apiAvisos.marcarLeida(tenantId: tenantId, id: avisoId)
    }

    func preferenciasDeAviso(tenantId: String) async throws -> [PreferenciaDeAviso] {
        try await apiAvisos.preferencias(tenantId: tenantId).map { $0.aDominio() }
    }

    func guardarPreferencia(tenantId: String, tipo: String, canales: [String]) async throws -> PreferenciaDeAviso {
        try await apiAvisos.guardarPreferencia(tenantId: tenantId, tipo: tipo, canales: canales).aDominio()
    }

    func restablecerPreferencia(tenantId: String, tipo: String) async throws -> PreferenciaDeAviso {
        try await apiAvisos.restablecerPreferencia(tenantId: tenantId, tipo: tipo).aDominio()
    }

    func justificantes(tenantId: String) async throws -> [Justificante] {
        try await apiJustificantes.listar(tenantId: tenantId).map { $0.aDominio() }
    }

    func avisarAusencia(
        tenantId: String, alumnoId: String, desde: String, hasta: String, categoria: String, nota: String?
    ) async throws -> Justificante {
        let cuerpo = PeticionJustificante(
            alumnoId: alumnoId, desde: desde, hasta: hasta, categoria: categoria, notaReservada: nota
        )
        return try await apiJustificantes.registrar(tenantId: tenantId, cuerpo: cuerpo).aDominio()
    }

    func subirComprobante(tenantId: String, justificanteId: String, archivo: ArchivoPorSubir) async throws {
        try await apiJustificantes.subirComprobante(
            tenantId: tenantId, id: justificanteId, nombre: archivo.nombre, tipo: archivo.tipo, datos: archivo.datos
        )
    }

    func quitarJustificante(tenantId: String, justificanteId: String) async throws {
        try await apiJustificantes.quitar(tenantId: tenantId, id: justificanteId)
    }

    func privacidad(tenantId: String) async throws -> PrivacidadDeLaFamilia {
        async let permisos = apiPrivacidad.consentimientos(tenantId: tenantId)
        // Un 404 no es un fallo: el plantel todavía no publica su aviso y entonces no hay nada que autorizar.
        let aviso: AvisoDePrivacidad?
        do {
            aviso = try await apiPrivacidad.avisoVigente(tenantId: tenantId).aDominio()
        } catch {
            if Colegiaturas.codigo(de: error) == 404 { aviso = nil } else { throw error }
        }
        return PrivacidadDeLaFamilia(aviso: aviso, permisos: try await permisos.map { $0.aDominio() })
    }

    func autorizarRostro(tenantId: String, alumnoId: String) async throws {
        try await apiPrivacidad.otorgar(
            tenantId: tenantId,
            cuerpo: PeticionConsentimiento(alumnoId: alumnoId, proposito: Privacidad.propositoRostro)
        )
    }

    func retirarPermisos(tenantId: String, permisoIds: [String]) async throws {
        // Uno por uno: si uno falla, los que ya se retiraron quedan retirados y la pantalla vuelve a leer el estado real.
        for id in permisoIds { try await apiPrivacidad.revocar(tenantId: tenantId, id: id) }
    }

    func marcarPresente(tenantId: String, alumnoId: String, motivo: String) async throws -> ResultadoDelPase {
        let r = try await maestro.marcarPresente(
            tenantId: tenantId,
            cuerpo: PeticionPaseManual(alumnoIds: [alumnoId], motivo: motivo)
        )
        return ResultadoDelPase(
            creados: r.creados ?? 0,
            yaTenian: r.yaTenianPaso?.count ?? 0,
            familiasAvisadas: r.familiasAvisadas ?? 0
        )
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
        let cuenta = try await colegiaturas.estadoDeCuenta(tenantId: tenantId).aDominio()
        guard almacen.leer()?.rol == "TUTOR" else { return cuenta }
        do {
            return cuenta.conCuota(try await cuota.cuota(tenantId: tenantId))
        } catch {
            // Con 404 (un servidor sin esta ruta todavía) o 403 no hay cuota que enseñar. Cualquier otro fallo sí es
            // un fallo: enseñar solo la mitad diría «Al corriente» a quien debe.
            let codigo = Colegiaturas.codigo(de: error)
            if codigo == 404 || codigo == 403 { return cuenta }
            throw error
        }
    }

    func pagarCuota(tenantId: String, cargoId: String, medio: String) async throws -> String {
        try await cuota.pagar(tenantId: tenantId, cargoId: cargoId, medio: medio)
    }

    func estadoDeCuota(tenantId: String, cargoId: String) async throws -> String {
        try await cuota.estado(tenantId: tenantId, cargoId: cargoId)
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
                    cierre: cierrePorNivel[hijo.nivel],
                    puedeConsentir: hijo.tutores?.first?.puedeConsentir ?? false,
                    parentesco: hijo.tutores?.first?.parentesco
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
