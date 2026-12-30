import type { JornadaEscolar, NivelEscolar } from './acceso';
import {
  claveDeInasistencia,
  corteDelNivel,
  diaNoLaborableDe,
  evaluarInasistencias,
  redactarAviso,
  TOLERANCIA_MIN_POR_OMISION,
  UMBRAL_GRUPO_PCT,
  UMBRAL_PLANTEL_PCT,
  type AlumnoParaEvaluar,
  type DiaNoLaborableRef,
  type EntradaEvaluacion,
  type PuertaParaCandado,
} from './inasistencia';

const ZONA = 'America/Mexico_City';
const FECHA = '2026-09-02'; // miércoles

/** Jornada de fábrica del plantel: cada nivel con su hora, que es el punto. */
const JORNADA: Record<NivelEscolar, JornadaEscolar> = {
  PREESCOLAR: { entradaDesde: '08:15', entradaHasta: '08:45' },
  PRIMARIA: { entradaDesde: '07:30', entradaHasta: '08:00' },
  SECUNDARIA: { entradaDesde: '06:45', entradaHasta: '07:15' },
  PREPARATORIA: { entradaDesde: '06:45', entradaHasta: '07:15' },
  UNIVERSIDAD: { entradaDesde: '07:00', entradaHasta: '07:30' },
};

/** México central va a UTC-6 todo el año: 09:00 locales son las 15:00 UTC. */
const local = (hhmm: string, fecha = FECHA): Date =>
  new Date(`${fecha}T${String(Number(hhmm.slice(0, 2)) + 6).padStart(2, '0')}:${hhmm.slice(3)}:00.000Z`);

const puertaViva = (id = 'p-entrada'): PuertaParaCandado => ({
  puertaId: id,
  nombre: 'Torniquete entrada',
  sitioId: 's1',
  estado: 'ACTIVA',
  minutosSinEventos: 12,
  motivo: 'Registró pasos hace poco.',
  cuentaParaEntrada: true,
});

const alumno = (p: Partial<AlumnoParaEvaluar> & { alumnoId: string }): AlumnoParaEvaluar => ({
  nombre: `Alumno ${p.alumnoId}`,
  nivel: 'PRIMARIA',
  activo: true,
  grupoId: 'g1',
  grupoNombre: '3o Primaria B',
  tieneEntrada: false,
  justificante: null,
  tutorId: 't1',
  yaAvisado: false,
  ...p,
});

const evaluar = (p: Partial<EntradaEvaluacion> & { alumnos: AlumnoParaEvaluar[] }) =>
  evaluarInasistencias({
    fecha: FECHA,
    zona: ZONA,
    ahora: local('11:00'),
    jornadaPorNivel: JORNADA,
    diasNoLaborables: [],
    puertas: [puertaViva()],
    ...p,
  });

// ── La hora del corte ───────────────────────────────────────────────────────

describe('la hora del corte sale del nivel, no de un reloj global', () => {
  it('cada nivel corta a su hora + la tolerancia', () => {
    const t = TOLERANCIA_MIN_POR_OMISION;
    expect(
      corteDelNivel({ fecha: FECHA, zona: ZONA, entradaHasta: '07:15', toleranciaMin: t }).horaCorte,
    ).toBe('08:45');
    expect(
      corteDelNivel({ fecha: FECHA, zona: ZONA, entradaHasta: '08:00', toleranciaMin: t }).horaCorte,
    ).toBe('09:30');
    expect(
      corteDelNivel({ fecha: FECHA, zona: ZONA, entradaHasta: '08:45', toleranciaMin: t }).horaCorte,
    ).toBe('10:15');
  });

  it('el corte es un instante UTC, no una hora suelta', () => {
    const { corteEn } = corteDelNivel({
      fecha: FECHA,
      zona: ZONA,
      entradaHasta: '08:00',
      toleranciaMin: 90,
    });
    expect(corteEn.toISOString()).toBe('2026-09-02T15:30:00.000Z');
  });

  it('en Tijuana el corte cae en otro instante UTC: no hay -6 escrito a mano', () => {
    const centro = corteDelNivel({
      fecha: FECHA,
      zona: ZONA,
      entradaHasta: '08:00',
      toleranciaMin: 90,
    });
    const frontera = corteDelNivel({
      fecha: FECHA,
      zona: 'America/Tijuana',
      entradaHasta: '08:00',
      toleranciaMin: 90,
    });
    // Septiembre: la franja fronteriza sigue en horario de verano (UTC-7) y
    // el centro del país ya no lo usa (UTC-6). Mismo «09:30» en la pared,
    // una hora de diferencia en el instante real. Un -6 constante sería
    // correcto en Puebla y falso aquí.
    expect(frontera.horaCorte).toBe('09:30');
    expect(frontera.corteEn.getTime() - centro.corteEn.getTime()).toBe(3_600_000);
  });

  it('sigue dando la hora local correcta el día que Tijuana cambia de horario', () => {
    // 1-nov-2026: la franja fronteriza retrasa el reloj a las 02:00.
    const { horaCorte } = corteDelNivel({
      fecha: '2026-11-01',
      zona: 'America/Tijuana',
      entradaHasta: '08:00',
      toleranciaMin: 90,
    });
    expect(horaCorte).toBe('09:30');
  });

  it('rechaza una fecha que no es YYYY-MM-DD', () => {
    expect(() =>
      corteDelNivel({ fecha: '02/09/2026', zona: ZONA, entradaHasta: '08:00', toleranciaMin: 90 }),
    ).toThrow(/Fecha inválida/);
  });
});

