import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { MedioPagoColegio as PagoColegioMedio, PlanCobro, Prisma, TipoConcepto } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import type { UsuarioActual } from '../auth/tipos';
import { BitacoraService } from '../auditoria/bitacora.service';
import { PrismaService } from '../prisma/prisma.service';
import { hoyEnZona, ventanaDelDia, zonaEscolar } from './dominio/zona-escolar';
import {
  MEDIOS_DE_CAJA,
  MINIMO_MOTIVO_ANULACION,
  armarCorte,
  esMedioDeCaja,
  puedeAnularCobro,
  puedeAnularPorRol,
  RAZON_SOLO_ADMINISTRACION,
} from './dominio/caja';
import {
  descuentoDeBeca,
  desglosar,
  folioRecibo,
  partirEnParcialidades,
  periodoValido,
  type ReglaRecargo,
  type TipoBeca,
} from './dominio/colegiaturas';
import { descuentoProntoPago } from '@escuela/dominio';
import { dondeCicloVigente, ORDEN_CICLO_VIGENTE } from './ciclo-vigente';

/** Quien administra la cobranza del colegio. */
export const ROLES_COBRANZA = ['SUPER_ADMIN', 'ADMIN', 'DIRECTOR'] as const;
const TIPOS: TipoConcepto[] = [
  'COLEGIATURA',
  'INSCRIPCION',
  'REINSCRIPCION',
  'MATERIALES',
  'UNIFORME',
  'TRANSPORTE',
  'EXAMEN',
  'OTRO',
];
/** $500,000.00 por concepto: más es un dedazo (y Stripe no cobra más de $999,999.99 por línea). */
const MAX_MONTO = 50_000_000;
const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
const MEDIOS_CAJA = ['EFECTIVO', 'TRANSFERENCIA', 'TERMINAL'] as const;

type Tx = Prisma.TransactionClient;

/**
 * Una fecha «2026-09-10» vence al terminar ese día en el colegio (23:59:59
 * de Puebla), no a las 00:00 UTC (que en México es el día anterior).
 */
export function venceAlTerminarElDia(valor: unknown): Date {
  const t = String(valor ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) {
    return new Date(ventanaDelDia(t, zonaEscolar()).fin.getTime() - 1000);
  }
  return new Date(t);
}

/**
 * Un candado por plantel para todo lo que cambia el estado de un cobro: abrir
 * un pago en línea, cobrar en caja, condonar, dividir y reaplicar becas. Así
 * nada de eso corre a la vez sobre los mismos cargos.
 */
export async function candadoDeCobro(tx: Tx, tenantId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cobro:${tenantId}`}))`;
}

const MOTIVO_BECA_COMPLETA = 'Beca del 100 %';

export interface Linea {
  cargoId: string;
  alumnoId: string;
  descripcion: string;
  baseCentavos: number;
  descuentoCentavos: number;
  recargoCentavos: number;
  totalCentavos: number;
}

/**
 * Colegiaturas, inscripciones y demás cobros del colegio a sus familias.
 *
 * Aquí viven el catálogo, los cargos, las becas, los planes de pago, el
 * estado de cuenta, el cobro en caja y el recibo. El cobro en línea (Stripe
 * Connect y Mercado Pago Marketplace) está en `CobroColegioService` y salda
 * por `saldar`, el mismo camino que la caja.
 */
