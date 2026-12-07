package mx.accesoescuelas.movil.datos

import mx.accesoescuelas.movil.dominio.AvisoDelPortal
import mx.accesoescuelas.movil.dominio.BoletaPropia
import mx.accesoescuelas.movil.dominio.MateriaDeBoletaPropia
import mx.accesoescuelas.movil.dominio.CalificacionNueva
import mx.accesoescuelas.movil.dominio.ClasesDelAlumno
import mx.accesoescuelas.movil.dominio.EstadoDeTarea
import mx.accesoescuelas.movil.dominio.GrupoTarea
import mx.accesoescuelas.movil.dominio.MateriaConNotas
import mx.accesoescuelas.movil.dominio.MisCalificaciones
import mx.accesoescuelas.movil.dominio.PromedioMateria
import mx.accesoescuelas.movil.dominio.TareaConNota
import mx.accesoescuelas.movil.dominio.TareaQueSigue

private fun ItemSigueDto.aDominio() = TareaQueSigue(
    tareaId = tareaId,
    titulo = titulo,
    curso = curso,
    venceEn = venceEn,
    grupo = runCatching { GrupoTarea.valueOf(grupo) }.getOrDefault(GrupoTarea.SIN_FECHA),
    seAcepta = seAcepta,
    aceptaHasta = aceptaHasta,
    devuelta = devuelta,
    tipoEntrega = tipoEntrega,
    enPapel = tipoEntrega == "PAPEL",
    esCuestionario = cuestionario != null,
    minutosCuestionario = cuestionario?.minutos,
    intentosUsados = intentosUsados,
    restantes = restantes,
    observacion = observacion,
    cursoId = cursoId,
)

/** Mismo orden que la web: lo atrasado que se acepta, hoy, pronto, sin fecha y, al final, lo cerrado. */
fun LoQueSigueDto.aDominio(promedios: PromediosDto?) = ClasesDelAlumno(
    pendientes = (vencidas.filter { it.seAcepta } + hoy + pronto + sinFecha + vencidas.filter { !it.seAcepta })
        .map { it.aDominio() },
    recientes = recientes.map { CalificacionNueva(it.tareaId, it.titulo, it.curso, it.calificacion, it.observacion) },
    periodo = promedios?.periodo?.nombre,
    promedios = promedios?.cursos.orEmpty().map { PromedioMateria(it.curso, it.total) },
)

fun CalificacionesDto.aDominio() = MisCalificaciones(
    periodo = periodo?.nombre,
    materias = cursos.map { c ->
        MateriaConNotas(
            cursoId = c.cursoId,
            curso = c.curso,
            total = c.total,
            tareas = c.tareas.map { t ->
                TareaConNota(
                    tareaId = t.tareaId,
                    titulo = t.titulo,
                    categoria = t.categoria,
                    venceEn = t.venceEn,
                    puntos = t.puntos,
                    estado = EstadoDeTarea.de(t.estado),
                    calificacion = t.calificacion,
                    observacion = t.observacion,
                )
            },
        )
    },
)

fun AvisoDelAlumnoDto.aDominio() = AvisoDelPortal(
    id = id,
    tipo = tipo,
    titulo = titulo,
    cuerpo = cuerpo,
    canal = canal,
    alumnoId = null,
    leidaEn = leidaEn,
    creadoEn = creadoEn,
    destinoTipo = destino?.tipo,
    destinoId = destino?.comunicadoId ?: destino?.conversacionId,
)

/** El periodo que se le dice al alumno es el del catálogo, y si no hay, la cadena con la que se capturó. */
fun BoletaPropiaDto.aDominio() = BoletaPropia(
    id = id,
    periodo = periodoEval?.nombre?.takeIf { it.isNotBlank() } ?: periodo,
    ciclo = ciclo?.nombre.orEmpty(),
    publicadaEn = publicadaEn,
    alumno = alumno?.persona?.nombre.orEmpty(),
    nivel = alumno?.nivel,
    grupo = alumno?.grupo?.nombre,
    gradoDelGrupo = alumno?.grupo?.grado,
    materias = snapshot.map { MateriaDeBoletaPropia(it.cursoId, it.cursoNombre, it.valor, it.comentario?.trim()?.takeIf { c -> c.isNotEmpty() }) },
)
