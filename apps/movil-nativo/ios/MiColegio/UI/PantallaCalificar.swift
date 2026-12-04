import SwiftUI

/// Calificar desde el teléfono: la lista de quién entregó una tarea y, al tocar a
/// un alumno, un editor de pantalla completa con la nota y la retroalimentación.
/// Espejo de `PantallaCalificar.kt`.
///
/// Es una pantalla completa (no una alerta) porque el teclado decimal y el botón
/// «Guardar» tienen que convivir: la barra de abajo va en un `safeAreaInset`, que
/// SwiftUI sube sobre el teclado, así que nada queda debajo de él. «Atrás» lleva
/// del editor a la lista y de la lista a «Mi jornada».
///
/// El flujo rápido: «Guardar y seguir» deja la nota, confirma en una línea y abre
/// al siguiente alumno por calificar con el teclado ya levantado.
struct PantallaCalificar: View {
    @ObservedObject var modelo: ModeloPortal

    private var estado: EstadoPortal { modelo.estado }
    private var fila: FilaParaCalificar? {
        guard let id = estado.calificandoAlumno else { return nil }
        return estado.entregas?.filas.first { $0.alumnoId == id }
    }

    var body: some View {
        NavigationStack {
            Group {
                if let f = fila, let e = estado.entregas {
                    // `.id`: cada alumno estrena su propio texto; al guardar y pasar al
                    // siguiente no se arrastra lo que se tecleó para el anterior.
                    EditorDeNota(modelo: modelo, fila: f, entregas: e).id(f.alumnoId)
                } else {
                    ListaDeEntregas(modelo: modelo)
                }
            }
            .background(Marca.fondo)
            .navigationTitle(fila != nil ? "Calificar" : "Calificar tarea")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button {
                        if fila != nil { modelo.volverALaLista() } else { modelo.cerrarCalificar() }
                    } label: {
                        Label(fila != nil ? "Lista" : "Mi jornada", systemImage: "chevron.backward")
                    }
                    // Nunca a medio guardado.
                    .disabled(estado.guardandoNota)
                    .frame(minHeight: 44)
                    .accessibilityLabel(fila != nil ? "Volver a la lista de alumnos" : "Volver a Mi jornada")
                }
            }
        }
        // La confirmación dura un momento y se va sola; no hay que cerrarla para seguir.
        .task(id: estado.avisoNota) {
            guard estado.avisoNota != nil else { return }
            do { try await Task.sleep(nanoseconds: 4_000_000_000) } catch { return }
            modelo.cerrarAvisoNota()
        }
    }
}

/// Texto de aviso pequeño sobre el que no cabe el color solo: palabra y barra.
private let ambarOscuro = Color(red: 138.0 / 255.0, green: 90.0 / 255.0, blue: 0.0 / 255.0) // 0xFF8A5A00, como `tertiary` de Android

/// El mismo aviso con barra de color de `PantallaMaestro.kt`: el color va en la
/// barra y el texto es de la tinta, para que se lea (4.5:1).
private struct AvisoCalificar<A: View>: View {
    let texto: String
    let color: Color
    let accion: A

    init(_ texto: String, color: Color, @ViewBuilder accion: () -> A) {
        self.texto = texto
        self.color = color
        self.accion = accion()
    }

    var body: some View {
        HStack(spacing: 0) {
            Rectangle().fill(color).frame(width: 4)
            Text(texto)
                .foregroundColor(Marca.tinta)
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
            accion
        }
        .background(color.opacity(0.10))
        .background(Marca.superficie)
        .cornerRadius(12)
        .accessibilityElement(children: .combine)
    }
}

extension AvisoCalificar where A == EmptyView {
    init(_ texto: String, color: Color) { self.init(texto, color: color) { EmptyView() } }
}

private let avisoBorrador =
    "Esta tarea guarda las notas en borrador: el alumno y su familia las ven cuando las publiques desde la página del colegio."

