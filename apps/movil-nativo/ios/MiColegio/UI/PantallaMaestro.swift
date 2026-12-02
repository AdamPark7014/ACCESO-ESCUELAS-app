import SwiftUI

/// La jornada del maestro en el teléfono: pase de lista de sus grupos y lo que
/// le falta calificar. Espejo de `PantallaMaestro.kt` y de `apps/web/app/docente`.
/// Calificar con rúbrica y archivos se hace en la web.
struct PantallaMaestro: View {
    @ObservedObject var modelo: ModeloPortal
    @State private var elegidos: Set<String> = []
    @State private var pidiendoMotivo = false
    @State private var motivo = ""

    private var jornada: JornadaDelMaestro? { modelo.estado.jornada }
    /// Lo que ya no es marcable (se marcó o llegó por el torniquete) sale de la selección.
    private var seleccion: Set<String> {
        let marcables = Set((jornada?.grupos ?? []).flatMap { g in g.alumnos.filter { $0.marcable }.map { $0.alumnoId } })
        return elegidos.intersection(marcables)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if jornada == nil && modelo.estado.cargandoJornada {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
                    }
                    if let error = modelo.estado.errorJornada {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(error).foregroundColor(Acceso.denegado)
                            Button("Reintentar") { modelo.cargarJornada() }.frame(minHeight: 44)
                        }
                        .padding(16).frame(maxWidth: .infinity, alignment: .leading)
                        .background(Marca.superficie).cornerRadius(12)
                    }
                    if let aviso = modelo.estado.avisoPase {
                        HStack {
                            Text(aviso).foregroundColor(Marca.tinta)
                            Spacer(minLength: 8)
                            Button("Cerrar") { modelo.cerrarAvisoPase() }.frame(minHeight: 44)
                        }
                        .padding(16).background(Marca.superficie).cornerRadius(12)
                        .accessibilityElement(children: .combine)
                    }
                    if let j = jornada {
                        if !j.porCalificar.isEmpty {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Por calificar").font(.headline).foregroundColor(Marca.tinta)
                                    .accessibilityAddTraits(.isHeader)
                                Text("Se califican en la página del colegio, en Aula.").font(.caption).foregroundColor(.secondary)
                            }
                            VStack(spacing: 0) {
                                ForEach(Array(j.porCalificar.enumerated()), id: \.element.id) { i, t in
                                    if i > 0 { Divider() }
                                    HStack {
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text(t.titulo).fontWeight(.semibold).foregroundColor(Marca.tinta)
                                            Text([t.curso, t.grupo].compactMap { $0 }.joined(separator: " · "))
                                                .font(.caption).foregroundColor(.secondary)
                                        }
                                        Spacer()
                                        Text("\(t.porCalificar)").font(.headline).foregroundColor(Acceso.retardo)
                                    }
                                    .padding(16)
                                }
                            }
                            .background(Marca.superficie).cornerRadius(12)
                        }
                        if j.grupos.isEmpty {
                            Text("Todavía no tienes grupos asignados. Pídeselo a dirección.").foregroundColor(Marca.tinta)
                        }
                        ForEach(j.grupos) { g in
                            VStack(alignment: .leading, spacing: 2) {
                                Text("\(g.nombre) · \(g.presentes) de \(g.alumnos.count) con paso")
                                    .font(.headline).foregroundColor(Marca.tinta)
                                    .accessibilityAddTraits(.isHeader)
                                Text(g.materias.joined(separator: " · ")).font(.caption).foregroundColor(.secondary)
                            }
                            .padding(.top, 4)
                            VStack(spacing: 0) {
                                ForEach(Array(g.alumnos.enumerated()), id: \.element.id) { i, a in
                                    if i > 0 { Divider() }
                                    renglon(a)
                                }
                            }
                            .background(Marca.superficie).cornerRadius(12)
                        }
                        Text("Marcar a mano deja tu nombre y el motivo. La hora que se guarda no cuenta como puntualidad.")
                            .font(.caption).foregroundColor(.secondary)
                    }
                }
                .padding(16)
            }
            .background(Marca.fondo)
            .navigationTitle("Mi jornada")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) { Button("Salir") { modelo.salir() } }
            }
            .safeAreaInset(edge: .bottom) {
                if !seleccion.isEmpty {
                    Button {
                        pidiendoMotivo = true
                    } label: {
                        Text(modelo.estado.marcando ? "Marcando…"
                             : seleccion.count == 1 ? "Marcar presente a 1 alumno" : "Marcar presentes a \(seleccion.count) alumnos")
                            .frame(maxWidth: .infinity).frame(minHeight: 48)
                    }
                    .buttonStyle(.borderedProminent).tint(Marca.azul)
                    .disabled(modelo.estado.marcando)
                    .padding(16).background(.regularMaterial)
                }
            }
            .alert("Por qué se marca a mano", isPresented: $pidiendoMotivo) {
                TextField("Lector apagado en el acceso norte", text: $motivo)
                Button("Marcar") {
                    modelo.marcarPresentes(alumnoIds: Array(seleccion), motivo: motivo)
                    elegidos = []
                    motivo = ""
                }
                .disabled(!PaseDeLista.motivoValido(motivo))
                Button("Cancelar", role: .cancel) {}
            } message: {
                Text("Queda registrado que vinieron, con tu nombre y el motivo (al menos 3 letras).")
            }
        }
    }

    private func renglon(_ a: AlumnoEnLista) -> some View {
        let color: Color = {
            switch a.estado {
            case .falta, .descartado: return Acceso.denegado
            case .retardo: return Acceso.retardo
            case .presente: return Acceso.permitido
            default: return Acceso.sinJuzgar
            }
        }()
        let elegido = seleccion.contains(a.alumnoId)
        return Button {
            guard a.marcable else { return }
            if elegidos.contains(a.alumnoId) { elegidos.remove(a.alumnoId) } else { elegidos.insert(a.alumnoId) }
        } label: {
            HStack(spacing: 12) {
                Image(systemName: a.marcable ? (elegido ? "checkmark.square.fill" : "square") : "checkmark.circle")
                    .foregroundColor(a.marcable ? (elegido ? Marca.azul : .secondary) : .clear)
                    .accessibilityHidden(true)
                Text(a.nombre).foregroundColor(Marca.tinta)
                Spacer(minLength: 8)
                // Estado con palabra, no solo color.
                Text(PaseDeLista.etiqueta(a.estado)).font(.caption).foregroundColor(color)
            }
            .frame(minHeight: 52)
            .padding(.horizontal, 16)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!a.marcable || modelo.estado.marcando)
        .accessibilityAddTraits(elegido ? .isSelected : [])
    }
}
