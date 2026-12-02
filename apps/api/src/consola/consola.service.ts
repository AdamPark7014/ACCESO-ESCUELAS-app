import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PoliticaCobro, Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { AccesoService } from '../auth/acceso.service';
import type { UsuarioActual } from '../auth/tipos';
import { BitacoraService } from '../auditoria/bitacora.service';
import { PrismaService } from '../prisma/prisma.service';

const POLITICAS: PoliticaCobro[] = ['ESCUELA', 'FAMILIA', 'HIBRIDO'];
const COLOR = /^#[0-9a-fA-F]{6}$/;
const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

export interface AltaEscuela {
  nombre?: string;
  slug?: string;
  nombreCorto?: string | null;
  colorPrimario?: string | null;
  politicaCobro?: string;
  /** La cuota anual de la plataforma por alumno («cover»), en centavos. */
  montoAnualCentavos?: number;
  comisionBps?: number;
  ciclo?: { nombre?: string; inicia?: string; termina?: string };
  admin?: { nombre?: string; email?: string };
}

/**
 * Consola central de Zynora: todas las escuelas desde un solo sitio (pedido
 * de Adam, 02-12-2026). Solo SUPER_ADMIN. Una escuela nueva se da de alta
 * completa en un paso —plantel, ciclo vigente, cuota, comisión, reglas de
 * cobro y su primer administrador con invitación— sin tocar código ni base.
 * Las integraciones (cuentas de cobro, Hikvision) se encienden desde aquí
 * con los mismos endpoints de cada plantel, a los que SUPER_ADMIN ya entra.
 */
