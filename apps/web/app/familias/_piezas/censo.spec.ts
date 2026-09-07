/**
 * El censo de familias, comprobado.
 *
 * La lista de trabajo de la secretaría sale de aquí: «231 adultos sin cuenta»
 * es lo que decide a quién se llama esta semana. Tres estados que se parecen y
 * que esta pantalla existe para distinguir:
 *
 *   · **Con cuenta activa** — entra al portal, recibe avisos, paga en línea.
 *   · **Con cuenta desactivada** — la cuenta existe y alguien la apagó. No es
 *     lo mismo que no tenerla: crear otra no es lo que hay que hacer.
 *   · **Sin cuenta** — el pendiente de verdad.
 *
 * Y la otra distinción, la de los hijos: «no tiene tutor vinculado» frente a
 * «no sabemos si lo tiene», que es lo que pasa cuando quien mira es RECEPCION
 * y no puede leer `/alumnos`.
 *
 * Los `as unknown as` viven solo en las fábricas: `FamiliaListada` y
 * `AlumnoListado` arrastran las entidades enteras de Prisma y `censo.ts` lee
 * un puñado de campos de cada una.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type { AlumnoListado, FamiliaListada, NivelEscolar } from '@escuela/dominio';

import {
  PARENTESCOS,
  adultosDe,
  aFilas,
  contar,
  filtrar,
  nivelLegible,
  normalizar,
  numero,
} from './censo';

/* ── Fábricas ──────────────────────────────────────────────────────────── */

interface DatosDeTutor {
  id?: string;
  nombre?: string;
  email?: string;
  telefono?: string | null;
  /** `'sin-cuenta'`, `'activa'` o `'desactivada'`. Los tres estados del portal. */
  portal?: 'sin-cuenta' | 'activa' | 'desactivada';
  ultimoAcceso?: string | null;
}

interface DatosDeHijo {
  id?: string;
  nombre?: string;
  nivel?: NivelEscolar;
  grupo?: string | null;
  activo?: boolean;
  /** `undefined` = `/familias` no trajo los vínculos embebidos. */
  vinculos?: Array<{ tutorId: string; nombre?: string; puedeConsentir?: boolean }>;
}

let n = 0;

function familia(d: { id?: string; nombre?: string; tutores?: DatosDeTutor[]; hijos?: DatosDeHijo[] } = {}): FamiliaListada {
  n += 1;
  return {
    id: d.id ?? `fam-${n}`,
    nombre: d.nombre ?? `Familia ${n}`,
    tutores: (d.tutores ?? []).map((t, i) => ({
      id: t.id ?? `tut-${n}-${i}`,
      nombre: t.nombre ?? `Tutor ${n}-${i}`,
      email: t.email ?? `t${n}${i}@ejemplo.mx`,
      telefono: t.telefono ?? null,
      usuario:
        (t.portal ?? 'sin-cuenta') === 'sin-cuenta'
          ? null
          : { id: `usr-${n}-${i}`, activo: t.portal === 'activa', ultimoAcceso: t.ultimoAcceso ?? null },
    })),
    alumnos: (d.hijos ?? []).map((h, i) => ({
      id: h.id ?? `alu-${n}-${i}`,
      nivel: h.nivel ?? 'PRIMARIA',
      activo: h.activo ?? true,
      persona: { nombre: h.nombre ?? `Hijo ${n}-${i}` },
      grupo: h.grupo === null ? null : { id: 'g-1', nombre: h.grupo ?? '3o Primaria B' },
      ...(h.vinculos === undefined
        ? {}
        : {
            tutores: h.vinculos.map((v) => ({
              parentesco: 'madre',
              puedeConsentir: v.puedeConsentir ?? true,
              tutor: { id: v.tutorId, nombre: v.nombre ?? v.tutorId },
            })),
          }),
    })),
  } as unknown as FamiliaListada;
}

