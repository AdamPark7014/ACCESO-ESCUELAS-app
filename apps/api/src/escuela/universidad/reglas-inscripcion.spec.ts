import {
  choquesCon,
  creditosDe,
  montoDePoliza,
  puedeDarDeBaja,
  rechazosDeSeccion,
  ventanaDeAltas,
  type ContextoInscripcion,
  type SeccionParaRegla,
} from './reglas-inscripcion';

const AHORA = new Date('2027-01-10T16:00:00Z');
const periodo = {
  inscripcionAbre: new Date('2027-01-05T15:00:00Z'),
  inscripcionCierra: new Date('2027-01-12T23:59:00Z'),
  altasBajasCierra: new Date('2027-01-20T23:59:00Z'),
  creditosMax: 20,
};

function ctx(extra: Partial<ContextoInscripcion> = {}): ContextoInscripcion {
  return {
    ahora: AHORA,
    periodo,
    cita: { abre: new Date('2027-01-09T15:00:00Z'), cierra: null },
    bloqueos: [],
    plan: new Map([
      ['calc1', { creditos: 8, prerrequisitos: [] }],
      ['calc2', { creditos: 8, prerrequisitos: ['calc1'] }],
      ['prog', { creditos: 6, prerrequisitos: [] }],
    ]),
    acreditadas: new Set(),
    inscritas: [],
    ...extra,
  };
}

const seccion = (extra: Partial<SeccionParaRegla> = {}): SeccionParaRegla => ({
  id: 's1',
  materiaId: 'calc1',
  nombre: 'Cálculo I',
  nrc: '1001',
  estado: 'PUBLICADA',
  creditos: 8,
  cupoMax: 30,
  inscritos: 10,
  horario: [{ dia: 1, inicio: '08:00', fin: '09:30' }],
  ...extra,
});

const motivos = (r: ReturnType<typeof rechazosDeSeccion>) => r.map((x) => x.motivo);