// ── La decisión ─────────────────────────────────────────────────────────────

describe('quién está ausente', () => {
  it('el preescolar que entró a las 08:20 no es una ausencia: llegó dentro de su ventana', () => {
    const r = evaluar({
      alumnos: [
        alumno({ alumnoId: 'a1', nivel: 'PREESCOLAR', grupoId: 'k1', tieneEntrada: true }),
      ],
    });
    expect(r.ausentes).toHaveLength(0);
    expect(r.descartes[0].motivo).toBe('TIENE_ENTRADA');
    expect(r.conEntrada).toBe(1);
  });

  it('a las 09:00 el de secundaria ya es ausencia y el de preescolar todavía no', () => {
    // Este es el fallo del 76 %: con una hora global de las 08:00 los dos
    // habrían salido ausentes, y el de preescolar ni siquiera podía haber
    // llegado — su jornada abre a las 08:15.
    const r = evaluar({
      ahora: local('09:00'),
      alumnos: [
        alumno({ alumnoId: 'sec', nivel: 'SECUNDARIA', grupoId: 'g-sec' }),
        alumno({ alumnoId: 'pre', nivel: 'PREESCOLAR', grupoId: 'g-pre' }),
      ],
    });
    expect(r.ausentes.map((a) => a.alumnoId)).toEqual(['sec']);
    expect(r.ausentes[0].horaCorte).toBe('08:45');
    const pre = r.descartes.find((d) => d.alumnoId === 'pre');
    expect(pre?.motivo).toBe('AUN_NO_ES_HORA');
    expect(pre?.detalle).toContain('10:15');
  });

  it('el de secundaria que fichó a las 07:30 llegó tarde, pero llegó', () => {
    const r = evaluar({
      alumnos: [alumno({ alumnoId: 'sec', nivel: 'SECUNDARIA', tieneEntrada: true })],
    });
    expect(r.ausentes).toHaveLength(0);
    expect(r.resumenDescartes.TIENE_ENTRADA).toBe(1);
  });

  it('justo en el instante del corte ya se declara la ausencia, ni un minuto antes', () => {
    const antes = evaluar({
      ahora: new Date(local('09:30').getTime() - 60_000),
      alumnos: [alumno({ alumnoId: 'a1' })],
    });
    const justo = evaluar({ ahora: local('09:30'), alumnos: [alumno({ alumnoId: 'a1' })] });
    expect(antes.ausentes).toHaveLength(0);
    expect(justo.ausentes).toHaveLength(1);
  });

  it('un alumno dado de baja no genera aviso', () => {
    const r = evaluar({ alumnos: [alumno({ alumnoId: 'a1', activo: false })] });
    expect(r.ausentes).toHaveLength(0);
    expect(r.resumenDescartes.ALUMNO_INACTIVO).toBe(1);
    expect(r.evaluables).toBe(0);
  });

  it('un nivel sin jornada configurada no se evalúa contra una hora inventada', () => {
    const { PREESCOLAR: _fuera, ...sinPreescolar } = JORNADA;
    const r = evaluar({
      jornadaPorNivel: sinPreescolar as Record<NivelEscolar, JornadaEscolar>,
      alumnos: [alumno({ alumnoId: 'pre', nivel: 'PREESCOLAR' })],
    });
    expect(r.ausentes).toHaveLength(0);
    expect(r.descartes[0].detalle).toContain('Sin jornada configurada');
  });
});

