import SwiftUI

struct EstadoInscripcion {
    var datos: MiInscripcion?
    var cargando = false
    var error: String?
    /// El alumno no es universitario (403) o la API no tiene la ruta: el horario no enseña la fila.
    var noAplica = false
    /// Id de la sección o curso que se está moviendo: su botón espera y los demás no se pueden pulsar.
    var ocupado: String?
    /// Aviso de una sola vez (quedaste inscrito, diste de baja o el porqué del rechazo).
    var aviso: String?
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
        await mover(seccionId) { [self] in
            let total = try await fuente.inscribir(tenantId: tenant, cursoId: seccionId)
            return Inscripcion.avisoInscrita(materia, nrc: nrc, totalCentavos: total)
        }
    }

    @MainActor
    func baja(cursoId: String, materia: String) async {
        await mover(cursoId) { [self] in
            _ = try await fuente.baja(tenantId: tenant, cursoId: cursoId)
            return Inscripcion.avisoBaja(materia)
        }
    }

    @MainActor
    private func mover(_ id: String, _ accion: () async throws -> String) async {
        guard estado.ocupado == nil, !tenant.isEmpty else { return }
        estado.ocupado = id
        estado.aviso = nil
        let aviso: String
        do { aviso = try await accion() } catch {
            aviso = Colegiaturas.mensaje(de: error, respaldo: "No se pudo completar. Revisa tu conexión e inténtalo otra vez.")
        }
        // Pase lo que pase, la verdad vuelve de la API (otro alumno pudo tomar el último lugar).
        if let nuevo = try? await fuente.ver(tenantId: tenant) { estado.datos = nuevo }
        estado.ocupado = nil
        estado.aviso = aviso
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

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if let error = modelo.estado.error {
                    Text(error).foregroundColor(Acceso.denegado)
                    Button("Reintentar") { Task { await modelo.cargar(tenantId: tenantId, forzar: true, token: token) } }
                        .frame(minHeight: 44)
                } else if case let .sinPeriodo(mensaje)? = modelo.estado.datos {
                    EstadoVacio(icono: "calendar", color: Modulo.horario.color, titulo: "Sin inscripción por ahora", mensaje: mensaje)
                } else if case let .conPeriodo(p)? = modelo.estado.datos {
                    contenido(p)
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 32)
                }
            }
            .padding(16)
            .padding(.bottom, 32)
        }
        .background(Marca.fondo)
        .navigationTitle("Inscripción")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await modelo.cargar(tenantId: tenantId, forzar: true, token: token) }
        .confirmationDialog(
            bajaDe.map { "¿Dar de baja \($0.nombre)?" } ?? "",
            isPresented: Binding(get: { bajaDe != nil }, set: { if !$0 { bajaDe = nil } }),
            titleVisibility: .visible
        ) {
            if let m = bajaDe {
                Button("Dar de baja", role: .destructive) { Task { await modelo.baja(cursoId: m.cursoId, materia: m.nombre) } }
            }
            Button("Cancelar", role: .cancel) {}
        } message: {
            Text("Dejas tu lugar en la sección. Si te arrepientes, puede que ya no haya cupo.")
        }
        .overlay(alignment: .bottom) {
            if let aviso = modelo.estado.aviso {
                Text(aviso)
                    .font(.subheadline)
                    .foregroundColor(.white)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                    .background(Marca.tinta.opacity(0.92))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .padding(16)
                    .transition(.opacity)
                    .task {
                        try? await Task.sleep(nanoseconds: 4_000_000_000)
                        modelo.avisoVisto()
                    }
            }
        }
    }

    @ViewBuilder
    private func contenido(_ p: ProyeccionDeInscripcion) -> some View {
        if !p.bloqueos.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                Text(p.bloqueos.count == 1 ? "Tienes un bloqueo" : "Tienes \(p.bloqueos.count) bloqueos")
                    .font(.subheadline.weight(.bold))
                ForEach(p.bloqueos, id: \.descripcion) { Text($0.descripcion).font(.subheadline) }
                Text("Mientras siga, no puedes inscribirte. Pregunta en servicios escolares.").font(.footnote)
            }
            .foregroundColor(Acceso.denegado)
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Acceso.denegado.opacity(0.08))
            .clipShape(RoundedRectangle(cornerRadius: 12))
        }
        tarjetaDeEstado(p)
        if !p.inscritas.isEmpty {
            Text("Mis materias inscritas").font(.title3.weight(.semibold)).accessibilityAddTraits(.isHeader)
            ForEach(p.inscritas, id: \.cursoId) { m in
                VStack(alignment: .leading, spacing: 4) {
                    Text(m.nombre).font(.headline)
                    // Horario en un renglón y maestro en otro, como en las secciones del plan (capataz, 07-12-2026).
                    Text(([m.nrc.map { "NRC \($0)" }, "\(m.creditos) créditos", Inscripcion.horarioLegible(m.horario)] as [String?])
                        .compactMap { $0 }.joined(separator: "\u{00A0}· "))
                        .font(.subheadline).foregroundColor(.secondary)
                    if let docente = m.docente {
                        Text(docente).font(.subheadline).foregroundColor(.secondary)
                    }
                    if p.bajasAbiertas {
                        Button("Dar de baja") { bajaDe = m }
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
            Text("Materias de tu plan").font(.title3.weight(.semibold)).accessibilityAddTraits(.isHeader)
            if let plan = p.plan { Text(plan).font(.subheadline).foregroundColor(.secondary) }
        }
        ForEach(Inscripcion.porSemestre(p.materias)) { grupo in
            Text("SEMESTRE \(grupo.semestre)").font(.footnote.weight(.semibold)).foregroundColor(.secondary).padding(.top, 4)
            ForEach(grupo.materias, id: \.materiaId) { tarjetaDeMateria($0, p) }
        }
    }

    private func tarjetaDeEstado(_ p: ProyeccionDeInscripcion) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(p.ventanaAbierta ? "Tu inscripción está abierta" : (p.mensajeVentana ?? "Todavía no puedes inscribirte"))
                .font(.headline)
            Text(p.citaAbre.map { "Abrió el \(Colegiaturas.fechaCorta($0)) y cierra el \(Colegiaturas.fechaCorta(p.inscripcionCierra))." }
                ?? "Cierra el \(Colegiaturas.fechaCorta(p.inscripcionCierra)).")
                .font(.subheadline).foregroundColor(.secondary)
            Text("Altas y bajas hasta el \(Colegiaturas.fechaCorta(p.altasBajasCierra)).").font(.subheadline).foregroundColor(.secondary)
            HStack {
                Text("Llevas").font(.subheadline).foregroundColor(.secondary)
                Spacer()
                Text(Inscripcion.textoCreditos(p)).font(.headline)
            }
            .padding(.top, 8)
            ProgressView(value: Double(min(p.creditos, max(p.creditosMax, 1))), total: Double(max(p.creditosMax, 1)))
                .tint(Marca.azul)
            if p.precioCreditoCentavos > 0 {
                Text("Costo estimado: \(Colegiaturas.pesos(p.estimadoCentavos)) (\(Colegiaturas.pesos(p.precioCreditoCentavos)) por crédito)")
                    .font(.subheadline)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private func tarjetaDeMateria(_ m: MateriaParaInscribir, _ p: ProyeccionDeInscripcion) -> some View {
        let inscrita = m.secciones.contains { $0.inscrita }
        let faltan = Inscripcion.faltan(m)
        return VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline) {
                Text(m.nombre).font(.headline)
                Spacer(minLength: 8)
                if inscrita { EtiquetaDeInscripcion(texto: "Inscrita") }
            }
            Text("\(m.creditos) créditos · \(m.obligatoria ? "obligatoria" : "optativa")").font(.subheadline).foregroundColor(.secondary)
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
            ForEach(m.secciones, id: \.id) { s in
                Divider().padding(.vertical, 8)
                Text((s.nrc.map { "NRC \($0)" } ?? s.nombre) + " · " + Inscripcion.horarioLegible(s.horario))
                    .font(.subheadline.weight(.semibold))
                Text(([s.docente ?? "Maestro por asignar", s.inscrita ? nil : Inscripcion.lugares(s.lugares)] as [String?])
                    .compactMap { $0 }.joined(separator: " · "))
                    .font(.subheadline).foregroundColor(.secondary)
                if !s.inscrita, let motivo = Inscripcion.motivoVisible(s) {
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
                if s.inscrita {
                    EtiquetaDeInscripcion(texto: "Tu sección").padding(.top, 6)
                } else if Inscripcion.sePuede(p, s) {
                    Button {
                        Task { await modelo.inscribir(seccionId: s.id, materia: m.nombre, nrc: s.nrc) }
                    } label: {
                        Group {
                            if modelo.estado.ocupado == s.id { ProgressView().tint(.white) } else { Text("Inscribirme") }
                        }
                        .frame(maxWidth: .infinity, minHeight: 44)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Marca.azul)
                    .disabled(modelo.estado.ocupado != nil)
                    .padding(.top, 8)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 12))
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
