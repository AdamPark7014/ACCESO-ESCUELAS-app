import PhotosUI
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
    private var primera: String? { clases.flatMap { MisClases.principal($0.pendientes) } }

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
                        ContenidoDeClases(clases: clases, primera: primera, nombre: nil) { abierta = $0 }
                    }
                }
                .padding(16)
            }
            .background(Marca.fondo)
            .navigationTitle("Mis clases")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    MenuDeCuenta(
                        actualizando: modelo.estado.cargandoClases,
                        alActualizar: { modelo.cargarClases() },
                        alSalir: { modelo.salir() }
                    )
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
}

/// Lo que sigue, calificaciones nuevas y promedio por materia. Lo usan el alumno («Mis clases», con su botón de
/// entregar) y su familia (`nombre` = el del hijo, sin botones: la familia mira, no entrega). Espejo de
/// `ContenidoDeClases` en Kotlin.
struct ContenidoDeClases: View {
    let clases: ClasesDelAlumno
    let primera: String?
    let nombre: String?
    var alAbrir: ((TareaQueSigue) -> Void)? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Lo que sigue").font(.headline).foregroundColor(Marca.tinta)
            if clases.pendientes.isEmpty {
                EstadoVacio(
                    icono: "checkmark.circle",
                    color: Modulo.clases.color,
                    titulo: nombre == nil ? "Estás al día" : "Al día",
                    mensaje: nombre.map { "\($0) no tiene tareas pendientes. Cuando sus maestros dejen algo nuevo aparecerá aquí." }
                        ?? "No tienes tareas pendientes. Cuando tus maestros dejen algo nuevo aparecerá aquí."
                )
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
                    ForEach(Array(clases.promedios.enumerated()), id: \.element.id) { i, p in
                        // Una raya entre materias y 12 pt arriba y abajo, como Android: con dos renglones por nombre y sin
                        // separación, «Lenguaje y comunicación» y «Pensamiento matemático» se leían como un solo bloque.
                        if i > 0 { Divider().padding(.leading, 16) }
                        HStack(spacing: 8) {
                            // Dos renglones y 132 pt, como Android: a un renglón «Exploración del mundo» quedaba en «Exploración d…».
                            Text(p.curso).lineLimit(2).fixedSize(horizontal: false, vertical: true).frame(width: 132, alignment: .leading).foregroundColor(Marca.tinta)
                            ProgressView(value: min(max((p.total ?? 0) / 100, 0), 1))
                            Text(p.total.map { MisClases.numero($0) } ?? "—")
                                .fontWeight(.semibold).monospacedDigit().foregroundColor(Marca.tinta)
                        }
                        .frame(minHeight: 44)
                        .padding(.horizontal, 16)
                        .padding(.vertical, 12)
                    }
                }
                .background(Marca.superficie)
                .cornerRadius(12)
            }
        }
    }

    private func renglon(_ t: TareaQueSigue) -> some View {
        // Sin `alAbrir` (la familia) no hay botón ni instrucciones de entrega.
        let accion = alAbrir == nil ? nil : MisClases.accion(t)
        let urgente = t.grupo == .vencida || t.grupo == .hoy
        return VStack(alignment: .leading, spacing: 4) {
            // La materia ya va en la línea de abajo: el título no la repite.
            Text(PortadaDeLaFamilia.tituloSinMateria(t.titulo, curso: t.curso)).fontWeight(.semibold).foregroundColor(Marca.tinta)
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
                    Button { alAbrir?(t) } label: { Text(accion).frame(minHeight: 44).padding(.horizontal, 8) }
                        .buttonStyle(.borderedProminent).tint(Marca.azul).padding(.top, 4)
                        .accessibilityLabel("\(accion): \(t.titulo)")
                } else {
                    Button { alAbrir?(t) } label: { Text(accion).frame(minHeight: 44).padding(.horizontal, 8) }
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
struct HojaEntregar: View {
    @ObservedObject var modelo: ModeloPortal
    let tarea: TareaQueSigue
    let cerrar: () -> Void
    @State private var texto = ""
    @State private var archivos: [ArchivoParaSubir] = []
    @State private var eligiendo = false
    @State private var fotos: [PhotosPickerItem] = []
    @State private var leyendo = false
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
                        // Solo lo que pidió el maestro, como la web.
                        if MisClases.pideTexto(tarea) {
                            TextField(tarea.tipoEntrega == "AMBOS" ? "Tu respuesta (opcional si adjuntas)" : "Tu respuesta",
                                      text: $texto, axis: .vertical)
                                .lineLimit(3...10)
                                .disabled(modelo.estado.entregando)
                                .onChange(of: texto) { t in if t.count > 20_000 { texto = String(t.prefix(20_000)) } }
                        }
                        if MisClases.pideArchivo(tarea) {
                            // La foto del cuaderno vive en Fotos, no en Archivos.
                            PhotosPicker(selection: $fotos, maxSelectionCount: maxArchivos - archivos.count, matching: .images) {
                                Text("Adjuntar foto")
                            }
                            .disabled(modelo.estado.entregando || leyendo || archivos.count >= maxArchivos)
                            Button(leyendo ? "Leyendo…" : "Adjuntar archivo") { eligiendo = true }
                                .disabled(modelo.estado.entregando || leyendo || archivos.count >= maxArchivos)
                            Text("\(MisClases.textoTipos). Hasta \(maxArchivos) archivos de 25 MB.")
                                .font(.caption).foregroundColor(.secondary)
                        }
                        ForEach(Array(archivos.enumerated()), id: \.offset) { i, a in
                            HStack {
                                Text("\(a.nombre) · \(String(format: "%.1f", Double(a.datos.count) / 1024 / 1024)) MB").lineLimit(1)
                                Spacer()
                                Button("Quitar") { archivos.remove(at: i) }
                                    .disabled(modelo.estado.entregando)
                                    .accessibilityLabel("Quitar \(a.nombre)")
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
                            aviso = nil // un aviso viejo no debe tapar el error real del servidor
                            let t = texto.trimmingCharacters(in: .whitespacesAndNewlines)
                            modelo.entregar(tareaId: tarea.tareaId, archivos: archivos,
                                            texto: t.isEmpty || !MisClases.pideTexto(tarea) ? nil : t)
                        }
                        .disabled(modelo.estado.entregando || leyendo
                                  || !MisClases.puedeEnviar(tarea, archivos: archivos.count, texto: texto))
                    }
                }
            }
            .fileImporter(isPresented: $eligiendo, allowedContentTypes: [.item], allowsMultipleSelection: true) { resultado in
                aviso = nil
                guard case let .success(urls) = resultado else { return }
                leyendo = true
                Task {
                    for u in urls {
                        if archivos.count >= maxArchivos { aviso = "Solo caben \(maxArchivos) archivos."; break }
                        switch await leer(u) {
                        case let .success(a): archivos.append(a)
                        case let .failure(m): aviso = m.texto
                        }
                    }
                    leyendo = false
                }
            }
            .onChange(of: fotos) { elegidas in
                guard !elegidas.isEmpty else { return }
                leyendo = true
                Task {
                    for (i, item) in elegidas.enumerated() {
                        if archivos.count >= maxArchivos { aviso = "Solo caben \(maxArchivos) archivos."; break }
                        guard let datos = try? await item.loadTransferable(type: Data.self) else {
                            aviso = "No se pudo leer una foto."; continue
                        }
                        if datos.count > maxBytes { aviso = "Una foto pasa de 25 MB."; continue }
                        let tipo = item.supportedContentTypes.first
                        let ext = tipo?.preferredFilenameExtension ?? "jpg"
                        let mime = tipo?.preferredMIMEType ?? "image/jpeg"
                        archivos.append(ArchivoParaSubir(nombre: "foto-\(i + 1).\(ext)", tipo: mime, datos: datos))
                    }
                    fotos = []
                    leyendo = false
                }
            }
        }
    }
}

