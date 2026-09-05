/**
 * «¿Quién faltó hoy en tercero B?» — la pregunta que esta pantalla existe
 * para contestar. Aquí se contesta, sin React y sin pintar nada, para que la
 * regla se pueda leer entera y discutir.
 *
 * ── El problema de fondo ──
 *
 * `GET /asistencia?fecha=` devuelve **quién sí pasó**. Del que no pasó no hay
 * fila: la falta es la ausencia de dato. Para contar faltas hay que traerse
 * la matrícula y restar, y eso tiene tres trampas que este archivo trata una
 * por una:
 *
 * 1. **Los alumnos dados de baja no son faltas.** Hay ocho en la base
 *    sembrada. Contarlos infla el ausentismo y con él la conversación con las
 *    familias. Se excluyen y se dice cuántos se excluyeron.
 * 2. **Un lector caído se ve exactamente igual que un grupo que no vino.**
 *    Es la lección de `escuela/dominio/salud-puertas.ts`. Por eso
 *    `gruposMudos` marca al grupo con cero pasos mientras el resto del
 *    plantel sí registró: antes de contarlo como veinte faltas, hay que ir a
 *    mirar el torniquete.
 * 3. **La matrícula es la de HOY, los marcajes son los del día consultado.**
 *    Al mirar un día de hace tres semanas se cruza con el padrón actual: un
 *    alumno inscrito después no aparece, y uno dado de baja desde entonces
 *    tampoco. Es una aproximación y la pantalla lo dice cuando la fecha no es
 *    la de hoy.
 *
 * ── Y el retardo ──
 *
 * No viaja en la respuesta. `AsistenciaMarcaje` guarda `ocurrioEn` y
 * `sentido`, nada más; la clasificación que sabe hacer
 * `escuela/dominio/acceso.ts` se pierde antes de llegar al navegador. Aquí se
 * recalcula comparando contra una hora límite que el usuario ve y puede
 * cambiar. Es un cálculo de la vista y así se etiqueta en pantalla.
 */

import type { MarcajeAsistencia, NivelEscolar } from '@escuela/dominio';
import { minutosDelDia } from '../../../lib/reloj';

/** Lo mínimo que necesita el pase de lista de un alumno. */
export interface AlumnoEnLista {
  id: string;
  nombre: string;
  activo: boolean;
  nivel: NivelEscolar;
  grupoId: string | null;
  /** Ya resuelto a texto: «3o Primaria B» o «Sin grupo». */
  grupo: string;
}

export const SIN_GRUPO = 'Sin grupo';

/**
 * Estado del día de un alumno.
 *
 * `SIN_ENTRADA` no es un caso teórico: si el torniquete de entrada falla y el
 * de salida no, queda constancia de que el alumno estuvo pero no de a qué
 * hora llegó. Contarlo como falta sería falso; contarlo como puntual también.
 */
export type EstadoAsistencia = 'FALTA' | 'RETARDO' | 'SIN_ENTRADA' | 'PRESENTE';

/** Orden para la columna: lo que hay que mirar primero, arriba. */
const ORDEN: Record<EstadoAsistencia, number> = {
  FALTA: 0,
  RETARDO: 1,
  SIN_ENTRADA: 2,
  PRESENTE: 3,
};

export interface FilaPase {
  /** El id del alumno: hay una fila por alumno, no por marcaje. */
  id: string;
  alumno: string;
  grupoId: string | null;
  grupo: string;
  nivel: NivelEscolar;
  estado: EstadoAsistencia;
  /** Para ordenar la columna de estado por gravedad, no por alfabeto. */
  ordenEstado: number;
  entradaIso: string | null;
  salidaIso: string | null;
  /** Minutos entre la primera entrada y la última salida. `null` si falta una. */
  minutosDentro: number | null;
}

export interface TotalesPase {
  /** Alumnos activos del alcance. El denominador de todo lo demás. */
  esperados: number;
  presentes: number;
  faltas: number;
  retardos: number;
  /** Presentes cuya salida ya quedó registrada. */
  conSalida: number;
  /** Presentes sin hora de entrada (pasó el de salida y el de entrada no). */
  sinEntrada: number;
  /** Bajas excluidas del cálculo. Se enseña para que nadie eche en falta el número. */
  bajas: number;
  /** `null` cuando no hay a quién contar: 0/0 no es 0 %. */
  porcentaje: number | null;
}

export interface FilaGrupo {
  /** El grupoId, o el nombre cuando no hay grupo asignado. */
  id: string;
  grupo: string;
  nivel: NivelEscolar | null;
  esperados: number;
  presentes: number;
  faltas: number;
  retardos: number;
  porcentaje: number | null;
}

/** Agrupa los marcajes del día por alumno. Una sola pasada. */
export function marcajesPorAlumno(
  marcajes: readonly MarcajeAsistencia[],
): Map<string, MarcajeAsistencia[]> {
  const mapa = new Map<string, MarcajeAsistencia[]>();
  for (const m of marcajes) {
    const previos = mapa.get(m.alumnoId);
    if (previos) previos.push(m);
    else mapa.set(m.alumnoId, [m]);
  }
  return mapa;
}

/**
 * Una fila por alumno **activo**. Los de baja se quedan fuera del pase: ni
 * cuentan como falta ni como presente.
 *
 * `limiteRetardoMin` son minutos desde la medianoche del colegio; `null`
 * apaga la clasificación de retardo (todo el que entró queda PRESENTE), que
 * es lo correcto cuando el usuario borra la hora límite.
 */
