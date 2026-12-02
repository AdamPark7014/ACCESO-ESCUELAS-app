import SwiftUI
import UniformTypeIdentifiers

/// «Mis clases» del alumno: qué me toca, cómo me fue y cómo voy.
/// Espejo de `PantallaClases.kt` y de `apps/web/app/mi-aula/page.tsx`. Se
/// entrega aquí mismo (archivos o texto); el cuestionario se contesta en la
/// página del colegio.
struct PantallaClases: View {
    @ObservedObject var modelo: ModeloPortal
    @State private var abierta: TareaQueSigue?

    private var clases: ClasesDelAlumno? { modelo.estado.clases }
    private var primera: String? {
        clases?.pendientes.first { MisClases.accion($0) != nil }?.tareaId
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if clases == nil && modelo.estado.cargandoClases {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
                    }
                    if let error = modelo.estado.errorClases {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(error).foregroundColor(Acceso.denegado)
                            Button("Reintentar") { modelo.cargarClases() }.frame(minHeight: 44)
                        }
                        .padding(16)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Marca.superficie)
                        .cornerRadius(12)
                    }
                    if let clases = clases {
                        Text("Lo que sigue").font(.headline).foregroundColor(Marca.tinta)
                        if clases.pendientes.isEmpty {
                            VStack(alignment: .leading, spacing: 4) {
                                Text("Estás al día").fontWeight(.semibold).foregroundColor(Marca.tinta)
                                Text("No tienes tareas pendientes. Cuando tus maestros dejen algo nuevo aparecerá aquí.")
                                    .font(.subheadline).foregroundColor(Marca.tinta)
                            }
                            .padding(16)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(Marca.superficie)
                            .cornerRadius(12)
                        } else {
                            VStack(spacing: 0) {
                                ForEach(Array(clases.pendientes.enumerated()), id: \.element.id) { i, t in
                                    if i > 0 { Divider() }
                                    renglon(t)
                                }
                            }
                            .background(Marca.superficie)
                            .cornerRadius(12)
                        }

                        if !clases.recientes.isEmpty {
                            Text("Calificaciones nuevas").font(.headline).foregroundColor(Marca.tinta).padding(.top, 8)
                            ForEach(clases.recientes) { r in
                                HStack {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(r.titulo).fontWeight(.semibold).foregroundColor(Marca.tinta)
                                        Text(r.curso).font(.caption).foregroundColor(.secondary)
                                        if let o = r.observacion {
                                            Text("«\(o)»").italic().font(.subheadline).foregroundColor(Marca.tinta)
                                        }
                                    }
                                    Spacer(minLength: 12)
                                    Text(MisClases.numero(r.calificacion))
                                        .font(.title2.weight(.semibold)).monospacedDigit().foregroundColor(Marca.tinta)
                                }
                                .padding(16)
                                .background(Marca.superficie)
                                .cornerRadius(12)
                            }
                        }

                        if !clases.promedios.isEmpty {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Promedio por materia").font(.headline).foregroundColor(Marca.tinta)
                                Text([clases.periodo, MisClases.promedioGeneral(clases.promedios).map { "general \(MisClases.numero($0))" }]
                                        .compactMap { $0 }.joined(separator: " · "))
                                    .font(.caption).foregroundColor(.secondary)
                            }
                            .padding(.top, 8)
                            VStack(spacing: 0) {
                                ForEach(clases.promedios) { p in
                                    HStack(spacing: 8) {
                                        Text(p.curso).lineLimit(1).frame(width: 120, alignment: .leading).foregroundColor(Marca.tinta)
                                        ProgressView(value: min(max((p.total ?? 0) / 100, 0), 1))
                                        Text(p.total.map { MisClases.numero($0) } ?? "—")
                                            .fontWeight(.semibold).monospacedDigit().foregroundColor(Marca.tinta)
                                    }
                                    .frame(minHeight: 44)
                                    .padding(.horizontal, 16)
                                }
                            }
                            .background(Marca.superficie)
                            .cornerRadius(12)
                        }
                    }
                }
                .padding(16)
            }
            .background(Marca.fondo)
            .navigationTitle("Mis clases")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("Salir") { modelo.salir() }
                }
            }
            .refreshable { modelo.cargarClases() }
        }
        .sheet(item: $abierta, onDismiss: { modelo.cerrarEntrega() }) { t in
            HojaEntregar(modelo: modelo, tarea: t) { abierta = nil }
                // A medio envío no se cierra deslizando: haría reenviar y duplicar.
                .interactiveDismissDisabled(modelo.estado.entregando)
        }
    }

    private func renglon(_ t: TareaQueSigue) -> some View {
        let accion = MisClases.accion(t)
        let urgente = t.grupo == .vencida || t.grupo == .hoy
        return VStack(alignment: .leading, spacing: 4) {
            Text(t.titulo).fontWeight(.semibold).foregroundColor(Marca.tinta)
            Text(MisClases.detalle(t) { Colegiaturas.fechaCorta($0) })
                .font(.caption)
                .foregroundColor(urgente ? Acceso.retardo : .secondary)
            if t.devuelta, let o = t.observacion {
                Text("«\(o)»").italic().font(.subheadline).foregroundColor(Marca.tinta)
            }
            if let accion = accion, t.esCuestionario {
                Text("El cuestionario se contesta en la página del colegio, con el reloj a la vista.")
                    .font(.caption).foregroundColor(.secondary)
                    .accessibilityLabel("\(accion): el cuestionario se contesta en la página del colegio.")
            } else if let accion = accion {
                if t.tareaId == primera {
                    Button { abierta = t } label: { Text(accion).frame(minHeight: 44).padding(.horizontal, 8) }
                        .buttonStyle(.borderedProminent).tint(Marca.azul).padding(.top, 4)
                        .accessibilityLabel("\(accion): \(t.titulo)")
                } else {
                    Button { abierta = t } label: { Text(accion).frame(minHeight: 44).padding(.horizontal, 8) }
                        .buttonStyle(.bordered).padding(.top, 4)
                        .accessibilityLabel("\(accion): \(t.titulo)")
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Entregar una tarea: archivos (hasta 5 de 25 MB) y/o texto. El servidor
/// revisa el tipo real, el antivirus, los intentos y el cierre.
private struct HojaEntregar: View {
    @ObservedObject var modelo: ModeloPortal
    let tarea: TareaQueSigue
    let cerrar: () -> Void
    @State private var texto = ""
    @State private var archivos: [ArchivoParaSubir] = []
    @State private var eligiendo = false
    @State private var aviso: String?

    private let maxArchivos = 5
    private let maxBytes = 25 * 1024 * 1024

    var body: some View {
        NavigationStack {
            Form {
                if let r = modelo.estado.recibo {
                    Section {
                        Text("Entregada\(r.tarde ? " (tarde)" : ""). Tu maestro ya la puede ver.")
                            .fontWeight(.semibold).foregroundColor(Acceso.permitido)
                        Text("Recibo: \(r.recibo)").fontWeight(.bold).textSelection(.enabled)
                        Text("Guárdalo: es la prueba de qué mandaste y a qué hora.").font(.caption)
                    }
                } else {
                    if tarea.devuelta, let o = tarea.observacion {
                        Section { Text("Tu maestro te pidió corregir: «\(o)»") }
                    }
                    Section(header: Text(tarea.curso)) {
                        TextField("Tu respuesta (opcional si adjuntas)", text: $texto, axis: .vertical)
                            .lineLimit(3...10)
                            .disabled(modelo.estado.entregando)
                        Button("Adjuntar archivo") { eligiendo = true }
                            .disabled(modelo.estado.entregando || archivos.count >= maxArchivos)
                        ForEach(Array(archivos.enumerated()), id: \.offset) { i, a in
                            HStack {
                                Text("\(a.nombre) · \(String(format: "%.1f", Double(a.datos.count) / 1024 / 1024)) MB").lineLimit(1)
                                Spacer()
                                Button("Quitar") { archivos.remove(at: i) }.disabled(modelo.estado.entregando)
                            }
                        }
                    }
                    if tarea.grupo == .vencida {
                        Text("Ya venció: se entrega como tarde.").foregroundColor(Acceso.retardo)
                    }
                    if let m = aviso ?? modelo.estado.errorEntrega {
                        Text(m).foregroundColor(Acceso.denegado)
                    }
                }
            }
            .navigationTitle(tarea.titulo)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    if modelo.estado.recibo == nil {
                        Button("Cancelar", action: cerrar).disabled(modelo.estado.entregando)
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if modelo.estado.recibo != nil {
                        Button("Listo", action: cerrar)
                    } else {
                        Button(modelo.estado.entregando ? "Enviando…" : "Entregar") {
                            let t = texto.trimmingCharacters(in: .whitespacesAndNewlines)
                            modelo.entregar(tareaId: tarea.tareaId, archivos: archivos, texto: t.isEmpty ? nil : t)
                        }
                        .disabled(modelo.estado.entregando
                                  || (archivos.isEmpty && texto.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty))
                    }
                }
            }
            .fileImporter(isPresented: $eligiendo, allowedContentTypes: [.item], allowsMultipleSelection: true) { resultado in
                aviso = nil
                guard case let .success(urls) = resultado else { return }
                for u in urls {
                    if archivos.count >= maxArchivos { aviso = "Solo caben \(maxArchivos) archivos."; break }
                    let acceso = u.startAccessingSecurityScopedResource()
                    defer { if acceso { u.stopAccessingSecurityScopedResource() } }
                    guard let datos = try? Data(contentsOf: u) else { aviso = "No se pudo leer «\(u.lastPathComponent)»."; continue }
                    if datos.count > maxBytes { aviso = "«\(u.lastPathComponent)» pasa de 25 MB. Comprímelo o elige otro."; continue }
                    let tipo = UTType(filenameExtension: u.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
                    archivos.append(ArchivoParaSubir(nombre: u.lastPathComponent, tipo: tipo, datos: datos))
                }
            }
        }
    }
}
