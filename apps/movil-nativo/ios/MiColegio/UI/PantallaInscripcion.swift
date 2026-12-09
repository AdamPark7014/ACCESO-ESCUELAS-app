import SwiftUI

struct EstadoInscripcion {
    var datos: MiInscripcion?
    var cargando = false
    var error: String?
    /// El alumno no es universitario (403) o la API no tiene la ruta: el horario no enseña la fila.
    var noAplica = false
    /// Id de la sección o curso que se está moviendo: su botón espera y los demás no se pueden pulsar.
    var ocupado: String?
    /// Aviso de una sola vez (te inscribiste, diste de baja con «Deshacer», o el porqué del rechazo).
    var aviso: AvisoDeInscripcion?
}

/// La inscripción del universitario, espejo de `ModeloInscripcion.kt`. Cada alta y cada baja vuelve a pedir la
/// proyección: lugares, choques y costo los calcula la API. Un toque a la vez (doble toque o sin señal no inscribe dos veces).
/// Lo que cambia el estado corre en el hilo principal; el constructor no, para poder crearlo en `@StateObject`.
final class ModeloInscripcion: ObservableObject {
    @Published private(set) var estado = EstadoInscripcion()

    /// El token se lee en cada petición: por eso vive en una caja.
    private final class CajaDeToken { var leer: () -> String? = { nil } }

    private let fuenteFija: FuenteDeInscripcion?
    private let caja = CajaDeToken()
    private lazy var fuente: FuenteDeInscripcion = fuenteFija
        ?? RepositorioInscripcion(cliente: ClienteApi(proveedorDeToken: { [caja] in caja.leer() }))
    private var tenant = ""

    /// `fuente` solo en pruebas; en la app se arma con el token de la sesión.
    init(fuente: FuenteDeInscripcion? = nil) {
        self.fuenteFija = fuente
    }

    @MainActor
    func cargar(tenantId: String, forzar: Bool = false, token: @escaping () -> String? = { nil }) async {
        caja.leer = token
        if !forzar && tenant == tenantId && (estado.datos != nil || estado.cargando || estado.noAplica) { return }
        tenant = tenantId
        estado.cargando = true
        estado.error = nil
        do {
            estado.datos = try await fuente.ver(tenantId: tenantId)
            estado.noAplica = false
        } catch {
            let c = Colegiaturas.codigo(de: error)
            if c == 403 || c == 404 {
                estado.noAplica = true
            } else {
                estado.error = Colegiaturas.mensaje(de: error, respaldo: "No pudimos traer tu inscripción. Revisa tu conexión.")
            }
        }
        estado.cargando = false
    }

    @MainActor
    func inscribir(seccionId: String, materia: String, nrc: String?) async {
        await mover(seccionId, { [self] in
            try await fuente.inscribir(tenantId: tenant, cursoId: seccionId)
        }, { _, nuevo in
            var p: ProyeccionDeInscripcion?
            if case let .conPeriodo(x)? = nuevo { p = x }
            return AvisoDeInscripcion(texto: Inscripcion.avisoInscrita(materia, nrc: nrc, p))
        })
    }

    /// La baja avisa cuántos créditos quedan y ofrece «Deshacer», que vuelve a pedir la misma sección.
    @MainActor
    func baja(cursoId: String, materia: String, nrc: String?) async {
        await mover(cursoId, { [self] in
            try await fuente.baja(tenantId: tenant, cursoId: cursoId)
        }, { _, nuevo in
            var p: ProyeccionDeInscripcion?
            if case let .conPeriodo(x)? = nuevo { p = x }
            return AvisoDeInscripcion(
                texto: Inscripcion.avisoBaja(materia, p),
                deshacer: Inscripcion.sePuedeDeshacer(p) ? DeshacerBaja(cursoId: cursoId, materia: materia, nrc: nrc) : nil
            )
        })
    }

    /// «Deshacer» del aviso: si alguien tomó el lugar mientras tanto, la API lo dice con su texto.
    @MainActor
    func deshacer(_ d: DeshacerBaja) async {
        await inscribir(seccionId: d.cursoId, materia: d.materia, nrc: d.nrc)
    }

