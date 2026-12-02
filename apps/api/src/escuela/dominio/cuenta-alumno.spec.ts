import { cuentaAlumnoSigueAutorizada, puedeAbrirCuentaAlumno } from './cuenta-alumno';
import type { ConsentimientoVista } from './consentimiento';

const aviso = { hash: 'h1' };
const firma = (over: Partial<ConsentimientoVista> = {}): ConsentimientoVista => ({
  proposito: 'CUENTA_ALUMNO',
  estado: 'OTORGADO',
  medio: 'PORTAL_TUTOR',
  avisoHash: 'h1',
  tutorPuedeConsentir: true,
  ...over,
});

describe('puedeAbrirCuentaAlumno', () => {
  it('abre con la firma CUENTA_ALUMNO vigente de un tutor con facultad', () => {
    expect(
      puedeAbrirCuentaAlumno({ activo: true, nivel: 'SECUNDARIA', aviso, consentimientos: [firma()] }),
    ).toEqual({ permitido: true });
  });

  it('niega sin firma, aunque haya otras firmas como LMS', () => {
    const v = puedeAbrirCuentaAlumno({
      activo: true,
      nivel: 'PRIMARIA',
      aviso,
      consentimientos: [firma({ proposito: 'LMS' })],
    });
    expect(v).toEqual({ permitido: false, motivo: 'SIN_CONSENTIMIENTO' });
  });

  it('niega con la firma revocada', () => {
    const v = puedeAbrirCuentaAlumno({
      activo: true,
      nivel: 'PRIMARIA',
      aviso,
      consentimientos: [firma({ estado: 'REVOCADO' })],
    });
    expect(v.motivo).toBe('REVOCADO');
  });

  it('niega si la firma se dio sobre un aviso viejo', () => {
    const v = puedeAbrirCuentaAlumno({
      activo: true,
      nivel: 'PRIMARIA',
      aviso,
      consentimientos: [firma({ avisoHash: 'viejo' })],
    });
    expect(v.motivo).toBe('AVISO_DESACTUALIZADO');
  });

  it('niega si no hay aviso vigente', () => {
    const v = puedeAbrirCuentaAlumno({
      activo: true,
      nivel: 'PRIMARIA',
      aviso: null,
      consentimientos: [firma()],
    });
    expect(v.motivo).toBe('SIN_AVISO_VIGENTE');
  });

  it('ignora la firma de un tutor sin facultad de consentir', () => {
    const v = puedeAbrirCuentaAlumno({
      activo: true,
      nivel: 'PRIMARIA',
      aviso,
      consentimientos: [firma({ tutorPuedeConsentir: false })],
    });
    expect(v.permitido).toBe(false);
  });

  it('nunca abre la cuenta de un alumno dado de baja', () => {
    const v = puedeAbrirCuentaAlumno({
      activo: false,
      nivel: 'PRIMARIA',
      aviso,
      consentimientos: [firma()],
    });
    expect(v).toEqual({ permitido: false, motivo: 'ALUMNO_INACTIVO' });
  });
});

describe('cuentaAlumnoSigueAutorizada', () => {
  it('un aviso nuevo no apaga la cuenta: no se mira el hash', () => {
    expect(cuentaAlumnoSigueAutorizada('PRIMARIA', [firma({ avisoHash: 'viejo' })])).toBe(true);
  });

  it('se apaga cuando ya no queda ninguna firma viva', () => {
    expect(cuentaAlumnoSigueAutorizada('PRIMARIA', [firma({ estado: 'REVOCADO' })])).toBe(false);
  });

  it('sigue viva si la madre autoriza aunque el padre revoque', () => {
    expect(
      cuentaAlumnoSigueAutorizada('PRIMARIA', [firma({ estado: 'REVOCADO' }), firma()]),
    ).toBe(true);
  });
});
