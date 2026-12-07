import SwiftUI

/// «Mis avisos» del alumno con cuenta propia: tarea nueva, calificación,
/// comentario del maestro, boleta (A-01). Espejo de `PantallaAvisos.kt` y de
/// `apps/web/app/mi-aula/avisos/page.tsx`. Son los de SU cuenta, no los de su
/// familia, y solo se ven en el portal: a un alumno sin cuenta no le llega ninguno.
struct PantallaAvisos: View {
    @ObservedObject var modelo: ModeloPortal
    /// Los comunicados de la escuela: el alumno los abre desde aquí (ver `PantallaComunicados.swift`).
    @ObservedObject var comunicados: ModeloComunicados
    /// Abierta como hoja desde la campana de «Hoy»: lleva «Listo» en vez del menú de la cuenta.
    var alCerrar: (() -> Void)? = nil

    private var avisos: [AvisoDelPortal]? { modelo.estado.avisos }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    EntradaDeComunicadosDelAlumno(comunicados: comunicados)
                    if avisos == nil && modelo.estado.cargandoAvisos {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
                    }
                    if let error = modelo.estado.errorAvisos {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(error).foregroundColor(Acceso.denegado)
                            Button("Reintentar") { modelo.cargarAvisos() }.frame(minHeight: 44)
                        }
                        .padding(16)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Marca.superficie)
                        .cornerRadius(12)
                    }
                    // Con error no se dice «Estás al día» ni «no tienes avisos»: contradiría el aviso
                    // rojo de arriba. Lo que ya se había traído se sigue viendo debajo.
                    if let avisos = avisos {
                        if modelo.estado.errorAvisos != nil {
                            EmptyView()
                        } else if avisos.isEmpty {
                            EstadoVacio(
                                icono: "bell",
                                color: Modulo.avisos.color,
                                titulo: "Todavía no tienes avisos",
                                mensaje: "Aquí te avisamos de una tarea nueva, una calificación o un comentario de tu maestro."
                            )
                        } else {
                            Text(resumen(sinLeer: MisAvisos.sinLeer(avisos)))
                                .font(.headline).foregroundColor(Marca.tinta)
                        }
                        ForEach(avisos, id: \.id) { a in tarjeta(a) }
                    }
                }
                .padding(16)
            }
            .background(Marca.fondo)
            .navigationTitle("Mis avisos")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    if let cerrar = alCerrar {
                        Button("Listo", action: cerrar).fontWeight(.semibold)
                    } else {
                        MenuDeCuenta(
                            actualizando: modelo.estado.cargandoAvisos,
                            alActualizar: { modelo.cargarAvisos() },
                            alSalir: { modelo.salir() }
                        )
                    }
                }
            }
            .refreshable { modelo.cargarAvisos() }
        }
    }

    private func resumen(sinLeer: Int) -> String {
        if sinLeer == 0 { return "Estás al día" }
        return sinLeer == 1 ? "Tienes 1 sin leer" : "Tienes \(sinLeer) sin leer"
    }

    private func etiquetaDelDestino(_ d: DestinoDeAviso) -> String {
        switch d {
        case .boleta: return "Ver mi boleta"
        case .notas: return "Ver mi calificación"
        case .clases: return "Ver la tarea"
        }
    }

    private func tarjeta(_ a: AvisoDelPortal) -> some View {
        let sinLeer = a.leidaEn == nil
        let destino = MisAvisos.destino(a)
        return VStack(alignment: .leading, spacing: 4) {
            Text(a.titulo)
                .fontWeight(sinLeer ? .bold : .regular).foregroundColor(Marca.tinta)
            Text("\(a.tipo.capitalized) · \(Colegiaturas.fechaCorta(a.creadoEn))")
                .font(.caption).foregroundColor(.secondary)
            Text(a.cuerpo).font(.subheadline).foregroundColor(Marca.tinta)
            // Un aviso de COMUNICADO abre ese comunicado exacto (no pinta nada en los demás).
            AbrirComunicadoDelAviso(aviso: a, comunicados: comunicados, alAbrir: {
                if sinLeer { modelo.marcarAvisoLeido(a.id) }
            })
            if destino != nil || sinLeer {
                HStack(spacing: 8) {
                    if let destino = destino {
                        Button {
                            if sinLeer { modelo.marcarAvisoLeido(a.id) }
                            switch destino {
                            case .boleta: modelo.verMiBoleta()
                            case .notas: modelo.irA(.notas)
                            case .clases: modelo.irA(.clases)
                            }
                        } label: {
                            Text(etiquetaDelDestino(destino)).frame(minHeight: 44).padding(.horizontal, 8)
                        }
                        .buttonStyle(.bordered).tint(Marca.azul)
                    }
                    if sinLeer {
                        Button { modelo.marcarAvisoLeido(a.id) } label: {
                            Text("Marcar como leído").frame(minHeight: 44).padding(.horizontal, 8)
                        }
                        .tint(Marca.azul)
                    }
                }
                .padding(.top, 4)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .cornerRadius(12)
    }
}
