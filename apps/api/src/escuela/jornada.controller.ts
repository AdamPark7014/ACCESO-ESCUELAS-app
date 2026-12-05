import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { alcanceParaListar, exigirGrupoEnAlcance, negarFueraDeAlcance } from './alcance-direccion';
import {
  ActualizarJornadaDto,
  DeshacerReclasificacionDto,
  ReclasificarDto,
} from './dto/jornada.dto';
import { NIVELES } from './jornada.dominio';
import { JornadaService } from './jornada.service';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { AMBITOS, AMBITO_DE_CAPACIDAD } from '@escuela/dominio';

/**
 * La jornada del plantel, publicada.
 *
 * Existe por un motivo concreto: hasta hoy la pantalla de asistencia
 * calculaba el retardo en el navegador contra una hora límite que el usuario
 * podía mover, y lo confesaba en pantalla. La política de puntualidad de un
 * colegio no puede vivir en el cliente. Con esto la hora sale del servidor,
 * por nivel, y cada marcaje ya trae su veredicto.
 *
 * Lectura abierta a todo el plantel, TUTOR incluido: la hora de entrada de
 * su hijo es justo lo que un papá necesita saber, y no hay nada personal en
 * ella. Escritura solo ADMIN/DIRECTOR y auditada — mover la hora límite
 * cambia el boletín de puntualidad de todo un nivel.
 */
@ApiTags('escuela')
@ApiBearerAuth('jwt')
@Ambito('gobierno')
@Controller('tenants/:tenantId/jornada')
export class JornadaController {
  constructor(
    private readonly jornada: JornadaService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Una dirección con nivel o carrera (decisión a, 05-12-2026) mueve la hora de SU nivel, no la de otro; una de
   * carrera no mueve la de todo el nivel universitario. Reclasificar marcajes es de todo el plantel: solo quien
   * ve todo el plantel. Sin nivel ni carrera: el 403 que dice a quién pedirlo.
   */
  private async exigirTodoElPlantel(tenantId: string, quien: UsuarioActual) {
    const alcance = await alcanceParaListar(this.prisma, tenantId, quien);
    if (alcance.tipo !== 'TODO') negarFueraDeAlcance(alcance);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'OPERADOR', 'RECEPCION', 'TUTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITOS)
  @Get()
  @ApiOperation({
    summary: 'Horario de entrada por nivel, en la zona horaria del plantel',
  })
  leer(@Param('tenantId') tenantId: string) {
    return this.jornada.leer(tenantId);
  }

  // Resumen del plantel entero: caseta y dirección, no aula.
  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerResumenJornada)
  @Get('resumen')
  @ApiOperation({
    summary: 'Entradas puntuales, retardos y salidas de un día, ya clasificados',
  })
  resumen(@Param('tenantId') tenantId: string, @Query('fecha') fecha?: string) {
    return this.jornada.resumenDelDia(tenantId, fecha);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('jornada.actualizar')
  @Patch(':nivel')
  @ApiOperation({ summary: 'Cambia la hora de entrada de un nivel' })
  async actualizar(
    @Param('tenantId') tenantId: string,
    @Param('nivel') nivel: string,
    @Body() body: ActualizarJornadaDto,
    @Usuario() quien: UsuarioActual,
  ) {
    const nivelOk = this.nivelValido(nivel);
    const alcance = await alcanceParaListar(this.prisma, tenantId, quien);
    if (alcance.tipo !== 'TODO') exigirGrupoEnAlcance(alcance, { nivel: nivelOk, programaId: null });
    return this.jornada.actualizar(tenantId, nivelOk, body);
  }

  /**
   * Aplicar la jornada a marcajes ya guardados. Explícito y acotado por
   * fechas a propósito: reclasificar de golpe el histórico cambia el boletín
   * de puntualidad de un plantel entero, y eso se pide, se ve y se deshace.
   * Nunca es un efecto secundario de arrancar el servidor.
   */
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('jornada.reclasificar')
  @Post('reclasificar')
  @ApiOperation({ summary: 'Clasifica marcajes de un rango con la jornada de hoy' })
  async reclasificar(
    @Param('tenantId') tenantId: string,
    @Body() body: ReclasificarDto,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.exigirTodoElPlantel(tenantId, quien);
    return this.jornada.reclasificar(tenantId, body);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('jornada.reclasificar-deshacer')
  @Post('reclasificar/deshacer')
  @ApiOperation({ summary: 'Devuelve un rango a «sin clasificar»' })
  async deshacer(
    @Param('tenantId') tenantId: string,
    @Body() body: DeshacerReclasificacionDto,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.exigirTodoElPlantel(tenantId, quien);
    return this.jornada.limpiar(tenantId, body);
  }

  /** El nivel viaja en la ruta, así que no lo cubre el ValidationPipe. */
  private nivelValido(nivel: string) {
    const encontrado = NIVELES.find((n) => n === nivel);
    if (!encontrado) {
      throw new BadRequestException({
        error: 'NIVEL_DESCONOCIDO',
        message: `Nivel no reconocido. Los válidos son: ${NIVELES.join(', ')}.`,
      });
    }
    return encontrado;
  }
}
