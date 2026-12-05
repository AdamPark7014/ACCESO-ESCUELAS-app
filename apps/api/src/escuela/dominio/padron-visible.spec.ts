import { alumnoParaLista, familiaParaLista, recortarRespuesta, vistaDeContactos } from './padron-visible';

const alumno = {
  id: 'al-1',
  curp: 'ROGV180305MPLDMLA1',
  persona: { id: 'p1', nombre: 'Valentina', hctPersonId: 'hct-123' },
  tutores: [{ parentesco: 'MADRE', tutor: { id: 't1', nombre: 'Martha', email: 'm@x.mx', telefono: '5555555555' } }],
};

describe('padrón visible (auditoría 04-12, impacto 1)', () => {
  it('la lista nunca lleva la CURP ni la llave del rostro', () => {
    const a = alumnoParaLista(alumno, true) as Record<string, unknown> & { persona: Record<string, unknown> };
    expect(a.curp).toBeUndefined();
    expect(a.persona.hctPersonId).toBeUndefined();
    expect(a.persona.nombre).toBe('Valentina');
  });

  it('sin permiso de familias, el tutor llega con nombre y sin correo ni teléfono', () => {
    const a = alumnoParaLista(alumno, false);
    expect(a.tutores![0].tutor).toEqual({ id: 't1', nombre: 'Martha' });
    expect(a.tutores![0].parentesco).toBe('MADRE');
  });

  it('con permiso de familias, los contactos se conservan', () => {
    const a = alumnoParaLista(alumno, true);
    expect(a.tutores![0].tutor).toMatchObject({ email: 'm@x.mx', telefono: '5555555555' });
  });

  it('en la lista de familias, los hijos van sin CURP ni llave del rostro', () => {
    const f = familiaParaLista({ id: 'f1', alumnos: [alumno] });
    expect((f.alumnos![0] as Record<string, unknown>).curp).toBeUndefined();
    expect((f.alumnos![0].persona as Record<string, unknown>).hctPersonId).toBeUndefined();
  });

  it('respeta la forma paginada y la de arreglo', () => {
    expect(recortarRespuesta([alumno], (x) => alumnoParaLista(x, false))).toHaveLength(1);
    const p = recortarRespuesta({ total: 1, pagina: 1, porPagina: 25, lista: [alumno] }, (x: typeof alumno) => alumnoParaLista(x, false)) as { total: number; lista: unknown[] };
    expect(p.total).toBe(1);
    expect(p.lista).toHaveLength(1);
  });
});

/* Decisión de Adam, 05-12-2026 (b): caja ve teléfono y correo del tutor; prefectura solo el
   teléfono; ninguna de las dos ve el estado facial del menor. */
describe('padrón visible: contactos y estado del rostro por papel (b)', () => {
  const conRostro = {
    id: 'al-1',
    curp: 'ROGV180305MPLDMLA1',
    persona: {
      id: 'p1',
      nombre: 'Valentina',
      hctPersonId: 'hct-123',
      consintioBiometricos: true,
      consintioBiometricosEn: '2026-09-01T00:00:00.000Z',
      rostroEnroladoEn: '2026-09-02T00:00:00.000Z',
      rostroCicloId: 'ci-1',
    },
    tutores: [
      { parentesco: 'MADRE', puedeConsentir: true, tutor: { id: 't1', nombre: 'Martha', email: 'm@x.mx', telefono: '5555555555', telefonoAlterno: '5544444444' } },
    ],
  };
  const norm = (x: unknown) => x as { persona: Record<string, unknown>; tutores: Array<{ tutor: Record<string, unknown> }> };

  it('la vista sale de las capacidades de cada papel (el real, no el «como» dirección)', () => {
    expect(vistaDeContactos({ rol: 'DIRECTOR', rolReal: 'CAJA' })).toEqual({ correo: true, telefono: true, biometria: false });
    expect(vistaDeContactos({ rol: 'DIRECTOR', rolReal: 'PREFECTO' })).toEqual({ correo: false, telefono: true, biometria: false });
    expect(vistaDeContactos({ rol: 'OPERADOR', rolReal: 'PREFECTO' })).toEqual({ correo: false, telefono: true, biometria: false });
    expect(vistaDeContactos({ rol: 'DIRECTOR', rolReal: 'CONTROL_ESCOLAR' })).toEqual({ correo: true, telefono: true, biometria: true });
    expect(vistaDeContactos({ rol: 'DIRECTOR' })).toEqual({ correo: true, telefono: true, biometria: true });
    expect(vistaDeContactos({ rol: 'DOCENTE' })).toEqual({ correo: false, telefono: false, biometria: true });
  });

  it('caja: tutor con correo y teléfono, menor sin estado del rostro', () => {
    const a = norm(alumnoParaLista(conRostro, vistaDeContactos({ rol: 'DIRECTOR', rolReal: 'CAJA' })));
    expect(a.tutores[0]!.tutor).toMatchObject({ email: 'm@x.mx', telefono: '5555555555' });
    for (const k of ['consintioBiometricos', 'consintioBiometricosEn', 'rostroEnroladoEn', 'rostroCicloId', 'hctPersonId']) {
      expect(a.persona).not.toHaveProperty(k);
    }
    expect(a.persona.nombre).toBe('Valentina');
  });

  it('prefectura: solo el teléfono (ni correo) y sin estado del rostro', () => {
    const a = norm(alumnoParaLista(conRostro, vistaDeContactos({ rol: 'DIRECTOR', rolReal: 'PREFECTO' })));
    expect(a.tutores[0]!.tutor).toMatchObject({ nombre: 'Martha', telefono: '5555555555', telefonoAlterno: '5544444444' });
    expect(a.tutores[0]!.tutor).not.toHaveProperty('email');
    expect(a.persona).not.toHaveProperty('consintioBiometricos');
    expect(a.persona).not.toHaveProperty('rostroEnroladoEn');
  });

  it('control escolar y dirección conservan todo, salvo la CURP y la llave del rostro de siempre', () => {
    const a = norm(alumnoParaLista(conRostro, vistaDeContactos({ rol: 'DIRECTOR', rolReal: 'CONTROL_ESCOLAR' })));
    expect(a.tutores[0]!.tutor).toMatchObject({ email: 'm@x.mx', telefono: '5555555555' });
    expect(a.persona).toMatchObject({ consintioBiometricos: true, rostroEnroladoEn: '2026-09-02T00:00:00.000Z' });
    expect(a.persona).not.toHaveProperty('hctPersonId');
  });

  it('en la lista de familias, los hijos de quien no ve el estado del rostro van sin él', () => {
    const f = familiaParaLista({ id: 'f1', alumnos: [conRostro] }, { biometria: false });
    expect(norm(f.alumnos![0]).persona).not.toHaveProperty('consintioBiometricos');
    const g = familiaParaLista({ id: 'f1', alumnos: [conRostro] });
    expect(norm(g.alumnos![0]).persona).toHaveProperty('consintioBiometricos', true);
  });
});
