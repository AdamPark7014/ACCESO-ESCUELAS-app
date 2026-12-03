package mx.accesoescuelas.movil.dominio

/**
 * La ficha médica del hijo, como la ve la familia en el teléfono. Pura.
 *
 * Mismas reglas de lectura que la web (`app/alumnos/_piezas/ficha-medica.ts`):
 * una alergia grave se nombra arriba, un teléfono se enseña como se marca y un
 * campo vacío dice «Sin anotar», nunca «Ninguna».
 */
data class AlergiaDelHijo(val sustancia: String, val reaccion: String, val gravedad: String)

data class MedicamentoDelHijo(val nombre: String, val dosis: String, val horario: String)

data class ContactoDeEmergencia(
    val nombre: String,
    val parentesco: String,
    val telefono: String,
    val puedeRecoger: Boolean,
)

data class FichaDelHijo(
    val alumnoId: String,
    val tipoSangre: String?,
    val alergias: List<AlergiaDelHijo>,
    val padecimientos: String,
    val medicamentos: List<MedicamentoDelHijo>,
    val indicaciones: String,
    val contactos: List<ContactoDeEmergencia>,
    val seguroAseguradora: String?,
    val seguroPoliza: String?,
    val medicoNombre: String?,
    val medicoTelefono: String?,
    val actualizadaEn: String?,
)

object FichaMedica {
    fun gravedadLegible(g: String): String = when (g) {
        "GRAVE" -> "grave"
        "MODERADA" -> "moderada"
        else -> "leve"
    }

    /** «Alergia grave a Penicilina y tiene un padecimiento.» o `null`. */
    fun fraseDeAlerta(f: FichaDelHijo): String? {
        val graves = f.alergias.filter { it.gravedad == "GRAVE" }.map { it.sustancia }
        val partes = mutableListOf<String>()
        when {
            graves.size == 1 -> partes += "Alergia grave a ${graves[0]}"
            graves.size > 1 -> partes += "Alergias graves a ${unir(graves)}"
        }
        if (f.padecimientos.isNotBlank()) partes += if (graves.isEmpty()) "Tiene un padecimiento" else "tiene un padecimiento"
        return if (partes.isEmpty()) null else partes.joinToString(" y ") + "."
    }

    private fun unir(xs: List<String>): String =
        if (xs.size <= 1) xs.firstOrNull().orEmpty() else xs.dropLast(1).joinToString(", ") + " y " + xs.last()

    /** «222 123 4567»; con lada internacional, «+52 222 123 4567». */
    fun telefonoLegible(t: String): String {
        val d = t.filter { it.isDigit() }
        if (d.length < 10) return t
        val local = d.takeLast(10)
        val base = "${local.substring(0, 3)} ${local.substring(3, 6)} ${local.substring(6)}"
        return if (d.length > 10) "+${d.dropLast(10)} $base" else base
    }

    fun estaVacia(f: FichaDelHijo): Boolean =
        f.tipoSangre.isNullOrBlank() && f.alergias.isEmpty() && f.padecimientos.isBlank() &&
            f.medicamentos.isEmpty() && f.indicaciones.isBlank() && f.contactos.isEmpty() &&
            f.seguroAseguradora.isNullOrBlank() && f.medicoNombre.isNullOrBlank()
}
