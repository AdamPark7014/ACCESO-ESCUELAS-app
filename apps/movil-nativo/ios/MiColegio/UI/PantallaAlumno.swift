import SwiftUI

/// Inicio del alumno. QuillSlate «solo accesos» (11-12-2026): la API ya no tiene aula, tareas, calificaciones ni
/// horario, y el servidor no le da al alumno su propia asistencia (los pasos del torniquete los ve la familia). Lo único
/// que le queda es su estado de cuenta, y solo si su nivel paga él (universidad). Por eso esta pantalla es corta y
/// honesta: saluda, enseña lo que debe cuando aplica y dice qué hace la app. Espejo de `ui/PantallaAlumno.kt`.
struct PantallaInicioAlumno: View {
    @ObservedObject var modelo: ModeloPortal
    @State private var instante = Date()
    private let reloj = Timer.publish(every: 60, on: .main, in: .common).autoconnect()

    private let zona = RelojEscolar.zonaPorOmision
    private var ahora: MomentoEscolar { MomentoEscolar(instante, zona: zona) }
    private var finDeSemana: Bool { ahora.diaIso >= 6 }

    var body: some View {
        let e = modelo.estado
        let deuda = PortadaDeLaFamilia.deuda(e.cuenta)
        let conPagos = deuda != nil && !e.pagosNoAplican
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    if e.cuenta == nil && e.cargandoCuenta {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
                    }
                    if let error = e.errorCuenta {
                        if e.cuenta == nil {
                            EstadoDeError(texto: error) { modelo.cargarCuenta() }
                        } else {
                            AvisoEnLinea(texto: error, color: Acceso.denegado, alReintentar: { modelo.cargarCuenta() })
                        }
                    }
                    if let d = deuda, !e.pagosNoAplican, d.totalCentavos > 0 {
                        FilaNavegable(
                            simbolo: "doc.text", modulo: .pagos,
                            titulo: "\(PortadaDeLaFamilia.pesosCortos(d.totalCentavos)) \(PortadaDeLaFamilia.textoDeuda(d))",
                            detalle: "Toca para pagar"
                        ) { modelo.irA(.pagos) }
                            .background(Marca.superficie)
                            .clipShape(RoundedRectangle(cornerRadius: 16))
                    }
                    if !e.cargandoCuenta || e.cuenta != nil || e.pagosNoAplican {
                        // Una pantalla compuesta, no una nota arriba y el resto vacío: dice qué pasa con sus entradas y por qué.
                        EstadoVacio(
                            simbolo: "person.2", modulo: .entradas,
                            titulo: "Tu familia ve tus entradas y salidas",
                            texto: conPagos
                                ? "Cuando cruzas la puerta del plantel, tu familia recibe el aviso. Aquí revisas y pagas tus colegiaturas."
                                : "Cuando cruzas la puerta del plantel, tu familia recibe el aviso. Los pagos de tu nivel los hace tu familia."
                        )
                        .padding(.top, 32)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)
                .padding(.bottom, 24)
            }
            .background(Marca.fondo)
            .navigationTitle(PortadaDelMaestro.saludo(ahora, nombre: e.sesion?.nombre, finDeSemana: finDeSemana))
            .encabezadoDePortada(
                fecha: PortadaDelMaestro.fechaLarga(ahora),
                saludo: PortadaDelMaestro.saludo(ahora, nombre: e.sesion?.nombre, finDeSemana: finDeSemana),
                nombre: e.sesion?.nombre
            )
            .onReceive(reloj) { instante = $0 }
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    MenuDeCuenta(
                        actualizando: modelo.estado.cargandoCuenta,
                        alActualizar: { modelo.cargarCuenta() },
                        alSalir: { modelo.salir() }
                    )
                }
            }
            .refreshable { modelo.cargarCuenta() }
        }
    }
}
