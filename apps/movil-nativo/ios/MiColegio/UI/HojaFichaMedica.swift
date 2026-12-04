import SwiftUI

/// La ficha médica del hijo, de solo lectura en el teléfono (igual que en
/// Android). Se captura y corrige en el portal web, en el expediente: aquí lo
/// que la familia necesita es comprobar lo que el colegio tiene y llamar a un
/// contacto con un toque.
struct HojaFichaMedica: View {
    let nombre: String
    let ficha: FichaDelHijo?
    let cargando: Bool
    let error: String?
    let reintentar: () -> Void
    let cerrar: () -> Void
    /// La línea de abajo cambia según quién la lee: la familia la corrige, el maestro avisa.
    var pie: String = "Para corregirla, entra al portal web del colegio, en el expediente de tu hijo."

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if cargando {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 32)
                    } else if let error = error {
                        Text(error).foregroundColor(Acceso.denegado)
                        Button("Reintentar", action: reintentar).frame(minHeight: 44)
                    } else if let f = ficha {
                        if FichaMedica.estaVacia(f) {
                            Text("Todavía no tiene ficha médica. Que no haya nada escrito no quiere decir que no tenga alergias: quiere decir que nadie las ha anotado. Puedes llenarla en el portal web del colegio, en el expediente de tu hijo.")
                        } else {
                            Contenido(f: f, pie: pie)
                        }
                    }
                }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .background(Marca.fondo)
            .navigationTitle("Ficha médica de \(nombre)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) { Button("Cerrar", action: cerrar) }
            }
        }
    }
}

private struct Contenido: View {
    let f: FichaDelHijo
    let pie: String

    var body: some View {
        let alerta = FichaMedica.fraseDeAlerta(f)
        if let alerta = alerta {
            VStack(alignment: .leading, spacing: 4) {
                Text(alerta).font(.headline).foregroundColor(Acceso.denegado)
                if !f.indicaciones.isEmpty { Text("Qué hacer: \(f.indicaciones)") }
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Acceso.denegado.opacity(0.08))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Acceso.denegado.opacity(0.4)))
            .clipShape(RoundedRectangle(cornerRadius: 12))
        }
        Bloque(titulo: "Alergias") {
            if f.alergias.isEmpty { SinDato() }
            ForEach(Array(f.alergias.enumerated()), id: \.offset) { _, a in
                Text("\(a.sustancia) · \(FichaMedica.gravedadLegible(a.gravedad))" + (a.reaccion.isEmpty ? "" : " · \(a.reaccion)"))
            }
        }
        Bloque(titulo: "Padecimientos") { if f.padecimientos.isEmpty { SinDato() } else { Text(f.padecimientos) } }
        Bloque(titulo: "Medicamentos") {
            if f.medicamentos.isEmpty { SinDato() }
            ForEach(Array(f.medicamentos.enumerated()), id: \.offset) { _, m in
                Text([m.nombre, m.dosis, m.horario].filter { !$0.isEmpty }.joined(separator: " · "))
            }
        }
        if alerta == nil {
            Bloque(titulo: "Qué hacer en una emergencia") { if f.indicaciones.isEmpty { SinDato() } else { Text(f.indicaciones) } }
        }
        Bloque(titulo: "A quién llamar") {
            if f.contactos.isEmpty { SinDato(texto: "Sin contactos de emergencia: si pasa algo, se llama a sus tutores.") }
            ForEach(Array(f.contactos.enumerated()), id: \.offset) { i, c in
                Text("\(i + 1). \(c.nombre)" + (c.parentesco.isEmpty ? "" : " · \(c.parentesco)") + (c.puedeRecoger ? " · puede recogerlo" : ""))
                Llamar(telefono: c.telefono)
            }
        }
        Bloque(titulo: "Tipo de sangre") { if let t = f.tipoSangre, !t.isEmpty { Text(t) } else { SinDato() } }
        if (f.seguroAseguradora ?? "").isEmpty == false || (f.medicoNombre ?? "").isEmpty == false {
            Bloque(titulo: "Seguro y médico") {
                if let s = f.seguroAseguradora { Text(s + (f.seguroPoliza.map { " · póliza \($0)" } ?? "")) }
                if let m = f.medicoNombre { Text(m) }
                if let t = f.medicoTelefono { Llamar(telefono: t) }
            }
        }
        Text(pie)
            .font(.footnote)
            .foregroundColor(Marca.tinta.opacity(0.7))
    }
}

private struct Llamar: View {
    let telefono: String
    var body: some View {
        if let url = URL(string: "tel:\(telefono.filter { $0.isNumber })") {
            Link("Llamar al \(FichaMedica.telefonoLegible(telefono))", destination: url).frame(minHeight: 44)
        }
    }
}

private struct Bloque<Contenido: View>: View {
    let titulo: String
    @ViewBuilder let contenido: () -> Contenido
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(titulo).font(.subheadline).foregroundColor(Marca.tinta.opacity(0.7))
            contenido()
        }
    }
}

private struct SinDato: View {
    var texto: String = "Sin anotar"
    var body: some View { Text(texto).foregroundColor(Marca.tinta.opacity(0.6)) }
}
