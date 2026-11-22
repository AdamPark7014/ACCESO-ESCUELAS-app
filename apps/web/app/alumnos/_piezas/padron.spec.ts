/**
 * El padrón, comprobado.
 *
 * Lo que aquí se puede decir mal cuesta trabajo a la secretaría: los
 * indicadores de esta pantalla son su lista de pendientes, y una cifra
 * inflada la manda a perseguir familias que ya no están en el colegio.
 *
 * Los dos pares que se parecen y no son lo mismo:
 *
 *   · **Sin tutor** y **sin quien autorice**. El segundo es peor: el
 *     expediente parece completo, y el enrolamiento facial va a rebotar con
 *     un 403 que nadie va a entender.
 *   · **Alumno de baja** y **alumno activo con algo pendiente**. Lo primero
 *     es un expediente cerrado, no trabajo de nadie.
 *
 * `AlumnoListado` arrastra la persona, el grupo, la familia y los tutores
 * enteros de Prisma; la fábrica de abajo escribe solo los campos que
 * `padron.ts` lee, y ahí vive el único `as unknown as` del archivo.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type { AlumnoListado, NivelEscolar } from '@escuela/dominio';

import { aCsv } from './csv';
import {
  COLUMNAS_CSV_PADRON,
  tutorPrincipal,
  NIVEL_LEGIBLE,
  ORDEN_NIVEL,
  aFilas,
  contar,
  filtrar,
  gruposDelPadron,
  normalizar,
  numero,
  type CriteriosPadron,
} from './padron';

/* ── Fábricas ──────────────────────────────────────────────────────────── */

interface DatosDeTutor {
  id?: string;
  nombre?: string;
  parentesco?: string;
  puedeConsentir?: boolean;
}

interface DatosDeAlumno {
  id?: string;
  nombre?: string;
  nivel?: NivelEscolar;
  grupoId?: string | null;
  grupo?: string;
  familiaId?: string;
  familia?: string;
  activo?: boolean;
  credencialAlterna?: boolean;
  autorizoRostro?: boolean;
  tutores?: DatosDeTutor[];
}

let n = 0;

function alumno(d: DatosDeAlumno = {}): AlumnoListado {
  n += 1;
  return {
    id: d.id ?? `alu-${n}`,
    nivel: d.nivel ?? 'PRIMARIA',
    activo: d.activo ?? true,
    credencialAlterna: d.credencialAlterna ?? false,
    persona: { nombre: d.nombre ?? `Alumno ${n}`, consintioBiometricos: d.autorizoRostro ?? true },
    grupo: d.grupoId === null ? null : { id: d.grupoId ?? 'g-1', nombre: d.grupo ?? '3o Primaria B' },
    familia: { id: d.familiaId ?? 'fam-1', nombre: d.familia ?? 'Familia Gómez' },
    tutores: (d.tutores ?? []).map((t, i) => ({
      id: `rel-${n}-${i}`,
      tutorId: t.id ?? `tut-${n}-${i}`,
      alumnoId: d.id ?? `alu-${n}`,
      parentesco: t.parentesco ?? 'madre',
      puedeConsentir: t.puedeConsentir ?? true,
      tutor: {
        id: t.id ?? `tut-${n}-${i}`,
        nombre: t.nombre ?? `Tutor ${n}-${i}`,
        email: `t${n}${i}@ejemplo.mx`,
        telefono: null,
      },
    })),
  } as unknown as AlumnoListado;
}

const SIN_FILTRO: CriteriosPadron = {
  busqueda: '',
  grupoId: '',
  nivel: '',
  situacion: 'todos',
  pendiente: 'todos',
};

/* ══════════════════════════════════════════════════════════════════════════
   Los dos «sin tutor»
   ══════════════════════════════════════════════════════════════════════════ */

