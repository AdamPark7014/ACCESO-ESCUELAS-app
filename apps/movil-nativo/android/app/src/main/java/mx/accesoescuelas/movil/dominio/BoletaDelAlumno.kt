package mx.accesoescuelas.movil.dominio

/**
 * «Mi boleta» del alumno con cuenta propia, en todos los niveles (decisión de Adam, tarjeta del 05-12-2026
 * 19:59 UTC). Espejo de `packages/dominio/src/boleta-alumno.ts` y de
 * `apps/web/app/boletas/_piezas/boleta-alumno-logica.ts`: la misma regla, la misma tabla de pruebas.
 *
 * La API es la autoridad de **qué** boleta recibe el alumno (la suya y solo si está publicada); esta regla solo
 * decide **cómo se le enseña**:
 *
 * | Nivel y grado                         | Versión     | Cómo se ve                                             |
 * |---------------------------------------|-------------|--------------------------------------------------------|
 * | Preescolar y primaria de 1.º a 3.º    | `VISUAL`    | Colores por materia, una carita por resultado, poco texto |
 * | Primaria de 4.º a 6.º                 | `CON_COLOR` | La calificación de cada materia con el color del resultado |
 * | Secundaria, preparatoria, universidad | `COMPLETA`  | Boleta con todos los renglones, como la de la web      |
 *
 * La escala es la de siempre (0 a 100, 60 aprobatoria: `Academico.APROBATORIA`). La carita y el color son una
 * **lectura** de esa cifra, no otra cifra.
 */
enum class PresentacionDeBoleta { VISUAL, CON_COLOR, COMPLETA }

enum class ResultadoDeMateria(val etiqueta: String) {
    EXCELENTE("Excelente"),
    MUY_BIEN("Muy bien"),
    BIEN("Bien"),
    A_REFORZAR("A reforzar"),
}

/** Una materia de la boleta, ya con su lectura. */
data class MateriaDeBoletaPropia(
    val cursoId: String,
    val nombre: String,
    val valor: Double,
    /** Lo que escribió el maestro; `null` si no escribió nada. */
    val comentario: String?,
) {
    val resultado: ResultadoDeMateria? get() = BoletaDelAlumno.resultado(valor)
}

/** Una boleta publicada del alumno, con lo que hace falta para elegir su versión. */
data class BoletaPropia(
    val id: String,
    val periodo: String,
    val ciclo: String,
    val publicadaEn: String?,
    val alumno: String,
    val nivel: String?,
    val grupo: String?,
    val gradoDelGrupo: Int?,
    val materias: List<MateriaDeBoletaPropia>,
) {
    /** La versión que le toca a quien trae esta boleta. */
    val presentacion: PresentacionDeBoleta
        get() = BoletaDelAlumno.presentacion(nivel, BoletaDelAlumno.gradoDeGrupo(gradoDelGrupo, grupo))
}

object BoletaDelAlumno {

    const val UMBRAL_EXCELENTE = 90.0
    const val UMBRAL_MUY_BIEN = 80.0

    /** Último grado de primaria que lleva la versión visual simple. */
    const val ULTIMO_GRADO_VISUAL = 3

    private val NIVELES = setOf("PREESCOLAR", "PRIMARIA", "SECUNDARIA", "PREPARATORIA", "UNIVERSIDAD")

    /** ¿Abre su propia boleta? Todo nivel que se conoce; uno que no, no (la pantalla no se la ofrece). */
    fun alumnoVeSuBoleta(nivel: String?): Boolean = nivel != null && nivel in NIVELES

    private val KINDER = Regex("""^k[ií]nder\s+(\d{1,2})\b""")
    private val CIFRA = Regex("""^(\d{1,2})\s*(?:o|º|°|er|ro|do|to|vo|no)?(?![a-z0-9])""")
    private val PALABRA = Regex("""^([a-záéíóú]+)\b""")
    private val ORDINALES = mapOf(
        "primero" to 1, "primer" to 1, "segundo" to 2, "tercero" to 3, "tercer" to 3,
        "cuarto" to 4, "quinto" to 5, "sexto" to 6,
    )

    /**
     * El grado de un grupo: `grado` si existe; si no (los grupos anteriores a la estructura del colegio), se lee
     * del nombre con las convenciones que ya tiene («1o Primaria A», «Kínder 2 A», «primero A», «1°A»).
     * Lo que no se puede leer es `null`: no se adivina.
     */
    fun gradoDeGrupo(grado: Int?, nombre: String?): Int? {
        if (grado != null && grado > 0) return grado
        val n = nombre?.trim()?.lowercase().orEmpty()
        if (n.isEmpty()) return null
        KINDER.find(n)?.let { return it.groupValues[1].toInt() }
        CIFRA.find(n)?.let { return it.groupValues[1].toInt() }
        return PALABRA.find(n)?.let { ORDINALES[it.groupValues[1]] }
    }

    /**
     * Qué versión le toca a un alumno. `grado` solo importa en primaria; sin él, la primaria recibe la del medio
     * (trae la cifra y el color: la entiende uno de primero y no estorba a uno de sexto). Un nivel que no se
     * conoce recibe la completa.
     */
    fun presentacion(nivel: String?, grado: Int?): PresentacionDeBoleta = when (nivel) {
        "PREESCOLAR" -> PresentacionDeBoleta.VISUAL
        "PRIMARIA" -> when {
            grado == null || grado < 1 -> PresentacionDeBoleta.CON_COLOR
            grado <= ULTIMO_GRADO_VISUAL -> PresentacionDeBoleta.VISUAL
            else -> PresentacionDeBoleta.CON_COLOR
        }
        else -> PresentacionDeBoleta.COMPLETA
    }