/// «Fuera de plazo» con palabra y fondo: no es solo un color.
private struct InsigniaFueraDePlazo: View {
    var body: some View {
        Text("Fuera de plazo")
            .font(.caption2.weight(.medium))
            .foregroundColor(ambarOscuro)
            .lineLimit(1)
            .fixedSize()
            .padding(.horizontal, 6).padding(.vertical, 2)
            .background(ambarOscuro.opacity(0.14))
            .cornerRadius(6)
    }
}

// MARK: - La lista

private struct ListaDeEntregas: View {
    @ObservedObject var modelo: ModeloPortal

    var body: some View {
        let estado = modelo.estado
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                if let t = estado.calificando {
                    Text(t.titulo).font(.title2.weight(.semibold)).foregroundColor(Marca.tinta)
                        .accessibilityAddTraits(.isHeader)
                    Text([t.curso, t.grupo].compactMap { $0 }.joined(separator: " · "))
                        .font(.subheadline).foregroundColor(.secondary)
                }
                if let e = estado.entregas {
                    Text(Calificar.resumen(e.filas))
                        .font(.headline).foregroundColor(Marca.azul)
                        .padding(.horizontal, 12).padding(.vertical, 8)
                        .background(Marca.azul.opacity(0.12)).cornerRadius(12)
                }
                if let a = estado.avisoNota {
                    AvisoCalificar(a, color: Acceso.permitido) {
                        Button("Cerrar") { modelo.cerrarAvisoNota() }.frame(minHeight: 44).padding(.trailing, 8)
                    }
                }
                if let m = estado.errorEntregas {
                    AvisoCalificar(m, color: Acceso.denegado) {
                        Button("Reintentar") { modelo.cargarEntregas() }.frame(minHeight: 44).padding(.trailing, 8)
                    }
                }
                if estado.entregas == nil && estado.cargandoEntregas {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
                }
                if let e = estado.entregas {
                    if Calificar.hayBorrador(e.filas) { AvisoCalificar(avisoBorrador, color: Acceso.retardo) }
                    if !e.filas.contains(where: { $0.entrego }) && !e.filas.isEmpty {
                        Text("Nadie ha entregado todavía. Cuando lleguen trabajos aparecerán aquí.")
                            .foregroundColor(Marca.tinta).padding(.top, 8)
                    }
                    ForEach(Calificar.secciones(e.filas), id: \.titulo) { s in
                        Text(s.titulo).font(.headline).foregroundColor(Marca.tinta)
                            .accessibilityAddTraits(.isHeader).padding(.top, 8)
                        VStack(spacing: 0) {
                            ForEach(Array(s.filas.enumerated()), id: \.element.alumnoId) { i, f in
                                if i > 0 { Divider() }
                                renglon(f, e)
                            }
                        }
                        .background(Marca.superficie).cornerRadius(12)
                    }
                    Text("Aquí pones la nota y la retroalimentación. Los archivos que entregó cada alumno y la rúbrica se abren en la página del colegio.")
                        .font(.caption).foregroundColor(.secondary).padding(.top, 8)
                }
            }
            .padding(16)
        }
    }

    @ViewBuilder
    private func renglon(_ f: FilaParaCalificar, _ e: EntregasParaCalificar) -> some View {
        let tocable = Calificar.sePuedeCalificar(f)
        let contenido = HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(f.nombre).foregroundColor(tocable ? Marca.tinta : .secondary)
                HStack(spacing: 8) {
                    Text(Calificar.textoDeEntrega(f, zona: e.zona)).font(.caption).foregroundColor(.secondary)
                    if f.fueraDePlazo && tocable { InsigniaFueraDePlazo() }
                }
                if let g = Calificar.avisoDeGrupo(f) { Text(g).font(.caption).foregroundColor(.secondary) }
            }
            Spacer(minLength: 8)
            switch Calificar.estado(f) {
            case .porCalificar:
                HStack(spacing: 4) {
                    Text("Calificar").font(.subheadline.weight(.semibold)).foregroundColor(Marca.azul)
                    Image(systemName: "chevron.right").font(.caption).foregroundColor(.secondary).accessibilityHidden(true)
                }
            case .calificada:
                let nota = f.notaVigente.map { Calificar.notaLegible($0) } ?? ""
                VStack(alignment: .trailing, spacing: 0) {
                    Text(nota)
                        .font(.title3.weight(.semibold)).foregroundColor(Marca.tinta)
                        .accessibilityLabel("Calificación \(nota)")
                    if f.enBorrador { Text("Borrador").font(.caption2).foregroundColor(ambarOscuro) }
                }
            default:
                EmptyView()
            }
        }
        // 64 pt: un renglón de dos líneas con el pulgar, no un blanco de 44.
        .frame(minHeight: 64)
        .padding(.horizontal, 16)
        .contentShape(Rectangle())

        if tocable {
            Button { modelo.elegirAlumno(f.alumnoId) } label: { contenido }
                .buttonStyle(.plain)
                .accessibilityHint("Calificar a \(f.nombre)")
        } else {
            // Sin botón: un botón deshabilitado atenúa el estado y VoiceOver lo anuncia «atenuado».
            contenido.accessibilityElement(children: .combine)
        }
    }
}

