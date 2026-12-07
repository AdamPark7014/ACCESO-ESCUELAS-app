package mx.accesoescuelas.movil.dominio

import mx.accesoescuelas.movil.datos.HijoConSuDia
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit

/**
 * «Hoy» de la familia (boceto aprobado por Adam el 06-12-2026,
 * `docs/bocetos/app-hoy-familia.png`): arriba lo que la familia tiene que hacer
 * (comunicados sin leer, lo que debe, lo que sus hijos tienen que entregar);
 * luego cada hijo con tres datos que importan —promedio del periodo, tareas por
 * entregar y días sin registro de entrada— y lo siguiente que le toca. En fin de
 * semana: lo vencido arriba, la semana que viene y los hijos en renglones.
 *
 * Todo sale de rutas que ya existen (`familia/hijos/:id/lo-que-sigue`,
 * `…/promedios`, `familia/acumulado`, `colegiaturas/estado-de-cuenta`); aquí
 * solo se decide qué se dice. **`null` es «no lo sé», nunca cero.**
 * Espejo en iOS: `Dominio/PortadaDeLaFamilia.swift`.
 */

/** Lo escolar de un hijo para la portada. Cada parte puede faltar sola. */
data class ResumenDelHijo(
    val clases: ClasesDelAlumno?,
    val acumulado: AcumuladoDelHijo?,
)

/** El tono de la pastilla de la entrada: es el semáforo de acceso, no un color de módulo. */
enum class TonoDeEntrada { PERMITIDO, RETARDO, DENEGADO, NEUTRO }

