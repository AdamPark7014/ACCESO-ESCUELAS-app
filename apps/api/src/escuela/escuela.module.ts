import { Module } from '@nestjs/common';
import { HikvisionModule } from '../hikvision/hikvision.module';
import { AlumnosService } from './alumnos.service';
import { AsistenciaService } from './asistencia.service';
import { AsistenciaSinkModule } from './asistencia-sink.module';
// T1-DOCENTE — pase de lista a mano: el segundo (y único otro) escritor de
// AsistenciaMarcaje, con origen MANUAL, autor y motivo.
import { AsistenciaManualController } from './asistencia-manual.controller';
import { AsistenciaManualService } from './asistencia-manual.service';
import { CobranzaService } from './cobranza.service';
import { CobroColegioService } from './cobro-colegio.service';
import { ProgramasController, ProgramasService } from './programas.controller';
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
import { FamiliasController } from './familias.controller';
import { FamiliasService } from './familias.service';
import { EventosRetencionService } from './eventos-retencion.service';
// B1-JORNADA — JornadaService lo provee AsistenciaSinkModule (@Global).
import { JornadaController } from './jornada.controller';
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
import { ResumenDiarioService } from './resumen-diario.service';
import { AcumuladoService } from './acumulado.service';
// S1-AVISOS — cola de avisos: despachador, preferencia de canal y correo.
import { DespachadorAvisosService } from './avisos/despachador.service';
import { DispositivosService } from './avisos/dispositivos.service';
import { PushEnviador } from './mensajeria/push';
import { PreferenciasAvisoService } from './avisos/preferencias.service';
import { CorreoEnviador } from './mensajeria/correo';
import { NotificacionesController } from './notificaciones.controller';
// S3-ACADEMICO — periodos del ciclo, catálogo de materias y docentes n-a-n.
import { DocentesController } from './docentes.controller';
import { DocentesService } from './docentes.service';
import { AlcancesController } from './alcances.controller';
import { AlcancesService } from './alcances.service';
import { AlmacenArchivosService } from './archivos/almacen';
import { AntivirusService } from './archivos/antivirus';
import { VerificadorArchivosService } from './archivos/verificar';
// TANDA 2 y 3 — constructor de curso por unidades e IA honesta en tareas.
// COMUNICADOS — comunicados con «Enterado», mensajes directos maestro-familia y conversaciones reportadas.

@Module({
  imports: [HikvisionModule, AsistenciaSinkModule],
  controllers: [
    EscuelaController,
    ColegiaturasController,
    ProgramasController,
    // Bloque 5: universidad (oferta, planes, citas e inscripción en línea).
    EstructuraController,
    PortalFamiliaController,
    PagosController,
    PagosWebhookController,
    FamiliasController,
    MarcaController,
    ResumenController,
    PrivacidadController,
    JornadaController, // B1-JORNADA
    AsistenciaManualController, // T1-DOCENTE: pase de lista a mano
    NotificacionesController, // S1-AVISOS
    DocentesController, // S3-ACADEMICO
    InasistenciaController, // S2-INASISTENCIA
    JustificantesController, // S2-INASISTENCIA
    ExpedienteController, // T1-EXPEDIENTE
    NavegacionController, // B1-NAVEGACION
    ReglasAccesoController, // ORQUESTACION
    AlertasAccesoController, // ORQUESTACION
    AlcancesController, // CUENTAS-F1
  ],
  providers: [
    AlumnosService,
    AsistenciaService,
    CobranzaService,
    ColegiaturasService,
    PlanCobroService,
    CobroColegioService,
    ProgramasService,
    EstructuraService,
    ConsentimientoService,
    EnrolamientoService,
    RetiroHctService, // crítica 7: baja y revocación salen de Hik-Connect
    FamiliasService,
    EventosRetencionService,
    MarcaService,
    NivelesService,
    PortalFamiliaService,
    PagosService,
    ResumenService,
    PrivacidadService,
    CorreoEnviador, // S1-AVISOS
    PreferenciasAvisoService, // S1-AVISOS
    PushEnviador, // notificación al celular (Firebase y Apple)
    DispositivosService,
    DespachadorAvisosService, // S1-AVISOS
    DocentesService, // S3-ACADEMICO
    AsistenciaManualService, // T1-DOCENTE
    InasistenciaService, // S2-INASISTENCIA
    JustificantesService, // S2-INASISTENCIA
    AcumuladoService, // acumulado del portal del tutor
    ResumenDiarioService, // Tanda 1: resumen de las 7 pm (flag RESUMEN_DIARIO_ACTIVO)
    ExpedienteService, // T1-EXPEDIENTE
    AlcancesService, // CUENTAS-F1
    AlmacenArchivosService, // ENTREGAS-F2
    AntivirusService,
    VerificadorArchivosService, // justificantes con archivo
    NavegacionService, // B1-NAVEGACION
    ReglasAccesoService, // ORQUESTACION
    AlertasAccesoService, // ORQUESTACION
  ],
})
export class EscuelaModule {}
