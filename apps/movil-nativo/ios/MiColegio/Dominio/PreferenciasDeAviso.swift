import Foundation

/// Por dónde quiere la familia que le avise el colegio. Espejo de `PreferenciasDeAviso.kt` y de
/// `apps/web/app/familia/preferencias/page.tsx`.
///
/// ── Vaciar todos NO es lo mismo que no haber elegido ──
///
/// Son dos estados distintos y el servidor los distingue: `origen: 'omision'` es «el colegio decide por mí», y
/// `bajaVoluntaria` es «no me mandes esto». Un cliente que los confunda apagaría en silencio los avisos de una familia
/// que nunca pidió nada, o —peor— volvería a mandarle avisos a quien pidió que no. La app **no** deduce
/// `bajaVoluntaria` de que la lista esté vacía: lo dice el servidor en cada respuesta y aquí solo se repite.
struct PreferenciaDeAviso: Equatable {
    /// `ENTRADA`, `COBRO`, `DIGEST_SEMANAL`… El catálogo de `TipoNotificacion`.
    let tipo: String
    /// Los canales encendidos ahora mismo.
    let canales: [String]
    /// `preferencia` = lo eligió la familia; `omision` = lo decide el colegio.
    let origen: String
    /// Lo dice el servidor. No se deduce de `canales.isEmpty`.
    let bajaVoluntaria: Bool
    /// Los canales que este plantel tiene habilitados para este tipo.
    let permitidos: [String]
}

enum Preferencias {

    /// La lista de canales que hay que mandar al servidor tras tocar una casilla.
    ///
    /// Sin repetidos y respetando el orden del catálogo del plantel: el servidor guarda lo que se le mande, y devolver
    /// el mismo conjunto en otro orden hace que la pantalla parpadee sin motivo entre dos lecturas.
    static func alternar(_ pref: PreferenciaDeAviso, canal: String, encendido: Bool) -> [String] {
        var elegidos = Set(pref.canales)
        if encendido { elegidos.insert(canal) } else { elegidos.remove(canal) }
        return pref.permitidos.filter { elegidos.contains($0) }
    }

    /// Qué se le dice a la familia sobre de dónde sale esta elección.
    static func procedencia(_ pref: PreferenciaDeAviso) -> String {
        if pref.bajaVoluntaria { return "Baja voluntaria — no te llegará nada de esto" }
        if pref.origen == "omision" { return "Por omisión del colegio" }
        return "Tu elección"
    }

    /// Cómo se nombra cada tipo de aviso: en español y en el habla de una familia, no con el nombre del enum de Prisma.
    /// Un tipo desconocido —el día que el servidor añada uno— se enseña tal cual en vez de desaparecer de la lista.
    static func nombreDelTipo(_ tipo: String) -> String {
        switch tipo {
        case "ENTRADA": return "Entrada al plantel"
        case "SALIDA": return "Salida del plantel"
        case "INASISTENCIA": return "Inasistencia"
        case "TAREA": return "Tarea"
        case "CALIFICACION": return "Calificación"
        case "BOLETA": return "Boleta"
        case "REUNION": return "Reunión"
        case "COBRO": return "Pagos"
        case "CONSENTIMIENTO": return "Permisos y privacidad"
        case "DIGEST_SEMANAL": return "Resumen semanal"
        case "CONDUCTA": return "Reportes de conducta"
        case "COMUNICADO": return "Comunicados de la escuela"
        case "MENSAJE": return "Mensajes de los maestros"
        case "FALTA_A_CLASE": return "Entró pero no está en clase"
        case "RESUMEN_DIARIO": return "Resumen del día (7 pm)"
        default: return tipo
        }
    }

    /// Cómo se nombra cada canal. «En el teléfono» y no «Push»: una madre no tiene por qué saber esa palabra.
    static func nombreDelCanal(_ canal: String) -> String {
        switch canal {
        case "INAPP": return "En el portal"
        case "WHATSAPP": return "WhatsApp"
        case "SMS": return "SMS"
        case "CORREO": return "Correo"
        case "PUSH": return "En el teléfono"
        default: return canal
        }
    }
}
