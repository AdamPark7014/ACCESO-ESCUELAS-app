import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  cuandoLegible,
  diasLegibles,
  dondeLegible,
  fraseDeRegla,
  problemasDeRegla,
  quienLegible,
  reglaNueva,
  vencida,
} from './describir';

describe('reglas dichas en español', () => {
  it('días', () => {
    assert.equal(diasLegibles([]), 'todos los días');
    assert.equal(diasLegibles([1, 2, 3, 4, 5]), 'lun a vie');
    assert.equal(diasLegibles([6, 7]), 'sáb y dom');
    assert.equal(diasLegibles([5, 1, 3]), 'lun, mié y vie');
    assert.equal(diasLegibles([1, 2, 3, 4, 5, 6, 7]), 'todos los días');
  });

  it('quién', () => {
    const base = { tiposPersona: ['ALUMNO' as const], niveles: [], grupoIds: [], personaIds: [] };
    assert.equal(quienLegible(base), 'alumnos');
    assert.equal(
      quienLegible({ ...base, niveles: ['PREESCOLAR', 'PRIMARIA'] }),
      'alumnos de preescolar y primaria',
    );
    assert.equal(
      quienLegible({ ...base, grupoIds: ['g1'] }, { grupos: { g1: '3°A' } }),
      'alumnos · 3°A',
    );
    assert.equal(
      quienLegible({ ...base, personaIds: ['p1', 'p2'] }, { personas: { p1: 'Ana', p2: 'Luis' } }),
      'Ana y Luis',
    );
    assert.equal(quienLegible({ ...base, personaIds: ['p1', 'p2'] }), '2 personas elegidas');
    assert.equal(quienLegible({ ...base, tiposPersona: [] }), 'todos');
  });

  it('cuándo y por dónde', () => {
    assert.equal(
      cuandoLegible({
        diasSemana: [1, 2, 3, 4, 5],
        horaDesde: '08:00',
        horaHasta: '13:00',
        calendario: 'SOLO_LABORABLES',
        vigenteDesde: '2026-11-24',
        vigenteHasta: '2026-11-24',
      }),
      'lun a vie, 08:00–13:00, solo días de clase, solo el 24 nov',
    );
    assert.equal(dondeLegible({ sentido: 'SALIDA', puertaIds: [] }), 'salidas por cualquier puerta');
    assert.equal(
      dondeLegible({ sentido: 'ENTRADA', puertaIds: ['a'] }, { a: 'Puerta norte' }),
      'entradas por Puerta norte',
    );
  });

  it('una frase completa', () => {
    const r = { ...reglaNueva('TOLERANCIA_ENTRADA'), nombre: 'Lluvia', toleranciaMin: 15 };
    assert.equal(
      fraseDeRegla(r),
      '15 min de tolerancia para alumnos: entradas por cualquier puerta, todos los días, todo el día.',
    );
  });

  it('valores por omisión coherentes por efecto', () => {
    assert.equal(reglaNueva('ALERTA_SALIDA').sentido, 'SALIDA');
    assert.equal(reglaNueva('ALERTA_SALIDA').severidad, 'URGENTE');
    assert.equal(reglaNueva('EXIMIR_RETARDO').sentido, 'ENTRADA');
    assert.equal(reglaNueva('ALERTA_PASO').sentido, 'CUALQUIERA');
    assert.equal(reglaNueva('TOLERANCIA_ENTRADA').toleranciaMin, 10);
  });

  it('problemas detectados antes de mandar', () => {
    const p = problemasDeRegla({
      ...reglaNueva('AUTORIZAR_SALIDA'),
      nombre: ' ',
      vigenteDesde: '2026-12-02',
      vigenteHasta: '2026-12-01',
    });
    assert.ok(p.nombre);
    assert.ok(p.vigenteHasta);
    assert.ok(p.personaIds);
    assert.deepEqual(problemasDeRegla({ ...reglaNueva('ALERTA_SALIDA'), nombre: 'Ok' }), {});
  });

  it('vencida', () => {
    assert.equal(vencida({ vigenteHasta: '2026-11-01' }, '2026-11-22'), true);
    assert.equal(vencida({ vigenteHasta: null }, '2026-11-22'), false);
  });
});
