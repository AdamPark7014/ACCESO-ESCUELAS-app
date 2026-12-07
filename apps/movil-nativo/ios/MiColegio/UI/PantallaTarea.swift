import PhotosUI
import QuickLook
import SwiftUI
import UIKit

/// La tarea a pantalla completa del alumno (boceto `docs/bocetos/app-tarea-alumno`, visto bueno de Adam por tarjeta el
/// 07-12-2026): la cabeza en el color de su materia con quién la da, cuándo vence, cuánto vale y los intentos; las
/// instrucciones, el material y lo hablado con el maestro; «Entregar» fijo abajo. Entregar abre una hoja con Cámara,
/// Archivo y Escribir, y el botón dice qué se va a mandar. Espejo de `ui/PantallaTarea.kt`.
struct PantallaTarea: View {
    @ObservedObject var modelo: ModeloPortal
    let tarea: TareaQueSigue
    @State private var hoja = false
    @State private var mensaje = ""
    @FocusState private var escribiendo: Bool
    @Environment(\.openURL) private var abrirEnlace
    @Environment(\.dismiss) private var volver

    private let zona = RelojEscolar.zonaPorOmision
    private var estado: EstadoPortal { modelo.estado }
    private var d: DetalleDeTarea? { estado.detalleTarea.flatMap { $0.tareaId == tarea.tareaId ? $0 : nil } }
    private var titulo: String { PortadaDeLaFamilia.tituloSinMateria(tarea.titulo, curso: tarea.curso) }
    /// La tarea como viene en la lista más reciente: tras un «no sabemos si llegó» los intentos y avisos se ponen al día.
    private var vigente: TareaQueSigue { estado.clases?.pendientes.first { $0.tareaId == tarea.tareaId } ?? tarea }
    private var hoy: MomentoEscolar {
        let a = MomentoEscolar(Date(), zona: zona)
        return MomentoEscolar(anio: a.anio, mes: a.mes, dia: a.dia, hora: 0, minuto: 0)
    }

