import {
  ZONA_ESCOLAR_POR_OMISION,
  desfaseZonaMs,
  esZonaValida,
  fechaEnZona,
  hoyEnZona,
  inicioDelDiaEnZona,
  ventanaDelDia,
  ventanaDeHoy,
  zonaEscolar,
} from './zona-escolar';

const CDMX = 'America/Mexico_City';
/** La franja fronteriza norte SÍ conserva horario de verano. */
const TIJUANA = 'America/Tijuana';
/** Quintana Roo va a UTC-5 todo el año: ni -6 fijo ni verano. */
const CANCUN = 'America/Cancun';

describe('la ventana del día vive en la zona del colegio', () => {
  // El caso que motivó el arreglo: 4-sep-2026, 19:30 en México.
  const TARDE_EN_MEXICO = new Date('2026-09-05T01:30:00.000Z');

  it('a las 7:30 pm el día sigue siendo hoy, no mañana', () => {
    expect(fechaEnZona(TARDE_EN_MEXICO, CDMX)).toBe('2026-09-04');

    const { inicio, fin } = ventanaDeHoy({ ahora: TARDE_EN_MEXICO, zona: CDMX });
    expect(inicio.toISOString()).toBe('2026-09-04T06:00:00.000Z');
    expect(fin.toISOString()).toBe('2026-09-05T06:00:00.000Z');
  });

  it('la entrada de las 7:45 am de hoy cae dentro de la ventana de las 7:30 pm', () => {
    const { inicio, fin } = ventanaDeHoy({ ahora: TARDE_EN_MEXICO, zona: CDMX });
    const entrada = new Date('2026-09-04T13:45:00.000Z'); // 07:45 locales

    expect(entrada >= inicio).toBe(true);
    expect(entrada < fin).toBe(true);
  });

  it('la ventana vieja en UTC perdía esa misma entrada (regresión)', () => {
    // Lo que hacía `ventanaHoyUtc`: el día del meridiano de Greenwich.
    const inicioViejo = new Date(
      Date.UTC(
        TARDE_EN_MEXICO.getUTCFullYear(),
        TARDE_EN_MEXICO.getUTCMonth(),
        TARDE_EN_MEXICO.getUTCDate(),
      ),
    );
    const entrada = new Date('2026-09-04T13:45:00.000Z');

    expect(inicioViejo.toISOString()).toBe('2026-09-05T00:00:00.000Z');
    expect(entrada >= inicioViejo).toBe(false);
  });

  it('a las 00:30 am el día ya cambió aunque en UTC sean las 6:30', () => {
    const madrugada = new Date('2026-09-04T06:30:00.000Z');

    expect(fechaEnZona(madrugada, CDMX)).toBe('2026-09-04');
    expect(ventanaDeHoy({ ahora: madrugada, zona: CDMX }).inicio.toISOString()).toBe(
      '2026-09-04T06:00:00.000Z',
    );
  });

  it('a las 23:59 sigue siendo el mismo día escolar', () => {
    const casiMedianoche = new Date('2026-09-05T05:59:00.000Z');
    expect(hoyEnZona({ ahora: casiMedianoche, zona: CDMX })).toBe('2026-09-04');
  });

  it('un minuto después ya es el día siguiente', () => {
    const medianoche = new Date('2026-09-05T06:00:00.000Z');
    expect(hoyEnZona({ ahora: medianoche, zona: CDMX })).toBe('2026-09-05');
  });

  it('la ventana de una fecha explícita no depende del reloj', () => {
    const { inicio, fin } = ventanaDelDia('2026-02-17', CDMX);
    expect(inicio.toISOString()).toBe('2026-02-17T06:00:00.000Z');
    expect(fin.toISOString()).toBe('2026-02-18T06:00:00.000Z');
  });
});

describe('el desfase se pregunta a la zona, no se teclea', () => {
  it('el centro del país está en -6 en enero y en julio (sin verano desde 2022)', () => {
    const enero = desfaseZonaMs(new Date('2026-01-15T12:00:00.000Z'), CDMX);
    const julio = desfaseZonaMs(new Date('2026-07-15T12:00:00.000Z'), CDMX);
    expect(enero / 3_600_000).toBe(-6);
    expect(julio / 3_600_000).toBe(-6);
  });

  it('Tijuana sí cambia de hora: -8 en enero, -7 en julio', () => {
    expect(desfaseZonaMs(new Date('2026-01-15T12:00:00.000Z'), TIJUANA) / 3_600_000).toBe(-8);
    expect(desfaseZonaMs(new Date('2026-07-15T12:00:00.000Z'), TIJUANA) / 3_600_000).toBe(-7);
  });

  it('Cancún vive en -5 todo el año', () => {
    expect(desfaseZonaMs(new Date('2026-01-15T12:00:00.000Z'), CANCUN) / 3_600_000).toBe(-5);
    expect(desfaseZonaMs(new Date('2026-07-15T12:00:00.000Z'), CANCUN) / 3_600_000).toBe(-5);
  });

  it('el día del adelanto dura 23 horas y el del atraso 25 (por eso no es inicio+24h)', () => {
    const adelanto = ventanaDelDia('2026-03-08', TIJUANA);
    const atraso = ventanaDelDia('2026-11-01', TIJUANA);

    expect((adelanto.fin.getTime() - adelanto.inicio.getTime()) / 3_600_000).toBe(23);
    expect((atraso.fin.getTime() - atraso.inicio.getTime()) / 3_600_000).toBe(25);
  });

  it('ese mismo día, en el centro del país, siguen siendo 24 horas', () => {
    const { inicio, fin } = ventanaDelDia('2026-03-08', CDMX);
    expect((fin.getTime() - inicio.getTime()) / 3_600_000).toBe(24);
  });

  it('la medianoche local de una zona con verano no se calcula con el desfase de ayer', () => {
    // 8-mar-2026 en Tijuana empieza a las 00:00 PST = 08:00 UTC.
    expect(inicioDelDiaEnZona('2026-03-08', TIJUANA).toISOString()).toBe(
      '2026-03-08T08:00:00.000Z',
    );
    // El día siguiente ya arranca en PDT = 07:00 UTC.
    expect(inicioDelDiaEnZona('2026-03-09', TIJUANA).toISOString()).toBe(
      '2026-03-09T07:00:00.000Z',
    );
  });
});

describe('ZONA_ESCOLAR', () => {
  it('sin variable usa la zona del centro del país', () => {
    expect(zonaEscolar({})).toBe(ZONA_ESCOLAR_POR_OMISION);
    expect(zonaEscolar({ ZONA_ESCOLAR: '   ' })).toBe(ZONA_ESCOLAR_POR_OMISION);
  });

  it('respeta una zona IANA válida', () => {
    expect(zonaEscolar({ ZONA_ESCOLAR: TIJUANA })).toBe(TIJUANA);
  });

  it('con una zona inventada avisa y sigue con la de omisión, sin tumbar la API', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(zonaEscolar({ ZONA_ESCOLAR: 'Mexico/Puebla_Centro' })).toBe(
      ZONA_ESCOLAR_POR_OMISION,
    );
    warn.mockRestore();
  });

  it('reconoce zonas válidas e inválidas', () => {
    expect(esZonaValida(CDMX)).toBe(true);
    expect(esZonaValida('No/Existe')).toBe(false);
  });
});