    @MainActor
    private func mover(
        _ id: String,
        _ accion: () async throws -> Int64?,
        _ avisoDe: (Int64?, MiInscripcion?) -> AvisoDeInscripcion
    ) async {
        guard estado.ocupado == nil, !tenant.isEmpty else { return }
        estado.ocupado = id
        estado.aviso = nil
        var total: Int64?
        var fallo: Error?
        do { total = try await accion() } catch { fallo = error }
        // Pase lo que pase, la verdad vuelve de la API (otro alumno pudo tomar el último lugar).
        let nuevo = try? await fuente.ver(tenantId: tenant)
        if let nuevo = nuevo { estado.datos = nuevo }
        estado.ocupado = nil
        if let fallo = fallo {
            estado.aviso = AvisoDeInscripcion(
                texto: Colegiaturas.mensaje(de: fallo, respaldo: "No se pudo completar. Revisa tu conexión e inténtalo otra vez.")
            )
        } else {
            estado.aviso = avisoDe(total, nuevo)
        }
    }

    /// Se llama desde la vista (hilo principal).
    func avisoVisto() { estado.aviso = nil }
}

/// La fila del horario que lleva a la inscripción. Solo aparece con un periodo abierto o próximo.
struct FilaDeInscripcion: View {
    let p: ProyeccionDeInscripcion
    let alAbrir: () -> Void

    var body: some View {
        let resumen = Inscripcion.resumen(p)
        Button(action: alAbrir) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(resumen.0).font(.headline).foregroundColor(Marca.azul)
                    Text(resumen.1).font(.subheadline).foregroundColor(Marca.tinta)
                }
                Spacer(minLength: 8)
                Text("Abrir").font(.subheadline.weight(.semibold)).foregroundColor(Marca.azul)
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundColor(Marca.azul)
            }
            .padding(16)
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .background(Marca.azul.opacity(0.10))
            .clipShape(RoundedRectangle(cornerRadius: 12))
        }
        .buttonStyle(.plain)
        .accessibilityHint("Abre tu inscripción de materias")
    }
}

/// La inscripción a pantalla completa: estado, materias inscritas y materias del plan por semestre.
struct PantallaInscripcion: View {
    @ObservedObject var modelo: ModeloInscripcion
    let tenantId: String
    let token: () -> String?
    @State private var bajaDe: MateriaInscrita?