private struct MotivoDeLectura: Error { let texto: String }

/// Revisa tipo y tamaño ANTES de leer y lee fuera del hilo principal.
private func leer(_ u: URL) async -> Result<ArchivoParaSubir, MotivoDeLectura> {
    await Task.detached(priority: .userInitiated) { () -> Result<ArchivoParaSubir, MotivoDeLectura> in
        let nombre = u.lastPathComponent
        guard MisClases.extensionAceptada(nombre) else {
            return .failure(MotivoDeLectura(texto: "«\(nombre)» no se puede entregar. Se aceptan: \(MisClases.textoTipos)."))
        }
        let acceso = u.startAccessingSecurityScopedResource()
        defer { if acceso { u.stopAccessingSecurityScopedResource() } }
        let tamano = (try? u.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
        if tamano > 25 * 1024 * 1024 {
            return .failure(MotivoDeLectura(texto: "«\(nombre)» pasa de 25 MB. Comprímelo o elige otro."))
        }
        guard let datos = try? Data(contentsOf: u) else {
            return .failure(MotivoDeLectura(texto: "No se pudo leer «\(nombre)»."))
        }
        if datos.count > 25 * 1024 * 1024 {
            return .failure(MotivoDeLectura(texto: "«\(nombre)» pasa de 25 MB. Comprímelo o elige otro."))
        }
        let tipo = UTType(filenameExtension: u.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        return .success(ArchivoParaSubir(nombre: nombre, tipo: tipo, datos: datos))
    }.value
}
