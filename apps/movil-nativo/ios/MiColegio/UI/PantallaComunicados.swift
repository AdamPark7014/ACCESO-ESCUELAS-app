import SwiftUI
import QuickLook

/* ══════════════════════════════════════════════════════════════════════════
   COMUNICADOS DE LA ESCUELA Y «ENTERADO»

   Lo que recibe una familia (TUTOR) o un alumno con cuenta (ALUMNO): la
   bandeja, el detalle con sus archivos y el botón «Enterado» cuando la escuela
   pidió confirmar. Redactar comunicados y ver quién los leyó es cosa de la web
   («no aplica en el teléfono» esta ronda).

   · El TUTOR los tiene en su propia pestaña.
   · El ALUMNO ya tiene cinco pestañas: sus comunicados se abren desde «Avisos»
     (una fila de entrada arriba y un botón «Abrir comunicado» en el aviso que
     lo anuncia), en una hoja.
   · Los archivos se bajan con la sesión y se abren con la vista previa del
     sistema; no hay rutas públicas y el archivo temporal se borra al cerrar.
   ══════════════════════════════════════════════════════════════════════════ */

// MARK: - La bandeja

struct PantallaComunicados: View {
    @ObservedObject var comunicados: ModeloComunicados
    /// La pestaña del TUTOR lleva el menú de cuenta; la hoja del alumno, no.
    var alSalir: (() -> Void)? = nil
    /// La hoja del alumno lleva «Cerrar»; la pestaña, no.
    var alCerrar: (() -> Void)? = nil

    @State private var ruta: [ReferenciaDeComunicado] = []

    private var estado: EstadoComunicados { comunicados.estado }