/** Una entrada del padrón de `/alumnos`, para el cruce. */
function delPadron(id: string, vinculos: Array<{ tutorId: string; puedeConsentir?: boolean }> = []): AlumnoListado {
  return {
    id,
    nivel: 'PRIMARIA',
    activo: true,
    persona: { nombre: id },
    grupo: { id: 'g-9', nombre: '5o Primaria A' },
    familia: { id: 'fam-1', nombre: 'Familia 1' },
    tutores: vinculos.map((v, i) => ({
      id: `rel-${i}`,
      tutorId: v.tutorId,
      alumnoId: id,
      parentesco: 'padre',
      puedeConsentir: v.puedeConsentir ?? true,
      tutor: { id: v.tutorId, nombre: `Tutor ${v.tutorId}`, email: 'x@y.mx', telefono: null },
    })),
  } as unknown as AlumnoListado;
}

/* ══════════════════════════════════════════════════════════════════════════
   Los tres estados del portal
   ══════════════════════════════════════════════════════════════════════════ */

test('un tutor con cuenta activa entra al portal', () => {
  const [fila] = aFilas([familia({ tutores: [{ portal: 'activa' }] })]);
  const tutor = fila!.tutores[0]!;
  assert.equal(tutor.conPortal, true);
  assert.equal(tutor.portalDesactivado, false);
});

test('una cuenta desactivada no es lo mismo que no tener cuenta: no se crea otra', () => {
  const [fila] = aFilas([familia({ tutores: [{ portal: 'desactivada' }] })]);
  const tutor = fila!.tutores[0]!;
  assert.equal(tutor.conPortal, false, 'desactivada tampoco entra al portal');
  assert.equal(tutor.portalDesactivado, true, 'pero la cuenta existe');
});

test('un tutor sin cuenta es el pendiente de verdad, y no figura como desactivado', () => {
  const [fila] = aFilas([familia({ tutores: [{ portal: 'sin-cuenta' }] })]);
  const tutor = fila!.tutores[0]!;
  assert.equal(tutor.conPortal, false);
  assert.equal(tutor.portalDesactivado, false);
  assert.equal(tutor.ultimoAcceso, null);
});

test('«nunca ha entrado» y «no tiene cuenta» se distinguen', () => {
  const [fila] = aFilas([
    familia({
      tutores: [
        { id: 'nunca', portal: 'activa', ultimoAcceso: null },
        { id: 'entro', portal: 'activa', ultimoAcceso: '2026-09-01T15:00:00Z' },
      ],
    }),
  ]);
  const nunca = fila!.tutores.find((t) => t.id === 'nunca')!;
  const entro = fila!.tutores.find((t) => t.id === 'entro')!;
  assert.equal(nunca.conPortal, true, 'tiene cuenta aunque no la haya estrenado');
  assert.equal(nunca.ultimoAcceso, null);
  assert.equal(entro.ultimoAcceso, '2026-09-01T15:00:00Z');
});

test('el contacto de la familia es el primero que puede recibir el aviso', () => {
  const [fila] = aFilas([
    familia({
      tutores: [
        { id: 'sin', nombre: 'Sin cuenta', portal: 'sin-cuenta' },
        { id: 'con', nombre: 'Con cuenta', portal: 'activa' },
      ],
    }),
  ]);
  assert.equal(fila!.contacto?.id, 'con');
});

test('si nadie de la familia tiene cuenta, el contacto es el primer adulto y no «null»', () => {
  const [fila] = aFilas([familia({ tutores: [{ id: 'unico', portal: 'sin-cuenta' }] })]);
  assert.equal(fila!.contacto?.id, 'unico');
});

test('una familia sin ningún adulto no tiene contacto, y se dice', () => {
  const [fila] = aFilas([familia({ tutores: [], hijos: [{}] })]);
  assert.equal(fila!.contacto, null);
  assert.equal(fila!.sinTutores, true);
});

/* ══════════════════════════════════════════════════════════════════════════
   Quién responde por cada niño
   ══════════════════════════════════════════════════════════════════════════ */

