/* ══════════════════════════════════════════════════════════════════════════
   QUIÉN DA CADA CURSO — LA LÓGICA, SIN PANTALLA

   Todo lo que decide esta pieza se puede resumir en una pregunta: **¿hay
   alguien que vea este curso HOY?** No «tiene maestro anotado», que es lo que
   contesta el campo viejo `Curso.docenteUsuarioId` y lo que le hizo creer a
   este proyecto durante meses que el aula funcionaba. La autoridad es
   `DocenteCurso`, y una fila de `DocenteCurso` puede estar en tres sitios del
   tiempo: todavía no empieza, está viva, o ya terminó.

   ── Por qué esto no se resuelve con el `vigente` que manda el servidor ──

   El servidor manda `vigente: boolean` en cada asignación, y ese booleano es
   correcto: sale de `docenteVigente()`, el mismo que usa `alcanceDe()` para
   decidir qué ve el maestro. Pero un booleano junta dos cosas que en una
   pantalla de dirección **no se pueden juntar**:

   - la suplencia que terminó en mayo — historia, y hay que conservarla;
   - la suplencia que empieza el 1 de octubre — trabajo ya hecho, y que un
     director tiene que poder ver hoy sin pensar que se le perdió.

   Pintar las dos como «no vigente» le diría a quien acaba de programar una
   suplencia que no quedó guardada, y lo empujaría a crear la segunda. Por eso
   aquí se recalcula el estado en tres valores. El criterio es literalmente el
   de `dominio/lms.ts: docenteVigente()` —`desde <= ahora AND (hasta IS NULL OR
   hasta > ahora)`—: si allá cambia, aquí también.

   ── `hasta` es exclusivo ──

   El día que dice `hasta` el maestro **ya no ve el curso**. No es «hasta el
   viernes inclusive». Toda la copia de esta pieza está escrita sabiéndolo,
   porque decir «hasta el 12» cuando el 12 ya no entra es la clase de detalle
   que se descubre con un maestro fuera de su grupo.

   ── Y lo que nunca se dice: «eliminar» ──

   Terminar una asignación le pone `hasta`; la fila se queda. Tiene que
   quedarse: es la única forma de contestar quién capturó una calificación en
   marzo. `frasesDeTerminar()` está aquí abajo, y probada, justo para que ese
   texto no se le escape a nadie.
   ══════════════════════════════════════════════════════════════════════════ */

import type { PapelDocente } from '@escuela/dominio';

import type {
  AsignacionDeCurso,
  CursoConSusDocentes,
  CursoDeLaPuestaEnMarcha,
} from '../../../lib/api';
import { fechaCorta } from '../../../lib/reloj';

/* ── El papel, en cristiano ──────────────────────────────────────────────── */

export const PAPEL_LEGIBLE: Record<PapelDocente, string> = {
  TITULAR: 'Titular',
  AUXILIAR: 'Auxiliar',
  SUPLENTE: 'Suplente',
};

/**
 * Qué significa cada papel, para el selector.
 *
 * Los tres dan exactamente el mismo acceso —`alcanceDe()` no mira el papel—,
 * así que la diferencia es organizativa y hay que decirlo: si alguien cree que
 * marcar «auxiliar» recorta lo que ese adulto ve de un grupo de menores, la
 * pantalla le está mintiendo.
 */
export const PAPEL_EXPLICADO: Record<PapelDocente, string> = {
  TITULAR: 'Quien da el curso de forma ordinaria.',
  AUXILIAR: 'Acompaña al titular. Ve y captura lo mismo que él.',
  SUPLENTE: 'Cubre una ausencia. Ponle fecha de término desde ya.',
};

/** El orden en que se enseñan. No es alfabético: es el de la jerarquía del aula. */
const ORDEN_PAPEL: Record<PapelDocente, number> = { TITULAR: 0, AUXILIAR: 1, SUPLENTE: 2 };

/* ── Dónde está una asignación en el tiempo ──────────────────────────────── */

export type EstadoDeAsignacion =
  /** La está dando ahora mismo. El aula la ve. */
  | 'vigente'
  /** `desde` es futuro: ya está guardada, pero hoy todavía no ve nada. */
  | 'programada'
  /** `hasta` ya pasó. Se conserva como historia; el aula está apagada. */
  | 'terminada';

