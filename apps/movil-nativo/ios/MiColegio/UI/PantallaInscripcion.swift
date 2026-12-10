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
        await alta(seccionId: seccionId, materia: materia, nrc: nrc, deshecho: false)
    }

    @MainActor
    private func alta(seccionId: String, materia: String, nrc: String?, deshecho: Bool) async {
        await mover(seccionId, { [self] in
            try await fuente.inscribir(tenantId: tenant, cursoId: seccionId)
        }, { _, nuevo in
            var p: ProyeccionDeInscripcion?
            if case let .conPeriodo(x)? = nuevo { p = x }
            return AvisoDeInscripcion(texto: deshecho
                ? Inscripcion.avisoDeshecho(materia, p)
                : Inscripcion.avisoInscrita(materia, p))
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
        await alta(seccionId: d.cursoId, materia: d.materia, nrc: d.nrc, deshecho: true)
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
    /// «Mis materias inscritas» empieza plegado: lo primero al abrir es elegir (rediseño, 09-12-2026).
    @State private var inscritasAbiertas = false
    @Environment(\.verticalSizeClass) private var altura

    private var periodo: String? {
        if case let .conPeriodo(p)? = modelo.estado.datos { return p.periodo }
        return nil
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                // Con datos ya cargados, un error al recargar no tapa la pantalla (igual que Android).
                if let error = modelo.estado.error, modelo.estado.datos == nil {
                    // En tono neutro: el rojo es del semáforo de acceso (Tema.swift).
                    Text(error).foregroundColor(Marca.tinta)
                    Button { Task { await modelo.cargar(tenantId: tenantId, forzar: true, token: token) } } label: {
                        Text("Reintentar").frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
                    }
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
            .padding(.horizontal, 16)
            .padding(.top, 4)
            .padding(.bottom, 24)
            // En horizontal o en iPad la columna no se estira: 640 pt centrados, igual que la barra de abajo.
            .frame(maxWidth: 640)
            .frame(maxWidth: .infinity)
        }
        .background(Marca.fondo)
        .navigationTitle("Inscripción")
        .navigationBarTitleDisplayMode(.inline)
        // Sin la barra de pestañas: solo la de totales abajo y «Atrás» arriba (rediseño aprobado por Adam, 09-12-2026).
        .toolbar(.hidden, for: .tabBar)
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
                // Sin `role: .destructive`: la baja va en tono neutro (Adam, 09-12-2026); se puede deshacer.
                Button("Dar de baja") { Task { await modelo.baja(cursoId: m.cursoId, materia: m.nombre, nrc: m.nrc) } }
            }
            Button("Cancelar", role: .cancel) {}
        } message: {
            // Qué sección se suelta y las cifras de antes y después en renglones aparte, para leerlas de un vistazo.
            if let m = bajaDe, case let .conPeriodo(p)? = modelo.estado.datos {
                Text(mensajeDeBaja(p, m))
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

    private func mensajeDeBaja(_ p: ProyeccionDeInscripcion, _ m: MateriaInscrita) -> String {
        var lineas = [([m.nrc.map { "NRC \($0)" }, Inscripcion.horarioLegible(m.horario)] as [String?])
            .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")]
        lineas.append("Créditos: \(p.creditos) → \(max(p.creditos - m.creditos, 0))")
        if p.precioCreditoCentavos > 0 {
            lineas.append("Costo estimado: \(Colegiaturas.pesos(p.estimadoCentavos)) → \(Colegiaturas.pesos(Inscripcion.estimadoTrasBaja(p, m)))")
        }
        lineas.append("Si la sección se llena, puede que ya no vuelvas a entrar.")
        return lineas.filter { !$0.isEmpty }.joined(separator: "\n")
    }

    /// El aviso de una sola vez, como la barra de Android; tras una baja trae «Deshacer» y espera más.
    private func barraDeAviso(_ aviso: AvisoDeInscripcion) -> some View {
        HStack(spacing: 12) {
            Text(aviso.texto).font(.subheadline).foregroundColor(.white).frame(maxWidth: .infinity, alignment: .leading)
                // VoiceOver lo lee al aparecer, como la barra de Android.
                .onAppear { UIAccessibility.post(notification: .announcement, argument: aviso.texto) }
            if let d = aviso.deshacer {
                // El área táctil va dentro del botón: el marco por fuera no la agranda (44 pt).
                Button {
                    modelo.avisoVisto()
                    Task { await modelo.deshacer(d) }
                } label: {
                    // En azul claro: distinta del mensaje, no solo por su lugar (capataz, 09-12-2026).
                    Text("Deshacer").font(.subheadline.weight(.semibold)).foregroundColor(Color(red: 141 / 255, green: 194 / 255, blue: 1))
                        .frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .background(Marca.tinta.opacity(0.94))
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .frame(maxWidth: 640)
        .frame(maxWidth: .infinity)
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
        // En horizontal (poca altura) va en una sola fila, igual que Android: con tres renglones se comía la cuarta parte.
        // Mientras se guarda una alta, baja o «Deshacer», la barra lo dice y su avance corre (antes no había señal).
        let bajita = altura == .compact
        let guardando = modelo.estado.ocupado != nil
        return HStack(alignment: .center, spacing: 20) {
            VStack(alignment: .leading, spacing: 6) {
                Text(Inscripcion.textoCreditos(p) + (guardando ? " · guardando…" : "")).font(.headline).foregroundColor(Marca.tinta)
                if guardando {
                    // UIProgressView no tiene modo sin fin: una cápsula que corre de lado a lado.
                    AvanceSinFin()
                } else {
                    ProgressView(value: Double(min(p.creditos, max(p.creditosMax, 1))), total: Double(max(p.creditosMax, 1)))
                        .tint(Marca.azul)
                }
            }
            if bajita {
                HStack(spacing: 4) {
                    Text("Costo estimado").font(.caption).foregroundColor(.secondary)
                    Text(Colegiaturas.pesos(p.estimadoCentavos)).font(.headline).foregroundColor(Marca.tinta)
                    if p.precioCreditoCentavos > 0 {
                        Text("· \(Colegiaturas.pesos(p.precioCreditoCentavos)) por crédito").font(.caption).foregroundColor(.secondary)
                    }
                }
            } else {
            VStack(alignment: .trailing, spacing: 2) {
                Text("Costo estimado").font(.caption).foregroundColor(.secondary)
                Text(Colegiaturas.pesos(p.estimadoCentavos)).font(.headline).foregroundColor(Marca.tinta)
                if p.precioCreditoCentavos > 0 {
                    Text("\(Colegiaturas.pesos(p.precioCreditoCentavos)) por crédito").font(.caption).foregroundColor(.secondary)
                }
            }
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, bajita ? 8 : 12)
        .frame(maxWidth: 640)
        .frame(maxWidth: .infinity)
        .background(.bar)
        // Una línea arriba: sin ella la barra y la página se leían como bandas planas (igual que Android).
        .overlay(alignment: .top) { Divider() }
        .accessibilityElement(children: .combine)
        // VoiceOver dice «Guardando…», como la región viva de Android.
        .onChange(of: guardando) { if $0 { UIAccessibility.post(notification: .announcement, argument: "Guardando…") } }
    }

    @ViewBuilder
    private func contenido(_ p: ProyeccionDeInscripcion) -> some View {
        // La ventana en un solo renglón, sin tarjeta: lo primero al abrir es elegir (rediseño, 09-12-2026).
        // «Abierta» es el estado y pesa; las fechas van detrás en gris.
        let linea = Inscripcion.lineaDeVentana(p)
        Group {
            if p.ventanaAbierta && linea.hasPrefix("Abierta") {
                Text("Abierta").fontWeight(.medium).foregroundColor(Marca.tinta)
                    + Text(linea.dropFirst("Abierta".count)).foregroundColor(.secondary)
            } else {
                Text(linea).fontWeight(.semibold).foregroundColor(Marca.tinta)
            }
        }
        .font(.subheadline)
        .padding(.vertical, 4)
        if !p.bloqueos.isEmpty {
            // En tono neutro: el rojo, el ámbar y el verde son del semáforo de acceso (Tema.swift).
            VStack(alignment: .leading, spacing: 6) {
                Text(p.bloqueos.count == 1 ? "Tienes un bloqueo" : "Tienes \(p.bloqueos.count) bloqueos")
                    .font(.subheadline.weight(.bold))
                ForEach(Array(p.bloqueos.enumerated()), id: \.offset) { _, b in
                    Text(b.descripcion + (b.automatico ? " Se quita solo en cuanto el pago se registra." : " Acude a control escolar para liberarlo."))
                        .font(.subheadline)
                }
            }
            .foregroundColor(Marca.tinta)
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Marca.tinta.opacity(0.06))
            .clipShape(RoundedRectangle(cornerRadius: 12))
        }
        if !p.inscritas.isEmpty { tarjetaDeInscritas(p) }
        VStack(alignment: .leading, spacing: 2) {
            // Encabezado de bloque un escalón arriba de la materia: antes pesaban igual (capataz, 09-12-2026).
            Text(p.plan == nil ? "Materias" : "Materias de tu plan").font(.title3.weight(.medium)).accessibilityAddTraits(.isHeader)
            Text(p.plan ?? "No tienes plan de estudios asignado: pide a control escolar que te lo asigne.")
                .font(.subheadline).foregroundColor(.secondary)
        }
        .padding(.top, 12)
        let sugerida = Inscripcion.sugerida(p)
        ForEach(Inscripcion.porSemestre(p.materias)) { grupo in
            Text("SEMESTRE \(grupo.semestre)").font(.footnote.weight(.semibold)).foregroundColor(.secondary).padding(.top, 8)
                .accessibilityAddTraits(.isHeader)
            ForEach(grupo.materias, id: \.materiaId) { tarjetaDeMateria($0, p, sugerida: sugerida) }
        }
    }

    /// «Mis materias inscritas», plegado en un renglón con lo que lleva; al abrirlo, cada materia en una fila con
    /// «Dar de baja» en tono neutro a la derecha (Adam, 09-12-2026). La confirmación y «Deshacer» siguen igual.
    private func tarjetaDeInscritas(_ p: ProyeccionDeInscripcion) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Button { withAnimation(.easeInOut(duration: 0.2)) { inscritasAbiertas.toggle() } } label: {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Mis materias inscritas").font(.title3.weight(.medium)).foregroundColor(Marca.tinta)
                        Text(Inscripcion.resumenInscritas(p)).font(.subheadline).foregroundColor(.secondary).lineLimit(2)
                    }
                    Spacer(minLength: 8)
                    // Chevron que gira; todo el renglón es el blanco.
                    Image(systemName: "chevron.down").font(.body.weight(.semibold)).foregroundColor(.secondary)
                        .rotationEffect(.degrees(inscritasAbiertas ? 180 : 0))
                        .frame(width: 44, height: 44)
                }
                .padding(.leading, 16)
                .padding(.trailing, 6)
                .padding(.vertical, 8)
                .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityAddTraits(.isHeader)
            .accessibilityValue(inscritasAbiertas ? "Desplegada" : "Plegada")
            .accessibilityHint(inscritasAbiertas ? "Oculta tus materias inscritas" : "Muestra tus materias inscritas")
            if inscritasAbiertas {
                ForEach(p.inscritas, id: \.cursoId) { m in
                    Divider().padding(.leading, 16)
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(m.nombre).font(.headline).foregroundColor(Marca.tinta)
                            // Horario en un renglón y «NRC · maestro» en otro: juntos se partían a media cifra.
                            Text(Inscripcion.horarioLegible(m.horario)).font(.subheadline).foregroundColor(.secondary)
                            Text(([m.nrc.map { "NRC \($0)" }, m.docente] as [String?]).compactMap { $0 }.joined(separator: " · "))
                                .font(.subheadline).foregroundColor(.secondary)
                        }
                        Spacer(minLength: 8)
                        if p.bajasAbiertas {
                            // Tonal en gris (Adam, 09-12-2026: «baja en tono neutro»): la misma forma que «Inscribirme», sin
                            // azul ni rojo. Mientras algo se guarda no se apaga; el toque se ignora (como «Inscribirme»).
                            Button { if modelo.estado.ocupado == nil { bajaDe = m } } label: {
                                Text(modelo.estado.ocupado == m.cursoId ? "Dando de baja…" : "Dar de baja")
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundColor(Marca.tinta)
                                    .lineLimit(1)
                                    .padding(.horizontal, 16)
                                    .frame(minWidth: 44, minHeight: 36)
                                    .background(Capsule().fill(Color(uiColor: .tertiarySystemFill)))
                                    .frame(minHeight: 44)
                                    .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Dar de baja \(m.nombre)")
                            .accessibilityRemoveTraits(modelo.estado.ocupado != nil ? .isButton : [])
                            .accessibilityValue(modelo.estado.ocupado != nil ? "No disponible" : "")
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)
                    .frame(minHeight: 64)
                }
                Text("Para cambiar de sección, da de baja y elige otra.")
                    .font(.subheadline).foregroundColor(.secondary)
                    .padding(.horizontal, 16).padding(.bottom, 12).padding(.top, 4)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        // Orilla fina: blanco sobre papel se perdía (capataz, 09-12-2026).
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color(uiColor: .separator), lineWidth: 1))
    }

    private func tarjetaDeMateria(_ m: MateriaParaInscribir, _ p: ProyeccionDeInscripcion, sugerida: String?) -> some View {
        let faltan = Inscripcion.faltan(m)
        let visibles = Inscripcion.seccionesVisibles(p, m)
        let propia = visibles.first { $0.inscrita }
        return VStack(alignment: .leading, spacing: 4) {
            // La materia ya inscrita queda en un renglón: nombre, créditos y «Tu sección».
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    // Un escalón arriba del horario de sus secciones.
                    Text(m.nombre).font(.title3.weight(.semibold)).foregroundColor(Marca.tinta)
                    Text(([m.clave, "\(m.creditos) créditos", m.obligatoria ? "obligatoria" : "optativa"] as [String?]).compactMap { $0 }.joined(separator: " · "))
                        .font(.subheadline).foregroundColor(.secondary)
                }
                if let s = propia {
                    Spacer(minLength: 8)
                    EtiquetaDeInscripcion(texto: "Inscrita · " + (s.nrc.map { "NRC \($0)" } ?? s.nombre))
                }
            }
            // Un solo motivo por materia, el primero que detiene: sin el prerrequisito no se listan secciones.
            if propia != nil {
                EmptyView()
            } else if !faltan.isEmpty {
                AvisoDeInscripcionNeutro(texto: "Antes necesitas acreditar \(faltan.joined(separator: ", ")).").padding(.top, 6).padding(.bottom, 8)
            } else if m.secciones.isEmpty {
                AvisoDeInscripcionNeutro(texto: "Sin secciones abiertas este periodo.").padding(.top, 6).padding(.bottom, 8)
            } else {
                ForEach(visibles, id: \.id) { s in filaDeSeccion(s, m, p, sugerida: sugerida) }
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 14)
        .padding(.bottom, propia == nil ? 6 : 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        // Orilla fina: blanco sobre papel se perdía (capataz, 09-12-2026).
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color(uiColor: .separator), lineWidth: 1))
    }

    /// Una sección en una fila compacta: días y horas, «NRC · maestro», lugares y, a la derecha, «Inscribirme» (lleno
    /// solo en la sugerida). Si no se puede, sin botón y con el porqué debajo (rediseño, 09-12-2026).
    @ViewBuilder
    private func filaDeSeccion(_ s: SeccionParaInscribir, _ m: MateriaParaInscribir, _ p: ProyeccionDeInscripcion, sugerida: String?) -> some View {
        let sePuede = Inscripcion.sePuede(p, s)
        Divider().padding(.top, 6)
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                // Sin atenuar: la hora es justo lo que explica el choque. Un peso abajo del nombre de la materia.
                Text(Inscripcion.horarioLegible(s.horario)).font(.body.weight(.medium)).foregroundColor(Marca.tinta)
                Text(([s.nrc.map { "NRC \($0)" }, s.docente ?? "Maestro por asignar"] as [String?]).compactMap { $0 }.joined(separator: " · "))
                    .font(.subheadline).foregroundColor(.secondary)
                Text(String(Inscripcion.lugares(s.lugares).prefix(1)).uppercased() + String(Inscripcion.lugares(s.lugares).dropFirst()))
                    .font(.subheadline).foregroundColor(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if sePuede {
                BotonInscribir(
                    esperando: modelo.estado.ocupado == s.id,
                    lleno: s.id == sugerida,
                    activo: modelo.estado.ocupado == nil,
                    descripcion: "Inscribirme a \(m.nombre), " + ([s.nrc.map { "NRC \($0)" }, Inscripcion.horarioLegible(s.horario)] as [String?]).compactMap { $0 }.joined(separator: ", ")
                ) {
                    Task { await modelo.inscribir(seccionId: s.id, materia: m.nombre, nrc: s.nrc) }
                }
            }
        }
        .frame(minHeight: 72)
        .padding(.vertical, 4)
        // El porqué no se puede y, si choca, la salida, en un solo aviso: «Choca con… Sí cabe la NRC 1006 (…).»
        if let motivo = Inscripcion.motivoVisible(s) {
            AvisoDeInscripcionNeutro(texto: motivo + (Inscripcion.alternativa(p, m, s).map { " " + Inscripcion.textoAlternativa($0) } ?? ""))
                .padding(.bottom, 8)
        }
    }
}

/// «Inscribirme» compacto, a la derecha de su fila, de 44 pt de alto. Un solo botón lleno en la pantalla (la sección
/// sugerida); los demás, tonales. El que espera conserva su color y gira.
private struct BotonInscribir: View {
    let esperando: Bool
    let lleno: Bool
    let activo: Bool
    /// Lo que oye VoiceOver: a qué sección, no seis «Inscribirme» iguales.
    let descripcion: String
    let alPulsar: () -> Void

    var body: some View {
        // Mientras otra sección espera, los demás conservan su color (no parpadea todo en gris) y el toque se ignora; el
        // modelo tampoco acepta dos a la vez.
        Button(action: { if activo && !esperando { alPulsar() } }) {
            // El texto se queda (transparente) mientras gira: así el botón no cambia de ancho al esperar.
            ZStack {
                Text("Inscribirme").lineLimit(1).fixedSize().opacity(esperando ? 0 : 1)
                if esperando { ProgressView().tint(lleno ? .white : Marca.azul) }
            }
            .frame(minHeight: 32)
        }
        .modifier(EstiloDeBoton(lleno: lleno))
        .tint(Marca.azul)
        .frame(minHeight: 44)
        .accessibilityRemoveTraits(!activo && !esperando ? .isButton : [])
        .accessibilityLabel(descripcion)
        .accessibilityValue(esperando ? "Inscribiendo" : (!activo ? "No disponible" : ""))
    }
}

/// Avance sin fin de 4 pt para «Guardando…»: una cápsula del 30 % que va y viene sobre la pista.
private struct AvanceSinFin: View {
    @State private var corre = false
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.secondary.opacity(0.25))
                Capsule().fill(Marca.azul)
                    .frame(width: g.size.width * 0.3)
                    .offset(x: corre ? g.size.width * 0.7 : 0)
            }
        }
        .frame(height: 4)
        .onAppear { withAnimation(.easeInOut(duration: 0.9).repeatForever(autoreverses: true)) { corre = true } }
        .accessibilityHidden(true)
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

/// Por qué no se puede (prerrequisito, choque, cupo): una sola pastilla, en tono neutro. Ni ámbar ni rojo: son del
/// semáforo de acceso (Tema.swift).
private struct AvisoDeInscripcionNeutro: View {
    let texto: String
    var body: some View {
        // Fondo tonal sin orilla y con ícono de información: con orilla parecía un campo o un botón apagado (capataz,
        // 09-12-2026). El texto en gris, un escalón abajo del horario.
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: "info.circle").foregroundColor(.secondary).accessibilityHidden(true)
            Text(texto).font(.subheadline).foregroundColor(.secondary)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(uiColor: .tertiarySystemFill))
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }
}

/// Un estado que se lee y no se pulsa: palomita azul y texto gris (el azul queda para lo que se toca), sin relleno. Con fondo se confundía con
/// los botones tonales de «Inscribirme» (capataz, 09-12-2026).
private struct EtiquetaDeInscripcion: View {
    let texto: String
    var body: some View {
        Label {
            Text(texto).foregroundColor(.secondary)
        } icon: {
            Image(systemName: "checkmark").foregroundColor(Marca.azul)
        }
        .font(.footnote.weight(.semibold))
        .lineLimit(1)
    }
}
