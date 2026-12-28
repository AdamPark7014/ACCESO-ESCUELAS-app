import SwiftUI

/// «Mi jornada» del maestro: quién de sus grupos ha entrado hoy y quién no, y «Marcar presente» para quien el lector no
/// vio y el maestro sí.
///
/// QuillSlate «solo accesos» (11-12-2026): ya no hay clase de ahora, calificar ni horario; la API de aula salió del
/// producto. El pase a mano vuelve con confirmación, motivo obligatorio y aviso a la familia de que entró. Espejo de
/// `PantallaMaestro.kt` y de `apps/web/app/_panel/portada-docente.tsx`.
struct PantallaMaestro: View {
    @ObservedObject var modelo: ModeloPortal
    @State private var verGruposEnFinDeSemana = false
    @State private var filtro: PortadaDelMaestro.Filtro = .todos
    /// Los grupos que el maestro abrió (con varios, empiezan plegados: son 100 renglones).
    @State private var abiertos: Set<String> = []
    /// «Marcar presente»: el alumno de la hoja de confirmación abierta (`nil` = cerrada).
    @State private var porMarcar: AlumnoPorMarcar?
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
                .sheet(item: $porMarcar) { alumno in
                    HojaDelPase(alumno: alumno) { motivo in
                        // Un solo envío: el modelo ignora un segundo toque mientras el primero va en vuelo.
                        modelo.marcarPresente(alumnoId: alumno.alumnoId, nombre: alumno.nombre, motivo: motivo)
                    }
                }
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
                if let dicho = modelo.estado.presenteMarcado {
                    AvisoEnLinea(texto: dicho, color: Acceso.permitido, alCerrar: { modelo.cerrarAvisoDelPase() })
                }
                if let fallo = modelo.estado.errorDeAccion {
                    AvisoEnLinea(texto: fallo, color: Acceso.denegado, alCerrar: { modelo.cerrarAvisoDelPase() })
                }
                if let j = jornada {
                    if j.grupos.isEmpty {
                        // Sin grupos no hay nada que contar: «0 de 0 alumnos» y tres filtros en cero solo estorbaban.
                        EstadoVacio(
                            simbolo: "person.2", modulo: .entradas,
                            titulo: "Todavía no tienes grupos",
                            texto: "Pídele a dirección que te asigne tus grupos y aquí verás quién entra cada día."
                        )
                    } else {
                        portada(j)
                        lista(j)
                    }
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
            let mostrando = j.grupos
                .map { GrupoFiltrado(grupo: $0, alumnos: PortadaDelMaestro.filtrar($0.alumnos, filtro)) }
                .filter { filtro == .todos || !$0.alumnos.isEmpty }
            if mostrando.isEmpty {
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
                    // En fin de semana no se espera a nadie: no hay a quién marcar.
                    puedeMarcar: !j.finDeSemana,
                    ocupados: modelo.estado.ocupados,
                    alMarcar: { a in porMarcar = AlumnoPorMarcar(alumnoId: a.alumnoId, nombre: a.nombre) },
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
    let puedeMarcar: Bool
    let ocupados: Set<String>
    let alMarcar: (AlumnoEnLista) -> Void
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
                    RenglonAlumno(
                        a: a,
                        finDeSemana: aviso,
                        puedeMarcar: puedeMarcar,
                        enVuelo: ocupados.contains("presente:\(a.alumnoId)"),
                        alMarcar: { alMarcar(a) }
                    )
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
    let puedeMarcar: Bool
    /// Hay una petición en vuelo para este alumno: el botón queda quieto (un segundo toque no repite el envío).
    let enVuelo: Bool
    let alMarcar: () -> Void

    var body: some View {
        let color: Color = {
            switch a.estado {
            // En fin de semana no se espera a nadie: «Sin registro» va en gris, no en rojo de alarma.
            case .falta: return finDeSemana ? Acceso.sinJuzgar : Acceso.denegado
            case .descartado: return Acceso.denegado
            case .retardo: return Acceso.retardo
            case .presente, .marcadoAMano: return Acceso.permitido
            default: return Acceso.sinJuzgar
            }
        }()
        let entro = a.estado == .presente || a.estado == .retardo || a.estado == .marcadoAMano
        VStack(alignment: .leading, spacing: 0) {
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
            // «Marcar presente»: a quien no tiene paso o el lector descartó. Texto y no botón lleno: una lista de quince
            // no se vuelve una pared.
            if puedeMarcar && PaseDeLista.sePuedeMarcar(a.estado) {
                Button(action: alMarcar) {
                    Text(enVuelo ? "Marcando…" : "Marcar presente")
                        .font(.subheadline.weight(.semibold))
                        .frame(minHeight: 48, alignment: .leading)
                        .contentShape(Rectangle())
                }
                .disabled(enVuelo)
                .padding(.leading, 56)
                .accessibilityLabel("Marcar presente a \(a.nombre)")
            }
        }
    }
}


/// El alumno al que se le va a marcar presente: lo recibe la hoja de confirmación (`.sheet(item:)`).
private struct AlumnoPorMarcar: Identifiable, Equatable {
    let alumnoId: String
    let nombre: String
    var id: String { alumnoId }
}

/// La confirmación de «Marcar presente»: quién, qué pasa, el motivo (obligatorio) y el botón grande. Espejo de
/// `HojaDeConfirmacion` con el campo del motivo de Android.
private struct HojaDelPase: View {
    let alumno: AlumnoPorMarcar
    let alConfirmar: (String) -> Void
    @Environment(\.dismiss) private var cerrar
    @State private var motivo = ""

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    Text("¿Marcar presente a \(alumno.nombre)?").font(.title3.weight(.semibold)).foregroundColor(Marca.tinta)
                        .accessibilityAddTraits(.isHeader)
                    Text("Se registra su entrada con tu nombre y el motivo, y su familia recibe el aviso de que entró. "
                         + "Una entrada a mano no cuenta como puntualidad del torniquete.")
                        .font(.body).foregroundColor(Marca.textoTenue)
                    Text("Motivo (por ejemplo: el lector no lo registró)")
                        .font(.caption).foregroundColor(Marca.textoTenue).padding(.top, 4)
                    TextField("", text: $motivo, axis: .vertical)
                        .lineLimit(2...4)
                        .textInputAutocapitalization(.sentences)
                        .padding(12)
                        .background(Marca.superficie)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                        .overlay(RoundedRectangle(cornerRadius: 10).stroke(Marca.orilla, lineWidth: 1))
                        .onChange(of: motivo) { m in
                            if m.count > 200 { motivo = String(m.prefix(200)) }
                        }
                        .accessibilityLabel("Motivo, obligatorio")
                    Text("Queda registrado con tu nombre. Mínimo \(PaseDeLista.minimoMotivo) letras.")
                        .font(.caption).foregroundColor(Marca.textoTenue)
                    Button {
                        alConfirmar(motivo)
                        cerrar()
                    } label: {
                        Text("Marcar presente").font(.body.weight(.semibold)).frame(maxWidth: .infinity, minHeight: 52)
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(!PaseDeLista.motivoValido(motivo))
                    .padding(.top, 8)
                    Button("Cancelar") { cerrar() }
                        .frame(maxWidth: .infinity, minHeight: 48)
                }
                .padding(24)
            }
            .background(Marca.fondo)
        }
        .presentationDetents([.medium, .large])
    }
}
