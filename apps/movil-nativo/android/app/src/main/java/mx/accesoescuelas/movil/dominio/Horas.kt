package mx.accesoescuelas.movil.dominio

/**
 * La única forma de escribir una hora y un rango de horas: 24 h, sin cero inicial y con raya («8:00–9:30»). Copia de
 * `packages/dominio/src/horas.ts`, con las mismas pruebas; la web, Android e iOS escriben igual (capataz, 07-12-2026).
 */
object Horas {
    /** «08:05» → «8:05». */
    fun sinCero(hhmm: String): String = hhmm.replace(Regex("^0(\\d)"), "$1")

    /** «08:00», «09:30» → «8:00–9:30». */
    fun rango(inicio: String, fin: String): String = "${sinCero(inicio)}–${sinCero(fin)}"
}