test('un hijo con vínculo embebido sabe quién responde por él', () => {
  const [fila] = aFilas([
    familia({
      tutores: [{ id: 'mama' }],
      hijos: [{ id: 'nino', vinculos: [{ tutorId: 'mama', nombre: 'Guadalupe' }] }],
    }),
  ]);
  assert.equal(fila!.hijos[0]!.sinTutor, false);
  assert.equal(fila!.hijos[0]!.tutores[0]!.nombre, 'Guadalupe');
  assert.equal(fila!.tutores[0]!.hijosVinculados, 1);
  assert.equal(fila!.tutores[0]!.conFacultad, 1);
});

test('un hijo cuyos tutores no pueden consentir parece atendido y no lo está', () => {
  const [fila] = aFilas([
    familia({
      tutores: [{ id: 'abuela' }],
      hijos: [{ vinculos: [{ tutorId: 'abuela', puedeConsentir: false }] }],
    }),
  ]);
  assert.equal(fila!.hijos[0]!.sinTutor, false);
  assert.equal(fila!.hijos[0]!.sinQuienAutorice, true);
  assert.equal(fila!.tutores[0]!.hijosVinculados, 1);
  assert.equal(fila!.tutores[0]!.conFacultad, 0, 'está vinculada pero no puede firmar');
});

test('cuando /familias no trae los vínculos, se cruzan con el padrón de /alumnos', () => {
  const [fila] = aFilas(
    [familia({ tutores: [{ id: 'papa' }], hijos: [{ id: 'nino' }] })],
    [delPadron('nino', [{ tutorId: 'papa' }])],
  );
  assert.equal(fila!.hijos[0]!.tutores.length, 1);
  assert.equal(fila!.hijos[0]!.sinTutor, false);
});

test('el padrón también rellena el grupo que /familias no mandó', () => {
  const [fila] = aFilas(
    [familia({ hijos: [{ id: 'nino', grupo: null }] })],
    [delPadron('nino')],
  );
  assert.equal(fila!.hijos[0]!.grupo, '5o Primaria A');
});

test('el vínculo embebido manda sobre el del padrón: es el de la respuesta que se pidió', () => {
  const [fila] = aFilas(
    [familia({ tutores: [{ id: 'mama' }], hijos: [{ id: 'nino', vinculos: [{ tutorId: 'mama' }] }] })],
    [delPadron('nino', [{ tutorId: 'otro' }, { tutorId: 'y-otro' }])],
  );
  assert.deepEqual(
    fila!.hijos[0]!.tutores.map((t) => t.id),
    ['mama'],
  );
});

test('con padrón disponible, un hijo que no está en él queda como «no sabemos», no como «sin tutor»', () => {
  // El padrón llegó pero este alumno no viene en la página que se pidió.
  // Afirmar que le falta tutor sería inventar trabajo para la secretaría.
  const [fila] = aFilas([familia({ hijos: [{ id: 'nino' }] })], [delPadron('otro-nino')], true);
  assert.equal(fila!.hijos[0]!.sinTutor, false);
  assert.equal(fila!.hijos[0]!.sinQuienAutorice, false);
  assert.equal(fila!.hijosSinTutor, 0);
});

test('DISCREPANCIA: sin padrón (RECEPCION) sí se afirma que al hijo le falta tutor', () => {
  // El encabezado de `censo.ts` dice que cuando `/alumnos` no está disponible
  // «las relaciones quedan como desconocidas, que es distinto de inexistentes»,
  // y el comentario de la línea dice «Sin vínculos embebidos ni padrón no se
  // afirma que falte un tutor». El código hace lo contrario:
  //
  //   const relacionesConocidas = desdeFamilia.length > 0 || !!completo || !hayPadron;
  //
  // `!hayPadron` da relaciones CONOCIDAS, así que con RECEPCION —que no puede
  // leer `/alumnos`— todo hijo sin vínculos embebidos sale marcado «sin tutor».
  //
  // Puede que la línea sea correcta y los dos comentarios estén viejos: desde
  // W2-FAMILIA `/familias` embebe los vínculos, y un `tutores: []` embebido sí
  // significa «no tiene». Pero entonces la rama de `hayPadron` sobra, y hoy el
  // código y su documentación dicen cosas distintas. No es de este turno
  // decidir cuál gana. Se fija el comportamiento ACTUAL.
  const [fila] = aFilas([familia({ hijos: [{ id: 'nino' }] })], [], false);
  assert.equal(fila!.hijos[0]!.sinTutor, true);
  assert.equal(fila!.hijosSinTutor, 1);
});

