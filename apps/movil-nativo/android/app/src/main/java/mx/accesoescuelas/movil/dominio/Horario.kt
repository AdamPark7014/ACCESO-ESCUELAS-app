package mx.accesoescuelas.movil.dominio

/**
 * El horario de la semana y los reportes de conducta, como los ve el teléfono.
 * Puro. Mismas reglas que la web (`app/horario/_piezas/semana.ts`): lunes a
 * viernes siempre, fin de semana solo si hay clases; hoy es el día del colegio.
 */
data class BloqueHorario(
    val id: String,
    val dia: Int,
    val inicio: String,
    val fin: String,
    val aula: String,
    val materia: String,
    val grupo: String,
    val docentes: List<String>,
    /** Para abrir el pase por clase desde el horario del maestro (Tanda 1). */
    val cursoId: String = "",
)

object Horario {
    val DIAS = listOf("Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo")

    fun diasVisibles(bloques: List<BloqueHorario>): List<Int> =
        (1..5).toList() + listOf(6, 7).filter { d -> bloques.any { it.dia == d } }

    fun delDia(bloques: List<BloqueHorario>, dia: Int): List<BloqueHorario> =
        bloques.filter { it.dia == dia }.sortedBy { it.inicio }

    /** «8:00–8:50», igual que la inscripción y la web. */
    fun rango(b: BloqueHorario): String = Horas.rango(b.inicio, b.fin)

    /** Día que se abre primero: hoy si tiene pestaña; si no (domingo sin clases), el lunes. */
    fun diaInicial(hoyIso: Int, bloques: List<BloqueHorario>): Int =
        if (hoyIso in diasVisibles(bloques)) hoyIso else 1
}

/** Un reporte de la escuela sobre un hijo, ya avisado a la familia. */
data class ReporteDelHijo(
    val id: String,
    val alumno: String,
    val tipo: String,
    val gravedad: String,
    val ocurrioEn: String,
    val descripcion: String,
    val medidas: String,
    val estado: String,
    val cierre: String,
    val enterado: Boolean,
)

object Reportes {
    fun tipoLegible(t: String) = when (t) {
        "CONDUCTA" -> "Conducta"
        "ACOSO" -> "Acoso"
        "DANO_MATERIAL" -> "Daño material"
        "ACADEMICA" -> "Académica"
        "SALUD" -> "Salud"
        else -> "Otra"
    }

    fun gravedadLegible(g: String) = when (g) {
        "GRAVE" -> "Grave"
        "MODERADA" -> "Moderada"
        else -> "Leve"
    }

    fun estadoLegible(e: String) = when (e) {
        "CERRADA" -> "Cerrada"
        "EN_SEGUIMIENTO" -> "En seguimiento"
        else -> "Abierta"
    }

    /** Cuántos faltan por marcar como leídos: lo que pinta el aviso de la portada. */
    fun pendientes(rs: List<ReporteDelHijo>) = rs.count { !it.enterado }
}