test('un alumno sin ninguna relación de tutor: nadie responde por él', () => {
  const [fila] = aFilas([alumno({ tutores: [] })]);
  assert.equal(fila!.sinTutor, true);
  assert.equal(fila!.sinQuienAutorice, false, 'no hay a quien pedirle la firma: es el otro caso');
  assert.equal(fila!.conFacultad, 0);
});

test('un alumno con dos tutores y ninguno con facultad parece completo y no lo está', () => {
  // Es peor que no tener tutor: el enrolamiento facial va a rebotar con un
  // 403 y nadie va a saber por qué.
  const [fila] = aFilas([
    alumno({ tutores: [{ puedeConsentir: false }, { puedeConsentir: false }] }),
  ]);
  assert.equal(fila!.sinTutor, false);
  assert.equal(fila!.sinQuienAutorice, true);
  assert.equal(fila!.tutores.length, 2);
});

test('con un solo tutor que sí puede firmar, no falta nada', () => {
  const [fila] = aFilas([alumno({ tutores: [{ puedeConsentir: true }] })]);
  assert.equal(fila!.sinTutor, false);
  assert.equal(fila!.sinQuienAutorice, false);
  assert.equal(fila!.conFacultad, 1);
});

test('basta uno de los dos tutores con facultad para que el expediente esté completo', () => {
  const [fila] = aFilas([
    alumno({ tutores: [{ puedeConsentir: false }, { puedeConsentir: true }] }),
  ]);
  assert.equal(fila!.sinQuienAutorice, false);
  assert.equal(fila!.conFacultad, 1);
});

test('la etiqueta del rostro sale del espejo del servidor, no de un veredicto inventado', () => {
  assert.equal(aFilas([alumno({ autorizoRostro: false })])[0]!.autorizoRostro, false);
  assert.equal(aFilas([alumno({ autorizoRostro: true })])[0]!.autorizoRostro, true);
});

/* ══════════════════════════════════════════════════════════════════════════
   Las filas
   ══════════════════════════════════════════════════════════════════════════ */

test('un alumno sin grupo deja el grupo vacío, no la palabra «undefined»', () => {
  const [fila] = aFilas([alumno({ grupoId: null })]);
  assert.equal(fila!.grupoId, '');
  assert.equal(fila!.grupo, '');
});

test('el buscador encuentra al alumno por el nombre de su tutor, y sin acentos', () => {
  const [fila] = aFilas([
    alumno({
      nombre: 'Ángel Muñoz',
      familia: 'Familia Peña',
      grupo: '3o Primaria B',
      tutores: [{ nombre: 'Guadalupe Jiménez' }],
    }),
  ]);
  assert.equal(fila!.buscable, 'angel munoz familia pena 3o primaria b guadalupe jimenez');
  assert.ok(fila!.buscable.includes(normalizar('JIMENEZ')));
});

