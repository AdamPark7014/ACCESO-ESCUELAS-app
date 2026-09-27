package mx.accesoescuelas.movil.dominio

import java.text.Collator
import java.util.Locale

/**
 * Un hijo, tal como lo necesitan todas las piezas del portal.
 *
 * Es el equivalente de `HijoPortalFamilia` de la web recortado a lo que las
 * pantallas usan. Se declara aquí, en el dominio, y no en `datos/`, porque las
 * seis piezas que deciden algo —tareas, cargos, avisos, académico, calendario y
 * permisos— lo reciben, y ninguna de ellas debe saber de Retrofit.
 *
 * `grupoId` no es un adorno: es por lo que se cruzan los cursos con los hijos.
 * `GET /cursos` trae `grupoId` y no el nombre del grupo, así que sin él una
 * tarea no se puede atribuir a nadie.
 */
data class HijoDelPortal(
    val id: String,
    val nombre: String,
    /** `PREESCOLAR`, `PRIMARIA`, `SECUNDARIA` o `PREPARATORIA`. */
    val nivel: String,
    val grupoId: String?,
    val grupoNombre: String?,
    /**
     * Si ESTE tutor puede firmar permisos por él. La abuela que recoge y el tío
     * autorizado no pueden, y la API les responde 403
     * (`consentimiento.service.ts`): se les dice antes en vez de dejarles pulsar
     * un botón que va a rebotar.
     */
    val puedeConsentir: Boolean = false,
    /** «madre», «abuela»… Solo se escribe cuando dice algo. */
    val parentesco: String? = null,
) {
    /** El nombre de pila. En una etiqueta de móvil no cabe el completo. */
    val nombreDePila: String
        get() = nombre.trim().split(Regex("\\s+")).firstOrNull()?.takeIf { it.isNotBlank() } ?: nombre
}

/**
 * En qué orden se enseñan los hijos.
 *
 * Traducción de `apps/web/app/familia/_piezas/orden-hijos.ts`.
 *
 * ── Por qué esto existe ──
 *
 * `GET /familia/hijos` los devuelve con `orderBy: { creadoEn: 'desc' }`: la
 * fecha en que administración capturó el expediente. Para el papá eso es
 * aleatorio —no tiene que ver con la edad, ni con el nivel, ni con el nombre— y
 * **puede cambiar**: el día que la escuela rehace el alta de uno de los tres,
 * ese hijo salta al principio de la pantalla y los otros dos se mueven de sitio.
 * Un papá que abre el portal todas las mañanas y busca a su hija por dónde
 * estaba, la pierde.
 *
 * Lo natural sería por edad y no se puede: `Alumno` no tiene fecha de
 * nacimiento. Lo más cercano es el nivel, y después el grupo y el nombre.
 *
 * El desempate final es el `id` y no es un adorno: sin él, dos hermanos del
 * mismo nivel, mismo grupo y mismo nombre de pila —que pasa con los nombres
 * compuestos que la escuela captura a medias— quedarían en el orden en que
 * llegaron, que es justo el que se está quitando.
 */
object OrdenDeHijos {

    /** Del más grande al más chico. Fuera de la lista, al final. */
    private val ORDEN_NIVEL = mapOf(
        "PREPARATORIA" to 0,
        "SECUNDARIA" to 1,
        "PRIMARIA" to 2,
        "PREESCOLAR" to 3,
    )

    /**
     * Comparación de texto en español: la «ñ» y los acentos en su sitio.
     *
     * `Collator` y no `String.compareTo`: en Kotlin «Ángel» iría después de
     * «Zoe» porque se comparan puntos de código. Es el equivalente del
     * `Intl.Collator('es-MX')` de la web, con `PRIMARY` como su
     * `sensitivity: 'base'`.
     */
    private val coteja: Collator = Collator.getInstance(Locale("es", "MX")).apply {
        strength = Collator.PRIMARY
    }

    /**
     * Los hijos en un orden estable: nivel, grupo, nombre e id.
     *
     * No muta la lista que recibe.
     */
    fun ordenar(hijos: List<HijoDelPortal>): List<HijoDelPortal> = hijos.sortedWith { a, b ->
        val nivel = (ORDEN_NIVEL[a.nivel] ?: 99) - (ORDEN_NIVEL[b.nivel] ?: 99)
        if (nivel != 0) return@sortedWith nivel

        // Un hijo sin grupo asignado va después de los que sí lo tienen: es el
        // caso raro —recién inscrito, o cambiando de salón— y no debe abrir la
        // pantalla.
        val grupoA = a.grupoNombre ?: ""
        val grupoB = b.grupoNombre ?: ""
        if (grupoA.isEmpty() && grupoB.isNotEmpty()) return@sortedWith 1
        if (grupoB.isEmpty() && grupoA.isNotEmpty()) return@sortedWith -1
        val grupo = coteja.compare(grupoA, grupoB)
        if (grupo != 0) return@sortedWith grupo

        val nombre = coteja.compare(a.nombre, b.nombre)
        if (nombre != 0) return@sortedWith nombre

        a.id.compareTo(b.id)
    }

    /** Compara dos nombres de materia o de curso con el mismo criterio. */
    fun compararTextoEspanol(a: String, b: String): Int = coteja.compare(a, b)
}