/* ══════════════════════════════════════════════════════════════════════════
   Los recuentos
   ══════════════════════════════════════════════════════════════════════════ */

test('un censo vacío no produce indicadores en negativo ni NaN', () => {
  const r = contar([]);
  for (const [clave, valor] of Object.entries(r)) {
    assert.equal(valor, 0, `${clave} debería ser cero`);
  }
});

test('los adultos se cuentan por persona, no por familia', () => {
  const filas = aFilas([
    familia({ tutores: [{ portal: 'activa' }, { portal: 'sin-cuenta' }] }),
    familia({ tutores: [{ portal: 'sin-cuenta' }] }),
  ]);
  const r = contar(filas);
  assert.equal(r.familias, 2);
  assert.equal(r.tutores, 3);
  assert.equal(r.conPortal, 1);
  assert.equal(r.sinPortal, 2);
});

test('en el recuento, una cuenta desactivada tiene casilla propia y no engorda «sin cuenta»', () => {
  const filas = aFilas([
    familia({ tutores: [{ portal: 'desactivada' }, { portal: 'sin-cuenta' }] }),
  ]);
  const r = contar(filas);
  assert.equal(r.portalDesactivado, 1);
  assert.equal(r.sinPortal, 1, 'solo el que no tiene cuenta');
  assert.equal(r.conPortal, 0);
});

test('DEFECTO: la fila de la familia y el indicador no cuentan igual «sin portal»', () => {
  // `FilaFamilia.sinPortal` es `tutores.length - conPortal`, así que mete
  // dentro las cuentas DESACTIVADAS. `contar()` las saca a propósito
  // (`!conPortal && !portalDesactivado`). Los dos números salen en la misma
  // pantalla:
  //
  //   · El indicador dice «Sin cuenta: 0».
  //   · El filtro «sin-portal» —que usa `f.sinPortal > 0`— devuelve la familia.
  //   · `adultosDe(filas, true)` —que usa `!t.conPortal`— la mete en la lista
  //     de pendientes de la secretaría.
  //
  // O sea: cero pendientes según el KPI y una fila que atender según la tabla.
  // `censo.ts`, línea `sinPortal: tutores.length - conPortal,` dentro de
  // `aFilas`, contra `sinPortal:` dentro de `contar`.
  //
  // Se fija el comportamiento ACTUAL, sin arreglarlo.
  const filas = aFilas([familia({ tutores: [{ id: 'apagado', portal: 'desactivada' }] })]);
  assert.equal(contar(filas).sinPortal, 0, 'el indicador dice que no hay pendientes');
  assert.equal(filas[0]!.sinPortal, 1, 'la fila dice que sí lo hay');
  assert.equal(filtrar(filas, { busqueda: '', falta: 'sin-portal' }).length, 1);
  assert.deepEqual(
    adultosDe(filas, true).map((t) => t.id),
    ['apagado'],
  );
});

test('los hijos se cuentan sumando los de cada familia, sin repetir', () => {
  const filas = aFilas([
    familia({ hijos: [{ vinculos: [] }, { vinculos: [] }] }),
    familia({ hijos: [{ vinculos: [{ tutorId: 'x' }] }] }),
  ]);
  assert.equal(contar(filas).hijos, 3);
});

