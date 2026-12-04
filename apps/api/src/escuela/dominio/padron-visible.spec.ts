import { alumnoParaLista, familiaParaLista, recortarRespuesta } from './padron-visible';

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
