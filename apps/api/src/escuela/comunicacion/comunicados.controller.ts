import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AMBITO_DE_CAPACIDAD, LIMITES_COMUNICADO } from '@escuela/dominio';
import { Auditar } from '../../auditoria/decoradores/auditar.decorator';
import { Ambito } from '../../auth/decoradores/ambito.decorator';
import { Roles } from '../../auth/decoradores/roles.decorator';
import { Usuario } from '../../auth/decoradores/usuario.decorator';
import { SinSoporteGuard } from '../../auth/guards/sin-soporte.guard';
import type { UsuarioActual } from '../../auth/tipos';
import { MAX_BYTES_ARCHIVO } from '../dominio/intento';
import type { ArchivoSubido } from '../entregas.service';
import { ComunicadosService } from './comunicados.service';
import { AcusesDto, CrearComunicadoDto, PaginaDto } from './dto';

/**
 * Comunicados de la escuela a las familias y a los alumnos con cuenta, con «Enterado» opcional (decisión de Adam por
 * tarjeta, 05-12-2026 19:59 UTC).
 *
 *  · Mandan: administración, rectoría, dirección (a su nivel o carrera) y maestros (a sus grupos y cursos). Qué
 *    destino alcanza cada cargo lo decide `puedeMandarComunicadoA`; aquí `@Roles` solo cierra la puerta.
 *  · Reciben: tutores y alumnos con cuenta. Cada quien lee los suyos.
 *  · El soporte de la plataforma no entra (`SinSoporteGuard`): `RolesGuard` lo deja pasar por cualquier `@Roles`.
 */
@ApiTags('comunicados')
@ApiBearerAuth('jwt')
@UseGuards(SinSoporteGuard)
@Controller('tenants/:tenantId/comunicados')
export class ComunicadosController {
  constructor(private readonly comunicados: ComunicadosService) {}

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeEnviarComunicados)
  @Auditar('comunicados.mandar')
  @Post()
  @UseInterceptors(
    FilesInterceptor('archivos', LIMITES_COMUNICADO.adjuntos, {
      limits: { fileSize: MAX_BYTES_ARCHIVO, files: LIMITES_COMUNICADO.adjuntos },
    }),
  )
  @ApiOperation({ summary: 'Manda un comunicado (multipart: titulo, cuerpo, pideConfirmacion, destinos y hasta 5 PDF o imágenes)' })
  mandar(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: CrearComunicadoDto,
    @UploadedFiles() archivos: ArchivoSubido[] = [],
  ) {
    return this.comunicados.crear(tenantId, quien, body, archivos ?? []);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeEnviarComunicados)
  @Get('destinos')
  @ApiOperation({ summary: 'Los destinos que este cargo puede elegir (plantel, nivel, carrera, grupo, curso)' })
  destinos(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.comunicados.destinosDisponibles(tenantId, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeEnviarComunicados)
  @Get('enviados')
  @ApiOperation({ summary: 'Mis comunicados enviados, con cuántos leyeron y cuántos confirmaron' })
  enviados(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual, @Query() q: PaginaDto) {
    return this.comunicados.enviados(tenantId, quien, q.pagina);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeEnviarComunicados)
  @Get('enviados/:id')
  @ApiOperation({ summary: 'Un comunicado mío con su lista de acuses: quién lo leyó, quién confirmó y quién no' })
  acuses(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() quien: UsuarioActual,
    @Query() q: AcusesDto,
  ) {
    return this.comunicados.acuses(tenantId, quien, id, { estado: q.estado, pagina: q.pagina });
  }

  @Roles('TUTOR', 'ALUMNO', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerComunicados)
  @Get()
  @ApiOperation({ summary: 'Los comunicados que recibí (familia y alumno), con cuántos faltan por leer' })
  bandeja(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual, @Query() q: PaginaDto) {
    return this.comunicados.bandeja(tenantId, quien, q.pagina);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'ALUMNO', 'SUPER_ADMIN')
  @Ambito('comunicacion', 'familia')
  @Get(':id')
  @ApiOperation({ summary: 'Un comunicado completo. Solo su autor y sus destinatarios; para el resto no existe.' })
  ver(@Param('tenantId') tenantId: string, @Param('id') id: string, @Usuario() quien: UsuarioActual) {
    return this.comunicados.ver(tenantId, quien, id);
  }

  @Roles('TUTOR', 'ALUMNO', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerComunicados)
  @Auditar('comunicados.leido')
  @Post(':id/leido')
  @ApiOperation({ summary: 'Marca el comunicado como leído (idempotente)' })
  leido(@Param('tenantId') tenantId: string, @Param('id') id: string, @Usuario() quien: UsuarioActual) {
    return this.comunicados.marcarLeido(tenantId, quien, id);
  }

  @Roles('TUTOR', 'ALUMNO', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerComunicados)
  @Auditar('comunicados.enterado')
  @Post(':id/enterado')
  @ApiOperation({ summary: '«Enterado»: confirma que lo leyó (422 si el comunicado no lo pedía; idempotente)' })
  enterado(@Param('tenantId') tenantId: string, @Param('id') id: string, @Usuario() quien: UsuarioActual) {
    return this.comunicados.enterado(tenantId, quien, id);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'ALUMNO', 'SUPER_ADMIN')
  @Ambito('comunicacion', 'familia')
  @Auditar('comunicados.adjunto.descargar')
  @Get(':id/adjuntos/:adjuntoId')
  @ApiOperation({ summary: 'Descarga un adjunto (se descifra al vuelo; solo autor y destinatarios)' })
  async adjunto(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Param('adjuntoId') adjuntoId: string,
    @Usuario() quien: UsuarioActual,
    @Res() res: Response,
  ) {
    const a = await this.comunicados.descargarAdjunto(tenantId, quien, id, adjuntoId);
    res.setHeader('Content-Type', a.tipo);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(a.nombre)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(a.datos);
  }
}
