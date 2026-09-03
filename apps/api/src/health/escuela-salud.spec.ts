import { advertenciasDoctor, contarEscuela } from './escuela-salud';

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
  it('pide recuentos globales', async () => {
    const tenant = { count: jest.fn().mockResolvedValue(2) };
    const alumno = { count: jest.fn().mockResolvedValue(5) };
    const avisoPrivacidad = { count: jest.fn().mockResolvedValue(1) };
    const cargoPlataforma = { count: jest.fn().mockResolvedValue(3) };

    const r = await contarEscuela({ tenant, alumno, avisoPrivacidad, cargoPlataforma });

    expect(r).toEqual({
      tenants: 2,
      alumnosSinConsentimientoFacial: 5,
      avisosVigentes: 1,
      cargosPendiente: 3,
    });
    expect(tenant.count).toHaveBeenCalledWith({ where: {} });
    expect(alumno.count).toHaveBeenCalledWith({
      where: {
        consentimientos: {
          none: { proposito: 'FACIAL_BIOMETRICO', estado: 'OTORGADO' },
        },
      },
    });
    expect(avisoPrivacidad.count).toHaveBeenCalledWith({ where: { vigente: true } });
    expect(cargoPlataforma.count).toHaveBeenCalledWith({ where: { estado: 'PENDIENTE' } });
  });

  it('filtra por tenant', async () => {
    const tenant = { count: jest.fn().mockResolvedValue(1) };
    const alumno = { count: jest.fn().mockResolvedValue(0) };
    const avisoPrivacidad = { count: jest.fn().mockResolvedValue(1) };
    const cargoPlataforma = { count: jest.fn().mockResolvedValue(0) };

    await contarEscuela(
      { tenant, alumno, avisoPrivacidad, cargoPlataforma },
      { tenantId: 'esc-1' },
    );

    expect(tenant.count).toHaveBeenCalledWith({ where: { id: 'esc-1' } });
    expect(alumno.count.mock.calls[0][0].where.tenantId).toBe('esc-1');
    expect(avisoPrivacidad.count).toHaveBeenCalledWith({
      where: { tenantId: 'esc-1', vigente: true },
    });
    expect(cargoPlataforma.count).toHaveBeenCalledWith({
      where: { tenantId: 'esc-1', estado: 'PENDIENTE' },
    });
  });
});