    var body: some View {
        ScrollViewReader { desplazar in
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    cabeza
                    if tarea.devuelta, let o = tarea.observacion {
                        tarjeta("Tu maestro te pidió corregir") { Text("«\(o)»").italic().foregroundColor(Marca.tinta) }
                    }
                    if d == nil && estado.cargandoDetalle {
                        ProgressView().frame(maxWidth: .infinity).padding(24)
                    }
                    if let error = estado.errorDetalle {
                        tarjeta("Instrucciones") {
                            Text(error).foregroundColor(Acceso.denegado)
                            Button { modelo.cargarDetalle(vigente) } label: { Text("Reintentar").frame(minHeight: 44).contentShape(Rectangle()) }
                        }
                    }
                    if let d = d {
                        tarjeta("Instrucciones") {
                            Text(d.descripcion ?? "Tu maestro no escribió instrucciones. Si tienes dudas, escríbele abajo.")
                                .foregroundColor(d.descripcion == nil ? .secondary : Marca.tinta)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        materiales(d)
                        conversacion(d).id("conversacion")
                    }
                }
                .padding(16)
            }
            .onChange(of: escribiendo) { si in
                if si { withAnimation { desplazar.scrollTo("conversacion", anchor: .bottom) } }
            }
        }
        .background(Marca.fondo)
        .navigationTitle("Tarea")
        .navigationBarTitleDisplayMode(.inline)
        // Con el teclado arriba la barra se quita: le robaría alto al campo del mensaje.
        .safeAreaInset(edge: .bottom) { if !escribiendo { barraDeEntrega } }
        .onAppear { if estado.tareaAbiertaId != tarea.tareaId { modelo.abrirTarea(vigente) } }
        .sheet(isPresented: $hoja, onDismiss: {
            // Entregada: de vuelta a donde estaba, con la lista ya al día (como Android).
            let hubo = estado.recibo != nil
            modelo.cerrarEntrega()
            if hubo { volver() }
        }) {
            HojaDeEntrega(modelo: modelo, tarea: vigente, titulo: titulo) { hoja = false }
        }
        // El archivo bajado se abre con la vista previa del sistema; al cerrarla se borra.
        .quickLookPreview(Binding<URL?>(
            get: { estado.materialParaAbrir?.url },
            set: { nueva in if nueva == nil { modelo.cerrarMaterial() } }
        ))
    }

    // MARK: Cabeza

    private var cabeza: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text([tarea.curso, d?.docente].compactMap { $0 }.joined(separator: " · ").uppercased())
                .font(.caption.weight(.semibold)).kerning(0.4).foregroundColor(.white.opacity(0.92))
            Text(titulo).font(.title2.weight(.semibold)).foregroundColor(.white)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            let chips = TareaCompleta.chips(vigente, d, hoy: hoy, zona: zona)
            if !chips.isEmpty {
                // Caben de sobra en una fila (son tres a lo más); con letra grande bajan a otra.
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 6) { ForEach(chips, id: \.self) { pastilla($0) } }
                    VStack(alignment: .leading, spacing: 6) { ForEach(chips, id: \.self) { pastilla($0) } }
                }
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 16).fill(ColoresDeMateria.de(tarea.curso)))
    }

    @ViewBuilder
    private func pastilla(_ texto: String) -> some View {
        // Vencida: la misma pastilla ámbar que en «Hoy» y en la hoja de entrega (capataz, 07-12-2026).
        if texto.hasPrefix("Venció") { MarcaDeTarde(texto) } else { pastillaClara(texto) }
    }

    private func pastillaClara(_ texto: String) -> some View {
        Text(texto).font(.caption.weight(.semibold)).foregroundColor(.white)
            .padding(.horizontal, 10).padding(.vertical, 4)
            .background(Capsule().fill(Color.white.opacity(0.2)))
    }

    private func tarjeta<C: View>(_ titulo: String, @ViewBuilder _ contenido: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(titulo).font(.subheadline.weight(.semibold)).foregroundColor(Marca.tinta).accessibilityAddTraits(.isHeader)
            contenido()
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .cornerRadius(12)
    }

    // MARK: Material

    @ViewBuilder private func materiales(_ d: DetalleDeTarea) -> some View {
        let lista = TareaCompleta.materialesAMostrar(d.materiales)
        if !lista.isEmpty {
            tarjeta(lista.contains { $0.deLaTarea } ? "Material de la tarea" : "Material del curso") {
                ForEach(lista) { m in
                    Button { abrir(m) } label: { renglon(m) }
                        .buttonStyle(.plain)
                        .disabled(estado.bajandoMaterial != nil)
                }
                if let e = estado.errorMaterial { Text(e).font(.caption).foregroundColor(Acceso.denegado) }
            }
        }
    }

    private func abrir(_ m: MaterialDeTarea) {
        if m.nombreArchivo == nil, let texto = m.url, let u = URL(string: texto), ["http", "https"].contains(u.scheme?.lowercased() ?? "") {
            abrirEnlace(u)
        } else if m.nombreArchivo != nil {
            modelo.abrirMaterial(m)
        }
    }

    private func renglon(_ m: MaterialDeTarea) -> some View {
        HStack(spacing: 12) {
            Group {
                if TareaCompleta.esEnlace(m) {
                    Image(systemName: "link").font(.system(size: 17, weight: .semibold))
                } else {
                    Text(TareaCompleta.etiqueta(m)).font(.system(size: 11, weight: .bold))
                }
            }
                .foregroundColor(Marca.azul)
                .frame(width: 40, height: 40)
                .background(RoundedRectangle(cornerRadius: 8).fill(Marca.azul.opacity(0.12)))
            VStack(alignment: .leading, spacing: 2) {
                Text(m.titulo).foregroundColor(Marca.tinta).lineLimit(2)
                if let pie = pieDe(m) { Text(pie).font(.caption).foregroundColor(.secondary) }
            }
            Spacer(minLength: 8)
            if estado.bajandoMaterial == m.id { ProgressView() }
        }
        .frame(minHeight: 56)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityHint(m.nombreArchivo == nil ? "Abre el enlace" : "Abre el archivo")
    }

    private func pieDe(_ m: MaterialDeTarea) -> String? {
        if m.nombreArchivo == nil, let u = m.url { return URL(string: u)?.host ?? "Enlace" }
        if let b = m.bytes { return b < 1024 * 1024 ? "\(max(1, b / 1024)) KB" : String(format: "%.1f MB", Double(b) / 1024 / 1024) }
        return nil
    }

    // MARK: Con tu maestro

    private func conversacion(_ d: DetalleDeTarea) -> some View {
        tarjeta("Con tu maestro") {
            if d.comentariosFallaron {
                HStack {
                    Text("No pudimos traer lo que hablaste con tu maestro.").font(.subheadline).foregroundColor(Acceso.denegado)
                    Spacer(minLength: 8)
                    Button { modelo.cargarDetalle(vigente) } label: { Text("Reintentar").frame(minHeight: 44).contentShape(Rectangle()) }
                }
            } else if d.comentarios.isEmpty {
                Text("Lo que le escribas aquí solo lo leen tu maestro y tu familia.").font(.subheadline).foregroundColor(.secondary)
            }
            ForEach(d.comentarios) { c in
                HStack(alignment: .top, spacing: 10) {
                    Text(c.mio ? "Tú" : TareaCompleta.iniciales(c.autor))
                        .font(.caption.weight(.bold)).foregroundColor(.white)
                        .frame(width: 32, height: 32)
                        .background(Circle().fill(c.mio ? Marca.azul : ColoresDeMateria.de(tarea.curso)))
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(c.cuerpo).foregroundColor(Marca.tinta).fixedSize(horizontal: false, vertical: true)
                        Text("\(c.autor) · \(Colegiaturas.fechaCorta(c.creadoEn))").font(.caption).foregroundColor(.secondary)
                    }
                }
                .accessibilityElement(children: .combine)
            }
            HStack(alignment: .bottom, spacing: 8) {
                TextField("Escríbele a tu maestro", text: $mensaje, axis: .vertical)
                    .lineLimit(1...4)
                    .focused($escribiendo)
                    .padding(12)
                    .background(RoundedRectangle(cornerRadius: 10).stroke(Color.secondary.opacity(0.5)))
                    .disabled(estado.escribiendoAlMaestro)
                    // El servidor acepta hasta 1,000 caracteres.
                    .onChange(of: mensaje) { t in if t.count > 1_000 { mensaje = String(t.prefix(1_000)) } }
                Button {
                    modelo.escribirAlMaestro(tarea, cuerpo: mensaje) { mensaje = ""; escribiendo = false }
                } label: {
                    Group {
                        if estado.escribiendoAlMaestro { ProgressView() } else { Image(systemName: "paperplane.fill").font(.title3) }
                    }
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
                }
                .disabled(mensaje.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || estado.escribiendoAlMaestro)
                .accessibilityLabel("Mandar a tu maestro")
            }
            if let e = estado.errorAlMaestro { Text(e).font(.caption).foregroundColor(Acceso.denegado) }
        }
    }

    // MARK: Entregar fijo

    private var barraDeEntrega: some View {
        let tarea = vigente
        let accion = MisClases.accion(tarea)
        return VStack(spacing: 0) {
            Divider()
            Group {
                if accion == nil && tarea.enPapel {
                    Text("Esta tarea se entrega en papel, en clase.").foregroundColor(Marca.tinta)
                } else if accion == nil {
                    Text("Ya no se aceptan entregas de esta tarea.").foregroundColor(Marca.tinta)
                } else if tarea.esCuestionario {
                    Text("El cuestionario se contesta en la página del colegio, con el reloj a la vista.").foregroundColor(Marca.tinta)
                } else if let accion = accion {
                    Button { hoja = true } label: {
                        Text(accion).font(.headline).frame(maxWidth: .infinity, minHeight: 50)
                    }
                    .buttonStyle(.borderedProminent).tint(Marca.azul)
                    .accessibilityLabel("\(accion): \(titulo)")
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 16).padding(.vertical, 12)
        }
        .background(.bar)
    }
}