/** Lo mínimo que hace falta para fechar una asignación. */
export interface Vigencia {
  desde: string;
  hasta: string | null;
}

/**
 * `desde <= ahora AND (hasta IS NULL OR hasta > ahora)`, partido en tres.
 *
 * El `>` de `hasta` —y no `>=`— es lo que hace que `hasta` sea exclusivo, igual
 * que en el servidor. Una fecha ilegible se trata como `terminada` y no como
 * vigente: ante la duda, el aula apagada es el error que se ve; el aula abierta
 * de más es una fuga de datos de menores que no se ve.
 */
export function estadoDeAsignacion(a: Vigencia, ahora: Date = new Date()): EstadoDeAsignacion {
  const t = ahora.getTime();
  const desde = Date.parse(a.desde);
  if (!Number.isFinite(desde)) return 'terminada';
  if (desde > t) return 'programada';
  if (a.hasta !== null) {
    const hasta = Date.parse(a.hasta);
    if (!Number.isFinite(hasta) || hasta <= t) return 'terminada';
  }
  return 'vigente';
}

/** Atajo: ¿este adulto entra hoy a este curso? */
export const veElCurso = (a: Vigencia, ahora: Date = new Date()): boolean =>
  estadoDeAsignacion(a, ahora) === 'vigente';

/**
 * La vigencia dicha en una frase, no en dos fechas sueltas.
 *
 * El formateador entra por parámetro para poder probar la frase entera sin
 * depender de la tabla de locales del sistema donde corran las pruebas.
 */
export function vigenciaLegible(
  a: Vigencia,
  ahora: Date = new Date(),
  fmt: (iso: string) => string = fechaCorta,
): string {
  switch (estadoDeAsignacion(a, ahora)) {
    case 'programada':
      return a.hasta
        ? `Empieza el ${fmt(a.desde)} y lo deja el ${fmt(a.hasta)}`
        : `Empieza el ${fmt(a.desde)}`;
    case 'vigente':
      // «Deja de verlo el» y no «hasta el»: el día que marca `hasta` ya no entra.
      return a.hasta
        ? `Desde el ${fmt(a.desde)}, deja de verlo el ${fmt(a.hasta)}`
        : `Desde el ${fmt(a.desde)}, sin fecha de término`;
    case 'terminada':
      return a.hasta
        ? `Lo dio del ${fmt(a.desde)} al ${fmt(a.hasta)}, ya no lo ve`
        : `Empezó el ${fmt(a.desde)} y no consta que lo dé`;
  }
}

/**
 * Vigentes arriba, luego lo programado, y la historia al final.
 *
 * Dentro de cada bloque manda el papel (titular, auxiliar, suplente) y a
 * igualdad de papel la más reciente primero: de dos suplencias del mismo
 * adulto en el mismo curso, la que importa es la de este mes.
 */
export function ordenarAsignaciones(
  docentes: readonly AsignacionDeCurso[],
  ahora: Date = new Date(),
): AsignacionDeCurso[] {
  const peso: Record<EstadoDeAsignacion, number> = { vigente: 0, programada: 1, terminada: 2 };
  return [...docentes].sort((a, b) => {
    const porEstado = peso[estadoDeAsignacion(a, ahora)] - peso[estadoDeAsignacion(b, ahora)];
    if (porEstado !== 0) return porEstado;
    const porPapel = ORDEN_PAPEL[a.papel] - ORDEN_PAPEL[b.papel];
    if (porPapel !== 0) return porPapel;
    return Date.parse(b.desde) - Date.parse(a.desde);
  });
}

/* ── El curso entero ─────────────────────────────────────────────────────── */

export type EstadoDelCurso =
  /** Hay titular vigente. Es el caso normal. */
  | 'cubierto'
  /** Alguien lo ve hoy, pero ninguno es titular: un auxiliar o una suplente solos. */
  | 'solo-apoyo'
  /** Tuvo maestro y ya no lo ve nadie. El aula está apagada. */
  | 'vencido'
  /** Lo único que hay empieza más adelante. Hoy también está apagada. */
  | 'programado'
  /** Ni una fila. El caso del curso que creó dirección y el migrador no puede tocar. */
  | 'sin-nadie'
  /** No se pudo preguntar. **No es lo mismo que «no tiene maestro».** */
  | 'ilegible';

