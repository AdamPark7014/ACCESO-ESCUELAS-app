package mx.accesoescuelas.movil.dominio

/**
 * Lo que lleva el hijo en el periodo, y lo que lleva su salón.
 *
 * Traducción de `apps/web/app/familia/_piezas/acumulado.tsx` — la parte que
 * decide, separada de la que pinta.
 *
 * ── Por qué esto va en la tarjeta y no en una pantalla aparte ──
 *
 * Porque el papá no va a ir a buscarlo. La evidencia que justifica esta pieza
 * —Rogers y Feller, *Nature Human Behaviour* 2018, sobre 28 000 alumnos— dice
 * que el mecanismo es que **los tutores subestiman cuánto se acumula**: cada
 * falta suelta parece poca cosa. Si el dato vive detrás de un clic, no corrige
 * nada. Va al lado de la hora de entrada, que es lo que sí abren.
 *
 * En ese estudio un recordatorio genérico bajó la probabilidad de faltar un 8 %;
 * decir el número de días faltados, un 10 %; y decirlo **comparado con lo normal
 * en su salón**, un 11 %. La comparación no es un adorno: es la mitad del
 * efecto.
 *
 * ── Las tres reglas de tono ──
 *
 * 1. **Cero faltas no se celebra ni se calla: se dice.** «Sin faltas» es la
 *    confirmación que un papá quiere leer, y es la mitad de los casos. Una
 *    tarjeta que solo aparece con malas noticias entrena a temerla.
 * 2. **Nunca se compara si no se puede comparar.** `faltasTipicasDelGrupo` a
 *    `null` significa «no se compara» —grupo de menos de cinco, o sin grupo—.
 *    Escribir «el grupo lleva 0» ahí sería inventar, y además dejaría deducir
 *    las faltas de los otros niños del salón.
 * 3. **Lo justificado se nombra**, y **un retardo no es una falta**. Un papá que
 *    avisó y ve su falta contada igual que la de quien no avisó deja de avisar;
 *    y contar retardos como faltas le dice a una madre que su hijo faltó estando
 *    sentado en clase.
 */

/** `GET /familia/acumulado`. Solo el tutor de la sesión. */
data class AcumuladoDelHijo(
    val alumnoId: String,
    val nombre: String,
    val nivel: String,
    val grupoId: String?,
    val grupoNombre: String?,
    val periodoNombre: String,
    /**
     * El `PeriodoEvaluacion.nombre`, que es la cadena con la que se guardan
     * `Calificacion.periodo` y `Boleta.periodo`. `null` = el plantel no tiene
     * catálogo de periodos, así que no se puede filtrar nada con esto — y
     * entonces tampoco se enseña un promedio al lado de estas faltas.
     */
    val periodoClave: String?,
    val diasHabiles: Int,
    val presentes: Int,
    val faltas: Int,
    val faltasJustificadas: Int,
    val retardos: Int,
    /** **`null` no es cero**: significa «no se compara». Ver la regla 2. */
    val faltasTipicasDelGrupo: Int?,
)

enum class TonoDeComparacion { BIEN, AVISO, NEUTRO }

/** El acumulado ya redactado, listo para pintar sin decidir nada más. */
data class LecturaDelAcumulado(
    /** «3 faltas» / «1 falta» / «Sin faltas». La cifra manda, no el adjetivo. */
    val titular: String,
    /** El periodo, lo justificado y los retardos, separados por puntos. */
    val detalle: String,
    /** La comparación con el salón, o `null` cuando no se puede comparar. */
    val comparacion: String?,
    val tono: TonoDeComparacion?,
    val hayFaltas: Boolean,
)

object Acumulado {

    fun leer(a: AcumuladoDelHijo): LecturaDelAcumulado {
        val comp = comparacion(a)
        return LecturaDelAcumulado(
            titular = titular(a),
            detalle = detalle(a),
            comparacion = comp?.first,
            tono = comp?.second,
            hayFaltas = a.faltas > 0,
        )
    }

    private fun titular(a: AcumuladoDelHijo): String =
        when {
            a.faltas > 0 -> "${a.faltas} ${if (a.faltas == 1) "día sin registro de entrada" else "días sin registro de entrada"}"
            // Lo justificado no está en `faltas`: «entró todos los días» sería falso.
            a.faltasJustificadas > 0 -> "Todos sus días con entrada o justificados"
            else -> "Entró todos los días"
        }

    /**
     * El renglón de contexto. Se compone de piezas que pueden faltar, y el orden
     * importa: primero el tramo —para que la cifra signifique algo—, luego lo
     * justificado, luego los retardos.
     *
     * El nombre del periodo va tal cual, sin minusculizar y sin preposición: hay
     * planteles que nombran el periodo por clave —«2026-T1»— y bajarlo de caja
     * daba «en 2026-t1». Un nombre propio no se declina: se enseña.
     */
    private fun detalle(a: AcumuladoDelHijo): String {
        val partes = mutableListOf(a.periodoNombre)
        if (a.faltasJustificadas > 0) {
            val s = if (a.faltasJustificadas == 1) "" else "s"
            partes += "${a.faltasJustificadas} día$s justificado$s aparte"
        }
        // Los retardos van aparte de las faltas, nunca sumados.
        if (a.retardos > 0) {
            val s = if (a.retardos == 1) "" else "s"
            partes += "${a.retardos} entrada$s después del cierre"
        }
        return partes.joinToString(" · ")
    }

    /**
     * La comparación, o nada.
     *
     * Se escribe en el habla del colegio —«lo normal en su salón»— y no como
     * estadística: «la moda del grupo» no significa nada para quien lo lee.
     * Cuando el hijo va igual o mejor que lo normal se dice también: es el caso
     * que tranquiliza, y callarlo dejaría la comparación solo para regañar.
     */
    private fun comparacion(a: AcumuladoDelHijo): Pair<String, TonoDeComparacion>? {
        val tipico = a.faltasTipicasDelGrupo ?: return null

        // «lo normal son 1» estaba mal y solo se vio en pantalla: el número
        // manda sobre el verbo. Con cero se dice de otra forma, porque «lo
        // normal es 0 faltas» se lee como una cifra y no como lo que significa.
        val loNormal = when (tipico) {
            0 -> "En su salón lo normal es entrar todos los días."
            1 -> "En su salón lo normal es 1 día sin registro."
            else -> "En su salón lo normal son $tipico días sin registro."
        }

        return when {
            a.faltas > tipico -> loNormal to TonoDeComparacion.AVISO
            a.faltas < tipico -> loNormal to TonoDeComparacion.BIEN
            else -> "Va como lo normal en su salón." to TonoDeComparacion.NEUTRO
        }
    }
}