// MARK: - La hoja de entrega

/// Lo que va en la entrega: el archivo y si es una foto (para que el botón diga «2 fotos»).
private struct PiezaDeEntrega: Identifiable {
    let id = UUID()
    let archivo: ArchivoParaSubir
    let esFoto: Bool
}

/// Cámara primero, Archivo (Fotos o Archivos) y Escribir; el botón dice qué se manda. Espejo de `HojaDeEntrega` en
/// Kotlin. El servidor revisa el tipo real, el antivirus, los intentos y el cierre.
private struct HojaDeEntrega: View {
    @ObservedObject var modelo: ModeloPortal
    let tarea: TareaQueSigue
    let titulo: String
    let cerrar: () -> Void
    @State private var piezas: [PiezaDeEntrega] = []
    /// La hora en que llegó el recibo, en el teléfono: «a qué hora» lo mandaste.
    @State private var horaDelRecibo = ""
    @State private var reciboCopiado = false
    @State private var texto = ""
    @State private var conTextoAbierto: Bool
    @State private var aviso: String?
    @State private var leyendo = false
    @State private var camara = false
    @State private var galeria = false
    @State private var archivos = false
    @State private var elegidas: [PhotosPickerItem] = []

    private let maxArchivos = 5
    private let maxBytes = 25 * 1024 * 1024

