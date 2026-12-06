import SwiftUI

/// La jornada del maestro en el teléfono: pase de lista de sus grupos y lo que
/// le falta calificar. Espejo de `PantallaMaestro.kt` y de `apps/web/app/docente`.
/// El pase va primero; calificar con rúbrica y archivos se hace en la web, pero la
/// nota y la retroalimentación se ponen desde aquí (`PantallaCalificar`).
struct PantallaMaestro: View {
    @ObservedObject var modelo: ModeloPortal
    /// No se borra al pulsar «Marcar»: si falla, sigue elegido; si funciona,
    /// esos alumnos dejan de ser marcables y salen solos de la selección.
    @State private var elegidos: Set<String> = []
    @State private var pidiendoMotivo = false
    @State private var motivo = ""
    @State private var verTodas = false

    private var jornada: JornadaDelMaestro? { modelo.estado.jornada }
    private var seleccion: Set<String> {
        elegidos.intersection(Set((jornada?.grupos ?? []).flatMap { $0.sinPaso }))
    }
    private var lector: Lector { jornada.map { PaseDeLista.lector($0.grupos) } ?? .normal }

    private func estaCallado(_ g: GrupoDelMaestro) -> Bool {
        if case let .callados(ids) = lector { return ids.contains(g.grupoId) }
        return false
    }

    var body: some View {
        NavigationStack {
            contenido
            .background(Marca.fondo)
            .navigationTitle("Mi jornada")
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
            // Calificar una tarea sin salir del teléfono: pantalla completa con su propia barra y «Atrás».
            .fullScreenCover(isPresented: Binding(
                get: { modelo.estado.calificando != nil },
                set: { if !$0 { modelo.cerrarCalificar() } }
            )) {
                PantallaCalificar(modelo: modelo)
            }
            // La ficha del alumno con alerta, desde el pase de lista (plan D, 04-12-2026).
            .sheet(isPresented: Binding(
                get: { modelo.estado.fichaAbierta != nil },
                set: { if !$0 { modelo.cerrarFicha() } }
            )) {
                hojaFicha
            }
        }
    }

    /// Por partes: todo el `body` junto rebasaba el tiempo del verificador de tipos de Swift.
    private var contenido: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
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
                    // Lo que la web avisa antes de mandar a marcar a veinte o a dar veinte faltas.
                    if j.finDeSemana {
                        aviso("Hoy es fin de semana: no hay clases. Lo de abajo es solo consulta.", color: Acceso.sinJuzgar) { EmptyView() }
                    } else if lector == .sinSenal {
                        aviso("No hay ningún paso en ninguno de tus grupos. Puede ser un día sin clases o que el lector no esté funcionando. Pregunta en dirección antes de suponer que no vinieron.",
                              color: Acceso.retardo) { EmptyView() }
                    }
                    if j.grupos.isEmpty {
                        Text("Todavía no tienes grupos asignados. Pídeselo a dirección.").foregroundColor(Marca.tinta)
                    }
                    ForEach(j.grupos) { g in grupo(g, finDeSemana: j.finDeSemana) }
                    porCalificar(j.porCalificar)
                    Text("Registrar a mano deja tu nombre y el motivo. La hora que se guarda no cuenta como puntualidad.")
                        .font(.caption).foregroundColor(.secondary)
                }
            }
            .padding(16)
        }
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
                renglon(a, activo: !finDeSemana && !modelo.estado.marcando, finDeSemana: finDeSemana)
            }
        }
        .background(Marca.superficie).cornerRadius(12)
    }

    @ViewBuilder
    private func porCalificar(_ cola: [TareaPorCalificar]?) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("Por calificar").font(.headline).foregroundColor(Marca.tinta).accessibilityAddTraits(.isHeader)
            if cola == nil {
                Text("No se pudo saber qué hay por calificar. Actualiza o revísalo en Aula.")
                    .font(.caption).foregroundColor(Acceso.retardo)
            } else if cola?.isEmpty == true {
                Text("Estás al corriente.").font(.caption).foregroundColor(.secondary)
            } else {
                Text("Lo más atrasado primero. Toca una tarea para calificarla aquí.")
                    .font(.caption).foregroundColor(.secondary)
            }
        }
        .padding(.top, 8)
        if let cola = cola, !cola.isEmpty {
            let visibles = verTodas ? cola : Array(cola.prefix(PaseDeLista.maxPorCalificar))
            VStack(spacing: 0) {
                ForEach(Array(visibles.enumerated()), id: \.element.id) { i, t in
                    if i > 0 { Divider() }
                    // Todo el renglón se toca (≥ 64 pt): calificar es lo que más se hace aquí.
                    Button { modelo.abrirCalificar(t) } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(t.titulo).fontWeight(.semibold).foregroundColor(Marca.tinta)
                                    .multilineTextAlignment(.leading)
                                Text([t.curso, t.grupo].compactMap { $0 }.joined(separator: " · "))
                                    .font(.caption).foregroundColor(.secondary)
                                    .multilineTextAlignment(.leading)
                            }
                            Spacer()
                            Text("\(t.porCalificar)").font(.headline).foregroundColor(Acceso.retardo)
                                .accessibilityLabel("\(t.porCalificar) por calificar")
                            // Adorno: VoiceOver no lo lee.
                            Image(systemName: "chevron.right").font(.caption).foregroundColor(.secondary)
                                .accessibilityHidden(true)
                        }
                        .frame(minHeight: 64)
                        .padding(.horizontal, 16)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityHint("Calificar \(t.titulo)")
                }
            }
            .background(Marca.superficie).cornerRadius(12)
            if cola.count > PaseDeLista.maxPorCalificar && !verTodas {
                Button("Ver las \(cola.count - PaseDeLista.maxPorCalificar) restantes") { verTodas = true }.frame(minHeight: 44)
            }
        }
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
