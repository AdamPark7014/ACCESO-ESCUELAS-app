import SwiftUI
import UIKit

/* ══════════════════════════════════════════════════════════════════════════
   MENSAJES DIRECTOS MAESTRO-FAMILIA

   La lista de conversaciones, la conversación y las hojas «Nuevo mensaje» y
   «Reportar». Para TUTOR y DOCENTE; el alumno no tiene mensajes.

   Estilo de chat de WhatsApp en lo que importa en una escuela: iniciales,
   «sin leer», palomitas, burbujas por día, el campo fijo abajo que sube con el
   teclado. Lo que lo distingue: el aviso fijo de que la escuela conserva la
   conversación, «Reportar» (el único camino para que la dirección la lea) y
   que lo escrito sin señal queda a la vista con «Reintentar», sin duplicarse.

   Qué no hay aquí: redactar comunicados ni revisar conversaciones reportadas
   (eso es de la dirección y se hace en la web, «no aplica en el teléfono»).
   ══════════════════════════════════════════════════════════════════════════ */

// MARK: - La lista

struct PantallaMensajes: View {
    @ObservedObject var mensajes: ModeloMensajes
    let alSalir: () -> Void

    @State private var ruta: [ReferenciaDeConversacion] = []
    @State private var nuevo = false
    /// La conversación elegida en «Nuevo mensaje»: se abre cuando la hoja termina de cerrarse.
    @State private var pendiente: ReferenciaDeConversacion?
    @State private var porOcultar: ConversacionDeLista?

    private var estado: EstadoMensajes { mensajes.estado }

