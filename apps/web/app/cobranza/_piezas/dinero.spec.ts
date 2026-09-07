/**
 * El dinero, comprobado.
 *
 * Estas pruebas no persiguen cobertura de línea: persiguen las tres maneras
 * concretas en que esta pantalla puede mentirle a la administradora del
 * colegio, que son las tres que el archivo dice querer evitar.
 *
 *   1. Un total sumado en pesos flotantes en vez de en centavos enteros.
 *   2. Un importe sin separador de miles, donde $300 y $30,000 se leen igual.
 *   3. Un `undefined` del `groupBy` del servidor pintado como «$NaN».
 *
 * Ninguna de las tres la ve `tsc`: en las tres el tipo es correcto.
 *
 * Sobre los `as unknown as`: `CargoConAlumno` arrastra la entidad entera de
 * Prisma (`Alumno`, `Persona`, `CicloEscolar`, `PagoIntento`…), y escribirla
 * completa en cada caso enterraría la prueba bajo cincuenta campos que el
 * código bajo prueba ni mira. La conversión vive **solo** dentro de las dos
 * fábricas de abajo, y lo que se le pasa a cada una son exactamente los
 * campos que `dinero.ts` lee.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type { EstadoCargo } from '@escuela/dominio';
import type { CargoDelCobroConSimulado, TotalesDeCobranza } from '../../../lib/api';

import {
  PINTA,
  SIN_FAMILIA,
  aFilas,
  cobradoDeVerdadCentavos,
  desdeSobre,
  esSimulado,
  importeUnitario,
  normalizar,
  numero,
  pesos,
  pintaDeFila,
  porFamilia,
  porcentaje,
  sePuedeCobrar,
  sePuedeCondonar,
  totalizar,
} from './dinero';

/* ── Fábricas ──────────────────────────────────────────────────────────── */

interface DatosDeCargo {
  id?: string;
  estado?: EstadoCargo;
  montoCentavos?: number;
  alumnoId?: string;
  alumnoNombre?: string | null;
  familiaId?: string | null;
  familiaNombre?: string | null;
  cicloId?: string;
  cicloNombre?: string | null;
  simulado?: boolean;
  motivoPago?: string | null;
  motivoCondonacion?: string | null;
  registradoPorId?: string | null;
  intentos?: { proveedor: string }[];
}

let secuencia = 0;

function cargo(d: DatosDeCargo = {}): CargoDelCobroConSimulado {
  secuencia += 1;
  const alumnoId = d.alumnoId ?? `alu-${secuencia}`;
  return {
    id: d.id ?? `car-${secuencia}`,
    alumnoId,
    cicloId: d.cicloId ?? 'ciclo-2026',
    quienPaga: 'FAMILIA',
    estado: d.estado ?? 'PENDIENTE',
    montoCentavos: d.montoCentavos ?? 30_000,
    motivoCondonacion: d.motivoCondonacion ?? null,
    simulado: d.simulado ?? false,
    motivoPago: d.motivoPago ?? null,
    registradoPorId: d.registradoPorId ?? null,
    alumno: {
      id: alumnoId,
      familiaId: d.familiaId === undefined ? 'fam-1' : d.familiaId,
      persona: d.alumnoNombre === null ? {} : { nombre: d.alumnoNombre ?? `Alumno ${secuencia}` },
      familia:
        d.familiaNombre === null
          ? null
          : { id: d.familiaId ?? 'fam-1', nombre: d.familiaNombre ?? 'Familia Gómez' },
    },
    ciclo: d.cicloNombre === null ? null : { nombre: d.cicloNombre ?? '2026-2027' },
    intentos: d.intentos ?? [],
  } as unknown as CargoDelCobroConSimulado;
}

