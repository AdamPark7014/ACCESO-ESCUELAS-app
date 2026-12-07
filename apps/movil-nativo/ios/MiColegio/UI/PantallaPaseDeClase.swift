import SwiftUI

struct EstadoPaseDeClase {
    var clave: String?
    var pase: PaseDeClase?
    var marcas = MarcasDelPase()
    var usoPuerta = false
    var cargando = false
    var error: String?
    var guardando = false
    var errorAlGuardar: String?
    /// El aviso tras guardar; la pantalla se cierra y el horario lo enseña.
    var guardado: String?

    var faltan: Int { pase.map { PaseConPuerta.sinDecidir($0.alumnos, marcas) } ?? 0 }
}

/// El pase por clase de una clase de hoy (Tanda 1), espejo de `ModeloPaseDeClase.kt`.
/// Todos arrancan presentes; la puerta solo sugiere y nada se guarda hasta «Guardar pase».
/// Se usa desde la vista (hilo principal); las respuestas vuelven al principal con `Task { @MainActor in }`.
final class ModeloPaseDeClase: ObservableObject {
    @Published private(set) var estado = EstadoPaseDeClase()

    /// El token se lee en cada petición (fuera del hilo principal): por eso vive en una caja sin actor.
    private final class CajaDeToken { var leer: () -> String? = { nil } }

    private let fuenteFija: FuenteDePaseDeClase?
    private let caja = CajaDeToken()
    private lazy var fuente: FuenteDePaseDeClase = fuenteFija
        ?? RepositorioPaseDeClase(cliente: ClienteApi(proveedorDeToken: { [caja] in caja.leer() }))
    private var tenant = ""
    private var curso = ""
    private var fecha = ""

    /// `fuente` solo en pruebas; en la app se arma con el token de la sesión al abrir.
    init(fuente: FuenteDePaseDeClase? = nil) {
        self.fuenteFija = fuente
    }

    /// Abre (o vuelve a abrir) el pase de un curso y fecha. Si ya está abierto el mismo, no lo pide otra vez.
    func abrir(tenantId: String, cursoId: String, fecha: String, token: @escaping () -> String?) {
        caja.leer = token
        let clave = "\(tenantId)|\(cursoId)|\(fecha)"
        if estado.clave == clave && (estado.pase != nil || estado.cargando) { return }
        tenant = tenantId; curso = cursoId; self.fecha = fecha
        estado = EstadoPaseDeClase(clave: clave, cargando: true)
        cargar(clave)
    }

    func reintentar() {
        guard let clave = estado.clave else { return }
        estado.cargando = true
        estado.error = nil
        cargar(clave)
    }

    private func cargar(_ clave: String) {
        let (t, c, f) = (tenant, curso, fecha)
        Task { @MainActor [self] in
            do {
                let p = try await self.fuente.pase(tenantId: t, cursoId: c, fecha: f)
                guard self.estado.clave == clave else { return }
                estado.pase = p
                estado.marcas = PaseConPuerta.marcasIniciales(p.alumnos)
                estado.cargando = false
            } catch {
                guard self.estado.clave == clave else { return }
                estado.cargando = false
                estado.error = Colegiaturas.mensaje(de: error, respaldo: "No pudimos traer la lista. Revisa tu conexión.")
            }
        }
    }

    /// «Todos presentes menos N».
    func usarPuerta() {
        guard let p = estado.pase else { return }
        estado.marcas = PaseConPuerta.aplicarPuerta(p.alumnos, estado.marcas)
        estado.usoPuerta = true
    }

    func marcar(_ alumnoId: String, _ e: EstadoClase) {
        guard !estado.guardando else { return }
        estado.marcas[alumnoId] = .some(e)
    }

    func guardar() {
        // Doble toque o alguien sin decidir: no se manda nada.
        guard let p = estado.pase, !estado.guardando, estado.faltan == 0 else { return }
        let clave = estado.clave
        let marcas = PaseConPuerta.marcasParaGuardar(p.alumnos, estado.marcas)
        let (t, c, f) = (tenant, curso, fecha)
        estado.guardando = true
        estado.errorAlGuardar = nil
        Task { @MainActor [self] in
            do {
                let r = try await self.fuente.guardar(tenantId: t, cursoId: c, fecha: f, marcas: marcas)
                guard self.estado.clave == clave else { return }
                estado.guardando = false
                estado.guardado = PaseConPuerta.avisoGuardado(r.alumnos)
            } catch {
                guard self.estado.clave == clave else { return }
                estado.guardando = false
                estado.errorAlGuardar = Colegiaturas.mensaje(de: error, respaldo: "No se guardó el pase. Revisa tu conexión e inténtalo otra vez.")
            }
        }
    }