test('DEFECTO: «hijos sin tutor» está clavado en cero, porque una lista vacía se lee como «no sé»', () => {
  // `relacionesConocidas` pregunta `desdeFamilia.length > 0`, así que no
  // distingue «/familias no mandó los vínculos» de «los mandó y están
  // vacíos». Y `/familias` SÍ los manda siempre: el `include` de Prisma en
  // `familias.service.ts` devuelve `tutores: []` para el alumno que no tiene
  // ninguno.
  //
  // La otra mitad: `pantalla.tsx:228` llama `aFilas(lista, [], true)` —padrón
  // vacío, `hayPadron` en true—, así que `completo` es SIEMPRE `undefined`.
  // Resultado: `sinTutor` no se pone nunca, el indicador «hijos sin tutor»
  // enseña 0 aunque los haya, y el filtro local `hijos-sin-tutor` no encuentra
  // nada. El servidor sí sabe contarlos (`falta=hijos-sin-tutor`), de modo que
  // el filtro remoto y el indicador local se contradicen.
  //
  // `censo.ts`, dentro de `aFilas`:
  //   const relacionesConocidas = desdeFamilia.length > 0 || !!completo || !hayPadron;
  //
  // Se fija el comportamiento ACTUAL, sin arreglarlo. Cuando se corrija, este
  // caso tiene que pasar a `sinTutor: true` y `hijosSinTutor: 2`.
  const filas = aFilas([familia({ hijos: [{ vinculos: [] }, { vinculos: [] }] })], [], true);
  assert.equal(filas[0]!.hijos[0]!.sinTutor, false);
  assert.equal(filas[0]!.hijosSinTutor, 0);
  assert.equal(contar(filas).hijosSinTutor, 0);
  assert.deepEqual(filtrar(filas, { busqueda: '', falta: 'hijos-sin-tutor' }), []);
});

test('cruzado contra el padrón, el hijo sin tutor sí se detecta', () => {
  // La misma familia, con el padrón delante: ahí sí se afirma la falta. Es la
  // prueba de que la lógica sabe hacerlo y lo que falla es por dónde entra el
  // dato.
  const filas = aFilas([familia({ hijos: [{ id: 'nino', vinculos: [] }] })], [delPadron('nino', [])]);
  assert.equal(filas[0]!.hijos[0]!.sinTutor, true);
  assert.equal(contar(filas).hijosSinTutor, 1);
});

test('una familia sin hijos matriculados se cuenta aparte de una sin adultos', () => {
  const filas = aFilas([
    familia({ tutores: [{ portal: 'activa' }], hijos: [] }),
    familia({ tutores: [], hijos: [{ vinculos: [{ tutorId: 'x' }] }] }),
  ]);
  const r = contar(filas);
  assert.equal(r.sinHijos, 1);
  assert.equal(r.sinTutores, 1);
});

/* ══════════════════════════════════════════════════════════════════════════
   La vista por adultos
   ══════════════════════════════════════════════════════════════════════════ */

test('la lista de pendientes es de adultos, no de familias', () => {
  // 231 adultos repartidos en 137 familias: si la lista fuera de familias,
  // la secretaría abriría 137 fichas para despachar 231 pendientes.
  const filas = aFilas([
    familia({ nombre: 'Familia Ruiz', tutores: [{ id: 'r1', portal: 'activa' }, { id: 'r2', portal: 'sin-cuenta' }] }),
    familia({ nombre: 'Familia Ávila', tutores: [{ id: 'a1', portal: 'sin-cuenta' }] }),
  ]);
  assert.deepEqual(
    adultosDe(filas, true).map((t) => t.id),
    ['a1', 'r2'],
    'ordenados por familia y luego por nombre, en español',
  );
});

test('cada adulto lleva encima de qué familia viene, o no se le puede dar de alta', () => {
  // `POST /familias/:f/tutores/:tu/acceso-portal` necesita las dos claves.
  const filas = aFilas([familia({ id: 'fam-x', nombre: 'Familia Peña', tutores: [{ id: 'tu-x' }] })]);
  const [adulto] = adultosDe(filas, false);
  assert.equal(adulto!.familiaId, 'fam-x');
  assert.equal(adulto!.familiaNombre, 'Familia Peña');
});

