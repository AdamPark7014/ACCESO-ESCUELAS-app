import SwiftUI

/// «Mi jornada» del maestro: quién de sus grupos ha entrado hoy y quién no. Solo consulta.
///
/// QuillSlate «solo accesos» (11-12-2026): ya no hay clase de ahora, calificar, horario ni marcar presentes a mano. La
/// API de aula salió del producto. Espejo de `PantallaMaestro.kt` y de `apps/web/app/docente`.
struct PantallaMaestro: View {
    @ObservedObject var modelo: ModeloPortal
    @State private var verGruposEnFinDeSemana = false
    /// La hora del colegio, al minuto: la alarma del lector se enciende sola al pasar la hora de cierre de entrada.
    @State private var instante = Date()
    private let reloj = Timer.publish(every: 60, on: .main, in: .common).autoconnect()

    private var jornada: JornadaDelMaestro? { modelo.estado.jornada }
    private var lector: Lector { jornada.map { PaseDeLista.lector($0.grupos) } ?? .normal }
    private var ahora: MomentoEscolar { MomentoEscolar(instante, zona: RelojEscolar.zonaOSuplente(jornada?.zona)) }
    /// Antes de la hora de cierre de entrada nadie llega tarde todavía: sin alarma.
    private var sinEmpezar: Bool {
        jornada?.finDeSemana != true
            && PortadaDelMaestro.jornadaSinEmpezar(cierreDeEntrada: jornada?.cierreDeEntrada, ahora: ahora)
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
        }
    }

    /// Por partes: todo el `body` junto rebasaba el tiempo del verificador de tipos de Swift.
    private var contenido: some View {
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
                if let j = jornada {
                    portada(j)
                    lista(j)
                }
            }
            .padding(16)
        }
    }

    @ViewBuilder
    private func portada(_ j: JornadaDelMaestro) -> some View {
        let entraron = PortadaDelMaestro.entraron(j)
        let total = PortadaDelMaestro.totalDeAlumnos(j)
        HStack(spacing: 8) {
            Mosaico(
                cifra: "\(entraron) de \(total)",
                etiqueta: j.finDeSemana ? "alumnos con entrada hoy" : (entraron == 1 ? "alumno entró hoy" : "alumnos entraron hoy"),
                icono: "person.2", color: Modulo.entradas.color
            )
            // En fin de semana no se espera a nadie: sin «sin entrar».
            if !j.finDeSemana {
                let faltan = PortadaDelMaestro.sinEntrar(j)
                Mosaico(
                    cifra: "\(faltan)", etiqueta: faltan == 1 ? "alumno sin entrar" : "alumnos sin entrar",
                    icono: "clock", color: Modulo.sinEntrar.color
                )
            }
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    @ViewBuilder
    private func lista(_ j: JornadaDelMaestro) -> some View {
        if j.finDeSemana {
            Button(verGruposEnFinDeSemana ? "Ocultar mis grupos" : "Ver mis grupos (solo consulta)") {
                verGruposEnFinDeSemana.toggle()
            }
            .frame(minHeight: 44)
        } else {
            encabezado("Entradas de hoy")
            if lector == .sinSenal && !sinEmpezar {
                aviso("No hay ningún paso en ninguno de tus grupos. Puede ser un día sin clases o que el lector no esté funcionando. Pregunta en dirección antes de suponer que no vinieron.",
                      color: Acceso.retardo) { EmptyView() }
            }
        }
        if !j.finDeSemana || verGruposEnFinDeSemana {
            if j.grupos.isEmpty {
                Text("Todavía no tienes grupos asignados. Pídeselo a dirección.").foregroundColor(Marca.tinta)
            }
            ForEach(j.grupos) { g in
                grupo(g, finDeSemana: j.finDeSemana)
            }
        }
    }

    private func encabezado(_ titulo: String) -> some View {
        HStack {
            Text(titulo).font(.title3.weight(.bold)).foregroundColor(Marca.tinta).accessibilityAddTraits(.isHeader)
            Spacer()
        }
        .padding(.top, 6)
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
        }
        .padding(.top, 4)
        VStack(spacing: 0) {
            ForEach(Array(g.alumnos.enumerated()), id: \.element.id) { i, a in
                if i > 0 { Divider() }
                renglon(a, finDeSemana: finDeSemana || sinEmpezar)
            }
        }
        .background(Marca.superficie).cornerRadius(12)
    }

    @ViewBuilder
    private func renglon(_ a: AlumnoEnLista, finDeSemana: Bool) -> some View {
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
        HStack(spacing: 12) {
            Text(a.nombre).foregroundColor(Marca.tinta)
            Spacer(minLength: 8)
            // Estado con palabra, no solo color.
            Text(PaseDeLista.etiqueta(a.estado)).font(.caption).foregroundColor(color)
        }
        .frame(minHeight: 52)
        .padding(.horizontal, 16)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}