/** Algo que un hijo tiene que entregar, ya con su día. */
data class Entregable(
    val alumnoId: String,
    val hijo: String,
    val tarea: TareaQueSigue,
    /** El día de su plazo en la zona del colegio; `null` si no tiene fecha. */
    val dia: LocalDate?,
)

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
    /** «Esta semana»: de hoy a siete días, como la web. */
    const val DIAS_DE_LA_SEMANA = 7

    private val NOMBRES_DIA = listOf("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")

    private fun mayuscula(s: String) = s.replaceFirstChar { it.uppercase() }

    /** «2026-12-10T05:59:00Z» → el día en la zona del colegio; «2026-12-10» → ese día. */
    fun diaEnZona(iso: String?, zona: ZoneId): LocalDate? {
        if (iso.isNullOrBlank()) return null
        return runCatching {
            if (iso.length > 10 && iso[10] == 'T') Instant.parse(iso).atZone(zona).toLocalDate()
            else LocalDate.parse(iso.take(10))
        }.getOrNull()
    }

    /**
     * El promedio del periodo: la media de las materias que ya tienen promedio,
     * con un decimal. `null` si no hay ninguna (no es cero).
     */
    fun promedio(c: ClasesDelAlumno?): Double? {
        val notas = c?.promedios.orEmpty().mapNotNull { it.total }
        if (notas.isEmpty()) return null
        return Math.round(notas.average() * 10) / 10.0
    }

    /** «86.5» / «90». */
    fun numero(n: Double): String =
        if (n % 1.0 == 0.0) n.toLong().toString() else String.format(java.util.Locale.US, "%.1f", n)

    /**
     * Lo que el hijo todavía tiene que hacer: lo atrasado que aún se acepta, lo de
     * hoy y lo de los próximos días. Lo cerrado y lo que no tiene fecha no cuentan.
     */
    fun porEntregar(c: ClasesDelAlumno?): List<TareaQueSigue>? = c?.pendientes?.filter {
        when (it.grupo) {
            GrupoTarea.VENCIDA -> it.seAcepta
            GrupoTarea.HOY, GrupoTarea.PRONTO -> true
            GrupoTarea.SIN_FECHA -> false
        }
    }

    /** Todo lo de todos los hijos, lo más urgente primero. */
    fun entregables(
        hijos: List<HijoConSuDia>,
        resumen: Map<String, ResumenDelHijo>,
        zona: ZoneId,
    ): List<Entregable> = hijos.flatMap { h ->
        porEntregar(resumen[h.alumnoId]?.clases).orEmpty().map {
            Entregable(h.alumnoId, nombreDePila(h.nombre), it, diaEnZona(it.venceEn, zona))
        }
    }.sortedWith(compareBy<Entregable>({ it.dia ?: LocalDate.MAX }, { it.hijo }))

    /** Cuántas tareas por entregar hay entre todos; `null` si no se supo de ningún hijo. */
    fun totalPorEntregar(hijos: List<HijoConSuDia>, resumen: Map<String, ResumenDelHijo>?): Int? {
        if (resumen == null) return null
        val sabidos = hijos.mapNotNull { porEntregar(resumen[it.alumnoId]?.clases) }
        return if (sabidos.isEmpty()) null else sabidos.sumOf { it.size }
    }

    /** «Jueves: Maqueta del sistema solar · Ciencias». `null` si no hay nada que entregar. */
    fun loSiguiente(c: ClasesDelAlumno?, hoy: LocalDate, zona: ZoneId): Pair<String, String>? {
        val t = porEntregar(c)?.firstOrNull() ?: return null
        val dia = diaEnZona(t.venceEn, zona)
        val cuando = when {
            t.grupo == GrupoTarea.VENCIDA -> "Atrasada"
            dia == null -> "Pendiente"
            else -> cuandoEs(dia, hoy)
        }
        return cuando to "${tituloSinMateria(t.titulo, t.curso)} · ${t.curso}"
    }

    /** «Hoy», «Mañana», «Jueves», «Lunes 14». */
    fun cuandoEs(dia: LocalDate, hoy: LocalDate): String {
        val n = ChronoUnit.DAYS.between(hoy, dia)
        return when {
            n < 0 -> "Atrasada"
            n == 0L -> "Hoy"
            n == 1L -> "Mañana"
            n < 7 -> mayuscula(NOMBRES_DIA[dia.dayOfWeek.value - 1])
            else -> "${mayuscula(NOMBRES_DIA[dia.dayOfWeek.value - 1])} ${dia.dayOfMonth}"
        }
    }

    private val MESES_CORTOS = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    /** «3 dic». */
    fun fechaCorta(dia: LocalDate): String = "${dia.dayOfMonth} ${MESES_CORTOS[dia.monthValue - 1]}"

    /**
     * El título sin la materia repetida: «Exploración del mundo: actividad 1»
     * de la materia «Exploración del mundo» se lee «Actividad 1».
     */
    fun tituloSinMateria(titulo: String, curso: String): String {
        val prefijo = "$curso:"
        if (!titulo.startsWith(prefijo, ignoreCase = true)) return titulo
        val resto = titulo.substring(prefijo.length).trim()
        return if (resto.isEmpty()) titulo else mayuscula(resto)
    }

    /** «Lun», «Mar»… */
    fun diaCorto(dia: LocalDate): String = mayuscula(NOMBRES_DIA[dia.dayOfWeek.value - 1].take(3))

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
                e.hora != null && e.horaObservada -> "Entró ${e.hora}"
                else -> "Entró"
            }
            texto to when (e.puntualidad) {
                Puntualidad.PUNTUAL -> TonoDeEntrada.PERMITIDO
                Puntualidad.RETARDO -> TonoDeEntrada.RETARDO
                Puntualidad.SIN_JUZGAR -> TonoDeEntrada.NEUTRO
            }
        }
    }

    /**
     * Mientras no entra y el colegio tiene hora de cierre, la tarjeta dice a qué
     * hora es su entrada (boceto aprobado de «Hoy»: «Aún no entra» con su
     * renglón de hora). Sin hora configurada, `null`: no se inventa.
     */
    fun lineaDeEntrada(e: EstadoDelDia): String? =
        (e as? EstadoDelDia.Esperando)?.cierraALas?.let { "Su entrada es a las $it" }

    /** Lo que la familia debe hoy. `null` si la cuenta no ha llegado. */
    fun deuda(cuenta: CuentaDeLaFamilia?): Deuda? {
        if (cuenta == null) return null
        val vencidos = cuenta.hijos.flatMap { h -> h.pendientes.filter { it.vencido }.map { h to it } }
        val viejo = vencidos.minByOrNull { it.second.venceEn }
        return Deuda(
            totalCentavos = cuenta.totalHoyCentavos,
            vencidoCentavos = cuenta.vencidoCentavos,
            vencidos = vencidos.size,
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

    /** «Promedio 86.5 · 2 tareas · 1 día sin entrada»: el renglón compacto del fin de semana. */
    fun renglonCompacto(r: ResumenDelHijo?): String {
        val partes = mutableListOf<String>()
        promedio(r?.clases)?.let { partes += "Promedio ${numero(it)}" }
        porEntregar(r?.clases)?.size?.let { partes += if (it == 0) "sin tareas pendientes" else if (it == 1) "1 tarea" else "$it tareas" }
        diasSinEntrada(r?.acumulado)?.let {
            partes += when (it) {
                0 -> "entró todos los días"
                1 -> "1 día sin entrada"
                else -> "$it días sin entrada"
            }
        }
        return partes.joinToString(" · ").ifEmpty { "Toca para ver sus tareas y calificaciones" }
    }

    fun nombreDePila(nombre: String): String = nombre.trim().split(Regex("\\s+")).firstOrNull().orEmpty().ifEmpty { nombre }
}
