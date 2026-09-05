import type { Rol } from '../../../lib/api';
import { ETIQUETA_ROL } from '../../../components/ui/permisos';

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
    resumen: 'Puertas, pases de visita, padrón, asistencia y cobros. No entra al aula.',
  },
  RECEPCION: {
    etiqueta: ETIQUETA_ROL.RECEPCION,
    resumen: 'La entrada: quién pasa y los pases de visita. No ve asistencia ni aula.',
  },
  TUTOR: {
    etiqueta: ETIQUETA_ROL.TUTOR,
    resumen: 'El portal de un padre o madre. Solo ve a sus propios hijos.',
  },
};

/**
 * Los roles que se dan de alta desde esta pantalla.
 *
 * `TUTOR` no está: una cuenta de familia se crea junto con el expediente del
 * tutor, en Familias, porque sin ese expediente la cuenta entra al portal y no
 * ve a ningún hijo. `SUPER_ADMIN` tampoco: el servidor solo deja crearlo a
 * otro superadministrador y no es una figura del plantel.
 */
export const ROLES_DEL_PANEL: Rol[] = ['ADMIN', 'DIRECTOR', 'DOCENTE', 'OPERADOR', 'RECEPCION'];

/**
 * «hace 3 días» / «nunca». Para la columna de último acceso.
 *
 * `Math.floor` sobre una diferencia hacia atrás: 23 horas es «Hoy», no «Ayer».
 * El aula cuenta al revés —hacia el vencimiento de una tarea— y por eso allí
 * es `Math.ceil`: quedan 23 horas es «falta 1 día», no «faltan 0». Los dos
 * redondeos son distintos a propósito y así el usuario nunca ve «faltan 0
 * días» ni un «Ayer» que fue esta madrugada.
 */
export function ultimoAccesoLegible(iso: string | null): string {
  if (!iso) return 'Nunca ha entrado';
  const dias = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (dias <= 0) return 'Hoy';
  if (dias === 1) return 'Ayer';
  if (dias < 30) return `Hace ${dias} días`;
  return new Date(iso).toLocaleDateString('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
