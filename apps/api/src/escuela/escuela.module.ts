import { Module } from '@nestjs/common';
import { HikvisionModule } from '../hikvision/hikvision.module';
import { AlumnosService } from './alumnos.service';
import { AsistenciaService } from './asistencia.service';
import { AsistenciaSinkModule } from './asistencia-sink.module';
// T1-DOCENTE — pase de lista a mano: el segundo (y único otro) escritor de
// AsistenciaMarcaje, con origen MANUAL, autor y motivo.
import { AsistenciaManualController } from './asistencia-manual.controller';
import { AsistenciaManualService } from './asistencia-manual.service';
import { AulaController } from './aula.controller';
import { CalificacionesController } from './calificaciones.controller';
import { CalificacionesService } from './calificaciones.service';
import { CobranzaService } from './cobranza.service';
import { CobroColegioService } from './cobro-colegio.service';
import { ProgramasController, ProgramasService } from './programas.controller';
import { CitasService } from './universidad/citas.service';
import { InscripcionUniversidadService } from './universidad/inscripcion.service';
import { OfertaService } from './universidad/oferta.service';
import { PlanesEstudioService } from './universidad/planes.service';
import {
  CitasController,
  MiInscripcionController,
  OfertaController,
  PlanesEstudioController,
} from './universidad/universidad.controller';
import { EstructuraController } from './estructura.controller';
import { EstructuraService } from './estructura.service';
import { ColegiaturasController } from './colegiaturas.controller';
import { ColegiaturasService } from './colegiaturas.service';
import { PlanCobroService } from './plan-cobro.service';
import { ConsentimientoService } from './consentimiento.service';
import { EnrolamientoService } from './enrolamiento.service';
import { RetiroHctService } from './retiro-hct.service';
import { EscuelaController } from './escuela.controller';
// T1-EXPEDIENTE — el expediente del alumno en una sola respuesta.
import { ExpedienteController } from './expediente.controller';
import { ExpedienteService } from './expediente.service';
import { FichaMedicaController } from './ficha-medica.controller';
import { FichaMedicaService } from './ficha-medica.service';
import { IncidenciasController } from './incidencias.controller';
import { IncidenciasService } from './incidencias.service';
import { HorarioController } from './horario.controller';
import { HorarioService } from './horario.service';
import { ClaseService } from './clase.service';
import { FamiliasController } from './familias.controller';
import { FamiliasService } from './familias.service';
import { EventosRetencionService } from './eventos-retencion.service';
// B1-JORNADA — JornadaService lo provee AsistenciaSinkModule (@Global).
import { JornadaController } from './jornada.controller';
import { LmsService } from './lms.service';
import { MarcaController } from './marca.controller';
import { MarcaService } from './marca.service';
// B1-NAVEGACION — el menú resuelto por el servidor, desde la matriz compartida.
import { NavegacionController } from './navegacion.controller';
import { NavegacionService } from './navegacion.service';
// ORQUESTACION — reglas de acceso del plantel y alertas de puerta. El
// OrquestacionService lo provee AsistenciaSinkModule (@Global).
import { AlertasAccesoService } from './orquestacion/alertas-acceso.service';
import {
  AlertasAccesoController,
  ReglasAccesoController,
} from './orquestacion/orquestacion.controller';
import { ReglasAccesoService } from './orquestacion/reglas-acceso.service';
import { NivelesService } from './niveles.service';
import { PagosController } from './pagos.controller';
import { PagosWebhookController } from './pagos-webhook.controller';
import { PagosService } from './pagos.service';
import { PortalFamiliaController } from './portal-familia.controller';
import { PortalFamiliaService } from './portal-familia.service';
import { PrivacidadController } from './privacidad.controller';
import { PrivacidadService } from './privacidad.service';
import { ResumenController } from './resumen.controller';
import { ResumenService } from './resumen.service';
// S2-INASISTENCIA
import { InasistenciaController } from './inasistencia.controller';
import { InasistenciaService } from './inasistencia.service';
import { JustificantesController } from './justificantes.controller';
import { JustificantesService } from './justificantes.service';
import { DigestSemanalService } from './digest-semanal.service';
import { FaltaAClaseService } from './falta-a-clase.service';
import { ResumenDiarioService } from './resumen-diario.service';
import { AcumuladoService } from './acumulado.service';
// S1-AVISOS — cola de avisos: despachador, preferencia de canal y correo.
import { DespachadorAvisosService } from './avisos/despachador.service';
import { PreferenciasAvisoService } from './avisos/preferencias.service';
import { CorreoEnviador } from './mensajeria/correo';
import { NotificacionesController } from './notificaciones.controller';
// S3-ACADEMICO — periodos del ciclo, catálogo de materias y docentes n-a-n.
import { DocentesController } from './docentes.controller';
import { DocentesService } from './docentes.service';
import { MateriasController } from './materias.controller';
import { MateriasService } from './materias.service';
import { PeriodosController } from './periodos.controller';
import { PeriodosService } from './periodos.service';
import { CuentaAlumnoController, MiAulaController } from './cuenta-alumno.controller';
import { CuentaAlumnoService } from './cuenta-alumno.service';
import { AlcancesController } from './alcances.controller';
import { AlcancesService } from './alcances.service';
import { EntregasController } from './entregas.controller';
import { EntregasService } from './entregas.service';
import { PuedeEnviarGuard } from './puede-enviar.guard';
import { LoQueSigueService } from './lo-que-sigue.service';
import { LibroController } from './libro.controller';
import { LibroService } from './libro.service';
import { CuestionariosController } from './cuestionarios.controller';
import { CuestionariosService } from './cuestionarios.service';
import { BancosPreguntasController } from './bancos-preguntas.controller';
import { BancosPreguntasService } from './bancos-preguntas.service';
import { AlmacenArchivosService } from './archivos/almacen';
import { AntivirusService } from './archivos/antivirus';
import { AvisosAcademicosService } from './avisos/avisos-academicos.service';
// TANDA 2 y 3 — constructor de curso por unidades e IA honesta en tareas.
import { UnidadesController } from './unidades.controller';
import { UnidadesService } from './unidades.service';
import { AutoriaController } from './autoria.controller';
import { AutoriaService } from './autoria.service';
// COMUNICADOS — comunicados con «Enterado», mensajes directos maestro-familia y conversaciones reportadas.
import { ComunicadosController } from './comunicacion/comunicados.controller';
import { ComunicadosService } from './comunicacion/comunicados.service';
import { ConversacionesController } from './comunicacion/conversaciones.controller';
import { ConversacionesService } from './comunicacion/conversaciones.service';
import { ConversacionesReportadasController } from './comunicacion/conversaciones-reportadas.controller';
import { RevisionConversacionesService } from './comunicacion/revision-conversaciones.service';
import { VinculosMensajeriaService } from './comunicacion/vinculos.service';