    var body: some View {
        NavigationStack(path: $ruta) {
            contenido
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Marca.fondo)
                .safeAreaInset(edge: .top, spacing: 0) { avisos }
                // La familia llega por la pestaña «Avisos»: el título dice lo mismo. El alumno
                // los abre desde «Mis avisos», y ahí siguen siendo «Comunicados».
                .navigationTitle(alCerrar == nil ? "Avisos de la escuela" : TextosDeComunicados.titulo)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        if let cerrar = alCerrar {
                            Button("Cerrar", action: cerrar)
                        }
                    }
                    ToolbarItem(placement: .navigationBarTrailing) {
                        if let salir = alSalir {
                            MenuDeCuenta(
                                actualizando: estado.cargandoLista,
                                alActualizar: { comunicados.cargarLista() },
                                alSalir: salir
                            )
                        }
                    }
                }
                .navigationDestination(for: ReferenciaDeComunicado.self) { ref in
                    PantallaDetalleComunicado(comunicados: comunicados, id: ref.id)
                }
                // Al entrar y al volver de un detalle (cambió lo «sin leer»).
                .onAppear {
                    abrirLoPedido()
                    comunicados.cargarLista()
                }
                .onChange(of: estado.pedidoDeAbrir) { _ in abrirLoPedido() }
                // Mientras la bandeja está a la vista, se pone al día cada 45 s.
                .task {
                    while !Task.isCancelled {
                        try? await Task.sleep(nanoseconds: 45_000_000_000)
                        if Task.isCancelled { break }
                        comunicados.cargarLista()
                    }
                }
        }
    }

    /// «Hoy» pidió abrir un comunicado que espera «Enterado»: se empuja su detalle una sola vez.
    private func abrirLoPedido() {
        guard let id = estado.pedidoDeAbrir else { return }
        ruta = [ReferenciaDeComunicado(id: id)]
        comunicados.olvidarPedidoDeAbrir()
    }

    // MARK: Estados

    @ViewBuilder
    private var contenido: some View {
        if estado.sinPermiso {
            desplazable {
                TarjetaDeEstado(
                    icono: "lock.fill",
                    titulo: "Sin acceso a los comunicados",
                    mensaje: TextosDeComunicados.sinPermiso
                )
            }
        } else if let lista = estado.lista {
            if lista.isEmpty {
                desplazable {
                    TarjetaDeEstado(
                        icono: "megaphone",
                        titulo: TextosDeComunicados.vacioTitulo,
                        mensaje: TextosDeComunicados.vacioCuerpo + " Desliza hacia abajo para buscar nuevos.",
                        color: Modulo.avisos.color
                    )
                }
            } else {
                filas(lista)
            }
        } else if let error = estado.errorLista {
            desplazable {
                TarjetaDeEstado(
                    icono: "exclamationmark.triangle",
                    titulo: "No pudimos traer los comunicados",
                    mensaje: error,
                    accion: TextosDeMensajes.reintentar,
                    alAccionar: { comunicados.cargarLista() },
                    esError: true
                )
            }
        } else {
            CargandoPantalla(texto: TextosDeComunicados.cargando)
        }
    }

    private func desplazable<V: View>(@ViewBuilder _ bloque: () -> V) -> some View {
        let vista = bloque()
        return ScrollView { vista.padding(.top, 48) }
            .refreshable { await comunicados.recargarLista() }
    }

    /// Sin conexión (con datos a la vista) o un error que no tumba la bandeja.
    @ViewBuilder
    private var avisos: some View {
        if estado.sinConexion && estado.lista != nil {
            AvisoDeConexion(
                texto: TextosDeComunicados.sinConexionConDatos,
                alReintentar: { comunicados.cargarLista() }
            )
        } else if let e = estado.errorLista, estado.lista != nil {
            AvisoDeConexion(texto: e, icono: "exclamationmark.triangle", alReintentar: { comunicados.cargarLista() })
        }
    }

    // MARK: Filas

    private func filas(_ lista: [ComunicadoDeLista]) -> some View {
        List {
            ForEach(lista) { c in
                NavigationLink(value: ReferenciaDeComunicado(id: c.id)) {
                    FilaDeComunicado(comunicado: c)
                }
                .listRowBackground(Marca.superficie)
            }
            if estado.hayMas {
                HStack {
                    Spacer()
                    ProgressView()
                    Spacer()
                }
                .listRowBackground(Color.clear)
                .onAppear { comunicados.cargarMas() }
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .refreshable { await comunicados.recargarLista() }
    }
}

/// Una fila de la bandeja: punto de «sin leer», título, extracto, autor, fecha, clip y la etiqueta de enterado.
private struct FilaDeComunicado: View {
    let comunicado: ComunicadoDeLista

    private var sinLeer: Bool { comunicado.leidoEn == nil }

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Circle()
                .fill(sinLeer ? Marca.azul : Color.clear)
                .frame(width: 10, height: 10)
                .padding(.top, 7)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                Text(comunicado.titulo)
                    .font(.body)
                    .fontWeight(sinLeer ? .bold : .regular)
                    .foregroundColor(Marca.tinta)
                    .lineLimit(2)
                if !comunicado.extracto.isEmpty {
                    Text(comunicado.extracto)
                        .font(.subheadline)
                        .foregroundColor(.secondary)
                        .lineLimit(2)
                }
                Text("\(Comunicados.etiquetaDeAutor(comunicado.autor)) · \(Mensajeria.fechaCorta(comunicado.creadoEn))")
                    .font(.caption)
                    .foregroundColor(.secondary)
                    .lineLimit(2)
                if comunicado.adjuntos > 0 || Comunicados.insignia(comunicado) != .ninguna {
                    HStack(spacing: 8) {
                        if comunicado.adjuntos > 0 {
                            Label(TextosDeComunicados.adjuntos(comunicado.adjuntos), systemImage: "paperclip")
                                .font(.caption)
                                .foregroundColor(.secondary)
                                .labelStyle(.titleAndIcon)
                        }
                        EtiquetaDeEnterado(insignia: Comunicados.insignia(comunicado))
                    }
                }
            }
        }
        .padding(.vertical, 6)
        .frame(minHeight: 44)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Comunicados.etiquetaDeFila(comunicado))
    }
}

/// «Pide enterado» mientras falta la confirmación; «Enterado» cuando ya la dio.
private struct EtiquetaDeEnterado: View {
    let insignia: InsigniaDeComunicado

    var body: some View {
        switch insignia {
        case .ninguna:
            EmptyView()
        case .pideEnterado:
            etiqueta(TextosDeComunicados.pideEnterado, icono: "hand.raised", color: Marca.azul)
        case .enterado:
            etiqueta(TextosDeComunicados.enterado, icono: "checkmark", color: Acceso.sinJuzgar)
        }
    }

    private func etiqueta(_ texto: String, icono: String, color: Color) -> some View {
        HStack(spacing: 4) {
            Image(systemName: icono).font(.caption2.weight(.bold))
            Text(texto).font(.caption.weight(.semibold))
        }
        .foregroundColor(color)
        .padding(.horizontal, 8)
        .padding(.vertical, 3)
        .background(Capsule().fill(color.opacity(0.12)))
    }
}

// MARK: - El detalle

struct PantallaDetalleComunicado: View {
    @ObservedObject var comunicados: ModeloComunicados
    let id: String

    private var estado: EstadoComunicados { comunicados.estado }
    /// Solo cuenta si es el que esta pantalla pidió: el modelo guarda uno a la vez.
    private var esElAbierto: Bool { estado.detalleId == id }

