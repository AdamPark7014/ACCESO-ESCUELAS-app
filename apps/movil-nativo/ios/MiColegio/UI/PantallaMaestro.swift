import SwiftUI

/// «Mi jornada» del maestro: quién de sus grupos ha entrado hoy y quién no. Solo consulta.
///
/// QuillSlate «solo accesos» (11-12-2026): ya no hay clase de ahora, calificar, horario ni marcar presentes a mano. La
/// API de aula salió del producto. Espejo de `PantallaMaestro.kt` y de `apps/web/app/docente`.
struct PantallaMaestro: View {
    @ObservedObject var modelo: ModeloPortal
    @State private var verGruposEnFinDeSemana = false
    @State private var filtro: PortadaDelMaestro.Filtro = .todos
    /// Los grupos que el maestro abrió (con varios, empiezan plegados: son 100 renglones).
    @State private var abiertos: Set<String> = []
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
        let finDeSemana = jornada?.finDeSemana == true
        NavigationStack {
            contenido
                .background(Marca.fondo)
                .navigationTitle(PortadaDelMaestro.saludo(ahora, nombre: modelo.estado.sesion?.nombre, finDeSemana: finDeSemana))
                .encabezadoDePortada(
                    fecha: PortadaDelMaestro.fechaLarga(ahora),
                    saludo: PortadaDelMaestro.saludo(ahora, nombre: modelo.estado.sesion?.nombre, finDeSemana: finDeSemana),
                    nombre: modelo.estado.sesion?.nombre
                )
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
            VStack(alignment: .leading, spacing: 12) {
                if jornada == nil && modelo.estado.cargandoJornada {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
                }
                if let error = modelo.estado.errorJornada {
                    if jornada == nil {
                        EstadoDeError(texto: error) { modelo.cargarJornada() }
                    } else {
                        AvisoEnLinea(texto: error, color: Acceso.denegado, alReintentar: { modelo.cargarJornada() })
                    }
                }
                if let j = jornada {
                    portada(j)
                    lista(j)
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .padding(.bottom, 24)
        }
    }

    /// Cuántos entraron de cuántos, con barra de avance; y quién falta. Antes eran dos mosaicos que repetían el mismo
    /// dato. Espejo de `ResumenDeJornada`.
    @ViewBuilder
    private func portada(_ j: JornadaDelMaestro) -> some View {
        let entraron = PortadaDelMaestro.entraron(j)
        let total = PortadaDelMaestro.totalDeAlumnos(j)
        let faltan = PortadaDelMaestro.sinEntrar(j)
        let sinSenal = lector == .sinSenal && !sinEmpezar
        let frase = j.finDeSemana
            ? "\(entraron) de \(total) alumnos con entrada hoy"
            : (entraron == 1 ? "\(entraron) de \(total) alumno entró hoy" : "\(entraron) de \(total) alumnos entraron hoy")
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 14) {
                IconoDeModulo(simbolo: "person.2", modulo: .entradas, tamano: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text(frase).font(.subheadline.weight(.semibold)).foregroundColor(Marca.tinta)
                    if !j.finDeSemana {
                        // Sin ninguna entrada en todo el plantel no se dice «faltan 103»: probablemente es el lector, no los alumnos.
                        Text(sinSenal ? "Todavía no hay registros hoy"
                             : (faltan == 0 ? "Nadie falta por entrar" : (faltan == 1 ? "Falta 1 por entrar" : "Faltan \(faltan) por entrar")))
                            .font(.caption).foregroundColor(Marca.textoTenue)
                    }
                }
                Spacer(minLength: 0)
            }
            BarraDeAvance(valor: total == 0 ? 0 : Double(entraron) / Double(total), color: Modulo.entradas.color, alto: 6)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(frase)
    }

    @ViewBuilder
    private func lista(_ j: JornadaDelMaestro) -> some View {
        if j.finDeSemana {
            // En fin de semana es solo consulta y va plegada.
            Button { verGruposEnFinDeSemana.toggle() } label: {
                Text(verGruposEnFinDeSemana ? "Ocultar mis grupos" : "Ver mis grupos (solo consulta)")
                    .font(.body.weight(.semibold))
                    .frame(minHeight: 48)
                    .contentShape(Rectangle())
            }
        } else {
            if lector == .sinSenal && !sinEmpezar {
                AvisoEnLinea(
                    texto: "Sin entradas hoy. ¿Día sin clases o lector sin señal? Pregunta en dirección antes de suponer que faltan.",
                    color: Acceso.retardo
                )
            }
            filtros(j)
        }
        if !j.finDeSemana || verGruposEnFinDeSemana {
            if j.grupos.isEmpty {
                EstadoVacio(
                    simbolo: "person.2", modulo: .entradas,
                    titulo: "Todavía no tienes grupos",
                    texto: "Pídele a dirección que te asigne tus grupos y aquí verás quién entra cada día."
                )
            }
            let mostrando = j.grupos
                .map { GrupoFiltrado(grupo: $0, alumnos: PortadaDelMaestro.filtrar($0.alumnos, filtro)) }
                .filter { filtro == .todos || !$0.alumnos.isEmpty }
            if !j.grupos.isEmpty && mostrando.isEmpty {
                EstadoVacio(
                    simbolo: "checkmark.circle", modulo: .entradas,
                    titulo: filtro == .sinEntrar ? "Todos entraron" : "Nadie entró tarde",
                    texto: "No hay nadie en esta lista."
                )
            }
            ForEach(mostrando) { par in
                let g = par.grupo
                TarjetaDeGrupo(
                    grupo: g,
                    alumnos: par.alumnos,
                    abierto: filtro != .todos || j.grupos.count == 1 || abiertos.contains(g.grupoId),
                    sinSenal: estaCallado(g),
                    aviso: j.finDeSemana || sinEmpezar,
                    alAlternar: {
                        if abiertos.contains(g.grupoId) { abiertos.remove(g.grupoId) } else { abiertos.insert(g.grupoId) }
                    }
                )
            }
        }
    }

