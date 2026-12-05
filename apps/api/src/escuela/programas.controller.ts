import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AMBITO_DE_CAPACIDAD } from '@escuela/dominio';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { alcanceDeLaDireccion, exigirGrupoEnAlcance, negarFueraDeAlcance } from './alcance-direccion';

/**
 * Carreras o programas de una universidad. Agrupan grupos para que la
 * coordinación de carrera (`COORDINADOR_PROGRAMA`) vea solo lo suyo.
 */
@Injectable()
export class ProgramasService {
  constructor(private readonly prisma: PrismaService) {}

  listar(tenantId: string) {
    return this.prisma.programaAcademico.findMany({
      where: { tenantId },
      include: { _count: { select: { grupos: true } } },
      orderBy: [{ activo: 'desc' }, { nombre: 'asc' }],
    });
  }

  private validar(dto: { nombre?: string; clave?: string }) {
    const nombre = String(dto.nombre ?? '').trim();
    const clave = String(dto.clave ?? '')
      .trim()
      .toUpperCase();
    if (nombre.length < 3 || nombre.length > 150) {
      throw new BadRequestException('El nombre de la carrera va de 3 a 150 letras.');
    }
    if (!/^[A-Z0-9-]{2,12}$/.test(clave)) {
      throw new BadRequestException('La clave va de 2 a 12 letras, números o guiones (ej. ISC).');
    }
    return { nombre, clave };
  }

  async crear(tenantId: string, dto: { nombre?: string; clave?: string }, quien?: UsuarioActual) {
    // Dar de alta una carrera es del plantel entero: una dirección con nivel o carrera no (decisión a, 05-12-2026).
    if (quien) {
      const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
      if (alcance.tipo !== 'TODO') negarFueraDeAlcance(alcance);
    }
    const v = this.validar(dto);
    const existe = await this.prisma.programaAcademico.findFirst({
      where: { tenantId, clave: v.clave },
    });
    if (existe) throw new BadRequestException(`Ya hay una carrera con la clave ${v.clave}.`);
    return this.prisma.programaAcademico.create({ data: { tenantId, ...v } });
  }

  async editar(
    tenantId: string,
    id: string,
    dto: { nombre?: string; clave?: string; activo?: boolean },
    quien?: UsuarioActual,
  ) {
    const actual = await this.prisma.programaAcademico.findFirst({ where: { id, tenantId } });
    if (!actual) throw new NotFoundException('Carrera no encontrada');
    if (quien) {
      const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
      if (alcance.tipo !== 'TODO') exigirGrupoEnAlcance(alcance, { nivel: 'UNIVERSIDAD', programaId: id });
    }
    const v = this.validar({
      nombre: dto.nombre ?? actual.nombre,
      clave: dto.clave ?? actual.clave,
    });
    if (v.clave !== actual.clave) {
      const otra = await this.prisma.programaAcademico.findFirst({
        where: { tenantId, clave: v.clave, id: { not: id } },
      });
      if (otra) throw new BadRequestException(`Ya hay una carrera con la clave ${v.clave}.`);
    }
    return this.prisma.programaAcademico.update({
      where: { id },
      data: { ...v, activo: dto.activo ?? actual.activo },
    });
  }

  /** Pone (o quita, con null) la carrera de un grupo. Solo grupos de universidad. */
  async asignarGrupo(tenantId: string, grupoId: string, programaId: string | null, quien?: UsuarioActual) {
    const grupo = await this.prisma.grupoEscolar.findFirst({
      where: { id: grupoId, tenantId },
      select: { id: true, nivel: true, programaId: true },
    });
    if (!grupo) throw new NotFoundException('Grupo no encontrado');
    // Meter un grupo a una carrera o sacarlo cambia quién lo ve: la dirección de una carrera no se trae grupos de
    // otra ni suelta los de otra (decisión a, 05-12-2026): el grupo Y la carrera de destino tienen que ser suyos.
    if (quien) {
      const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
      if (alcance.tipo !== 'TODO') {
        exigirGrupoEnAlcance(alcance, { nivel: grupo.nivel, programaId: grupo.programaId });
        if (programaId !== null) exigirGrupoEnAlcance(alcance, { nivel: grupo.nivel, programaId });
      }
    }
    if (programaId !== null) {
      if (grupo.nivel !== 'UNIVERSIDAD') {
        throw new BadRequestException('Solo los grupos de universidad pertenecen a una carrera.');
      }
      const p = await this.prisma.programaAcademico.findFirst({
        where: { id: programaId, tenantId, activo: true },
        select: { id: true },
      });
      if (!p) throw new NotFoundException('Carrera no encontrada');
    }
    return this.prisma.grupoEscolar.update({ where: { id: grupo.id }, data: { programaId } });
  }
}

@ApiTags('programas')
@Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
@Controller('tenants/:tenantId')
export class ProgramasController {
  constructor(private readonly programas: ProgramasService) {}

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Get('programas')
  listar(@Param('tenantId') t: string) {
    return this.programas.listar(t);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('programas')
  crear(@Param('tenantId') t: string, @Body() b: { nombre?: string; clave?: string }, @Usuario() quien: UsuarioActual) {
    return this.programas.crear(t, b ?? {}, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Patch('programas/:id')
  editar(
    @Param('tenantId') t: string,
    @Param('id') id: string,
    @Body() b: { nombre?: string; clave?: string; activo?: boolean },
    @Usuario() quien: UsuarioActual,
  ) {
    return this.programas.editar(t, id, b ?? {}, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Patch('grupos/:grupoId/programa')
  asignarGrupo(
    @Param('tenantId') t: string,
    @Param('grupoId') grupoId: string,
    @Body() b: { programaId?: string | null },
    @Usuario() quien: UsuarioActual,
  ) {
    return this.programas.asignarGrupo(t, grupoId, b?.programaId ? String(b.programaId) : null, quien);
  }
}
