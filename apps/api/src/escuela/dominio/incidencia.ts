/**
 * Conducta e incidencias. Pura: no toca Prisma.
 *
 * Tres cosas que no pueden depender de la pantalla:
 *
 *  1. **Qué se acepta** (`normalizarIncidencia`): tipo, gravedad, una fecha que
 *     no esté en el futuro ni a meses de distancia, y una descripción de verdad.
 *  2. **Quién ve cuál** (`puedeVerIncidencia`): dirección, prefectura y
 *     orientación (por su ámbito) ven todas; el maestro, las que él levantó;
 *     la familia, las de sus hijos **solo cuando la escuela le avisó**. Un
 *     reporte que el maestro acaba de levantar y que prefectura aún no revisa
 *     no le llega a una madre a las once de la noche.
 *     **Qué puede hacer cada quien** (`permisosSobreIncidencia`): decisión de Adam,
 *     05-12-2026 (c) — orientación abre y sigue sus propios casos y NO cierra los de
 *     disciplina (conducta, acoso, daño material); sí cierra los suyos de orientación
 *     (académica, salud, otra). Avisar a la familia sigue siendo de prefectura y dirección.
 *  3. **Cómo se mueve** (`siguienteEstado`): abierta → en seguimiento →
 *     cerrada; cerrar exige decir cómo se resolvió y no se reabre.
 *
 * El aviso a la familia (`avisoParaFamilia`) nunca lleva la descripción: viaja
 * por correo o WhatsApp, y lo que pasó se lee en el portal, con sesión.
 */

export const TIPOS_INCIDENCIA = ['CONDUCTA', 'ACOSO', 'DANO_MATERIAL', 'ACADEMICA', 'SALUD', 'OTRA'] as const;
export type TipoIncidencia = (typeof TIPOS_INCIDENCIA)[number];
export const GRAVEDADES_INCIDENCIA = ['LEVE', 'MODERADA', 'GRAVE'] as const;
export type GravedadIncidencia = (typeof GRAVEDADES_INCIDENCIA)[number];
export type EstadoIncidencia = 'ABIERTA' | 'EN_SEGUIMIENTO' | 'CERRADA';

export const TOPES_INCIDENCIA = { descripcion: 2000, medidas: 1000, lugar: 120, seguimiento: 1000, cierre: 1000 } as const;
/** Un reporte se levanta a más tardar 30 días después; más allá ya no es un reporte, es una historia. */
export const DIAS_ATRAS_MAXIMO = 30;

export interface DatosIncidencia {
  alumnoId: string;
  tipo: TipoIncidencia;
  gravedad: GravedadIncidencia;
  ocurrioEn: Date;
  lugar: string;
  descripcion: string;
  medidas: string;
}

function limpiar(v: unknown): string {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').trim();
}

export function normalizarIncidencia(
  entrada: unknown,
  ahora: Date,
): { ok: true; datos: DatosIncidencia } | { ok: false; errores: string[] } {
  const errores: string[] = [];
  if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) {
    return { ok: false, errores: ['El reporte llegó vacío.'] };
  }
  const e = entrada as Record<string, unknown>;
  const alumnoId = limpiar(e.alumnoId);
  if (!alumnoId) errores.push('Elige al alumno.');
  const tipo = limpiar(e.tipo).toUpperCase();
  if (!(TIPOS_INCIDENCIA as readonly string[]).includes(tipo)) errores.push('Elige el tipo de incidencia.');
  const gravedad = limpiar(e.gravedad).toUpperCase();
  if (!(GRAVEDADES_INCIDENCIA as readonly string[]).includes(gravedad)) errores.push('La gravedad es leve, moderada o grave.');

  const ocurrioEn = typeof e.ocurrioEn === 'string' ? new Date(e.ocurrioEn) : null;
  if (!ocurrioEn || Number.isNaN(ocurrioEn.getTime())) errores.push('Escribe cuándo pasó.');
  else if (ocurrioEn.getTime() > ahora.getTime() + 5 * 60_000) errores.push('La fecha no puede estar en el futuro.');
  else if (ahora.getTime() - ocurrioEn.getTime() > DIAS_ATRAS_MAXIMO * 86_400_000) {
    errores.push(`Solo se reportan incidencias de los últimos ${DIAS_ATRAS_MAXIMO} días.`);
  }

  const descripcion = limpiar(e.descripcion);
  if (descripcion.length < 10) errores.push('Describe qué pasó (al menos 10 caracteres).');
  if (descripcion.length > TOPES_INCIDENCIA.descripcion) errores.push(`La descripción admite ${TOPES_INCIDENCIA.descripcion} caracteres.`);
  const medidas = limpiar(e.medidas);
  if (medidas.length > TOPES_INCIDENCIA.medidas) errores.push(`Lo que se hizo admite ${TOPES_INCIDENCIA.medidas} caracteres.`);
  const lugar = limpiar(e.lugar);
  if (lugar.length > TOPES_INCIDENCIA.lugar) errores.push(`El lugar admite ${TOPES_INCIDENCIA.lugar} caracteres.`);

  if (errores.length) return { ok: false, errores };
  return {
    ok: true,
    datos: {
      alumnoId,
      tipo: tipo as TipoIncidencia,
      gravedad: gravedad as GravedadIncidencia,
      ocurrioEn: ocurrioEn as Date,
      lugar,
      descripcion,
      medidas,
    },
  };
}