    /// Con 100 alumnos la pregunta es «¿quién falta?», no recorrer la lista entera.
    private func filtros(_ j: JornadaDelMaestro) -> some View {
        let total = PortadaDelMaestro.totalDeAlumnos(j)
        let faltan = PortadaDelMaestro.sinEntrar(j)
        let tarde = PortadaDelMaestro.conRetardo(j)
        return ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                FichaElegible(texto: "Todos (\(total))", elegida: filtro == .todos) { filtro = .todos }
                FichaElegible(texto: "Sin entrar (\(faltan))", elegida: filtro == .sinEntrar) { filtro = .sinEntrar }
                FichaElegible(texto: "Con retardo (\(tarde))", elegida: filtro == .conRetardo) { filtro = .conRetardo }
            }
        }
    }
}

/// Un grupo con los alumnos que pasan el filtro de la lista.
private struct GrupoFiltrado: Identifiable {
    let grupo: GrupoDelMaestro
    let alumnos: [AlumnoEnLista]
    var id: String { grupo.grupoId }
}

/// Un grupo: nombre, cuántos entraron y su barra; se toca para abrir su lista. Espejo de `TarjetaDeGrupo`.
private struct TarjetaDeGrupo: View {
    let grupo: GrupoDelMaestro
    let alumnos: [AlumnoEnLista]
    let abierto: Bool
    let sinSenal: Bool
    let aviso: Bool
    let alAlternar: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button(action: alAlternar) {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 8) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(grupo.nombre).font(.headline).foregroundColor(Marca.tinta)
                                .accessibilityAddTraits(.isHeader)
                            Text(PortadaDelMaestro.subtituloDelGrupo(grupo))
                                .font(.caption).foregroundColor(Marca.textoTenue).multilineTextAlignment(.leading)
                        }
                        Spacer(minLength: 0)
                        Image(systemName: "chevron.down").font(.footnote.weight(.semibold)).foregroundColor(Marca.textoTenue)
                            .rotationEffect(.degrees(abierto ? 180 : 0)).accessibilityHidden(true)
                    }
                    .frame(minHeight: 48)
                    BarraDeAvance(valor: PortadaDelMaestro.avance(grupo), color: Modulo.entradas.color, alto: 4)
                }
                .padding(.leading, 16).padding(.trailing, 16).padding(.top, 8).padding(.bottom, 14)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityValue(abierto ? "Abierto" : "Plegado")
            if sinSenal {
                Text("Nadie de este grupo pasó por el lector y en los otros sí: revisa la puerta antes de suponer que no vinieron.")
                    .font(.caption).foregroundColor(Marca.tinta)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 16).padding(.vertical, 8)
                    .background(Acceso.retardo.opacity(0.12))
            }
            if abierto {
                ForEach(Array(alumnos.enumerated()), id: \.element.id) { i, a in
                    if i > 0 { Divider().padding(.leading, 56) }
                    RenglonAlumno(a: a, finDeSemana: aviso)
                }
            }
        }
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }
}

private struct RenglonAlumno: View {
    let a: AlumnoEnLista
    let finDeSemana: Bool

    var body: some View {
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
        let entro = a.estado == .presente || a.estado == .retardo
        HStack(spacing: 16) {
            // Un ícono con su color por estado (la palabra va al lado): se recorre con la vista sin leer cada renglón.
            ZStack {
                if entro {
                    Image(systemName: "checkmark").font(.subheadline.weight(.bold)).foregroundColor(color)
                } else {
                    Circle().fill(color).frame(width: 10, height: 10)
                }
            }
            .frame(width: 24, height: 24)
            .accessibilityHidden(true)
            Text(a.nombre).foregroundColor(Marca.tinta).lineLimit(2)
            Spacer(minLength: 8)
            // Estado con palabra, no solo color. El «Sin registro» va en el texto normal: solo el punto alarma.
            Text(PaseDeLista.etiqueta(a.estado)).font(.caption)
                .foregroundColor(a.estado == .falta ? Marca.textoTenue : color)
        }
        .frame(minHeight: 52)
        .padding(.horizontal, 16)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}
