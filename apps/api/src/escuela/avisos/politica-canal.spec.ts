import type { CanalAviso } from '../mensajeria/puerto';
import {
  canalesPorOmision,
  CANALES_POR_OMISION,
  canalesEfectivos,
  canalesPermitidos,
  elegirCanal,
} from './politica-canal';

const TODO_DISPONIBLE = {
  tieneTelefono: true,
  tieneCorreo: true,
  whatsappDisponible: true,
};

describe('politica-canal — preferencia guardada', () => {
  it('sin renglón de preferencia usa los canales por omisión del tipo', () => {
    const r = canalesEfectivos({ tipo: 'BOLETA', preferencia: null });
    expect(r.origen).toBe('omision');
    expect(r.bajaVoluntaria).toBe(false);
    expect(r.canales).toEqual(['INAPP', 'CORREO']);
  });

  it('undefined y null se tratan igual: nunca eligió', () => {
    expect(canalesEfectivos({ tipo: 'COBRO', preferencia: undefined }).origen).toBe('omision');
    expect(canalesEfectivos({ tipo: 'COBRO', preferencia: null }).origen).toBe('omision');
  });

  it('preferencia VACÍA es una elección, no un hueco: baja voluntaria', () => {
    const r = canalesEfectivos({ tipo: 'INASISTENCIA', preferencia: { canales: [] } });
    expect(r.origen).toBe('preferencia');
    expect(r.bajaVoluntaria).toBe(true);
    expect(r.canales).toEqual([]);
    // Y no se cae en los canales por omisión, que es el error a evitar.
    expect(r.canales).not.toEqual(CANALES_POR_OMISION.INASISTENCIA);
  });

  it('la preferencia manda y conserva el orden que puso el tutor', () => {
    const r = canalesEfectivos({
      tipo: 'INASISTENCIA',
      preferencia: { canales: ['CORREO', 'WHATSAPP', 'CORREO'] as CanalAviso[] },
    });
    expect(r.canales).toEqual(['CORREO', 'WHATSAPP']);
    expect(r.origen).toBe('preferencia');
  });

  it('entrada y salida: celular y correo; WhatsApp no, que es el gasto grande', () => {
    expect(CANALES_POR_OMISION.ENTRADA).toEqual(['INAPP', 'PUSH', 'CORREO']);
    expect(CANALES_POR_OMISION.SALIDA).toEqual(['INAPP', 'PUSH', 'CORREO']);
    // La inasistencia sí: es la única que de verdad urge.
    expect(CANALES_POR_OMISION.INASISTENCIA).toContain('WHATSAPP');
  });
});

describe('politica-canal — elección del canal de entrega', () => {
  it('solo INAPP significa entregado en el portal, no fallo', () => {
    const e = elegirCanal(['INAPP'], 'ENTRADA', TODO_DISPONIBLE);
    expect(e).toEqual({ canal: 'INAPP', soloPortal: true });
  });

  it('entrega por el primero que se puede usar, uno solo, no por todos', () => {
    const e = elegirCanal(['INAPP', 'WHATSAPP', 'CORREO'], 'INASISTENCIA', TODO_DISPONIBLE);
    expect(e).toEqual({ canal: 'WHATSAPP', soloPortal: false });
  });

  it('sin teléfono se salta WhatsApp y baja al correo', () => {
    const e = elegirCanal(['WHATSAPP', 'CORREO'], 'INASISTENCIA', {
      ...TODO_DISPONIBLE,
      tieneTelefono: false,
    });
    expect(e).toEqual({ canal: 'CORREO', soloPortal: false });
  });

  it('rebasado el tope diario de WhatsApp, el aviso se va por correo', () => {
    const e = elegirCanal(['INAPP', 'WHATSAPP', 'CORREO'], 'INASISTENCIA', {
      ...TODO_DISPONIBLE,
      whatsappDisponible: false,
    });
    expect(e).toEqual({ canal: 'CORREO', soloPortal: false });
  });

  it('un tipo sin plantilla en Meta nunca se enruta a WhatsApp', () => {
    const e = elegirCanal(['WHATSAPP', 'CORREO'], 'BOLETA', TODO_DISPONIBLE);
    expect(e).toEqual({ canal: 'CORREO', soloPortal: false });
  });

  it('los canales ya probados no se vuelven a intentar en la misma pasada', () => {
    const e = elegirCanal(['WHATSAPP', 'CORREO'], 'INASISTENCIA', {
      ...TODO_DISPONIBLE,
      yaProbados: ['WHATSAPP'],
    });
    expect(e).toEqual({ canal: 'CORREO', soloPortal: false });
  });

  it('lista vacía = el tutor no quiere el aviso, y se dice así', () => {
    const e = elegirCanal([], 'INASISTENCIA', TODO_DISPONIBLE);
    expect(e).toEqual({ canal: null, motivo: 'El tutor desactivó este tipo de aviso.' });
  });

  it('sin canal utilizable y sin portal, explica qué estorbó', () => {
    const e = elegirCanal(['WHATSAPP', 'CORREO'], 'INASISTENCIA', {
      tieneTelefono: false,
      tieneCorreo: false,
      whatsappDisponible: true,
    });
    expect(e.canal).toBeNull();
    expect('motivo' in e && e.motivo).toContain('no tiene teléfono');
    expect('motivo' in e && e.motivo).toContain('no tiene correo');
  });

  it('si todo falla pero el portal está aceptado, se queda en el portal', () => {
    const e = elegirCanal(['CORREO', 'INAPP'], 'BOLETA', {
      ...TODO_DISPONIBLE,
      tieneCorreo: false,
    });
    expect(e).toEqual({ canal: 'INAPP', soloPortal: true });
  });
});

describe('politica-canal — qué se le puede ofrecer al tutor', () => {
  it('WhatsApp solo aparece en los tipos con plantilla aprobada', () => {
    expect(canalesPermitidos('INASISTENCIA')).toContain('WHATSAPP');
    expect(canalesPermitidos('BOLETA')).not.toContain('WHATSAPP');
    expect(canalesPermitidos('BOLETA')).toEqual(['INAPP', 'PUSH', 'CORREO', 'SMS']);
  });
});

describe('canalesPorOmision — entrada y salida se amplían desde el servidor', () => {
  it('sin ajuste, o con uno ilegible, los de siempre; con INAPP, solo el portal', () => {
    expect(canalesPorOmision('ENTRADA', undefined)).toEqual(['INAPP', 'PUSH', 'CORREO']);
    expect(canalesPorOmision('SALIDA', 'telegrama')).toEqual(['INAPP', 'PUSH', 'CORREO']);
    expect(canalesPorOmision('ENTRADA', 'INAPP')).toEqual(['INAPP']);
  });

  it('respeta el orden pedido y nunca pierde el portal', () => {
    expect(canalesPorOmision('ENTRADA', 'whatsapp, correo')).toEqual(['INAPP', 'WHATSAPP', 'CORREO']);
  });

  it('no toca los demás tipos', () => {
    expect(canalesPorOmision('COBRO', 'WHATSAPP')).toEqual(['INAPP', 'CORREO']);
  });
});
