import SwiftUI

/// Piezas de «Mi jornada» y de la bandeja «Calificar» del maestro. Espejo de las
/// funciones privadas de `PantallaMaestro.kt` (boceto aprobado, 06-12-2026).

/// La clase de ahora (o la siguiente), con lo que se hace en ese momento.
struct TarjetaDeClase: View {
    let jornada: JornadaDelMaestro
    let clave: ClaseClave?
    let finDeSemana: Bool
    let alPasarLista: () -> Void
    let alCalificar: () -> Void
    let alVerSemana: () -> Void

    private var deHoy: Bool { !finDeSemana && clave != nil && clave?.enDias == 0 }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let c = clave {
                HStack {
                    Text((c.ahora ? "" : "Siguiente · ") + PortadaDelMaestro.cuando(c))
                    Spacer()
                    if !c.bloque.aula.isEmpty { Text(c.bloque.aula) }
                }
                .font(.subheadline.weight(.semibold)).foregroundColor(.white.opacity(0.88))
                Text("\(c.bloque.materia) · \(c.bloque.grupo)").font(.title3.weight(.bold)).foregroundColor(.white)
                if let e = PortadaDelMaestro.entradaDelGrupo(jornada, c) {
                    let faltan = e.total - e.presentes
                    Text("\(e.total) alumnos · \(e.presentes) entraron hoy" + (faltan > 0 ? " · \(faltan) sin entrar" : ""))
                        .font(.subheadline).foregroundColor(.white.opacity(0.88))
                } else {
                    let ese = (jornada.horario ?? []).filter { $0.dia == c.fecha.diaIso }.count
                    Text(ese <= 1 ? "Es tu única clase de ese día" : "La primera de tus \(ese) clases de ese día")
                        .font(.subheadline).foregroundColor(.white.opacity(0.88))
                }
            } else {
                Text(jornada.horario == nil ? "No pudimos traer tu horario" : "Aún no tienes horario")
                    .font(.headline).foregroundColor(.white)
                Text(jornada.horario == nil ? "Desliza hacia abajo para intentarlo otra vez."
                     : "Cuando dirección lo arme, aquí verás tu clase de ahora y la siguiente.")
                    .font(.subheadline).foregroundColor(.white.opacity(0.88))
            }
            HStack(spacing: 8) {
                Button(action: deHoy ? alPasarLista : alCalificar) {
                    Text(deHoy ? "Pasar lista" : "Calificar ahora").font(.subheadline.weight(.semibold))
                        .frame(maxWidth: .infinity).frame(minHeight: 44)
                        .background(Color.white).foregroundColor(fondo).cornerRadius(12)
                }
                // Contorno blanco, no relleno translúcido: el translúcido parecía deshabilitado.
                Button(action: deHoy ? alCalificar : alVerSemana) {
                    Text(deHoy ? "Calificar" : "Mi semana").font(.subheadline.weight(.semibold))
                        .frame(maxWidth: .infinity).frame(minHeight: 44)
                        .foregroundColor(.white)
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.white.opacity(0.9), lineWidth: 1.5))
                }
            }
            .buttonStyle(.plain)
            .padding(.top, 4)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(fondo)
        .cornerRadius(16)
    }

    /// El color de la materia de esa clase, igual que la tarjeta del alumno (capataz, 07-12-2026).
    private var fondo: Color { clave.map { ColoresDeMateria.de($0.bloque.materia) } ?? Marca.azul }
}

/// Un número que se toca y abre su lista (nunca una cifra suelta sin destino).
struct Mosaico: View {
    let cifra: String
    let etiqueta: String
    let icono: String
    let color: Color
    let alTocar: () -> Void

    var body: some View {
        Button(action: alTocar) {
            VStack(alignment: .leading, spacing: 6) {
                ZStack {
                    RoundedRectangle(cornerRadius: 9).fill(color.opacity(0.14)).frame(width: 32, height: 32)
                    Image(systemName: icono).font(.subheadline.weight(.semibold)).foregroundColor(color)
                }
                Text(cifra).font(.title2.weight(.bold)).monospacedDigit().foregroundColor(Marca.tinta)
                Text(etiqueta).font(.caption).foregroundColor(.secondary).multilineTextAlignment(.leading)
                Spacer(minLength: 0)
            }
            .padding(12)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(Marca.superficie)
            .cornerRadius(12)
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(cifra) \(etiqueta)")
        .accessibilityAddTraits(.isButton)
    }
}

/// Tareas con entregas sin nota. Todo el renglón se toca (≥ 64 pt).
struct ListaPorCalificar: View {
    let cola: [TareaPorCalificar]?
    let hoy: MomentoEscolar
    let maximo: Int
    let alAbrir: (TareaPorCalificar) -> Void

