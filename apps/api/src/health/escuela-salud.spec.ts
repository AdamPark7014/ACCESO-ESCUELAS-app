import { advertenciasDoctor, contarEscuela } from './escuela-salud';

function prismaStub(counts: {
  tenants?: number;
  alumnos?: number;
  avisos?: number;
  cargos?: number;
  sitios?: number;
  puertas?: number;
  eventos?: number;
  marcajes?: number;
}) {
  return {
    tenant: { count: jest.fn().mockResolvedValue(counts.tenants ?? 0) },
    alumno: { count: jest.fn().mockResolvedValue(counts.alumnos ?? 0) },
    avisoPrivacidad: { count: jest.fn().mockResolvedValue(counts.avisos ?? 0) },
    cargoPlataforma: { count: jest.fn().mockResolvedValue(counts.cargos ?? 0) },
    sitio: { count: jest.fn().mockResolvedValue(counts.sitios ?? 0) },
    puerta: { count: jest.fn().mockResolvedValue(counts.puertas ?? 0) },
    eventoAcceso: { count: jest.fn().mockResolvedValue(counts.eventos ?? 0) },
    asistenciaMarcaje: { count: jest.fn().mockResolvedValue(counts.marcajes ?? 0) },
  };
}

describe('advertenciasDoctor', () => {
  it('avisa JWT de ejemplo sin imprimir el valor', () => {
    const avisos = advertenciasDoctor({
      JWT_SECRET: 'cambia-esto-en-produccion',
      HCT_MODO_EVENTOS: 'polling',
    });
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatch(/JWT_SECRET/);
    expect(avisos.join(' ')).not.toContain('cambia-esto-en-produccion');
  });

  it('avisa JWT vacío', () => {
    const avisos = advertenciasDoctor({ HCT_MODO_EVENTOS: 'polling' });
    expect(avisos.some((a) => a.includes('JWT_SECRET'))).toBe(true);
  });

  it('no avisa JWT si ya está cambiado', () => {
    const avisos = advertenciasDoctor({
      JWT_SECRET: 'un-secreto-largo-que-no-es-ejemplo',
      HCT_MODO_EVENTOS: 'polling',
    });
    expect(avisos).toEqual([]);
  });

  it('avisa webhook HCT en push y no arranca nada', () => {
    const avisos = advertenciasDoctor({
      JWT_SECRET: 'un-secreto-largo-que-no-es-ejemplo',
      HCT_MODO_EVENTOS: 'push',
      HCT_APP_KEY: 'no-debe-aparecer',
      HCT_SECRET_KEY: 'tampoco',
    });
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatch(/HCT_MODO_EVENTOS=push/);
    expect(avisos[0]).toMatch(/no debe arrancarse/);
    expect(avisos.join(' ')).not.toContain('no-debe-aparecer');
    expect(avisos.join(' ')).not.toContain('tampoco');
  });
});

describe('contarEscuela', () => {
  it('pide recuentos globales incl. inventario offline', async () => {
    const prisma = prismaStub({
      tenants: 2,
      alumnos: 5,
      avisos: 1,
      cargos: 3,
      sitios: 1,
      puertas: 2,
      eventos: 4,
      marcajes: 1,
    });

    const r = await contarEscuela(prisma);

    expect(r).toEqual({
      tenants: 2,
      alumnosSinConsentimientoFacial: 5,
      avisosVigentes: 1,
      cargosPendiente: 3,
      sitios: 1,
      puertas: 2,
      eventosHoy: 4,
      marcajesHoy: 1,
    });
    expect(prisma.tenant.count).toHaveBeenCalledWith({ where: {} });
    expect(prisma.alumno.count).toHaveBeenCalledWith({
      where: {
        activo: true,
        consentimientos: {
          none: { proposito: 'FACIAL_BIOMETRICO', estado: 'OTORGADO' },
        },
      },
    });
    expect(prisma.sitio.count).toHaveBeenCalledWith({ where: {} });
    expect(prisma.puerta.count).toHaveBeenCalledWith({ where: {} });
  });

  it('cuenta el día del colegio: a las 7:30 pm no salta al día siguiente', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-05T01:30:00.000Z'));
    try {
      const prisma = prismaStub({ eventos: 412, marcajes: 380 });

      await contarEscuela(prisma, { tenantId: 'esc-1' });

      const ventanaEventos = prisma.eventoAcceso.count.mock.calls[0][0].where.ocurrioEn;
      expect(ventanaEventos.gte.toISOString()).toBe('2026-09-04T06:00:00.000Z');
      expect(ventanaEventos.lt.toISOString()).toBe('2026-09-05T06:00:00.000Z');

      const ventanaMarcajes =
        prisma.asistenciaMarcaje.count.mock.calls[0][0].where.ocurrioEn;
      expect(ventanaMarcajes.gte.toISOString()).toBe('2026-09-04T06:00:00.000Z');
    } finally {
      jest.useRealTimers();
    }
  });

  it('filtra por tenant', async () => {
    const prisma = prismaStub({ tenants: 1 });

    await contarEscuela(prisma, { tenantId: 'esc-1' });

    expect(prisma.tenant.count).toHaveBeenCalledWith({ where: { id: 'esc-1' } });
    expect(prisma.alumno.count.mock.calls[0][0].where.tenantId).toBe('esc-1');
    expect(prisma.avisoPrivacidad.count).toHaveBeenCalledWith({
      where: { tenantId: 'esc-1', vigente: true },
    });
    expect(prisma.cargoPlataforma.count).toHaveBeenCalledWith({
      where: { tenantId: 'esc-1', estado: 'PENDIENTE' },
    });
    expect(prisma.sitio.count).toHaveBeenCalledWith({ where: { tenantId: 'esc-1' } });
    expect(prisma.puerta.count).toHaveBeenCalledWith({
      where: { sitio: { tenantId: 'esc-1' } },
    });
    expect(prisma.asistenciaMarcaje.count.mock.calls[0][0].where.tenantId).toBe('esc-1');
  });
});