describe('el calendario escolar', () => {
  const consejo: DiaNoLaborableRef = {
    fecha: FECHA,
    tipo: 'CONSEJO_TECNICO',
    motivo: 'Consejo Técnico Escolar',
    nivel: null,
  };

  it('un día no laborable del plantel apaga el aviso para todos', () => {
    const r = evaluar({
      diasNoLaborables: [consejo],
      alumnos: [
        alumno({ alumnoId: 'a1' }),
        alumno({ alumnoId: 'a2', nivel: 'SECUNDARIA' }),
      ],
    });
    expect(r.ausentes).toHaveLength(0);
    expect(r.resumenDescartes.DIA_NO_LABORABLE).toBe(2);
    expect(r.descartes[0].detalle).toBe('CONSEJO_TECNICO: Consejo Técnico Escolar');
    expect(r.diasNoLaborables).toHaveLength(1);
  });

  it('un día no laborable de un solo nivel deja al resto del plantel en pie', () => {
    const r = evaluar({
      diasNoLaborables: [{ ...consejo, nivel: 'PREESCOLAR', motivo: 'Consejo de preescolar' }],
      alumnos: [
        alumno({ alumnoId: 'pre', nivel: 'PREESCOLAR' }),
        alumno({ alumnoId: 'pri', nivel: 'PRIMARIA' }),
      ],
    });
    expect(r.ausentes.map((a) => a.alumnoId)).toEqual(['pri']);
  });

  it('un día no laborable de otra fecha no aplica', () => {
    const r = evaluar({
      diasNoLaborables: [{ ...consejo, fecha: '2026-09-16' }],
      alumnos: [alumno({ alumnoId: 'a1' })],
    });
    expect(r.ausentes).toHaveLength(1);
    expect(r.diasNoLaborables).toHaveLength(0);
  });

  it('el asueto de plantel manda sobre el de nivel cuando caen el mismo día', () => {
    const d = diaNoLaborableDe(
      [
        { ...consejo, nivel: 'PRIMARIA', motivo: 'solo primaria' },
        { ...consejo, nivel: null, motivo: 'todo el plantel' },
      ],
      FECHA,
      'PRIMARIA',
    );
    expect(d?.motivo).toBe('todo el plantel');
  });
});

describe('justificantes', () => {
  it('un justificante que cubre la fecha apaga el aviso', () => {
    const r = evaluar({
      alumnos: [alumno({ alumnoId: 'a1', justificante: 'Incapacidad médica' })],
    });
    expect(r.ausentes).toHaveLength(0);
    expect(r.resumenDescartes.JUSTIFICADO).toBe(1);
    expect(r.descartes[0].detalle).toBe('Incapacidad médica');
  });

  it('el justificante no borra al alumno de la cuenta de evaluables', () => {
    // Importa para el candado de concentración: un grupo con veinte
    // justificantes por excursión no debe parecer un grupo con veinte faltas.
    const r = evaluar({
      alumnos: [
        alumno({ alumnoId: 'a1', justificante: 'Excursión' }),
        alumno({ alumnoId: 'a2' }),
      ],
    });
    expect(r.evaluables).toBe(2);
    expect(r.candados.concentracion.plantelPct).toBe(50);
  });
});

// ── Los tres candados ───────────────────────────────────────────────────────