/**
 * Los estados en los que hoy no entra nadie al aula.
 *
 * `ilegible` NO está: no saber no es estar apagado, y contarlo como tal le
 * diría a un director que su colegio se cayó cuando lo que se cayó fue la red.
 */
const APAGADOS: ReadonlySet<EstadoDelCurso> = new Set<EstadoDelCurso>([
  'vencido',
  'programado',
  'sin-nadie',
]);

export const aulaApagada = (estado: EstadoDelCurso): boolean => APAGADOS.has(estado);

export function estadoDelCurso(
  fila: Pick<CursoConSusDocentes, 'docentes' | 'error'>,
  ahora: Date = new Date(),
): EstadoDelCurso {
  if (fila.error !== undefined) return 'ilegible';
  if (fila.docentes.length === 0) return 'sin-nadie';

  const estados = fila.docentes.map((d) => estadoDeAsignacion(d, ahora));
  const vigentes = fila.docentes.filter((_, i) => estados[i] === 'vigente');

  if (vigentes.length > 0) {
    return vigentes.some((d) => d.papel === 'TITULAR') ? 'cubierto' : 'solo-apoyo';
  }
  return estados.includes('programada') ? 'programado' : 'vencido';
}

/**
 * Qué le pasa al curso, dicho por su consecuencia y no por su estado.
 *
 * «Sin asignaciones vigentes» no significa nada para quien dirige un colegio.
 * «Ningún maestro lo ve, así que nadie puede pasar lista ni calificar» sí.
 */
export function consecuenciaDelCurso(estado: EstadoDelCurso): string {
  switch (estado) {
    case 'cubierto':
      return 'Su titular lo ve y puede pasar lista, colgar tareas y calificar.';
    case 'solo-apoyo':
      return 'Alguien lo ve y puede trabajar en él, pero no hay titular. Si esa persona termina, el aula se apaga.';
    case 'vencido':
      return 'Nadie lo ve hoy: la última asignación ya terminó. No se puede pasar lista, ni colgar tareas, ni calificar.';
    case 'programado':
      return 'Hoy no lo ve nadie: quien lo dará empieza más adelante. Hasta ese día no se puede pasar lista ni calificar.';
    case 'sin-nadie':
      return 'Nunca se le asignó a nadie. No le aparece en el aula a ningún maestro.';
    case 'ilegible':
      return 'No se pudo preguntar quién lo da. Eso no quiere decir que no tenga maestro.';
  }
}

/** Un curso del plantel con lo que se sabe de quién lo da. */
export interface FilaDeCurso {
  cursoId: string;
  nombre: string;
  grupo: string | null;
  nivel: string | null;
  estado: EstadoDelCurso;
  /** Ya ordenadas: vigentes primero. */
  docentes: AsignacionDeCurso[];
  /** El mensaje del fallo, cuando el estado es `ilegible`. */
  error?: string;
}

/** La severidad con la que se ordena la lista: lo apagado primero. */
const URGENCIA: Record<EstadoDelCurso, number> = {
  'sin-nadie': 0,
  vencido: 0,
  programado: 1,
  'solo-apoyo': 2,
  ilegible: 3,
  cubierto: 4,
};

/**
 * Junta los cursos del plantel con el censo, y pone arriba los que hay que
 * arreglar.
 *
 * Un curso que no salga en el censo se marca `ilegible` y no `sin-nadie`: el
 * censo pregunta de uno en uno y puede quedarse corto, y ahí la diferencia
 * entre las dos cosas vuelve a ser la diferencia entre «asígnale a alguien» y
 * «vuelve a intentarlo».
 */
export function filasDeCursos(
  cursos: readonly CursoDeLaPuestaEnMarcha[],
  censo: readonly CursoConSusDocentes[],
  ahora: Date = new Date(),
): FilaDeCurso[] {
  const porCurso = new Map(censo.map((c) => [c.cursoId, c]));

  const filas = cursos.map((curso): FilaDeCurso => {
    const enCenso = porCurso.get(curso.id);
    const base = enCenso ?? { docentes: [], error: 'No se preguntó por este curso.' };
    const estado = estadoDelCurso(base, ahora);
    return {
      cursoId: curso.id,
      nombre: curso.nombre,
      grupo: curso.grupo?.nombre ?? null,
      nivel: curso.grupo?.nivel ?? null,
      estado,
      docentes: ordenarAsignaciones(base.docentes, ahora),
      ...(base.error !== undefined ? { error: base.error } : {}),
    };
  });

  return filas.sort((a, b) => {
    const porUrgencia = URGENCIA[a.estado] - URGENCIA[b.estado];
    if (porUrgencia !== 0) return porUrgencia;
    return a.nombre.localeCompare(b.nombre, 'es');
  });
}