export function construirPase(
  alumnos: readonly AlumnoEnLista[],
  marcajes: readonly MarcajeAsistencia[],
  limiteRetardoMin: number | null,
): FilaPase[] {
  const porAlumno = marcajesPorAlumno(marcajes);

  const filas = alumnos
    .filter((a) => a.activo)
    .map<FilaPase>((a) => {
      const suyos = [...(porAlumno.get(a.id) ?? [])].sort((x, y) =>
        x.ocurrioEn.localeCompare(y.ocurrioEn),
      );

      // La PRIMERA entrada es la buena: si el niño vuelve a pasar el rostro a
      // las diez, la hora de llegada sigue siendo la de las 7:45.
      const entrada = suyos.find((m) => m.sentido === 'ENTRADA') ?? null;
      // La ÚLTIMA salida, en cambio: si salió al recreo y volvió, lo que
      // cuenta para «ya se fue» es la más reciente.
      const salida = [...suyos].reverse().find((m) => m.sentido === 'SALIDA') ?? null;

      let estado: EstadoAsistencia;
      if (suyos.length === 0) estado = 'FALTA';
      else if (!entrada) estado = 'SIN_ENTRADA';
      else if (limiteRetardoMin !== null && minutosDelDia(entrada.ocurrioEn) > limiteRetardoMin)
        estado = 'RETARDO';
      else estado = 'PRESENTE';

      const minutosDentro =
        entrada && salida
          ? Math.max(
              0,
              Math.round(
                (Date.parse(salida.ocurrioEn) - Date.parse(entrada.ocurrioEn)) / 60_000,
              ),
            )
          : null;

      return {
        id: a.id,
        alumno: a.nombre,
        grupoId: a.grupoId,
        grupo: a.grupo,
        nivel: a.nivel,
        estado,
        ordenEstado: ORDEN[estado],
        entradaIso: entrada?.ocurrioEn ?? null,
        salidaIso: salida?.ocurrioEn ?? null,
        minutosDentro,
      };
    });

  // Orden natural del pase de lista: por grupo y dentro del grupo por nombre.
  // El usuario puede reordenar por cualquier columna; esto es solo el punto
  // de partida, y es el que hace que la tabla se lea como una lista de clase.
  return filas.sort(
    (a, b) => a.grupo.localeCompare(b.grupo, 'es') || a.alumno.localeCompare(b.alumno, 'es'),
  );
}

export function totalizar(filas: readonly FilaPase[], bajas: number): TotalesPase {
  const esperados = filas.length;
  const faltas = filas.filter((f) => f.estado === 'FALTA').length;
  const presentes = esperados - faltas;
  return {
    esperados,
    presentes,
    faltas,
    retardos: filas.filter((f) => f.estado === 'RETARDO').length,
    conSalida: filas.filter((f) => f.salidaIso !== null).length,
    sinEntrada: filas.filter((f) => f.estado === 'SIN_ENTRADA').length,
    bajas,
    porcentaje: esperados === 0 ? null : (presentes / esperados) * 100,
  };
}

/** Un renglón por grupo, ordenado por nivel escolar y luego por nombre. */
export function porGrupo(filas: readonly FilaPase[]): FilaGrupo[] {
  const mapa = new Map<string, FilaGrupo>();
  for (const f of filas) {
    const id = f.grupoId ?? SIN_GRUPO;
    let g = mapa.get(id);
    if (!g) {
      g = {
        id,
        grupo: f.grupo,
        nivel: f.grupoId ? f.nivel : null,
        esperados: 0,
        presentes: 0,
        faltas: 0,
        retardos: 0,
        porcentaje: null,
      };
      mapa.set(id, g);
    }
    g.esperados++;
    if (f.estado === 'FALTA') g.faltas++;
    else g.presentes++;
    if (f.estado === 'RETARDO') g.retardos++;
  }

  const ORDEN_NIVEL: NivelEscolar[] = ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA'];
  return [...mapa.values()]
    .map((g) => ({
      ...g,
      porcentaje: g.esperados === 0 ? null : (g.presentes / g.esperados) * 100,
    }))
    .sort(
      (a, b) =>
        ORDEN_NIVEL.indexOf(a.nivel ?? 'PREPARATORIA') -
          ORDEN_NIVEL.indexOf(b.nivel ?? 'PREPARATORIA') || a.grupo.localeCompare(b.grupo, 'es'),
    );
}

/**
 * Grupos donde no pasó absolutamente nadie mientras el resto del plantel sí.
 *
 * Es la firma de un lector muerto, no la de un grupo entero de vacaciones —y
 * confundirlos cuesta veinte llamadas a veinte familias—. Se exige un mínimo
 * de tres alumnos para no señalar a un grupo de dos donde faltaron los dos, y
 * se exige que el plantel esté por encima de la mitad para no gritar en un
 * día de puente, que es cuando faltar de verdad es lo normal.
 */
export function gruposMudos(grupos: readonly FilaGrupo[], totales: TotalesPase): FilaGrupo[] {
  if (totales.esperados === 0 || totales.porcentaje === null || totales.porcentaje < 50) return [];
  return grupos.filter((g) => g.presentes === 0 && g.esperados >= 3);
}

/** El texto del porcentaje. Un decimal: «96.4 %». */
export function porcentaje(valor: number | null): string {
  return valor === null ? '—' : `${valor.toFixed(1)} %`;
}

/** «PRIMARIA» → «Primaria». En pantalla no se grita. */
export function nivelLegible(nivel: NivelEscolar | null): string {
  if (!nivel) return '—';
  return nivel.charAt(0) + nivel.slice(1).toLowerCase();
}
