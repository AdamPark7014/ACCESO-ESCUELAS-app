import Combine
import SwiftUI

/// El punto de entrada.
///
/// Espejo de `ActividadPrincipal` del Android: aquí se construyen el almacén y
/// el repositorio, y se pasan al modelo por constructor. Nada de singletons —
/// es lo que permite que `ModeloPortal` tenga pruebas, y es lo que en NEXARA no
/// se hizo (`ApiClient.shared` llamado desde las vistas, ~45 000 líneas de
/// Swift sin una sola prueba).
@main
struct MiColegioApp: App {

    @StateObject private var modelo: ModeloPortal
    // Mensajes maestro-familia y comunicados con «Enterado»: modelos aparte del portal.
    @StateObject private var mensajes: ModeloMensajes
    @StateObject private var comunicados: ModeloComunicados

    init() {
        let almacen = AlmacenEnLlavero()
        let repo = RepositorioPortal(almacen: almacen)
        // `StateObject(wrappedValue:)` y no `StateObject(...)`: el envoltorio
        // exige un autoclosure para no construir el objeto en cada evaluación
        // del `body`.
        _modelo = StateObject(wrappedValue: ModeloPortal(fuente: repo, almacen: almacen))
        _mensajes = StateObject(wrappedValue: ModeloMensajes(fuente: RepositorioMensajes(almacen: almacen), almacen: almacen))
        _comunicados = StateObject(wrappedValue: ModeloComunicados(fuente: RepositorioComunicados(almacen: almacen), almacen: almacen))
    }

    var body: some Scene {
        WindowGroup {
            Raiz(modelo: modelo, mensajes: mensajes, comunicados: comunicados)
        }
    }
}

/// Quién se pinta: el acceso o el día.
private struct Raiz: View {
    @ObservedObject var modelo: ModeloPortal
    @ObservedObject var mensajes: ModeloMensajes
    @ObservedObject var comunicados: ModeloComunicados
    @Environment(\.openURL) private var abrir
    @Environment(\.scenePhase) private var fase