    private var periodo: String? {
        if case let .conPeriodo(p)? = modelo.estado.datos { return p.periodo }
        return nil
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                // Con datos ya cargados, un error al recargar no tapa la pantalla (igual que Android).
                if let error = modelo.estado.error, modelo.estado.datos == nil {
                    Text(error).foregroundColor(Acceso.denegado)
                    Button("Reintentar") { Task { await modelo.cargar(tenantId: tenantId, forzar: true, token: token) } }
                        .frame(minHeight: 44)
                } else if case let .sinPeriodo(mensaje)? = modelo.estado.datos {
                    EstadoVacio(icono: "calendar", color: Modulo.horario.color, titulo: "No hay inscripción abierta", mensaje: mensaje)
                } else if case let .conPeriodo(p)? = modelo.estado.datos {
                    contenido(p)
                } else {
                    VStack(spacing: 12) {
                        ProgressView()
                        Text("Trayendo tu inscripción…").font(.subheadline).foregroundColor(.secondary)
                    }
                    .frame(maxWidth: .infinity).padding(.top, 32)
                }
            }
            .padding(16)
            .padding(.bottom, 32)
        }
        .background(Marca.fondo)
        .navigationTitle("Inscripción")
        .navigationBarTitleDisplayMode(.inline)
        // El periodo bajo el título, como en Android.
        .toolbar {
            ToolbarItem(placement: .principal) {
                VStack(spacing: 0) {
                    Text("Inscripción").font(.headline)
                    if let periodo = periodo { Text(periodo).font(.caption).foregroundColor(.secondary) }
                }
            }
        }
        // Mientras se inscribe o da de baja no se puede salir: el horario se pediría antes de tiempo (igual que Android).
        .navigationBarBackButtonHidden(modelo.estado.ocupado != nil)
        .refreshable { await modelo.cargar(tenantId: tenantId, forzar: true, token: token) }
        .confirmationDialog(
            bajaDe.map { "¿Dar de baja \($0.nombre)?" } ?? "",
            isPresented: Binding(get: { bajaDe != nil }, set: { if !$0 { bajaDe = nil } }),
            titleVisibility: .visible
        ) {
            if let m = bajaDe {
                Button("Dar de baja", role: .destructive) { Task { await modelo.baja(cursoId: m.cursoId, materia: m.nombre, nrc: m.nrc) } }
            }
            Button("Cancelar", role: .cancel) {}
        } message: {
            if let m = bajaDe, case let .conPeriodo(p)? = modelo.estado.datos {
                Text(Inscripcion.textoBaja(p, m))
            } else {
                Text("Si la sección se llena, puede que ya no vuelvas a entrar.")
            }
        }
        // Créditos y costo siempre a la vista, aunque se baje por el plan (capataz, 07-12-2026).
        .safeAreaInset(edge: .bottom, spacing: 0) {
            VStack(spacing: 0) {
                if let aviso = modelo.estado.aviso { barraDeAviso(aviso) }
                if case let .conPeriodo(p)? = modelo.estado.datos { barraDeTotales(p) }
            }
        }
    }

    /// El aviso de una sola vez, como la barra de Android; tras una baja trae «Deshacer» y espera más.
    private func barraDeAviso(_ aviso: AvisoDeInscripcion) -> some View {
        HStack(spacing: 12) {
            Text(aviso.texto).font(.subheadline).foregroundColor(.white).frame(maxWidth: .infinity, alignment: .leading)
            if let d = aviso.deshacer {
                Button("Deshacer") {
                    modelo.avisoVisto()
                    Task { await modelo.deshacer(d) }
                }
                .font(.subheadline.weight(.semibold))
                .foregroundColor(.white)
                .frame(minWidth: 44, minHeight: 44)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .background(Marca.tinta.opacity(0.94))
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .padding(.horizontal, 16)
        .padding(.bottom, 8)
        .transition(.opacity)
        .task(id: aviso) {
            // Si la vista se va (cancelación), el aviso se queda: al volver todavía se puede deshacer.
            do { try await Task.sleep(nanoseconds: aviso.deshacer == nil ? 4_000_000_000 : 10_000_000_000) } catch { return }
            if modelo.estado.aviso == aviso { modelo.avisoVisto() }
        }
    }

    /// La barra fija de abajo: créditos con su avance y el costo estimado. Se lee, no se pulsa.
    private func barraDeTotales(_ p: ProyeccionDeInscripcion) -> some View {
        HStack(alignment: .center, spacing: 20) {
            VStack(alignment: .leading, spacing: 6) {
                Text(Inscripcion.textoCreditos(p)).font(.headline).foregroundColor(Marca.tinta)
                ProgressView(value: Double(min(p.creditos, max(p.creditosMax, 1))), total: Double(max(p.creditosMax, 1)))
                    .tint(Marca.azul)
            }
            VStack(alignment: .trailing, spacing: 2) {
                Text("Costo estimado").font(.caption).foregroundColor(.secondary)
                Text(Colegiaturas.pesos(p.estimadoCentavos)).font(.headline).foregroundColor(Marca.tinta)
                if p.precioCreditoCentavos > 0 {
                    Text("\(Colegiaturas.pesos(p.precioCreditoCentavos)) por crédito").font(.caption2).foregroundColor(.secondary)
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity)
        .background(.bar)
        // Una línea arriba: sin ella la barra y la página se leían como bandas planas (igual que Android).
        .overlay(alignment: .top) { Divider() }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private func contenido(_ p: ProyeccionDeInscripcion) -> some View {
        if !p.bloqueos.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                Text(p.bloqueos.count == 1 ? "Tienes un bloqueo" : "Tienes \(p.bloqueos.count) bloqueos")
                    .font(.subheadline.weight(.bold))
                ForEach(Array(p.bloqueos.enumerated()), id: \.offset) { _, b in
                    Text(b.descripcion + (b.automatico ? " Se quita solo en cuanto el pago se registra." : " Acude a control escolar para liberarlo."))
                        .font(.subheadline)
                }
            }
            .foregroundColor(Acceso.denegado)
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Acceso.denegado.opacity(0.08))
            .clipShape(RoundedRectangle(cornerRadius: 12))
        }
        tarjetaDeEstado(p)
        VStack(alignment: .leading, spacing: 2) {
            Text("Mis materias inscritas").font(.headline).accessibilityAddTraits(.isHeader)
            if p.inscritas.isEmpty {
                Text("Todavía no tienes materias en \(p.periodo).").font(.subheadline).foregroundColor(.secondary)
            }
        }
        if !p.inscritas.isEmpty {
            ForEach(p.inscritas, id: \.cursoId) { m in
                VStack(alignment: .leading, spacing: 4) {
                    Text(m.nombre).font(.headline)
                    // Horario en un renglón y maestro en otro, como en las secciones del plan (capataz, 07-12-2026).
                    Text(([m.nrc.map { "NRC \($0)" }, "\(m.creditos) créditos", Inscripcion.horarioLegible(m.horario)] as [String?])
                        .compactMap { $0 }.joined(separator: " · "))
                        .font(.subheadline).foregroundColor(.secondary)
                    if let docente = m.docente {
                        Text(docente).font(.subheadline).foregroundColor(.secondary)
                    }
                    if p.bajasAbiertas {
                        Button(modelo.estado.ocupado == m.cursoId ? "Dando de baja…" : "Dar de baja") { bajaDe = m }
                            .buttonStyle(.bordered)
                            .tint(Acceso.denegado)
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .disabled(modelo.estado.ocupado != nil)
                            .padding(.top, 8)
                    }
                }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Marca.superficie)
                .clipShape(RoundedRectangle(cornerRadius: 12))
            }
        }
        VStack(alignment: .leading, spacing: 2) {
            Text(p.plan == nil ? "Materias" : "Materias de tu plan").font(.headline).accessibilityAddTraits(.isHeader)
            Text(p.plan ?? "No tienes plan de estudios asignado: pide a control escolar que te lo asigne.")
                .font(.subheadline).foregroundColor(.secondary)
        }
        let sugerida = Inscripcion.sugerida(p)
        ForEach(Inscripcion.porSemestre(p.materias)) { grupo in
            Text("SEMESTRE \(grupo.semestre)").font(.footnote.weight(.semibold)).foregroundColor(.secondary).padding(.top, 4)
            ForEach(grupo.materias, id: \.materiaId) { tarjetaDeMateria($0, p, sugerida: sugerida) }
        }
    }

    private func detalleDeVentana(_ p: ProyeccionDeInscripcion) -> String {
        guard p.ventanaAbierta else { return p.mensajeVentana ?? "" }
        let cierra = Colegiaturas.fechaCorta(p.inscripcionCierra)
        if let cita = p.citaAbre { return "Abrió el \(Colegiaturas.fechaCorta(cita)) y cierra el \(cierra)." }
        return "Cierra el \(cierra)."
    }

    private func tarjetaDeEstado(_ p: ProyeccionDeInscripcion) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(p.ventanaAbierta ? "Tu inscripción está abierta" : "Todavía no puedes inscribirte")
                .font(.headline)
            // Las fechas de apertura solo con la ventana abierta: si la cita no ha llegado, «Abrió el» mentiría.
            Text(detalleDeVentana(p)).font(.subheadline).foregroundColor(.secondary)
            Text("Altas y bajas hasta el \(Colegiaturas.fechaCorta(p.altasBajasCierra)).").font(.subheadline).foregroundColor(.secondary)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private func tarjetaDeMateria(_ m: MateriaParaInscribir, _ p: ProyeccionDeInscripcion, sugerida: String?) -> some View {
        let faltan = Inscripcion.faltan(m)
        let visibles = Inscripcion.seccionesVisibles(p, m)
        return VStack(alignment: .leading, spacing: 4) {
            // Sin etiqueta «Inscrita» aquí: «Tu sección» ya lo dice abajo (capataz, 07-12-2026: una sola etiqueta).
            Text(m.nombre).font(.headline)
            Text(([m.clave, "\(m.creditos) créditos", m.obligatoria ? "obligatoria" : "optativa"] as [String?]).compactMap { $0 }.joined(separator: " · "))
                .font(.subheadline).foregroundColor(.secondary)
            if !faltan.isEmpty {
                Label("Antes necesitas acreditar \(faltan.joined(separator: ", ")).", systemImage: "lock")
                    .font(.subheadline)
                    .foregroundColor(Acceso.retardo)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(Acceso.retardo.opacity(0.12))
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                    .padding(.top, 6)
            }
            if m.secciones.isEmpty {
                Text("Sin secciones abiertas este periodo.").font(.subheadline).foregroundColor(.secondary).padding(.top, 8)
            }
            ForEach(visibles, id: \.id) { s in
                if s.inscrita {
                    // Horario y maestro ya están arriba, en «Mis materias inscritas»: aquí solo la marca.
                    EtiquetaDeInscripcion(texto: "Tu sección: " + (s.nrc.map { "NRC \($0)" } ?? s.nombre)).padding(.top, 8)
                } else {
                    filaDeSeccion(s, m, p, sugerida: sugerida)
                }
            }
            if visibles.count < m.secciones.count {
                Text("Para cambiar de sección, da de baja la tuya.")
                    .font(.footnote).foregroundColor(.secondary).padding(.top, 8)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    @ViewBuilder
    private func filaDeSeccion(_ s: SeccionParaInscribir, _ m: MateriaParaInscribir, _ p: ProyeccionDeInscripcion, sugerida: String?) -> some View {
        Divider().padding(.vertical, 8)
        // Primero lo que el alumno busca (días y horas); el NRC es un código y va con el maestro y los lugares.
        Text(Inscripcion.horarioLegible(s.horario)).font(.body.weight(.semibold))
        Text(([s.nrc.map { "NRC \($0)" }, s.docente ?? "Maestro por asignar", Inscripcion.lugares(s.lugares)] as [String?])
            .compactMap { $0 }.joined(separator: " · "))
            .font(.subheadline).foregroundColor(.secondary)
        if let motivo = Inscripcion.motivoVisible(s) {
            // La misma pastilla que el prerrequisito: el rojo es de la puerta (capataz, 07-12-2026).
            Label(motivo, systemImage: "exclamationmark.circle")
                .font(.subheadline)
                .foregroundColor(Acceso.retardo)
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(Acceso.retardo.opacity(0.12))
                .clipShape(RoundedRectangle(cornerRadius: 8))
                .padding(.top, 6)
        }
        // Si choca, la salida: la otra sección que sí cabe va arriba con su botón y aquí se dice cuál es.
        if let otra = Inscripcion.alternativa(p, m, s) {
            Text(Inscripcion.textoAlternativa(otra))
                // Texto, no enlace: la acción es el botón de esa sección, arriba (capataz, 08-12-2026).
                .font(.subheadline).foregroundColor(.secondary)
                .padding(.top, 4)
        }
        if Inscripcion.sePuede(p, s) {
            BotonInscribir(
                texto: "Inscribirme",
                esperando: modelo.estado.ocupado == s.id,
                lleno: s.id == sugerida,
                activo: modelo.estado.ocupado == nil
            ) {
                Task { await modelo.inscribir(seccionId: s.id, materia: m.nombre, nrc: s.nrc) }
            }
        }
    }
}

/// Un solo botón lleno en la pantalla (la sección sugerida); los demás, tonales. Mientras espera, gira.
private struct BotonInscribir: View {
    let texto: String
    let esperando: Bool
    let lleno: Bool
    let activo: Bool
    let alPulsar: () -> Void

    var body: some View {
        // El botón que espera conserva su color y su giro (no se apaga a gris); los demás sí se apagan mientras tanto.
        Button(action: { if !esperando { alPulsar() } }) {
            HStack(spacing: 8) {
                if esperando {
                    ProgressView().tint(lleno ? .white : Marca.azul)
                    Text("Inscribiendo…")
                } else {
                    Text(texto).lineLimit(1).truncationMode(.tail)
                }
            }
            .frame(maxWidth: .infinity, minHeight: 44)
        }
        .modifier(EstiloDeBoton(lleno: lleno))
        .tint(Marca.azul)
        .disabled(!activo && !esperando)
        .padding(.top, 8)
    }
}

/// Lleno (`borderedProminent`) o tonal (`bordered`, el fondo suave del color de la marca).
private struct EstiloDeBoton: ViewModifier {
    let lleno: Bool
    @ViewBuilder
    func body(content: Content) -> some View {
        if lleno { content.buttonStyle(.borderedProminent) } else { content.buttonStyle(.bordered) }
    }
}

/// Un estado que se lee y no se pulsa: tono suave, sin borde (igual que la `Etiqueta` de la web).
private struct EtiquetaDeInscripcion: View {
    let texto: String
    var body: some View {
        Text(texto)
            .font(.footnote.weight(.semibold))
            .foregroundColor(Marca.azul)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(Marca.azul.opacity(0.10))
            .clipShape(RoundedRectangle(cornerRadius: 6))
    }
}
