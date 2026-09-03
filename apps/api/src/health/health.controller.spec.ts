import { ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { HealthController } from './health.controller';
import { HctService } from '../hikvision/services/hct.service';
import { PrismaService } from '../prisma/prisma.service';

const prismaMock = {
  tenant: { count: jest.fn().mockResolvedValue(1) },
  alumno: { count: jest.fn().mockResolvedValue(4) },
  avisoPrivacidad: { count: jest.fn().mockResolvedValue(1) },
  cargoPlataforma: { count: jest.fn().mockResolvedValue(2) },
  sitio: { count: jest.fn().mockResolvedValue(1) },
  puerta: { count: jest.fn().mockResolvedValue(2) },
  eventoAcceso: { count: jest.fn().mockResolvedValue(3) },
  asistenciaMarcaje: { count: jest.fn().mockResolvedValue(1) },
};

describe('HealthController', () => {
  async function armar() {
    const modulo = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: HctService, useValue: { configurado: false } },
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();
    return modulo.get(HealthController);
  }

  it('responde ok y hikvisionConfigurado=false sin credenciales', async () => {
    const ctrl = await armar();
    expect(ctrl.estado()).toEqual({ ok: true, hikvisionConfigurado: false });
  });

  it('responde hikvisionConfigurado=true cuando el servicio ya tiene AK/SK', async () => {
    const modulo = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: HctService, useValue: { configurado: true } },
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();
    const ctrl = modulo.get(HealthController);
    expect(ctrl.estado()).toEqual({ ok: true, hikvisionConfigurado: true });
  });

  it('GET escuela exige tenant y devuelve recuentos', async () => {
    const ctrl = await armar();
    const r = await ctrl.escuela({
      id: 'u1',
      email: 'a@b.c',
      rol: 'ADMIN',
      tenantId: 'esc-1',
    });
    expect(r.ok).toBe(true);
    expect(r.tenantId).toBe('esc-1');
    expect(r.tenants).toBe(1);
    expect(r.alumnosSinConsentimientoFacial).toBe(4);
    expect(r.avisosVigentes).toBe(1);
    expect(r.cargosPendiente).toBe(2);
    expect(r.sitios).toBe(1);
    expect(r.puertas).toBe(2);
    expect(r.eventosHoy).toBe(3);
    expect(r.marcajesHoy).toBe(1);
    expect(Array.isArray(r.advertencias)).toBe(true);
    expect(JSON.stringify(r)).not.toMatch(/HCT_SECRET_KEY|photoData/);
  });

  it('GET escuela rechaza SUPER_ADMIN sin tenant', async () => {
    const ctrl = await armar();
    await expect(
      ctrl.escuela({ id: 'u1', email: 'a@b.c', rol: 'SUPER_ADMIN', tenantId: null }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
