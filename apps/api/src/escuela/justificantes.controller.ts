import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { ListarJustificantesDto, RegistrarJustificanteDto } from './justificantes.dto';
import { JustificantesService } from './justificantes.service';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { AMBITO_DE_CAPACIDAD } from '@escuela/dominio';

/**
 * Justificantes: la ausencia que la familia ya avisó, y que por tanto no debe
 * volver a preguntarse.
 *
 * Quién puede, y por qué el TUTOR está en la lista:
 *
 * La ventanilla (RECEPCIÓN, DIRECCIÓN, ADMIN) siempre — recibe la llamada y
 * el papel del médico. Pero el tutor también, desde el portal, y esa es la
 * decisión que hay que argumentar: el caso masivo no es la incapacidad de
 * tres semanas, es «hoy no va, amaneció con fiebre», a las siete de la
 * mañana. Si eso exige una llamada telefónica, la mitad no se avisan y la
 * plataforma manda avisos que la familia ya sabía — que es la forma en que
 * una escuela aprende a ignorar las notificaciones.
 *
 * La llave viene acotada en el servicio: solo sus hijos, cinco días como
 * máximo, un solo día hacia atrás, y nunca puede borrar un justificante que
 * puso el colegio. Todo, registro y borrado, va a bitácora.
 *
 * El DOCENTE no está: puede ver a quién le falta en su aula por el resumen de
 * inasistencia, pero justificar una falta es un acto administrativo con
 * consecuencias en el expediente y en la boleta.
 */
@ApiTags('escuela')
@ApiBearerAuth('jwt')
@Ambito(...AMBITO_DE_CAPACIDAD.puedeVerJustificantes)
@Controller('tenants/:tenantId/justificantes')
export class JustificantesController {
  constructor(private readonly justificantes: JustificantesService) {}

  @Roles('ADMIN', 'DIRECTOR', 'RECEPCION', 'TUTOR', 'SUPER_ADMIN')
  @Auditar('justificante.registrar')
  @Ambito('disciplina')
  @Post()
  @ApiOperation({ summary: 'Registra una ausencia avisada y apaga el aviso de esos días' })
  registrar(
    @Param('tenantId') tenantId: string,
    @Body() body: RegistrarJustificanteDto,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.justificantes.registrar(tenantId, quien, body);
  }

  // Recepción registra justificantes sin ver el padrón (04-12-2026): nombre y grupo, nada más.
  @Roles('ADMIN', 'DIRECTOR', 'RECEPCION', 'SUPER_ADMIN')
  @Ambito('disciplina')
  @Get('alumnos')
  @ApiOperation({ summary: 'Busca alumnos inscritos por nombre o grupo (mínimo 2 letras, 15 resultados) para justificar una falta.' })
  buscarAlumnos(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Query('q') q?: string,
  ) {
    return this.justificantes.buscarAlumnos(tenantId, q, quien);
  }

  // DOCENTE no lista el plantel: el resumen de inasistencia del aula basta.
  @Roles('ADMIN', 'DIRECTOR', 'RECEPCION', 'TUTOR', 'SUPER_ADMIN')
  @Get()
  @ApiOperation({
    summary: 'Justificantes que cubren un rango. Un tutor solo ve los de sus hijos.',
  })
  listar(
    @Param('tenantId') tenantId: string,
    @Query() q: ListarJustificantesDto,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.justificantes.listar(tenantId, quien, q);
  }

  /**
   * Quitarlo tiene consecuencias: el alumno vuelve a ser avisable esos días y
   * la falta reaparece en el expediente. Por eso se audita con el mismo peso
   * que el alta.
   */
  @Roles('ADMIN', 'DIRECTOR', 'RECEPCION', 'TUTOR', 'SUPER_ADMIN')
  @Auditar('justificante.quitar')
  @Ambito('disciplina')
  @Delete(':id')
  @ApiOperation({ summary: 'Quita un justificante' })
  quitar(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.justificantes.quitar(tenantId, quien, id);
  }
}