    init(modelo: ModeloPortal, tarea: TareaQueSigue, titulo: String, cerrar: @escaping () -> Void) {
        self.modelo = modelo
        self.tarea = tarea
        self.titulo = titulo
        self.cerrar = cerrar
        // TEXTO pide escribir: el campo sale abierto. En AMBOS se abre con «Escribir».
        _conTextoAbierto = State(initialValue: tarea.tipoEntrega == "TEXTO")
    }

    private var estado: EstadoPortal { modelo.estado }
    private var pideArchivo: Bool { MisClases.pideArchivo(tarea) }
    private var pideTexto: Bool { MisClases.pideTexto(tarea) }
    private var lleno: Bool { piezas.count >= maxArchivos }
    private var ocupado: Bool { estado.entregando || leyendo }
    private var conTexto: Bool { pideTexto && !texto.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
    private var textoDelBoton: String {
        let fotos = piezas.filter(\.esFoto).count
        return TareaCompleta.textoDelBoton(fotos: fotos, archivos: piezas.count - fotos, conTexto: conTexto)
    }
    private var listo: Bool {
        !ocupado && MisClases.puedeEnviar(tarea, archivos: piezas.count, texto: pideTexto ? texto : "")
    }
    /// Con trabajo puesto, deslizar la hoja no lo tira: se sale con «Cancelar». A medio envío tampoco se cierra.
    private var sePuedeDeslizar: Bool { !estado.entregando && (estado.recibo != nil || (piezas.isEmpty && texto.isEmpty)) }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if let r = estado.recibo { recibo(r) } else { formulario }
                }
                .padding(20)
            }
            .background(Marca.fondo)
            .navigationTitle(estado.recibo != nil ? "Entregada" : "Entregar «\(titulo)»")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    if estado.recibo == nil { Button("Cancelar", action: cerrar).disabled(estado.entregando) }
                }
            }
            .safeAreaInset(edge: .bottom) {
                VStack(spacing: 0) {
                    Divider()
                    Group {
                        if estado.recibo != nil {
                            Button { cerrar() } label: { Text("Listo").font(.headline).frame(maxWidth: .infinity, minHeight: 50) }
                        } else {
                            Button {
                                aviso = nil // un aviso viejo no debe tapar el error real del servidor
                                let t = texto.trimmingCharacters(in: .whitespacesAndNewlines)
                                modelo.entregar(tareaId: tarea.tareaId, archivos: piezas.map(\.archivo),
                                                texto: t.isEmpty || !pideTexto ? nil : t)
                            } label: {
                                Text(estado.entregando ? "Enviando…" : textoDelBoton).font(.headline).frame(maxWidth: .infinity, minHeight: 50)
                            }
                            .disabled(!listo)
                        }
                    }
                    .buttonStyle(.borderedProminent).tint(Marca.azul)
                    .padding(.horizontal, 20).padding(.vertical, 12)
                }
                .background(.bar)
            }
        }
        .interactiveDismissDisabled(!sePuedeDeslizar)
        .fullScreenCover(isPresented: $camara) {
            Camara { imagen in recibirFoto(imagen) }.ignoresSafeArea()
        }
        .photosPicker(isPresented: $galeria, selection: $elegidas, maxSelectionCount: max(1, maxArchivos - piezas.count), matching: .images)
        .fileImporter(isPresented: $archivos, allowedContentTypes: [.item], allowsMultipleSelection: true) { resultado in
            aviso = nil
            guard case let .success(urls) = resultado else { return }
            leyendo = true
            Task {
                for u in urls {
                    if piezas.count >= maxArchivos { aviso = "Solo caben \(maxArchivos) archivos."; break }
                    switch await leerArchivoParaEntregar(u) {
                    case let .success(a): piezas.append(PiezaDeEntrega(archivo: a, esFoto: false))
                    case let .failure(m): aviso = m.texto
                    }
                }
                leyendo = false
            }
        }
        .onChange(of: elegidas) { lista in recibirDeFotos(lista) }
    }

    @ViewBuilder private var formulario: some View {
        if tarea.grupo == .vencida && !tarea.devuelta { MarcaDeTarde("Fuera de plazo") }
        if let a = TareaCompleta.avisoAntesDeEnviar(tarea) {
            Text(a).font(.subheadline).foregroundColor(.secondary)
        }
        HStack(spacing: 8) {
            if pideArchivo {
                boton("Cámara", icono: "camera.fill", principal: true) { abrirCamara() }
                    .disabled(ocupado || lleno)
                Menu {
                    Button { aviso = nil; galeria = true } label: { Label("Desde Fotos", systemImage: "photo.on.rectangle") }
                    Button { aviso = nil; archivos = true } label: { Label("Desde Archivos", systemImage: "folder") }
                } label: {
                    mosaico("Archivo", icono: "paperclip", principal: false)
                }
                .disabled(ocupado || lleno)
            }
            if pideTexto {
                boton("Escribir", icono: "pencil", principal: false) { conTextoAbierto = true }
                    .disabled(ocupado)
            }
        }
        if pideArchivo {
            Text("\(MisClases.textoTipos). Hasta \(maxArchivos) archivos de 25 MB.").font(.caption).foregroundColor(.secondary)
        }
        ForEach(piezas) { p in
            HStack(spacing: 12) {
                // La foto se ve antes de mandarla: el alumno revisa que salió legible.
                MiniaturaDePieza(pieza: p, lado: 48)
                VStack(alignment: .leading, spacing: 2) {
                    Text(p.archivo.nombre).foregroundColor(Marca.tinta).lineLimit(1)
                    Text(tamano(p.archivo.datos.count)).font(.caption).foregroundColor(.secondary)
                }
                Spacer()
                Button { piezas.removeAll { $0.id == p.id } } label: {
                    Image(systemName: "xmark").frame(width: 44, height: 44).contentShape(Rectangle())
                }
                    .disabled(estado.entregando)
                    .accessibilityLabel("Quitar \(p.archivo.nombre)")
            }
            .padding(.leading, 8).padding(.trailing, 4).padding(.vertical, 8)
            .background(RoundedRectangle(cornerRadius: 12).fill(Marca.superficie))
        }
        if leyendo { ProgressView().frame(maxWidth: .infinity) }
        if pideTexto && conTextoAbierto {
            TextField(tarea.tipoEntrega == "AMBOS" ? "Tu respuesta (opcional si adjuntas)" : "Tu respuesta", text: $texto, axis: .vertical)
                .lineLimit(3...10)
                .padding(12)
                .background(RoundedRectangle(cornerRadius: 10).fill(Marca.superficie))
                .disabled(estado.entregando)
                .onChange(of: texto) { t in if t.count > 20_000 { texto = String(t.prefix(20_000)) } }
        }
        if let m = aviso ?? estado.errorEntrega {
            // Tras un «no sabemos si llegó», si la lista nueva ya no la trae pendiente, ya llegó.
            let yaLlego = aviso == nil && estado.clases.map { c in !c.pendientes.contains { $0.tareaId == tarea.tareaId } } == true
            Text(yaLlego ? "Ya aparece entregada: tu maestro la puede ver. No hace falta volver a mandarla." : m)
                .foregroundColor(yaLlego ? Marca.tinta : Acceso.denegado)
        }
    }

    private func recibo(_ r: ReciboDeEntrega) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            // El título ya dice «Entregada»: aquí no se repite. Lo tarde lleva la pastilla de toda la app.
            if r.tarde { MarcaDeTarde("Llegó tarde") }
            Text(r.tarde ? "La mandaste a las \(horaDelRecibo). Tu maestro ya la puede ver." : "A tiempo, a las \(horaDelRecibo). Tu maestro ya la puede ver.")
                .fontWeight(.semibold).foregroundColor(r.tarde ? Marca.tinta : Acceso.permitido)
            if !piezas.isEmpty {
                Text("Mandaste:").foregroundColor(Marca.tinta)
                ForEach(piezas) { p in
                    HStack(spacing: 10) {
                        MiniaturaDePieza(pieza: p, lado: 40)
                        Text(p.archivo.nombre).foregroundColor(Marca.tinta).lineLimit(1)
                    }
                }
            }
            if !texto.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                Text("Y tu respuesta escrita.").foregroundColor(Marca.tinta)
            }
            // El código se copia con un toque: «Guárdalo» sin forma de guardarlo no servía (capataz, 07-12-2026).
            HStack {
                Text("Recibo: \(r.recibo)").fontWeight(.bold).foregroundColor(Marca.tinta).textSelection(.enabled)
                Spacer(minLength: 8)
                Button(reciboCopiado ? "Copiado" : "Copiar") {
                    UIPasteboard.general.string = r.recibo
                    reciboCopiado = true
                }
                .frame(minHeight: 44)
            }
            Text("Guárdalo: es la prueba de qué mandaste y a qué hora.").font(.caption).foregroundColor(.secondary)
        }
        .onAppear {
            guard horaDelRecibo.isEmpty else { return }
            let f = DateFormatter()
            f.locale = Locale(identifier: "es_MX")
            f.dateFormat = "h:mm a"
            // «a. m.» ya trae su punto: sin quitarlo la frase acabaría en «a. m..».
            var h = f.string(from: Date())
            while h.hasSuffix(".") { h.removeLast() }
            horaDelRecibo = h
        }
    }

    private func boton(_ texto: String, icono: String, principal: Bool, accion: @escaping () -> Void) -> some View {
        Button(action: accion) { mosaico(texto, icono: icono, principal: principal) }.buttonStyle(.plain)
    }

    private func mosaico(_ texto: String, icono: String, principal: Bool) -> some View {
        VStack(spacing: 8) {
            Image(systemName: icono).font(.title2)
            Text(texto).font(.subheadline.weight(.semibold))
        }
        .foregroundColor(principal ? .white : Marca.azul)
        .frame(maxWidth: .infinity, minHeight: 92)
        .background(
            RoundedRectangle(cornerRadius: 16)
                .fill(principal ? Marca.azul : Marca.superficie)
                .overlay(RoundedRectangle(cornerRadius: 16).stroke(principal ? Color.clear : Marca.azul.opacity(0.3)))
        )
        .contentShape(Rectangle())
    }

    /// El número sigue al más alto: quitar «Foto 2» y tomar otra no deja dos «Foto 3».
    private func siguienteFoto() -> Int {
        let usados = piezas.filter(\.esFoto).compactMap { p -> Int? in
            let nombre = p.archivo.nombre
            guard nombre.hasPrefix("Foto ") else { return nil }
            return Int(nombre.dropFirst(5).prefix { $0.isNumber })
        }
        return (usados.max() ?? 0) + 1
    }

    private func tamano(_ bytes: Int) -> String {
        bytes < 1024 * 1024 ? "\(max(1, bytes / 1024)) KB" : String(format: "%.1f MB", Double(bytes) / 1024 / 1024)
    }

    /// Sin cámara (el simulador, un iPad sin ella) se elige de Fotos: la foto del cuaderno suele estar ahí.
    private func abrirCamara() {
        aviso = nil
        if UIImagePickerController.isSourceTypeAvailable(.camera) { camara = true } else { galeria = true }
    }

    private func recibirFoto(_ imagen: UIImage?) {
        camara = false
        guard let imagen = imagen else { return }
        guard piezas.count < maxArchivos else { aviso = "Solo caben \(maxArchivos) archivos."; return }
        leyendo = true
        let numero = siguienteFoto()
        Task {
            let datos = await Task.detached(priority: .userInitiated) { imagen.jpegData(compressionQuality: 0.8) }.value
            if let datos = datos, datos.count <= maxBytes {
                piezas.append(PiezaDeEntrega(archivo: ArchivoParaSubir(nombre: "Foto \(numero).jpg", tipo: "image/jpeg", datos: datos), esFoto: true))
            } else {
                aviso = datos == nil ? "La cámara no guardó la foto. Vuelve a intentarlo." : "La foto pasa de 25 MB."
            }
            leyendo = false
        }
    }

    private func recibirDeFotos(_ lista: [PhotosPickerItem]) {
        guard !lista.isEmpty else { return }
        leyendo = true
        Task {
            for item in lista {
                if piezas.count >= maxArchivos { aviso = "Solo caben \(maxArchivos) archivos."; break }
                guard let datos = try? await item.loadTransferable(type: Data.self) else { aviso = "No se pudo leer una foto."; continue }
                if datos.count > maxBytes { aviso = "Una foto pasa de 25 MB."; continue }
                let tipo = item.supportedContentTypes.first
                let numero = siguienteFoto()
                piezas.append(PiezaDeEntrega(
                    archivo: ArchivoParaSubir(nombre: "Foto \(numero).\(tipo?.preferredFilenameExtension ?? "jpg")",
                                              tipo: tipo?.preferredMIMEType ?? "image/jpeg", datos: datos),
                    esFoto: true))
            }
            elegidas = []
            leyendo = false
        }
    }
}