/**
 * Los tipos que son de disciplina: los cierran prefectura y dirección. Los demás (académica, salud,
 * otra) son casos de orientación y los puede cerrar quien los abrió.
 */
export const TIPOS_DISCIPLINARIOS: readonly TipoIncidencia[] = ['CONDUCTA', 'ACOSO', 'DANO_MATERIAL'];

export function esIncidenciaDisciplinaria(tipo: string): boolean {
  return (TIPOS_DISCIPLINARIOS as readonly string[]).includes(tipo);
}

/**
 * Quién pregunta. `DISCIPLINA` = dirección, administración o prefectura; `ORIENTACION` = orientación
 * (ve todo, pero escribe solo en lo suyo); el maestro, lo suyo; la familia, lo que se le avisó.
 */
export type LectorIncidencia =
  | { tipo: 'DISCIPLINA' }
  | { tipo: 'ORIENTACION'; usuarioId: string }
  | { tipo: 'DOCENTE'; usuarioId: string }
  | { tipo: 'TUTOR'; alumnoIds: readonly string[] };

export interface IncidenciaVisible {
  alumnoId: string;
  reportadaPorId: string | null;
  avisadaEn: Date | null;
}

export function puedeVerIncidencia(lector: LectorIncidencia, i: IncidenciaVisible): boolean {
  switch (lector.tipo) {
    case 'DISCIPLINA':
    case 'ORIENTACION':
      return true;
    case 'DOCENTE':
      return i.reportadaPorId === lector.usuarioId;
    case 'TUTOR':
      return i.avisadaEn !== null && lector.alumnoIds.includes(i.alumnoId);
  }
}

export interface IncidenciaConPermisos extends IncidenciaVisible {
  estado: string;
  tipo: string;
  enteradoEn: Date | null;
}

export interface PermisosSobreIncidencia {
  seguimiento: boolean;
  cerrar: boolean;
  avisar: boolean;
  enterado: boolean;
}

/**
 * Qué puede hacer `lector` con esta incidencia. Es lo que la pantalla pinta (`i.puede.*`) y lo
 * que el servicio vuelve a exigir: una sola regla, no dos.
 *
 * Orientación (05-12-2026, c): sigue sus propios casos y cierra los suyos que no son de
 * disciplina; nunca cierra uno de disciplina ni avisa a la familia.
 */
export function permisosSobreIncidencia(lector: LectorIncidencia, i: IncidenciaConPermisos): PermisosSobreIncidencia {
  const abierta = i.estado !== 'CERRADA';
  switch (lector.tipo) {
    case 'DISCIPLINA':
      return { seguimiento: abierta, cerrar: abierta, avisar: i.avisadaEn === null, enterado: false };
    case 'ORIENTACION': {
      const propia = i.reportadaPorId === lector.usuarioId;
      return {
        seguimiento: abierta && propia,
        cerrar: abierta && propia && !esIncidenciaDisciplinaria(i.tipo),
        avisar: false,
        enterado: false,
      };
    }
    case 'DOCENTE':
      return { seguimiento: abierta && i.reportadaPorId === lector.usuarioId, cerrar: false, avisar: false, enterado: false };
    case 'TUTOR':
      return { seguimiento: false, cerrar: false, avisar: false, enterado: i.enteradoEn === null };
  }
}

export type Movimiento = 'SEGUIMIENTO' | 'CERRAR';

export function siguienteEstado(
  actual: EstadoIncidencia,
  movimiento: Movimiento,
  texto: string,
): { ok: true; estado: EstadoIncidencia } | { ok: false; error: string } {
  if (actual === 'CERRADA') return { ok: false, error: 'La incidencia ya está cerrada.' };
  const t = texto.trim();
  if (movimiento === 'SEGUIMIENTO') {
    if (!t) return { ok: false, error: 'Escribe la nota de seguimiento.' };
    if (t.length > TOPES_INCIDENCIA.seguimiento) return { ok: false, error: `La nota admite ${TOPES_INCIDENCIA.seguimiento} caracteres.` };
    return { ok: true, estado: 'EN_SEGUIMIENTO' };
  }
  if (t.length < 10) return { ok: false, error: 'Para cerrarla, escribe cómo se resolvió (al menos 10 caracteres).' };
  if (t.length > TOPES_INCIDENCIA.cierre) return { ok: false, error: `El cierre admite ${TOPES_INCIDENCIA.cierre} caracteres.` };
  return { ok: true, estado: 'CERRADA' };
}

export const TIPO_LEGIBLE: Record<TipoIncidencia, string> = {
  CONDUCTA: 'conducta',
  ACOSO: 'acoso',
  DANO_MATERIAL: 'daño material',
  ACADEMICA: 'académica',
  SALUD: 'salud',
  OTRA: 'otra',
};

/**
 * El aviso a la familia. Sin descripción, sin nombres de otros alumnos y sin
 * gravedad: eso se lee en el portal, con sesión y con quién lo escribió.
 */
export function avisoParaFamilia(nombreAlumno: string, fechaLegible: string): { titulo: string; cuerpo: string } {
  const pila = nombreAlumno.trim().split(/\s+/)[0] || 'tu hijo';
  return {
    titulo: `Reporte de la escuela sobre ${pila}`,
    cuerpo: `La escuela registró un reporte sobre ${pila} del ${fechaLegible}. Entra al portal para leerlo y marcar que estás enterado.`,
  };
}