    var body: some View {
        if let cola = cola {
            if cola.isEmpty {
                HStack(spacing: 12) {
                    Image(systemName: "checkmark.circle.fill").foregroundColor(Acceso.permitido).accessibilityHidden(true)
                    Text("Estás al corriente: no hay entregas sin calificar.").foregroundColor(Marca.tinta)
                    Spacer(minLength: 0)
                }
                .padding(16).background(Marca.superficie).cornerRadius(12)
            } else {
                VStack(spacing: 0) {
                    ForEach(Array(cola.prefix(maximo).enumerated()), id: \.element.id) { i, t in
                        if i > 0 { Divider().padding(.leading, 64) }
                        Button { alAbrir(t) } label: {
                            HStack(spacing: 12) {
                                ZStack {
                                    // Cada materia con su color: «Actividad 1» de Matemáticas no se confunde con la de Ética.
                                    RoundedRectangle(cornerRadius: 9).fill(ColoresDeMateria.de(t.curso).opacity(0.14)).frame(width: 36, height: 36)
                                    Image(systemName: "doc.text").foregroundColor(ColoresDeMateria.de(t.curso))
                                }
                                .accessibilityHidden(true)
                                VStack(alignment: .leading, spacing: 2) {
                                    // La materia va abajo: el título ya no se corta en lo que importa.
                                    Text(PortadaDeLaFamilia.tituloSinMateria(t.titulo, curso: t.curso)).fontWeight(.semibold).foregroundColor(Marca.tinta).lineLimit(2)
                                    Text([t.curso, t.grupo, t.porCalificar == 1 ? "1 entrega" : "\(t.porCalificar) entregas",
                                          PortadaDelMaestro.plazo(t.venceEn, hoy: hoy)].compactMap { $0 }.joined(separator: "\u{00A0}· ")) // el «·» no empieza renglón
                                        .font(.caption).foregroundColor(.secondary).lineLimit(2)
                                }
                                Spacer(minLength: 8)
                                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundColor(Color(.tertiaryLabel))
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
            }
        } else {
            Text("No se pudo saber qué hay por calificar. Desliza hacia abajo para actualizar.")
                .font(.caption).foregroundColor(Acceso.retardo)
        }
    }
}

/// La bandeja completa de calificar (pestaña «Calificar»). Lo más atrasado primero.
struct PantallaPorCalificar: View {
    @ObservedObject var modelo: ModeloPortal

    private var jornada: JornadaDelMaestro? { modelo.estado.jornada }
    private var hoy: MomentoEscolar { MomentoEscolar(Date(), zona: RelojEscolar.zonaOSuplente(jornada?.zona)) }
    @State private var filtroDeGrupo: String?

    private func chip(_ texto: String, activo: Bool, accion: @escaping () -> Void) -> some View {
        Button(action: accion) {
            Text(texto).font(.subheadline.weight(activo ? .semibold : .regular))
                .padding(.horizontal, 14).frame(minHeight: 36)
                .foregroundColor(activo ? .white : Marca.tinta)
                .background(Capsule().fill(activo ? Marca.azul : Marca.superficie))
                .overlay(Capsule().stroke(activo ? Color.clear : Color(.separator), lineWidth: 1))
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(activo ? .isSelected : [])
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if jornada == nil && modelo.estado.cargandoJornada {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
                    } else if let cola = jornada?.porCalificar {
                        if cola.isEmpty {
                            EstadoVacio(icono: "pencil", color: Modulo.notas.color, titulo: "Estás al corriente",
                                        mensaje: "Cuando un alumno entregue una tarea de tus cursos, aparecerá aquí para calificarla.")
                        } else {
                            // Filtro por grupo: con muchos grupos, el maestro califica uno a la vez.
                            let grupos = PortadaDelMaestro.gruposDeLaCola(cola)
                            let elegido = filtroDeGrupo.flatMap { grupos.contains($0) ? $0 : nil }
                            let vista = PortadaDelMaestro.colaDelGrupo(cola, grupo: elegido)
                            if grupos.count > 1 {
                                ScrollView(.horizontal, showsIndicators: false) {
                                    HStack(spacing: 8) {
                                        chip("Todos", activo: elegido == nil) { filtroDeGrupo = nil }
                                        ForEach(grupos, id: \.self) { g in chip(g, activo: elegido == g) { filtroDeGrupo = g } }
                                    }
                                }
                            }
                            let total = vista.reduce(0) { $0 + $1.porCalificar }
                            Text("\(total) \(total == 1 ? "entrega" : "entregas") en \(vista.count) \(vista.count == 1 ? "tarea" : "tareas"). Lo más atrasado va primero.")
                                .font(.subheadline).foregroundColor(.secondary)
                            ListaPorCalificar(cola: vista, hoy: hoy, maximo: Int.max) { modelo.abrirCalificar($0) }
                            Text("La nota y el comentario se ponen aquí. La rúbrica y los archivos grandes se califican en la página del colegio.")
                                .font(.caption).foregroundColor(.secondary)
                        }
                    } else if jornada != nil || modelo.estado.errorJornada != nil {
                        Text(modelo.estado.errorJornada ?? "No se pudo saber qué hay por calificar. Desliza hacia abajo para intentarlo otra vez.")
                            .foregroundColor(Acceso.retardo)
                        Button("Reintentar") { modelo.cargarJornada() }.frame(minHeight: 44)
                    }
                }
                .padding(16)
            }
            .background(Marca.fondo)
            .navigationTitle("Calificar")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    MenuDeCuenta(actualizando: modelo.estado.cargandoJornada, alActualizar: { modelo.cargarJornada() }, alSalir: { modelo.salir() })
                }
            }
            .refreshable { modelo.cargarJornada() }
        }
    }
}
