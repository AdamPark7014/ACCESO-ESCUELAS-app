import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { SoporteService } from '../auth/soporte.service';
import { ConsolaService, type AltaEscuela } from '../consola/consola.service';
import { fechaEnZona, zonaEscolar } from '../escuela/dominio/zona-escolar';
import { PrismaService } from '../prisma/prisma.service';
import {
  crearAdaptador,
  ErrorDeContrato,
  huella,
  type AltaCliente,
  type CambioCliente,
  type ClienteRemoto,
  type EnlaceSoporte,
  type Manejadores,
  type Movimiento,
  type PeticionEntrante,
  type PuntoMetrica,
  type Respuesta,
} from './contrato';
import { MANIFIESTO } from './manifiesto';

/**
 * Adaptador `/control/v1` para la consola central de Zynora.
 *
 * Traduce el contrato a llamadas de `ConsolaService` (alta, editar, escuelas),
 * sin tocarlo: la lógica de negocio sigue allá. La consola firma cada comando
 * con Ed25519; aquí solo se guarda su llave PÚBLICA (CONTROL_LLAVE_CONSOLA).
 *
 * Quién actúa: `ConsolaService` pide un SUPER_ADMIN real (con 2FA fuera de
 * desarrollo). CONTROL_ACTOR_ID es el id de ese usuario; todo lo que haga la
 * consola queda en la bitácora a su nombre. Sin estas variables las rutas
 * responden 503 y no hacen nada.
 */
