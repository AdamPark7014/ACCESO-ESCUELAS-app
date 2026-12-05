import { ForbiddenException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { EscuelaController } from './escuela.controller';

/**
 * Decisión de Adam, 05-12-2026 (b): ni caja ni prefectura ven el estado facial
 * o biométrico del menor (consintió, rostro enrolado, re-enrolar, sin autorizar).
 */

const CAJA = { id: 'u-caja', email: 'c@x.mx', rol: 'DIRECTOR', rolReal: 'CAJA', tenantId: 't1' } as UsuarioActual;
const PREFECTO = { id: 'u-pre', email: 'p@x.mx', rol: 'OPERADOR', rolReal: 'PREFECTO', tenantId: 't1' } as UsuarioActual;
const PREFECTO_DISCIPLINA = { ...PREFECTO, rol: 'DIRECTOR' } as UsuarioActual;
const CONTROL = { id: 'u-ce', email: 'ce@x.mx', rol: 'DIRECTOR', rolReal: 'CONTROL_ESCOLAR', tenantId: 't1' } as UsuarioActual;
const ADMIN = { id: 'u-adm', email: 'a@x.mx', rol: 'ADMIN', tenantId: 't1' } as UsuarioActual;

function armar() {
  const alumnos = {
    recorteDeDireccion: jest.fn().mockResolvedValue(undefined),
    listar: jest.fn().mockResolvedValue([]),
    resumen: jest.fn().mockResolvedValue({ total: 10, activos: 9, sinAutorizacion: 4 }),
    exigirEnAlcance: jest.fn().mockResolvedValue(undefined),
  };
  const consentimiento = { veredictoFacial: jest.fn().mockResolvedValue({ permitido: true }) };
  const enrolamiento = { pendientesDeReenrolamiento: jest.fn().mockResolvedValue({ total: 0, alumnos: [] }) };
  const retiro = { pendientes: jest.fn().mockResolvedValue({ total: 0 }) };
  const ctrl = new EscuelaController(
    alumnos as never,
    consentimiento as never,
    {} as never,
    {} as never,
    enrolamiento as never,
    {} as never,
    {} as never,
    retiro as never,
  );
  return { ctrl, alumnos, consentimiento, enrolamiento, retiro };
}

describe('estado biométrico: caja y prefectura no lo ven (b)', () => {
  it('no se puede pedir «sin autorizar el rostro» (ni se filtra por ello)', async () => {
    for (const quien of [CAJA, PREFECTO_DISCIPLINA]) {
      const { ctrl, alumnos } = armar();
      await expect(ctrl.listarAlumnos('t1', { pendiente: 'sin-autorizacion' } as never, quien)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(alumnos.listar).not.toHaveBeenCalled();
    }
  });

  it('control escolar y administración sí', async () => {
    for (const quien of [CONTROL, ADMIN]) {
      const { ctrl, alumnos } = armar();
      await ctrl.listarAlumnos('t1', { pendiente: 'sin-autorizacion' } as never, quien);
      expect(alumnos.listar).toHaveBeenCalled();
    }
  });

  it('el resumen del padrón no cuenta a los «sin autorización» para caja ni prefectura', async () => {
    for (const quien of [CAJA, PREFECTO_DISCIPLINA]) {
      const r = (await armar().ctrl.resumenAlumnos('t1', quien)) as { sinAutorizacion: number | null; total: number };
      expect(r.sinAutorizacion).toBeNull();
      expect(r.total).toBe(10);
    }
    const r = (await armar().ctrl.resumenAlumnos('t1', ADMIN)) as { sinAutorizacion: number | null };
    expect(r.sinAutorizacion).toBe(4);
  });

  it('el veredicto facial, el re-enrolamiento y los retiros dan 403 a caja y prefectura', async () => {
    for (const quien of [CAJA, PREFECTO, PREFECTO_DISCIPLINA]) {
      const { ctrl, consentimiento, enrolamiento, retiro } = armar();
      await expect(ctrl.veredicto('t1', 'al-1', quien)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(ctrl.reenrolamientoPendiente('t1', quien)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(ctrl.retirosPendientes('t1', quien)).rejects.toBeInstanceOf(ForbiddenException);
      expect(consentimiento.veredictoFacial).not.toHaveBeenCalled();
      expect(enrolamiento.pendientesDeReenrolamiento).not.toHaveBeenCalled();
      expect(retiro.pendientes).not.toHaveBeenCalled();
    }
  });

  it('control escolar y operación (caseta) conservan esas rutas', async () => {
    const { ctrl, consentimiento, enrolamiento } = armar();
    await ctrl.veredicto('t1', 'al-1', CONTROL);
    await ctrl.reenrolamientoPendiente('t1', { ...ADMIN, rol: 'OPERADOR' } as UsuarioActual);
    expect(consentimiento.veredictoFacial).toHaveBeenCalled();
    expect(enrolamiento.pendientesDeReenrolamiento).toHaveBeenCalled();
  });
});