describe('candado 1: la salud de los lectores', () => {
  const muda: PuertaParaCandado = {
    puertaId: 'p-primaria',
    nombre: 'Torniquete primaria',
    sitioId: 's1',
    estado: 'SILENCIOSA',
    minutosSinEventos: 2_880,
    motivo: 'El plantel está registrando pasos por otras puertas y esta lleva rato muda.',
    cuentaParaEntrada: true,
  };

  it('el lector mudo solo retiene a quien suele entrar por él', () => {
    const r = evaluar({
      puertas: [puertaViva(), muda],
      // Cada uno en su grupo y sin tope de plantel: aquí solo se prueba el candado de los lectores.
      umbralPlantelPct: 100,
      alumnos: [
        alumno({ alumnoId: 'kinder', grupoId: 'g1', puertasHabituales: ['p-entrada'] }),
        alumno({ alumnoId: 'primaria', grupoId: 'g2', puertasHabituales: ['p-primaria'] }),
        alumno({ alumnoId: 'las-dos', grupoId: 'g3', puertasHabituales: ['p-entrada', 'p-primaria'] }),
        alumno({ alumnoId: 'nuevo', grupoId: 'g4', puertasHabituales: [] }),
        alumno({ alumnoId: 'sin-dato', grupoId: 'g5' }),
      ],
    });
    expect(r.candados.puertas.verde).toBe(false);
    expect(r.avisables.map((a) => a.alumnoId)).toEqual(['kinder']);
    expect(r.bloqueados.map((b) => [b.ausente.alumnoId, b.motivo])).toEqual([
      ['primaria', 'PUERTAS_EN_RIESGO'],
      ['las-dos', 'PUERTAS_EN_RIESGO'],
      ['nuevo', 'PUERTAS_EN_RIESGO'],
      ['sin-dato', 'PUERTAS_EN_RIESGO'],
    ]);
  });

  it('quien pasa el candado del lector sigue sujeto a los otros candados', () => {
    const r = evaluar({
      puertas: [puertaViva(), muda],
      alumnos: [alumno({ alumnoId: 'a1', puertasHabituales: ['p-entrada'], tutorId: null })],
    });
    expect(r.bloqueados[0].motivo).toBe('SIN_TUTOR');
  });

  it('con un lector de entrada mudo y sin historial no sale ni un aviso', () => {
    const r = evaluar({
      puertas: [puertaViva(), muda],
      alumnos: [alumno({ alumnoId: 'a1' }), alumno({ alumnoId: 'a2' })],
    });
    expect(r.ausentes).toHaveLength(2);
    expect(r.avisables).toHaveLength(0);
    expect(r.candados.puertas.verde).toBe(false);
    expect(r.bloqueados.every((b) => b.motivo === 'PUERTAS_EN_RIESGO')).toBe(true);
    expect(r.candados.puertas.detalle).toContain('Torniquete primaria');
  });

  it('el bloqueo dice qué puerta y cuánto lleva muda: sin eso es un sistema roto', () => {
    const r = evaluar({ puertas: [puertaViva(), muda], alumnos: [alumno({ alumnoId: 'a1' })] });
    expect(r.candados.puertas.enRiesgo).toEqual([
      expect.objectContaining({ puertaId: 'p-primaria', minutosSinEventos: 2_880 }),
    ]);
    expect(r.bloqueados[0].detalle).toContain('Se retiene el aviso de quien suele entrar por ahí');
  });

  it('un torniquete de SALIDA mudo no bloquea nada: por ahí no se entra', () => {
    const r = evaluar({
      puertas: [puertaViva(), { ...muda, nombre: 'Torniquete salida', cuentaParaEntrada: false }],
      alumnos: [alumno({ alumnoId: 'a1' })],
    });
    expect(r.candados.puertas.verde).toBe(true);
    expect(r.avisables).toHaveLength(1);
  });

  it('una puerta que nunca registró un paso se reporta pero no apaga el sistema', () => {
    const r = evaluar({
      puertas: [
        puertaViva(),
        {
          puertaId: 'p-nueva',
          nombre: 'Torniquete secundaria (recién instalado)',
          sitioId: 's1',
          estado: 'SIN_DATOS',
          minutosSinEventos: null,
          motivo: 'Nunca ha registrado un paso.',
          cuentaParaEntrada: true,
        },
      ],
      alumnos: [alumno({ alumnoId: 'a1' })],
    });
    expect(r.candados.puertas.verde).toBe(true);
    expect(r.candados.puertas.advertencias).toHaveLength(1);
    expect(r.candados.puertas.detalle).toContain('revisa el mapeo');
    expect(r.avisables).toHaveLength(1);
  });

  it('dirección puede declarar una puerta fuera de servicio y queda registrado', () => {
    const r = evaluar({
      puertas: [puertaViva(), muda],
      puertasIgnoradas: ['p-primaria'],
      alumnos: [alumno({ alumnoId: 'a1' })],
    });
    expect(r.candados.puertas.verde).toBe(true);
    expect(r.candados.puertas.ignoradas).toEqual(['p-primaria']);
    expect(r.avisables).toHaveLength(1);
  });
});

