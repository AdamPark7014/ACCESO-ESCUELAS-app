package mx.accesoescuelas.movil.dominio

/**
 * «Hoy» de la familia: arriba cuántos de sus hijos ya entraron y lo que la familia debe; luego cada hijo con su
 * entrada de hoy y los días sin registro de entrada del periodo. En fin de semana se agrega lo vencido arriba.
 *
 * Todo sale de rutas que existen (`familia/hijos`, `asistencia`, `jornada`, `familia/acumulado`,
 * `colegiaturas/estado-de-cuenta`); aquí solo se decide qué se dice. **`null` es «no lo sé», nunca cero.**
 *
 * Desde el 11-12-2026 (QuillSlate «solo accesos») la portada ya no lleva promedio, tareas ni ficha médica: la API de
 * aula, calificaciones y ficha salió del producto. Espejo en iOS: `Dominio/PortadaDeLaFamilia.swift`.
 */

/** El tono de la pastilla de la entrada: es el semáforo de acceso, no un color de módulo. */
enum class TonoDeEntrada { PERMITIDO, RETARDO, DENEGADO, NEUTRO }

/** Lo que la familia debe, en una frase. */
data class Deuda(
    val totalCentavos: Long,
    val vencidoCentavos: Long,
    val vencidos: Int,
    /** El cargo vencido más viejo, para la tarjeta del fin de semana. */
    val masViejo: CargoPorPagar?,
    val hijoDelMasViejo: String?,
)

object PortadaDeLaFamilia {

    /**
     * La pastilla de la entrada de hoy. Solo el torniquete (decisión de Adam,
     * 06-12-2026): «Entró», «Salió», «Aún no entra» o «Sin entrada». En fin de
     * semana sin pasos no hay pastilla: no se espera a nadie.
     */
    fun pastilla(e: EstadoDelDia): Pair<String, TonoDeEntrada>? = when (e) {
        is EstadoDelDia.FinDeSemana -> null
        is EstadoDelDia.Esperando -> "Aún no entra" to TonoDeEntrada.NEUTRO
        is EstadoDelDia.SinEntrada -> "Sin entrada" to TonoDeEntrada.DENEGADO
        is EstadoDelDia.SoloSalida -> (e.hora?.let { "Salió $it" } ?: "Salió") to TonoDeEntrada.NEUTRO
        is EstadoDelDia.Entro -> {
            val texto = when {
                e.salida != null -> "Salió ${e.salida}"
                // El retardo se dice con palabras: el ámbar solo no lo ve quien no distingue colores.
                e.hora != null && e.horaObservada -> "${entro(e.puntualidad)} ${e.hora}"
                else -> entro(e.puntualidad)
            }
            texto to when (e.puntualidad) {
                Puntualidad.PUNTUAL -> TonoDeEntrada.PERMITIDO
                Puntualidad.RETARDO -> TonoDeEntrada.RETARDO
                Puntualidad.SIN_JUZGAR -> TonoDeEntrada.NEUTRO
            }
        }
    }

    private fun entro(p: Puntualidad): String = if (p == Puntualidad.RETARDO) "Entró tarde" else "Entró"

    /**
     * Mientras no entra y el colegio tiene hora de cierre, la tarjeta dice a qué
     * hora es su entrada (boceto aprobado de «Hoy»: «Aún no entra» con su
     * renglón de hora). Sin hora configurada, `null`: no se inventa.
     */
    fun lineaDeEntrada(e: EstadoDelDia): String? =
        (e as? EstadoDelDia.Esperando)?.cierraALas?.let { "Su entrada es a las $it" }

    /** Cuántos hijos ya entraron hoy (con o sin salida). Quien solo tiene salida no cuenta como entrado. */
    fun entraron(estados: List<EstadoDelDia>): Int = estados.count { it is EstadoDelDia.Entro }

    /** «2 de 3» para la cifra de la portada. */
    fun entraronDeTodos(entraron: Int, total: Int): String = "$entraron de $total"

    /** Lo que la familia debe hoy. `null` si la cuenta no ha llegado. */
    fun deuda(cuenta: CuentaDeLaFamilia?): Deuda? {
        if (cuenta == null) return null
        val vencidos = cuenta.hijos.flatMap { h -> h.pendientes.filter { it.vencido }.map { h to it } }
        val viejo = vencidos.minByOrNull { it.second.venceEn }
        return Deuda(
            totalCentavos = cuenta.totalHoyCentavos,
            vencidoCentavos = cuenta.vencidoCentavos,
            // La cuota de acceso vencida también cuenta; no tiene fecha, así que nunca es «el más viejo».
            vencidos = vencidos.size + cuenta.hijos.sumOf { h -> h.cuotas.count { it.vencido } },
            masViejo = viejo?.second,
            hijoDelMasViejo = viejo?.first?.nombre?.let(::nombreDePila),
        )
    }

    /** «$9,760» sin centavos si son cero (el monto exacto está en Pagos). */
    fun pesosCortos(centavos: Long): String {
        val completo = Colegiaturas.pesos(centavos)
        return if (completo.endsWith(".00")) completo.dropLast(3) else completo
    }

    /** «Por pagar · 1 vencido» / «Por pagar» / «Estás al día». */
    fun textoDeuda(d: Deuda): String = when {
        d.totalCentavos <= 0 -> "Estás al día"
        d.vencidos == 1 -> "por pagar · 1 vencido"
        d.vencidos > 1 -> "por pagar · ${d.vencidos} vencidos"
        else -> "por pagar"
    }

    /** Días sin registro de entrada en el periodo (nunca «faltas»: eso lo pasa el maestro). */
    fun diasSinEntrada(a: AcumuladoDelHijo?): Int? = a?.faltas

    /** «Entró todos los días» / «1 día sin entrada» / «3 días sin entrada»: el renglón compacto del fin de semana. */
    fun renglonCompacto(a: AcumuladoDelHijo?): String =
        diasSinEntrada(a)?.let {
            when (it) {
                0 -> "Entró todos los días"
                1 -> "1 día sin entrada"
                else -> "$it días sin entrada"
            }
        } ?: "Sin datos del periodo todavía"

    fun nombreDePila(nombre: String): String = nombre.trim().split(Regex("\\s+")).firstOrNull().orEmpty().ifEmpty { nombre }
}
