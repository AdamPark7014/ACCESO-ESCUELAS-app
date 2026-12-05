import type { Rol } from '../../../lib/api';
import { ETIQUETA_ROL } from '../../../components/ui/permisos';
import { diasDesdeHoy, fechaCorta, fechaEscolarDeHoy } from '../../../lib/reloj';

/**
 * Los roles del panel, explicados.
 *
 * La pantalla anterior enseñaba `RECEPCION` y `OPERADOR` en mayúsculas dentro
 * de un desplegable, sin una línea de qué implica cada uno. Quien da de alta a
 * la persona de la caseta tiene que poder decidir entre «Operación» y
 * «Recepción» sin abrir el código: la diferencia es que una abre puertas a
 * distancia y la otra no.
 *
 * Los alcances salen de `components/ui/permisos.ts`, que a su vez es espejo de
 * los `@Roles(...)` del servidor. Si allí cambia algo, esto se queda viejo y
 * hay que actualizarlo a mano — no hay forma de derivarlo.
 */
export interface DescripcionRol {
  /** Sale de `ETIQUETA_ROL`: el chasis la necesita y no puede importar de aquí. */
  etiqueta: string;
  resumen: string;
}

export const ROL: Record<Rol, DescripcionRol> = {
  SUPER_ADMIN: {
    etiqueta: ETIQUETA_ROL.SUPER_ADMIN,
    resumen: 'Pasa por encima de cualquier permiso, en todos los planteles. Solo soporte.',
  },
  ADMIN: {
    etiqueta: ETIQUETA_ROL.ADMIN,
    resumen: 'Todo el plantel, y además los usuarios del panel y la bitácora.',
  },
  DIRECTOR: {
    etiqueta: ETIQUETA_ROL.DIRECTOR,
    resumen: 'Todo el plantel menos usuarios y bitácora. No gestiona pases de visita.',
  },
  DOCENTE: {
    etiqueta: ETIQUETA_ROL.DOCENTE,
    resumen: 'Aula, tareas, calificaciones, boletas y asistencia. No ve cobranza.',
  },
  OPERADOR: {
    etiqueta: ETIQUETA_ROL.OPERADOR,
    resumen:
      'La caseta y las puertas: abre puertas, atiende alertas, ve eventos y asistencia y gestiona pases de visita. No entra al aula ni al dinero del colegio.',
  },
  RECEPCION: {
    etiqueta: ETIQUETA_ROL.RECEPCION,
    resumen: 'La entrada: quién pasa y los pases de visita. No ve asistencia ni aula.',
  },
  TUTOR: {
    etiqueta: ETIQUETA_ROL.TUTOR,
    resumen: 'El portal de un padre o madre. Solo ve a sus propios hijos.',
  },
  ALUMNO: {
    etiqueta: ETIQUETA_ROL.ALUMNO,
    resumen:
      'Cuenta propia del alumno: sus clases, tareas y calificaciones. Se abre desde su ficha.',
  },
  PREFECTO: {
    etiqueta: ETIQUETA_ROL.PREFECTO,
    resumen:
      'Disciplina: asistencia, retardos, justificantes, alertas y la puerta. No entra al aula ni a cobranza.',
  },
  ORIENTADOR: {
    etiqueta: ETIQUETA_ROL.ORIENTADOR,
    resumen:
      'Acompaña al alumno: expediente, asistencia, boletas y justificantes. Solo lectura de lo académico.',
  },
  CONTROL_ESCOLAR: {
    etiqueta: ETIQUETA_ROL.CONTROL_ESCOLAR,
    resumen: 'Inscripciones, expedientes, familias, ciclos, programas y publicación de boletas.',
  },
  CAJA: {
    etiqueta: ETIQUETA_ROL.CAJA,
    resumen:
      'Ventanilla: estado de cuenta, cobro en efectivo, transferencia o terminal y recibos. No condona ni da becas.',
  },
  RECTOR: {
    etiqueta: ETIQUETA_ROL.RECTOR,
    resumen: 'Universidad: la máxima autoridad del plantel. Ve y decide como dirección.',
  },
  DIRECTOR_ACADEMICO: {
    etiqueta: ETIQUETA_ROL.DIRECTOR_ACADEMICO,
    resumen:
      'Todo lo académico, control escolar, disciplina y orientación. Sin dinero, puertas ni usuarios.',
  },
};

/**
 * Los roles de personal: los once que se dan de alta desde esta pantalla, agrupados como los piensa quien
 * contrata (dirección, académico, operación) y no como están en el enum.
 *
 * `TUTOR` no está: una cuenta de familia se crea junto con el expediente del tutor, en Familias, porque sin ese
 * expediente la cuenta entra al portal y no ve a ningún hijo. `ALUMNO` tampoco: se abre desde la ficha del
 * alumno, que exige el consentimiento del tutor. `SUPER_ADMIN` tampoco: el servidor solo deja crearlo a otro
 * superadministrador y no es una figura del plantel.
 */
export const GRUPOS_DE_ROLES: ReadonlyArray<{ titulo: string; roles: Rol[] }> = [
  { titulo: 'Dirección y administración', roles: ['ADMIN', 'RECTOR', 'DIRECTOR', 'DIRECTOR_ACADEMICO'] },
  { titulo: 'Escolar y académico', roles: ['CONTROL_ESCOLAR', 'DOCENTE', 'ORIENTADOR', 'PREFECTO'] },
  { titulo: 'Operación y caja', roles: ['CAJA', 'OPERADOR', 'RECEPCION'] },
];

export const ROLES_DEL_PANEL: Rol[] = GRUPOS_DE_ROLES.flatMap((g) => g.roles);

/** Las dos cuentas de familia: no son personal del colegio y viven en su propia pestaña. */
export const ROLES_DE_FAMILIA: readonly Rol[] = ['TUTOR', 'ALUMNO'];

/**
 * «Hace 3 días» / «Nunca». Para la columna de último acceso.
 *
 * ── Días de calendario, no bloques de 24 horas ──
 *
 * Esto era `Math.floor((Date.now() - iso) / 86_400_000)`, y el comentario lo
 * defendía diciendo que así «23 horas es Hoy, no Ayer». Pero «Hoy» y «Ayer» no
 * son cantidades de horas: son días del calendario. Con la resta, alguien que
 * entró ayer a las ocho de la tarde y a quien se mira a las nueve de la mañana
 * salía como «Hoy» —13 horas—, y en una pantalla cuyo trabajo es detectar
 * cuentas dormidas eso es decir que una cuenta está más viva de lo que está.
 *
 * `diasDesdeHoy` cuenta días del calendario **del plantel**, que es la misma
 * cuenta que hace quien lee. El aula sigue redondeando distinto porque cuenta
 * al revés, hacia el vencimiento de una tarea, y ahí «faltan 0 días» tampoco
 * se puede escribir.
 *
 * El respaldo de más de un mes va en `fechaCorta`, el mismo formato de fecha
 * compacta que el resto del panel.
 */
export function ultimoAccesoLegible(iso: string | null): string {
  if (!iso) return 'Nunca ha entrado';
  const cuando = new Date(iso);
  if (Number.isNaN(cuando.getTime())) return '—';
  const dias = -diasDesdeHoy(fechaEscolarDeHoy(cuando));
  if (dias <= 0) return 'Hoy';
  if (dias === 1) return 'Ayer';
  if (dias < 30) return `Hace ${dias} días`;
  return fechaCorta(cuando);
}
