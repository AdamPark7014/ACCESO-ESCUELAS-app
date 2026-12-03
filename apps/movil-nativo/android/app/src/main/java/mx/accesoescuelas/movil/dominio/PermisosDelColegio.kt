package mx.accesoescuelas.movil.dominio

/**
 * Los permisos que la familia le da al colegio.
 *
 * Espejo de `apps/web/app/familia/_piezas/consentimientos.tsx`, en la lengua en
 * la que se habla de los hijos: «entrar con la cara», no `FACIAL_BIOMETRICO`.
 *
 * ── Dos precisiones que la pantalla no puede saltarse ──
 *
 * 1. `GET /familia/consentimientos` devuelve SOLO los que firmó **este** tutor.
 *    Si el permiso lo dio la madre, el padre ve la casilla vacía. Por eso el
 *    texto dice «no lo has autorizado **tú**» y nunca «no está autorizado»:
 *    afirmar lo segundo sería mentir con los datos a la vista.
 * 2. Hay tutores con `puedeConsentir: false` —la abuela que recoge, el tío
 *    autorizado—. La API les responde 403 al intentar firmar. Aquí se les
 *    explica antes, no se les deja pulsar un botón que va a rebotar.
 *
 * ── Con tres hijos son quince filas ──
 *
 * Cinco propósitos por hijo. En un teléfono eso no se apila: la pantalla los
 * agrupa por hijo y los deja plegados, y por eso [PermisosDelHijo] cuenta
 * cuántos están firmados — es lo que se lee sin abrir.
 */

/** `GET /familia/consentimientos`. */
data class ConsentimientoDelPortal(
    val id: String,
    val alumnoId: String,
    /** `FACIAL_BIOMETRICO`, `IMAGEN_ALUMNO`, `COMUNICACIONES`, `LMS`, `ANALITICA`, `DATOS_SALUD`. */
    val proposito: String,
    /** `OTORGADO` o `REVOCADO`. */
    val estado: String,
    val otorgadoEn: String?,
    /** La versión del aviso a la que quedó amarrada la firma (ADR-0005). */
    val avisoVersion: String?,
)

/** Un permiso del catálogo, con lo que hay que leer antes de firmarlo. */
data class Proposito(
    val id: String,
    val titulo: String,
    val para: String,
    /** El matiz que hace falta antes de firmar. Solo donde de verdad lo hay. */
    val letraChica: String? = null,
    /** Firmarlo abre un diálogo de confirmación. Solo el biométrico de un menor. */
    val pideConfirmacion: Boolean = false,
)

data class FilaDePermiso(
    val proposito: Proposito,
    /** El consentimiento vigente de ESTE tutor, o `null`. */
    val otorgado: ConsentimientoDelPortal?,
)

data class PermisosDelHijo(
    val hijoId: String,
    val hijo: String,
    val grupo: String?,
    val nivel: String,
    val puedeConsentir: Boolean,
    val parentesco: String?,
    val filas: List<FilaDePermiso>,
) {
    /** Cuántos ha firmado este tutor. Es el resumen que se lee sin abrir. */
    val firmados: Int get() = filas.count { it.otorgado != null }
}

object Permisos {

    /**
     * El orden importa: primero el que tiene consecuencias de verdad. El resto
     * son comodidades.
     */
    val CATALOGO: List<Proposito> = listOf(
        Proposito(
            id = "FACIAL_BIOMETRICO",
            titulo = "Entrar con la cara",
            para = "Para que pase el torniquete mirando a la cámara, sin sacar credencial.",
            letraChica = "Su cara se da de alta en el equipo del fabricante del torniquete, " +
                "que es donde vive. En este portal no se guarda ninguna foto suya ni ninguna " +
                "medida de su cara: solo la fecha en que se dio de alta. Se vuelve a hacer " +
                "cada ciclo escolar, porque la cara de un niño cambia y el lector deja de " +
                "reconocerla.",
            // El biométrico de un menor no se firma de un clic distraído.
            pideConfirmacion = true,
        ),
        Proposito(
            id = "COMUNICACIONES",
            titulo = "Avisos de entrada y salida",
            para = "Para avisarte en cuanto entra o sale, y cuando hay una tarea o un pago.",
        ),
        Proposito(
            id = "LMS",
            titulo = "Aula digital",
            para = "Para que use la plataforma de tareas, materiales y calificaciones del colegio.",
        ),
        Proposito(
            id = "DATOS_SALUD",
            titulo = "Ficha médica",
            para = "Para que la dirección pueda capturar y actualizar sus alergias, medicamentos y contactos de emergencia.",
            letraChica = "Tú puedes llenar la ficha tú mismo sin esto. La ven la dirección, sus maestros " +
                "(sin seguro ni médico) y tu familia, y cada consulta queda registrada.",
        ),
        Proposito(
            id = "IMAGEN_ALUMNO",
            titulo = "Fotos y video de actividades",
            para = "Para el festival, el periódico mural y las publicaciones del colegio.",
            letraChica = "Esto es aparte de lo del torniquete. Puedes decir que sí a entrar " +
                "con la cara y que no a que salga en las fotos del festival, o al revés.",
        ),
        Proposito(
            id = "ANALITICA",
            titulo = "Estadísticas del plantel",
            para = "Para los informes de puntualidad y asistencia que revisa la dirección.",
            letraChica = "Son cifras del grupo entero. Su nombre no aparece en esos informes.",
        ),
    )

    /**
     * Las filas de cada hijo, en el orden del catálogo.
     *
     * Solo cuenta como firmado el que está `OTORGADO`: un revocado se enseña
     * como si no estuviera, que es lo que es.
     */
    fun porHijo(
        hijos: List<HijoDelPortal>,
        consentimientos: List<ConsentimientoDelPortal>,
    ): List<PermisosDelHijo> = hijos.map { h ->
        PermisosDelHijo(
            hijoId = h.id,
            hijo = h.nombre,
            grupo = h.grupoNombre,
            nivel = h.nivel,
            puedeConsentir = h.puedeConsentir,
            parentesco = h.parentesco,
            filas = CATALOGO.map { p ->
                FilaDePermiso(
                    proposito = p,
                    otorgado = consentimientos.firstOrNull {
                        it.alumnoId == h.id && it.proposito == p.id && it.estado == "OTORGADO"
                    },
                )
            },
        )
    }

    /** La versión del aviso a la que quedó amarrada alguna firma, si la hay. */
    fun versionDelAviso(consentimientos: List<ConsentimientoDelPortal>): String? =
        consentimientos.firstNotNullOfOrNull { it.avisoVersion }
}