    var body: some View {
        Group {
            if modelo.estado.sesion == nil {
                PantallaAcceso(modelo: modelo)
            } else if modelo.estado.sesion?.rol == "ALUMNO" {
                // Su portada es «Hoy»: su clase y lo que tiene que entregar (boceto del 06-12-2026).
                // Los avisos pasaron a la campana de «Hoy», con cuántos van sin leer.
                TabView(selection: Binding(
                    get: { modelo.estado.pestana == .avisos ? Pestana.hoy : modelo.estado.pestana },
                    set: { modelo.irA($0) }
                )) {
                    PantallaHoyAlumno(modelo: modelo, comunicados: comunicados)
                        .tabItem { Label("Hoy", systemImage: "house") }
                        .tag(Pestana.hoy)
                    PantallaClases(modelo: modelo)
                        .tabItem { Label("Clases", systemImage: "book") }
                        .tag(Pestana.clases)
                    // A-03: sus calificaciones por materia, sin pasar por el maestro.
                    PantallaNotas(modelo: modelo)
                        .tabItem { Label("Notas", systemImage: "star") }
                        .tag(Pestana.notas)
                    PantallaHorario(modelo: modelo)
                        .tabItem { Label("Horario", systemImage: "calendar") }
                        .tag(Pestana.horario)
                    // Pagos solo si su escuela le cobra a él (universidad): si el servidor
                    // contesta 403, la pestaña no aparece en vez de mostrar un error rojo.
                    // Igual que Android: se enseña cuando ya se sabe que le aplica (o falló por otra cosa).
                    if !modelo.estado.pagosNoAplican && (modelo.estado.cuenta != nil || modelo.estado.errorCuenta != nil) {
                        PantallaPagos(modelo: modelo)
                            .tabItem { Label("Pagos", systemImage: "doc.text") }
                            .tag(Pestana.pagos)
                    }
                }
                .onAppear { if modelo.estado.cuenta == nil && !modelo.estado.cargandoCuenta { modelo.cargarCuenta() } }
            } else if modelo.estado.sesion?.rol == "DOCENTE" {
                // El maestro: pase de lista de sus grupos y lo que le falta calificar, y su semana.
                TabView(selection: Binding(
                    get: { [Pestana.horario, Pestana.mensajes, Pestana.calificar].contains(modelo.estado.pestana) ? modelo.estado.pestana : Pestana.hoy },
                    set: { modelo.irA($0) }
                )) {
                    PantallaMaestro(modelo: modelo, mensajesSinLeer: mensajes.estado.totalNoLeidos)
                        .tabItem { Label("Mi jornada", systemImage: "house") }
                        .tag(Pestana.hoy)
                    // Su bandeja de calificar, con cuántas entregas esperan nota (boceto aprobado, 06-12-2026).
                    PantallaPorCalificar(modelo: modelo)
                        .tabItem { Label("Calificar", systemImage: "pencil") }
                        .badge(PortadaDelMaestro.totalPorCalificar(modelo.estado.jornada?.porCalificar) ?? 0)
                        .tag(Pestana.calificar)
                    // Mensajes con las familias de sus alumnos.
                    PantallaMensajes(mensajes: mensajes, alSalir: { modelo.salir() })
                        .tabItem { Label(TextosDeMensajes.titulo, systemImage: "bubble.left.and.bubble.right") }
                        .badge(mensajes.estado.totalNoLeidos)
                        .tag(Pestana.mensajes)
                    PantallaHorario(modelo: modelo)
                        .tabItem { Label("Horario", systemImage: "calendar") }
                        .tag(Pestana.horario)
                }
                // Calificar una tarea sin salir del teléfono, desde «Mi jornada» o desde «Calificar»:
                // una sola cubierta sobre la barra (dos vistas con la misma cubierta la presentarían dos veces).
                .fullScreenCover(isPresented: Binding(
                    get: { modelo.estado.calificando != nil },
                    set: { if !$0 { modelo.cerrarCalificar() } }
                )) {
                    PantallaCalificar(modelo: modelo)
                }
            } else if modelo.estado.sesion?.rol == "TUTOR" {
                // Mismo permiso que la web: paga el tutor y el alumno (el servidor
                // solo lo deja si es de universidad; si no, la pantalla lo explica).
                TabView(selection: Binding(
                    get: { modelo.estado.pestana },
                    set: { modelo.irA($0) }
                )) {
                    PantallaHoy(
                        modelo: modelo,
                        comunicadosSinLeer: comunicados.estado.sinLeer,
                        comunicadosPorConfirmar: comunicados.estado.porConfirmar,
                        alComunicados: {
                            // Si hay uno que pide «Enterado», se abre ese: un toque menos que buscarlo.
                            if comunicados.estado.porConfirmar > 0 { comunicados.pedirAbrirPorConfirmar() }
                            modelo.irA(.comunicados)
                        }
                    )
                        .tabItem { Label("Hoy", systemImage: "house") }
                        .tag(Pestana.hoy)
                    // Mensajes con los maestros y comunicados de la escuela (con «Enterado»).
                    PantallaMensajes(mensajes: mensajes, alSalir: { modelo.salir() })
                        .tabItem { Label(TextosDeMensajes.titulo, systemImage: "bubble.left.and.bubble.right") }
                        .badge(mensajes.estado.totalNoLeidos)
                        .tag(Pestana.mensajes)
                    PantallaComunicados(comunicados: comunicados, alSalir: { modelo.salir() })
                        // «Avisos» cabe completo en la barra; «Comunicados» se cortaba (capataz, 06-12-2026).
                        .tabItem { Label("Avisos", systemImage: "megaphone") }
                        .badge(comunicados.estado.sinLeer)
                        .tag(Pestana.comunicados)
                    PantallaHorario(modelo: modelo)
                        .tabItem { Label("Horario", systemImage: "calendar") }
                        .tag(Pestana.horario)
                    PantallaPagos(modelo: modelo)
                        .tabItem { Label("Pagos", systemImage: "doc.text") }
                        .tag(Pestana.pagos)
                }
            } else {
                PantallaHoy(modelo: modelo)
            }
        }
        // La pasarela se abre en el navegador (Stripe o Mercado Pago); la app no
        // toca datos de tarjeta. Se abre una vez y se marca como abierta.
        .onChange(of: modelo.estado.abrirPasarela) { url in
            guard let url = url else { return }
            modelo.pasarelaAbierta()
            abrir(url) { abierto in
                if !abierto { modelo.pasarelaNoSeAbrio() }
            }
        }
        // Al volver de la pasarela con Pagos a la vista, se recarga solo.
        .onChange(of: fase) { nueva in
            if nueva == .active {
                modelo.alVolver()
                mensajes.alVolver()
                comunicados.alVolver()
            }
        }
        // Solo tema claro por ahora: las superficies son blancas y en modo
        // oscuro el texto del sistema quedaba blanco sobre blanco (montos
        // invisibles). Cuando haya tema oscuro de verdad, se quita.
        .preferredColorScheme(.light)
        // Al abrir con sesión guardada se pide el día sin que nadie pulse nada.
        .task(id: modelo.estado.sesion?.token) {
            if modelo.estado.sesion != nil && modelo.estado.dia == nil {
                modelo.refrescar()
            }
        }
        // Mensajes y comunicados: se vacían al cambiar de cuenta (un teléfono compartido no mezcla
        // familias) y, si la cuenta los recibe, traen su insignia sin que nadie pulse nada.
        .task(id: modelo.estado.sesion?.token) {
            mensajes.alCambiarDeSesion()
            comunicados.alCambiarDeSesion()
        }
        /* Un 401 en cualquier petición cierra la sesión una sola vez. El aviso
           lo emite el interceptor de `ClienteApi`, que no puede tocar la vista.

           `AvisosDeSesion.expirada` es un `Notification.Name`, no un publicador:
           hay que envolverlo. Android usa un `SharedFlow`; aquí el equivalente
           que no arrastra Combine como dependencia propia es el centro de
           notificaciones, que ya está en Foundation. */
        .onReceive(NotificationCenter.default.publisher(for: AvisosDeSesion.expirada)) { _ in
            modelo.sesionExpirada()
        }
        .onReceive(NotificationCenter.default.publisher(for: AvisosDeSesion.pideDosPasos)) { _ in
            modelo.sesionPideDosPasos()
        }
    }
}
