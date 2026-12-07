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
    /// Id del grupo (para cruzar sus tareas). Espejo de `HijoDelPortal.grupoId` de Android.
    var grupoId: String? = nil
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
    /// Lo escolar de cada hijo para la portada: lo que sigue, promedios y días sin entrada. Cada parte falla sola.
    func resumenDeLosHijos(tenantId: String, hijos: [HijoConSuDia]) async -> [String: ResumenDelHijo]
    /// La ficha médica de un hijo (se pide al abrirla).
    func fichaMedica(tenantId: String, alumnoId: String) async throws -> FichaDelHijo
    func horario(tenantId: String, mio: Bool) async throws -> [BloqueHorario]
    func reportes(tenantId: String) async throws -> [ReporteDelHijo]
    func enterado(tenantId: String, id: String) async throws
    func cuentaDeLaFamilia(tenantId: String) async throws -> CuentaDeLaFamilia
    /// Crea la sesión de cobro; la app abre la dirección en el navegador.
    func pagar(tenantId: String, cargoIds: [String], medio: String) async throws -> InicioDePago
    /// `PAGADO`, `PENDIENTE`, `CANCELADO`, `FALLIDO`…
    func estadoDePago(tenantId: String, pagoId: String) async throws -> String
    /// Lo que sigue, calificaciones nuevas y promedios del alumno con cuenta propia.
    func clasesDelAlumno(tenantId: String) async throws -> ClasesDelAlumno
    /// «Mis calificaciones»: cada tarea del periodo con lo publicado y el promedio en vivo (A-03).
    func calificacionesDelAlumno(tenantId: String) async throws -> MisCalificaciones
    /// «Mis avisos»: los de la cuenta del alumno, no los de su familia (A-01).
    func avisosDelAlumno(tenantId: String) async throws -> [AvisoDelPortal]
    func marcarAvisoLeido(tenantId: String, avisoId: String) async throws
    /// «Mi boleta»: sus boletas publicadas, de cualquier nivel (decisión del 05-12-2026 19:59 UTC).
    func boletasDelAlumno(tenantId: String) async throws -> [BoletaPropia]
    /// Lo mismo de un hijo, para su familia: lo que sigue, calificaciones y boletas publicadas.
    func clasesDeHijo(tenantId: String, alumnoId: String) async throws -> ClasesDelAlumno
    func calificacionesDeHijo(tenantId: String, alumnoId: String) async throws -> MisCalificaciones
    func boletasDeHijo(tenantId: String, alumnoId: String) async throws -> [BoletaPropia]
    /// Manda un intento; devuelve el recibo y si llegó tarde.
    func entregar(tenantId: String, tareaId: String, archivos: [ArchivoParaSubir], texto: String?) async throws -> ReciboDeEntrega
    /// La tarea a pantalla completa: instrucciones, puntos, material y lo hablado con el maestro.
    func detalleDeTarea(tenantId: String, cursoId: String?, tareaId: String) async throws -> DetalleDeTarea
    /// Devuelve toda la conversación de esa tarea, ya con el mensaje nuevo (así contesta el servidor).
    func escribirAlMaestro(tenantId: String, tareaId: String, cuerpo: String) async throws -> [ComentarioDeTarea]
    /// Baja el archivo de un material a la carpeta temporal de la app, listo para QuickLook.
    func bajarMaterial(tenantId: String, material: MaterialDeTarea) async throws -> ArchivoDescargado
    /// Los grupos del maestro con el pase de hoy y lo que falta calificar.
    func jornadaDelMaestro(tenantId: String, ahora: Date) async throws -> JornadaDelMaestro
    /// Marca presentes a mano (con motivo); devuelve cuántos se crearon y cuántos ya tenían paso.
    func marcarPresentes(tenantId: String, fecha: String, alumnoIds: [String], motivo: String) async throws -> (creados: Int, yaTenian: Int)
    /// Quién entregó una tarea y quién no, con su nota, para calificar desde el teléfono.
    func entregasDeLaTarea(tenantId: String, tareaId: String) async throws -> EntregasParaCalificar
    /// Pone la nota y/o la retroalimentación de un alumno. Sabe si va a la entrega
    /// o al intento; devuelve lo que el servidor dejó guardado.
    func calificar(tenantId: String, tareaId: String, fila: FilaParaCalificar, cambios: PorGuardar) async throws -> CalificacionGuardada
}