    var body: some View {
        NavigationStack(path: $ruta) {
            contenido
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Marca.fondo)
                .safeAreaInset(edge: .top, spacing: 0) { avisos }
                .navigationTitle(TextosDeMensajes.titulo)
                .toolbar {
                    ToolbarItemGroup(placement: .navigationBarTrailing) {
                        Button { nuevo = true } label: {
                            Image(systemName: "square.and.pencil")
                        }
                        .accessibilityLabel(TextosDeMensajes.nuevoMensaje)
                        MenuDeCuenta(
                            actualizando: mensajes.estado.cargandoLista,
                            alActualizar: { mensajes.cargarLista() },
                            alSalir: alSalir
                        )
                    }
                }
                .navigationDestination(for: ReferenciaDeConversacion.self) { ref in
                    PantallaConversacion(mensajes: mensajes, referencia: ref)
                }
                // Al entrar y cada vez que se vuelve de una conversación (la cifra de «sin leer» cambió).
                .onAppear { mensajes.cargarLista() }
                // Mientras la lista está a la vista, se pone al día cada 30 s.
                .task {
                    while !Task.isCancelled {
                        try? await Task.sleep(nanoseconds: 30_000_000_000)
                        if Task.isCancelled { break }
                        mensajes.cargarLista()
                    }
                }
        }
        .sheet(isPresented: $nuevo, onDismiss: {
            if let elegida = pendiente {
                pendiente = nil
                ruta.append(elegida)
            }
        }) {
            HojaNuevoMensaje(mensajes: mensajes, alElegir: { elegida in
                pendiente = elegida
                nuevo = false
            })
        }
        .confirmationDialog(
            "¿Ocultar esta conversación?",
            isPresented: Binding(get: { porOcultar != nil }, set: { visible in if !visible { porOcultar = nil } }),
            titleVisibility: .visible,
            presenting: porOcultar
        ) { conversacion in
            Button("Ocultar") { mensajes.ocultarDeLaLista(conversacion.id) }
            Button("Cancelar", role: .cancel) {}
        } message: { conversacion in
            Text(TextosDeMensajes.ocultarConversacion(conversacion.contraparte.nombre))
        }
    }

    // MARK: Estados

    @ViewBuilder
    private var contenido: some View {
        if estado.listaSinPermiso {
            desplazable {
                TarjetaDeEstado(
                    icono: "lock.fill",
                    titulo: "Sin acceso a los mensajes",
                    mensaje: TextosDeMensajes.sinPermiso
                )
            }
        } else if let lista = estado.conversaciones {
            if lista.isEmpty {
                desplazable { vacio }
            } else {
                filas(lista)
            }
        } else if let error = estado.errorLista {
            desplazable {
                TarjetaDeEstado(
                    icono: "exclamationmark.triangle",
                    titulo: "No pudimos traer tus mensajes",
                    mensaje: error,
                    accion: TextosDeMensajes.reintentar,
                    alAccionar: { mensajes.cargarLista() },
                    esError: true
                )
            }
        } else {
            CargandoPantalla(texto: TextosDeMensajes.cargando)
        }
    }

    private var vacio: some View {
        TarjetaDeEstado(
            icono: "bubble.left.and.bubble.right",
            titulo: TextosDeMensajes.vacioTitulo,
            mensaje: mensajes.esMaestro ? TextosDeMensajes.vacioDeMaestro : TextosDeMensajes.vacioDeFamilia,
            // Sin botón aquí: «Nuevo mensaje» ya está en la barra (dos botones iguales confundían).
            color: Modulo.mensajes.color
        )
    }

    /// Un estado de pantalla completa que también se puede «jalar para actualizar».
    private func desplazable<V: View>(@ViewBuilder _ bloque: () -> V) -> some View {
        let vista = bloque()
        return ScrollView { vista.padding(.top, 48) }
            .refreshable { await mensajes.recargarLista() }
    }

    /// Lo que va sobre la lista: sin conexión (con datos a la vista), un error que no la tumba, el resultado de una acción.
    @ViewBuilder
    private var avisos: some View {
        VStack(spacing: 0) {
            if estado.listaSinConexion && estado.conversaciones != nil {
                AvisoDeConexion(
                    texto: TextosDeMensajes.sinConexionConDatos,
                    alReintentar: { mensajes.cargarLista() }
                )
            } else if let e = estado.errorLista, estado.conversaciones != nil {
                AvisoDeConexion(texto: e, icono: "exclamationmark.triangle", alReintentar: { mensajes.cargarLista() })
            }
            if let a = estado.avisoDeAccion {
                AvisoDeAccion(
                    texto: a,
                    esError: estado.avisoDeAccionEsError,
                    alCerrar: { mensajes.cerrarAvisoDeAccion() }
                )
            }
        }
    }

    // MARK: Filas

    private func filas(_ lista: [ConversacionDeLista]) -> some View {
        let ahora = Date()
        return List {
            ForEach(lista) { c in
                NavigationLink(value: referencia(de: c)) {
                    FilaDeConversacion(conversacion: c, ahora: ahora)
                }
                .listRowBackground(Marca.superficie)
                .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                    Button { porOcultar = c } label: {
                        Label("Ocultar", systemImage: "eye.slash")
                    }
                    .tint(Marca.azul)
                }
            }
            if estado.hayMasConversaciones {
                HStack {
                    Spacer()
                    ProgressView()
                    Spacer()
                }
                .listRowBackground(Color.clear)
                .onAppear { mensajes.cargarMasConversaciones() }
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .refreshable { await mensajes.recargarLista() }
    }

    private func referencia(de c: ConversacionDeLista) -> ReferenciaDeConversacion {
        ReferenciaDeConversacion(
            conversacionId: c.id,
            contraparteId: c.contraparte.id,
            nombre: c.contraparte.nombre,
            detalle: c.contraparte.detalle
        )
    }
}

/// Una fila de «Mensajes»: iniciales, nombre, «Madre de Ana López», último mensaje, hora y «sin leer».
private struct FilaDeConversacion: View {
    let conversacion: ConversacionDeLista
    let ahora: Date

    private var sinLeer: Bool { conversacion.noLeidos > 0 }