test('un plantel donde ya todos tienen cuenta deja la lista de pendientes vacía', () => {
  const filas = aFilas([familia({ tutores: [{ portal: 'activa' }, { portal: 'activa' }] })]);
  assert.deepEqual(adultosDe(filas, true), []);
  assert.equal(adultosDe(filas, false).length, 2);
});

/* ══════════════════════════════════════════════════════════════════════════
   Orden, búsqueda y escritura
   ══════════════════════════════════════════════════════════════════════════ */

test('las familias salen en orden alfabético español, con la Á antes que la B', () => {
  const filas = aFilas([familia({ nombre: 'Familia Zúñiga' }), familia({ nombre: 'Familia Ávila' })]);
  assert.deepEqual(
    filas.map((f) => f.nombre),
    ['Familia Ávila', 'Familia Zúñiga'],
  );
});

test('el buscador encuentra la familia por el correo o el teléfono del adulto', () => {
  const filas = aFilas([
    familia({ nombre: 'Familia Ruiz', tutores: [{ email: 'lupita@correo.mx', telefono: '2221234567' }] }),
    familia({ nombre: 'Familia Ávila', tutores: [{ email: 'otro@correo.mx', telefono: null }] }),
  ]);
  assert.equal(filtrar(filas, { busqueda: 'lupita', falta: 'todas' }).length, 1);
  assert.equal(filtrar(filas, { busqueda: '2221234567', falta: 'todas' }).length, 1);
});

test('el buscador encuentra la familia por el nombre de un hijo, sin acentos', () => {
  const filas = aFilas([familia({ hijos: [{ nombre: 'Ángel Muñoz', vinculos: [] }] })]);
  assert.equal(filtrar(filas, { busqueda: 'angel munoz', falta: 'todas' }).length, 1);
  assert.equal(normalizar('  ÁNGEL Muñoz '), 'angel munoz');
});

test('sin filtro de falta se ven todas las familias', () => {
  const filas = aFilas([familia({ tutores: [{ portal: 'activa' }] }), familia({ tutores: [] })]);
  assert.equal(filtrar(filas, { busqueda: '', falta: 'todas' }).length, 2);
});

test('cada filtro de «qué falta» recoge lo suyo y nada más', () => {
  const filas = aFilas([
    familia({ id: 'sin-adultos', tutores: [], hijos: [{ vinculos: [{ tutorId: 'x' }] }] }),
    familia({ id: 'sin-hijos', tutores: [{ portal: 'activa' }], hijos: [] }),
    familia({
      id: 'hijo-suelto',
      tutores: [{ id: 'y', portal: 'activa' }],
      hijos: [{ vinculos: [] }],
    }),
  ]);
  const ids = (falta: 'sin-tutores' | 'sin-hijos' | 'hijos-sin-tutor') =>
    filtrar(filas, { busqueda: '', falta }).map((f) => f.id);
  assert.deepEqual(ids('sin-tutores'), ['sin-adultos']);
  assert.deepEqual(ids('sin-hijos'), ['sin-hijos']);
  // Debería salir 'hijo-suelto'. Sale vacío por el defecto que documenta la
  // prueba «hijos sin tutor está clavado en cero» de más arriba.
  assert.deepEqual(ids('hijos-sin-tutor'), []);
});

test('el nivel del hijo se escribe en castellano y no se grita', () => {
  const niveles: NivelEscolar[] = ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA'];
  for (const nivel of niveles) assert.notEqual(nivelLegible(nivel), nivel);
  assert.equal(nivelLegible('PREESCOLAR'), 'Preescolar');
});

test('los parentescos sugeridos son una ayuda, no una lista cerrada, y están en minúscula', () => {
  assert.ok(PARENTESCOS.includes('madre'));
  assert.ok(PARENTESCOS.includes('tutor legal'));
  for (const p of PARENTESCOS) assert.equal(p, p.toLowerCase(), `«${p}» está gritando`);
});

test('con dos mil adultos el conteo lleva separador de miles', () => {
  assert.equal(numero(2020), '2,020');
});
