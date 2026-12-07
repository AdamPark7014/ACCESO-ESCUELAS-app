import SwiftUI

/// «Mi jornada» del maestro (boceto aprobado por Adam el 06-12-2026,
/// `docs/bocetos/app-mi-jornada-maestro.png`). Al abrir contesta lo que el maestro
/// necesita: su clase de ahora o la siguiente, cuánto le falta calificar, qué
/// cierra y quién no ha entrado. En fin de semana enseña su semana en lugar de
/// una lista de «Sin registro». El pase de lista sigue aquí, debajo.
/// Espejo de `PantallaMaestro.kt` y de `apps/web/app/docente`.
struct PantallaMaestro: View {
    @ObservedObject var modelo: ModeloPortal
    var mensajesSinLeer: Int = 0
    @State private var verGruposEnFinDeSemana = false
    /// La hora del colegio, al minuto: «Ahora · hasta 9:50» cambia sola.
    @State private var instante = Date()
    private let reloj = Timer.publish(every: 60, on: .main, in: .common).autoconnect()
    /// No se borra al pulsar «Marcar»: si falla, sigue elegido; si funciona,
    /// esos alumnos dejan de ser marcables y salen solos de la selección.
    @State private var elegidos: Set<String> = []
    @State private var pidiendoMotivo = false
    @State private var motivo = ""

    private var jornada: JornadaDelMaestro? { modelo.estado.jornada }
    private var seleccion: Set<String> {
        elegidos.intersection(Set((jornada?.grupos ?? []).flatMap { $0.sinPaso }))
    }
    private var lector: Lector { jornada.map { PaseDeLista.lector($0.grupos) } ?? .normal }
    /// Antes de la primera clase de hoy nadie llega tarde todavía: sin alarma.
    private var sinEmpezar: Bool {
        jornada?.finDeSemana != true && PortadaDelMaestro.jornadaSinEmpezar(jornada?.horario, ahora: ahora)
    }

    private func estaCallado(_ g: GrupoDelMaestro) -> Bool {
        if case let .callados(ids) = lector { return ids.contains(g.grupoId) }
        return false
    }