    private var palomitas: Palomitas {
        guard let u = conversacion.ultimo, u.mio else { return .ninguna }
        return u.visto ? .visto : .enviado
    }

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            AvatarContacto(nombre: conversacion.contraparte.nombre)
            VStack(alignment: .leading, spacing: 2) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(conversacion.contraparte.nombre)
                        .font(.body)
                        .fontWeight(sinLeer ? .bold : .semibold)
                        .foregroundColor(Marca.tinta)
                        .lineLimit(1)
                    Spacer(minLength: 0)
                    if let u = conversacion.ultimo {
                        Text(Mensajeria.horaRelativa(u.creadoEn, ahora: ahora))
                            .font(.caption)
                            .foregroundColor(sinLeer ? Marca.azul : Color.secondary)
                    }
                }
                if !conversacion.contraparte.detalle.isEmpty {
                    Text(conversacion.contraparte.detalle)
                        .font(.caption)
                        .foregroundColor(.secondary)
                        .lineLimit(1)
                }
                HStack(alignment: .top, spacing: 4) {
                    if let u = conversacion.ultimo {
                        if palomitas != .ninguna {
                            IconoDePalomitas(palomitas: palomitas)
                                .padding(.top, 3)
                        }
                        Text(u.extracto)
                            .font(.subheadline)
                            .foregroundColor(sinLeer ? Marca.tinta : Color.secondary)
                            .lineLimit(2)
                    }
                    Spacer(minLength: 8)
                    if let n = Mensajeria.insignia(conversacion.noLeidos) {
                        InsigniaDeNumero(texto: n)
                    }
                }
            }
        }
        .padding(.vertical, 6)
        .frame(minHeight: 44)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Mensajeria.etiquetaDeFila(conversacion, ahora: ahora))
    }
}

// MARK: - La conversación

struct PantallaConversacion: View {
    @ObservedObject var mensajes: ModeloMensajes
    let referencia: ReferenciaDeConversacion

    @State private var texto = ""
    @State private var avisoAbierto = false
    @State private var reportando = false
    @State private var confirmarOcultar = false
    @State private var mensajeAOcultar: MensajeDeChat?
    /// ¿El final de la conversación está a la vista? Decide si un mensaje que llega baja el desplazamiento.
    @State private var alFinal = true
    @State private var yaDesplazo = false
    @FocusState private var enfocado: Bool
    @Environment(\.dismiss) private var cerrar
    @Environment(\.accessibilityReduceMotion) private var sinMovimiento

    private var estado: EstadoMensajes { mensajes.estado }
    private var esLaAbierta: Bool { estado.claveAbierta == referencia.clave }

    /// Lo descargado y, al final, lo que sigue en camino o falló.
    private var visibles: [MensajeDeChat] {
        Mensajeria.visibles(servidor: estado.mensajes, salida: estado.salida, clave: referencia.clave)
    }