/// La entrega no tiene nada que calificar desde aquí (sin entrega o sin intentos).
enum ErrorCalificar: Error { case sinNada }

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
        self.miAula = ApiMiAula(cliente: ClienteApi(proveedorDeToken: { almacen.token() }))
        self.maestro = ApiMaestro(cliente: ClienteApi(proveedorDeToken: { almacen.token() }))
    }

    func horario(tenantId: String, mio: Bool) async throws -> [BloqueHorario] {
        try await familia.horario(tenantId: tenantId, mio: mio).map {
            BloqueHorario(id: $0.id, dia: $0.dia, inicio: $0.inicio, fin: $0.fin, aula: $0.aula ?? "",
                          materia: $0.curso.nombre, grupo: $0.grupo?.nombre ?? "", docentes: $0.docentes ?? [], cursoId: $0.curso.id ?? "")
        }
    }

    func reportes(tenantId: String) async throws -> [ReporteDelHijo] {
        try await familia.incidencias(tenantId: tenantId).map {
            ReporteDelHijo(id: $0.id, alumno: $0.alumno.nombre, tipo: $0.tipo, gravedad: $0.gravedad, ocurrioEn: $0.ocurrioEn,
                           descripcion: $0.descripcion ?? "", medidas: $0.medidas ?? "", estado: $0.estado,
                           cierre: $0.cierre ?? "", enterado: $0.enteradoEn != nil)
        }
    }

    func enterado(tenantId: String, id: String) async throws {
        try await familia.enterado(tenantId: tenantId, id: id)
    }

    func fichaMedica(tenantId: String, alumnoId: String) async throws -> FichaDelHijo {
        let f = try await familia.fichaMedica(tenantId: tenantId, alumnoId: alumnoId)
        return FichaDelHijo(
            alumnoId: f.alumnoId,
            tipoSangre: f.tipoSangre,
            alergias: (f.alergias ?? []).map { AlergiaDelHijo(sustancia: $0.sustancia, reaccion: $0.reaccion ?? "", gravedad: $0.gravedad ?? "LEVE") },
            padecimientos: f.padecimientos ?? "",
            medicamentos: (f.medicamentos ?? []).map { MedicamentoDelHijo(nombre: $0.nombre, dosis: $0.dosis ?? "", horario: $0.horario ?? "") },
            indicaciones: f.indicaciones ?? "",
            contactos: (f.contactos ?? []).map {
                ContactoDeEmergencia(nombre: $0.nombre, parentesco: $0.parentesco ?? "", telefono: $0.telefono, puedeRecoger: $0.puedeRecoger ?? false)
            },
            seguroAseguradora: f.seguroAseguradora,
            seguroPoliza: f.seguroPoliza,
            medicoNombre: f.medicoNombre,
            medicoTelefono: f.medicoTelefono,
            actualizadaEn: f.actualizadaEn
        )
    }

    func jornadaDelMaestro(tenantId: String, ahora: Date) async throws -> JornadaDelMaestro {
        // El día es el del colegio, no el del teléfono.
        let zona = RelojEscolar.zonaOSuplente((try? await maestro.jornada(tenantId: tenantId))?.zona)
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
                    let conAlerta = Set(activos.filter { $0.alertaMedica ?? false }.map { $0.id })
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
                        alumnos: PaseDeLista.lista(alumnos, marcajes, conAlertaMedica: conAlerta)
                    )
                }
            }
            for try await g in grupo { grupos.append(g) }
        }
        // Si falla, `nil`: no es lo mismo que «nada por calificar».
        let bandeja = try? await maestro.miBandeja(tenantId: tenantId)
        // Su horario para «ahora / siguiente clase» y la semana; si falla, la portada lo dice y sigue.
        let horario = try? await self.horario(tenantId: tenantId, mio: true)
        return JornadaDelMaestro(
            fecha: fecha,
            grupos: PaseDeLista.ordenarPorNombre(grupos),
            porCalificar: bandeja.map { lista in
                PaseDeLista.colaPorCalificar(lista.map {
                    TareaPorCalificar(tareaId: $0.id, titulo: $0.titulo, curso: $0.curso, grupo: $0.grupo,
                                      porCalificar: $0.porCalificar ?? 0, venceEn: $0.venceEn)
                })
            },
            finDeSemana: RelojEscolar.esFinDeSemana(zona: zona, ahora: ahora),
            horario: horario,
            zona: zona.identifier
        )
    }

    func entregasDeLaTarea(tenantId: String, tareaId: String) async throws -> EntregasParaCalificar {
        // La zona del colegio decide qué día fue «entregó el 3 de dic»; si falla, la de respaldo.
        async let jornada = try? self.maestro.jornada(tenantId: tenantId)
        let r = try await maestro.entregasDeTarea(tenantId: tenantId, tareaId: tareaId)
        let zona = RelojEscolar.zonaOSuplente((await jornada)?.zona)
        return EntregasParaCalificar(
            tareaId: r.tareaId,
            titulo: r.titulo,
            curso: r.curso?.nombre ?? "",
            grupo: r.curso?.grupo?.nombre,
            venceEn: r.venceEn,
            conRubrica: r.rubrica != nil,
            zona: zona,
            filas: (r.filas ?? []).map {
                FilaParaCalificar(
                    alumnoId: $0.alumnoId, nombre: $0.nombre, enElGrupo: $0.enElGrupo ?? true,
                    entregaId: $0.entregaId, entrego: $0.entrego ?? false, enviadaEn: $0.enviadaEn,
                    fueraDePlazo: $0.fueraDePlazo == true,
                    calificacion: $0.calificacion, calificacionBorrador: $0.calificacionBorrador,
                    observacion: $0.observacion, observacionBorrador: $0.observacionBorrador,
                    conIntentos: $0.conIntentos ?? false, devuelta: $0.devuelta ?? false
                )
            }
        )
    }

    func calificar(tenantId: String, tareaId: String, fila: FilaParaCalificar, cambios: PorGuardar) async throws -> CalificacionGuardada {
        let cuerpo = PeticionCalificacion(calificacion: cambios.calificacion, observacion: cambios.observacion)
        let g: CalificacionGuardadaDto
        switch Calificar.destino(fila) {
        case .ultimoIntento:
            let r = try await maestro.intentosDelAlumno(tenantId: tenantId, tareaId: tareaId, alumnoId: fila.alumnoId)
            let intentos = (r.intentos ?? []).map { (id: $0.id, numero: $0.numero ?? 1) }
            guard let ultimo = Calificar.ultimoIntento(intentos) else { throw ErrorCalificar.sinNada }
            g = try await maestro.calificarIntento(tenantId: tenantId, intentoId: ultimo, cuerpo)
        case .entrega:
            guard let entregaId = fila.entregaId else { throw ErrorCalificar.sinNada }
            g = try await maestro.calificarEntrega(tenantId: tenantId, tareaId: tareaId, entregaId: entregaId, cuerpo)
        case .ninguno:
            throw ErrorCalificar.sinNada
        }
        return CalificacionGuardada(
            calificacion: g.calificacion, calificacionBorrador: g.calificacionBorrador,
            observacion: g.observacion, observacionBorrador: g.observacionBorrador
        )
    }

    func marcarPresentes(tenantId: String, fecha: String, alumnoIds: [String], motivo: String) async throws -> (creados: Int, yaTenian: Int) {
        let r = try await maestro.paseManual(
            tenantId: tenantId,
            PeticionPaseManual(alumnoIds: alumnoIds, fecha: fecha, sentido: "ENTRADA",
                               motivo: motivo.trimmingCharacters(in: .whitespacesAndNewlines))
        )
        return (r.creados ?? 0, r.yaTenianPaso?.count ?? 0)
    }

    func clasesDelAlumno(tenantId: String) async throws -> ClasesDelAlumno {
        // Los promedios pueden fallar sin tumbar lo urgente (lo que sigue).
        let sigue = try await miAula.loQueSigue(tenantId: tenantId)
        let promedios = try? await miAula.promedios(tenantId: tenantId)
        return sigue.aDominio(promedios: promedios)
    }

    func calificacionesDelAlumno(tenantId: String) async throws -> MisCalificaciones {
        try await miAula.calificaciones(tenantId: tenantId).aDominio()
    }

    func avisosDelAlumno(tenantId: String) async throws -> [AvisoDelPortal] {
        try await miAula.avisos(tenantId: tenantId).map { $0.aDominio() }
    }

    func boletasDelAlumno(tenantId: String) async throws -> [BoletaPropia] {
        try await miAula.boletas(tenantId: tenantId).map { $0.aDominio() }
    }

    func resumenDeLosHijos(tenantId: String, hijos: [HijoConSuDia]) async -> [String: ResumenDelHijo] {
        async let acumulado = try? await self.familia.acumulado(tenantId: tenantId)
        // En universidad el alumno decide quién ve sus datos: ni se pregunta.
        var clases: [String: ClasesDelAlumno] = [:]
        await withTaskGroup(of: (String, ClasesDelAlumno?).self) { grupo in
            for h in hijos where h.nivel != "UNIVERSIDAD" {
                grupo.addTask { (h.alumnoId, try? await self.clasesDeHijo(tenantId: tenantId, alumnoId: h.alumnoId)) }
            }
            for await (id, c) in grupo { clases[id] = c }
        }
        let porAlumno = Dictionary((await acumulado ?? []).map { ($0.alumnoId, $0.aDominio()) }, uniquingKeysWith: { a, _ in a })
        var r: [String: ResumenDelHijo] = [:]
        for h in hijos { r[h.alumnoId] = ResumenDelHijo(clases: clases[h.alumnoId], acumulado: porAlumno[h.alumnoId]) }
        return r
    }

    func clasesDeHijo(tenantId: String, alumnoId: String) async throws -> ClasesDelAlumno {
        let sigue = try await miAula.loQueSigueDeHijo(tenantId: tenantId, alumnoId: alumnoId)
        let promedios = try? await miAula.promediosDeHijo(tenantId: tenantId, alumnoId: alumnoId)
        return sigue.aDominio(promedios: promedios)
    }

    func calificacionesDeHijo(tenantId: String, alumnoId: String) async throws -> MisCalificaciones {
        try await miAula.calificacionesDeHijo(tenantId: tenantId, alumnoId: alumnoId).aDominio()
    }

    func boletasDeHijo(tenantId: String, alumnoId: String) async throws -> [BoletaPropia] {
        try await miAula.boletasDeHijo(tenantId: tenantId, alumnoId: alumnoId).map { $0.aDominio() }
    }

    func marcarAvisoLeido(tenantId: String, avisoId: String) async throws {
        try await miAula.marcarAvisoLeido(tenantId: tenantId, avisoId: avisoId)
    }

    func entregar(tenantId: String, tareaId: String, archivos: [ArchivoParaSubir], texto: String?) async throws -> ReciboDeEntrega {
        let partes = archivos.map {
            ClienteApi.ParteArchivo(campo: "archivos", nombre: $0.nombre, tipo: $0.tipo, datos: $0.datos)
        }
        let r = try await miAula.entregar(tenantId: tenantId, tareaId: tareaId, archivos: partes, texto: texto)
        return ReciboDeEntrega(recibo: r.recibo, tarde: r.tarde ?? false)
    }

    func detalleDeTarea(tenantId: String, cursoId: String?, tareaId: String) async throws -> DetalleDeTarea {
        // Lo hablado puede fallar sin tumbar las instrucciones, y al revés no: sin curso no hay tarea que enseñar.
        async let hablado: [PrivadoDto]? = try? miAula.privados(tenantId: tenantId, tareaId: tareaId)
        let curso: CursoDeTareaDto? = try await cursoId.asyncMap { try await miAula.cursoDeTarea(tenantId: tenantId, cursoId: $0) }
        let tarea = curso?.tareas?.first { $0.id == tareaId }
        let vigentes = (curso?.docentes ?? []).filter { $0.hasta == nil }
        let titular = vigentes.first { $0.papel == "TITULAR" } ?? vigentes.first
        let descripcion = tarea?.descripcion?.trimmingCharacters(in: .whitespacesAndNewlines)
        return DetalleDeTarea(
            tareaId: tareaId,
            docente: titular?.usuario?.nombre,
            descripcion: descripcion?.isEmpty == false ? descripcion : nil,
            puntos: tarea?.puntos,
            intentosMax: tarea?.intentosMax,
            materiales: (curso?.materiales ?? [])
                .filter { $0.tareaId == nil || $0.tareaId == tareaId }
                .map { m in
                    let titulo = (m.titulo ?? "").trimmingCharacters(in: .whitespaces)
                    return MaterialDeTarea(id: m.id, titulo: titulo.isEmpty ? (m.nombreArchivo ?? "Material") : titulo, url: m.url,
                                           nombreArchivo: m.nombreArchivo, tipoArchivo: m.tipoArchivo, bytes: m.bytes,
                                           deLaTarea: m.tareaId == tareaId)
                },
            comentarios: (await hablado ?? []).map { $0.aComentario() },
            comentariosFallaron: await hablado == nil
        )
    }

    func escribirAlMaestro(tenantId: String, tareaId: String, cuerpo: String) async throws -> [ComentarioDeTarea] {
        try await miAula.escribirPrivado(tenantId: tenantId, tareaId: tareaId, cuerpo: cuerpo).map { $0.aComentario() }
    }

    func bajarMaterial(tenantId: String, material: MaterialDeTarea) async throws -> ArchivoDescargado {
        let datos = try await miAula.archivoDeMaterial(tenantId: tenantId, materialId: material.id)
        let nombre = Comunicados.nombreParaGuardar(nombre: material.nombreArchivo ?? material.titulo, tipo: material.tipoArchivo ?? "")
        // Una carpeta por descarga, como los adjuntos de comunicados: borrarla borra el archivo y nada más.
        let carpeta = FileManager.default.temporaryDirectory
            .appendingPathComponent("materiales", isDirectory: true)
            .appendingPathComponent(UUID().uuidString, isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: carpeta, withIntermediateDirectories: true)
            let destino = carpeta.appendingPathComponent(nombre, isDirectory: false)
            try datos.write(to: destino, options: [.atomic, .completeFileProtection])
            return ArchivoDescargado(url: destino, nombre: nombre)
        } catch {
            try? FileManager.default.removeItem(at: carpeta)
            throw ErrorApi.transporte(error)
        }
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
                    cierre: cierrePorNivel[hijo.nivel],
                    grupoId: hijo.grupo?.id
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

private extension PrivadoDto {
    func aComentario() -> ComentarioDeTarea {
        let mio = autor?.rol == "ALUMNO"
        return ComentarioDeTarea(id: id, autor: mio ? "Tú" : (autor?.nombre ?? "Tu maestro"), cuerpo: cuerpo, creadoEn: creadoEn, mio: mio)
    }
}

private extension Optional {
    func asyncMap<T>(_ f: (Wrapped) async throws -> T) async rethrows -> T? {
        guard let v = self else { return nil }
        return try await f(v)
    }
}