    var body: some View {
        NavigationStack {
            contenido
            .background(Marca.fondo)
            .navigationTitle("Mi jornada")
            .onReceive(reloj) { instante = $0 }
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    MenuDeCuenta(
                        actualizando: modelo.estado.cargandoJornada,
                        alActualizar: { modelo.cargarJornada() },
                        alSalir: { modelo.salir() }
                    )
                }
            }
            .refreshable { modelo.cargarJornada() }
            .safeAreaInset(edge: .bottom) {
                if !seleccion.isEmpty {
                    Button {
                        pidiendoMotivo = true
                    } label: {
                        Text(modelo.estado.marcando ? "Marcando…"
                             : seleccion.count == 1 ? "Registrar entrada de 1 alumno" : "Registrar entrada de \(seleccion.count) alumnos")
                            .frame(maxWidth: .infinity).frame(minHeight: 48)
                    }
                    .buttonStyle(.borderedProminent).tint(Marca.azul)
                    .disabled(modelo.estado.marcando)
                    .padding(16).background(.regularMaterial)
                }
            }
            // Hoja y no alerta: en iOS 16 un botón deshabilitado dentro de una
            // alerta no siempre se respeta, y la alerta no deja ver el conteo.
            .sheet(isPresented: $pidiendoMotivo) { hojaMotivo }
            // La ficha del alumno con alerta, desde el pase de lista (plan D, 04-12-2026).
            .sheet(isPresented: Binding(
                get: { modelo.estado.fichaAbierta != nil },
                set: { if !$0 { modelo.cerrarFicha() } }
            )) {
                hojaFicha
            }
        }
    }

    private var ahora: MomentoEscolar { MomentoEscolar(instante, zona: RelojEscolar.zonaOSuplente(jornada?.zona)) }

    /// Por partes: todo el `body` junto rebasaba el tiempo del verificador de tipos de Swift.
    private var contenido: some View {
        ScrollViewReader { desplazador in
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text(PortadaDelMaestro.fechaLarga(ahora) + " · " + PortadaDelMaestro.saludo(ahora, nombre: modelo.estado.sesion?.nombre, finDeSemana: jornada?.finDeSemana == true))
                        .font(.subheadline).foregroundColor(.secondary)
                    if jornada == nil && modelo.estado.cargandoJornada {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
                    }
                    if let error = modelo.estado.errorJornada {
                        aviso(error, color: Acceso.denegado) {
                            Button("Reintentar") { modelo.cargarJornada() }.frame(minHeight: 44)
                        }
                    }
                    if let texto = modelo.estado.avisoPase {
                        aviso(texto, color: modelo.estado.avisoPaseError ? Acceso.denegado : Acceso.permitido) {
                            Button("Cerrar") { modelo.cerrarAvisoPase() }.frame(minHeight: 44)
                        }
                    }
                    if let j = jornada {
                        portada(j, alPasarLista: { withAnimation { desplazador.scrollTo("pase", anchor: .top) } })
                        pase(j)
                    }
                }
                .padding(16)
            }
        }
    }

    @ViewBuilder
    private func portada(_ j: JornadaDelMaestro, alPasarLista: @escaping () -> Void) -> some View {
        let clave = j.horario.flatMap { PortadaDelMaestro.claseClave($0, ahora: ahora) }
        TarjetaDeClase(
            jornada: j, clave: clave, finDeSemana: j.finDeSemana,
            alPasarLista: alPasarLista,
            alCalificar: { modelo.irA(.calificar) },
            alVerSemana: { modelo.irA(.horario) }
        )
        let total = PortadaDelMaestro.totalPorCalificar(j.porCalificar)
        let vencen = PortadaDelMaestro.vencenPronto(j.porCalificar, hoy: ahora)
        HStack(spacing: 8) {
            Mosaico(cifra: total.map(String.init) ?? "—", etiqueta: total == 1 ? "entrega por calificar" : "entregas por calificar",
                    icono: "pencil", color: Modulo.notas.color) { modelo.irA(.calificar) }
            Mosaico(cifra: vencen.map { String($0.count) } ?? "—", etiqueta: vencen?.count == 1 ? "cierra en 7 días" : "cierran en 7 días",
                    icono: "clock", color: Modulo.horario.color) { modelo.irA(.calificar) }
            if j.finDeSemana {
                Mosaico(cifra: "\(mensajesSinLeer)", etiqueta: mensajesSinLeer == 1 ? "mensaje sin leer" : "mensajes sin leer",
                        icono: "bubble.left", color: Modulo.mensajes.color) { modelo.irA(.mensajes) }
            } else {
                let faltan = PortadaDelMaestro.sinEntrar(j)
                Mosaico(cifra: "\(faltan)", etiqueta: faltan == 1 ? "alumno sin entrar" : "alumnos sin entrar",
                        icono: "person.2", color: Modulo.clases.color, alTocar: alPasarLista)
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        encabezado("Por calificar", accion: (j.porCalificar?.count ?? 0) > PortadaDelMaestro.primerasPorCalificar ? "Ver todo" : nil) {
            modelo.irA(.calificar)
        }
        ListaPorCalificar(cola: j.porCalificar, hoy: ahora, maximo: PortadaDelMaestro.primerasPorCalificar) { modelo.abrirCalificar($0) }
        if j.finDeSemana, let h = j.horario {
            let semana = PortadaDelMaestro.proximaSemana(h, cola: j.porCalificar, hoy: ahora)
            if !semana.isEmpty {
                encabezado("Tu próxima semana", accion: "Horario") { modelo.irA(.horario) }
                VStack(spacing: 0) {
                    ForEach(Array(semana.enumerated()), id: \.element.id) { i, d in
                        if i > 0 { Divider().padding(.leading, 16) }
                        HStack(spacing: 12) {
                            Text(PortadaDelMaestro.diaCorto(d.fecha)).font(.subheadline.weight(.semibold))
                                .foregroundColor(.secondary).frame(width: 40, alignment: .leading)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(PortadaDelMaestro.resumenDelDia(d)).foregroundColor(Marca.tinta)
                                let detalle = [d.primera.map { "Primera a las \($0)" }, d.vencen.first.map { "cierra «\($0.titulo)»" }]
                                    .compactMap { $0 }.joined(separator: " · ")
                                if !detalle.isEmpty { Text(detalle).font(.caption).foregroundColor(.secondary) }
                            }
                            Spacer(minLength: 0)
                        }
                        .frame(minHeight: 52)
                        .padding(.horizontal, 16)
                        .accessibilityElement(children: .combine)
                    }
                }
                .background(Marca.superficie).cornerRadius(12)
            }
        }
    }

    @ViewBuilder
    private func pase(_ j: JornadaDelMaestro) -> some View {
        Color.clear.frame(height: 0).id("pase")
        if j.finDeSemana {
            Button(verGruposEnFinDeSemana ? "Ocultar mis grupos" : "Ver mis grupos (solo consulta)") {
                verGruposEnFinDeSemana.toggle()
            }
            .frame(minHeight: 44)
        } else {
            encabezado("Pase de lista de hoy")
            if lector == .sinSenal && !sinEmpezar {
                aviso("No hay ningún paso en ninguno de tus grupos. Puede ser un día sin clases o que el lector no esté funcionando. Pregunta en dirección antes de suponer que no vinieron.",
                      color: Acceso.retardo) { EmptyView() }
            }
        }
        if !j.finDeSemana || verGruposEnFinDeSemana {
            if j.grupos.isEmpty {
                Text("Todavía no tienes grupos asignados. Pídeselo a dirección.").foregroundColor(Marca.tinta)
            }
            ForEach(PortadaDelMaestro.gruposEnOrden(j.grupos, clave: j.horario.flatMap { PortadaDelMaestro.claseClave($0, ahora: ahora) })) { g in
                grupo(g, finDeSemana: j.finDeSemana)
            }
            if !j.finDeSemana {
                Text("Registrar a mano deja tu nombre y el motivo. La hora que se guarda no cuenta como puntualidad.")
                    .font(.caption).foregroundColor(.secondary)
            }
        }
    }

    private func encabezado(_ titulo: String, accion: String? = nil, alAccionar: (() -> Void)? = nil) -> some View {
        HStack {
            Text(titulo).font(.title3.weight(.bold)).foregroundColor(Marca.tinta).accessibilityAddTraits(.isHeader)
            Spacer()
            if let a = accion, let f = alAccionar { Button(a, action: f).frame(minHeight: 44) }
        }
        .padding(.top, 6)
    }

    @ViewBuilder
    private var hojaFicha: some View {
        let abierta = modelo.estado.fichaAbierta
        let nombre = modelo.estado.jornada?.grupos.flatMap { $0.alumnos }.first { $0.alumnoId == abierta }?.nombre
            .split(separator: " ").first.map(String.init) ?? "el alumno"
        HojaFichaMedica(
            nombre: nombre,
            ficha: modelo.estado.ficha,
            cargando: modelo.estado.cargandoFicha,
            error: modelo.estado.errorFicha,
            reintentar: { if let a = abierta { modelo.abrirFicha(a) } },
            cerrar: { modelo.cerrarFicha() },
            pie: "La llena su familia. Si algo no cuadra con lo que ves en clase, avisa a dirección."
        )
    }

    private var hojaMotivo: some View {
        NavigationStack {
            Form {
                Section(footer: Text("Queda registrada su entrada, con tu nombre y el motivo (al menos 3 letras).")) {
                    TextField("Por qué se marca a mano", text: $motivo, axis: .vertical)
                        .lineLimit(2...4)
                        .onChange(of: motivo) { m in if m.count > 200 { motivo = String(m.prefix(200)) } }
                }
            }
            .navigationTitle(seleccion.count == 1 ? "Registrar 1 entrada" : "Registrar \(seleccion.count) entradas")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { pidiendoMotivo = false } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Marcar") {
                        modelo.marcarPresentes(alumnoIds: Array(seleccion), motivo: motivo)
                        pidiendoMotivo = false
                    }
                    .disabled(!PaseDeLista.motivoValido(motivo) || seleccion.isEmpty || modelo.estado.marcando)
                }
            }
        }
        .presentationDetents([.medium])
    }

    private func aviso<A: View>(_ texto: String, color: Color, @ViewBuilder accion: () -> A) -> some View {
        HStack {
            Text(texto).foregroundColor(color)
            Spacer(minLength: 8)
            accion()
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .cornerRadius(12)
    }

    @ViewBuilder
    private func grupo(_ g: GrupoDelMaestro, finDeSemana: Bool) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("\(g.nombre) · \(g.presentes) de \(g.alumnos.count) con entrada")
                .font(.headline).foregroundColor(Marca.tinta)
                .accessibilityAddTraits(.isHeader)
            Text(g.materias.joined(separator: " · ")).font(.caption).foregroundColor(.secondary)
            if estaCallado(g) {
                Text("Nadie de este grupo pasó por el lector y en los otros sí: revisa la puerta antes de suponer que no vinieron.")
                    .font(.caption).foregroundColor(Acceso.retardo)
            }
            let sinPaso = g.sinPaso.filter { !seleccion.contains($0) }
            if !sinPaso.isEmpty && !finDeSemana {
                Button(sinPaso.count == 1 ? "Elegir al que no tiene paso" : "Elegir a los \(sinPaso.count) sin paso") {
                    elegidos.formUnion(sinPaso)
                }
                .frame(minHeight: 44)
                .disabled(modelo.estado.marcando)
            }
        }
        .padding(.top, 4)
        VStack(spacing: 0) {
            ForEach(Array(g.alumnos.enumerated()), id: \.element.id) { i, a in
                if i > 0 { Divider() }
                renglon(a, activo: !finDeSemana && !modelo.estado.marcando, finDeSemana: finDeSemana || sinEmpezar)
            }
        }
        .background(Marca.superficie).cornerRadius(12)
    }

    @ViewBuilder
    private func renglon(_ a: AlumnoEnLista, activo: Bool, finDeSemana: Bool) -> some View {
        let color: Color = {
            switch a.estado {
            // En fin de semana no se espera a nadie: «Sin registro» va en gris, no en rojo de alarma.
            case .falta: return finDeSemana ? Acceso.sinJuzgar : Acceso.denegado
            case .descartado: return Acceso.denegado
            case .retardo: return Acceso.retardo
            case .presente: return Acceso.permitido
            default: return Acceso.sinJuzgar
            }
        }()
        let fila = HStack(spacing: 12) {
            Image(systemName: seleccion.contains(a.alumnoId) ? "checkmark.square.fill" : "square")
                .foregroundColor(a.marcable ? (seleccion.contains(a.alumnoId) ? Marca.azul : .secondary) : .clear)
                .accessibilityHidden(true)
            Text(a.nombre).foregroundColor(Marca.tinta)
            Spacer(minLength: 8)
            // Alerta médica: se ve sin abrir nada y se toca para leer la ficha.
            if a.alertaMedica {
                Button { modelo.abrirFicha(a.alumnoId) } label: {
                    Label("Salud", systemImage: "cross.case.fill").font(.caption.weight(.semibold))
                }
                .foregroundColor(Acceso.denegado)
                .frame(minHeight: 44)
                .accessibilityLabel("Alerta médica de \(a.nombre): abrir ficha")
            }
            // Estado con palabra, no solo color.
            Text(PaseDeLista.etiqueta(a.estado)).font(.caption).foregroundColor(color)
        }
        .frame(minHeight: 52)
        .padding(.horizontal, 16)
        .contentShape(Rectangle())

        if a.marcable && activo {
            Button {
                if elegidos.contains(a.alumnoId) { elegidos.remove(a.alumnoId) } else { elegidos.insert(a.alumnoId) }
            } label: { fila }
            .buttonStyle(.plain)
            .accessibilityAddTraits(seleccion.contains(a.alumnoId) ? .isSelected : [])
        } else {
            // Sin botón: un botón deshabilitado atenúa el estado y VoiceOver lo anuncia «atenuado». En fin de semana
            // (solo consulta) el botón deshabilitado dejaba los nombres en gris bajo 4.5:1 y apagaba «Salud», que debe
            // abrir la ficha cualquier día. Android tampoco los atenúa.
            fila.accessibilityElement(children: .combine)
        }
    }
}