describe('reglas de inscripción (bloque 5)', () => {
  it('una sección publicada, con lugar, sin choque y dentro del plan se puede', () => {
    expect(rechazosDeSeccion(seccion(), ctx())).toEqual([]);
  });

  it('sin cita, antes de su hora o después de que cierra, no', () => {
    expect(ventanaDeAltas(ctx({ cita: null }))?.motivo).toBe('SIN_CITA');
    expect(ventanaDeAltas(ctx({ cita: { abre: new Date('2027-01-11T15:00:00Z'), cierra: null } }))?.motivo).toBe('CITA_NO_ABRE');
    expect(
      ventanaDeAltas(ctx({ cita: { abre: new Date('2027-01-06T15:00:00Z'), cierra: new Date('2027-01-07T15:00:00Z') } }))?.motivo,
    ).toBe('CITA_CERRADA');
    expect(ventanaDeAltas(ctx({ ahora: new Date('2027-01-25T00:00:00Z') }))?.motivo).toBe('CITA_CERRADA');
  });

  it('un bloqueo activo lo impide y dice qué hacer', () => {
    const r = rechazosDeSeccion(seccion(), ctx({ bloqueos: [{ motivo: 'ADEUDO', descripcion: 'Tienes $1,000 vencidos.' }] }));
    expect(motivos(r)).toEqual(['BLOQUEO']);
    expect(r[0]!.mensaje).toContain('vencidos');
  });

  it('sin lugares: SIN_CUPO', () => {
    expect(motivos(rechazosDeSeccion(seccion({ inscritos: 30 }), ctx()))).toEqual(['SIN_CUPO']);
  });

  it('choca si comparte día y minutos; terminar 9:30 y empezar 9:30 no es choque', () => {
    const inscritas = [
      { cursoId: 'x', materiaId: 'prog', nombre: 'Programación', nrc: '2001', creditos: 6, horario: [{ dia: 1, inicio: '09:00', fin: '10:00' }] },
    ];
    const r = rechazosDeSeccion(seccion(), ctx({ inscritas }));
    expect(motivos(r)).toEqual(['CHOQUE']);
    expect(r[0]!.mensaje).toContain('NRC 2001');
    expect(choquesCon([{ dia: 1, inicio: '09:30', fin: '11:00' }], inscritas.map((i) => ({ ...i, horario: [{ dia: 1, inicio: '08:00', fin: '09:30' }] })))).toEqual([]);
    expect(choquesCon([{ dia: 2, inicio: '09:00', fin: '10:00' }], inscritas)).toEqual([]);
  });

  it('prerrequisito sin acreditar: no; acreditado: sí', () => {
    const s = seccion({ id: 's2', materiaId: 'calc2', nombre: 'Cálculo II' });
    expect(motivos(rechazosDeSeccion(s, ctx()))).toEqual(['PRERREQUISITO']);
    expect(rechazosDeSeccion(s, ctx({ acreditadas: new Set(['calc1']) }))).toEqual([]);
  });

  it('fuera del plan, ya acreditada o ya inscrita en otra sección de la misma materia', () => {
    expect(motivos(rechazosDeSeccion(seccion({ materiaId: 'arte' }), ctx()))).toEqual(['FUERA_DEL_PLAN']);
    expect(motivos(rechazosDeSeccion(seccion(), ctx({ acreditadas: new Set(['calc1']) })))).toEqual(['YA_ACREDITADA']);
    const inscritas = [{ cursoId: 'otra', materiaId: 'calc1', nombre: 'Cálculo I', nrc: '1002', creditos: 8, horario: [] }];
    const r = rechazosDeSeccion(seccion(), ctx({ inscritas }));
    expect(motivos(r)).toEqual(['YA_INSCRITA']);
    expect(r[0]!.mensaje).toContain('1002');
  });

  it('el tope de créditos cuenta lo que ya lleva más esta sección', () => {
    const inscritas = [
      { cursoId: 'a', materiaId: 'prog', nombre: 'Programación', nrc: '2001', creditos: 6, horario: [] },
      { cursoId: 'b', materiaId: 'x', nombre: 'Ética', nrc: '3001', creditos: 7, horario: [] },
    ];
    const r = rechazosDeSeccion(seccion(), ctx({ inscritas }));
    expect(motivos(r)).toEqual(['TOPE_CREDITOS']);
    expect(r[0]!.mensaje).toContain('21');
  });

  it('una sección no publicada no se inscribe', () => {
    expect(motivos(rechazosDeSeccion(seccion({ estado: 'APROBADA' }), ctx()))).toEqual(['NO_PUBLICADA']);
  });

  it('`soloSeccion` deja fuera la cita y los bloqueos (para pintar cada sección)', () => {
    expect(rechazosDeSeccion(seccion(), ctx({ cita: null, bloqueos: [{ motivo: 'OTRO', descripcion: 'x' }] }), { soloSeccion: true })).toEqual([]);
  });

  it('bajas solo hasta el cierre de altas y bajas', () => {
    expect(puedeDarDeBaja({ ahora: AHORA, periodo })).toBeNull();
    expect(puedeDarDeBaja({ ahora: new Date('2027-01-21T12:00:00Z'), periodo })?.motivo).toBe('FUERA_DE_VENTANA');
  });

  it('créditos: los de la sección, si no los del plan; póliza = créditos × precio', () => {
    expect(creditosDe({ creditos: null, materiaId: 'prog' }, ctx().plan)).toBe(6);
    expect(creditosDe({ creditos: 5, materiaId: 'prog' }, ctx().plan)).toBe(5);
    expect(creditosDe({ creditos: null, materiaId: 'nada' }, null)).toBe(0);
    expect(montoDePoliza(18, 95000)).toBe(1710000);
    expect(montoDePoliza(-1, 100)).toBe(0);
  });
});
