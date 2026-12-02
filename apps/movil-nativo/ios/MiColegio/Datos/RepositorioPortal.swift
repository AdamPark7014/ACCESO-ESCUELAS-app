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

/// De dónde salen los datos del portal.
///
/// Se inyecta por constructor —no se construye desde dentro del modelo de
/// estado— para que ese modelo se pueda probar sin red y sin llavero. En NEXARA
/// los repositorios son singletons (`ApiClient.shared`) que las vistas usan
/// directamente, y el resultado son ~45 000 líneas de Swift sin una sola
/// prueba; aquí se paga la ceremonia de un protocolo a cambio de poder probar
/// la decisión.
protocol FuenteDelPortal {
    func entrar(correo: String, contrasena: String) async throws -> Sesion
    func diaDeLaFamilia(tenantId: String, ahora: Date) async throws -> DiaDeLaFamilia
    func cuentaDeLaFamilia(tenantId: String) async throws -> CuentaDeLaFamilia
    /// Crea la sesión de cobro; la app abre la dirección en el navegador.
    func pagar(tenantId: String, cargoIds: [String], medio: String) async throws -> InicioDePago
    /// `PAGADO`, `PENDIENTE`, `CANCELADO`, `FALLIDO`…
    func estadoDePago(tenantId: String, pagoId: String) async throws -> String
    /// Lo que sigue, calificaciones nuevas y promedios del alumno con cuenta propia.
    func clasesDelAlumno(tenantId: String) async throws -> ClasesDelAlumno
    /// Manda un intento; devuelve el recibo y si llegó tarde.
    func entregar(tenantId: String, tareaId: String, archivos: [ArchivoParaSubir], texto: String?) async throws -> ReciboDeEntrega
}

/// Un archivo ya leído del teléfono, listo para subir.
struct ArchivoParaSubir: Equatable {
    let nombre: String
    let tipo: String
    let datos: Data
}

struct ReciboDeEntrega: Equatable {
    let recibo: String
    let tarde: Bool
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
    private let miAula: ApiMiAula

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
        self.miAula = ApiMiAula(cliente: ClienteApi(proveedorDeToken: { almacen.token() }))
    }

    func clasesDelAlumno(tenantId: String) async throws -> ClasesDelAlumno {
        // Los promedios pueden fallar sin tumbar lo urgente (lo que sigue).
        let sigue = try await miAula.loQueSigue(tenantId: tenantId)
        let promedios = try? await miAula.promedios(tenantId: tenantId)
        return sigue.aDominio(promedios: promedios)
    }

    func entregar(tenantId: String, tareaId: String, archivos: [ArchivoParaSubir], texto: String?) async throws -> ReciboDeEntrega {
        let partes = archivos.map {
            ClienteApi.ParteArchivo(campo: "archivos", nombre: $0.nombre, tipo: $0.tipo, datos: $0.datos)
        }
        let r = try await miAula.entregar(tenantId: tenantId, tareaId: tareaId, archivos: partes, texto: texto)
        return ReciboDeEntrega(recibo: r.recibo, tarde: r.tarde ?? false)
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

    func entrar(correo: String, contrasena: String) async throws -> Sesion {
        let r = try await acceso.entrar(
            PeticionAcceso(
                email: correo.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(),
                password: contrasena
            )
        )
        let sesion = Sesion(
            token: r.accessToken,
            usuarioId: r.usuario.id,
            correo: r.usuario.email,
            nombre: r.usuario.nombre,
            rol: r.usuario.rol,
            tenantId: r.usuario.tenantId,
            tutorId: r.usuario.tutorId
        )
        almacen.guardar(sesion)
        return sesion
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
