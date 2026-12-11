import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { AprobarJustificanteDto, ListarJustificantesDto, RegistrarJustificanteDto } from './justificantes.dto';
import { MAX_BYTES_ARCHIVO } from './dominio/intento';
import type { ArchivoSubido } from './archivos/verificar';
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
 * **Un justificante vale solo cuando prefectura o control escolar lo aprueba** (decisión de
 * Adam, 05-12-2026): nace por revisar, y hasta entonces ni justifica la falta ni apaga el aviso
 * «no llegó». Puede llevar un comprobante opcional (nota del médico), cifrado, que ven la familia
 * y quien revisa.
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

  /** Aprobar: desde aquí vale. Solo prefectura y control escolar (administración y dirección no). */
  @Roles('PREFECTO', 'CONTROL_ESCOLAR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeAprobarJustificantes)
  @Auditar('justificante.aprobar')
  @Post(':id/aprobar')
  @ApiOperation({ summary: 'Aprueba el justificante: justifica la falta y descarta los avisos «no llegó» que no salieron' })
  aprobar(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() quien: UsuarioActual,
    @Body() body?: AprobarJustificanteDto,
  ) {
    return this.justificantes.aprobar(tenantId, quien, id, body?.comprobanteVersion);
  }

  @Roles('PREFECTO', 'CONTROL_ESCOLAR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeAprobarJustificantes)
  @Auditar('justificante.rechazar')
  @Post(':id/rechazar')
  @ApiOperation({ summary: 'Rechaza el justificante; el motivo es obligatorio y la familia lo lee' })
  rechazar(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { motivo?: unknown },
  ) {
    return this.justificantes.rechazar(tenantId, quien, id, body?.motivo);
  }

  /** Comprobante opcional: lo sube quien registró el justificante (la familia) o la ventanilla. */
  @Roles('ADMIN', 'DIRECTOR', 'RECEPCION', 'TUTOR', 'SUPER_ADMIN')
  @Ambito('disciplina')
  @Auditar('justificante.comprobante.subir')
  @Post(':id/comprobante')
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: MAX_BYTES_ARCHIVO, files: 1 } }))
  @ApiOperation({ summary: 'Adjunta el comprobante (PDF o imagen): mismo filtro y cifrado que las entregas' })
  subirComprobante(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() quien: UsuarioActual,
    @UploadedFile() archivo: ArchivoSubido | undefined,
  ) {
    return this.justificantes.subirComprobante(tenantId, quien, id, archivo);
  }

  /**
   * Puede ser una nota médica de un menor: solo la descargan prefectura, control escolar, administración y la familia
   * del alumno (y el propio alumno, que hoy no tiene ruta de justificantes). Ni DIRECTOR (ni los papeles que entran
   * «como» dirección) ni SUPER_ADMIN están en la lista; el servicio vuelve a decidirlo por el rol real, porque
   * SUPER_ADMIN pasa el guard de roles. Pedido de la coordinación, 05-12-2026.
   */
  @Roles('ADMIN', 'TUTOR', 'PREFECTO', 'CONTROL_ESCOLAR')
  @Ambito('disciplina', 'control-escolar')
  @Auditar('justificante.comprobante.leer')
  @Get(':id/comprobante')
  async comprobante(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() quien: UsuarioActual,
    @Res() res: Response,
  ) {
    const a = await this.justificantes.comprobanteParaDescarga(tenantId, quien, id);
    res.setHeader('Content-Type', a.tipo);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(a.nombre)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(a.datos);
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
