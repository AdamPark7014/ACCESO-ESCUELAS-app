package mx.accesoescuelas.movil.dominio

import java.time.Instant

/**
 * Las tareas que están por vencer, **de cada hijo**.
 *
 * Traducción de `apps/web/app/familia/_piezas/tareas.ts`, con sus mismas
 * decisiones caso por caso (las 32 pruebas de `tareas.spec.ts`).
 *
 * `GET /cursos` ya viene filtrado a los grupos de los hijos del tutor, pero
 * devuelve el curso entero con TODAS sus tareas, incluidas las de agosto. Un
 * papá no quiere el temario: quiere saber qué hay que entregar esta semana.
 *
 * ── Por qué el recorte es por hijo y no por familia ──
 *
 * Antes la web devolvía una lista plana con las cinco más urgentes de TODA la
 * familia. Con un hijo funciona. Con tres —y uno en secundaria, con seis
 * materias que ponen tarea cada semana— el mayor se come la lista entera y los
 * otros dos desaparecen de la pantalla sin que nada lo diga. El papá no ve una
 * lista incompleta: ve una lista donde su hija de primaria no tiene nada que
 * entregar, que es una afirmación falsa que el portal nunca hizo en voz alta.
 *
 * El corte es por hijo y lo que no cabe **se cuenta** («y 4 más»): un recorte
 * silencioso vuelve a ser el mismo fallo.
 *
 * ── El tercer valor de «entregada» ──
 *
 * `entregada` es `Boolean?` y el `null` no es un descuido. No sale de
 * `tarea._count.entregas`, que es el número de entregas del GRUPO —confundirlo
 * sería decirle a una familia que su hijo entregó cuando entregaron sus
 * compañeros—. Sale de abrir el curso (`GET /cursos/:id`), y `null` significa
 * **«no lo sé»**: ese curso no se abrió, porque abrirlos todos se come el
 * presupuesto de peticiones. Un `false` de más es una madre regañando a un niño
 * que sí entregó.
 */

/** Una tarea tal como viene dentro de un curso. */
data class TareaDeCurso(
    val id: String,
    val titulo: String,
    /** `null` = sin fecha de entrega; no se cuela como si venciera hoy. */
    val venceEn: String?,
)

/** `GET /cursos` visto por el portal: lo justo para repartir las tareas. */
data class CursoConTareas(
    val id: String,
    val nombre: String,
    val grupoId: String,
    val grupoNombre: String?,
    val tareas: List<TareaDeCurso>,
)

data class TareaProxima(
    val id: String,
    val titulo: String,
    val curso: String,
    /** Para poder pedir el detalle del curso y saber si la entregó. */
    val cursoId: String,
    /** De qué hijo es. Con dos hijos en distintos grupos, sin esto no se entiende. */
    val hijo: String,
    /** `null` si la tarea es de un grupo que no es de ninguno de sus hijos. */
    val hijoId: String?,
    val venceEn: String,
    /**
     * `true` entregada, `false` pendiente, **`null` no se sabe**. El tercer
     * valor no es un descuido: ver la cabecera.
     */
    val entregada: Boolean?,
)

/** Lo que se sabe de las entregas tras abrir unos cuantos cursos. */
data class EntregasSabidas(
    /** Cursos que sí se abrieron. Fuera de aquí no se afirma nada. */
    val cursosConsultados: Set<String>,
    /** Claves «alumnoId:tareaId». Mismo formato que el digest semanal. */
    val entregadas: Set<String>,
) {
    companion object {
        /** Nada consultado: todo queda en «no lo sé». */
        val NADA = EntregasSabidas(emptySet(), emptySet())
    }
}

/** Lo que hay que entregar, agrupado por hijo y ya recortado. */
data class TareasDelHijo(
    /** `null` en el grupo residual de las tareas sin hijo identificado. */
    val hijoId: String?,
    val hijo: String,
    /** Las que caben en pantalla, de la más urgente a la menos. */
    val visibles: List<TareaProxima>,
    /** Cuántas quedaron fuera del recorte. Cero = se enseñan todas. */
    val ocultas: Int,
    /** Las que de verdad tiene por delante, quepan o no. */
    val total: Int,
    /** Cuántas de las visibles constan como no entregadas. Nunca cuenta los «no lo sé». */
    val pendientes: Int,
)

object Tareas {

    /** Tres semanas. Un papá quiere ver lo que viene, no el temario del año. */
    const val DIAS_DE_VENTANA = 21

    /** Cuántas caben en la tarjeta de un hijo sin empujar al siguiente fuera. */
    const val VISIBLES_POR_HIJO = 4

    private const val MS_DIA = 86_400_000L

    /** La clave con la que la tarea residual se agrupa. No es un id válido. */
    private const val SIN_HIJO = " sin-hijo"