test('el nivel se escribe en castellano y se ordena por edad, no por alfabeto', () => {
  const niveles: NivelEscolar[] = ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA'];
  for (const nivel of niveles) {
    assert.notEqual(NIVEL_LEGIBLE[nivel], nivel, `${nivel} se está gritando en pantalla`);
  }
  const porOrden = [...niveles].sort((a, b) => ORDEN_NIVEL[a] - ORDEN_NIVEL[b]);
  assert.deepEqual(porOrden, ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA']);
});

test('un padrón vacío da una lista vacía, no una fila de relleno', () => {
  assert.deepEqual(aFilas([]), []);
});

/* ══════════════════════════════════════════════════════════════════════════
   Los indicadores
   ══════════════════════════════════════════════════════════════════════════ */

test('un alumno de baja sin autorización de rostro no es trabajo pendiente de nadie', () => {
  // Contarlo manda a la secretaria a perseguir a una familia que ya no está
  // en el colegio.
  const filas = aFilas([
    alumno({ activo: false, autorizoRostro: false, tutores: [] }),
    alumno({ activo: true, autorizoRostro: true, tutores: [{ puedeConsentir: true }] }),
  ]);
  const r = contar(filas);
  assert.equal(r.total, 2, 'el padrón sí tiene dos');
  assert.equal(r.bajas, 1);
  assert.equal(r.activos, 1);
  assert.equal(r.sinAutorizacion, 0, 'la baja no cuenta como autorización pendiente');
  assert.equal(r.sinTutor, 0, 'ni como expediente sin tutor');
});

test('los grupos que se cuentan son los de los alumnos activos', () => {
  const filas = aFilas([
    alumno({ grupoId: 'g-1' }),
    alumno({ grupoId: 'g-1' }),
    alumno({ grupoId: 'g-2', activo: false }),
    alumno({ grupoId: null }),
  ]);
  const r = contar(filas);
  assert.equal(r.grupos, 1, 'el grupo que solo tiene una baja no se cuenta');
  assert.equal(r.sinGrupo, 1);
});

test('un padrón vacío no produce indicadores en negativo ni NaN', () => {
  const r = contar([]);
  for (const [clave, valor] of Object.entries(r)) {
    assert.equal(valor, 0, `${clave} debería ser cero`);
    assert.ok(!Number.isNaN(valor), `${clave} salió NaN`);
  }
});

test('el desplegable de grupos solo ofrece los que existen, y en orden español', () => {
  const filas = aFilas([
    alumno({ grupoId: 'g-z', grupo: 'Zafiro' }),
    alumno({ grupoId: 'g-a', grupo: 'Ámbar' }),
    alumno({ grupoId: 'g-a', grupo: 'Ámbar' }),
    alumno({ grupoId: null }),
  ]);
  assert.deepEqual(gruposDelPadron(filas), [
    { id: 'g-a', nombre: 'Ámbar', alumnos: 2 },
    { id: 'g-z', nombre: 'Zafiro', alumnos: 1 },
  ]);
});

test('el desplegable de grupos cuenta también a los alumnos de baja del grupo', () => {
  // A diferencia de los indicadores: aquí la cifra dice cuántas filas caen al
  // elegir el grupo, y el filtro de situación es otro control aparte.
  const filas = aFilas([
    alumno({ grupoId: 'g-1', grupo: 'A' }),
    alumno({ grupoId: 'g-1', grupo: 'A', activo: false }),
  ]);
  assert.deepEqual(gruposDelPadron(filas), [{ id: 'g-1', nombre: 'A', alumnos: 2 }]);
});

test('con dos mil alumnos el conteo lleva separador de miles', () => {
  assert.equal(numero(2020), '2,020');
});

/* ══════════════════════════════════════════════════════════════════════════
   El filtro local
   ══════════════════════════════════════════════════════════════════════════ */

test('sin criterios el filtro no esconde a nadie', () => {
  const filas = aFilas([alumno(), alumno({ activo: false })]);
  assert.equal(filtrar(filas, SIN_FILTRO).length, 2);
});

test('buscar «gomez» encuentra a la Familia Gómez', () => {
  const filas = aFilas([alumno({ familia: 'Familia Gómez' }), alumno({ familia: 'Familia Ruiz' })]);
  assert.equal(filtrar(filas, { ...SIN_FILTRO, busqueda: 'gomez' }).length, 1);
});

test('«bajas» enseña solo bajas y «activos» solo activos: no hay solapamiento', () => {
  const filas = aFilas([alumno({ activo: true }), alumno({ activo: false })]);
  const activos = filtrar(filas, { ...SIN_FILTRO, situacion: 'activos' });
  const bajas = filtrar(filas, { ...SIN_FILTRO, situacion: 'bajas' });
  assert.equal(activos.length, 1);
  assert.equal(bajas.length, 1);
  assert.notEqual(activos[0]!.id, bajas[0]!.id);
});

test('el pendiente «sin tutor» recoge también a los que tienen tutores sin facultad', () => {
  // Los dos son el mismo trabajo para la secretaría: llamar a la familia.
  const filas = aFilas([
    alumno({ id: 'a-sin', tutores: [] }),
    alumno({ id: 'a-sin-facultad', tutores: [{ puedeConsentir: false }] }),
    alumno({ id: 'a-completo', tutores: [{ puedeConsentir: true }] }),
  ]);
  assert.deepEqual(
    filtrar(filas, { ...SIN_FILTRO, pendiente: 'sin-tutor' }).map((f) => f.id),
    ['a-sin', 'a-sin-facultad'],
  );
});

test('el pendiente «sin autorización» mira el rostro, no los tutores', () => {
  const filas = aFilas([
    alumno({ id: 'a-no', autorizoRostro: false, tutores: [{ puedeConsentir: true }] }),
    alumno({ id: 'a-si', autorizoRostro: true, tutores: [] }),
  ]);
  assert.deepEqual(
    filtrar(filas, { ...SIN_FILTRO, pendiente: 'sin-autorizacion' }).map((f) => f.id),
    ['a-no'],
  );
});

test('el pendiente «sin grupo» no confunde el grupo vacío con un grupo llamado «»', () => {
  const filas = aFilas([alumno({ id: 'a-sin', grupoId: null }), alumno({ id: 'a-con' })]);
  assert.deepEqual(
    filtrar(filas, { ...SIN_FILTRO, pendiente: 'sin-grupo' }).map((f) => f.id),
    ['a-sin'],
  );
});

test('dos criterios a la vez se cruzan, no se suman', () => {
  const filas = aFilas([
    alumno({ id: 'a1', nivel: 'PRIMARIA', activo: true }),
    alumno({ id: 'a2', nivel: 'PRIMARIA', activo: false }),
    alumno({ id: 'a3', nivel: 'SECUNDARIA', activo: true }),
  ]);
  assert.deepEqual(
    filtrar(filas, { ...SIN_FILTRO, nivel: 'PRIMARIA', situacion: 'activos' }).map((f) => f.id),
    ['a1'],
  );
});

test('un filtro que no encuentra a nadie devuelve la lista vacía, no todo el padrón', () => {
  const filas = aFilas([alumno({ familia: 'Familia Ruiz' })]);
  assert.deepEqual(filtrar(filas, { ...SIN_FILTRO, busqueda: 'inexistente' }), []);
});

/* ══════════════════════════════════════════════════════════════════════════
   Exportar
   ══════════════════════════════════════════════════════════════════════════ */

test('el tutor principal es el que puede firmar, aunque no vaya primero', () => {
  const [fila] = aFilas([
    alumno({ tutores: [{ nombre: 'Tío', puedeConsentir: false }, { nombre: 'Mamá', puedeConsentir: true }] }),
  ]);
  assert.equal(tutorPrincipal(fila!)?.nombre, 'Mamá');
  assert.equal(tutorPrincipal({ tutores: [] }), undefined);
});

test('el CSV del padrón no lleva correos ni identificadores del torniquete', () => {
  const filas = aFilas([
    alumno({ nombre: 'Ana Gómez', tutores: [{ nombre: 'Mamá' }, { nombre: 'Papá' }] }),
    alumno({ nombre: 'Luis', grupoId: null, activo: false, tutores: [] }),
  ]);
  const texto = aCsv(COLUMNAS_CSV_PADRON, filas);
  const [cabecera, primera, segunda] = texto.slice(1).split('\r\n');
  assert.equal(cabecera!.split(',')[0], 'Alumno');
  assert.ok(!texto.includes('@ejemplo.mx'), 'los correos se quedan fuera');
  assert.ok(primera!.startsWith('Ana Gómez,3o Primaria B,Primaria,Familia Gómez,Mamá,madre,,Papá,Sí,No,Inscrito'));
  assert.ok(segunda!.includes('Sin grupo asignado'));
  assert.ok(segunda!.endsWith('Dado de baja'));
});