/// La cámara del sistema. Devuelve la foto o `nil` si se canceló.
private struct Camara: UIViewControllerRepresentable {
    let alTerminar: (UIImage?) -> Void

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let c = UIImagePickerController()
        c.sourceType = .camera
        c.delegate = context.coordinator
        return c
    }

    func updateUIViewController(_ uiViewController: UIImagePickerController, context: Context) {}

    func makeCoordinator() -> Coordinador { Coordinador(alTerminar) }

    final class Coordinador: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let alTerminar: (UIImage?) -> Void
        init(_ alTerminar: @escaping (UIImage?) -> Void) { self.alTerminar = alTerminar }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            alTerminar(info[.originalImage] as? UIImage)
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { alTerminar(nil) }
    }
}

/// Miniatura de lo que se va a entregar: la imagen misma si es foto o imagen; si no, el ícono del documento.
/// Se reduce al tamaño del cuadro (nunca la foto completa en memoria). Espejo de `MiniaturaDePieza` en Android.
private struct MiniaturaDePieza: View {
    let pieza: PiezaDeEntrega
    let lado: CGFloat
    @State private var imagen: UIImage?

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 8).fill(Color(.secondarySystemBackground))
            if let imagen {
                Image(uiImage: imagen).resizable().scaledToFill()
            } else {
                Image(systemName: pieza.esFoto ? "camera" : "doc").foregroundColor(.secondary)
            }
        }
        .frame(width: lado, height: lado)
        .clipShape(RoundedRectangle(cornerRadius: 8))
        .accessibilityHidden(true)
        .task(id: pieza.id) {
            guard pieza.esFoto || pieza.archivo.tipo.hasPrefix("image/") else { return }
            let datos = pieza.archivo.datos
            let px = lado * 3
            imagen = await Task.detached(priority: .utility) {
                UIImage(data: datos)?.preparingThumbnail(of: CGSize(width: px, height: px))
            }.value
        }
    }
}
