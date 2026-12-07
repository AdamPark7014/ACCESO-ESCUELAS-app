import SwiftUI

/// «Hoy» del alumno (boceto aprobado por Adam el 06-12-2026,
/// `docs/bocetos/app-portada-alumno.png`): adónde va y qué sigue, lo que tiene
/// que entregar por fecha y sus calificaciones nuevas. En fin de semana, lo del
/// primer día de clases, su promedio y cómo va en cada materia. Tocar una tarea
/// abre su pantalla completa (`PantallaTarea`). Los avisos van en la campana, con cuántos van sin
/// leer. Espejo de `ui/PantallaAlumno.kt`.
struct PantallaHoyAlumno: View {
    @ObservedObject var modelo: ModeloPortal
    @ObservedObject var comunicados: ModeloComunicados
    @State private var instante = Date()
    @State private var abierta: TareaQueSigue?
    @State private var verAvisos = false
    private let reloj = Timer.publish(every: 60, on: .main, in: .common).autoconnect()

    private let zona = RelojEscolar.zonaPorOmision
    private var ahora: MomentoEscolar { MomentoEscolar(instante, zona: zona) }
    private var hoy: MomentoEscolar { MomentoEscolar(anio: ahora.anio, mes: ahora.mes, dia: ahora.dia, hora: 0, minuto: 0) }
    private var finDeSemana: Bool { ahora.diaIso >= 6 }
    private var sinLeer: Int { MisAvisos.sinLeer(modelo.estado.avisos ?? []) }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text(PortadaDelMaestro.fechaLarga(ahora) + " · " + PortadaDelMaestro.saludo(ahora, nombre: modelo.estado.sesion?.nombre, finDeSemana: finDeSemana))
                        .font(.subheadline).foregroundColor(.secondary)
                    if modelo.estado.clases == nil && modelo.estado.cargandoClases {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
                    }
                    if let error = modelo.estado.errorClases {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(error).foregroundColor(Acceso.denegado)
                            Button("Reintentar") { modelo.refrescar() }.frame(minHeight: 44)
                        }
                        .padding(16)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Marca.superficie)
                        .cornerRadius(12)
                    }
                    tarjetaDeClase
                    if let clases = modelo.estado.clases {
                        contenido(clases)
                    }
                }
                .padding(16)
            }
            .background(Marca.fondo)
            .navigationTitle("Hoy")
            .onReceive(reloj) { instante = $0 }
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button { verAvisos = true; modelo.cargarAvisos() } label: {
                        ZStack(alignment: .topTrailing) {
                            Image(systemName: "bell").foregroundColor(Modulo.avisos.color)
                            if sinLeer > 0 {
                                Text("\(sinLeer)").font(.caption2.weight(.bold)).foregroundColor(.white)
                                    .padding(.horizontal, 5).frame(minWidth: 16, minHeight: 16)
                                    .background(Capsule().fill(Modulo.avisos.color))
                                    .offset(x: 9, y: -8)
                            }
                        }
                        .frame(minWidth: 44, minHeight: 44)
                    }
                    .accessibilityLabel(sinLeer > 0 ? "Avisos, \(sinLeer) sin leer" : "Avisos")
                }
                ToolbarItem(placement: .navigationBarTrailing) {
                    MenuDeCuenta(
                        actualizando: modelo.estado.cargandoClases,
                        alActualizar: { modelo.refrescar() },
                        alSalir: { modelo.salir() }
                    )
                }
            }
            .refreshable { modelo.refrescar() }
            .navigationDestination(isPresented: Binding(get: { abierta != nil }, set: { if !$0 { abierta = nil; modelo.cerrarTarea() } })) {
                if let t = abierta { PantallaTarea(modelo: modelo, tarea: t) }
            }
        }
        .sheet(isPresented: $verAvisos) {
            PantallaAvisos(modelo: modelo, comunicados: comunicados) { verAvisos = false }
        }
    }

    /// Toda tarea abre su pantalla completa: ahí se entrega, o se dice que va en papel o en la página del colegio.
    private func abrir(_ t: TareaQueSigue) { abierta = t }

    @ViewBuilder private var tarjetaDeClase: some View {
        if let horario = modelo.estado.horario, let c = PortadaDelMaestro.claseClave(horario, ahora: ahora) {
            Button { modelo.irA(.horario) } label: {
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Text((c.ahora ? "" : "Siguiente · ") + PortadaDelMaestro.cuando(c))
                        Spacer()
                        if !c.bloque.aula.isEmpty { Text(c.bloque.aula) }
                    }
                    .font(.subheadline.weight(.semibold)).foregroundColor(.white.opacity(0.9))
                    Text(c.bloque.materia).font(.title3.weight(.bold)).foregroundColor(.white)
                    let detalle = PortadaDelAlumno.detalleDeClase(c, horario: horario)
                    if !detalle.isEmpty { Text(detalle).font(.subheadline).foregroundColor(.white.opacity(0.9)) }
                }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(ColoresDeMateria.de(c.bloque.materia))
                .cornerRadius(16)
            }
            .buttonStyle(.plain)
            .accessibilityHint("Ver mi horario")
        }
    }

    @ViewBuilder private func contenido(_ clases: ClasesDelAlumno) -> some View {
        let pendientes = PortadaDelAlumno.porEntregar(clases) ?? []
        if finDeSemana {
            let dia = PortadaDelAlumno.primerDiaDeClases(hoy)
            let paraEseDia = PortadaDelAlumno.paraElDia(clases, dia: dia, zona: zona) ?? []
            let semana = PortadaDelAlumno.enLaSemana(clases, hoy: hoy, zona: zona)
            let promedio = PortadaDeLaFamilia.promedio(clases)
            let titulo = "Para el " + PortadaDelAlumno.nombreDelDia(dia).lowercased()
            HStack(alignment: .top, spacing: 8) {
                Mosaico(cifra: "\(paraEseDia.count)", etiqueta: titulo.lowercased(), icono: "clock", color: Modulo.horario.color) { modelo.irA(.clases) }
                Mosaico(cifra: semana.map { "\($0)" } ?? "—", etiqueta: "en la semana", icono: "doc.text", color: Modulo.clases.color) { modelo.irA(.clases) }
                Mosaico(cifra: promedio.map { PortadaDeLaFamilia.numero($0) } ?? "—", etiqueta: "tu promedio del periodo", icono: "star", color: Modulo.notas.color) { modelo.irA(.notas) }
            }
            .fixedSize(horizontal: false, vertical: true)
            encabezado(titulo, accion: "Ver todo") { modelo.irA(.clases) }
            lista(Array(paraEseDia.prefix(PortadaDelAlumno.primerasPorEntregar)), vacio: "Nada para ese día. Buen descanso.")
            let atrasadas = PortadaDelAlumno.atrasadas(clases) ?? []
            if !atrasadas.isEmpty {
                encabezado("Atrasadas que aún se aceptan", accion: nil) {}
                lista(Array(atrasadas.prefix(PortadaDelAlumno.primerasPorEntregar)), vacio: "")
            }
            let materias = PortadaDelAlumno.comoVas(clases) ?? []
            if !materias.isEmpty {
                encabezado("Cómo vas por materia", accion: "Mis notas") { modelo.irA(.notas) }
                comoVas(materias)
            }
        } else {
            encabezado("Por entregar", accion: pendientes.count > PortadaDelAlumno.primerasPorEntregar ? "Ver las \(pendientes.count)" : nil) { modelo.irA(.clases) }
            lista(Array(pendientes.prefix(PortadaDelAlumno.primerasPorEntregar)), vacio: "Estás al día: no tienes nada por entregar.")
        }
        if !clases.recientes.isEmpty {
            // En fin de semana «Mis notas» ya está en «Cómo vas»: no se repite.
            encabezado("Calificaciones nuevas", accion: finDeSemana ? nil : "Mis notas") { modelo.irA(.notas) }
            notasNuevas(Array(clases.recientes.prefix(PortadaDelAlumno.notasNuevas)))
        }
    }

    private func encabezado(_ titulo: String, accion: String?, alAccionar: @escaping () -> Void) -> some View {
        HStack {
            Text(titulo).font(.headline).foregroundColor(Marca.tinta).accessibilityAddTraits(.isHeader)
            Spacer()
            if let accion = accion {
                Button(accion, action: alAccionar).frame(minHeight: 44)
            }
        }
        .padding(.top, 4)
    }

    @ViewBuilder private func lista(_ tareas: [TareaQueSigue], vacio: String) -> some View {
        if tareas.isEmpty {
            HStack(spacing: 12) {
                Image(systemName: "checkmark.circle.fill").foregroundColor(Modulo.clases.color).accessibilityHidden(true)
                Text(vacio).foregroundColor(Marca.tinta)
                Spacer(minLength: 0)
            }
            .padding(16).background(Marca.superficie).cornerRadius(12)
        } else {
            VStack(spacing: 0) {
                ForEach(Array(tareas.enumerated()), id: \.element.id) { i, t in
                    if i > 0 { Divider().padding(.leading, 64) }
                    renglon(t)
                }
            }
            .background(Marca.superficie).cornerRadius(12)
        }
    }

    private func renglon(_ t: TareaQueSigue) -> some View {
        // El color es el de la materia; lo urgente se marca con la pastilla llena.
        let urgente = PortadaDelAlumno.urgente(t)
        let color = ColoresDeMateria.de(t.curso)
        let detalle = [t.curso, PortadaDelAlumno.cuandoVence(t, hoy: hoy, zona: zona),
                       t.enPapel ? "se entrega en clase" : nil, t.devuelta ? "devuelta para corregir" : nil]
            .compactMap { $0 }.joined(separator: " · ")
        return Button { abrir(t) } label: {
            HStack(spacing: 12) {
                ZStack {
                    RoundedRectangle(cornerRadius: 9).fill(color.opacity(0.14)).frame(width: 36, height: 36)
                    Image(systemName: "doc.text").foregroundColor(color)
                }
                .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(PortadaDeLaFamilia.tituloSinMateria(t.titulo, curso: t.curso)).foregroundColor(Marca.tinta).lineLimit(1)
                    Text(detalle).font(.caption).foregroundColor(.secondary).lineLimit(2)
                }
                Spacer(minLength: 8)
                if t.grupo == .vencida {
                    MarcaDeTarde(PortadaDelAlumno.pastilla(t, hoy: hoy, zona: zona))
                } else {
                    Text(PortadaDelAlumno.pastilla(t, hoy: hoy, zona: zona))
                        .font(.caption.weight(.semibold)).foregroundColor(urgente ? Color(.systemBackground) : color)
                        .padding(.horizontal, 10).padding(.vertical, 4)
                        .background(Capsule().fill(urgente ? Color(.label) : color.opacity(0.12)))
                        .fixedSize()
                }
            }
            .frame(minHeight: 64)
            .padding(.horizontal, 16)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityHint("Abrir \(t.titulo)")
    }

    private func notasNuevas(_ notas: [CalificacionNueva]) -> some View {
        HStack(alignment: .top, spacing: 8) {
            ForEach(notas) { n in
                Button { modelo.irA(.notas) } label: {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(PortadaDeLaFamilia.numero(n.calificacion)).font(.title2.weight(.bold)).monospacedDigit().foregroundColor(ColoresDeMateria.de(n.curso))
                        Text(PortadaDeLaFamilia.tituloSinMateria(n.titulo, curso: n.curso)).font(.caption).foregroundColor(Marca.tinta).lineLimit(2)
                        Text(n.curso).font(.caption).foregroundColor(.secondary).lineLimit(2)
                        Spacer(minLength: 0)
                    }
                    .padding(12)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                    .background(Marca.superficie)
                    .cornerRadius(12)
                }
                .buttonStyle(.plain)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(PortadaDeLaFamilia.numero(n.calificacion)) en \(n.titulo), \(n.curso)")
                .accessibilityAddTraits(.isButton)
            }
            // Con menos de tres, los huecos guardan el ancho.
            ForEach(0..<max(0, PortadaDelAlumno.notasNuevas - notas.count), id: \.self) { _ in
                Color.clear.frame(maxWidth: .infinity)
            }
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    private func comoVas(_ materias: [PromedioDeMateria]) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(materias.enumerated()), id: \.offset) { i, m in
                if i > 0 { Divider() }
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Text(m.curso).foregroundColor(Marca.tinta).lineLimit(1)
                        Spacer()
                        Text(PortadaDeLaFamilia.numero(m.promedio)).fontWeight(.semibold).monospacedDigit()
                    }
                    GeometryReader { g in
                        ZStack(alignment: .leading) {
                            Capsule().fill(ColoresDeMateria.de(m.curso).opacity(0.14))
                            Capsule().fill(ColoresDeMateria.de(m.curso)).frame(width: g.size.width * min(max(m.promedio / 100, 0), 1))
                        }
                    }
                    .frame(height: 6)
                }
                .padding(.horizontal, 16).padding(.vertical, 12)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(m.curso): \(PortadaDeLaFamilia.numero(m.promedio))")
            }
        }
        .background(Marca.superficie).cornerRadius(12)
    }
}