function sobre(d: Partial<TotalesDeCobranza> = {}): TotalesDeCobranza {
  return {
    cargos: 0,
    emitidoCentavos: 0,
    cobradoCentavos: 0,
    porCobrarCentavos: 0,
    condonadoCentavos: 0,
    simuladoCentavos: 0,
    simuladoCargos: 0,
    porEstado: {},
    ...d,
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   Cómo se lee un importe
   ══════════════════════════════════════════════════════════════════════════ */

test('trescientos pesos y treinta mil no se leen igual de un vistazo', () => {
  // El fallo de `toFixed`: «$30300.00» sin comas. Con 138 familias delante,
  // quien revisa la lista distingue las cifras por la coma, no contando ceros.
  assert.equal(pesos(30_000), '$300.00');
  assert.equal(pesos(3_000_000), '$30,000.00');
});

test('un importe siempre lleva su símbolo de moneda y sus dos decimales', () => {
  assert.equal(pesos(0), '$0.00');
  assert.equal(pesos(1), '$0.01');
  assert.equal(pesos(99), '$0.99');
});

test('un saldo a favor se pinta en negativo y no como si se debiera', () => {
  assert.equal(pesos(-50_000), '-$500.00');
});

test('el total del plantel entero no se parte por millares perdidos', () => {
  assert.equal(pesos(231_000_000), '$2,310,000.00');
});

test('un conteo de mil doscientos cuatro alumnos se lee «1,204»', () => {
  assert.equal(numero(1204), '1,204');
  assert.equal(numero(0), '0');
});

test('el avance de cobranza se enseña sin decimales y con espacio antes del signo', () => {
  // Recibe la fracción, no el porcentaje ya multiplicado: si algún día alguien
  // le pasa 73 en vez de 0.73, esto lo delata como «7300 %».
  assert.equal(porcentaje(0.734), '73 %');
  assert.equal(porcentaje(0), '0 %');
  assert.equal(porcentaje(1), '100 %');
});

test('buscar «gomez» sin acento encuentra a la Familia Gómez', () => {
  assert.equal(normalizar('  Familia GÓMEZ  '), 'familia gomez');
  assert.equal(normalizar('Muñoz Peña'), 'munoz pena');
});

/* ══════════════════════════════════════════════════════════════════════════
   Qué se puede hacer con un cargo
   ══════════════════════════════════════════════════════════════════════════ */

test('un cargo vencido no ofrece el botón de pagar, porque la pasarela lo rechaza', () => {
  assert.equal(sePuedeCobrar('PENDIENTE'), true);
  assert.equal(sePuedeCobrar('VENCIDO'), false);
  assert.equal(sePuedeCobrar('PAGADO'), false);
  assert.equal(sePuedeCobrar('CONDONADO'), false);
});

test('condonar sí admite un vencido: la deuda no desaparece al vencer', () => {
  assert.equal(sePuedeCondonar('PENDIENTE'), true);
  assert.equal(sePuedeCondonar('VENCIDO'), true);
  assert.equal(sePuedeCondonar('PAGADO'), false);
  // OJO: el comentario de `dinero.ts` dice que el servicio trata CONDONADO
  // como idempotente, y aquí la pantalla lo niega. Es la decisión correcta
  // para un botón —no hay nada que condonar dos veces— pero si alguien lee
  // solo el comentario esperará `true`. Se fija el comportamiento real.
  assert.equal(sePuedeCondonar('CONDONADO'), false);
});

test('los cuatro estados tienen nombre en castellano, nunca la constante del enum', () => {
  const estados: EstadoCargo[] = ['PENDIENTE', 'PAGADO', 'VENCIDO', 'CONDONADO'];
  for (const e of estados) {
    assert.ok(PINTA[e], `falta la pinta de ${e}`);
    assert.notEqual(PINTA[e].texto, e, `${e} se está pintando con la constante del enum`);
    assert.ok(PINTA[e].explicacion.length > 20, `${e} no explica qué significa`);
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   Totales sumados en el navegador
   ══════════════════════════════════════════════════════════════════════════ */

test('sin un solo cargo, el avance no es 0 % sino «no se sabe»', () => {
  // 0/0 no es cero. Un plantel al que aún no se le ha emitido nada no lleva
  // «0 % cobrado»: no lleva nada, y el indicador tiene que callarse.
  const t = totalizar([]);
  assert.equal(t.cargos, 0);
  assert.equal(t.avance, null);
  assert.equal(t.emitidoCentavos, 0);
  assert.deepEqual(t.porEstado, { PENDIENTE: 0, PAGADO: 0, CONDONADO: 0, VENCIDO: 0 });
});

test('setenta y siete colegiaturas de trescientos pesos suman exactamente $23,100', () => {
  // La prueba de que se suma en centavos enteros. En pesos flotantes,
  // 300.00 * 77 no da lo que da la caja.
  const cargos = Array.from({ length: 77 }, () => cargo({ estado: 'PAGADO', montoCentavos: 30_000 }));
  const t = totalizar(cargos);
  assert.equal(t.cobradoCentavos, 2_310_000);
  assert.equal(pesos(t.cobradoCentavos), '$23,100.00');
  assert.ok(Number.isInteger(t.cobradoCentavos), 'el total dejó de ser un entero de centavos');
});

test('lo que falta por cobrar incluye lo vencido: la deuda no se borra al vencer', () => {
  const t = totalizar([
    cargo({ estado: 'PENDIENTE', montoCentavos: 30_000 }),
    cargo({ estado: 'VENCIDO', montoCentavos: 50_000 }),
    cargo({ estado: 'PAGADO', montoCentavos: 10_000 }),
  ]);
  assert.equal(t.pendienteCentavos, 30_000);
  assert.equal(t.vencidoCentavos, 50_000);
  assert.equal(t.porCobrarCentavos, 80_000);
});

test('una beca no cuenta como fallo de cobranza', () => {
  // Lo condonado fuera del denominador: un colegio que becó a media escuela y
  // cobró todo lo demás va al 100 %, no al 50 %.
  const t = totalizar([
    cargo({ estado: 'PAGADO', montoCentavos: 30_000 }),
    cargo({ estado: 'CONDONADO', montoCentavos: 30_000 }),
  ]);
  assert.equal(t.condonadoCentavos, 30_000);
  assert.equal(t.avance, 1);
});

test('un plantel que solo condonó no tiene avance que enseñar', () => {
  const t = totalizar([cargo({ estado: 'CONDONADO', montoCentavos: 30_000 })]);
  assert.equal(t.avance, null, 'con nada cobrable el porcentaje no significa nada');
  assert.equal(t.emitidoCentavos, 30_000, 'aunque no sea cobrable, sí se emitió');
});

test('un cargo dado por pagado sin cobrar no es caja, aunque cuente como cerrado', () => {
  const t = totalizar([
    cargo({ estado: 'PAGADO', montoCentavos: 30_000 }),
    cargo({ estado: 'PAGADO', montoCentavos: 60_000, simulado: true }),
  ]);
  assert.equal(t.cobradoCentavos, 90_000, 'el avance de gestión sí los cuenta a los dos');
  assert.equal(t.simuladoCentavos, 60_000);
  assert.equal(t.simuladoCargos, 1);
  assert.equal(cobradoDeVerdadCentavos(t), 30_000, 'la caja de verdad son treinta mil menos');
  assert.equal(t.avance, 1);
});

test('«pagado sin cobro» se lee del veredicto del servidor, no de la columna cruda', () => {
  // Los cargos que se saldaron antes del 5-sep-2026 traen `pagoSimulado: false`
  // aunque nadie pagara nada; el servidor ya mira el intento DEMO por ellos.
  assert.equal(esSimulado(cargo({ simulado: true })), true);
  assert.equal(esSimulado(cargo({ simulado: false })), false);
  assert.equal(
    esSimulado({ pagoSimulado: true } as unknown as CargoDelCobroConSimulado),
    false,
    'la pantalla no puede dar una segunda opinión sobre el mismo hecho',
  );
});

/* ══════════════════════════════════════════════════════════════════════════
   Totales del servidor
   ══════════════════════════════════════════════════════════════════════════ */

test('un plantel sin condonaciones no pinta «$NaN» en la casilla de condonado', () => {
  // `porEstado` llega de un `groupBy`: solo trae los estados que existen.
  const t = desdeSobre(sobre({ cargos: 3, porEstado: { PAGADO: { cargos: 3, centavos: 90_000 } } }));
  assert.equal(t.pendienteCentavos, 0);
  assert.equal(t.vencidoCentavos, 0);
  assert.deepEqual(t.porEstado, { PENDIENTE: 0, PAGADO: 3, VENCIDO: 0, CONDONADO: 0 });
  for (const [clave, valor] of Object.entries(t)) {
    if (typeof valor === 'number') assert.ok(!Number.isNaN(valor), `${clave} salió NaN`);
  }
});

test('el avance del servidor deja fuera lo condonado, igual que la suma local', () => {
  const t = desdeSobre(
    sobre({
      cargos: 3,
      emitidoCentavos: 90_000,
      cobradoCentavos: 30_000,
      porCobrarCentavos: 30_000,
      condonadoCentavos: 30_000,
    }),
  );
  assert.equal(t.avance, 0.5);
  assert.equal(porcentaje(t.avance!), '50 %');
});

test('un sobre vacío del servidor tampoco inventa un 0 % de avance', () => {
  assert.equal(desdeSobre(sobre()).avance, null);
});

test('los totales del servidor y los de la suma local dicen lo mismo con los mismos cargos', () => {
  // Los dos productores comparten tipo a propósito. Si uno de los dos cambia
  // de criterio —qué entra en el denominador, qué es «por cobrar»— la pantalla
  // enseñaría una cifra distinta según si pidió una página o la colección.
  const cargos = [
    cargo({ estado: 'PAGADO', montoCentavos: 30_000 }),
    cargo({ estado: 'PENDIENTE', montoCentavos: 20_000 }),
    cargo({ estado: 'VENCIDO', montoCentavos: 10_000 }),
    cargo({ estado: 'CONDONADO', montoCentavos: 40_000 }),
  ];
  const local = totalizar(cargos);
  const servidor = desdeSobre(
    sobre({
      cargos: 4,
      emitidoCentavos: 100_000,
      cobradoCentavos: 30_000,
      porCobrarCentavos: 30_000,
      condonadoCentavos: 40_000,
      porEstado: {
        PAGADO: { cargos: 1, centavos: 30_000 },
        PENDIENTE: { cargos: 1, centavos: 20_000 },
        VENCIDO: { cargos: 1, centavos: 10_000 },
        CONDONADO: { cargos: 1, centavos: 40_000 },
      },
    }),
  );
  assert.deepEqual(servidor, local);
});

/* ══════════════════════════════════════════════════════════════════════════
   El importe unitario del ciclo
   ══════════════════════════════════════════════════════════════════════════ */

test('sin cargos emitidos, el diálogo no se inventa trescientos pesos', () => {
  assert.equal(importeUnitario([]), null);
});

test('con un solo cargo, ese es el importe del ciclo', () => {
  assert.equal(importeUnitario([cargo({ montoCentavos: 45_000 })]), 45_000);
});

test('tras un cambio de precio manda el importe más repetido, no el primero de la lista', () => {
  const cargos = [
    cargo({ montoCentavos: 50_000 }),
    cargo({ montoCentavos: 30_000 }),
    cargo({ montoCentavos: 30_000 }),
    cargo({ montoCentavos: 30_000 }),
  ];
  assert.equal(importeUnitario(cargos), 30_000);
});

/* ══════════════════════════════════════════════════════════════════════════
   Filas de la tabla
   ══════════════════════════════════════════════════════════════════════════ */

test('un cargo de una familia que no está en el listado lo dice, no escribe «undefined»', () => {
  const [fila] = aFilas([cargo({ familiaId: 'fam-9', familiaNombre: null })]);
  assert.equal(fila!.familia, SIN_FAMILIA);
});

test('si la familia no viaja en el cargo, se busca en el listado antes de rendirse', () => {
  const [fila] = aFilas(
    [cargo({ familiaId: 'fam-9', familiaNombre: null })],
    new Map([['fam-9', 'Familia Ramírez']]),
  );
  assert.equal(fila!.familia, 'Familia Ramírez');
});

test('un alumno sin nombre no deja la celda en blanco', () => {
  const [fila] = aFilas([cargo({ alumnoNombre: null })]);
  assert.equal(fila!.alumno, 'Alumno sin nombre');
});

test('un cargo sin ciclo se dice, no se cuela como si tuviera uno', () => {
  const [fila] = aFilas([cargo({ cicloNombre: null })]);
  assert.equal(fila!.ciclo, 'Sin ciclo');
});

test('el texto de búsqueda de la fila junta alumno y familia ya sin acentos', () => {
  const [fila] = aFilas([cargo({ alumnoNombre: 'Ángel Muñoz', familiaNombre: 'Familia Gómez' })]);
  assert.equal(fila!.buscable, 'angel munoz familia gomez');
});

test('un cargo sin intentos de pago cuenta cero, no undefined', () => {
  const [fila] = aFilas([cargo({ intentos: [] })]);
  assert.equal(fila!.intentos, 0);
  assert.equal(fila!.ultimoProveedor, null);
});

test('el proveedor que se enseña es el del intento más reciente', () => {
  // La API manda los tres últimos, del más nuevo al más viejo.
  const [fila] = aFilas([cargo({ intentos: [{ proveedor: 'STRIPE' }, { proveedor: 'DEMO' }] })]);
  assert.equal(fila!.intentos, 2);
  assert.equal(fila!.ultimoProveedor, 'STRIPE');
});

test('un cargo simulado no se pinta con el verde de «el dinero entró»', () => {
  const pintado = pintaDeFila({ estado: 'PAGADO', simulado: true });
  assert.equal(pintado.texto, 'Pagado sin cobro');
  assert.equal(pintado.color, 'warning');
  assert.notEqual(pintado.color, PINTA.PAGADO.color);
});

test('un cargo pagado de verdad sí se pinta como pagado', () => {
  assert.deepEqual(pintaDeFila({ estado: 'PAGADO', simulado: false }), PINTA.PAGADO);
});

/* ══════════════════════════════════════════════════════════════════════════
   A quién hay que llamar
   ══════════════════════════════════════════════════════════════════════════ */

test('dos familias que se apellidan igual no se funden en una sola llamada', () => {
  const filas = aFilas([
    cargo({ familiaId: 'fam-1', familiaNombre: 'Familia García', montoCentavos: 30_000 }),
    cargo({ familiaId: 'fam-2', familiaNombre: 'Familia García', montoCentavos: 50_000 }),
  ]);
  const familias = porFamilia(filas);
  assert.equal(familias.length, 2);
  assert.deepEqual(
    familias.map((f) => f.id),
    ['fam-2', 'fam-1'],
    'ordenadas por adeudo, que es el orden en que se hacen las llamadas',
  );
});

test('tres colegiaturas de un mismo hijo no lo cuentan como tres alumnos', () => {
  const filas = aFilas([
    cargo({ alumnoId: 'alu-x', familiaId: 'fam-1' }),
    cargo({ alumnoId: 'alu-x', familiaId: 'fam-1' }),
    cargo({ alumnoId: 'alu-y', familiaId: 'fam-1' }),
  ]);
  const [familia] = porFamilia(filas);
  assert.equal(familia!.cargos, 3);
  assert.equal(familia!.alumnos, 2);
});

test('en el adeudo de una familia, lo vencido cuenta y lo condonado no', () => {
  const filas = aFilas([
    cargo({ familiaId: 'fam-1', estado: 'PENDIENTE', montoCentavos: 30_000 }),
    cargo({ familiaId: 'fam-1', estado: 'VENCIDO', montoCentavos: 20_000 }),
    cargo({ familiaId: 'fam-1', estado: 'CONDONADO', montoCentavos: 90_000 }),
    cargo({ familiaId: 'fam-1', estado: 'PAGADO', montoCentavos: 10_000 }),
  ]);
  const [familia] = porFamilia(filas);
  assert.equal(familia!.porCobrarCentavos, 50_000);
  assert.equal(familia!.condonadoCentavos, 90_000);
  assert.equal(familia!.cobradoCentavos, 10_000);
});

test('un «pagado» de una familia que no pagó nada se dice también en su fila', () => {
  const filas = aFilas([
    cargo({ familiaId: 'fam-1', estado: 'PAGADO', montoCentavos: 60_000, simulado: true }),
  ]);
  const [familia] = porFamilia(filas);
  assert.equal(familia!.cobradoCentavos, 60_000);
  assert.equal(familia!.simuladoCentavos, 60_000);
});

test('dos familias empatadas en adeudo salen por orden alfabético español', () => {
  const filas = aFilas([
    cargo({ familiaId: 'fam-z', familiaNombre: 'Familia Zúñiga', montoCentavos: 30_000 }),
    cargo({ familiaId: 'fam-a', familiaNombre: 'Familia Ávila', montoCentavos: 30_000 }),
  ]);
  assert.deepEqual(
    porFamilia(filas).map((f) => f.familia),
    ['Familia Ávila', 'Familia Zúñiga'],
  );
});

test('sin cargos no hay a quién llamar, y la lista sale vacía en vez de con una fila fantasma', () => {
  assert.deepEqual(porFamilia([]), []);
});

test('dos alumnos sin familia son dos filas, no una bolsa común', () => {
  // Meterlos juntos diría «Familia sin identificar debe $600» de dos hogares
  // distintos, y esa llamada no se le puede hacer a nadie.
  const filas = aFilas([
    cargo({ alumnoId: 'alu-1', familiaId: null, familiaNombre: null }),
    cargo({ alumnoId: 'alu-2', familiaId: null, familiaNombre: null }),
  ]);
  const familias = porFamilia(filas);
  assert.equal(familias.length, 2);
  assert.deepEqual(new Set(familias.map((f) => f.familia)), new Set([SIN_FAMILIA]));
});

test('si el primer cargo llega sin nombre de familia, lo pone el siguiente que sí lo trae', () => {
  // La expectativa era la contraria y era el defecto: el nombre se tomaba del
  // PRIMER cargo del grupo y no se corregía después, así que con `/cargos`
  // paginado —el orden lo elige el servidor— la misma familia salía «sin
  // identificar» o con su apellido según qué página se hubiera cargado. El
  // nombre no puede depender del orden de llegada de las filas.
  const filas = aFilas([
    cargo({ familiaId: 'fam-9', familiaNombre: null }),
    cargo({ familiaId: 'fam-9', familiaNombre: 'Familia Ramírez' }),
  ]);
  const [familia] = porFamilia(filas);
  assert.equal(familia!.familia, 'Familia Ramírez');
  assert.equal(familia!.cargos, 2, 'agrupar por id sí funciona: son dos cargos de una familia');
});

test('el nombre de la familia no cambia según la página: las dos ordenaciones dan lo mismo', () => {
  const conNombre = cargo({ familiaId: 'fam-9', familiaNombre: 'Familia Ramírez' });
  const sinNombre = cargo({ familiaId: 'fam-9', familiaNombre: null });
  assert.equal(porFamilia(aFilas([sinNombre, conNombre]))[0]!.familia, 'Familia Ramírez');
  assert.equal(porFamilia(aFilas([conNombre, sinNombre]))[0]!.familia, 'Familia Ramírez');
});

test('si ningún cargo trae el nombre, la fila lo dice en vez de inventarlo', () => {
  const filas = aFilas([
    cargo({ familiaId: 'fam-9', familiaNombre: null }),
    cargo({ familiaId: 'fam-9', familiaNombre: null }),
  ]);
  assert.equal(porFamilia(filas)[0]!.familia, SIN_FAMILIA);
});