@Injectable()
export class ControlService {
  private readonly logger = new Logger(ControlService.name);
  private manejar: ((p: PeticionEntrante) => Promise<Respuesta>) | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly consola: ConsolaService,
    private readonly soporte: SoporteService,
  ) {}

  private adaptador() {
    if (this.manejar) return this.manejar;
    const pem = (process.env.CONTROL_LLAVE_CONSOLA ?? '').replace(/\\n/g, '\n').trim();
    if (!pem || !process.env.CONTROL_ACTOR_ID) return null;
    let id: string;
    try {
      id = huella(pem);
    } catch {
      this.logger.error('CONTROL_LLAVE_CONSOLA no es una llave pública Ed25519 en PEM.');
      return null;
    }
    this.manejar = crearAdaptador({ manifiesto: MANIFIESTO, llavesConsola: { [id]: pem }, manejadores: this.manejadores() });
    return this.manejar;
  }

  async atender(p: PeticionEntrante): Promise<Respuesta> {
    const m = this.adaptador();
    if (!m) return { estado: 503, cuerpo: { error: 'sin-configurar', mensaje: 'La conexión con la consola central no está configurada.' } };
    return m(p);
  }

  /** El SUPER_ADMIN a cuyo nombre actúa la consola. */
  private async actor(): Promise<UsuarioActual> {
    const id = process.env.CONTROL_ACTOR_ID ?? '';
    const u = await this.prisma.usuario.findUnique({ where: { id }, select: { id: true, email: true, nombre: true, rol: true, activo: true, tenantId: true } });
    if (!u || !u.activo || u.rol !== 'SUPER_ADMIN') {
      throw new ErrorDeContrato(503, 'sin-actor', 'CONTROL_ACTOR_ID no es un SUPER_ADMIN activo.');
    }
    // Solo se llega aquí después de que el adaptador verificó la firma.
    return { id: u.id, email: u.email, nombre: u.nombre, rol: u.rol, tenantId: u.tenantId, firmadoPorConsola: true };
  }

  /** Errores de Nest → errores del contrato (con su mensaje, que ya es para personas). */
  private async traducir<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof ErrorDeContrato) throw e;
      if (e instanceof BadRequestException) throw new ErrorDeContrato(422, 'validacion', e.message);
      if (e instanceof ConflictException) throw new ErrorDeContrato(409, 'conflicto', e.message);
      if (e instanceof NotFoundException) throw new ErrorDeContrato(404, 'no-existe', e.message);
      if (e instanceof ForbiddenException) throw new ErrorDeContrato(503, 'sin-actor', e.message);
      throw e;
    }
  }

  private manejadores(): Manejadores {
    return {
      alta: (d) => this.traducir(() => this.alta(d)),
      obtener: (id) => this.traducir(() => this.obtener(id)),
      listar: (cursor, limite) => this.traducir(() => this.listar(cursor, limite)),
      cambiar: (id, c) => this.traducir(() => this.cambiar(id, c)),
      libro: (cursor, limite) => this.libro(cursor, limite),
      metricas: (id, desde, hasta) => this.metricas(id, desde, hasta),
      soporte: (id, quien) => this.traducir(() => this.soporteEnlace(id, quien)),
    };
  }

  /** «Entrar con un clic»: enlace de un solo uso (5 min) a esa escuela, a nombre del actor. */
  async soporteEnlace(id: string, quien: string): Promise<EnlaceSoporte> {
    const actor = await this.actor();
    const base = process.env.PUBLIC_WEB_URL || 'http://localhost:3000';
    return this.soporte.emitir(actor.id, id, quien, base);
  }

  async alta(d: AltaCliente): Promise<ClienteRemoto> {
    const actor = await this.actor();
    const c = d.campos as Record<string, unknown>;
    const marca = (c.marca ?? {}) as { nombreCorto?: string; color?: string };
    const controlEscolar = c.controlEscolar as { nombre?: string; correo?: string } | undefined;
    try {
      const r = await this.consola.alta(actor, {
        nombre: d.nombre,
        slug: c.slug as string,
        nombreCorto: marca.nombreCorto ?? null,
        colorPrimario: marca.color ?? null,
        politicaCobro: c.politicaCobro as string,
        montoAnualCentavos: c.cuotaAnualCentavos as number,
        comisionBps: c.comisionBps as number,
        ciclo: { nombre: c.cicloNombre as string, inicia: c.cicloInicio as string, termina: c.cicloFin as string },
        admin: { nombre: d.admin.nombre, email: d.admin.correo },
        // Alta sin código (07-12-2026): sin niveles, ConsolaService toma los de la plantilla.
        plantilla: (c.plantilla as string | undefined) ?? null,
        niveles: (c.niveles as AltaEscuela['niveles']) ?? null,
        alumnosContratados: (c.alumnosContratados as number | undefined) ?? null,
        cct: (c.cct as string | undefined) ?? null,
        controlEscolar: controlEscolar?.correo
          ? { nombre: controlEscolar.nombre, email: controlEscolar.correo }
          : null,
      });
      if (typeof c.comisionMinCentavos === 'number') {
        await this.consola.editar(actor, r.tenantId, { comisionMinCentavos: c.comisionMinCentavos });
      }
      return this.obtenerOFalla(r.tenantId);
    } catch (e) {
      // Reintento de la misma alta (la consola no recibió la respuesta): misma
      // clave y mismo administrador = la misma escuela; se devuelve tal cual.
      if (e instanceof ConflictException) {
        const t = await this.prisma.tenant.findUnique({
          where: { slug: String(c.slug ?? '').toLowerCase() },
          select: { id: true, usuarios: { where: { rol: 'ADMIN', email: d.admin.correo.toLowerCase() }, select: { id: true } } },
        });
        if (t && t.usuarios.length) return this.obtenerOFalla(t.id);
      }
      throw e;
    }
  }

  private async obtenerOFalla(id: string): Promise<ClienteRemoto> {
    const r = await this.obtener(id);
    if (!r) throw new ErrorDeContrato(404, 'no-existe', 'Escuela no encontrada.');
    return r;
  }

  async obtener(id: string): Promise<ClienteRemoto | null> {
    const t = await this.prisma.tenant.findUnique({
      where: { id },
      select: {
        id: true,
        nombre: true,
        slug: true,
        activo: true,
        creadoEn: true,
        politicaCobro: true,
        montoAnualCentavos: true,
        marcaNombreCorto: true,
        marcaColorPrimario: true,
        tipoInstitucion: true,
        alumnosContratados: true,
        cct: true,
        configCobro: { select: { comisionBps: true, comisionMinCentavos: true } },
        cuentasCobro: { select: { proveedor: true, estado: true, cobrosHabilitados: true } },
        ciclos: { where: { vigente: true }, orderBy: [{ calendario: 'asc' }, { inicia: 'desc' }], take: 1, select: { nombre: true, inicia: true, termina: true } },
      },
    });
    if (!t) return null;
    const [alumnos, usuarios] = await Promise.all([
      this.prisma.alumno.count({ where: { tenantId: id, activo: true } }),
      this.prisma.usuario.count({ where: { tenantId: id, activo: true } }),
    ]);
    return aRemoto(t, alumnos, usuarios);
  }

  async listar(cursor: string | null, limite: number) {
    const filas = await this.prisma.tenant.findMany({
      where: cursor ? { id: { gt: cursor } } : {},
      orderBy: { id: 'asc' },
      take: limite + 1,
      select: { id: true },
    });
    const pagina = filas.slice(0, limite);
    const elementos = (await Promise.all(pagina.map((f) => this.obtener(f.id)))).filter((x): x is ClienteRemoto => !!x);
    return { elementos, siguiente: filas.length > limite ? pagina[pagina.length - 1].id : null };
  }

  async cambiar(id: string, c: CambioCliente): Promise<ClienteRemoto> {
    const actor = await this.actor();
    const campos = (c.campos ?? {}) as Record<string, unknown>;
    const marca = campos.marca as { nombreCorto?: string | null; color?: string | null } | null | undefined;
    const dto: Parameters<ConsolaService['editar']>[2] = {};
    if (c.nombre !== undefined) dto.nombre = c.nombre;
    if (c.estado !== undefined) {
      if (c.estado === 'baja') throw new ErrorDeContrato(501, 'sin-capacidad', 'La plataforma escolar no da de baja desde la consola.');
      dto.activo = c.estado === 'activo';
    }
    if (campos.politicaCobro !== undefined) dto.politicaCobro = campos.politicaCobro as string;
    if (campos.cuotaAnualCentavos !== undefined) dto.montoAnualCentavos = campos.cuotaAnualCentavos as number;
    if (campos.comisionBps !== undefined) dto.comisionBps = campos.comisionBps as number;
    if (campos.comisionMinCentavos !== undefined) dto.comisionMinCentavos = (campos.comisionMinCentavos as number | null) ?? 0;
    if (marca === null) {
      dto.nombreCorto = null;
      dto.colorPrimario = null;
    } else if (marca) {
      if (marca.nombreCorto !== undefined) dto.nombreCorto = marca.nombreCorto;
      if (marca.color !== undefined) dto.colorPrimario = marca.color;
    }
    if (Object.keys(dto).length === 0 && c.plan === undefined) throw new ErrorDeContrato(400, 'validacion', 'No hay nada que cambiar.');
    if (Object.keys(dto).length) await this.consola.editar(actor, id, dto);
    return this.obtenerOFalla(id);
  }

  /**
   * Libro de cobros: cada colegiatura pagada da un movimiento de cobro y, si
   * la plataforma cobró comisión, otro de comisión. Orden estable por fecha de
   * pago e id; el cursor es «fechaISO|id» del último pago entregado.
   */
  async libro(cursor: string | null, limite: number) {
    let despues: { pagadoEn: Date; id: string } | null = null;
    if (cursor) {
      const [iso, id] = cursor.split('|');
      const fecha = new Date(iso);
      if (!id || Number.isNaN(fecha.getTime())) throw new ErrorDeContrato(400, 'validacion', 'Cursor inválido.');
      despues = { pagadoEn: fecha, id };
    }
    const pagos = await this.prisma.pagoColegio.findMany({
      where: {
        estado: 'PAGADO',
        pagadoEn: { not: null },
        ...(despues ? { OR: [{ pagadoEn: { gt: despues.pagadoEn } }, { pagadoEn: despues.pagadoEn, id: { gt: despues.id } }] } : {}),
      },
      orderBy: [{ pagadoEn: 'asc' }, { id: 'asc' }],
      take: limite + 1,
      select: { id: true, tenantId: true, medio: true, montoCentavos: true, comisionCentavos: true, moneda: true, pagadoEn: true, folio: true },
    });
    const pagina = pagos.slice(0, limite);
    const elementos: Movimiento[] = [];
    for (const p of pagina) {
      const ocurrioEn = (p.pagadoEn as Date).toISOString();
      const pasarela = p.medio.toLowerCase();
      elementos.push({ id: `cobro:${p.id}`, clienteId: p.tenantId, tipo: 'cobro', montoCentavos: p.montoCentavos, moneda: p.moneda, pasarela, referencia: p.folio ? String(p.folio) : undefined, ocurrioEn });
      if (p.comisionCentavos > 0) {
        elementos.push({ id: `comision:${p.id}`, clienteId: p.tenantId, tipo: 'comision', montoCentavos: p.comisionCentavos, moneda: p.moneda, pasarela, ocurrioEn });
      }
    }
    const ultimo = pagina[pagina.length - 1];
    return { elementos, siguiente: pagos.length > limite && ultimo ? `${(ultimo.pagadoEn as Date).toISOString()}|${ultimo.id}` : null };
  }

  /** Por día (en la zona del colegio): cobrado y comisión; alumnos activos al último día. */
  async metricas(id: string, desde: string, hasta: string): Promise<PuntoMetrica[]> {
    const t = await this.prisma.tenant.findUnique({ where: { id }, select: { id: true } });
    if (!t) throw new ErrorDeContrato(404, 'no-existe', 'Escuela no encontrada.');
    const dias = (Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000;
    if (dias > 92) throw new ErrorDeContrato(400, 'validacion', 'Pide a lo más 92 días.');
    const zona = zonaEscolar();
    // Margen de un día a cada lado y se filtra por el día local.
    const pagos = await this.prisma.pagoColegio.findMany({
      where: { tenantId: id, estado: 'PAGADO', pagadoEn: { gte: new Date(Date.parse(`${desde}T00:00:00Z`) - 86_400_000), lt: new Date(Date.parse(`${hasta}T00:00:00Z`) + 2 * 86_400_000) } },
      select: { montoCentavos: true, comisionCentavos: true, pagadoEn: true },
    });
    const porDia = new Map<string, { cobrado: number; comision: number }>();
    for (const p of pagos) {
      const dia = fechaEnZona(p.pagadoEn as Date, zona);
      if (dia < desde || dia > hasta) continue;
      const v = porDia.get(dia) ?? { cobrado: 0, comision: 0 };
      v.cobrado += p.montoCentavos;
      v.comision += p.comisionCentavos;
      porDia.set(dia, v);
    }
    const alumnos = await this.prisma.alumno.count({ where: { tenantId: id, activo: true } });
    const puntos: PuntoMetrica[] = [...porDia].sort(([a], [b]) => a.localeCompare(b)).map(([dia, v]) => ({ dia, valores: { ...v } }));
    const ultimo = puntos.find((x) => x.dia === hasta);
    if (ultimo) ultimo.valores.alumnos = alumnos;
    else puntos.push({ dia: hasta, valores: { alumnos } });
    return puntos;
  }
}