    var body: some View {
        VStack(spacing: 0) {
            if esLaAbierta, let abierta = estado.abierta {
                avisoDeEscuela(abierta.avisoEscuela)
            }
            avisos
            cuerpo
        }
        .background(Marca.fondo)
        .navigationTitle(referencia.nombre)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) {
                VStack(spacing: 0) {
                    Text(referencia.nombre)
                        .font(.headline)
                        .foregroundColor(Marca.tinta)
                        .lineLimit(1)
                    if !referencia.detalle.isEmpty {
                        Text(referencia.detalle)
                            .font(.caption)
                            .foregroundColor(.secondary)
                            .lineLimit(1)
                    }
                }
                .accessibilityElement(children: .combine)
                .accessibilityAddTraits(.isHeader)
            }
            ToolbarItem(placement: .navigationBarTrailing) {
                Menu {
                    Button { reportando = true } label: {
                        Label("Reportar conversación", systemImage: "flag")
                    }
                    Button(role: .destructive) { confirmarOcultar = true } label: {
                        Label("Ocultar conversación", systemImage: "eye.slash")
                    }
                } label: {
                    Image(systemName: "ellipsis.circle")
                        .accessibilityLabel("Más opciones de la conversación")
                }
                // Una conversación nueva todavía no existe en el servidor: no hay qué reportar ni ocultar.
                .disabled(!esLaAbierta || estado.abierta?.id == nil || estado.ocultando)
            }
        }
        .sheet(isPresented: $reportando) {
            HojaReportar(mensajes: mensajes, alTerminar: { reportando = false })
        }
        .confirmationDialog("¿Ocultar esta conversación?", isPresented: $confirmarOcultar, titleVisibility: .visible) {
            Button("Ocultar", role: .destructive) {
                mensajes.ocultarConversacionAbierta(alTerminar: { cerrar() })
            }
            Button("Cancelar", role: .cancel) {}
        } message: {
            Text(TextosDeMensajes.ocultarConversacion(referencia.nombre))
        }
        .onAppear { mensajes.abrir(referencia) }
        // Mientras la conversación está a la vista, se pone al día cada 12 s: mensajes nuevos y «visto».
        .task(id: referencia.clave) {
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 12_000_000_000)
                if Task.isCancelled { break }
                mensajes.actualizarConversacion()
            }
        }
    }

    // MARK: Aviso de la escuela (fijo)

    private func avisoDeEscuela(_ aviso: String) -> some View {
        Button {
            withAnimation(sinMovimiento ? nil : Animation.easeInOut(duration: 0.2)) { avisoAbierto.toggle() }
        } label: {
            HStack(alignment: .top, spacing: 8) {
                Image(systemName: "info.circle").accessibilityHidden(true)
                Text(aviso)
                    .font(.caption)
                    .multilineTextAlignment(.leading)
                    .lineLimit(avisoAbierto ? nil : 2)
                Spacer(minLength: 0)
                Image(systemName: avisoAbierto ? "chevron.up" : "chevron.down")
                    .font(.caption2)
                    .accessibilityHidden(true)
            }
            .foregroundColor(Marca.tinta)
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .background(Marca.azul.opacity(0.08))
        }
        .buttonStyle(.plain)
        .accessibilityHint(avisoAbierto ? "Toca para reducir el aviso" : "Toca para leer el aviso completo")
    }

    @ViewBuilder
    private var avisos: some View {
        VStack(spacing: 0) {
            if esLaAbierta && estado.conversacionSinConexion && !visibles.isEmpty {
                AvisoDeConexion(
                    texto: TextosDeMensajes.sinConexionConDatos,
                    alReintentar: { mensajes.recargarConversacion() }
                )
            }
            if esLaAbierta, let a = estado.avisoDeAccion {
                AvisoDeAccion(
                    texto: a,
                    esError: estado.avisoDeAccionEsError,
                    alCerrar: { mensajes.cerrarAvisoDeAccion() }
                )
            }
        }
    }

    // MARK: Cuerpo

    @ViewBuilder
    private var cuerpo: some View {
        if !esLaAbierta {
            CargandoPantalla(texto: "Abriendo la conversación…")
        } else if estado.conversacionNoDisponible {
            TarjetaDeEstado(icono: "exclamationmark.bubble", titulo: TextosDeMensajes.noDisponible)
                .frame(maxHeight: .infinity)
        } else if let error = estado.errorConversacion, visibles.isEmpty {
            TarjetaDeEstado(
                icono: "exclamationmark.triangle",
                titulo: "No pudimos abrir la conversación",
                mensaje: error,
                accion: TextosDeMensajes.reintentar,
                alAccionar: { mensajes.recargarConversacion() },
                esError: true
            )
            .frame(maxHeight: .infinity)
        } else if estado.cargandoConversacion && visibles.isEmpty {
            CargandoPantalla(texto: "Abriendo la conversación…")
        } else {
            conversacion
        }
    }

    private var conversacion: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: 6) {
                    encabezadoDeAnteriores
                    ForEach(Mensajeria.agruparPorDia(visibles), id: \.clave) { grupo in
                        SeparadorDeDia(etiqueta: Mensajeria.etiquetaDeDia(grupo.clave, ahora: Date()))
                        ForEach(grupo.mensajes) { m in
                            burbuja(m).id(m.clave)
                        }
                    }
                    if visibles.isEmpty {
                        VStack(spacing: 4) {
                            Text(TextosDeMensajes.todaviaSinMensajes)
                                .font(.headline)
                                .foregroundColor(Marca.tinta)
                            Text(vacioDeLaConversacion)
                                .font(.subheadline)
                                .foregroundColor(.secondary)
                        }
                        .multilineTextAlignment(.center)
                        .padding(24)
                        .accessibilityElement(children: .combine)
                    }
                    Color.clear
                        .frame(height: 1)
                        .id("fin")
                        .onAppear { alFinal = true }
                        .onDisappear { alFinal = false }
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
            }
            .scrollDismissesKeyboard(.interactively)
            .safeAreaInset(edge: .bottom, spacing: 0) { compositor }
            // Un solo diálogo para todas las burbujas (uno por burbuja se pisarían entre sí).
            .confirmationDialog(
                "¿Ocultar este mensaje?",
                isPresented: Binding(get: { mensajeAOcultar != nil }, set: { visible in if !visible { mensajeAOcultar = nil } }),
                titleVisibility: .visible,
                presenting: mensajeAOcultar
            ) { aOcultar in
                Button(TextosDeMensajes.ocultarParaMi, role: .destructive) { mensajes.ocultarMensaje(aOcultar.clave) }
                Button("Cancelar", role: .cancel) {}
            } message: { _ in
                Text(TextosDeMensajes.ocultarMensajeConfirmacion)
            }
            .onAppear {
                irAlFinal(proxy, animado: false)
                yaDesplazo = !visibles.isEmpty
            }
            // Llegó o se mandó un mensaje: baja si es mío o si ya se estaba al final (si se leía
            // algo anterior, no se le quita de donde estaba).
            .onChange(of: visibles.last?.clave) { _ in
                guard let ultimo = visibles.last else { return }
                if !yaDesplazo || ultimo.mio || alFinal {
                    irAlFinal(proxy, animado: yaDesplazo)
                    yaDesplazo = true
                }
            }
            // Llegaron mensajes anteriores: se vuelve a poner a la vista el que estaba arriba.
            .onChange(of: estado.cargasDeAnteriores) { _ in
                guard let ancla = estado.anclaDeAnteriores else { return }
                DispatchQueue.main.async { proxy.scrollTo(ancla, anchor: .top) }
            }
            // Con el teclado arriba, el final queda a la vista.
            .onChange(of: enfocado) { activo in
                if activo { irAlFinal(proxy, animado: true, despues: 0.3) }
            }
        }
    }

    private var vacioDeLaConversacion: String {
        "Escribe el primero a \(referencia.nombre)."
    }

    private func irAlFinal(_ proxy: ScrollViewProxy, animado: Bool, despues: Double = 0) {
        let accion: () -> Void = {
            if animado && !sinMovimiento {
                withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo("fin", anchor: .bottom) }
            } else {
                proxy.scrollTo("fin", anchor: .bottom)
            }
        }
        if despues > 0 {
            DispatchQueue.main.asyncAfter(deadline: .now() + despues, execute: accion)
        } else {
            DispatchQueue.main.async(execute: accion)
        }
    }

    @ViewBuilder
    private var encabezadoDeAnteriores: some View {
        if estado.hayMasAnteriores {
            VStack(spacing: 4) {
                if estado.cargandoAnteriores {
                    ProgressView().frame(minHeight: 44)
                } else {
                    Button(TextosDeMensajes.cargarAnteriores) { mensajes.cargarAnteriores() }
                        .font(.subheadline.weight(.semibold))
                        .frame(minHeight: 44)
                }
                if let e = estado.errorAnteriores {
                    Text(e).font(.caption).foregroundColor(Acceso.denegado)
                }
            }
        }
    }

    private func burbuja(_ m: MensajeDeChat) -> some View {
        let enSalida = estado.salida.first(where: { $0.mensaje.clave == m.clave })
        return BurbujaDeMensaje(
            mensaje: m,
            contraparte: referencia.nombre,
            motivo: enSalida?.motivo,
            puedeOcultar: m.servidorId != nil,
            alReintentar: { mensajes.reintentar(m.clave) },
            alDescartar: { mensajes.descartar(m.clave) },
            alOcultar: { mensajeAOcultar = m }
        )
    }

    // MARK: El campo para escribir (fijo abajo)

    private var compositor: some View {
        VStack(spacing: 0) {
            Divider()
            if estado.abierta?.puedeEscribir ?? true {
                escritura
            } else {
                Text(estado.abierta?.motivoBloqueo ?? Mensajeria.motivoDeBloqueoPorOmision)
                    .font(.subheadline)
                    .foregroundColor(Marca.tinta)
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity)
                    .padding(16)
            }
        }
        .background(Marca.fondo.ignoresSafeArea(edges: .bottom))
    }

    private var puedeMandar: Bool {
        if case .valido = Mensajeria.validarMensaje(texto) { return mensajes.puedeEnviar }
        return false
    }

    private var caracteres: Int { Mensajeria.caracteres(texto) }

    private var escritura: some View {
        VStack(alignment: .trailing, spacing: 2) {
            HStack(alignment: .bottom, spacing: 8) {
                TextField(TextosDeMensajes.escribe, text: $texto, axis: .vertical)
                    .lineLimit(1...5)
                    .focused($enfocado)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .frame(minHeight: 44)
                    .background(RoundedRectangle(cornerRadius: 22, style: .continuous).fill(Marca.superficie))
                    .overlay(
                        RoundedRectangle(cornerRadius: 22, style: .continuous)
                            .stroke(Color.black.opacity(0.12), lineWidth: 1)
                    )
                    .accessibilityLabel(TextosDeMensajes.escribe)
                Button { enviar() } label: {
                    Image(systemName: "arrow.up.circle.fill")
                        .font(.system(size: 34))
                        .foregroundColor(puedeMandar ? Marca.azul : Color.gray.opacity(0.45))
                        .frame(width: 44, height: 44)
                }
                .disabled(!puedeMandar)
                .accessibilityLabel("Enviar mensaje")
            }
            if let contador = Mensajeria.contadorDeLimite(texto) {
                Text(contador)
                    .font(.caption)
                    .foregroundColor(caracteres > Mensajeria.limiteDeMensaje ? Acceso.denegado : Color.secondary)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
    }

    private func enviar() {
        // El campo solo se vacía si el mensaje se aceptó: un envío rechazado no pierde lo escrito.
        if mensajes.enviar(texto) { texto = "" }
    }
}

/// Una burbuja. Las mías van a la derecha en azul, las de la otra persona a la izquierda en blanco.
private struct BurbujaDeMensaje: View {
    let mensaje: MensajeDeChat
    let contraparte: String
    /// Por qué falló el envío, si el servidor lo dijo.
    let motivo: String?
    let puedeOcultar: Bool
    let alReintentar: () -> Void
    let alDescartar: () -> Void
    let alOcultar: () -> Void

    var body: some View {
        HStack(spacing: 0) {
            if mensaje.mio { Spacer(minLength: 48) }
            VStack(alignment: mensaje.mio ? .trailing : .leading, spacing: 4) {
                globo
                if mensaje.mio && mensaje.envio == .fallido { fallo }
            }
            if !mensaje.mio { Spacer(minLength: 48) }
        }
    }

    private var globo: some View {
        VStack(alignment: .trailing, spacing: 2) {
            Text(verbatim: mensaje.cuerpo)
                .font(.body)
                .foregroundColor(mensaje.mio ? Color.white : Marca.tinta)
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 4) {
                Text(Mensajeria.hora(mensaje.creadoEn))
                    .font(.caption2)
                    .foregroundColor(mensaje.mio ? Color.white.opacity(0.8) : Color.secondary)
                IconoDePalomitas(
                    palomitas: Mensajeria.palomitas(mensaje),
                    colorBase: Color.white.opacity(0.8),
                    colorVisto: Marca.claro
                )
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .fill(mensaje.mio ? Marca.azul : Marca.superficie)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Color.black.opacity(mensaje.mio ? 0 : 0.08), lineWidth: 1)
        )
        .contextMenu {
            Button { UIPasteboard.general.string = mensaje.cuerpo } label: {
                Label("Copiar", systemImage: "doc.on.doc")
            }
            if puedeOcultar {
                Button(role: .destructive, action: alOcultar) {
                    Label(TextosDeMensajes.ocultarParaMi, systemImage: "eye.slash")
                }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Mensajeria.etiquetaDeBurbuja(mensaje, contraparte: contraparte))
        .accessibilityAction(named: "Copiar") { UIPasteboard.general.string = mensaje.cuerpo }
        .accessibilityAction(named: TextosDeMensajes.ocultarParaMi) { if puedeOcultar { alOcultar() } }
    }

    private var textoDelFallo: String {
        motivo ?? "\(TextosDeMensajes.noSeEnvio). Revisa tu conexión e inténtalo de nuevo."
    }

    /// «No se envió», con el motivo y las dos salidas. Reintentar manda el mismo mensaje sin duplicarlo.
    private var fallo: some View {
        VStack(alignment: .trailing, spacing: 4) {
            Text(textoDelFallo)
                .font(.caption)
                .foregroundColor(Acceso.denegado)
                .multilineTextAlignment(.trailing)
            HStack(spacing: 8) {
                Button(action: alDescartar) {
                    Text(TextosDeMensajes.descartar)
                        .frame(minHeight: 44)
                        .padding(.horizontal, 8)
                }
                .buttonStyle(.bordered)
                Button(action: alReintentar) {
                    Text(TextosDeMensajes.reintentar)
                        .fontWeight(.semibold)
                        .frame(minHeight: 44)
                        .padding(.horizontal, 8)
                }
                .buttonStyle(.borderedProminent)
            }
            .tint(Marca.azul)
        }
    }
}

/// «Hoy», «Ayer», «Lunes», «3 de diciembre».
private struct SeparadorDeDia: View {
    let etiqueta: String

    var body: some View {
        Text(etiqueta)
            .font(.caption.weight(.semibold))
            .foregroundColor(Marca.tinta)
            .padding(.horizontal, 12)
            .padding(.vertical, 4)
            .background(Capsule().fill(Color.black.opacity(0.07)))
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
            .accessibilityAddTraits(.isHeader)
    }
}

// MARK: - Reportar

/// «Reportar»: la descripción (1 a 1000) va a la dirección. Solo entonces ella puede leer la
/// conversación, y queda registrado quién la abrió y cuándo; la hoja lo dice antes de enviar.
private struct HojaReportar: View {
    @ObservedObject var mensajes: ModeloMensajes
    let alTerminar: () -> Void

    @State private var descripcion = ""
    @Environment(\.dismiss) private var cerrar

    private var caracteres: Int { Mensajeria.caracteres(descripcion) }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text(TextosDeMensajes.reportarExplicacion)
                        .font(.subheadline)
                        .foregroundColor(Marca.tinta)
                    Text(TextosDeMensajes.reportarUso)
                        .font(.footnote)
                        .foregroundColor(.secondary)
                }
                Section(header: Text("¿Qué pasó?")) {
                    TextEditor(text: $descripcion)
                        .frame(minHeight: 140)
                        .accessibilityLabel("Descripción del reporte")
                    if let contador = Mensajeria.contadorDeLimite(descripcion, maximo: Mensajeria.limiteDeReporte) {
                        Text(contador)
                            .font(.caption)
                            .foregroundColor(caracteres > Mensajeria.limiteDeReporte ? Acceso.denegado : Color.secondary)
                            .frame(maxWidth: .infinity, alignment: .trailing)
                    }
                }
                if let e = mensajes.estado.errorReporte {
                    Section {
                        Text(e).foregroundColor(Acceso.denegado)
                    }
                }
            }
            .navigationTitle(TextosDeMensajes.reportarTitulo)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { cerrar() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if mensajes.estado.reportando {
                        ProgressView()
                    } else {
                        Button(TextosDeMensajes.enviarReporte) { mensajes.reportar(descripcion, alTerminar: alTerminar) }
                            .fontWeight(.semibold)
                    }
                }
            }
            .onAppear { mensajes.limpiarErrorDeReporte() }
            .onChange(of: descripcion) { _ in
                if mensajes.estado.errorReporte != nil { mensajes.limpiarErrorDeReporte() }
            }
        }
    }
}

