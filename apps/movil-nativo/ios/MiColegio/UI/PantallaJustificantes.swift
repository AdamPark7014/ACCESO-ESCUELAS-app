import SwiftUI

/// Justificantes: la familia avisa que un hijo no vendrá y ve cómo va (por revisar, aprobado, rechazado y por qué).
/// Los topes —de 1 a 5 días, desde ayer— los pone el servidor; aquí salen como guía. Espejo de
/// `PantallaJustificantes.kt`. Web: `apps/web/app/familia/justificantes/page.tsx`.
struct PantallaJustificantes: View {
    @ObservedObject var modelo: ModeloPortal
    @State private var porQuitar: String? = nil
    @State private var paraJustificante: String? = nil
    @State private var eligiendoArchivo = false
    @State private var errorDeArchivo: String? = nil

    private var zona: TimeZone { modelo.estado.dia?.zona ?? RelojEscolar.zonaPorOmision }

    var body: some View {
        let e = modelo.estado
        let carga = e.justificantes
        let hoy = RelojEscolar.fechaEscolarDeHoy(zona: zona, ahora: Date())
        let lista = ordenados(carga.datos ?? [])
        let hijoUnico = e.dia?.hijos.count == 1 ? e.dia?.hijos.first?.alumnoId : nil

        PantallaDeRuta(titulo: "Justificantes", alVolver: { modelo.volver() }) {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    if let texto = e.ausenciaEnviada {
                        AvisoEnLinea(texto: texto, color: Acceso.permitido, alCerrar: { modelo.cerrarAvisoDeAusencia() })
                    }
                    if let texto = e.errorDeAccion ?? errorDeArchivo {
                        AvisoEnLinea(texto: texto, color: Acceso.denegado, alCerrar: {
                            modelo.cerrarErrorDeAccion()
                            errorDeArchivo = nil
                        })
                    }
                    if let texto = carga.error {
                        if carga.datos == nil {
                            EstadoDeError(texto: texto) { modelo.cargarJustificantes() }
                        } else {
                            AvisoEnLinea(texto: texto, color: Acceso.denegado, alReintentar: { modelo.cargarJustificantes() })
                        }
                    }
                    if carga.datos == nil && carga.cargando { IndicadorDeCarga() }
                    if carga.datos != nil && lista.isEmpty {
                        EstadoVacio(
                            simbolo: "calendar", modulo: .sinEntrar,
                            titulo: "No has avisado ninguna ausencia",
                            texto: "Si tu hijo no va a ir, avísalo aquí y el colegio lo verá."
                        )
                    }
                    ForEach(lista, id: \.id) { j in
                        TarjetaDeJustificante(
                            j: j,
                            indiceDeHijo: e.indiceDeHijo(j.alumnoId),
                            hoy: hoy,
                            puedeQuitar: Ausencias.puedeQuitar(j, usuarioId: e.sesion?.usuarioId),
                            puedeAgregarComprobante: j.estado == "PENDIENTE" && j.registradoPorId == e.sesion?.usuarioId,
                            ocupado: e.ocupados.contains("quitar:\(j.id)") || e.ocupados.contains("comprobante:\(j.id)"),
                            alQuitar: { porQuitar = j.id },
                            alAgregarComprobante: {
                                paraJustificante = j.id
                                errorDeArchivo = nil
                                eligiendoArchivo = true
                            }
                        )
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
            }
            .refreshable { modelo.cargarJustificantes() }
            .safeAreaInset(edge: .bottom) {
                BarraInferior {
                    BotonPrincipal(texto: "Avisar que no va") { modelo.abrir(.nuevoJustificante(alumnoId: hijoUnico)) }
                }
            }
        }
        .fileImporter(
            isPresented: $eligiendoArchivo,
            allowedContentTypes: ArchivosDeComprobante.tipos,
            allowsMultipleSelection: false
        ) { resultado in
            let id = paraJustificante
            paraJustificante = nil
            guard let id = id, case let .success(urls) = resultado, let url = urls.first else {
                if case .failure = resultado { errorDeArchivo = "No pudimos abrir ese archivo. Elige otro." }
                return
            }
            Task {
                let lectura = await ArchivosDeComprobante.leer(url)
                await MainActor.run {
                    if let archivo = lectura.archivo {
                        modelo.agregarComprobante(id, archivo: archivo)
                    } else {
                        errorDeArchivo = lectura.error
                    }
                }
            }
        }
        // Quitar sube desde abajo, como hoja, no como alerta al centro; el `presenting` guarda el id aunque la hoja ya se cierre.
        .confirmationDialog(
            "¿Quitar este aviso?",
            isPresented: Binding(get: { porQuitar != nil }, set: { if !$0 { porQuitar = nil } }),
            titleVisibility: .visible,
            presenting: porQuitar
        ) { id in
            Button("Quitar aviso", role: .destructive) { modelo.quitarJustificante(id) }
            Button("Dejarlo", role: .cancel) {}
        } message: { _ in
            Text("El colegio dejará de verlo. Si tu hijo no va a ir, tendrás que avisarlo de nuevo.")
        }
    }

