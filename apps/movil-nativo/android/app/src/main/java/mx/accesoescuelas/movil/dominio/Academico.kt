package mx.accesoescuelas.movil.dominio

/**
 * Las calificaciones del hijo, dichas de forma que signifiquen algo.
 *
 * Traducción de `apps/web/app/familia/_piezas/academico.ts`.
 *
 * ── El defecto que esto cierra ──
 *
 * La portada decía «Promedio 82». Un entero, sin materias, sin periodo y sin
 * decir de dónde salía.
 *
 * ── La regla que no se negocia ──
 *
 * **Todo promedio que se enseñe al lado de las faltas se acota al mismo
 * tramo.** `Calificacion` guarda todos los periodos y todos los ciclos, y
 * promediarlos enteros produce exactamente el mensaje que ya salió una vez:
 * «3 faltas este bimestre; promedio 82», con el 82 calculado sobre la vida
 * escolar completa. Son dos ventanas distintas pegadas y el papá no tiene cómo
 * notarlo. Por eso [Academico.promedioDelTramo] **exige** la clave del periodo y
 * devuelve `null` cuando no la hay, en vez de caer en «promedia lo que sea».
 */

/** `GET /alumnos/:id/calificaciones`. Trae TODOS los periodos y ciclos. */
data class CalificacionDelHijo(
    val cursoId: String,
    val cursoNombre: String?,
    /** La cadena del `PeriodoEvaluacion.nombre` con la que se capturó. */
    val periodo: String,
    val valor: Double,
    val comentario: String?,
)

/** Una materia con lo que lleva el hijo en el periodo que se está mirando. */
data class MateriaDelHijo(
    val cursoId: String,
    val materia: String,
    val valor: Double,
    /** Lo que escribió el maestro. Cadena vacía = no escribió nada. */
    val comentario: String,
    val aprobada: Boolean,
)

/** Una fila congelada del `snapshot` de una boleta. */
data class FilaDeBoleta(
    val cursoId: String,
    val cursoNombre: String,
    val valor: Double,
    val comentario: String?,
)

/**
 * Una boleta publicada.
 *
 * `promedio` NO está guardado en ninguna columna: el servidor lo deriva del
 * `snapshot` en cada lectura, para que no pueda quedarse viejo si alguien
 * recaptura. Y `periodo` es la cadena del tramo: el promedio de esta boleta es
 * el de ESE periodo, no el de la vida escolar.
 */
data class BoletaDelPortal(
    val id: String,
    val alumnoId: String,
    val periodo: String,
    val periodoEvalNombre: String?,
    val cicloId: String,
    val cicloNombre: String?,
    val publicadaEn: String?,
    val promedio: Double?,
    val materias: Int,
    val snapshot: List<FilaDeBoleta>,
)

/** Una boleta lista para pintar. */
data class BoletaDelHijoVista(
    val id: String,
    val alumnoId: String,
    val periodo: String,
    val ciclo: String,
    val cicloId: String,
    val publicadaEn: String?,
    val promedio: Double?,
    val materias: Int,
    /** Las filas congeladas, de la más baja a la más alta. */
    val desglose: List<MateriaDelHijo>,
)

/** Un periodo del ciclo con lo que el alumno lleva en él. */
data class PeriodoDelCiclo(
    val nombre: String,
    /** `null` = todavía no le han capturado ninguna calificación en ese tramo. */
    val promedio: Double?,
    val peso: Double,
    val cerrado: Boolean,
)

/** `GET /ciclos/:c/alumnos/:a/promedios`. */
data class PromediosDelCiclo(
    val alumnoId: String,
    val cicloId: String,
    val periodos: List<PeriodoDelCiclo>,
    /** `null` = el servidor no dijo nada de la ponderación. */
    val ponderacionCuadra: Boolean?,
    /** La media **pesada** por el peso de cada periodo, no la de los promedios. */
    val finalValor: Double?,
)

/** Cómo se le cuenta al papá el promedio del ciclo entero. */
data class CierreDelCiclo(
    val periodos: List<PeriodoDelCiclo>,
    val final: Double?,
    /**
     * Por qué no hay final, dicho para una madre y no para un administrador.
     * `null` cuando sí lo hay.
     */
    val porQueNoHayFinal: String?,
)

object Academico {

    /** Debajo de esto la boleta lo marca como materia a recuperar. */
    const val APROBATORIA = 60.0

    /**
     * Las materias del tramo, de la más baja a la más alta.
     *
     * De peor a mejor y no alfabético: lo que un papá abre esto a buscar es qué
     * materia lleva mal, y ponerla la séptima de la lista es esconderla. Con
     * empate manda el nombre, para que el orden no baile entre dos visitas.
     *
     * Sin `clave` se devuelve la lista vacía: es preferible que la pantalla diga
     * «todavía no hay nada de este periodo» a que mezcle el bimestre de ahora
     * con el de hace dos años.
     */
    fun materiasDelTramo(
        calificaciones: List<CalificacionDelHijo>,
        clave: String?,
    ): List<MateriaDelHijo> {
        if (clave == null) return emptyList()
        return calificaciones
            .filter { it.periodo == clave }
            .map {
                MateriaDelHijo(
                    cursoId = it.cursoId,
                    materia = it.cursoNombre ?: "Materia",
                    valor = it.valor,
                    comentario = it.comentario.orEmpty(),
                    aprobada = it.valor >= APROBATORIA,
                )
            }
            .sortedWith(porNotaYNombre)
    }