export interface CoberturaDelPlantel {
  cursos: number;
  cubiertos: number;
  soloApoyo: number;
  /** Los que hoy no ve nadie. La cifra que importa. */
  apagados: number;
  ilegibles: number;
}

export function coberturaDelPlantel(filas: readonly FilaDeCurso[]): CoberturaDelPlantel {
  const cobertura: CoberturaDelPlantel = {
    cursos: filas.length,
    cubiertos: 0,
    soloApoyo: 0,
    apagados: 0,
    ilegibles: 0,
  };
  for (const f of filas) {
    if (f.estado === 'cubierto') cobertura.cubiertos += 1;
    else if (f.estado === 'solo-apoyo') cobertura.soloApoyo += 1;
    else if (f.estado === 'ilegible') cobertura.ilegibles += 1;
    else cobertura.apagados += 1;
  }
  return cobertura;
}

/* ── Las fechas del formulario ───────────────────────────────────────────── */

/**
 * `hasta` antes o igual que `desde`, en el navegador.
 *
 * Es la misma regla que `validarVigencia()` de `dominio/lms.ts`, adelantada al
 * teclado: el servidor la rechaza con un 400 y esto solo evita el viaje. Si
 * allá cambia, aquí también — una pantalla que dé por buena una fecha que el
 * servidor rechaza es peor que una que no valide nada.
 */
export function veredictoDeVigencia(
  desde: string,
  hasta: string,
): { ok: true } | { ok: false; mensaje: string } {
  if (desde.trim() === '') {
    return { ok: false, mensaje: 'Hace falta decir desde cuándo lo da.' };
  }
  if (hasta.trim() === '') return { ok: true };
  if (hasta <= desde) {
    // Comparación de cadenas: «YYYY-MM-DD» ordena igual como texto que como
    // fecha, así que no hace falta construir dos `Date` para esto.
    return { ok: false, mensaje: 'La fecha de término tiene que ser posterior a la de inicio.' };
  }
  return { ok: true };
}

/* ── Terminar: lo que la pantalla tiene que decir antes de escribir ──────── */

export interface FrasesDeTerminar {
  titulo: string;
  descripcion: string;
  advertencia: string;
  textoConfirmar: string;
}

/**
 * El texto de la confirmación de «terminar».
 *
 * Vive aquí y con pruebas por dos motivos, y ninguno es estético:
 *
 * 1. **Nunca puede decir «eliminar» ni «borrar».** La fila se conserva; decir
 *    lo contrario haría que dirección evitara la acción por miedo a perder el
 *    historial de quién calificó qué, que es justo lo que la acción protege.
 * 2. **Tiene que nombrar la consecuencia.** A esa persona se le apaga el aula
 *    de ese curso en cuanto se pulse: deja de ver sus alumnos, no puede pasar
 *    lista y no puede calificar. Eso no se descubre después.
 */
export function frasesDeTerminar(
  persona: string,
  papel: PapelDocente,
  curso: string,
  quedanVigentes: number,
): FrasesDeTerminar {
  const rol = PAPEL_LEGIBLE[papel].toLowerCase();
  const soledad =
    quedanVigentes === 0
      ? ` Nadie más lo da: «${curso}» se queda sin maestro y no le aparecerá a nadie en su aula.`
      : quedanVigentes === 1
        ? ' Queda otra persona dándolo.'
        : ` Quedan otras ${quedanVigentes} personas dándolo.`;

  return {
    titulo: `¿${persona} deja de dar «${curso}»?`,
    descripcion:
      `Desde ahora mismo deja de ver este curso: no verá a sus alumnos, no podrá pasar lista ni calificar.` +
      soledad,
    advertencia: `La asignación no se borra: se le pone fecha de término y se queda como historial, para poder saber quién dio el curso y quién capturó cada calificación mientras fue su ${rol}.`,
    textoConfirmar: 'Terminar la asignación',
  };
}
