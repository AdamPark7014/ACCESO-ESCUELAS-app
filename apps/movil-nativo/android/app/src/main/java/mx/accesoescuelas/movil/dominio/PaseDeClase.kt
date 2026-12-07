package mx.accesoescuelas.movil.dominio

/**
 * El pase por clase del maestro con «pase en un toque» (Tanda 1, boceto aprobado
 * por Adam el 07-12-2026: `docs/bocetos/tanda1-pase-y-avisos.png`).
 *
 * Espejo de `apps/web/app/horario/_piezas/pase-con-puerta.ts`: mismas reglas y
 * mismos textos. La puerta solo sugiere; nada se guarda hasta que el maestro
 * toca «Guardar pase». Es distinto del pase del día por torniquete
 * (`PaseDeLista.kt`): este es por materia (`/cursos/:id/pase/:fecha`).
 */

enum class EstadoClase(val corto: String, val legible: String) {
    PRESENTE("P", "Presente"),
    RETARDO("R", "Retardo"),
    FALTA("F", "Falta"),
    JUSTIFICADA("J", "Justificada"),
    ;

    companion object {
        fun de(s: String?): EstadoClase? = entries.firstOrNull { it.name == s }

        /** Los que se tocan en la fila, como en el boceto. Una justificada guardada se respeta, pero se pone en la web. */
        val EN_LA_FILA = listOf(PRESENTE, RETARDO, FALTA)
    }
}

/** Lo que dijo el torniquete de un alumno hoy (`dominio/puerta-y-clase.ts` de la API). */
enum class EstadoEnPuerta {
    DENTRO, SALIO, SIN_ENTRADA, INCIERTO;

    companion object {
        fun de(s: String?): EstadoEnPuerta? = entries.firstOrNull { it.name == s }
    }
}

data class AlumnoDelPaseDeClase(
    val id: String,
    val nombre: String,
    /** Lo ya guardado; `null` = este pase no se ha tomado para él. */
    val estado: EstadoClase?,
    val puerta: EstadoEnPuerta? = null,
    val horaEntrada: String? = null,
    val horaSalida: String? = null,
    /** Lo que propone la puerta (solo PRESENTE o FALTA); nunca se guarda solo. */
    val sugerido: EstadoClase? = null,
)

data class PaseDeClase(
    val cursoId: String,
    val curso: String,
    val fecha: String,
    val enHorario: Boolean,
    val tomado: Boolean,
    /** Solo hoy y si alguien del grupo pasó el torniquete. Sin puerta, la pantalla no sugiere nada. */
    val conPuerta: Boolean,
    val alumnos: List<AlumnoDelPaseDeClase>,
)

data class ResumenDePuerta(val dentro: Int, val sinEntrada: Int, val salio: Int, val inciertos: Int)

data class SeccionDelPase(val titulo: String?, val alumnos: List<AlumnoDelPaseDeClase>)

object PaseConPuerta {
    /** Todos arrancan presentes; lo ya guardado se respeta. */
    fun marcasIniciales(alumnos: List<AlumnoDelPaseDeClase>): Map<String, EstadoClase?> =
        alumnos.associate { it.id to (it.estado ?: EstadoClase.PRESENTE) }

    fun resumen(alumnos: List<AlumnoDelPaseDeClase>): ResumenDePuerta = ResumenDePuerta(
        dentro = alumnos.count { it.puerta == EstadoEnPuerta.DENTRO },
        sinEntrada = alumnos.count { it.puerta == EstadoEnPuerta.SIN_ENTRADA },
        salio = alumnos.count { it.puerta == EstadoEnPuerta.SALIO },
        inciertos = alumnos.count { it.puerta == EstadoEnPuerta.INCIERTO },
    )

    private fun peso(p: EstadoEnPuerta): Int = when (p) {
        EstadoEnPuerta.SIN_ENTRADA -> 0
        EstadoEnPuerta.SALIO -> 1
        EstadoEnPuerta.INCIERTO -> 2
        EstadoEnPuerta.DENTRO -> 3
    }

    /** Quienes el maestro debe mirar (todo lo que no es «dentro»): sin entrada primero, luego quien salió. */
    fun porRevisar(alumnos: List<AlumnoDelPaseDeClase>): Pair<List<AlumnoDelPaseDeClase>, List<AlumnoDelPaseDeClase>> {
        val revisa = alumnos.filter { it.puerta != null && it.puerta != EstadoEnPuerta.DENTRO }.sortedBy { peso(it.puerta!!) }
        return revisa to alumnos.filter { it.puerta == EstadoEnPuerta.DENTRO }
    }