@Module({
  imports: [HikvisionModule, AsistenciaSinkModule],
  controllers: [
    EscuelaController,
    ColegiaturasController,
    ProgramasController,
    // Bloque 5: universidad (oferta, planes, citas e inscripción en línea).
    OfertaController,
    PlanesEstudioController,
    CitasController,
    MiInscripcionController,
    EstructuraController,
    AulaController,
    PortalFamiliaController,
    PagosController,
    PagosWebhookController,
    CalificacionesController,
    FamiliasController,
    MarcaController,
    ResumenController,
    PrivacidadController,
    JornadaController, // B1-JORNADA
    NotificacionesController, // S1-AVISOS
    PeriodosController, // S3-ACADEMICO
    MateriasController, // S3-ACADEMICO
    DocentesController, // S3-ACADEMICO
    InasistenciaController, // S2-INASISTENCIA
    JustificantesController, // S2-INASISTENCIA
    ExpedienteController, // T1-EXPEDIENTE
    FichaMedicaController,
    IncidenciasController,
    HorarioController,
    AsistenciaManualController, // T1-DOCENTE
    NavegacionController, // B1-NAVEGACION
    ReglasAccesoController, // ORQUESTACION
    AlertasAccesoController, // ORQUESTACION
    CuentaAlumnoController, // CUENTAS-F1
    MiAulaController, // CUENTAS-F1
    AlcancesController, // CUENTAS-F1
    EntregasController, // ENTREGAS-F2
    LibroController, // LIBRO
    CuestionariosController, // CUESTIONARIOS
    BancosPreguntasController, // EXAMENES
    ComunicadosController, // COMUNICADOS
    ConversacionesController, // COMUNICADOS
    ConversacionesReportadasController, // COMUNICADOS
    UnidadesController, // TANDA-2
    AutoriaController, // TANDA-3
  ],
  providers: [
    AlumnosService,
    AsistenciaService,
    CalificacionesService,
    CobranzaService,
    ColegiaturasService,
    PlanCobroService,
    CobroColegioService,
    ProgramasService,
    OfertaService,
    PlanesEstudioService,
    CitasService,
    InscripcionUniversidadService,
    EstructuraService,
    ConsentimientoService,
    EnrolamientoService,
    RetiroHctService, // crítica 7: baja y revocación salen de Hik-Connect
    FamiliasService,
    EventosRetencionService,
    LmsService,
    MarcaService,
    NivelesService,
    PortalFamiliaService,
    PagosService,
    ResumenService,
    PrivacidadService,
    CorreoEnviador, // S1-AVISOS
    PreferenciasAvisoService, // S1-AVISOS
    DespachadorAvisosService, // S1-AVISOS
    AvisosAcademicosService, // A-01: tarea, calificación, boleta y mensaje del maestro
    PeriodosService, // S3-ACADEMICO
    MateriasService, // S3-ACADEMICO
    DocentesService, // S3-ACADEMICO
    InasistenciaService, // S2-INASISTENCIA
    JustificantesService, // S2-INASISTENCIA
    AcumuladoService, // acumulado del portal del tutor
    DigestSemanalService, // digest Bergman/Chan (flag DIGEST_SEMANAL_ACTIVO)
    FaltaAClaseService, // Tanda 1: «entró pero no está en clase» (flag FALTA_A_CLASE_ACTIVO)
    ResumenDiarioService, // Tanda 1: resumen de las 7 pm (flag RESUMEN_DIARIO_ACTIVO)
    ExpedienteService, // T1-EXPEDIENTE
    FichaMedicaService,
    IncidenciasService,
    HorarioService,
    ClaseService,
    AsistenciaManualService, // T1-DOCENTE
    CuentaAlumnoService, // CUENTAS-F1
    AlcancesService, // CUENTAS-F1
    EntregasService, // ENTREGAS-F2
    PuedeEnviarGuard, // ENTREGAS-F2
    LoQueSigueService, // LO-QUE-SIGUE
    LibroService, // LIBRO
    CuestionariosService, // CUESTIONARIOS
    BancosPreguntasService, // EXAMENES
    AlmacenArchivosService, // ENTREGAS-F2
    AntivirusService, // ENTREGAS-F2
    NavegacionService, // B1-NAVEGACION
    ReglasAccesoService, // ORQUESTACION
    AlertasAccesoService, // ORQUESTACION
    VinculosMensajeriaService, // COMUNICADOS
    ComunicadosService, // COMUNICADOS
    ConversacionesService, // COMUNICADOS
    RevisionConversacionesService, // COMUNICADOS
    UnidadesService, // TANDA-2
    AutoriaService, // TANDA-3
  ],
})
export class EscuelaModule {}