// MARK: - El editor

private struct EditorDeNota: View {
    @ObservedObject var modelo: ModeloPortal
    let fila: FilaParaCalificar
    let entregas: EntregasParaCalificar
    // Lo tecleado vive por alumno. Si falla el guardado (sin señal) NO se toca:
    // sigue aquí para reintentar.
    @State private var nota: String
    @State private var retro: String
    @FocusState private var enfocado: Campo?

    private enum Campo { case nota, retro }

    init(modelo: ModeloPortal, fila: FilaParaCalificar, entregas: EntregasParaCalificar) {
        self.modelo = modelo
        self.fila = fila
        self.entregas = entregas
        _nota = State(initialValue: fila.notaVigente.map { Calificar.notaLegible($0) } ?? "")
        _retro = State(initialValue: fila.observacionVigente)
    }

    private var guardando: Bool { modelo.estado.guardandoNota }
    private var revision: Revision { Calificar.revisar(fila, notaTexto: nota, retroTexto: retro) }
    private var pendiente: Bool { Calificar.estado(fila) == .porCalificar }
    private var haySiguiente: Bool { pendiente && Calificar.siguiente(entregas.filas, despuesDe: fila.alumnoId) != nil }
    private var errorDeNota: String? {
        if case let .invalida(m) = Calificar.leerNota(nota) { return m }
        return nil
    }
    private var puedeGuardar: Bool {
        if case .listo = revision { return !guardando }
        return false
    }