    /** Con puerta: «Revisa estos N» arriba y «Dentro del plantel · N» abajo. Sin puerta, una sola lista sin título. */
    fun secciones(pase: PaseDeClase): List<SeccionDelPase> {
        if (!pase.conPuerta) return listOf(SeccionDelPase(null, pase.alumnos)).filter { it.alumnos.isNotEmpty() }
        val (revisa, dentro) = porRevisar(pase.alumnos)
        val sinPuerta = pase.alumnos.filter { it.puerta == null }
        return listOf(
            SeccionDelPase(if (revisa.isEmpty()) null else if (revisa.size == 1) "Revisa a 1" else "Revisa estos ${revisa.size}", revisa),
            SeccionDelPase(if (dentro.isEmpty()) null else "Dentro del plantel · ${dentro.size}", dentro),
            SeccionDelPase(null, sinPuerta),
        ).filter { it.alumnos.isNotEmpty() }
    }

    /**
     * «Todos presentes menos N»: dentro → presente, sin entrada → falta, y quien salió
     * (o no se sabe) queda sin marcar para que decida el maestro. Lo ya guardado no se pisa.
     */
    fun aplicarPuerta(alumnos: List<AlumnoDelPaseDeClase>, marcas: Map<String, EstadoClase?>): Map<String, EstadoClase?> {
        val out = marcas.toMutableMap()
        for (a in alumnos) {
            if (a.estado != null) continue
            if (a.sugerido != null) out[a.id] = a.sugerido
            else if (a.puerta == EstadoEnPuerta.SALIO || a.puerta == EstadoEnPuerta.INCIERTO) out[a.id] = null
        }
        return out
    }

    /** Cuántos quedan sin decidir; «Guardar pase» espera a que sean 0. */
    fun sinDecidir(alumnos: List<AlumnoDelPaseDeClase>, marcas: Map<String, EstadoClase?>): Int =
        alumnos.count { marcas[it.id] == null }

    /** Texto bajo el nombre: «entró 7:18», «sin entrada hoy», «salió 9:40 · decide tú». */
    fun detalle(a: AlumnoDelPaseDeClase): String? = when (a.puerta) {
        EstadoEnPuerta.DENTRO -> a.horaEntrada?.let { "entró ${sinCero(it)}" } ?: "dentro del plantel"
        EstadoEnPuerta.SIN_ENTRADA -> "sin entrada hoy"
        EstadoEnPuerta.SALIO -> a.horaSalida?.let { "salió ${sinCero(it)} · decide tú" } ?: "salió · decide tú"
        EstadoEnPuerta.INCIERTO -> "la puerta no lo deja claro · decide tú"
        null -> null
    }

    /** El botón dice cuántos quedan en falta. */
    fun textoBoton(r: ResumenDePuerta): String =
        if (r.sinEntrada == 0) "Todos presentes" else "Todos presentes menos ${r.sinEntrada}"

    /** La ayuda bajo el botón, con las mismas palabras que la web. */
    fun ayuda(r: ResumenDePuerta): String =
        (if (r.sinEntrada > 0) "Marca falta a quienes no pasaron la puerta. Puedes cambiar a cualquiera antes de guardar."
        else "Puedes cambiar a cualquiera antes de guardar.") +
            if (r.salio + r.inciertos > 0) " Quien salió queda sin marcar: decides tú." else ""

    /** «Falta decidir N» mientras alguien esté sin marcar; si no, «Guardar pase». */
    fun textoGuardar(faltan: Int, guardando: Boolean): String = when {
        guardando -> "Guardando…"
        faltan > 0 -> "Falta decidir $faltan"
        else -> "Guardar pase"
    }

    /** «2 faltas · 1 retardo». */
    fun cuenta(marcas: Collection<EstadoClase?>): String {
        val f = marcas.count { it == EstadoClase.FALTA }
        val r = marcas.count { it == EstadoClase.RETARDO }
        return "$f ${if (f == 1) "falta" else "faltas"} · $r ${if (r == 1) "retardo" else "retardos"}"
    }

    /** El aviso tras guardar, como en la web. */
    fun avisoGuardado(guardado: List<AlumnoDelPaseDeClase>): String {
        val faltas = guardado.count { it.estado == EstadoClase.FALTA }
        return if (faltas == 0) "Pase guardado: todos presentes." else "Pase guardado: $faltas ${if (faltas == 1) "falta" else "faltas"}."
    }

    /** Lo que va al `PUT`: un estado por alumno (nadie sin decidir llega aquí). */
    fun marcasParaGuardar(alumnos: List<AlumnoDelPaseDeClase>, marcas: Map<String, EstadoClase?>): List<Pair<String, EstadoClase>> =
        alumnos.map { it.id to (marcas[it.id] ?: EstadoClase.PRESENTE) }

    /** Iniciales del avatar: «Diego Ramírez» → «DR». */
    fun iniciales(nombre: String): String =
        nombre.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }.take(2).joinToString("") { it.first().uppercase() }

    /** «07:18» → «7:18», como en el boceto. */
    private fun sinCero(hora: String): String = Regex("^0(\\d):").replace(hora) { "${it.groupValues[1]}:" }
}