describe('candado 2: demasiados ausentes de golpe', () => {
  const grupo = (n: number, ausentes: number, grupoId: string) =>
    Array.from({ length: n }, (_, i) =>
      alumno({
        alumnoId: `${grupoId}-${i}`,
        grupoId,
        grupoNombre: grupoId,
        tieneEntrada: i >= ausentes,
      }),
    );

  it('un grupo por encima del umbral no genera avisos y se escala', () => {
    // El plantel se mantiene en el 18.8 %, por debajo de su propio umbral:
    // así se ve que el que dispara es el candado de GRUPO y no el de arriba.
    const r = evaluar({
      alumnos: [...grupo(20, 12, 'g-mal'), ...grupo(20, 1, 'g-bien'), ...grupo(40, 2, 'g-ok')],
    });
    expect(r.candados.concentracion.plantelDisparado).toBe(false);
    expect(r.ausentes).toHaveLength(15);
    expect(new Set(r.avisables.map((a) => a.grupoId))).toEqual(new Set(['g-bien', 'g-ok']));
    const bloqueado = r.bloqueados.filter((b) => b.motivo === 'CONCENTRACION_GRUPO');
    expect(bloqueado).toHaveLength(12);
    expect(r.avisables).toHaveLength(3);
    expect(bloqueado[0].detalle).toContain('60 %');
    expect(r.candados.concentracion.detalle).toContain('escala a dirección');
  });

  it('justo en el umbral todavía se avisa: el candado es «supera», no «alcanza»', () => {
    const r = evaluar({ alumnos: [...grupo(10, 4, 'g1'), ...grupo(40, 0, 'g2')] });
    const g1 = r.candados.concentracion.grupos.find((g) => g.grupoId === 'g1')!;
    expect(g1.pct).toBe(UMBRAL_GRUPO_PCT); // exactamente 40 %
    expect(g1.disparado).toBe(false);
    expect(r.avisables).toHaveLength(4);
  });

  it('el plantel medio vacío apaga TODO, aunque ningún grupo pase su umbral', () => {
    // Cinco grupos al 35 %: ninguno dispara el candado de grupo, pero el
    // plantel entero al 35 % sí es un fallo o un puente.
    const r = evaluar({
      alumnos: [
        ...grupo(20, 7, 'g1'),
        ...grupo(20, 7, 'g2'),
        ...grupo(20, 7, 'g3'),
        ...grupo(20, 7, 'g4'),
        ...grupo(20, 7, 'g5'),
      ],
    });
    expect(r.candados.concentracion.grupos.every((g) => !g.disparado)).toBe(true);
    expect(r.candados.concentracion.plantelPct).toBe(35);
    expect(r.candados.concentracion.plantelDisparado).toBe(true);
    expect(r.avisables).toHaveLength(0);
    expect(r.bloqueados.every((b) => b.motivo === 'CONCENTRACION_PLANTEL')).toBe(true);
    expect(r.candados.concentracion.umbralPlantelPct).toBe(UMBRAL_PLANTEL_PCT);
  });

  it('un grupo diminuto no dispara el candado: dos gripas de tres no son un fallo', () => {
    const r = evaluar({ alumnos: [...grupo(3, 2, 'chico'), ...grupo(30, 1, 'grande')] });
    expect(r.candados.concentracion.grupos.find((g) => g.grupoId === 'chico')?.disparado).toBe(
      false,
    );
    expect(r.avisables).toHaveLength(3);
  });

  it('los justificados y los que no llegaron a su corte no inflan el porcentaje', () => {
    const r = evaluar({
      ahora: local('10:00'), // primaria ya cortó (09:30), preescolar no (10:15)
      alumnos: [
        ...grupo(10, 2, 'g1'),
        alumno({ alumnoId: 'pre1', nivel: 'PREESCOLAR', grupoId: 'g-pre' }),
        alumno({ alumnoId: 'pre2', nivel: 'PREESCOLAR', grupoId: 'g-pre' }),
      ],
    });
    expect(r.candados.concentracion.evaluables).toBe(10);
    expect(r.candados.concentracion.grupos.map((g) => g.grupoId)).not.toContain('g-pre');
  });
});

