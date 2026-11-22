/**
 * La aritmética del calendario, comprobada.
 *
 * Lo que se fija aquí son los errores que no se ven en la pantalla del que
 * programa: la cabecera del mes leída desde otra zona, la semana que cruza de
 * mes y un .ics que Google Calendar rechaza por una coma sin escapar.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import dayjs from 'dayjs';

import { aIcs, anclaDeHoy, conMayuscula, mesYAnio, rejillaDeMes, semanaDe, tituloDeSemana } from './mes';

test('la cabecera dice el mes del ancla aunque el reloj vaya en UTC', () => {
  // El 1 de noviembre a medianoche UTC son las 18:00 del 31 de octubre en el
  // centro de México. La cabecera tiene que decir noviembre.
  const ancla = dayjs('2026-11-01').startOf('month');
  assert.match(mesYAnio(anclaDeHoy('2026-11-21')), /noviembre de 2026/);
  assert.equal(mesYAnio(ancla).includes('octubre'), false);
});

test('conMayuscula solo toca la primera letra', () => {
  assert.equal(conMayuscula('sábado, 21 de noviembre de 2026'), 'Sábado, 21 de noviembre de 2026');
  assert.equal(conMayuscula(''), '');
});

test('la rejilla de noviembre de 2026 empieza en lunes 26 de octubre', () => {
  const c = rejillaDeMes(anclaDeHoy('2026-11-21'), '2026-11-21');
  assert.equal(c[0]!.clave, '2026-10-26');
  assert.equal(c.length % 7, 0);
  assert.equal(c.find((x) => x.esHoy)?.clave, '2026-11-21');
});

test('la semana va de lunes a domingo, también cruzando de mes', () => {
  const s = semanaDe('2026-12-02', '2026-12-02');
  assert.deepEqual(
    s.map((d) => d.clave),
    ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'],
  );
  assert.equal(s[5]!.finDeSemana, true);
  assert.equal(s[2]!.esHoy, true);
  assert.match(tituloDeSemana('2026-12-02'), /30 de noviembre – 6 de diciembre de 2026/);
  assert.match(tituloDeSemana('2026-11-25'), /^23 – 29 de noviembre de 2026$/);
});

test('el .ics escapa comas y punto y coma, y escribe UTC', () => {
  const ics = aIcs(
    [
      {
        id: 'ev1',
        tenantId: 't',
        cursoId: null,
        curso: null,
        titulo: 'Junta; padres, 1o A',
        inicia: '2026-11-23T15:00:00.000Z',
        termina: '2026-11-23T16:30:00.000Z',
      } as never,
    ],
    new Date('2026-11-22T00:00:00.000Z'),
  );
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.ok(ics.includes('SUMMARY:Junta\\; padres\\, 1o A\r\n'));
  assert.match(ics, /DTSTART:20261123T150000Z\r\n/);
  assert.match(ics, /DTEND:20261123T163000Z\r\n/);
  assert.match(ics, /DESCRIPTION:Todo el plantel\r\n/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
});

test('sin clases: agrupa por día y cuenta solo hábiles que cierran para todos', async () => {
  const { sinClasesPorDia, diasHabilesPerdidos, describirSinClases } = await import('./sin-clases');
  const mapa = sinClasesPorDia([
    { id: 'a', fecha: '2026-11-16', tipo: 'FESTIVO_OFICIAL', motivo: 'Revolución', nivel: null },
    { id: 'b', fecha: '2026-11-27', tipo: 'CONSEJO_TECNICO', motivo: null, nivel: 'PREESCOLAR' },
    { id: 'c', fecha: '2026-11-27', tipo: 'CONSEJO_TECNICO', motivo: null, nivel: 'PRIMARIA' },
    { id: 'd', fecha: '2026-11-21', tipo: 'SUSPENSION', motivo: null, nivel: null },
  ]);
  assert.equal(mapa.get('2026-11-27')?.length, 2);
  const casillas = rejillaDeMes(anclaDeHoy('2026-11-10'), '2026-11-10');
  // El 16 (lunes) cuenta; el 21 es sábado; el 27 no cierra para todos.
  assert.equal(diasHabilesPerdidos(mapa, casillas), 1);
  assert.equal(
    describirSinClases({ tipo: 'CONSEJO_TECNICO', nivel: 'PREESCOLAR' }),
    'Consejo técnico · solo preescolar',
  );
});