    /** La lectura de una calificación. `null` si no es un número dentro de la escala (no se pinta como nada). */
    fun resultado(valor: Double?): ResultadoDeMateria? {
        if (valor == null || valor.isNaN() || valor.isInfinite()) return null
        if (valor < 0.0 || valor > 100.0) return null
        return when {
            valor >= UMBRAL_EXCELENTE -> ResultadoDeMateria.EXCELENTE
            valor >= UMBRAL_MUY_BIEN -> ResultadoDeMateria.MUY_BIEN
            valor >= Academico.APROBATORIA -> ResultadoDeMateria.BIEN
            else -> ResultadoDeMateria.A_REFORZAR
        }
    }

    /** Las publicadas, la más nueva primero; las que no traen fecha, al final. */
    fun delMasNuevoAlMasViejo(boletas: List<BoletaPropia>): List<BoletaPropia> =
        boletas.sortedWith(
            compareByDescending<BoletaPropia> { it.publicadaEn.orEmpty() }.thenByDescending { it.periodo },
        )

    /** La boleta que se abre: la elegida si es suya; si no, la más nueva. */
    fun queSeAbre(boletas: List<BoletaPropia>, elegida: String?): BoletaPropia? {
        val ordenadas = delMasNuevoAlMasViejo(boletas)
        return ordenadas.firstOrNull { it.id == elegida } ?: ordenadas.firstOrNull()
    }

    /** El promedio de la boleta a un decimal, igual que la boleta completa; `null` sin materias. */
    fun promedio(b: BoletaPropia): Double? {
        val validas = b.materias.map { it.valor }.filter { !it.isNaN() && !it.isInfinite() }
        if (validas.isEmpty()) return null
        return Math.round(validas.average() * 10) / 10.0
    }

    /** Las materias en orden alfabético: no se pone arriba la más baja. */
    fun materiasOrdenadas(b: BoletaPropia): List<MateriaDeBoletaPropia> =
        b.materias
            .filter { !it.valor.isNaN() && !it.valor.isInfinite() }
            .sortedBy { it.nombre.lowercase() }

    /** La cifra como se lee en una boleta: entera si lo es, un decimal si no. */
    fun cifra(valor: Double): String =
        if (valor == Math.floor(valor)) valor.toLong().toString() else String.format(java.util.Locale.US, "%.1f", valor)

    /** El primer nombre, para saludar. */
    fun primerNombre(completo: String): String = completo.trim().split(Regex("""\s+""")).firstOrNull().orEmpty()

    /** Cómo lo lee un lector de pantalla: «Matemáticas: Excelente, 92». */
    fun frase(m: MateriaDeBoletaPropia): String =
        m.resultado?.let { "${m.nombre}: ${it.etiqueta}, ${cifra(m.valor)}" } ?: "${m.nombre}: ${cifra(m.valor)}"

    private fun sinAcentos(t: String): String =
        java.text.Normalizer.normalize(t, java.text.Normalizer.Form.NFD).replace(Regex("""\p{M}+"""), "").lowercase()

    /** Reglas en orden: la primera que casa gana (igual que `aspectoDeMateria` de la web). */
    private val TONOS: List<Pair<Regex, String>> = listOf(
        Regex("""educacion fisica|deporte|atletismo|gimnasia|futbol|natacion""") to "dinero",
        Regex("""ingles|english|frances|aleman|idioma|lengua extranjera""") to "avisos",
        Regex("""matem|aritmet|algebra|calculo|geometr|estadistica""") to "aula",
        Regex("""espanol|lengua|lectura|escritura|comunicacion|literatura|redaccion|lenguaje""") to "familias",
        Regex("""ciencia|biolog|fisica|quimica|natural|naturaleza|exploracion|ambiente|laboratorio""") to "asistencia",
        Regex("""historia|geograf|civica|etica|ciudadan|sociales|entidad|filosofia|derecho""") to "conducta",
        Regex("""musica|canto|\bcoro\b|ritmo""") to "horario",
        Regex("""\barte|dibujo|plastica|artistica|danza|teatro|pintura""") to "calendario",
        Regex("""computacion|tecnolog|informatica|robotica|programacion|digital""") to "panel",
        Regex("""desarrollo personal|socioemocional|convivencia|valores|tutoria|vida saludable|personal y social""") to "ajustes",
    )

    /** Los tonos que se reparten, por el nombre, a una materia que ninguna regla reconoce. */
    private val TONOS_DE_REPUESTO = listOf("aula", "horario", "alumnos", "asistencia", "familias", "conducta", "avisos")

    /**
     * El color de una materia, como la clave de módulo del sistema de diseño (`packages/diseno/src/modulos.ts`):
     * la misma que le toca en la web. Una que ninguna regla reconoce recibe un tono que sale de su nombre
     * (siempre el mismo para la misma materia).
     */
    fun tonoDeMateria(nombre: String): String {
        val limpio = sinAcentos(nombre)
        TONOS.firstOrNull { it.first.containsMatchIn(limpio) }?.let { return it.second }
        var suma = 0L
        for (c in limpio) suma = (suma * 31 + c.code) and 0xFFFFFFFFL
        return TONOS_DE_REPUESTO[(suma % TONOS_DE_REPUESTO.size).toInt()]
    }

    /** La inicial que va en el cuadro de color de una materia. */
    fun inicialDeMateria(nombre: String): String = nombre.trim().firstOrNull { it.isLetter() }?.uppercaseChar()?.toString() ?: "•"
}