describe('candado 3: uno por alumno y día', () => {
  it('si ya hay aviso con esa clave no se manda otro', () => {
    const r = evaluar({
      alumnos: [alumno({ alumnoId: 'a1', yaAvisado: true }), alumno({ alumnoId: 'a2' })],
    });
    expect(r.avisables.map((a) => a.alumnoId)).toEqual(['a2']);
    expect(r.candados.yaAvisados).toBe(1);
    const b = r.bloqueados.find((x) => x.motivo === 'YA_AVISADO');
    expect(b?.detalle).toContain('inasistencia:a1:2026-09-02');
  });

  it('la clave lleva alumno y fecha, que es lo que la hace idempotente', () => {
    expect(claveDeInasistencia('abc', '2026-09-02')).toBe('inasistencia:abc:2026-09-02');
  });

  it('un alumno sin tutor vinculado se reporta en vez de perderse', () => {
    const r = evaluar({ alumnos: [alumno({ alumnoId: 'a1', tutorId: null })] });
    expect(r.avisables).toHaveLength(0);
    expect(r.candados.sinTutor).toBe(1);
    expect(r.bloqueados[0].motivo).toBe('SIN_TUTOR');
  });
});

describe('la prioridad entre candados es la del daño', () => {
  it('con las puertas en rojo ni siquiera se mira la concentración', () => {
    const r = evaluar({
      puertas: [
        puertaViva(),
        {
          puertaId: 'p2',
          nombre: 'Primaria',
          sitioId: 's1',
          estado: 'SILENCIOSA',
          minutosSinEventos: 600,
          motivo: 'muda',
          cuentaParaEntrada: true,
        },
      ],
      alumnos: Array.from({ length: 10 }, (_, i) => alumno({ alumnoId: `a${i}` })),
    });
    expect(r.bloqueados.every((b) => b.motivo === 'PUERTAS_EN_RIESGO')).toBe(true);
  });
});

// ── El informe y el texto ───────────────────────────────────────────────────

describe('el informe que ve dirección', () => {
  it('cuadra: ausentes = avisables + bloqueados, y descartes cubren al resto', () => {
    const r = evaluar({
      alumnos: [
        alumno({ alumnoId: 'a1' }),
        alumno({ alumnoId: 'a2', tieneEntrada: true }),
        alumno({ alumnoId: 'a3', yaAvisado: true }),
        alumno({ alumnoId: 'a4', activo: false }),
        alumno({ alumnoId: 'a5', justificante: 'Cita médica' }),
      ],
    });
    expect(r.evaluados).toBe(5);
    expect(r.ausentes).toHaveLength(2);
    expect(r.avisables.length + r.bloqueados.length).toBe(r.ausentes.length);
    expect(r.descartes).toHaveLength(3);
    expect(r.ausentes.length + r.descartes.length).toBe(r.evaluados);
  });

  it('publica el corte de cada nivel para que la hora sea auditable', () => {
    const r = evaluar({ alumnos: [alumno({ alumnoId: 'a1' })] });
    const porNivel = Object.fromEntries(r.cortes.map((c) => [c.nivel, c.horaCorte]));
    expect(porNivel).toEqual({
      PREESCOLAR: '10:15',
      PRIMARIA: '09:30',
      SECUNDARIA: '08:45',
      PREPARATORIA: '08:45',
      UNIVERSIDAD: '09:00',
    });
  });
});

describe('el texto del aviso', () => {
  it('dice el nombre, el grupo, la hora del corte y cómo desmentirlo', () => {
    const { titulo, cuerpo } = redactarAviso({
      nombre: 'Renata Salgado',
      grupoNombre: '3o Primaria B',
      fecha: '2026-09-02',
      horaCorte: '09:30',
    });
    expect(titulo).toBe('Sin registro de entrada de Renata Salgado hoy');
    expect(cuerpo).toContain('09:30');
    expect(cuerpo).toContain('3o Primaria B');
    expect(cuerpo).toContain('ignora este aviso');
    expect(cuerpo).toContain('justificante');
  });

  it('sin grupo asignado no deja un paréntesis vacío', () => {
    const { cuerpo } = redactarAviso({
      nombre: 'Renata',
      grupoNombre: null,
      fecha: '2026-09-02',
      horaCorte: '09:30',
    });
    expect(cuerpo).not.toContain('()');
  });
});
