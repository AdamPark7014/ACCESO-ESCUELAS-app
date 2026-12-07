import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

/// «Mis clases» del alumno: qué me toca, cómo me fue y cómo voy.
/// Espejo de `PantallaClases.kt` y de `apps/web/app/mi-aula/page.tsx`. Tocar
/// una tarea abre `PantallaTarea`; el cuestionario se contesta en la página del
/// colegio.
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
            // La tarea se abre a pantalla completa (boceto aprobado el 07-12-2026), con «atrás» del sistema.
            .navigationDestination(isPresented: Binding(get: { abierta != nil }, set: { if !$0 { abierta = nil; modelo.cerrarTarea() } })) {
                if let t = abierta { PantallaTarea(modelo: modelo, tarea: t) }
            }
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
        return VStack(alignment: .leading, spacing: 4) {
            // La materia ya va en la línea de abajo: el título no la repite. Lo atrasado lleva la misma
            // pastilla ámbar que en «Hoy»; el ámbar de la puerta no se usa en texto (capataz, 07-12-2026).
            HStack(spacing: 8) {
                Text(PortadaDeLaFamilia.tituloSinMateria(t.titulo, curso: t.curso)).fontWeight(.semibold).foregroundColor(Marca.tinta)
                if t.grupo == .vencida { MarcaDeTarde("Atrasada") }
            }
            Text(MisClases.detalle(t) { Colegiaturas.fechaCorta($0) })
                .font(.caption)
                .foregroundColor(.secondary)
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

struct MotivoDeLectura: Error { let texto: String }

/// Revisa tipo y tamaño ANTES de leer y lee fuera del hilo principal. La usa la hoja de entrega de `PantallaTarea`.
func leerArchivoParaEntregar(_ u: URL) async -> Result<ArchivoParaSubir, MotivoDeLectura> {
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
