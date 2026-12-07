import { BadRequestException, ConflictException } from '@nestjs/common';
import { ControlService } from './control.service';
import { firmar, generarLlaves, huella, revisarManifiesto } from './contrato';
import { MANIFIESTO } from './manifiesto';

const llaves = generarLlaves();
const ADMIN_ID = 'super-1';

function tenant(over: Record<string, unknown> = {}) {
  return {
    id: 't1',
    nombre: 'Colegio Xicoténcatl',
    slug: 'xicotencatl',
    activo: true,
    creadoEn: new Date('2026-12-02T18:00:00Z'),
    politicaCobro: 'HIBRIDO',
    montoAnualCentavos: 30_000,
    marcaNombreCorto: 'Xico',
    marcaColorPrimario: '#1F4FA3',
    configCobro: { comisionBps: 100, comisionMinCentavos: 0 },
    cuentasCobro: [{ proveedor: 'STRIPE', estado: 'ACTIVA', cobrosHabilitados: true }],
    ciclos: [{ nombre: '2026-2027', inicia: new Date('2026-08-24T12:00:00Z'), termina: new Date('2027-07-09T12:00:00Z') }],
    ...over,
  };
}

function montar(opciones: { actor?: Record<string, unknown> | null } = {}) {
  const prisma = {
    usuario: {
      findUnique: jest.fn().mockResolvedValue(opciones.actor === undefined ? { id: ADMIN_ID, email: 'ops@zynoratek.com', nombre: 'Ops', rol: 'SUPER_ADMIN', activo: true, tenantId: null } : opciones.actor),
      count: jest.fn().mockResolvedValue(12),
    },
    alumno: { count: jest.fn().mockResolvedValue(812) },
    tenant: { findUnique: jest.fn().mockResolvedValue(tenant()), findMany: jest.fn().mockResolvedValue([{ id: 't1' }]) },
    pagoColegio: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const consola = { alta: jest.fn().mockResolvedValue({ tenantId: 't1' }), editar: jest.fn().mockResolvedValue({}) };
  const soporte = { emitir: jest.fn().mockResolvedValue({ url: 'https://app.quillslate.com/soporte#token=x', venceEn: '2026-12-03T08:05:00.000Z' }) };
  const servicio = new ControlService(prisma as never, consola as never, soporte as never);
  const pedir = (metodo: string, ruta: string, cuerpo?: unknown, extra: Record<string, string> = {}) => {
    const texto = cuerpo === undefined ? '' : JSON.stringify(cuerpo);
    const cabeceras = { ...firmar({ metodo, ruta, cuerpo: texto }, llaves.privada, huella(llaves.publica)), ...extra };
    return servicio.atender({ metodo, ruta, cabeceras, cuerpo: texto });
  };
  return { prisma, consola, soporte, servicio, pedir };
}

const alta = {
  idConsola: 'c_1',
  nombre: 'Colegio Xicoténcatl',
  plan: 'por-alumno',
  admin: { nombre: 'Laura Pérez', correo: 'laura@colegio.mx' },
  campos: { slug: 'xicotencatl', cicloNombre: '2026-2027', cicloInicio: '2026-08-24', cicloFin: '2027-07-09', comisionMinCentavos: 500, marca: { nombreCorto: 'Xico', color: '#1F4FA3' } },
};

describe('ControlService (adaptador /control/v1)', () => {
  const previo = { ...process.env };
  beforeEach(() => {
    process.env.CONTROL_LLAVE_CONSOLA = llaves.publica.replace(/\n/g, '\\n');
    process.env.CONTROL_ACTOR_ID = ADMIN_ID;
  });
  afterEach(() => {
    process.env = { ...previo };
  });

  it('el manifiesto es válido para la consola', () => {
    expect(revisarManifiesto(MANIFIESTO)).toEqual([]);
  });

  it('sin configurar responde 503 y no toca nada', async () => {
    delete process.env.CONTROL_LLAVE_CONSOLA;
    const { pedir, consola } = montar();
    const r = await pedir('POST', '/control/v1/clientes', alta, { 'idempotency-key': 'k' });
    expect(r.estado).toBe(503);
    expect(consola.alta).not.toHaveBeenCalled();
  });

  it('soporte: con firma entrega el enlace de un solo uso a nombre del actor', async () => {
    process.env.PUBLIC_WEB_URL = 'https://app.quillslate.com';
    const { pedir, soporte } = montar();
    const r = await pedir('POST', '/control/v1/soporte/t1', { quien: 'adam@zynoratek.com' });
    expect(r.estado).toBe(200);
    expect(soporte.emitir).toHaveBeenCalledWith(ADMIN_ID, 't1', 'adam@zynoratek.com', 'https://app.quillslate.com');
    expect((r.cuerpo as { url: string }).url).toContain('/soporte#token=');
  });

  it('soporte: sin firma no hay enlace', async () => {
    const { servicio, soporte } = montar();
    const r = await servicio.atender({ metodo: 'POST', ruta: '/control/v1/soporte/t1', cabeceras: {}, cuerpo: '{"quien":"x"}' });
    expect(r.estado).toBe(401);
    expect(soporte.emitir).not.toHaveBeenCalled();
  });

  it('sin firma válida responde 401', async () => {
    const { servicio } = montar();
    const r = await servicio.atender({ metodo: 'GET', ruta: '/control/v1/manifiesto', cabeceras: {}, cuerpo: '' });
    expect(r.estado).toBe(401);
  });

  it('alta: pasa los campos a ConsolaService y devuelve la escuela como la ve la plataforma', async () => {
    const { pedir, consola } = montar();
    const r = await pedir('POST', '/control/v1/clientes', alta, { 'idempotency-key': 'k1' });
    expect(r.estado).toBe(201);
    expect(consola.alta).toHaveBeenCalledWith(
      expect.objectContaining({ id: ADMIN_ID, rol: 'SUPER_ADMIN' }),
      expect.objectContaining({
        nombre: 'Colegio Xicoténcatl',
        slug: 'xicotencatl',
        montoAnualCentavos: 30_000,
        comisionBps: 100,
        politicaCobro: 'HIBRIDO',
        nombreCorto: 'Xico',
        colorPrimario: '#1F4FA3',
        ciclo: { nombre: '2026-2027', inicia: '2026-08-24', termina: '2027-07-09' },
        admin: { nombre: 'Laura Pérez', email: 'laura@colegio.mx' },
      }),
    );
    expect(consola.editar).toHaveBeenCalledWith(expect.anything(), 't1', { comisionMinCentavos: 500 });
    const c = r.cuerpo as { id: string; estado: string; campos: Record<string, unknown> };
    expect(c.id).toBe('t1');
    expect(c.estado).toBe('activo');
    expect(c.campos).toMatchObject({ alumnosActivos: 812, cobroEnLinea: 'stripe', cicloInicio: '2026-08-24' });
  });

  it('alta con plantilla: traslada plantilla, niveles, alumnos contratados, CCT y control escolar', async () => {
    const { pedir, consola } = montar();
    const campos = {
      ...alta.campos,
      plantilla: 'PREESCOLAR_PRIMARIA',
      niveles: [
        { nivel: 'PREESCOLAR', grados: 3, gruposPorGrado: 2 },
        { nivel: 'PRIMARIA', grados: 6, gruposPorGrado: 2, cupo: 35 },
      ],
      alumnosContratados: 400,
      cct: '21PPR0123X',
      controlEscolar: { nombre: 'Ana Ruiz', correo: 'control@colegio.mx' },
    };
    const r = await pedir('POST', '/control/v1/clientes', { ...alta, campos }, { 'idempotency-key': 'k-p' });
    expect(r.estado).toBe(201);
    expect(consola.alta).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        plantilla: 'PREESCOLAR_PRIMARIA',
        niveles: campos.niveles,
        alumnosContratados: 400,
        cct: '21PPR0123X',
        controlEscolar: { nombre: 'Ana Ruiz', email: 'control@colegio.mx' },
      }),
    );
  });

  it('alta sin plantilla: no manda niveles ni control escolar (compatible hacia atrás)', async () => {
    const { pedir, consola } = montar();
    await pedir('POST', '/control/v1/clientes', alta, { 'idempotency-key': 'k-s' });
    expect(consola.alta).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ plantilla: null, niveles: null, controlEscolar: null }),
    );
  });

  it('alta: una plantilla o un cupo fuera del esquema no llegan a ConsolaService', async () => {
    const { pedir, consola } = montar();
    const malos = [
      { plantilla: 'GUARDERIA' },
      { niveles: [{ nivel: 'PRIMARIA', gruposPorGrado: 27 }] },
      { niveles: [{ nivel: 'PRIMARIA', cupo: 300 }] },
    ];
    for (const [i, extra] of malos.entries()) {
      const r = await pedir('POST', '/control/v1/clientes', { ...alta, campos: { ...alta.campos, ...extra } }, { 'idempotency-key': `k-m${i}` });
      expect(r.estado).toBe(422);
    }
    expect(consola.alta).not.toHaveBeenCalled();
  });

  it('alta: campos que el esquema no acepta no llegan a ConsolaService', async () => {
    const { pedir, consola } = montar();
    const r = await pedir('POST', '/control/v1/clientes', { ...alta, campos: { slug: 'X Y' } }, { 'idempotency-key': 'k2' });
    expect(r.estado).toBe(422);
    expect(consola.alta).not.toHaveBeenCalled();
  });

  it('alta: un 400 de ConsolaService vuelve como 422 con su mensaje', async () => {
    const { pedir, consola } = montar();
    consola.alta.mockRejectedValueOnce(new BadRequestException('Fechas del ciclo inválidas.'));
    const r = await pedir('POST', '/control/v1/clientes', alta, { 'idempotency-key': 'k3' });
    expect(r.estado).toBe(422);
    expect((r.cuerpo as { mensaje: string }).mensaje).toBe('Fechas del ciclo inválidas.');
  });

  it('alta repetida tras perder la respuesta: misma clave y mismo administrador devuelven la misma escuela', async () => {
    const { pedir, consola, prisma } = montar();
    consola.alta.mockRejectedValueOnce(new ConflictException('Ya hay una escuela con la clave «xicotencatl».'));
    prisma.tenant.findUnique.mockResolvedValueOnce({ id: 't1', usuarios: [{ id: 'u-admin' }] });
    const r = await pedir('POST', '/control/v1/clientes', alta, { 'idempotency-key': 'k4' });
    expect(r.estado).toBe(201);
    expect((r.cuerpo as { id: string }).id).toBe('t1');
  });

  it('alta con clave ocupada por otra escuela: 409', async () => {
    const { pedir, consola, prisma } = montar();
    consola.alta.mockRejectedValueOnce(new ConflictException('Ya hay una escuela con la clave «xicotencatl».'));
    prisma.tenant.findUnique.mockResolvedValueOnce({ id: 't9', usuarios: [] });
    const r = await pedir('POST', '/control/v1/clientes', alta, { 'idempotency-key': 'k5' });
    expect(r.estado).toBe(409);
  });

  it('el actor debe ser un SUPER_ADMIN activo', async () => {
    const { pedir, consola } = montar({ actor: { id: ADMIN_ID, email: 'x@x.mx', nombre: 'X', rol: 'ADMIN', activo: true, tenantId: 't1' } });
    const r = await pedir('POST', '/control/v1/clientes', alta, { 'idempotency-key': 'k6' });
    expect(r.estado).toBe(503);
    expect(consola.alta).not.toHaveBeenCalled();
  });

  it('suspender pasa activo=false; la baja no es una capacidad de esta plataforma', async () => {
    const { pedir, consola } = montar();
    const r = await pedir('PATCH', '/control/v1/clientes/t1', { estado: 'suspendido', motivo: 'Adeudo de tres meses' });
    expect(r.estado).toBe(200);
    expect(consola.editar).toHaveBeenCalledWith(expect.anything(), 't1', { activo: false });
    const baja = await pedir('PATCH', '/control/v1/clientes/t1', { estado: 'baja', motivo: 'Cierre del colegio' });
    expect(baja.estado).toBe(501);
  });

  it('cambiar comisión y marca', async () => {
    const { pedir, consola } = montar();
    const r = await pedir('PATCH', '/control/v1/clientes/t1', { campos: { comisionBps: 80, marca: { color: '#0F7A5C' } } });
    expect(r.estado).toBe(200);
    expect(consola.editar).toHaveBeenCalledWith(expect.anything(), 't1', { comisionBps: 80, colorPrimario: '#0F7A5C' });
  });

  it('libro: un cobro y su comisión por pago, con cursor estable', async () => {
    const { pedir, prisma } = montar();
    prisma.pagoColegio.findMany.mockResolvedValueOnce([
      { id: 'p1', tenantId: 't1', medio: 'STRIPE', montoCentavos: 380_000, comisionCentavos: 3_800, moneda: 'MXN', pagadoEn: new Date('2026-12-01T17:00:00Z'), folio: 7 },
      { id: 'p2', tenantId: 't1', medio: 'EFECTIVO', montoCentavos: 120_000, comisionCentavos: 0, moneda: 'MXN', pagadoEn: new Date('2026-12-01T18:00:00Z'), folio: 8 },
      { id: 'p3', tenantId: 't1', medio: 'STRIPE', montoCentavos: 1, comisionCentavos: 0, moneda: 'MXN', pagadoEn: new Date('2026-12-01T19:00:00Z'), folio: 9 },
    ]);
    const r = await pedir('GET', '/control/v1/libro?limite=2');
    expect(r.estado).toBe(200);
    const c = r.cuerpo as { elementos: { id: string; tipo: string }[]; siguiente: string };
    expect(c.elementos.map((m) => m.id)).toEqual(['cobro:p1', 'comision:p1', 'cobro:p2']);
    expect(c.siguiente).toBe('2026-12-01T18:00:00.000Z|p2');
  });
});