    /// Los más recientes primero; a igual fecha, el último que se avisó.
    private func ordenados(_ lista: [Justificante]) -> [Justificante] {
        lista.enumerated().sorted { a, b in
            if a.element.desde != b.element.desde { return a.element.desde > b.element.desde }
            if a.element.creadoEn != b.element.creadoEn { return a.element.creadoEn > b.element.creadoEn }
            return a.offset < b.offset
        }.map { $0.element }
    }
}

/// La barra fija de abajo: la acción a la que vino la persona, al alcance del pulgar.
struct BarraInferior<Contenido: View>: View {
    private let contenido: Contenido

    init(@ViewBuilder contenido: () -> Contenido) { self.contenido = contenido() }

    var body: some View {
        VStack(spacing: 8) { contenido }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity)
            .background(Marca.barra.ignoresSafeArea(edges: .bottom))
            .overlay(alignment: .top) { Rectangle().fill(Marca.orillaSuave).frame(height: 1) }
    }
}

/// El botón grande de la marca (52 pt de alto).
struct BotonPrincipal: View {
    let texto: String
    var ocupado: Bool = false
    var textoOcupado: String = ""
    var habilitado: Bool = true
    let alTocar: () -> Void

    var body: some View {
        Button(action: alTocar) {
            HStack(spacing: 10) {
                if ocupado { ProgressView().tint(.white) }
                Text(ocupado ? textoOcupado : texto).font(.body.weight(.semibold))
            }
            // Apagado va en gris con texto que se lee: el blanco sobre azul aclarado quedaba en 1.3:1.
            .foregroundColor(habilitado || ocupado ? .white : Marca.textoTenue)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(habilitado || ocupado ? Marca.azul : Marca.orillaSuave)
            .clipShape(RoundedRectangle(cornerRadius: 12))
        }
        .buttonStyle(SinAtenuar())
        .disabled(!habilitado || ocupado)
    }
}

/// `.plain` aclara todo el botón al apagarlo y el gris legible quedaba en 2.1:1. Aquí solo cambia al apretarlo.
private struct SinAtenuar: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.opacity(configuration.isPressed ? 0.7 : 1)
    }
}

private func tonoDeEstado(_ j: Justificante) -> TonoDeEntrada {
    switch j.estado {
    case "APROBADO": return .permitido
    case "RECHAZADO": return .denegado
    default: return .neutro
    }
}

private struct TarjetaDeJustificante: View {
    let j: Justificante
    let indiceDeHijo: Int
    let hoy: String
    let puedeQuitar: Bool
    let puedeAgregarComprobante: Bool
    let ocupado: Bool
    let alQuitar: () -> Void
    let alAgregarComprobante: () -> Void