type TenantRemoto = {
  id: string;
  nombre: string;
  slug: string;
  activo: boolean;
  creadoEn: Date;
  politicaCobro: string;
  montoAnualCentavos: number;
  marcaNombreCorto: string | null;
  marcaColorPrimario: string | null;
  configCobro: { comisionBps: number; comisionMinCentavos: number } | null;
  cuentasCobro: { proveedor: string; estado: string; cobrosHabilitados: boolean }[];
  ciclos: { nombre: string; inicia: Date; termina: Date }[];
  tipoInstitucion?: string | null;
  alumnosContratados?: number | null;
  cct?: string | null;
};

export function aRemoto(t: TenantRemoto, alumnos: number, usuarios: number): ClienteRemoto {
  const listas = t.cuentasCobro.filter((c) => c.estado === 'ACTIVA' && c.cobrosHabilitados).map((c) => c.proveedor);
  const stripe = listas.includes('STRIPE');
  const mp = listas.includes('MERCADOPAGO');
  const ciclo = t.ciclos[0];
  const dia = (d: Date) => d.toISOString().slice(0, 10);
  const campos: Record<string, unknown> = {
    slug: t.slug,
    alumnosActivos: alumnos,
    usuariosActivos: usuarios,
    cuotaAnualCentavos: t.montoAnualCentavos,
    politicaCobro: t.politicaCobro,
    comisionBps: t.configCobro?.comisionBps ?? 100,
    comisionMinCentavos: t.configCobro?.comisionMinCentavos ?? 0,
    marca: { ...(t.marcaNombreCorto ? { nombreCorto: t.marcaNombreCorto } : {}), ...(t.marcaColorPrimario ? { color: t.marcaColorPrimario } : {}) },
    cobroEnLinea: stripe && mp ? 'ambos' : stripe ? 'stripe' : mp ? 'mercadopago' : 'ninguno',
  };
  if (t.tipoInstitucion) campos.plantilla = t.tipoInstitucion;
  if (t.alumnosContratados) campos.alumnosContratados = t.alumnosContratados;
  if (t.cct) campos.cct = t.cct;
  if (ciclo) Object.assign(campos, { cicloNombre: ciclo.nombre, cicloInicio: dia(ciclo.inicia), cicloFin: dia(ciclo.termina) });
  return { id: t.id, nombre: t.nombre, plan: 'por-alumno', estado: t.activo ? 'activo' : 'suspendido', campos, creadoEn: t.creadoEn.toISOString() };
}