    private func guardar() {
        if case let .listo(p) = revision { modelo.guardarNota(alumnoId: fila.alumnoId, cambios: p) }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                if let a = modelo.estado.avisoNota {
                    AvisoCalificar(a, color: Acceso.permitido) {
                        Button("Cerrar") { modelo.cerrarAvisoNota() }.frame(minHeight: 44).padding(.trailing, 8)
                    }
                }
                encabezado
                campoDeNota
                campoDeRetroalimentacion
                if entregas.conRubrica {
                    Text("Esta tarea tiene rúbrica: aquí pones la nota total. El detalle por criterio se llena en la página del colegio.")
                        .font(.caption).foregroundColor(.secondary)
                }
                if Calificar.hayBorrador(entregas.filas) { AvisoCalificar(avisoBorrador, color: Acceso.retardo) }
            }
            .padding(16)
        }
        // Arrastrar el contenido baja el teclado; el botón de abajo no se mueve.
        .scrollDismissesKeyboard(.interactively)
        // Fija sobre el teclado: el botón que cierra el ciclo nunca queda tapado, y el
        // error de guardado tampoco.
        .safeAreaInset(edge: .bottom) { barraInferior }
        // El teclado decimal sube solo: la nota es lo primero que se escribe. Con un
        // respiro porque el foco al aparecer, dentro de una hoja, no siempre prende.
        .task {
            try? await Task.sleep(nanoseconds: 350_000_000)
            enfocado = .nota
        }
        .onChange(of: nota) { n in if n.count > 6 { nota = String(n.prefix(6)) } }
        .onChange(of: retro) { r in
            if r.count > Calificar.maxRetroalimentacion { retro = String(r.prefix(Calificar.maxRetroalimentacion)) }
        }
    }

    private var encabezado: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(entregas.titulo).font(.caption).foregroundColor(.secondary).lineLimit(2)
            Text(fila.nombre).font(.title2.weight(.semibold)).foregroundColor(Marca.tinta)
                .accessibilityAddTraits(.isHeader)
            HStack(spacing: 8) {
                Text(Calificar.textoDeEntrega(fila, zona: entregas.zona)).font(.subheadline).foregroundColor(.secondary)
                if fila.fueraDePlazo { InsigniaFueraDePlazo() }
            }
            if let g = Calificar.avisoDeGrupo(fila) { Text(g).font(.caption).foregroundColor(.secondary) }
            if pendiente {
                let quedan = Calificar.porCalificar(entregas.filas)
                Text(quedan == 1 ? "Es el último por calificar." : "Quedan \(quedan) por calificar.")
                    .font(.caption).foregroundColor(.secondary)
            }
        }
    }

    private var campoDeNota: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Calificación").font(.caption).foregroundColor(.secondary)
            HStack {
                TextField("0 a 100", text: $nota)
                    .keyboardType(.decimalPad)
                    .font(.title2)
                    .focused($enfocado, equals: .nota)
                    .disabled(guardando)
                    .accessibilityLabel("Calificación de \(fila.nombre)")
                Text("de \(Calificar.notaLegible(Calificar.maxima))").foregroundColor(.secondary)
            }
            .padding(12)
            .frame(minHeight: 52)
            .background(Marca.superficie)
            .cornerRadius(10)
            .overlay(
                RoundedRectangle(cornerRadius: 10)
                    .stroke(errorDeNota != nil ? Acceso.denegado : Color.secondary.opacity(0.4), lineWidth: errorDeNota != nil ? 2 : 1)
            )
            Text(errorDeNota ?? "De \(Calificar.notaLegible(Calificar.minima)) a \(Calificar.notaLegible(Calificar.maxima)); con punto o coma.")
                .font(.caption)
                .foregroundColor(errorDeNota != nil ? Acceso.denegado : .secondary)
        }
    }

    private var campoDeRetroalimentacion: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Retroalimentación para el alumno").font(.caption).foregroundColor(.secondary)
            TextField("Escribe aquí", text: $retro, axis: .vertical)
                .lineLimit(3...6)
                .focused($enfocado, equals: .retro)
                .disabled(guardando)
                .padding(12)
                .frame(minHeight: 96, alignment: .topLeading)
                .background(Marca.superficie)
                .cornerRadius(10)
                .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.secondary.opacity(0.4), lineWidth: 1))
            Text("Opcional. Solo la leen el alumno y su familia; no es el comentario del grupo.")
                .font(.caption).foregroundColor(.secondary)
        }
    }

    private var barraInferior: some View {
        VStack(spacing: 8) {
            if let m = modelo.estado.errorNota {
                AvisoCalificar(m, color: Acceso.denegado) {
                    Button("Reintentar") { guardar() }.disabled(guardando).frame(minHeight: 44).padding(.trailing, 8)
                }
            }
            HStack(spacing: 12) {
                if haySiguiente {
                    Button { modelo.saltarAlumno() } label: {
                        Text("Saltar").frame(minWidth: 72).frame(minHeight: 52)
                    }
                    .buttonStyle(.bordered).tint(Marca.azul)
                    .disabled(guardando)
                }
                Button { guardar() } label: {
                    Text(guardando ? "Guardando…" : (haySiguiente ? "Guardar y seguir" : "Guardar"))
                        .frame(maxWidth: .infinity).frame(minHeight: 52)
                }
                .buttonStyle(.borderedProminent).tint(Marca.azul)
                .disabled(!puedeGuardar)
            }
        }
        .padding(16)
        .background(.regularMaterial)
    }
}
