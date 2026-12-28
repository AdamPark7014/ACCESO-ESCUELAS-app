import { plantillaPara, tipoTienePlantilla } from './plantillas-whatsapp';
import { canalesEfectivos, elegirCanal } from '../avisos/politica-canal';

describe('plantillas nuevas de la Tanda 1 (en revisión en Meta)', () => {
  it('mientras no estén aprobadas, no hay WhatsApp para FALTA_A_CLASE ni RESUMEN_DIARIO', () => {
    expect(tipoTienePlantilla('FALTA_A_CLASE', [])).toBe(false);
    expect(tipoTienePlantilla('RESUMEN_DIARIO', [])).toBe(false);
  });

  it('en cuanto su nombre está en WHATSAPP_PLANTILLAS_APROBADAS, la política de canal ya la usa', () => {
    expect(tipoTienePlantilla('FALTA_A_CLASE', ['acceso_escuelas_falta_a_clase'])).toBe(true);
    expect(plantillaPara('RESUMEN_DIARIO', ['acceso_escuelas_resumen_diario'])?.nombre).toBe('acceso_escuelas_resumen_diario');
  });

  it('sin plantilla, la falta a clase cae a correo en vez de perderse', () => {
    const { canales } = canalesEfectivos({ tipo: 'FALTA_A_CLASE' });
    expect(canales).toEqual(['INAPP', 'PUSH', 'WHATSAPP', 'CORREO']);
    const anterior = process.env.WHATSAPP_PLANTILLAS_APROBADAS;
    delete process.env.WHATSAPP_PLANTILLAS_APROBADAS;
    try {
      expect(elegirCanal(canales, 'FALTA_A_CLASE', { tieneTelefono: true, tieneCorreo: true, whatsappDisponible: true })).toEqual({
        canal: 'CORREO',
        soloPortal: false,
      });
    } finally {
      if (anterior !== undefined) process.env.WHATSAPP_PLANTILLAS_APROBADAS = anterior;
    }
  });

  it('el resumen diario no sale por WhatsApp por omisión (costo: uno al día por familia)', () => {
    expect(canalesEfectivos({ tipo: 'RESUMEN_DIARIO' }).canales).not.toContain('WHATSAPP');
  });
});
