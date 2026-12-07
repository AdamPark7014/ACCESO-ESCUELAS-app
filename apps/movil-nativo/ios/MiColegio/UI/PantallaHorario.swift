import SwiftUI

/// El horario en el teléfono: un día a la vez, hoy primero (igual que Android).
/// En la clase de hoy, el maestro toca «Pasar lista» y toma el pase por clase con
/// «pase en un toque» (Tanda 1).
struct PantallaHorario: View {
    @ObservedObject var modelo: ModeloPortal
    @State private var dia: Int = Horario.hoyIso()
    @StateObject private var pase = ModeloPaseDeClase()
    @State private var paseDe: BloqueHorario?
    @State private var aviso: String?
    /// La inscripción en línea del universitario (bloque 5). A un alumno de K-12 la API le contesta 403 y no se ve nada.
    @StateObject private var inscripcion = ModeloInscripcion()
    @State private var enInscripcion = false

    var body: some View {
        let bloques = modelo.estado.horario ?? []
        let dias = Horario.diasVisibles(bloques)
        let hoy = Horario.hoyIso()
        let docente = modelo.estado.sesion?.rol == "DOCENTE"
        let alumno = modelo.estado.sesion?.rol == "ALUMNO"
        // El universitario arma su propia semana: el vacío le dice que se inscriba, no que espere a la dirección.
        let tieneInscripcion: Bool = {
            if alumno, case .conPeriodo? = inscripcion.estado.datos { return true }
            return false
        }()
        NavigationStack {
            VStack(spacing: 0) {
                // Sin horario no hay días que elegir (igual que Android).
                if !bloques.isEmpty {
                Picker("Día", selection: $dia) {
                    ForEach(dias, id: \.self) { d in
                        Text(String(Horario.dias[d - 1].prefix(3)) + (d == hoy ? " •" : ""))
                            .accessibilityLabel(Horario.dias[d - 1] + (d == hoy ? ", hoy" : ""))
                            .tag(d)
                    }
                }
                .pickerStyle(.segmented)
                .padding(16)
                }
                ScrollView {
                    VStack(alignment: .leading, spacing: 12) {
                        if alumno, case let .conPeriodo(p)? = inscripcion.estado.datos {
                            FilaDeInscripcion(p: p) { enInscripcion = true }
                        }
                        if modelo.estado.cargandoHorario && modelo.estado.horario == nil {
                            ProgressView().frame(maxWidth: .infinity).padding(.top, 32)
                        } else if let error = modelo.estado.errorHorario {
                            Text(error).foregroundColor(Acceso.denegado)
                            Button("Reintentar") { modelo.cargarHorario() }.frame(minHeight: 44)
                        } else if bloques.isEmpty {
                            EstadoVacio(
                                icono: "calendar",
                                color: Modulo.horario.color,
                                titulo: "Todavía no hay horario",
                                mensaje: tieneInscripcion
                                    ? "Inscríbete a tus materias y aquí verás tu semana."
                                    : "Cuando la dirección lo arme, aparecerá aquí."
                            )
                        } else if Horario.delDia(bloques, dia).isEmpty {
                            EstadoVacio(
                                icono: "sun.max",
                                color: Modulo.horario.color,
                                titulo: "Sin clases este día",
                                mensaje: "Elige otro día arriba."
                            )
                        } else {
                            ForEach(Horario.delDia(bloques, dia), id: \.id) { b in
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(Horario.rango(b) + (b.aula.isEmpty ? "" : " · \(b.aula)")).font(.caption)
                                    Text(b.materia).font(.headline)
                                    Text(docente ? (b.grupo.isEmpty ? "Sin grupo" : b.grupo) : (b.docentes.isEmpty ? "Sin maestro asignado" : b.docentes.joined(separator: ", ")))
                                        .font(.caption)
                                        .foregroundColor(Marca.tinta.opacity(0.7))
                                    // Solo hoy, como en la web: el pase de otro día se corrige en el escritorio.
                                    if docente && dia == hoy && !b.cursoId.isEmpty {
                                        Button("Pasar lista") { paseDe = b }
                                            .buttonStyle(.bordered)
                                            .tint(Marca.azul)
                                            .frame(minHeight: 44)
                                            .padding(.top, 8)
                                    }
                                }
                                .padding(16)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(Marca.superficie)
                                .clipShape(RoundedRectangle(cornerRadius: 12))
                            }
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 32)
                }
            }
            .background(Marca.fondo)
            .navigationTitle(docente ? "Mi semana" : "Horario")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    MenuDeCuenta(
                        actualizando: modelo.estado.cargandoHorario,
                        alActualizar: { modelo.cargarHorario() },
                        alSalir: { modelo.salir() }
                    )
                }
            }
            .refreshable { modelo.cargarHorario() }
            .navigationDestination(isPresented: Binding(
                get: { paseDe != nil },
                set: { if !$0 { pase.cerrar(); paseDe = nil } }
            )) {
                if let b = paseDe {
                    PantallaPaseDeClase(
                        titulo: "\(b.materia) \(b.grupo)",
                        subtitulo: "Hoy, " + Horario.rango(b),
                        modelo: pase
                    ) { texto in
                        pase.cerrar()
                        paseDe = nil
                        aviso = texto
                    }
                    .onAppear {
                        guard let tenant = modelo.estado.sesion?.tenantId else { return }
                        pase.abrir(tenantId: tenant, cursoId: b.cursoId, fecha: PaseConPuerta.fechaDeHoy()) { [modelo] in
                            modelo.estado.sesion?.token
                        }
                    }
                }
            }
            .navigationDestination(isPresented: $enInscripcion) {
                PantallaInscripcion(
                    modelo: inscripcion,
                    tenantId: modelo.estado.sesion?.tenantId ?? "",
                    token: { [modelo] in modelo.estado.sesion?.token }
                )
            }
            // Al volver de inscribirse o darse de baja, la semana se vuelve a pedir: antes seguía enseñando la
            // materia que acababa de soltar (capataz, 07-12-2026).
            .onChange(of: enInscripcion) { abierta in
                if !abierta { modelo.cargarHorario() }
            }
            .task(id: modelo.estado.sesion?.tenantId) {
                guard alumno, let tenant = modelo.estado.sesion?.tenantId else { return }
                await inscripcion.cargar(tenantId: tenant) { [modelo] in modelo.estado.sesion?.token }
            }
            .overlay(alignment: .bottom) {
                if let aviso = aviso {
                    Text(aviso)
                        .font(.subheadline)
                        .foregroundColor(.white)
                        .padding(.horizontal, 16)
                        .padding(.vertical, 12)
                        .background(Marca.tinta.opacity(0.92))
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                        .padding(.bottom, 16)
                        .transition(.opacity)
                        .task {
                            try? await Task.sleep(nanoseconds: 4_000_000_000)
                            self.aviso = nil
                        }
                }
            }
            .onAppear {
                if !dias.contains(dia) { dia = Horario.diaInicial(hoy, bloques) }
                if modelo.estado.horario == nil && !modelo.estado.cargandoHorario { modelo.cargarHorario() }
            }
        }
    }
}