    var body: some View {
        cuerpo
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Marca.fondo)
            .navigationTitle(TextosDeComunicados.tituloDelDetalle)
            .navigationBarTitleDisplayMode(.inline)
            .onAppear { comunicados.abrirDetalle(id) }
            // El archivo bajado se abre con la vista previa del sistema; al cerrarla se borra.
            .quickLookPreview(Binding<URL?>(
                get: { estado.archivo?.url },
                set: { nueva in if nueva == nil { comunicados.cerrarArchivo() } }
            ))
    }

    @ViewBuilder
    private var cuerpo: some View {
        if !esElAbierto {
            CargandoPantalla(texto: "Abriendo el comunicado…")
        } else if estado.detalleNoDisponible {
            TarjetaDeEstado(icono: "exclamationmark.bubble", titulo: TextosDeComunicados.noDisponible)
        } else if let d = estado.detalle {
            contenido(d)
        } else if let error = estado.errorDetalle {
            TarjetaDeEstado(
                icono: "exclamationmark.triangle",
                titulo: "No pudimos abrir el comunicado",
                mensaje: error,
                accion: TextosDeMensajes.reintentar,
                alAccionar: { comunicados.recargarDetalle() },
                esError: true
            )
        } else {
            CargandoPantalla(texto: "Abriendo el comunicado…")
        }
    }

    private func contenido(_ d: ComunicadoDetalle) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if estado.detalleSinConexion {
                    AvisoDeConexion(texto: TextosDeComunicados.sinConexionConDatos)
                        .cornerRadius(8)
                }
                VStack(alignment: .leading, spacing: 6) {
                    Text(d.titulo)
                        .font(.title2)
                        .fontWeight(.bold)
                        .foregroundColor(Marca.tinta)
                        .accessibilityAddTraits(.isHeader)
                    Text("\(Comunicados.etiquetaDeAutor(d.autor)) · \(Mensajeria.fechaLarga(d.creadoEn))")
                        .font(.subheadline)
                        .foregroundColor(.secondary)
                    if !d.destinos.isEmpty {
                        Text("Para: \(d.destinos.joined(separator: ", "))")
                            .font(.subheadline)
                            .foregroundColor(.secondary)
                    }
                }
                Divider()
                // `verbatim`: el texto es del colegio, no una clave de traducción ni Markdown.
                Text(verbatim: d.cuerpo)
                    .font(.body)
                    .foregroundColor(Marca.tinta)
                    .fixedSize(horizontal: false, vertical: true)
                if !d.adjuntos.isEmpty {
                    adjuntos(d.adjuntos)
                }
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .refreshable { comunicados.recargarDetalle() }
        .safeAreaInset(edge: .bottom, spacing: 0) { barraDeEnterado(d) }
    }

    // MARK: Adjuntos

    private func adjuntos(_ lista: [AdjuntoDeComunicado]) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(TextosDeComunicados.archivosAdjuntos)
                .font(.headline)
                .foregroundColor(Marca.tinta)
                .accessibilityAddTraits(.isHeader)
            ForEach(lista) { a in
                Button { comunicados.verAdjunto(a) } label: {
                    HStack(spacing: 12) {
                        Image(systemName: Comunicados.icono(a.tipo))
                            .font(.title3)
                            .foregroundColor(Marca.azul)
                            .frame(width: 32)
                            .accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(a.nombre)
                                .font(.subheadline.weight(.semibold))
                                .foregroundColor(Marca.tinta)
                                .multilineTextAlignment(.leading)
                                .lineLimit(2)
                            Text(Comunicados.tamanoLegible(a.bytes))
                                .font(.caption)
                                .foregroundColor(.secondary)
                        }
                        Spacer(minLength: 0)
                        if estado.descargando == a.id {
                            ProgressView()
                        } else {
                            Image(systemName: "arrow.down.circle")
                                .foregroundColor(Marca.azul)
                                .accessibilityHidden(true)
                        }
                    }
                    .padding(12)
                    .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
                    .background(Marca.superficie)
                    .cornerRadius(12)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(estado.descargando != nil)
                .accessibilityLabel("\(a.nombre), \(Comunicados.tamanoLegible(a.bytes))")
                .accessibilityHint(estado.descargando == a.id ? "Descargando" : "Descarga y abre el archivo")
            }
            if let e = estado.errorAdjunto {
                Text(e)
                    .font(.footnote)
                    .foregroundColor(Acceso.denegado)
            }
        }
    }

    // MARK: «Enterado»

    /// El botón solo si el comunicado lo pidió y todavía falta; después, «Enterado el …».
    @ViewBuilder
    private func barraDeEnterado(_ d: ComunicadoDetalle) -> some View {
        if Comunicados.puedeConfirmar(d) {
            VStack(spacing: 8) {
                Text(TextosDeComunicados.confirmaExplicacion)
                    .font(.footnote)
                    .foregroundColor(.secondary)
                    .multilineTextAlignment(.center)
                if let e = estado.errorEnterado {
                    Text(e)
                        .font(.footnote)
                        .foregroundColor(Acceso.denegado)
                        .multilineTextAlignment(.center)
                }
                Button { comunicados.confirmarEnterado() } label: {
                    HStack(spacing: 8) {
                        if estado.confirmando { ProgressView().tint(.white) }
                        Text(TextosDeComunicados.botonEnterado).fontWeight(.semibold)
                    }
                    .frame(maxWidth: .infinity, minHeight: 52)
                }
                .buttonStyle(.borderedProminent)
                .tint(Marca.azul)
                .disabled(estado.confirmando)
            }
            .padding(16)
            .frame(maxWidth: .infinity)
            .background(Marca.superficie.ignoresSafeArea(edges: .bottom))
            .overlay(Divider(), alignment: .top)
        } else if let texto = Comunicados.textoDeEnterado(d.enteradoEn) {
            HStack(spacing: 8) {
                Image(systemName: "checkmark.circle.fill")
                    .foregroundColor(Marca.azul)
                    .accessibilityHidden(true)
                Text(texto)
                    .font(.subheadline.weight(.semibold))
                    .foregroundColor(Marca.tinta)
            }
            .padding(16)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(Marca.superficie.ignoresSafeArea(edges: .bottom))
            .overlay(Divider(), alignment: .top)
            .accessibilityElement(children: .combine)
        }
    }
}