// MARK: - Nuevo mensaje

/// El selector de contacto. Los maestros eligen a la familia de un alumno de sus grupos; las
/// familias, a un maestro de sus hijos. Elegir no manda nada: abre la conversación (nueva o ya existente).
private struct HojaNuevoMensaje: View {
    @ObservedObject var mensajes: ModeloMensajes
    let alElegir: (ReferenciaDeConversacion) -> Void

    @State private var buscar = ""
    @Environment(\.dismiss) private var cerrar

    var body: some View {
        NavigationStack {
            contenido
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Marca.fondo)
                .navigationTitle(TextosDeMensajes.nuevoMensaje)
                .navigationBarTitleDisplayMode(.inline)
                .searchable(
                    text: $buscar,
                    placement: .navigationBarDrawer(displayMode: .always),
                    prompt: "Buscar por nombre"
                )
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Cancelar") { cerrar() }
                    }
                }
        }
        .onAppear { mensajes.cargarContactos() }
    }

    @ViewBuilder
    private var contenido: some View {
        if let c = mensajes.estado.contactos {
            if c.contactos.isEmpty {
                vacioDeContactos(c)
            } else {
                lista(c)
            }
        } else if let error = mensajes.estado.errorContactos {
            TarjetaDeEstado(
                icono: "exclamationmark.triangle",
                titulo: "No pudimos traer tus contactos",
                mensaje: error,
                accion: TextosDeMensajes.reintentar,
                alAccionar: { mensajes.cargarContactos() },
                esError: true
            )
        } else {
            CargandoPantalla(texto: "Cargando contactos…")
        }
    }

    private func vacioDeContactos(_ c: ContactosDeMensajes) -> some View {
        let vacio = TextosDeMensajes.vacioDeContactos(esMaestro: mensajes.esMaestro)
        return VStack(spacing: 0) {
            TarjetaDeEstado(icono: "person.2", titulo: vacio.titulo, mensaje: vacio.cuerpo, color: Modulo.mensajes.color)
            if c.sinCuenta > 0 {
                Text(TextosDeMensajes.sinCuenta(c.sinCuenta))
                    .font(.footnote)
                    .foregroundColor(.secondary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 24)
            }
        }
    }

    @ViewBuilder
    private func lista(_ c: ContactosDeMensajes) -> some View {
        let filtrados = Mensajeria.filtrarContactos(c.contactos, texto: buscar)
        if filtrados.isEmpty {
            TarjetaDeEstado(
                icono: "magnifyingglass",
                titulo: "Sin resultados",
                mensaje: "No encontramos a nadie con ese nombre."
            )
        } else {
            List {
                Section {
                    ForEach(filtrados) { contacto in
                        Button {
                            alElegir(ReferenciaDeConversacion(
                                conversacionId: contacto.conversacionId,
                                contraparteId: contacto.id,
                                nombre: contacto.nombre,
                                detalle: contacto.detalle
                            ))
                        } label: {
                            FilaDeContacto(contacto: contacto)
                        }
                        .buttonStyle(.plain)
                        .listRowBackground(Marca.superficie)
                    }
                } footer: {
                    if c.sinCuenta > 0 {
                        Text(TextosDeMensajes.sinCuenta(c.sinCuenta))
                    }
                }
            }
            .listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
        }
    }
}

private struct FilaDeContacto: View {
    let contacto: ContactoDeMensajes

    private var etiqueta: String {
        var partes = [contacto.nombre]
        if !contacto.detalle.isEmpty { partes.append(contacto.detalle) }
        if contacto.conversacionId != nil { partes.append(TextosDeMensajes.yaHablan) }
        return partes.joined(separator: ". ")
    }

    var body: some View {
        HStack(spacing: 12) {
            AvatarContacto(nombre: contacto.nombre)
            VStack(alignment: .leading, spacing: 2) {
                Text(contacto.nombre)
                    .font(.body.weight(.semibold))
                    .foregroundColor(Marca.tinta)
                if !contacto.detalle.isEmpty {
                    Text(contacto.detalle)
                        .font(.caption)
                        .foregroundColor(.secondary)
                }
            }
            Spacer(minLength: 0)
            if contacto.conversacionId != nil {
                Text(TextosDeMensajes.yaHablan)
                    .font(.caption)
                    .foregroundColor(.secondary)
            }
        }
        .frame(minHeight: 44)
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(etiqueta)
        .accessibilityAddTraits(.isButton)
    }
}
