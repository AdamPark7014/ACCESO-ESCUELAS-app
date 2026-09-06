import {
  calendarioOficial2026_2027,
  domingoDePascua,
  habilesEntre,
  nEsimoDiaSemana,
  ultimoDiaSemana,
} from './inasistencia.calendario';

describe('aritmética del calendario mexicano', () => {
  it('«el tercer lunes de marzo» se calcula, no se teclea', () => {
    // Art. 74 fr. III de la LFT no dice «21 de marzo»: dice tercer lunes.
    expect(nEsimoDiaSemana(2027, 3, 1, 3)).toBe('2027-03-15');
    expect(nEsimoDiaSemana(2026, 11, 1, 3)).toBe('2026-11-16');
    expect(nEsimoDiaSemana(2027, 2, 1, 1)).toBe('2027-02-01');
  });

  it('el último viernes del mes es la sesión ordinaria del Consejo Técnico', () => {
    expect(ultimoDiaSemana(2026, 9, 5)).toBe('2026-09-25');
    expect(ultimoDiaSemana(2027, 4, 5)).toBe('2027-04-30');
  });

  it('la Pascua de 2027 cae el 28 de marzo', () => {
    expect(domingoDePascua(2027)).toBe('2027-03-28');
    expect(domingoDePascua(2026)).toBe('2026-04-05');
  });

  it('los hábiles de un rango saltan sábados y domingos', () => {
    expect(habilesEntre('2026-09-11', '2026-09-15')).toEqual([
      '2026-09-11',
      '2026-09-14',
      '2026-09-15',
    ]);
  });
});

describe('el ciclo 2026-2027', () => {
  const ciclo = calendarioOficial2026_2027();
  const porFecha = new Map(ciclo.map((d) => [d.fecha, d]));

  it('carga los siete descansos obligatorios que caen en el ciclo', () => {
    const deLey = ciclo.filter((d) => d.origen === 'LEY').map((d) => d.fecha);
    expect(deLey).toEqual([
      '2026-09-16',
      '2026-11-16',
      '2026-12-25',
      '2027-01-01',
      '2027-02-01',
      '2027-03-15',
      '2027-05-01',
    ]);
  });

  it('cada renglón dice de dónde salió: sin eso nadie puede corregirlo', () => {
    expect(porFecha.get('2026-09-16')?.motivo).toContain('LFT art. 74');
    expect(porFecha.get('2026-09-25')?.motivo).toContain('Lineamientos del CTE');
    expect(porFecha.get('2026-12-22')?.motivo).toContain('ESTIMADO');
  });

  it('no propone el consejo técnico de diciembre ni el de marzo', () => {
    // Sus últimos viernes son Navidad y Viernes Santo. La SEP los mueve y la
    // fecha nueva no se deduce: se cargan a mano o no se cargan.
    const consejos = ciclo.filter((d) => d.tipo === 'CONSEJO_TECNICO').map((d) => d.fecha);
    expect(consejos).toHaveLength(8);
    expect(consejos.some((f) => f.startsWith('2026-12'))).toBe(false);
    expect(consejos.some((f) => f.startsWith('2027-03'))).toBe(false);
  });

  it('no repite fechas: el esquema solo admite un renglón por día', () => {
    expect(new Set(ciclo.map((d) => d.fecha)).size).toBe(ciclo.length);
  });

  it('cuando un festivo de ley cae dentro de unas vacaciones estimadas, gana la ley', () => {
    // El 25 de diciembre y el 1.º de enero caen dentro del descanso de
    // invierno. El motivo que hay que conservar es el que no se discute.
    expect(porFecha.get('2026-12-25')?.origen).toBe('LEY');
    expect(porFecha.get('2027-01-01')?.origen).toBe('LEY');
  });

  it('la Semana Santa cuelga de la Pascua', () => {
    expect(porFecha.get('2027-03-22')?.tipo).toBe('VACACIONES');
    expect(porFecha.get('2027-03-26')?.motivo).toContain('2027-03-28');
  });

  it('se puede sembrar solo lo que no se discute', () => {
    const firme = calendarioOficial2026_2027({ incluirEstimados: false });
    expect(firme.every((d) => d.origen !== 'ESTIMADO')).toBe(true);
    expect(firme).toHaveLength(15); // 7 de ley + 8 consejos técnicos
  });

  it('sale ordenado por fecha', () => {
    const fechas = ciclo.map((d) => d.fecha);
    expect([...fechas].sort()).toEqual(fechas);
  });
});