@Injectable()
export class ConsolaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly acceso: AccesoService,
    private readonly bitacora: BitacoraService,
  ) {}

  private exigir(actor: UsuarioActual) {
    if (actor.rol !== 'SUPER_ADMIN') {
      throw new ForbiddenException('La consola de la plataforma es solo para Zynora.');
    }
  }

  async escuelas(actor: UsuarioActual, ahora = new Date()) {
    this.exigir(actor);
    const inicioMes = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), 1));
    const [tenants, alumnos, usuarios, cuentas, configs, comisiones, cuotas] = await Promise.all([
      this.prisma.tenant.findMany({
        select: {
          id: true,
          slug: true,
          nombre: true,
          activo: true,
          creadoEn: true,
          politicaCobro: true,
          montoAnualCentavos: true,
          moneda: true,
          marcaNombreCorto: true,
          marcaColorPrimario: true,
          ciclos: {
            where: { vigente: true },
            select: { nombre: true },
            take: 1,
            orderBy: { inicia: 'desc' },
          },
        },
        orderBy: { nombre: 'asc' },
      }),
      this.prisma.alumno.groupBy({
        by: ['tenantId'],
        where: { activo: true },
        _count: { _all: true },
      }),
      this.prisma.usuario.groupBy({
        by: ['tenantId'],
        where: { activo: true, tenantId: { not: null } },
        _count: { _all: true },
      }),
      this.prisma.cuentaCobroColegio.findMany({
        select: { tenantId: true, proveedor: true, estado: true, cobrosHabilitados: true },
      }),
      this.prisma.configCobroColegio.findMany({ select: { tenantId: true, comisionBps: true } }),
      this.prisma.pagoColegio.groupBy({
        by: ['tenantId'],
        where: { estado: 'PAGADO', pagadoEn: { gte: inicioMes } },
        _sum: { montoCentavos: true, comisionCentavos: true },
      }),
      this.prisma.cargoPlataforma.groupBy({
        by: ['tenantId', 'estado'],
        _sum: { montoCentavos: true },
      }),
    ]);
    const n = <T extends { tenantId: string | null }>(xs: T[]) =>
      new Map(xs.map((x) => [x.tenantId, x]));
    const mAl = n(alumnos);
    const mUs = n(usuarios);
    const mCfg = n(configs);
    const mCom = n(comisiones);
    return tenants.map((t) => {
      const cuotasDe = cuotas.filter((c) => c.tenantId === t.id);
      const suma = (e: string) => cuotasDe.find((c) => c.estado === e)?._sum.montoCentavos ?? 0;
      return {
        ...t,
        cicloVigente: t.ciclos[0]?.nombre ?? null,
        ciclos: undefined,
        alumnosActivos: mAl.get(t.id)?._count._all ?? 0,
        usuariosActivos: mUs.get(t.id)?._count._all ?? 0,
        comisionBps: mCfg.get(t.id)?.comisionBps ?? 100,
        cuentasCobro: cuentas.filter((c) => c.tenantId === t.id).map(({ tenantId: _t, ...c }) => c),
        mes: {
          cobradoCentavos: mCom.get(t.id)?._sum.montoCentavos ?? 0,
          comisionCentavos: mCom.get(t.id)?._sum.comisionCentavos ?? 0,
        },
        cuotaPlataforma: {
          pagadoCentavos: suma('PAGADO'),
          pendienteCentavos: suma('PENDIENTE') + suma('VENCIDO'),
        },
      };
    });
  }

  async escuela(actor: UsuarioActual, id: string) {
    this.exigir(actor);
    const t = await this.prisma.tenant.findUnique({
      where: { id },
      include: {
        configCobro: true,
        cuentasCobro: {
          select: { proveedor: true, estado: true, cobrosHabilitados: true, creadoEn: true },
        },
        ciclos: { orderBy: { inicia: 'desc' }, take: 5 },
        programas: { select: { id: true, nombre: true, clave: true, activo: true } },
        usuarios: {
          where: { rol: { in: ['ADMIN', 'DIRECTOR', 'RECTOR'] } },
          select: {
            id: true,
            nombre: true,
            email: true,
            rol: true,
            activo: true,
            ultimoAcceso: true,
          },
        },
        sitios: { select: { id: true, nombre: true } },
      },
    });
    if (!t) throw new NotFoundException('Escuela no encontrada');
    return t;
  }

  private validarFechas(ciclo?: { nombre?: string; inicia?: string; termina?: string }) {
    const nombre = String(ciclo?.nombre ?? '').trim();
    const inicia = new Date(String(ciclo?.inicia ?? ''));
    const termina = new Date(String(ciclo?.termina ?? ''));
    if (nombre.length < 4 || nombre.length > 40) {
      throw new BadRequestException('El ciclo necesita nombre (ej. 2026-2027).');
    }
    if (Number.isNaN(inicia.getTime()) || Number.isNaN(termina.getTime()) || termina <= inicia) {
      throw new BadRequestException('Fechas del ciclo inválidas.');
    }
    return { nombre, inicia, termina };
  }

  private entero(v: unknown, min: number, max: number, campo: string) {
    const x = Number(v);
    if (!Number.isInteger(x) || x < min || x > max) {
      throw new BadRequestException(`${campo} va de ${min} a ${max}.`);
    }
    return x;
  }

  /** Alta completa de una escuela en una transacción, más la invitación a su administrador. */
  async alta(actor: UsuarioActual, dto: AltaEscuela) {
    this.exigir(actor);
    const nombre = String(dto.nombre ?? '').trim();
    if (nombre.length < 3 || nombre.length > 150) {
      throw new BadRequestException('El nombre de la escuela va de 3 a 150 letras.');
    }
    const slug = String(dto.slug ?? '')
      .trim()
      .toLowerCase();
    if (!SLUG.test(slug)) {
      throw new BadRequestException('La clave va de 3 a 40 letras minúsculas, números o guiones.');
    }
    const politica = (dto.politicaCobro ?? 'HIBRIDO') as PoliticaCobro;
    if (!POLITICAS.includes(politica))
      throw new BadRequestException('Política de cobro desconocida.');
    const cuota = this.entero(dto.montoAnualCentavos ?? 30_000, 0, 10_000_000, 'La cuota anual');
    const comision = this.entero(dto.comisionBps ?? 100, 0, 1_000, 'La comisión (puntos base)');
    if (dto.colorPrimario && !COLOR.test(dto.colorPrimario)) {
      throw new BadRequestException('El color va como #RRGGBB.');
    }
    const ciclo = this.validarFechas(dto.ciclo);
    const adminNombre = String(dto.admin?.nombre ?? '').trim();
    const adminEmail = String(dto.admin?.email ?? '')
      .trim()
      .toLowerCase();
    if (adminNombre.length < 3 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
      throw new BadRequestException('El primer administrador necesita nombre y correo válidos.');
    }

    const [slugUsado, correoUsado] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { slug }, select: { id: true } }),
      this.prisma.usuario.findUnique({ where: { email: adminEmail }, select: { id: true } }),
    ]);
    if (slugUsado) throw new ConflictException(`Ya hay una escuela con la clave «${slug}».`);
    if (correoUsado) throw new ConflictException('Ese correo ya tiene cuenta en la plataforma.');

    // Contraseña imposible: entra por la invitación, nunca con una clave que alguien conozca.
    const passwordHash = await bcrypt.hash(randomBytes(32).toString('hex'), 10);
    const creado = await this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          nombre,
          slug,
          politicaCobro: politica,
          montoAnualCentavos: cuota,
          marcaNombreCorto: dto.nombreCorto ? String(dto.nombreCorto).trim().slice(0, 40) : null,
          marcaColorPrimario: dto.colorPrimario ?? null,
        },
      });
      await tx.cicloEscolar.create({ data: { tenantId: tenant.id, ...ciclo, vigente: true } });
      await tx.configCobroColegio.create({ data: { tenantId: tenant.id, comisionBps: comision } });
      const admin = await tx.usuario.create({
        data: {
          tenantId: tenant.id,
          nombre: adminNombre,
          email: adminEmail,
          rol: 'ADMIN',
          passwordHash,
        },
      });
      return { tenant, admin };
    });

    const invitacion = await this.acceso
      .invitar(actor, creado.tenant.id, creado.admin.id)
      .catch((e: Error) => ({ enviado: false, motivo: e.message }));
    await this.registrar(actor, 'consola.alta-escuela', {
      tenantId: creado.tenant.id,
      slug,
      cuota,
      comision,
      invitacionEnviada: invitacion.enviado,
    });
    return { tenantId: creado.tenant.id, slug, adminId: creado.admin.id, invitacion };
  }

  /** Edita lo que la plataforma decide de una escuela: estado, cuota, política, comisión, marca. */
  async editar(
    actor: UsuarioActual,
    id: string,
    dto: {
      nombre?: string;
      activo?: boolean;
      politicaCobro?: string;
      montoAnualCentavos?: number;
      comisionBps?: number;
      comisionMinCentavos?: number;
      nombreCorto?: string | null;
      colorPrimario?: string | null;
    },
  ) {
    this.exigir(actor);
    const actual = await this.prisma.tenant.findUnique({ where: { id }, select: { id: true } });
    if (!actual) throw new NotFoundException('Escuela no encontrada');
    const data: Prisma.TenantUpdateInput = {};
    if (dto.nombre !== undefined) {
      const n = String(dto.nombre).trim();
      if (n.length < 3 || n.length > 150) throw new BadRequestException('Nombre inválido.');
      data.nombre = n;
    }
    if (dto.activo !== undefined) data.activo = Boolean(dto.activo);
    if (dto.politicaCobro !== undefined) {
      if (!POLITICAS.includes(dto.politicaCobro as PoliticaCobro)) {
        throw new BadRequestException('Política de cobro desconocida.');
      }
      data.politicaCobro = dto.politicaCobro as PoliticaCobro;
    }
    if (dto.montoAnualCentavos !== undefined) {
      data.montoAnualCentavos = this.entero(
        dto.montoAnualCentavos,
        0,
        10_000_000,
        'La cuota anual',
      );
    }
    if (dto.nombreCorto !== undefined) {
      data.marcaNombreCorto = dto.nombreCorto ? String(dto.nombreCorto).trim().slice(0, 40) : null;
    }
    if (dto.colorPrimario !== undefined) {
      if (dto.colorPrimario && !COLOR.test(dto.colorPrimario)) {
        throw new BadRequestException('El color va como #RRGGBB.');
      }
      data.marcaColorPrimario = dto.colorPrimario || null;
    }
    const cobro: Prisma.ConfigCobroColegioUpdateInput = {};
    if (dto.comisionBps !== undefined) {
      cobro.comisionBps = this.entero(dto.comisionBps, 0, 1_000, 'La comisión (puntos base)');
    }
    if (dto.comisionMinCentavos !== undefined) {
      cobro.comisionMinCentavos = this.entero(dto.comisionMinCentavos, 0, 1_000, 'El mínimo');
    }
    await this.prisma.$transaction(async (tx) => {
      if (Object.keys(data).length) await tx.tenant.update({ where: { id }, data });
      if (Object.keys(cobro).length) {
        await tx.configCobroColegio.upsert({
          where: { tenantId: id },
          update: cobro,
          create: { tenantId: id, ...(cobro as object) },
        });
      }
    });
    await this.registrar(actor, 'consola.editar-escuela', {
      tenantId: id,
      cambios: [...Object.keys(data), ...Object.keys(cobro)],
    });
    return this.escuela(actor, id);
  }

  /** Reenvía la invitación a un administrador de la escuela (no reveal del enlace). */
  async reinvitar(actor: UsuarioActual, tenantId: string, usuarioId: string) {
    this.exigir(actor);
    return this.acceso.invitar(actor, tenantId, usuarioId);
  }

  private async registrar(actor: UsuarioActual, accion: string, detalle: unknown) {
    await this.bitacora
      .registrar({
        usuario: actor,
        tenantId: null,
        accion,
        metodo: 'SERVICIO',
        ruta: '/api/consola',
        exito: true,
        codigo: 200,
        duracionMs: 0,
        detalle,
      })
      .catch(() => undefined);
  }
}