    /**
     * El promedio de UN tramo, o `null`.
     *
     * `null` significa dos cosas distintas y las dos se dicen igual en pantalla
     * —«todavía no hay calificaciones»—: que no se sabe de qué periodo hablamos,
     * o que en ese periodo aún no le han capturado ninguna. Las dos son «no hay
     * número», y ninguna de las dos autoriza a enseñar el promedio de otra cosa.
     */
    fun promedioDelTramo(
        calificaciones: List<CalificacionDelHijo>,
        clave: String?,
    ): Double? {
        val materias = materiasDelTramo(calificaciones, clave)
        if (materias.isEmpty()) return null
        return materias.sumOf { it.valor } / materias.size
    }

    /** Qué periodos hay en lo capturado, en el orden en que se guardaron. */
    fun periodosCapturados(calificaciones: List<CalificacionDelHijo>): List<String> =
        calificaciones.map { it.periodo }.distinct()

    /**
     * Las boletas de un hijo, de la más reciente a la más vieja.
     *
     * `GET /boletas` le devuelve al TUTOR **solo las publicadas** y las de todos
     * sus hijos de una vez, así que la portada las pide una sola vez y aquí se
     * reparten. Eso es lo que sustituye a la petición de calificaciones por hijo
     * que la portada web hace: una llamada en lugar de tres.
     */
    fun boletasDelHijo(
        boletas: List<BoletaDelPortal>,
        alumnoId: String,
    ): List<BoletaDelHijoVista> = boletas
        .filter { it.alumnoId == alumnoId }
        .map { b ->
            BoletaDelHijoVista(
                id = b.id,
                alumnoId = b.alumnoId,
                periodo = b.periodoEvalNombre ?: b.periodo,
                ciclo = b.cicloNombre.orEmpty(),
                cicloId = b.cicloId,
                publicadaEn = b.publicadaEn,
                promedio = b.promedio,
                materias = b.materias,
                desglose = b.snapshot
                    .map {
                        MateriaDelHijo(
                            cursoId = it.cursoId,
                            materia = it.cursoNombre,
                            valor = it.valor,
                            comentario = it.comentario.orEmpty(),
                            aprobada = it.valor >= APROBATORIA,
                        )
                    }
                    .sortedWith(porNotaYNombre),
            )
        }
        .sortedByDescending { it.publicadaEn.orEmpty() }

    /**
     * Un `cicloId` sacado de una boleta publicada de ese hijo.
     *
     * La otra puerta —además del cargo— por la que un tutor puede enterarse de
     * qué ciclo es el suyo sin poder pedir `GET /ciclos`, que le está vedado.
     */
    fun cicloDeBoleta(boletas: List<BoletaDelPortal>, alumnoId: String): String? =
        boletasDelHijo(boletas, alumnoId).firstOrNull()?.cicloId

    /**
     * El cierre del ciclo, traducido.
     *
     * El servidor se niega a dar un final cuando los pesos de los periodos no
     * suman 1 —es correcto: una media ponderada con pesos que suman 0,8 no
     * significa nada— y lo explica con «Los pesos del ciclo suman 0.8». Eso es
     * cierto y no es para el papá: la frase menciona una decisión de
     * configuración del colegio que él no puede tocar ni entender. Aquí se
     * cambia por lo único que necesita saber, que es que todavía no hay
     * calificación final y que no es culpa suya ni de su hijo.
     */
    fun cierreDelCiclo(p: PromediosDelCiclo?): CierreDelCiclo? {
        if (p == null) return null

        val conNota = p.periodos.count { it.promedio != null }
        val final = p.finalValor

        val porQue = when {
            final != null -> null
            conNota == 0 -> "Todavía no le han puesto calificaciones en este ciclo."
            p.ponderacionCuadra == false ->
                // Nada de «los pesos suman 0.8»: eso es un ajuste del colegio.
                "La calificación final del ciclo todavía no se puede calcular. El colegio " +
                    "tiene que terminar de configurar cuánto vale cada periodo; pregúntalo en " +
                    "la dirección si te hace falta."
            else -> "La calificación final sale cuando terminen todos los periodos del ciclo."
        }

        return CierreDelCiclo(periodos = p.periodos, final = final, porQueNoHayFinal = porQue)
    }

    /** De peor a mejor; con empate, el nombre en español. */
    private val porNotaYNombre = Comparator<MateriaDelHijo> { a, b ->
        val nota = a.valor.compareTo(b.valor)
        if (nota != 0) nota else OrdenDeHijos.compararTextoEspanol(a.materia, b.materia)
    }
}
