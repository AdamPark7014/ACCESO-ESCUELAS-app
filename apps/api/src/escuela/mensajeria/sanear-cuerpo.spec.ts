import { cuerpoTienePii, sanearCuerpoNotificacion } from './sanear-cuerpo';

describe('sanearCuerpoNotificacion', () => {
  it('redacta CURP y photoData; no deja PII en el cuerpo', () => {
    const sucio =
      'Acceso de GOPA850101HDFRRN09 con photoData=base64ABC y faceTemplate=xyz';
    const limpio = sanearCuerpoNotificacion(sucio);
    expect(limpio).not.toMatch(/GOPA850101HDFRRN09/i);
    expect(limpio).not.toMatch(/base64ABC/);
    expect(limpio).not.toMatch(/faceTemplate=xyz/i);
    expect(cuerpoTienePii(limpio)).toBe(false);
    expect(cuerpoTienePii(sucio)).toBe(true);
  });
});
