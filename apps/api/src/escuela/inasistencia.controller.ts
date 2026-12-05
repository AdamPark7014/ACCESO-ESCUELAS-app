import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import {
  CandadosInasistenciaDto,
  DetectarInasistenciaDto,
  ResumenInasistenciaQueryDto,
  SembrarCalendarioDto,
} from './inasistencia.dto';
import { InasistenciaService } from './inasistencia.service';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { AMBITO_DE_CAPACIDAD } from '@escuela/dominio';

/**
 * La alerta de inasistencia, publicada.
 *
 * Está partida en tres verbos a propósito:
 *
 *  - `GET /inasistencia` **previsualiza**: calcula exactamente lo que se
 *    mandaría y no manda nada. Es la única forma de que alguien pueda mirar
 *    la lista antes de que doscientas familias la reciban.
 *  - `POST /inasistencia/ejecutar` **encola**. Escribe en `Notificacion` con
 *    estado PENDIENTE y S1-AVISOS entrega. Auditado.
 *  - `GET /inasistencia/resumen` es la pantalla de dirección: cuántas
 *    ausencias, a cuántas familias se avisó, y **por qué no se avisó al
 *    resto**. Sin ese «por qué», un candado que salta y un sistema caído se
 *    ven exactamente igual.
 *
 * Un TUTOR no ve resumen ni previsualización (PII de otras familias); sí el
 * calendario de días no laborables, que no lleva nombres de alumnos.
 */
@ApiTags('escuela')
@ApiBearerAuth('jwt')
@Ambito('disciplina')
@Controller('tenants/:tenantId/inasistencia')
export class InasistenciaController {
  constructor(private readonly inasistencia: InasistenciaService) {}

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito('gobierno')
  @Get('candados')
  @ApiOperation({
    summary: 'Puertas ignoradas persistidas para el candado de inasistencia',
  })
  candados(@Param('tenantId') tenantId: string) {
    return this.inasistencia.leerCandados(tenantId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('inasistencia.candados.guardar')
  @Ambito('gobierno')
  @Put('candados')
  @ApiOperation({
    summary: 'Fija las puertas ignoradas del plantel (cron y detección las leen solas)',
  })
  guardarCandados(@Param('tenantId') tenantId: string, @Body() body: CandadosInasistenciaDto) {
    return this.inasistencia.guardarCandados(tenantId, body.puertasIgnoradas);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Get()
  @ApiOperation({
    summary: 'Previsualiza las ausencias de un día sin encolar ningún aviso',
  })
  async detectar(
    @Param('tenantId') tenantId: string,
    @Query() q: DetectarInasistenciaDto,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.inasistencia.detectar(
      tenantId,
      q,
      await this.inasistencia.dondeDeDireccion(tenantId, quien),
    );
  }

  // RECEPCION: caseta. DOCENTE: solo sus grupos vía DocentesService en el
  // servicio (no el plantel entero — PII de otras familias).
  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'RECEPCION', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerInasistencia)
  @Get('resumen')
  @ApiOperation({
    summary: 'Cuántas ausencias hubo, a cuántas familias se avisó y por qué no al resto',
  })
  resumen(
    @Param('tenantId') tenantId: string,
    @Query() q: ResumenInasistenciaQueryDto,
    @Usuario() quien: UsuarioActual,
  ) {
    const { mios, ...opciones } = q;
    return this.inasistencia.resumen(tenantId, opciones, quien, { soloMios: mios === true });
  }

  /**
   * Encolar de verdad. Solo dirección, y auditado: es el botón que le habla a
   * las familias. El trabajo programado hace lo mismo cada diez minutos
   * cuando `INASISTENCIA_AUTOMATICA=true`; esta ruta existe para el día en
   * que hubo que revisar antes de soltarlo, y para reejecutar un día pasado.
   */
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('inasistencia.ejecutar')
  @Ambito('gobierno')
  @Post('ejecutar')
  @ApiOperation({ summary: 'Detecta y deja los avisos en la cola en estado PENDIENTE' })
  ejecutar(
    @Param('tenantId') tenantId: string,
    @Body() body: DetectarInasistenciaDto,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.inasistencia.ejecutar(tenantId, body, quien);
  }

  // El alumno también: su calendario marca los días sin clases (antes 403, 04-12-2026).
  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'RECEPCION', 'TUTOR', 'ALUMNO', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerInasistencia)
  @Get('calendario')
  @ApiOperation({ summary: 'Días no laborables cargados: festivos, consejos y vacaciones' })
  calendario(
    @Param('tenantId') tenantId: string,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    return this.inasistencia.listarCalendario(tenantId, { desde, hasta });
  }

  /**
   * Siembra el ciclo 2026-2027. Idempotente y no pisa lo que ya está: si
   * dirección corrigió una fecha estimada, la corrección sobrevive a una
   * resiembra.
   */
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('inasistencia.calendario.sembrar')
  @Ambito('gobierno')
  @Post('calendario/sembrar')
  @ApiOperation({ summary: 'Carga el calendario oficial del ciclo 2026-2027' })
  sembrar(@Param('tenantId') tenantId: string, @Body() body: SembrarCalendarioDto) {
    return this.inasistencia.sembrarCalendario(tenantId, body);
  }
}