    /// Al cerrar la pantalla: la próxima vez se pide de nuevo.
    func cerrar() {
        guard !estado.guardando else { return }
        estado = EstadoPaseDeClase()
    }
}

/// Verde, ámbar o rojo, y SOLO para lo que dijo la puerta (regla de `Tema.swift`).
private func colorDePuerta(_ p: EstadoEnPuerta) -> Color {
    switch p {
    case .dentro: return Acceso.permitido
    case .sinEntrada: return Acceso.denegado
    case .salio, .incierto: return Acceso.retardo
    }
}

/// Pase de lista de una clase de hoy (Tanda 1, boceto aprobado el 07-12-2026). Si el plantel tiene
/// torniquete, arriba sale lo que dice la puerta y «Todos presentes menos N».
struct PantallaPaseDeClase: View {
    let titulo: String
    let subtitulo: String
    @ObservedObject var modelo: ModeloPaseDeClase
    let alCerrar: (String?) -> Void

    var body: some View {
        let e = modelo.estado
        Group {
            if let error = e.error {
                VStack(alignment: .leading, spacing: 12) {
                    Text(error).foregroundColor(Acceso.denegado)
                    Button("Reintentar") { modelo.reintentar() }.frame(minHeight: 44)
                    Spacer()
                }
                .padding(24)
                .frame(maxWidth: .infinity, alignment: .leading)
            } else if let pase = e.pase {
                if pase.alumnos.isEmpty {
                    EstadoVacio(icono: "person.3", color: Modulo.horario.color, titulo: "Este grupo no tiene alumnos",
                                mensaje: "Cuando dirección inscriba alumnos, aparecerán aquí.")
                } else {
                    lista(pase, e)
                }
            } else {
                VStack(spacing: 12) {
                    ProgressView()
                    Text("Cargando la lista…").foregroundColor(.secondary)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .background(Marca.fondo)
        .safeAreaInset(edge: .bottom) {
            if e.pase != nil { barraDeGuardar(e) }
        }
        .navigationTitle("Pase · \(titulo)")
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(true)
        .toolbar {
            ToolbarItem(placement: .navigationBarLeading) {
                Button { alCerrar(nil) } label: { Image(systemName: "chevron.left") }
                    .disabled(e.guardando)
                    .accessibilityLabel("Volver al horario")
            }
            ToolbarItem(placement: .principal) {
                VStack(spacing: 0) {
                    Text("Pase · \(titulo)").font(.headline).lineLimit(1)
                    Text(subtitulo).font(.caption).foregroundColor(.secondary)
                }
            }
        }
        .onChange(of: e.guardado) { aviso in
            if let aviso = aviso { alCerrar(aviso) }
        }
    }

    private func lista(_ pase: PaseDeClase, _ e: EstadoPaseDeClase) -> some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 10) {
                if pase.tomado {
                    Text("Este pase ya se había tomado; al guardar lo corriges.")
                        .font(.subheadline)
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Marca.azul.opacity(0.12))
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                }
                if pase.conPuerta && !pase.tomado {
                    PuertaDeHoy(alumnos: pase.alumnos, usado: e.usoPuerta) { modelo.usarPuerta() }
                }
                ForEach(Array(PaseConPuerta.secciones(pase).enumerated()), id: \.offset) { _, sec in
                    if let t = sec.titulo {
                        Text(t.uppercased())
                            .font(.caption.weight(.semibold))
                            .tracking(0.8)
                            .foregroundColor(.secondary)
                            .padding(.top, 8)
                            .padding(.leading, 4)
                    }
                    ForEach(sec.alumnos) { a in
                        FilaDelPase(alumno: a, marca: PaseConPuerta.marca(e.marcas, a.id), bloqueado: e.guardando) {
                            modelo.marcar(a.id, $0)
                        }
                    }
                }
            }
            .padding(16)
        }
    }

    private func barraDeGuardar(_ e: EstadoPaseDeClase) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if let err = e.errorAlGuardar {
                Text(err).font(.caption).foregroundColor(Acceso.denegado)
            }
            HStack {
                Text(PaseConPuerta.cuenta(Array(e.marcas.values)))
                    .font(.subheadline)
                    .foregroundColor(.secondary)
                Spacer()
                Button(PaseConPuerta.textoGuardar(e.faltan, guardando: e.guardando)) { modelo.guardar() }
                    .buttonStyle(.borderedProminent)
                    .tint(Marca.azul)
                    .disabled(e.guardando || e.faltan > 0)
                    .frame(minHeight: 44)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .background(.bar)
    }
}