    var body: some View {
        // Los botones de texto ya traen su propio aire (48 pt): con ellos abajo el borde inferior se acorta.
        let conBotones = puedeQuitar || puedeAgregarComprobante
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center, spacing: 12) {
                AvatarDelHijo(nombre: j.alumno ?? "Hijo", tamano: 40, indice: indiceDeHijo)
                VStack(alignment: .leading, spacing: 2) {
                    Text(j.alumno.map { PortadaDeLaFamilia.nombreDePila($0) } ?? "Tu hijo")
                        .font(.headline).foregroundColor(Marca.tinta).lineLimit(1)
                    Text("\(FechasLegibles.rango(j.desde, j.hasta, hoy: hoy)) · \(j.dias) \(j.dias == 1 ? "día" : "días")")
                        .font(.subheadline).foregroundColor(Marca.tinta)
                }
                Spacer(minLength: 8)
                Pastilla(texto: Ausencias.estadoLegible(j), tono: tonoDeEstado(j))
            }
            Text(Ausencias.etiquetaDeCategoria(j.categoria)).font(.caption).foregroundColor(Marca.textoTenue)
            if let nota = j.notaReservada, !nota.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                Text(nota).font(.caption).foregroundColor(Marca.tinta).lineLimit(3)
            }
            if j.estado == "RECHAZADO" {
                // El motivo del colegio en su propio recuadro: antes era un párrafo rojo pegado a la tarjeta.
                let razon = (j.motivoRechazo ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                VStack(alignment: .leading, spacing: 2) {
                    Text("El colegio lo rechazó").font(.footnote.weight(.semibold)).foregroundColor(Acceso.denegado)
                    if !razon.isEmpty {
                        Text(razon.prefix(1).uppercased() + razon.dropFirst()).font(.subheadline).foregroundColor(Marca.tinta)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 12).padding(.vertical, 10)
                .background(Acceso.denegado.opacity(0.10))
                .clipShape(RoundedRectangle(cornerRadius: 12))
            }
            if let c = j.comprobante {
                HStack(spacing: 6) {
                    Image(systemName: "paperclip").font(.caption).foregroundColor(Marca.textoTenue).accessibilityHidden(true)
                    Text("Comprobante: \(c.nombre.isEmpty ? "adjunto" : c.nombre)")
                        .font(.caption).foregroundColor(Marca.textoTenue).lineLimit(1)
                }
            }
            if ocupado {
                HStack(spacing: 10) {
                    ProgressView()
                    Text("Un momento…").font(.caption).foregroundColor(Marca.textoTenue)
                }
                .frame(minHeight: 48)
            } else if conBotones {
                // Una acción a cada lado: «agregar» y «quitar» juntos se confundían de un toque.
                HStack(spacing: 8) {
                    if puedeAgregarComprobante {
                        Button(action: alAgregarComprobante) {
                            Text(j.comprobante == nil ? "Agregar comprobante" : "Cambiar comprobante")
                                .font(.subheadline.weight(.semibold))
                                .frame(minHeight: 48)
                                .contentShape(Rectangle())
                        }
                    }
                    Spacer(minLength: 0)
                    if puedeQuitar {
                        Button(action: alQuitar) {
                            Text("Quitar").font(.subheadline.weight(.semibold)).foregroundColor(Acceso.denegado)
                                .frame(minWidth: 48, minHeight: 48)
                                .contentShape(Rectangle())
                        }
                    }
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 16)
        .padding(.bottom, conBotones ? 4 : 16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }
}

// MARK: - El formulario: «Avisar que no va»

private enum CualFecha: String, Identifiable {
    case desde, hasta
    var id: String { rawValue }
}

struct PantallaNuevoJustificante: View {
    @ObservedObject var modelo: ModeloPortal
    private let hoy: String

    @State private var alumnoId: String?
    @State private var desde: String
    @State private var hasta: String
    @State private var categoria: String? = nil
    @State private var nota = ""
    @State private var archivo: ArchivoPorSubir? = nil
    @State private var errorLocal: String? = nil
    @State private var eligiendoFecha: CualFecha? = nil
    @State private var eligiendoArchivo = false

    init(modelo: ModeloPortal, alumnoId: String?) {
        self.modelo = modelo
        let zona = modelo.estado.dia?.zona ?? RelojEscolar.zonaPorOmision
        let dia = RelojEscolar.fechaEscolarDeHoy(zona: zona, ahora: Date())
        let hijos = modelo.estado.dia?.hijos ?? []
        self.hoy = dia
        _alumnoId = State(initialValue: alumnoId ?? (hijos.count == 1 ? hijos.first?.alumnoId : nil))
        _desde = State(initialValue: dia)
        _hasta = State(initialValue: dia)
    }

    private var borrador: BorradorDeAusencia {
        BorradorDeAusencia(alumnoId: alumnoId, desde: desde, hasta: hasta, categoria: categoria, nota: nota)
    }

    var body: some View {
        let e = modelo.estado
        let hijos = e.dia?.hijos ?? []
        let guia = NuevaAusencia.guia(borrador, hoy: hoy)
        let ocupado = e.enviandoAusencia

        PantallaDeRuta(titulo: "Avisar que no va", alVolver: { modelo.volver() }) {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    quien(hijos)
                    cuando(guia)
                    porQue()
                    comprobante()
                    if let texto = errorLocal ?? e.errorDeAusencia {
                        AvisoEnLinea(texto: texto, color: Acceso.denegado)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
            }
            .scrollDismissesKeyboard(.interactively)
            .safeAreaInset(edge: .bottom) {
                BarraInferior {
                    // Lo que falta, a la vista: antes el botón parecía listo y el motivo salía hasta apretarlo.
                    let pendiente = NuevaAusencia.falta(borrador)
                    if let pendiente = pendiente, !ocupado {
                        Text(pendiente).font(.caption).foregroundColor(Marca.textoTenue)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    BotonPrincipal(
                        texto: "Avisar al colegio", ocupado: ocupado, textoOcupado: "Avisando…",
                        habilitado: pendiente == nil
                    ) { enviar() }
                }
            }
        }
        .fileImporter(
            isPresented: $eligiendoArchivo,
            allowedContentTypes: ArchivosDeComprobante.tipos,
            allowsMultipleSelection: false
        ) { resultado in
            guard case let .success(urls) = resultado, let url = urls.first else {
                if case .failure = resultado { errorLocal = "No pudimos abrir ese archivo. Elige otro." }
                return
            }
            Task {
                let lectura = await ArchivosDeComprobante.leer(url)
                await MainActor.run {
                    archivo = lectura.archivo
                    errorLocal = lectura.error
                }
            }
        }
        .sheet(item: $eligiendoFecha) { cual in
            SelectorDeFecha(
                titulo: cual == .desde ? "Desde" : "Hasta",
                inicial: cual == .desde ? desde : hasta
            ) { dia in
                let nuevo = cual == .desde ? NuevaAusencia.conDesde(borrador, dia) : NuevaAusencia.conHasta(borrador, dia)
                desde = nuevo.desde
                hasta = nuevo.hasta
            }
        }
    }

    private func enviar() {
        if modelo.estado.enviandoAusencia { return }
        errorLocal = nil
        // Si falta algo, el modelo lo dice (un solo sitio redacta ese texto).
        modelo.avisarAusencia(borrador, archivo: archivo)
    }

    /// ¿Quién? Con un solo hijo no se pregunta.
    @ViewBuilder private func quien(_ hijos: [HijoConSuDia]) -> some View {
        if hijos.count > 1 {
            VStack(alignment: .leading, spacing: 8) {
                Text("¿Quién no va?").font(.subheadline.weight(.semibold)).foregroundColor(Marca.tinta)
                    .accessibilityAddTraits(.isHeader)
                FlujoDeFichas(separacion: 8) {
                    ForEach(hijos, id: \.alumnoId) { h in
                        FichaElegible(texto: PortadaDeLaFamilia.nombreDePila(h.nombre), elegida: alumnoId == h.alumnoId) {
                            alumnoId = h.alumnoId
                        }
                    }
                }
            }
        } else if let h = hijos.first {
            Text("Para \(PortadaDeLaFamilia.nombreDePila(h.nombre))").font(.headline).foregroundColor(Marca.tinta)
        }
    }

    /// ¿Cuándo?
    @ViewBuilder private func cuando(_ guia: String?) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("¿Cuándo?").font(.subheadline.weight(.semibold)).foregroundColor(Marca.tinta)
                .accessibilityAddTraits(.isHeader)
            HStack(spacing: 12) {
                BotonDeFecha(etiqueta: "Desde", valor: FechasLegibles.corta(desde, hoy: hoy)) { eligiendoFecha = .desde }
                BotonDeFecha(etiqueta: "Hasta", valor: FechasLegibles.corta(hasta, hoy: hoy)) { eligiendoFecha = .hasta }
            }
            Text(NuevaAusencia.diasEnPalabras(borrador)).font(.caption).foregroundColor(Marca.textoTenue)
            if let guia = guia { AvisoEnLinea(texto: guia, color: Acceso.retardo) }
        }
    }

    /// ¿Por qué?
    @ViewBuilder private func porQue() -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                Text("¿Por qué?").font(.subheadline.weight(.semibold)).foregroundColor(Marca.tinta)
                    .accessibilityAddTraits(.isHeader)
                Text("Obligatorio").font(.caption2).foregroundColor(Marca.textoTenue)
            }
            .padding(.bottom, 4)
            ForEach(Ausencias.categorias, id: \.self) { c in
                Button { categoria = c } label: {
                    HStack(spacing: 12) {
                        Image(systemName: categoria == c ? "largecircle.fill.circle" : "circle")
                            .foregroundColor(categoria == c ? Marca.azul : Marca.orilla)
                            .accessibilityHidden(true)
                        Text(Ausencias.etiquetaDeCategoria(c)).font(.body).foregroundColor(Marca.tinta)
                        Spacer(minLength: 0)
                    }
                    .frame(minHeight: 48)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(categoria == c ? .isSelected : [])
            }
            Text(categoria == Ausencias.categoriaOtro ? "Cuenta qué pasó (obligatorio)" : "Nota (opcional)")
                .font(.caption).foregroundColor(Marca.textoTenue).padding(.top, 8).padding(.bottom, 4)
            TextField("", text: $nota, axis: .vertical)
                .lineLimit(2...5)
                .textInputAutocapitalization(.sentences)
                .padding(12)
                .background(Marca.superficie)
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .overlay(RoundedRectangle(cornerRadius: 10).stroke(Marca.orilla, lineWidth: 1))
                .onChange(of: nota) { n in
                    if n.count > Ausencias.notaMaxima { nota = String(n.prefix(Ausencias.notaMaxima)) }
                }
                .accessibilityLabel(categoria == Ausencias.categoriaOtro ? "Cuenta qué pasó, obligatorio" : "Nota, opcional")
            // El contador solo molesta cuando se acerca al tope.
            Text(nota.count >= Ausencias.notaMaxima - 60
                 ? "\(nota.count)/\(Ausencias.notaMaxima) · La lee solo quien revisa en el colegio"
                 : "La lee solo quien revisa en el colegio")
                .font(.caption).foregroundColor(Marca.textoTenue).padding(.top, 4)
        }
    }

    /// Comprobante, opcional.
    @ViewBuilder private func comprobante() -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Comprobante (opcional)").font(.subheadline.weight(.semibold)).foregroundColor(Marca.tinta)
            if let a = archivo {
                HStack(spacing: 10) {
                    Image(systemName: "paperclip").foregroundColor(Marca.textoTenue).accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(a.nombre).font(.subheadline).foregroundColor(Marca.tinta).lineLimit(1)
                        Text(Comprobantes.tamanoLegible(Int64(a.datos.count))).font(.caption).foregroundColor(Marca.textoTenue)
                    }
                    Spacer(minLength: 0)
                    Button("Quitar") { archivo = nil }
                        .font(.subheadline.weight(.semibold))
                        .frame(minHeight: 44)
                }
                .padding(.leading, 16).padding(.trailing, 8).padding(.vertical, 4)
                .background(Marca.superficie)
                .clipShape(RoundedRectangle(cornerRadius: 12))
            } else {
                Button { eligiendoArchivo = true } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "paperclip").accessibilityHidden(true)
                        Text("Elegir foto o PDF").font(.body.weight(.semibold))
                    }
                    .foregroundColor(Marca.azul)
                    .frame(maxWidth: .infinity, minHeight: 52)
                    .background(Marca.superficie)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(Marca.orilla, lineWidth: 1))
                }
                .buttonStyle(.plain)
                Text("Una nota del médico, por ejemplo. Hasta 25 MB.").font(.caption).foregroundColor(Marca.textoTenue)
            }
        }
    }
}