/// Los reportes que la escuela ya avisó a la familia, con «Estoy enterado».
struct HojaReportes: View {
    @ObservedObject var modelo: ModeloPortal

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    if let error = modelo.estado.errorReportes {
                        Text(error).foregroundColor(Acceso.denegado)
                    }
                    if modelo.estado.cargandoReportes && modelo.estado.reportes == nil {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 32)
                    } else if (modelo.estado.reportes ?? []).isEmpty {
                        Text("La escuela no te ha compartido ningún reporte.")
                    } else {
                        ForEach(modelo.estado.reportes ?? [], id: \.id) { r in
                            VStack(alignment: .leading, spacing: 4) {
                                Text("\(r.alumno) · \(Reportes.tipoLegible(r.tipo)) · \(Reportes.gravedadLegible(r.gravedad))").font(.headline)
                                Text(Reportes.estadoLegible(r.estado)).font(.caption)
                                Text(r.descripcion)
                                if !r.medidas.isEmpty { Text("Qué se hizo: \(r.medidas)").font(.caption) }
                                if !r.cierre.isEmpty { Text("Cómo se resolvió: \(r.cierre)").font(.caption) }
                                if r.enterado {
                                    Text("Ya marcaste que estás enterado.").font(.caption)
                                } else {
                                    Button("Estoy enterado") { modelo.marcarEnterado(r.id) }
                                        .buttonStyle(.borderedProminent)
                                        .frame(minHeight: 44)
                                }
                            }
                            .padding(12)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(Marca.superficie)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                        }
                    }
                }
                .padding(16)
            }
            .background(Marca.fondo)
            .navigationTitle("Reportes de la escuela")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Cerrar") { modelo.cerrarReportes() } } }
        }
    }
}
