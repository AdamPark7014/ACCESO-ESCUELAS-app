package mx.accesoescuelas.movil.dominio

/**
 * Lo que se debe, repartido por hijo.
 *
 * Traducción de `apps/web/app/familia/_piezas/cargos.ts`.
 *
 * ── Qué se arregla ──
 *
 * La portada enseñaba el total y luego los cuatro primeros cargos. Con un hijo
 * eso es el desglose entero. Con tres y dos conceptos cada uno son doce, y el
 * papá veía cuatro renglones y un «y 8 cargos más» que no le decía de quién
 * eran ni cuánto sumaban. El total sí era el total —eso nunca estuvo mal— pero
 * el reparto es lo que se necesita para saber a quién le falta pagar la
 * excursión.
 *
 * ── Dos cosas que no se tocan ──
 *
 * 1. **El total es la suma de TODOS los pendientes**, quepan o no en el
 *    desglose. El día que el desglose y el total no cuadren, el que manda es el
 *    total: es lo que el colegio va a cobrar.
 * 2. `montoCentavos` es **entero de centavos** y se suma en centavos. Es `Long`
 *    y no `Double` a propósito: pasarlo a pesos —o a coma flotante— antes de
 *    sumar es cómo aparecen los descuadres de un peso.
 */

/** `GET /cobranza/cargos` visto por el portal. */
data class CargoDelPortal(
    val id: String,
    /** Viene siempre en la fila; el nombre del alumno puede no venir. */
    val alumnoId: String?,
    val montoCentavos: Long,
    /** `PENDIENTE`, `PAGADO`, `CONDONADO` o `VENCIDO`. */
    val estado: String,
    val cicloId: String?,
    val cicloNombre: String?,
    val creadoEn: String?,
)

/**
 * Un cargo sin pagar, ya con lo poco que la pantalla necesita.
 *
 * No hay campo de concepto: `CargoPlataforma` no lo tiene. Lo que identifica a
 * un cargo para la familia es el ciclo al que pertenece, y por eso es lo que se
 * enseña. Si algún día el esquema gana un concepto, entra aquí.
 */
data class CargoPendiente(
    val id: String,
    val montoCentavos: Long,
    val vencido: Boolean,
    val ciclo: String?,
)

data class DeudaDelHijo(
    /** `null` = cargos que no se pudieron atribuir a ninguno de sus hijos. */
    val hijoId: String?,
    val hijo: String,
    val totalCentavos: Long,
    /** Los que caben en pantalla. */
    val visibles: List<CargoPendiente>,
    val ocultos: Int,
    val cuantos: Int,
    /** Alguno está vencido. Es lo que decide el color del renglón. */
    val hayVencido: Boolean,
)

data class DeudaDeLaFamilia(
    val totalCentavos: Long,
    val cuantos: Int,
    val porHijo: List<DeudaDelHijo>,
)

object Cargos {

    /** Cuántos cargos se detallan **dentro de cada hijo**. */
    const val VISIBLES_POR_HIJO = 3

    /** Solo cuentan los que el colegio todavía espera cobrar. */
    private val PENDIENTES = setOf("PENDIENTE", "VENCIDO")

    private const val SIN_HIJO = " sin-hijo"

    /**
     * Lo que la familia debe, por hijo y en total.
     *
     * `limite` recorta el detalle **de cada hijo**, no el de la familia. El
     * orden de los hijos es el que se le pase —la pantalla ya los ordenó de
     * forma estable— y el renglón sin hijo identificado va al final.
     *
     * Un hijo que no debe nada **no sale**: al revés que en las tareas, aquí el
     * silencio no esconde nada. «Ana: $0» es una línea que no le hace falta a
     * nadie, y el caso feliz —no deber nada— ya lo dice la pantalla entera con
     * una sola frase.
     */
    fun deudaPorHijo(
        cargos: List<CargoDelPortal>,
        hijos: List<HijoDelPortal>,
        limite: Int = VISIBLES_POR_HIJO,
    ): DeudaDeLaFamilia {
        val pendientes = cargos.filter { it.estado in PENDIENTES }

        val orden = hijos.withIndex().associate { (i, h) -> h.id to i }
        val nombreDe = hijos.associate { it.id to it.nombre }

        val cubos = LinkedHashMap<String, MutableList<CargoPendiente>>()
        for (c in pendientes) {
            // Se agrupa por el id, que es el dato firme, y el nombre se saca de
            // los hijos que ya tenemos.
            val clave = if (c.alumnoId != null && orden.containsKey(c.alumnoId)) c.alumnoId else SIN_HIJO
            cubos.getOrPut(clave) { mutableListOf() }.add(
                CargoPendiente(
                    id = c.id,
                    montoCentavos = c.montoCentavos,
                    vencido = c.estado == "VENCIDO",
                    ciclo = c.cicloNombre,
                ),
            )
        }

        val porHijo = cubos.entries
            .sortedBy { orden[it.key] ?: Int.MAX_VALUE }
            .map { (clave, lista) ->
                // De más caro a más barato: si solo caben tres, que sean los
                // tres que más pesan en la cuenta.
                val ordenados = lista.sortedByDescending { it.montoCentavos }
                val visibles = ordenados.take(limite)
                DeudaDelHijo(
                    hijoId = if (clave == SIN_HIJO) null else clave,
                    hijo = nombreDe[clave] ?: "Otros cargos del expediente",
                    totalCentavos = ordenados.sumOf { it.montoCentavos },
                    visibles = visibles,
                    ocultos = maxOf(0, ordenados.size - visibles.size),
                    cuantos = ordenados.size,
                    hayVencido = ordenados.any { it.vencido },
                )
            }

        return DeudaDeLaFamilia(
            // El total sale de la lista entera y no de la suma de los cubos,
            // para que no pueda desviarse si algún día el reparto se complica.
            totalCentavos = pendientes.sumOf { it.montoCentavos },
            cuantos = pendientes.size,
            porHijo = porHijo,
        )
    }

    /**
     * Un `cicloId` con el que poder pedir los promedios del ciclo.
     *
     * Existe por una rareza de permisos: **el TUTOR no puede pedir
     * `GET /ciclos`** —está reservado a dirección— pero sí puede pedir
     * `GET /ciclos/:c/alumnos/:a/promedios`. O sea, puede consultar el promedio
     * ponderado de un ciclo pero no puede preguntar qué ciclos hay. El id tiene
     * que llegarle por otra puerta, y el cargo es una de las dos que tiene
     * abiertas (la otra es la boleta publicada).
     *
     * `null` cuando no hay ninguno, y entonces la pantalla dice que todavía no
     * hay promedio del ciclo en vez de inventarse uno.
     */
    fun cicloDelHijo(cargos: List<CargoDelPortal>, alumnoId: String): String? {
        val suyos = cargos.filter { it.alumnoId == alumnoId && it.cicloId != null }
        if (suyos.isEmpty()) return null
        // `creadoEn` ordena mejor que el nombre del ciclo, que es texto libre.
        return suyos.maxByOrNull { it.creadoEn.orEmpty() }?.cicloId
    }
}