/// Un campo de fecha con la misma forma (12 pt) que las fichas y el campo de nota: se ve la etiqueta y el día elegido.
private struct BotonDeFecha: View {
    let etiqueta: String
    let valor: String
    let alTocar: () -> Void

    var body: some View {
        Button(action: alTocar) {
            VStack(alignment: .leading, spacing: 0) {
                Text(etiqueta).font(.caption2).foregroundColor(Marca.textoTenue)
                Text(valor).font(.subheadline.weight(.semibold)).foregroundColor(Marca.tinta)
            }
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .padding(.horizontal, 14)
            .background(Marca.superficie)
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Marca.orilla, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
    }
}

/// El calendario para elegir un día. El día es de calendario del colegio, sin hora: se dibuja en UTC para que ninguna
/// zona del teléfono lo mueva de día (`FechasLegibles.fechaDelSelector`).
private struct SelectorDeFecha: View {
    let titulo: String
    let inicial: String
    let alElegir: (String) -> Void
    @Environment(\.dismiss) private var cerrar
    @State private var fecha: Date

    init(titulo: String, inicial: String, alElegir: @escaping (String) -> Void) {
        self.titulo = titulo
        self.inicial = inicial
        self.alElegir = alElegir
        _fecha = State(initialValue: FechasLegibles.fechaDelSelector(inicial))
    }

    var body: some View {
        let calendario = FechasLegibles.calendarioDelSelector
        NavigationStack {
            VStack(spacing: 0) {
                DatePicker(titulo, selection: $fecha, displayedComponents: .date)
                    .datePickerStyle(.graphical)
                    .environment(\.calendar, calendario)
                    .environment(\.timeZone, calendario.timeZone)
                    .padding(.horizontal, 16)
                Spacer(minLength: 0)
            }
            .navigationTitle(titulo)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button("Cancelar") { cerrar() }.frame(minHeight: 44)
                }
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("Listo") {
                        alElegir(FechasLegibles.isoDelSelector(fecha))
                        cerrar()
                    }
                    .font(.body.weight(.semibold))
                    .frame(minHeight: 44)
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}