@Injectable()
export class ColegiaturasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bitacora: BitacoraService,
  ) {}

  exigirCobranza(actor: UsuarioActual) {
    if (!(ROLES_COBRANZA as readonly string[]).includes(actor.rol)) {
      throw new ForbiddenException('La cobranza la maneja administración o dirección.');
    }
  }

  // ─── Configuración ──────────────────────────────────────────────────────

  async config(tenantId: string) {
    return this.prisma.configCobroColegio.upsert({
      where: { tenantId },
      update: {},
      create: { tenantId },
    });
  }

  regla(c: {
    recargoModo: string;
    recargoValor: number;
    recargoDiasGracia: number;
    recargoMensual: boolean;
    recargoTopeBps: number;
  }): ReglaRecargo {
    return {
      modo: c.recargoModo as ReglaRecargo['modo'],
      valor: c.recargoValor,
      diasGracia: c.recargoDiasGracia,
      mensual: c.recargoMensual,
      topeBps: c.recargoTopeBps,
    };
  }

  async guardarConfig(
    tenantId: string,
    actor: UsuarioActual,
    dto: {
      recargoModo?: string;
      recargoValor?: number;
      recargoDiasGracia?: number;
      recargoMensual?: boolean;
      recargoTopeBps?: number;
      comisionBps?: number;
      comisionMinCentavos?: number;
    },
  ) {
    this.exigirCobranza(actor);
    const data: Prisma.ConfigCobroColegioUpdateInput = {};
    if (dto.recargoModo !== undefined) {
      if (!['NINGUNO', 'FIJO', 'PORCENTAJE'].includes(dto.recargoModo)) {
        throw new BadRequestException('Recargo: NINGUNO, FIJO o PORCENTAJE.');
      }
      data.recargoModo = dto.recargoModo as 'NINGUNO' | 'FIJO' | 'PORCENTAJE';
    }
    const entero = (v: unknown, min: number, max: number, campo: string) => {
      const n = Number(v);
      if (!Number.isInteger(n) || n < min || n > max) {
        throw new BadRequestException(`${campo} va de ${min} a ${max}.`);
      }
      return n;
    };
    if (dto.recargoValor !== undefined)
      data.recargoValor = entero(dto.recargoValor, 0, 10_000_000, 'El recargo');
    if (dto.recargoDiasGracia !== undefined)
      data.recargoDiasGracia = entero(dto.recargoDiasGracia, 0, 90, 'Los días de gracia');
    if (dto.recargoTopeBps !== undefined)
      data.recargoTopeBps = entero(dto.recargoTopeBps, 0, 10_000, 'El tope del recargo');
    if (dto.recargoMensual !== undefined) data.recargoMensual = Boolean(dto.recargoMensual);
    // La comisión es el ingreso de la plataforma: el colegio no se la fija.
    if (dto.comisionBps !== undefined || dto.comisionMinCentavos !== undefined) {
      if (actor.rol !== 'SUPER_ADMIN') {
        throw new ForbiddenException('La comisión de la plataforma la fija la plataforma.');
      }
      if (dto.comisionBps !== undefined)
        data.comisionBps = entero(dto.comisionBps, 0, 1_000, 'La comisión (puntos base)');
      if (dto.comisionMinCentavos !== undefined)
        data.comisionMinCentavos = entero(dto.comisionMinCentavos, 0, 1_000, 'El mínimo');
    }
    // Se valida el resultado final, no solo lo que viaja en esta petición.
    const actual = await this.config(tenantId);
    const modo = (data.recargoModo as string | undefined) ?? actual.recargoModo;
    const valor = (data.recargoValor as number | undefined) ?? actual.recargoValor;
    if (modo === 'PORCENTAJE' && valor > 5_000) {
      throw new BadRequestException('Un recargo de más de 50 % por mes no es razonable.');
    }
    if (modo === 'FIJO' && valor > 1_000_000) {
      throw new BadRequestException('Un recargo fijo de más de $10,000 no es razonable.');
    }
    const r = await this.prisma.configCobroColegio.update({ where: { tenantId }, data });
    await this.registrar(tenantId, actor, 'colegiaturas.config', { cambios: Object.keys(data) });
    return r;
  }

  // ─── Catálogo ───────────────────────────────────────────────────────────

  conceptos(tenantId: string) {
    return this.prisma.conceptoCobro.findMany({
      where: { tenantId },
      orderBy: [{ activo: 'desc' }, { tipo: 'asc' }, { nombre: 'asc' }],
    });
  }

  private validarConcepto(dto: {
    nombre?: string;
    tipo?: string;
    montoCentavos?: number;
    nivel?: string | null;
  }) {
    const nombre = String(dto.nombre ?? '').trim();
    if (nombre.length < 2 || nombre.length > 120) {
      throw new BadRequestException('El nombre va de 2 a 120 letras.');
    }
    if (!TIPOS.includes(String(dto.tipo) as TipoConcepto)) {
      throw new BadRequestException('Tipo de concepto desconocido.');
    }
    const monto = Number(dto.montoCentavos);
    if (!Number.isInteger(monto) || monto < 100 || monto > MAX_MONTO) {
      throw new BadRequestException('El monto va de $1.00 a $1,000,000.00 (en centavos).');
    }
    const nivel = dto.nivel ?? null;
    if (
      nivel !== null &&
      !['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD'].includes(nivel)
    ) {
      throw new BadRequestException('Nivel desconocido.');
    }
    return { nombre, tipo: dto.tipo as TipoConcepto, montoCentavos: monto, nivel };
  }

  async crearConcepto(
    tenantId: string,
    actor: UsuarioActual,
    dto: {
      nombre?: string;
      tipo?: string;
      montoCentavos?: number;
      nivel?: string | null;
      aplicaRecargo?: boolean;
      becable?: boolean;
    },
  ) {
    this.exigirCobranza(actor);
    const v = this.validarConcepto(dto);
    return this.prisma.conceptoCobro.create({
      data: {
        tenantId,
        nombre: v.nombre,
        tipo: v.tipo,
        montoCentavos: v.montoCentavos,
        nivel: v.nivel as never,
        aplicaRecargo: dto.aplicaRecargo !== false,
        becable: dto.becable !== false,
      },
    });
  }

  /** Cambiar el precio no toca los cargos ya generados: se cobran como se emitieron. */
  async editarConcepto(
    tenantId: string,
    actor: UsuarioActual,
    id: string,
    dto: {
      nombre?: string;
      tipo?: string;
      montoCentavos?: number;
      nivel?: string | null;
      aplicaRecargo?: boolean;
      becable?: boolean;
      activo?: boolean;
    },
  ) {
    this.exigirCobranza(actor);
    const actual = await this.prisma.conceptoCobro.findFirst({ where: { id, tenantId } });
    if (!actual) throw new NotFoundException('Concepto no encontrado');
    const v = this.validarConcepto({
      nombre: dto.nombre ?? actual.nombre,
      tipo: dto.tipo ?? actual.tipo,
      montoCentavos: dto.montoCentavos ?? actual.montoCentavos,
      nivel: dto.nivel === undefined ? actual.nivel : dto.nivel,
    });
    return this.prisma.conceptoCobro.update({
      where: { id },
      data: {
        nombre: v.nombre,
        tipo: v.tipo,
        montoCentavos: v.montoCentavos,
        nivel: v.nivel as never,
        aplicaRecargo: dto.aplicaRecargo ?? actual.aplicaRecargo,
        becable: dto.becable ?? actual.becable,
        activo: dto.activo ?? actual.activo,
      },
    });
  }

  // ─── Cargos ─────────────────────────────────────────────────────────────

  private descripcion(nombre: string, periodo: string) {
    if (!periodo) return nombre;
    const [a, m] = periodo.split('-');
    return `${nombre} ${MESES[Number(m) - 1]} ${a}`;
  }

  /** La beca que más descuenta, de las vigentes al vencimiento del cargo. */
  private mejorBeca(
    becas: Array<{
      id: string;
      tipo: string;
      valor: number;
      tipos: TipoConcepto[];
      desde: Date;
      hasta: Date | null;
    }>,
    tipo: TipoConcepto,
    monto: number,
    vence: Date,
  ) {
    let mejor: { id: string; descuento: number } | null = null;
    for (const b of becas) {
      if (!b.tipos.includes(tipo)) continue;
      if (b.desde > vence || (b.hasta && b.hasta < vence)) continue;
      const d = descuentoDeBeca(monto, b.tipo as TipoBeca, b.valor);
      if (!mejor || d > mejor.descuento) mejor = { id: b.id, descuento: d };
    }
    return mejor;
  }

  /**
   * Genera los cargos de un concepto para un grupo, un nivel o una lista de
   * alumnos, uno por periodo. Volver a generar el mismo mes no duplica.
   */
  async generarCargos(
    tenantId: string,
    actor: UsuarioActual,
    dto: {
      conceptoId?: string;
      cicloId?: string | null;
      periodos?: Array<{ periodo?: string; venceEn?: string }>;
      grupoId?: string;
      nivel?: string;
      alumnoIds?: string[];
    },
  ) {
    this.exigirCobranza(actor);
    const concepto = await this.prisma.conceptoCobro.findFirst({
      where: { id: String(dto.conceptoId ?? ''), tenantId, activo: true },
    });
    if (!concepto) throw new NotFoundException('Concepto no encontrado o inactivo');
    const periodos = (Array.isArray(dto.periodos) ? dto.periodos : []).map((p) => ({
      periodo: String(p?.periodo ?? ''),
      venceEn: venceAlTerminarElDia(p?.venceEn),
    }));
    if (periodos.length < 1 || periodos.length > 12) {
      throw new BadRequestException('De 1 a 12 periodos por vez.');
    }
    if (periodos.some((p) => !periodoValido(p.periodo) || Number.isNaN(p.venceEn.getTime()))) {
      throw new BadRequestException(
        'Cada periodo es «AAAA-MM» (o vacío) con su fecha de vencimiento.',
      );
    }
    if (new Set(periodos.map((p) => p.periodo)).size !== periodos.length) {
      throw new BadRequestException('Hay un periodo repetido.');
    }
    // El ciclo es parte de la llave: la inscripción del año que entra no choca con la de este. Sin ciclo elegido
    // se toma el vigente del calendario del grupo o del nivel (universidad lleva el suyo).
    const grupoElegido = dto.grupoId
      ? await this.prisma.grupoEscolar.findFirst({
          where: { id: String(dto.grupoId), tenantId },
          select: { cicloId: true, nivel: true },
        })
      : null;
    const nivelDelCiclo = grupoElegido?.nivel ?? dto.nivel ?? concepto.nivel ?? undefined;
    const ciclo = await this.prisma.cicloEscolar.findFirst({
      where: dto.cicloId
        ? { id: String(dto.cicloId), tenantId }
        : grupoElegido
          ? { id: grupoElegido.cicloId, tenantId }
          : dondeCicloVigente(tenantId, nivelDelCiclo),
      orderBy: ORDEN_CICLO_VIGENTE,
    });
    if (!ciclo)
      throw new NotFoundException(
        dto.cicloId ? 'Ciclo no encontrado' : 'No hay ciclo vigente: elige uno.',
      );

    const where: Prisma.AlumnoWhereInput = { tenantId, activo: true };
    if (Array.isArray(dto.alumnoIds) && dto.alumnoIds.length) {
      if (dto.alumnoIds.length > 3000)
        throw new BadRequestException('Máximo 3000 alumnos por vez.');
      where.id = { in: dto.alumnoIds.map(String) };
    } else if (dto.grupoId) {
      where.grupoId = String(dto.grupoId);
    } else {
      const nivel = dto.nivel ?? concepto.nivel;
      if (!nivel) throw new BadRequestException('Elige a quién: grupo, nivel o alumnos.');
      if (
        !['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD'].includes(nivel)
      ) {
        throw new BadRequestException('Nivel desconocido.');
      }
      where.nivel = nivel as never;
    }
    const alumnos = await this.prisma.alumno.findMany({
      where,
      select: { id: true },
      take: 3001,
    });
    if (alumnos.length > 3000) throw new BadRequestException('Máximo 3000 alumnos por vez.');
    if (
      Array.isArray(dto.alumnoIds) &&
      dto.alumnoIds.length &&
      alumnos.length !== new Set(dto.alumnoIds).size
    ) {
      throw new BadRequestException('Algún alumno no es de este plantel o está dado de baja.');
    }
    const becas = concepto.becable
      ? await this.prisma.beca.findMany({
          where: { tenantId, activa: true, alumnoId: { in: alumnos.map((a) => a.id) } },
        })
      : [];
    const porAlumno = new Map<string, typeof becas>();
    for (const b of becas) porAlumno.set(b.alumnoId, [...(porAlumno.get(b.alumnoId) ?? []), b]);

    const filas: Prisma.CargoFamiliaCreateManyInput[] = [];
    for (const a of alumnos) {
      for (const p of periodos) {
        const beca = this.mejorBeca(
          porAlumno.get(a.id) ?? [],
          concepto.tipo,
          concepto.montoCentavos,
          p.venceEn,
        );
        filas.push({
          tenantId,
          alumnoId: a.id,
          conceptoId: concepto.id,
          cicloId: ciclo.id,
          descripcion: this.descripcion(concepto.nombre, p.periodo),
          periodo: p.periodo,
          montoCentavos: concepto.montoCentavos,
          descuentoCentavos: beca?.descuento ?? 0,
          becaId: beca?.id ?? null,
          moneda: concepto.moneda,
          venceEn: p.venceEn,
          creadoPorId: actor.id,
          // Con beca completa no hay nada que cobrar: nace condonado, no pendiente para siempre.
          ...(beca && beca.descuento >= concepto.montoCentavos
            ? { estado: 'CONDONADO' as const, motivoCondonacion: MOTIVO_BECA_COMPLETA }
            : {}),
        });
      }
    }
    const r = filas.length
      ? await this.prisma.cargoFamilia.createMany({ data: filas, skipDuplicates: true })
      : { count: 0 };
    await this.registrar(tenantId, actor, 'colegiaturas.generar', {
      conceptoId: concepto.id,
      periodos: periodos.map((p) => p.periodo),
      alumnos: alumnos.length,
      creados: r.count,
    });
    return { creados: r.count, omitidos: filas.length - r.count, alumnos: alumnos.length };
  }

  async cargos(
    tenantId: string,
    actor: UsuarioActual,
    f: { alumnoId?: string; estado?: string; periodo?: string; vencidos?: boolean },
    ahora = new Date(),
  ) {
    this.exigirCobranza(actor);
    const where: Prisma.CargoFamiliaWhereInput = { tenantId };
    if (f.alumnoId) where.alumnoId = f.alumnoId;
    if (f.estado) {
      if (!['PENDIENTE', 'PAGADO', 'CANCELADO', 'CONDONADO'].includes(f.estado)) {
        throw new BadRequestException('Estado desconocido.');
      }
      where.estado = f.estado as never;
    }
    if (f.periodo) where.periodo = f.periodo;
    if (f.vencidos) {
      where.estado = 'PENDIENTE';
      where.venceEn = { lt: ahora };
    }
    const [cargos, config] = await Promise.all([
      this.prisma.cargoFamilia.findMany({
        where,
        include: {
          concepto: { select: { nombre: true, tipo: true, aplicaRecargo: true } },
          alumno: {
            select: { persona: { select: { nombre: true } }, grupo: { select: { nombre: true } } },
          },
        },
        orderBy: [{ venceEn: 'asc' }, { id: 'asc' }],
        take: 1000,
      }),
      this.config(tenantId),
    ]);
    const regla = this.regla(config);
    const planes = await this.planesDe(this.prisma, cargos.map((c) => c.planCobroId));
    return cargos.map((c) => ({
      ...c,
      alumnoNombre: c.alumno.persona?.nombre ?? null,
      grupo: c.alumno.grupo?.nombre ?? null,
      desglose: c.estado === 'PENDIENTE' ? this.desgloseConPlan(c, c.concepto, regla, planes, ahora) : null,
    }));
  }

  /**
   * Pagos en línea todavía cobrables que incluyen alguno de estos cargos. Uno
   * vencido ya no cuenta (si aun así entra dinero, se acredita y, si el cargo
   * ya se pagó por otra vía, queda marcado para devolución). Uno que se está
   * abriendo (sin sesión todavía) cuenta durante dos minutos.
   */
  pagosAbiertosDe(
    tenantId: string,
    cargoIds: string[],
    db: Tx | PrismaService = this.prisma,
    ahora = new Date(),
  ) {
    return db.pagoColegio.findMany({
      where: {
        tenantId,
        estado: 'PENDIENTE',
        lineas: { some: { cargoId: { in: cargoIds } } },
        OR: [
          { expiraEn: { gt: ahora } },
          { expiraEn: null, creadoEn: { gt: new Date(ahora.getTime() - 2 * 60_000) } },
        ],
      },
      include: { lineas: { select: { cargoId: true } } },
    });
  }

  private async sinPagoAbierto(tenantId: string, cargoId: string, db: Tx) {
    const abiertos = await this.pagosAbiertosDe(tenantId, [cargoId], db);
    if (abiertos.length) {
      throw new ConflictException(
        'Hay un pago en línea abierto para este cargo. Espera a que venza (máximo un día) o a que se acredite.',
      );
    }
  }

  async condonar(tenantId: string, actor: UsuarioActual, cargoId: string, motivo: string) {
    if (!['SUPER_ADMIN', 'ADMIN', 'DIRECTOR'].includes(actor.rol)) {
      throw new ForbiddenException('Solo administración o dirección condonan.');
    }
    const limpio = String(motivo ?? '')
      .trim()
      .slice(0, 500);
    if (limpio.length < 8) throw new BadRequestException('Escribe el motivo (8 letras o más).');
    const cargo = await this.prisma.cargoFamilia.findFirst({ where: { id: cargoId, tenantId } });
    if (!cargo) throw new NotFoundException('Cargo no encontrado');
    if (cargo.estado !== 'PENDIENTE')
      throw new BadRequestException('Solo se condona un cargo pendiente.');
    await this.prisma.$transaction(async (tx) => {
      await candadoDeCobro(tx, tenantId);
      await this.sinPagoAbierto(tenantId, cargo.id, tx);
      const r = await tx.cargoFamilia.updateMany({
        where: { id: cargo.id, estado: 'PENDIENTE' },
        data: { estado: 'CONDONADO', motivoCondonacion: limpio, condonadoPorId: actor.id },
      });
      if (r.count !== 1) throw new ConflictException('El cargo cambió mientras tanto; recarga.');
    });
    await this.registrar(tenantId, actor, 'colegiaturas.condonar', {
      cargoId,
      montoCentavos: cargo.montoCentavos,
    });
    return { condonado: true };
  }

  /** Parte un cargo pendiente en parcialidades (el original queda CANCELADO). */
  async planDePagos(
    tenantId: string,
    actor: UsuarioActual,
    cargoId: string,
    dto: { parcialidades?: number; primerVence?: string; cada?: 'MES' | number },
  ) {
    this.exigirCobranza(actor);
    const cargo = await this.prisma.cargoFamilia.findFirst({ where: { id: cargoId, tenantId } });
    if (!cargo) throw new NotFoundException('Cargo no encontrado');
    if (cargo.estado !== 'PENDIENTE')
      throw new BadRequestException('Solo se divide un cargo pendiente.');
    if (cargo.planId) throw new BadRequestException('Una parcialidad no se vuelve a dividir.');
    const primer = venceAlTerminarElDia(dto.primerVence);
    if (Number.isNaN(primer.getTime()))
      throw new BadRequestException('Fecha del primer pago inválida.');
    const cada = dto.cada === 'MES' || dto.cada === undefined ? 'MES' : Number(dto.cada);
    if (cada !== 'MES' && !(Number.isInteger(cada) && cada >= 7 && cada <= 90)) {
      throw new BadRequestException('Cada cuánto: «MES» o de 7 a 90 días.');
    }
    let partes;
    try {
      partes = partirEnParcialidades(
        cargo.montoCentavos - cargo.descuentoCentavos,
        Number(dto.parcialidades),
        primer,
        cada,
      );
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    const planId = randomBytes(8).toString('hex');
    await this.prisma.$transaction(async (tx) => {
      await candadoDeCobro(tx, tenantId);
      await this.sinPagoAbierto(tenantId, cargo.id, tx);
      const r = await tx.cargoFamilia.updateMany({
        where: { id: cargo.id, estado: 'PENDIENTE' },
        data: { estado: 'CANCELADO', planId },
      });
      if (r.count !== 1) throw new ConflictException('El cargo cambió mientras tanto; recarga.');
      await tx.cargoFamilia.createMany({
        data: partes.map((p) => ({
          tenantId,
          alumnoId: cargo.alumnoId,
          conceptoId: cargo.conceptoId,
          cicloId: cargo.cicloId,
          descripcion: `${cargo.descripcion} (${p.parcialidad} de ${partes.length})`,
          periodo: `${cargo.periodo}#${planId}-${p.parcialidad}`,
          montoCentavos: p.montoCentavos,
          descuentoCentavos: 0,
          becaId: cargo.becaId,
          moneda: cargo.moneda,
          venceEn: p.venceEn,
          planId,
          parcialidad: p.parcialidad,
          origenId: cargo.id,
          creadoPorId: actor.id,
        })),
      });
    });
    await this.registrar(tenantId, actor, 'colegiaturas.plan', {
      cargoId,
      parcialidades: partes.length,
    });
    return { planId, parcialidades: partes };
  }

  // ─── Becas ──────────────────────────────────────────────────────────────

  becas(tenantId: string, actor: UsuarioActual, alumnoId?: string) {
    this.exigirCobranza(actor);
    return this.prisma.beca.findMany({
      where: { tenantId, ...(alumnoId ? { alumnoId } : {}) },
      include: { alumno: { select: { persona: { select: { nombre: true } } } } },
      orderBy: [{ activa: 'desc' }, { creadoEn: 'desc' }],
      take: 1000,
    });
  }

  async crearBeca(
    tenantId: string,
    actor: UsuarioActual,
    dto: {
      alumnoId?: string;
      nombre?: string;
      tipo?: string;
      valor?: number;
      tipos?: string[];
      desde?: string;
      hasta?: string | null;
      motivo?: string;
      aplicarAPendientes?: boolean;
    },
  ) {
    if (!['SUPER_ADMIN', 'ADMIN', 'DIRECTOR'].includes(actor.rol)) {
      throw new ForbiddenException('Las becas las autoriza administración o dirección.');
    }
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: String(dto.alumnoId ?? ''), tenantId },
      select: { id: true },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado');
    const nombre = String(dto.nombre ?? '')
      .trim()
      .slice(0, 120);
    if (nombre.length < 2) throw new BadRequestException('Ponle nombre a la beca.');
    const tipo = dto.tipo === 'MONTO' ? 'MONTO' : dto.tipo === 'PORCENTAJE' ? 'PORCENTAJE' : null;
    if (!tipo) throw new BadRequestException('Tipo de beca: PORCENTAJE o MONTO.');
    const valor = Number(dto.valor);
    if (
      !Number.isInteger(valor) ||
      valor <= 0 ||
      (tipo === 'PORCENTAJE' ? valor > 10_000 : valor > MAX_MONTO)
    ) {
      throw new BadRequestException(
        tipo === 'PORCENTAJE'
          ? 'El porcentaje va en puntos base: de 1 a 10000.'
          : 'Monto inválido.',
      );
    }
    const tipos = (Array.isArray(dto.tipos) && dto.tipos.length ? dto.tipos : ['COLEGIATURA']).map(
      String,
    );
    if (tipos.some((t) => !TIPOS.includes(t as TipoConcepto))) {
      throw new BadRequestException('Algún tipo de concepto es desconocido.');
    }
    const desde = new Date(String(dto.desde ?? ''));
    const hasta = dto.hasta ? new Date(dto.hasta) : null;
    if (
      Number.isNaN(desde.getTime()) ||
      (hasta && (Number.isNaN(hasta.getTime()) || hasta < desde))
    ) {
      throw new BadRequestException('Fechas de la beca inválidas.');
    }
    const beca = await this.prisma.beca.create({
      data: {
        tenantId,
        alumnoId: alumno.id,
        nombre,
        tipo,
        valor,
        tipos: tipos as TipoConcepto[],
        desde,
        hasta,
        motivo: dto.motivo ? String(dto.motivo).slice(0, 500) : null,
        aprobadaPorId: actor.id,
      },
    });
    // Una beca nueva aplica sola a los cargos futuros que no se han pagado (bloque 4); con «aplicarAPendientes»
    // también a los pendientes ya vencidos, como antes.
    const actualizados = await this.reaplicarBecas(tenantId, alumno.id, new Date(), !dto.aplicarAPendientes);
    await this.registrar(tenantId, actor, 'colegiaturas.beca', {
      becaId: beca.id,
      alumnoId: alumno.id,
      tipo,
      valor,
      actualizados,
    });
    return { ...beca, cargosActualizados: actualizados };
  }

  async desactivarBeca(tenantId: string, actor: UsuarioActual, becaId: string) {
    if (!['SUPER_ADMIN', 'ADMIN', 'DIRECTOR'].includes(actor.rol)) {
      throw new ForbiddenException('Las becas las autoriza administración o dirección.');
    }
    const beca = await this.prisma.beca.findFirst({ where: { id: becaId, tenantId } });
    if (!beca) throw new NotFoundException('Beca no encontrada');
    await this.prisma.beca.update({ where: { id: beca.id }, data: { activa: false } });
    const actualizados = await this.reaplicarBecas(tenantId, beca.alumnoId);
    await this.registrar(tenantId, actor, 'colegiaturas.beca-baja', { becaId, actualizados });
    return { desactivada: true, cargosActualizados: actualizados };
  }

  /**
   * Recalcula el descuento de los cargos pendientes de un alumno con sus becas
   * activas. No toca parcialidades (ya llevan el descuento dentro), ni cargos
   * con un pago en línea abierto (su monto ya se le mostró a la pasarela).
   */
  private async reaplicarBecas(tenantId: string, alumnoId: string, ahora = new Date(), soloFuturos = false) {
    return this.prisma.$transaction(async (tx) => {
      await candadoDeCobro(tx, tenantId);
      const [cargos, becas] = await Promise.all([
        tx.cargoFamilia.findMany({
          where: {
            tenantId,
            alumnoId,
            planId: null,
            ...(soloFuturos ? { venceEn: { gt: ahora } } : {}),
            concepto: { becable: true },
            OR: [
              { estado: 'PENDIENTE' },
              // Los que nacieron condonados por una beca completa se reconsideran.
              { estado: 'CONDONADO', motivoCondonacion: MOTIVO_BECA_COMPLETA },
            ],
            // Ni los que tienen un pago en línea cobrable: su monto ya lo vio la pasarela.
            lineas: {
              none: {
                pago: {
                  estado: 'PENDIENTE',
                  OR: [{ expiraEn: { gt: ahora } }, { expiraEn: null }],
                },
              },
            },
          },
          include: { concepto: { select: { tipo: true } } },
        }),
        tx.beca.findMany({ where: { tenantId, alumnoId, activa: true } }),
      ]);
      let n = 0;
      for (const c of cargos) {
        const beca = this.mejorBeca(becas, c.concepto.tipo, c.montoCentavos, c.venceEn);
        const descuento = beca?.descuento ?? 0;
        const completa = descuento >= c.montoCentavos;
        const estado = completa ? 'CONDONADO' : 'PENDIENTE';
        if (
          descuento === c.descuentoCentavos &&
          (beca?.id ?? null) === c.becaId &&
          estado === c.estado
        ) {
          continue;
        }
        const r = await tx.cargoFamilia.updateMany({
          where: { id: c.id, estado: c.estado },
          data: {
            descuentoCentavos: descuento,
            becaId: beca?.id ?? null,
            estado,
            motivoCondonacion: completa ? MOTIVO_BECA_COMPLETA : null,
          },
        });
        n += r.count;
      }
      return n;
    });
  }

  /** Los planes de cobro de estos cargos (los que nacieron de una inscripción, bloque 4). */
  private async planesDe(db: Tx | PrismaService, ids: Array<string | null>) {
    const unicos = [...new Set(ids.filter((x): x is string => Boolean(x)))];
    if (!unicos.length) return new Map<string, PlanCobro>();
    const planes = await db.planCobro.findMany({ where: { id: { in: unicos } } });
    return new Map(planes.map((p) => [p.id, p]));
  }

  /**
   * El desglose de un cargo: si nació de un plan de cobro, su recargo es el del plan (con la mensualidad y el tope
   * del colegio) y la colegiatura pagada con anticipación lleva el descuento por pronto pago. Si no, el de siempre.
   */
  private desgloseConPlan(
    c: { montoCentavos: number; descuentoCentavos: number; venceEn: Date; planCobroId: string | null },
    concepto: { aplicaRecargo: boolean; tipo: TipoConcepto },
    regla: ReglaRecargo,
    planes: Map<string, PlanCobro>,
    ahora: Date,
  ) {
    const plan = c.planCobroId ? planes.get(c.planCobroId) : undefined;
    if (!plan) return desglosar({ ...c, aplicaRecargo: concepto.aplicaRecargo }, regla, ahora);
    const reglaPlan: ReglaRecargo = {
      ...regla,
      modo: plan.recargoModo as ReglaRecargo['modo'],
      valor: plan.recargoValor,
      diasGracia: plan.recargoDiasGracia,
    };
    const neto = Math.max(0, c.montoCentavos - c.descuentoCentavos);
    const pronto =
      concepto.tipo === 'COLEGIATURA'
        ? descuentoProntoPago(neto, c.venceEn, ahora, plan.prontoPagoBps, plan.prontoPagoDias)
        : 0;
    return desglosar(
      { ...c, descuentoCentavos: c.descuentoCentavos + pronto, aplicaRecargo: concepto.aplicaRecargo },
      reglaPlan,
      ahora,
    );
  }

  // ─── Quién ve qué ───────────────────────────────────────────────────────

  /**
   * Alumnos cuyos cargos puede ver y pagar quien llama: el tutor, sus hijos;
   * el alumno universitario, solo él (en K-12 paga la familia); cobranza,
   * el alumno que pida. `null` = no puede.
   */
  async alumnosQuePuedePagar(tenantId: string, actor: UsuarioActual, alumnoId?: string) {
    if ((ROLES_COBRANZA as readonly string[]).includes(actor.rol)) {
      if (!alumnoId) return null;
      const a = await this.prisma.alumno.findFirst({
        where: { id: alumnoId, tenantId },
        select: { id: true },
      });
      return a ? [a.id] : null;
    }
    if (actor.rol === 'TUTOR') {
      let tutorId = actor.tutorId ?? null;
      if (!tutorId) {
        const u = await this.prisma.usuario.findUnique({
          where: { id: actor.id },
          select: { tutorId: true },
        });
        tutorId = u?.tutorId ?? null;
      }
      if (!tutorId) return null;
      const rel = await this.prisma.relacionTutorAlumno.findMany({
        where: { tutorId, alumno: { tenantId } },
        select: { alumnoId: true },
      });
      const ids = rel.map((r) => r.alumnoId);
      if (alumnoId) return ids.includes(alumnoId) ? [alumnoId] : null;
      return ids;
    }
    if (actor.rol === 'ALUMNO' && actor.alumnoId) {
      const a = await this.prisma.alumno.findFirst({
        where: { id: actor.alumnoId, tenantId, activo: true, nivel: 'UNIVERSIDAD' },
        select: { id: true },
      });
      if (!a || (alumnoId && alumnoId !== a.id)) return null;
      return [a.id];
    }
    return null;
  }

  async estadoDeCuenta(
    tenantId: string,
    actor: UsuarioActual,
    alumnoId?: string,
    ahora = new Date(),
  ) {
    const ids = await this.alumnosQuePuedePagar(tenantId, actor, alumnoId);
    if (!ids) throw new ForbiddenException('No puedes ver este estado de cuenta.');
    const [alumnos, config] = await Promise.all([
      this.prisma.alumno.findMany({
        where: { id: { in: ids }, tenantId },
        select: {
          id: true,
          persona: { select: { nombre: true } },
          grupo: { select: { nombre: true } },
          cargosFamilia: {
            where: {
              OR: [
                { estado: 'PENDIENTE' },
                {
                  estado: 'PAGADO',
                  pagadoEn: { gte: new Date(ahora.getTime() - 400 * 86_400_000) },
                },
              ],
            },
            include: {
              concepto: { select: { tipo: true, aplicaRecargo: true } },
              lineas: { where: { pago: { estado: 'PAGADO' } }, select: { pagoId: true } },
            },
            orderBy: [{ venceEn: 'asc' }, { id: 'asc' }],
            take: 1000,
          },
        },
      }),
      this.config(tenantId),
    ]);
    const regla = this.regla(config);
    const planes = await this.planesDe(
      this.prisma,
      alumnos.flatMap((a) => a.cargosFamilia.map((c) => c.planCobroId)),
    );
    let totalHoy = 0;
    let vencido = 0;
    const hijos = alumnos.map((a) => {
      const pendientes = a.cargosFamilia
        .filter((c) => c.estado === 'PENDIENTE')
        .map((c) => {
          const d = this.desgloseConPlan(c, c.concepto, regla, planes, ahora);
          totalHoy += d.totalCentavos;
          if (d.vencido) vencido += d.totalCentavos;
          return {
            id: c.id,
            descripcion: c.descripcion,
            tipo: c.concepto.tipo,
            venceEn: c.venceEn,
            moneda: c.moneda,
            parcialidad: c.parcialidad,
            ...d,
          };
        });
      const pagados = a.cargosFamilia
        .filter((c) => c.estado === 'PAGADO')
        .map((c) => ({
          id: c.id,
          descripcion: c.descripcion,
          pagadoEn: c.pagadoEn,
          pagoId: c.lineas[0]?.pagoId ?? null,
          montoCentavos: c.montoCentavos - c.descuentoCentavos,
        }))
        .reverse();
      return {
        alumnoId: a.id,
        nombre: a.persona?.nombre ?? null,
        grupo: a.grupo?.nombre ?? null,
        pendientes,
        pagados,
      };
    });
    const cuentas = await this.prisma.cuentaCobroColegio.findMany({
      where: { tenantId, estado: 'ACTIVA', cobrosHabilitados: true },
      select: { proveedor: true },
    });
    return {
      hijos,
      totalHoyCentavos: totalHoy,
      vencidoCentavos: vencido,
      mediosEnLinea: cuentas.map((c) => c.proveedor),
      regla: { recargo: regla.modo !== 'NINGUNO', diasGracia: regla.diasGracia },
    };
  }

  /**
   * Lo que se cobra hoy por estos cargos. Todos del plantel, pendientes, de la
   * misma moneda y de alumnos que quien paga puede pagar.
   */
  async lineasParaCobrar(
    tenantId: string,
    cargoIds: string[],
    alumnosPermitidos: string[] | 'TODOS',
    ahora = new Date(),
    db: Tx | PrismaService = this.prisma,
  ) {
    if (!Array.isArray(cargoIds)) throw new BadRequestException('Elige de 1 a 24 cargos.');
    const ids = [...new Set(cargoIds.map(String))];
    if (ids.length < 1 || ids.length > 24) throw new BadRequestException('Elige de 1 a 24 cargos.');
    const [cargos, config] = await Promise.all([
      db.cargoFamilia.findMany({
        where: { id: { in: ids }, tenantId },
        include: { concepto: { select: { aplicaRecargo: true, tipo: true } } },
      }),
      this.config(tenantId),
    ]);
    if (cargos.length !== ids.length)
      throw new NotFoundException('Algún cargo no existe en este plantel.');
    if (
      alumnosPermitidos !== 'TODOS' &&
      cargos.some((c) => !alumnosPermitidos.includes(c.alumnoId))
    ) {
      throw new ForbiddenException('Algún cargo no es de tus hijos.');
    }
    const noPendiente = cargos.find((c) => c.estado !== 'PENDIENTE');
    if (noPendiente) {
      throw new ConflictException(`«${noPendiente.descripcion}» ya no está pendiente. Recarga.`);
    }
    const monedas = new Set(cargos.map((c) => c.moneda));
    if (monedas.size !== 1) throw new BadRequestException('No se mezclan monedas en un pago.');
    const regla = this.regla(config);
    const planes = await this.planesDe(db, cargos.map((c) => c.planCobroId));
    const lineas: Linea[] = cargos.map((c) => {
      const d = this.desgloseConPlan(c, c.concepto, regla, planes, ahora);
      return {
        cargoId: c.id,
        alumnoId: c.alumnoId,
        descripcion: c.descripcion,
        baseCentavos: d.baseCentavos,
        descuentoCentavos: d.descuentoCentavos,
        recargoCentavos: d.recargoCentavos,
        totalCentavos: d.totalCentavos,
      };
    });
    const total = lineas.reduce((s, l) => s + l.totalCentavos, 0);
    if (total <= 0) throw new BadRequestException('No hay nada que cobrar en estos cargos.');
    return { lineas, totalCentavos: total, moneda: [...monedas][0], config };
  }

  /**
   * Marca pagado un pago y sus cargos, dentro de la transacción de quien
   * llama. Le da su folio consecutivo. Si algún cargo ya estaba pagado por
   * otra vía, el pago queda marcado para devolución.
   */
  async saldar(tx: Tx, pagoId: string, tenantId: string, ahora: Date) {
    const lineas = await tx.pagoColegioLinea.findMany({
      where: { pagoId },
      select: { cargoId: true },
    });
    // Un pago sin cargos (p. ej. el alumno se borró) no salda nada: se devuelve.
    let yaPagados = lineas.length === 0 ? 1 : 0;
    for (const l of lineas) {
      const r = await tx.cargoFamilia.updateMany({
        where: { id: l.cargoId, tenantId, estado: 'PENDIENTE' },
        data: { estado: 'PAGADO', pagadoEn: ahora },
      });
      if (r.count !== 1) yaPagados++;
    }
    const cfg = await tx.configCobroColegio.upsert({
      where: { tenantId },
      update: { ultimoFolio: { increment: 1 } },
      create: { tenantId, ultimoFolio: 1 },
    });
    await tx.pagoColegio.update({
      where: { id: pagoId },
      data: { folio: cfg.ultimoFolio, requiereDevolucion: yaPagados > 0 },
    });
    return { folio: cfg.ultimoFolio, requiereDevolucion: yaPagados > 0 };
  }

  // ─── Caja ───────────────────────────────────────────────────────────────

  async registrarPagoCaja(
    tenantId: string,
    actor: UsuarioActual,
    dto: { cargoIds?: string[]; medio?: string; referencia?: string; recibidoCentavos?: number },
    ahora = new Date(),
  ) {
    this.exigirCobranza(actor);
    if (!MEDIOS_CAJA.includes(dto.medio as (typeof MEDIOS_CAJA)[number])) {
      throw new BadRequestException('Medio en caja: EFECTIVO, TRANSFERENCIA o TERMINAL.');
    }
    const referencia = dto.referencia ? String(dto.referencia).trim().slice(0, 80) : null;
    if (dto.medio !== 'EFECTIVO' && !referencia) {
      throw new BadRequestException('Anota la referencia de la transferencia o del voucher.');
    }
    if (!Array.isArray(dto.cargoIds)) throw new BadRequestException('Elige de 1 a 24 cargos.');
    const ids = dto.cargoIds.map(String);
    const resultado = await this.prisma.$transaction(async (tx) => {
      await candadoDeCobro(tx, tenantId);
      // Sin pagos en línea cobrables sobre estos cargos: si no, entraría dos veces.
      if ((await this.pagosAbiertosDe(tenantId, ids, tx, ahora)).length) {
        throw new ConflictException(
          'La familia tiene un pago en línea abierto por alguno de estos cargos. Espera a que venza o se acredite.',
        );
      }
      const { lineas, totalCentavos, moneda } = await this.lineasParaCobrar(
        tenantId,
        ids,
        'TODOS',
        ahora,
        tx,
      );
      const recibido = Number(dto.recibidoCentavos ?? totalCentavos);
      if (!Number.isInteger(recibido) || recibido < totalCentavos) {
        throw new BadRequestException(
          `El total es ${(totalCentavos / 100).toFixed(2)}: lo recibido no alcanza.`,
        );
      }
      if (dto.medio !== 'EFECTIVO' && recibido !== totalCentavos) {
        throw new BadRequestException('Por transferencia o terminal se registra el total exacto.');
      }
      const pago = await tx.pagoColegio.create({
        data: {
          tenantId,
          medio: dto.medio as (typeof MEDIOS_CAJA)[number],
          estado: 'PAGADO',
          montoCentavos: totalCentavos,
          moneda,
          // La cajera queda en el cobro: sale en el recibo, en el historial y en su corte.
          usuarioId: actor.id,
          idempotencyKey: `caja:${randomBytes(9).toString('hex')}`,
          referenciaExterna: referencia,
          // Lo que entregó quien paga, solo si la cajera lo anotó: el recibo enseña recibido y cambio.
          recibidoCentavos:
            dto.medio === 'EFECTIVO' && dto.recibidoCentavos !== undefined ? recibido : null,
          pagadoEn: ahora,
          lineas: { create: lineas.map(({ alumnoId: _a, descripcion: _d, ...l }) => l) },
        },
      });
      const s = await this.saldar(tx, pago.id, tenantId, ahora);
      if (s.requiereDevolucion)
        throw new ConflictException('Algún cargo se acaba de pagar por otra vía. Recarga.');
      return { pago, folio: s.folio, totalCentavos, recibido };
    });
    await this.registrar(tenantId, actor, 'colegiaturas.caja', {
      pagoId: resultado.pago.id,
      medio: dto.medio,
      montoCentavos: resultado.totalCentavos,
      cargos: ids.length,
    });
    return {
      pagoId: resultado.pago.id,
      folio: folioRecibo(resultado.folio),
      totalCentavos: resultado.totalCentavos,
      cambioCentavos: resultado.recibido - resultado.totalCentavos,
    };
  }

  // ─── Recibo, historial, corte y anulación ───────────────────────────────

  /** Nombre de cada usuario por id, de un solo golpe. Ids vacíos o repetidos no cuentan. */
  private async nombresDe(ids: Array<string | null | undefined>) {
    const unicos = [...new Set(ids.filter((i): i is string => !!i))];
    if (!unicos.length) return new Map<string, string>();
    const filas = await this.prisma.usuario.findMany({
      where: { id: { in: unicos } },
      select: { id: true, nombre: true },
    });
    return new Map(filas.map((u) => [u.id, u.nombre]));
  }

  async recibo(tenantId: string, actor: UsuarioActual, pagoId: string) {
    const pago = await this.prisma.pagoColegio.findFirst({
      where: { id: pagoId, tenantId },
      include: {
        tenant: { select: { nombre: true } },
        lineas: {
          include: {
            cargo: {
              select: {
                alumnoId: true,
                descripcion: true,
                alumno: { select: { persona: { select: { nombre: true } } } },
              },
            },
          },
        },
      },
    });
    if (!pago) throw new NotFoundException('Pago no encontrado');
    if (!(ROLES_COBRANZA as readonly string[]).includes(actor.rol)) {
      const permitidos = await this.alumnosQuePuedePagar(tenantId, actor);
      if (
        !permitidos ||
        pago.lineas.length === 0 ||
        pago.lineas.some((l) => !permitidos.includes(l.cargo.alumnoId))
      ) {
        throw new ForbiddenException('No puedes ver este recibo.');
      }
    }
    // Un recibo anulado se puede volver a ver (y a imprimir): lleva su sello de ANULADO.
    if ((pago.estado !== 'PAGADO' && pago.estado !== 'ANULADO') || pago.folio === null) {
      throw new BadRequestException('Este pago todavía no se acredita.');
    }
    const deCaja = esMedioDeCaja(pago.medio);
    const nombres = await this.nombresDe([deCaja ? pago.usuarioId : null, pago.anuladoPorId]);
    const recibido = pago.recibidoCentavos;
    return {
      folio: folioRecibo(pago.folio),
      estado: pago.estado,
      colegio: pago.tenant.nombre,
      pagadoEn: pago.pagadoEn,
      medio: pago.medio,
      referencia: pago.referenciaExterna,
      moneda: pago.moneda,
      totalCentavos: pago.montoCentavos,
      // Quién cobró: solo en la ventanilla (en línea, el «usuario» es la familia que pagó).
      cajero: deCaja && pago.usuarioId ? (nombres.get(pago.usuarioId) ?? null) : null,
      recibidoCentavos: deCaja && recibido !== null ? recibido : null,
      cambioCentavos: deCaja && recibido !== null ? Math.max(0, recibido - pago.montoCentavos) : null,
      anulacion:
        pago.estado === 'ANULADO'
          ? {
              en: pago.anuladoEn,
              por: pago.anuladoPorId ? (nombres.get(pago.anuladoPorId) ?? null) : null,
              motivo: pago.motivoAnulacion,
            }
          : null,
      lineas: pago.lineas.map((l) => ({
        alumno: l.cargo.alumno.persona?.nombre ?? null,
        descripcion: l.cargo.descripcion,
        baseCentavos: l.baseCentavos,
        descuentoCentavos: l.descuentoCentavos,
        recargoCentavos: l.recargoCentavos,
        totalCentavos: l.totalCentavos,
      })),
      leyenda: 'Recibo de pago. No es comprobante fiscal: la factura la emite el colegio.',
    };
  }

  /** Las personas que han cobrado en la ventanilla del plantel: el filtro «Cobró» del historial y del corte. */
  private async cajerasDelPlantel(tenantId: string) {
    const filas = await this.prisma.pagoColegio.groupBy({
      by: ['usuarioId'],
      where: {
        tenantId,
        medio: { in: [...MEDIOS_DE_CAJA] },
        estado: { in: ['PAGADO', 'ANULADO'] },
        usuarioId: { not: null },
      },
      _count: { _all: true },
    });
    const nombres = await this.nombresDe(filas.map((c) => c.usuarioId));
    return filas
      .filter((c) => c.usuarioId)
      .map((c) => ({
        id: c.usuarioId as string,
        nombre: nombres.get(c.usuarioId as string) ?? 'Cajera',
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX'));
  }

  /**
   * «2026-12-05» es un día completo del colegio (de 00:00 a 00:00 de su zona);
   * cualquier otra cosa se toma como instante. Inválido → null (no filtra).
   */
  private instanteDeFiltro(valor: string | undefined, extremo: 'desde' | 'hasta'): Date | null {
    const t = String(valor ?? '').trim();
    if (!t) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(t)) {
      const v = ventanaDelDia(t, zonaEscolar());
      return extremo === 'desde' ? v.inicio : v.fin;
    }
    const d = new Date(t);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  /** La fila de un cobro como la ve la pantalla: quién cobró, de quién, y si esta persona puede anularlo. */
  private async filasDePagos(
    actor: UsuarioActual,
    pagos: Array<{
      id: string;
      folio: number | null;
      medio: PagoColegioMedio;
      estado: string;
      montoCentavos: number;
      recibidoCentavos: number | null;
      pagadoEn: Date | null;
      creadoEn: Date;
      referenciaExterna: string | null;
      usuarioId: string | null;
      anuladoEn: Date | null;
      anuladoPorId: string | null;
      motivoAnulacion: string | null;
      lineas: Array<{
        totalCentavos: number;
        cargo: { descripcion: string; alumno: { persona: { nombre: string } | null } };
      }>;
    }>,
  ) {
    const nombres = await this.nombresDe(
      pagos.flatMap((p) => [esMedioDeCaja(p.medio) ? p.usuarioId : null, p.anuladoPorId]),
    );
    const quien = { id: actor.id, rolReal: actor.rolReal ?? actor.rol };
    return pagos.map((p) => {
      const deCaja = esMedioDeCaja(p.medio);
      const decision = puedeAnularCobro(quien, p);
      return {
        id: p.id,
        folio: p.folio === null ? null : folioRecibo(p.folio),
        medio: p.medio,
        estado: p.estado,
        montoCentavos: p.montoCentavos,
        recibidoCentavos: deCaja ? p.recibidoCentavos : null,
        pagadoEn: p.pagadoEn,
        creadoEn: p.creadoEn,
        referencia: p.referenciaExterna,
        // Quién cobró: solo en la ventanilla. En línea no hubo cajera.
        cajero:
          deCaja && p.usuarioId ? { id: p.usuarioId, nombre: nombres.get(p.usuarioId) ?? null } : null,
        alumnos: [
          ...new Set(p.lineas.map((l) => l.cargo.alumno.persona?.nombre).filter((n): n is string => !!n)),
        ],
        conceptos: p.lineas.map((l) => l.cargo.descripcion),
        anulacion:
          p.estado === 'ANULADO'
            ? {
                en: p.anuladoEn,
                por: p.anuladoPorId ? { id: p.anuladoPorId, nombre: nombres.get(p.anuladoPorId) ?? null } : null,
                motivo: p.motivoAnulacion,
              }
            : null,
        puedeAnular: decision.puede,
        razonNoAnular: decision.puede ? null : decision.razon,
      };
    });
  }

  /**
   * Historial de pagos con filtros y páginas. Sin `estado` trae lo cobrado y
   * lo anulado (los pagos en línea sin acreditar no son cobros todavía).
   */
  async pagos(
    tenantId: string,
    actor: UsuarioActual,
    f: {
      desde?: string;
      hasta?: string;
      estado?: string;
      medio?: string;
      alumnoId?: string;
      q?: string;
      cajeroId?: string;
      pagina?: number | string;
      porPagina?: number | string;
    },
    ahora = new Date(),
  ) {
    this.exigirCobranza(actor);
    const ESTADOS = ['PENDIENTE', 'PAGADO', 'CANCELADO', 'FALLIDO', 'ANULADO'];
    const MEDIOS = [...MEDIOS_DE_CAJA, 'STRIPE', 'MERCADOPAGO'];
    if (f.estado && f.estado !== 'TODOS' && !ESTADOS.includes(f.estado)) {
      throw new BadRequestException('Estado de pago desconocido.');
    }
    if (f.medio && !MEDIOS.includes(f.medio)) throw new BadRequestException('Medio de pago desconocido.');
    const pagina = Math.max(1, Math.trunc(Number(f.pagina) || 1));
    const porPagina = Math.min(100, Math.max(1, Math.trunc(Number(f.porPagina) || 25)));

    const where: Prisma.PagoColegioWhereInput = { tenantId };
    if (f.estado === 'TODOS') {
      // sin filtro de estado
    } else if (f.estado) where.estado = f.estado as never;
    else where.estado = { in: ['PAGADO', 'ANULADO'] };
    if (f.medio) where.medio = f.medio as never;
    if (f.cajeroId) {
      where.usuarioId = String(f.cajeroId);
      where.medio = f.medio ? (f.medio as never) : { in: [...MEDIOS_DE_CAJA] };
    }
    // Las fechas miden cuándo se pagó; un pago aún abierto en línea no tiene fecha de pago y se mide por su alta.
    const campoFecha = !f.estado || f.estado === 'PAGADO' || f.estado === 'ANULADO' ? 'pagadoEn' : 'creadoEn';
    const desde = this.instanteDeFiltro(f.desde, 'desde');
    const hasta = this.instanteDeFiltro(f.hasta, 'hasta');
    if (desde || hasta) {
      where[campoFecha] = { ...(desde ? { gte: desde } : {}), ...(hasta ? { lt: hasta } : {}) };
    }
    const condiciones: Prisma.PagoColegioWhereInput[] = [];
    if (f.alumnoId) {
      condiciones.push({ lineas: { some: { cargo: { alumnoId: String(f.alumnoId) } } } });
    }
    const q = String(f.q ?? '').trim().slice(0, 80);
    if (q) {
      // «R-000657», «657» o parte del nombre del alumno.
      const folio = /^r?-?\s*0*(\d{1,9})$/i.exec(q);
      condiciones.push({
        OR: [
          ...(folio ? [{ folio: Number(folio[1]) }] : []),
          {
            lineas: {
              some: {
                cargo: { alumno: { persona: { nombre: { contains: q, mode: 'insensitive' as const } } } },
              },
            },
          },
        ],
      });
    }
    if (condiciones.length) where.AND = condiciones;

    const [total, filas, resumen, cajeros] = await Promise.all([
      this.prisma.pagoColegio.count({ where }),
      this.prisma.pagoColegio.findMany({
        where,
        select: {
          id: true,
          folio: true,
          medio: true,
          estado: true,
          montoCentavos: true,
          recibidoCentavos: true,
          pagadoEn: true,
          creadoEn: true,
          referenciaExterna: true,
          usuarioId: true,
          anuladoEn: true,
          anuladoPorId: true,
          motivoAnulacion: true,
          lineas: {
            select: {
              totalCentavos: true,
              cargo: {
                select: {
                  descripcion: true,
                  alumno: { select: { persona: { select: { nombre: true } } } },
                },
              },
            },
          },
        },
        orderBy: [{ pagadoEn: { sort: 'desc', nulls: 'last' } }, { creadoEn: 'desc' }, { id: 'desc' }],
        skip: (pagina - 1) * porPagina,
        take: porPagina,
      }),
      // El total de lo que se filtró (no solo de la página): lo cobrado y lo anulado, por separado.
      this.prisma.pagoColegio.groupBy({
        by: ['estado'],
        where,
        _sum: { montoCentavos: true },
        _count: { _all: true },
      }),
      this.cajerasDelPlantel(tenantId),
    ]);
    const suma = (estado: string) => {
      const r = resumen.find((x) => x.estado === estado);
      return { pagos: r?._count._all ?? 0, centavos: r?._sum.montoCentavos ?? 0 };
    };
    return {
      items: await this.filasDePagos(actor, filas),
      total,
      pagina,
      porPagina,
      paginas: Math.max(1, Math.ceil(total / porPagina)),
      totales: { cobrados: suma('PAGADO'), anulados: suma('ANULADO') },
      cajeros,
    };
  }

  /**
   * Corte de un día de caja: lo cobrado por medio, quién lo cobró, lo anulado
   * aparte y la lista de cobros. Mide el día del colegio (no el de Greenwich).
   */
  async corte(
    tenantId: string,
    actor: UsuarioActual,
    f: { dia?: string; cajeroId?: string },
    ahora = new Date(),
  ) {
    this.exigirCobranza(actor);
    const zona = zonaEscolar();
    const dia = String(f.dia ?? '').trim() || hoyEnZona({ ahora, zona });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || Number.isNaN(Date.parse(`${dia}T00:00:00Z`))) {
      throw new BadRequestException('El día del corte va como AAAA-MM-DD.');
    }
    const ventana = ventanaDelDia(dia, zona);
    const TOPE = 2000;
    const cajeroId = f.cajeroId ? String(f.cajeroId) : null;
    const filas = await this.prisma.pagoColegio.findMany({
      where: {
        tenantId,
        ...(cajeroId ? { usuarioId: cajeroId, medio: { in: [...MEDIOS_DE_CAJA] } } : {}),
        OR: [
          { estado: { in: ['PAGADO', 'ANULADO'] }, pagadoEn: { gte: ventana.inicio, lt: ventana.fin } },
          { estado: 'ANULADO', anuladoEn: { gte: ventana.inicio, lt: ventana.fin } },
        ],
      },
      select: {
        id: true,
        folio: true,
        medio: true,
        estado: true,
        montoCentavos: true,
        recibidoCentavos: true,
        pagadoEn: true,
        creadoEn: true,
        referenciaExterna: true,
        usuarioId: true,
        anuladoEn: true,
        anuladoPorId: true,
        motivoAnulacion: true,
        lineas: {
          select: {
            totalCentavos: true,
            cargo: {
              select: {
                descripcion: true,
                alumno: { select: { persona: { select: { nombre: true } } } },
              },
            },
          },
        },
      },
      orderBy: { creadoEn: 'asc' },
      take: TOPE + 1,
    });
    const truncado = filas.length > TOPE;
    const recortadas = truncado ? filas.slice(0, TOPE) : filas;
    const armado = armarCorte(
      recortadas.map((p) => ({ ...p, estado: p.estado as 'PAGADO' | 'ANULADO' })),
      ventana,
    );
    const [cobrados, anulados, tenant, generadoPor, cajeras] = await Promise.all([
      this.filasDePagos(actor, armado.cobrados),
      this.filasDePagos(actor, armado.anulados),
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { nombre: true } }),
      this.nombresDe([actor.id]),
      this.cajerasDelPlantel(tenantId),
    ]);
    const nombres = await this.nombresDe(armado.porCajero.map((c) => c.cajeroId));
    return {
      dia,
      desde: ventana.inicio,
      hasta: ventana.fin,
      colegio: tenant?.nombre ?? '',
      cajeroId,
      cajeros: cajeras,
      generadoEn: ahora,
      generadoPor: { id: actor.id, nombre: generadoPor.get(actor.id) ?? actor.nombre ?? null },
      truncado,
      porMedio: armado.porMedio,
      porCajero: armado.porCajero.map((c) => ({
        ...c,
        nombre: c.cajeroId ? (nombres.get(c.cajeroId) ?? 'Cajera') : 'Sin cajera',
      })),
      totales: armado.totales,
      // Las filas llevan el aviso de «anulado después» / «de otro día» que armó el corte.
      pagos: cobrados.map((c, i) => ({ ...c, anuladoDespues: armado.cobrados[i].anuladoDespues })),
      anulados: anulados.map((c, i) => ({ ...c, deOtroDia: armado.anulados[i].deOtroDia })),
    };
  }

  /**
   * Anula un cobro de caja con motivo. El pago NO se borra: queda ANULADO con
   * quién, cuándo y por qué (y conserva su folio en la serie), y los cargos que
   * saldó vuelven a PENDIENTE para que se puedan cobrar bien. Quién puede
   * hacerlo: `puedeAnularCobro` (dominio/caja.ts).
   */
  async anular(tenantId: string, actor: UsuarioActual, pagoId: string, motivo: string, ahora = new Date()) {
    this.exigirCobranza(actor);
    // Solo administración (Adam, 05-12-2026): antes que el motivo y que cualquier consulta, para que ni
    // siquiera se entere de si el cobro existe.
    if (!puedeAnularPorRol(actor.rolReal ?? actor.rol)) throw new ForbiddenException(RAZON_SOLO_ADMINISTRACION);
    const limpio = String(motivo ?? '').trim().slice(0, 500);
    if (limpio.length < MINIMO_MOTIVO_ANULACION) {
      throw new BadRequestException(`Escribe el motivo (${MINIMO_MOTIVO_ANULACION} letras o más).`);
    }
    const resultado = await this.prisma.$transaction(async (tx) => {
      await candadoDeCobro(tx, tenantId);
      const pago = await tx.pagoColegio.findFirst({
        where: { id: pagoId, tenantId },
        include: { lineas: { select: { cargoId: true } } },
      });
      if (!pago) throw new NotFoundException('Pago no encontrado');
      const decision = puedeAnularCobro({ id: actor.id, rolReal: actor.rolReal ?? actor.rol }, pago);
      if (!decision.puede) {
        throw pago.estado === 'ANULADO'
          ? new ConflictException(decision.razon)
          : new ForbiddenException(decision.razon);
      }
      // El cambio de estado es condicional: dos personas anulando a la vez, una sola gana.
      const r = await tx.pagoColegio.updateMany({
        where: { id: pago.id, tenantId, estado: 'PAGADO' },
        data: {
          estado: 'ANULADO',
          anuladoEn: ahora,
          anuladoPorId: actor.id,
          motivoAnulacion: limpio,
        },
      });
      if (r.count !== 1) throw new ConflictException('El cobro cambió mientras tanto; recarga.');
      // Los cargos que este pago saldó vuelven a deberse (con su recargo de hoy, lo calcula el servidor).
      const cargosIds = pago.lineas.map((l) => l.cargoId);
      const reabiertos = await tx.cargoFamilia.updateMany({
        where: { id: { in: cargosIds }, tenantId, estado: 'PAGADO' },
        data: { estado: 'PENDIENTE', pagadoEn: null },
      });
      if (reabiertos.count !== cargosIds.length) {
        throw new ConflictException(
          'Algún cargo de este cobro ya no está pagado (cambió por otra vía). Revísalo antes de anular.',
        );
      }
      return { pago, cargos: reabiertos.count };
    });
    await this.registrar(tenantId, actor, 'colegiaturas.anular', {
      pagoId,
      folio: resultado.pago.folio === null ? null : folioRecibo(resultado.pago.folio),
      medio: resultado.pago.medio,
      montoCentavos: resultado.pago.montoCentavos,
      cobradoPorId: resultado.pago.usuarioId,
      cargosReabiertos: resultado.cargos,
      // El motivo es del colegio, no de un menor: se guarda completo para la auditoría.
      motivo: limpio,
    });
    return {
      anulado: true,
      folio: resultado.pago.folio === null ? null : folioRecibo(resultado.pago.folio),
      cargosReabiertos: resultado.cargos,
    };
  }

  /** Lo cobrado en un rango (por medio y concepto) y la morosidad de hoy por grupo. */
  async reporte(
    tenantId: string,
    actor: UsuarioActual,
    desde: Date,
    hasta: Date,
    ahora = new Date(),
  ) {
    this.exigirCobranza(actor);
    if (Number.isNaN(desde.getTime()) || Number.isNaN(hasta.getTime()) || hasta <= desde) {
      throw new BadRequestException('Rango de fechas inválido.');
    }
    const [porMedio, lineas, vencidos] = await Promise.all([
      this.prisma.pagoColegio.groupBy({
        by: ['medio'],
        where: { tenantId, estado: 'PAGADO', pagadoEn: { gte: desde, lt: hasta } },
        _sum: { montoCentavos: true, comisionCentavos: true },
        _count: { _all: true },
      }),
      this.prisma.pagoColegioLinea.findMany({
        where: { pago: { tenantId, estado: 'PAGADO', pagadoEn: { gte: desde, lt: hasta } } },
        select: {
          totalCentavos: true,
          recargoCentavos: true,
          cargo: { select: { concepto: { select: { tipo: true } } } },
        },
        take: 50_000,
      }),
      this.prisma.cargoFamilia.findMany({
        where: { tenantId, estado: 'PENDIENTE', venceEn: { lt: ahora } },
        select: {
          alumnoId: true,
          montoCentavos: true,
          descuentoCentavos: true,
          alumno: { select: { grupo: { select: { id: true, nombre: true } } } },
        },
        take: 50_000,
      }),
    ]);
    const porConcepto: Record<string, number> = {};
    let recargos = 0;
    for (const l of lineas) {
      porConcepto[l.cargo.concepto.tipo] =
        (porConcepto[l.cargo.concepto.tipo] ?? 0) + l.totalCentavos;
      recargos += l.recargoCentavos;
    }
    const grupos = new Map<string, { grupo: string; alumnos: Set<string>; centavos: number }>();
    for (const c of vencidos) {
      const k = c.alumno.grupo?.id ?? 'sin-grupo';
      const g = grupos.get(k) ?? {
        grupo: c.alumno.grupo?.nombre ?? 'Sin grupo',
        alumnos: new Set(),
        centavos: 0,
      };
      g.alumnos.add(c.alumnoId);
      g.centavos += c.montoCentavos - c.descuentoCentavos;
      grupos.set(k, g);
    }
    return {
      cobrado: porMedio.map((m) => ({
        medio: m.medio,
        pagos: m._count._all,
        centavos: m._sum.montoCentavos ?? 0,
        comisionCentavos: m._sum.comisionCentavos ?? 0,
      })),
      porConcepto,
      recargosCentavos: recargos,
      morosidad: [...grupos.values()]
        .map((g) => ({ grupo: g.grupo, alumnos: g.alumnos.size, centavos: g.centavos }))
        .sort((a, b) => b.centavos - a.centavos),
    };
  }

  private async registrar(
    tenantId: string,
    actor: UsuarioActual,
    accion: string,
    detalle: unknown,
  ) {
    await this.bitacora
      .registrar({
        usuario: actor,
        tenantId: actor.tenantId ?? tenantId,
        accion,
        metodo: 'SERVICIO',
        ruta: `/api/tenants/${tenantId}/colegiaturas`,
        exito: true,
        codigo: 200,
        duracionMs: 0,
        detalle,
      })
      .catch(() => undefined);
  }
}