private struct PuertaDeHoy: View {
    let alumnos: [AlumnoDelPaseDeClase]
    let usado: Bool
    let alUsar: () -> Void

    var body: some View {
        let r = PaseConPuerta.resumen(alumnos)
        VStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 8) {
                Text("LO QUE DICE LA PUERTA HOY")
                    .font(.caption.weight(.semibold))
                    .tracking(0.8)
                    .foregroundColor(.secondary)
                HStack(spacing: 8) {
                    cifra(r.dentro, "dentro", .dentro)
                    cifra(r.sinEntrada, "sin entrada", .sinEntrada)
                    cifra(r.salio + r.inciertos, "salió", .salio)
                }
            }
            .padding(14)
            .background(Marca.superficie)
            .clipShape(RoundedRectangle(cornerRadius: 12))

            if usado {
                Button(action: alUsar) {
                    Text("Listo: revisa y guarda").frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(.bordered)
                .tint(Marca.azul)
            } else {
                Button(action: alUsar) {
                    Text(PaseConPuerta.textoBoton(r)).font(.headline).frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(.borderedProminent)
                .tint(Marca.azul)
            }
            Text(PaseConPuerta.ayuda(r))
                .font(.caption)
                .foregroundColor(.secondary)
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
        }
    }

    private func cifra(_ n: Int, _ etiqueta: String, _ p: EstadoEnPuerta) -> some View {
        let c = colorDePuerta(p)
        return VStack(spacing: 2) {
            Text("\(n)").font(.title2.weight(.bold)).foregroundColor(c)
            Text(etiqueta).font(.caption).foregroundColor(c)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
        .background(c.opacity(0.12))
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(n) \(etiqueta)")
    }
}

private struct FilaDelPase: View {
    let alumno: AlumnoDelPaseDeClase
    let marca: EstadoClase?
    let bloqueado: Bool
    let alMarcar: (EstadoClase) -> Void

    var body: some View {
        let detalle = PaseConPuerta.detalle(alumno) ?? (marca == .justificada ? "justificada" : nil)
        let suave = alumno.puerta == nil || alumno.puerta == .dentro
        HStack(spacing: 12) {
            Text(PaseConPuerta.iniciales(alumno.nombre))
                .font(.subheadline.weight(.semibold))
                .foregroundColor(.secondary)
                .frame(width: 40, height: 40)
                .background(Color(.systemGray6))
                .clipShape(Circle())
            VStack(alignment: .leading, spacing: 2) {
                Text(alumno.nombre).font(.body).foregroundColor(Marca.tinta).lineLimit(2)
                if let d = detalle {
                    Text(d)
                        .font(.caption.weight(suave ? .regular : .semibold))
                        .foregroundColor(suave ? .secondary : colorDePuerta(alumno.puerta!))
                }
            }
            Spacer(minLength: 8)
            HStack(spacing: 0) {
                ForEach(Array(EstadoClase.enLaFila.enumerated()), id: \.offset) { i, est in
                    if i > 0 { Rectangle().fill(Color(.separator)).frame(width: 1, height: 44) }
                    let elegido = marca == est
                    Button { alMarcar(est) } label: {
                        Text(est.corto)
                            .font(.body.weight(elegido ? .bold : .regular))
                            .foregroundColor(elegido ? Marca.azul : .secondary)
                            .frame(width: 44, height: 44)
                            .background(elegido ? Marca.azul.opacity(0.14) : Color.clear)
                    }
                    .buttonStyle(.plain)
                    .disabled(bloqueado)
                    .accessibilityLabel("\(est.legible), \(alumno.nombre)")
                    .accessibilityAddTraits(elegido ? .isSelected : [])
                }
            }
            .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color(.separator), lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: 8))
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }
}