// MARK: - Desde «Avisos» del alumno

/// La fila de arriba de «Avisos» del alumno: lleva a sus comunicados, con cuántos van sin leer.
struct EntradaDeComunicadosDelAlumno: View {
    @ObservedObject var comunicados: ModeloComunicados
    @State private var abierta = false

    private var sinLeer: Int { comunicados.estado.sinLeer }

    var body: some View {
        Button { abierta = true } label: {
            HStack(spacing: 12) {
                Image(systemName: "megaphone")
                    .font(.title3)
                    .foregroundColor(Marca.azul)
                    .frame(width: 32)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(TextosDeComunicados.entradaDesdeAvisos)
                        .fontWeight(.semibold)
                        .foregroundColor(Marca.tinta)
                    if comunicados.estado.lista != nil {
                        Text(sinLeer == 0 ? "Estás al día" : TextosDeComunicados.sinLeer(sinLeer))
                            .font(.caption)
                            .foregroundColor(.secondary)
                    }
                }
                Spacer(minLength: 0)
                if let n = Mensajeria.insignia(sinLeer) {
                    InsigniaDeNumero(texto: n)
                }
                Image(systemName: "chevron.right")
                    .font(.footnote.weight(.semibold))
                    .foregroundColor(.secondary)
                    .accessibilityHidden(true)
            }
            .padding(16)
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .background(Marca.superficie)
            .cornerRadius(12)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(etiqueta)
        .sheet(isPresented: $abierta) {
            PantallaComunicados(comunicados: comunicados, alCerrar: { abierta = false })
        }
    }

    private var etiqueta: String {
        sinLeer == 0
            ? TextosDeComunicados.entradaDesdeAvisos
            : "\(TextosDeComunicados.entradaDesdeAvisos), \(TextosDeComunicados.sinLeer(sinLeer))"
    }
}

/// El botón «Abrir comunicado» de un aviso de tipo COMUNICADO: abre ese comunicado exacto en una hoja.
/// No pinta nada si el aviso no lleva un comunicado.
struct AbrirComunicadoDelAviso: View {
    let aviso: AvisoDelPortal
    @ObservedObject var comunicados: ModeloComunicados
    /// Al tocar (por ejemplo, para marcar el aviso como leído).
    var alAbrir: () -> Void = {}

    @State private var abierto: ReferenciaDeComunicado?

    var body: some View {
        if let id = AvisosDeMensajeria.comunicadoId(aviso) {
            Button {
                alAbrir()
                abierto = ReferenciaDeComunicado(id: id)
            } label: {
                Text(TextosDeComunicados.abrirDesdeAviso)
                    .frame(minHeight: 44)
                    .padding(.horizontal, 8)
            }
            .buttonStyle(.bordered)
            .tint(Marca.azul)
            .sheet(item: $abierto) { ref in
                NavigationStack {
                    PantallaDetalleComunicado(comunicados: comunicados, id: ref.id)
                        .toolbar {
                            ToolbarItem(placement: .cancellationAction) {
                                Button("Cerrar") { abierto = nil }
                            }
                        }
                }
            }
        }
    }
}