    /**
     * Todas las tareas de la ventana, ordenadas por fecha, **una fila por hijo**.
     *
     * Una tarea de un grupo con dos hermanos matriculados sale dos veces, una en
     * el renglón de cada uno. Eso parecería un duplicado y es al revés: Ana
     * puede haber entregado y Luis no, y una sola fila obliga a elegir a cuál de
     * los dos mentirle.
     *
     * Sin límite a propósito. El recorte lo decide [porHijo], que es quien sabe
     * cuántas caben en la pantalla de cada uno.
     */
    fun proximas(
        cursos: List<CursoConTareas>,
        hijos: List<HijoDelPortal>,
        ahora: Instant,
        dias: Int = DIAS_DE_VENTANA,
        entregas: EntregasSabidas? = null,
    ): List<TareaProxima> {
        val hijosDeGrupo = LinkedHashMap<String, MutableList<HijoDelPortal>>()
        for (h in hijos) {
            val g = h.grupoId ?: continue
            hijosDeGrupo.getOrPut(g) { mutableListOf() }.add(h)
        }

        val desde = ahora.toEpochMilli()
        val hasta = desde + dias * MS_DIA

        return cursos
            .flatMap { curso ->
                val suyas = curso.tareas.filter { t ->
                    val cuando = t.venceEn?.let { RelojEscolar.instante(it)?.toEpochMilli() }
                    cuando != null && cuando >= desde && cuando <= hasta
                }
                if (suyas.isEmpty()) return@flatMap emptyList<TareaProxima>()

                // Sin ningún hijo en ese grupo se nombra el grupo y no se
                // inventa un niño. No debería pasar —el servidor recorta a los
                // grupos de sus hijos— pero un alumno recién cambiado de salón
                // lo produce.
                val destinatarios: List<Pair<String?, String>> =
                    hijosDeGrupo[curso.grupoId]?.map { it.id to it.nombre }
                        ?: listOf(null to (curso.grupoNombre ?: "tu hijo"))

                suyas.flatMap { t ->
                    destinatarios.map { (hijoId, nombre) ->
                        TareaProxima(
                            id = t.id,
                            titulo = t.titulo,
                            curso = curso.nombre,
                            cursoId = curso.id,
                            hijo = nombre,
                            hijoId = hijoId,
                            venceEn = t.venceEn!!,
                            entregada = estadoDeEntrega(entregas, curso.id, hijoId, t.id),
                        )
                    }
                }
            }
            .sortedBy { it.venceEn }
    }

    /** `null` = ese curso no se abrió; no se afirma nada sobre él. */
    private fun estadoDeEntrega(
        entregas: EntregasSabidas?,
        cursoId: String,
        alumnoId: String?,
        tareaId: String,
    ): Boolean? {
        if (entregas == null || alumnoId == null) return null
        if (cursoId !in entregas.cursosConsultados) return null
        return "$alumnoId:$tareaId" in entregas.entregadas
    }

    /**
     * Las tareas por hijo, en el orden en que vienen los hijos.
     *
     * El orden de los grupos es el de `hijos` —que la pantalla ya ordenó de
     * forma estable— y no el de la tarea más urgente: un papá que abre el portal
     * dos días seguidos no debería encontrarse a sus hijos cambiados de sitio
     * porque el de en medio tenga un examen antes.
     *
     * Los hijos sin nada que entregar **sí aparecen**, con la lista vacía. Es
     * información: «Sofía no tiene nada esta semana» es lo que el papá vino a
     * saber, y esconder al hijo sin tareas es exactamente cómo se degradaba
     * antes.
     */
    fun porHijo(
        cursos: List<CursoConTareas>,
        hijos: List<HijoDelPortal>,
        ahora: Instant,
        limite: Int = VISIBLES_POR_HIJO,
        dias: Int = DIAS_DE_VENTANA,
        entregas: EntregasSabidas? = null,
    ): List<TareasDelHijo> {
        val todas = proximas(cursos, hijos, ahora, dias, entregas)

        // LinkedHashMap: el orden de inserción es el de los hijos, y el renglón
        // residual —el de las tareas sin hijo— queda al final porque se inserta
        // al recorrer las tareas.
        val grupos = LinkedHashMap<String, MutableList<TareaProxima>>()
        for (h in hijos) grupos[h.id] = mutableListOf()
        for (t in todas) grupos.getOrPut(t.hijoId ?: SIN_HIJO) { mutableListOf() }.add(t)

        val nombreDe = hijos.associate { it.id to it.nombre }

        return grupos.map { (clave, lista) ->
            val visibles = lista.take(limite)
            TareasDelHijo(
                hijoId = if (clave == SIN_HIJO) null else clave,
                hijo = nombreDe[clave] ?: lista.firstOrNull()?.hijo ?: "tu hijo",
                visibles = visibles,
                ocultas = maxOf(0, lista.size - visibles.size),
                total = lista.size,
                pendientes = visibles.count { it.entregada == false },
            )
        }
    }

    /**
     * Los cursos cuyas tareas conviene abrir para saber si las entregó, en orden
     * de urgencia y sin repetir.
     *
     * La ventana es más corta que la de la lista a propósito: la lista enseña
     * tres semanas porque un papá quiere ver lo que viene, pero «¿la entregó?»
     * solo importa de lo que vence ya. Recortar aquí es lo que hace que el tope
     * de cursos alcance con tres hijos en vez de gastarse en un trabajo de
     * dentro de quince días.
     */
    fun cursosPorConsultar(
        tareas: List<TareaProxima>,
        ahora: Instant,
        dias: Int = 7,
    ): List<String> {
        val hasta = ahora.toEpochMilli() + dias * MS_DIA
        val vistos = LinkedHashSet<String>()
        for (t in tareas) {
            val cuando = RelojEscolar.instante(t.venceEn)?.toEpochMilli() ?: continue
            if (cuando > hasta) break // vienen ordenadas por fecha
            vistos.add(t.cursoId)
        }
        return vistos.toList()
    }
}
