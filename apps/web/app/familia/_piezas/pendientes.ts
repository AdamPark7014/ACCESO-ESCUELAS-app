/**
 * Lo pendiente de la familia, en una línea que se lee en tres segundos.
 *
 * La portada del portal ya contesta «¿llegó?» con una tarjeta por hijo. Lo que
 * no contestaba sin desplazar —y la página mide más de diez pantallas en un
 * teléfono— era lo otro que un papá viene a saber: si le escribieron, si debe
 * algo, qué tiene que entregar su hijo esta semana y si le falta firmar algo.
 * Esta pieza decide qué se dice de cada una de esas cuatro cosas; la tira de
 * `resumen-pendientes.tsx` solo lo pinta y lleva a la sección.
 *
 * ── Tres reglas que no se negocian ──
 *
 * 1. **`null` es «todavía no lo sé», no cero.** Cada fuente carga por su lado
 *    (fase 2 del portal) y puede fallar sola. Decir «Estás al día» mientras
 *    cobranza no ha contestado es inventar una buena noticia.
 * 2. **Centavos enteros.** El total de la deuda se suma aquí en enteros y se
 *    formatea en la pantalla; nunca coma flotante.
 * 3. **Los permisos se cuentan como «no los has firmado tú»**, nunca como «no
 *    están autorizados»: `GET /familia/consentimientos` devuelve solo lo que
 *    firmó este tutor (ver `consentimientos.tsx`). Y no se cuentan los de un
 *    hijo del que este tutor no puede consentir: no son tarea suya.
 */

import type {
  CargoConAlumno,
  ConsentimientoDelPortal,
  HijoPortalFamilia,
  Notificacion,
} from '@escuela/dominio';
import type { TareaProxima } from './tareas';
import type { CargoDeuda } from './cargos';

export type ClavePendiente = 'avisos' | 'pagos' | 'entregas' | 'permisos';

/** Cómo se pinta: `atencion` pide hacer algo, `ok` tranquiliza, `cargando` espera. */
export type TonoPendiente = 'atencion' | 'urgente' | 'ok' | 'cargando';

export interface Pendiente {
  clave: ClavePendiente;
  tono: TonoPendiente;
  /** La cifra corta: «3», «$300.00», «Al día». */
  cifra: string;
  /** Lo que significa la cifra, en una frase corta. */
  texto: string;
  /** El ancla de la sección a la que lleva. */
  ancla: string;
}

export interface EntradaPendientes {
  avisos: readonly Notificacion[] | null;
  /** Las colegiaturas pendientes (ver `cargosDeColegiaturas`). */
  cargos: readonly CargoDeuda[] | null;
  /** Ya calculadas por `tareasProximas`. `null` si los cursos no han llegado. */
  tareas: readonly TareaProxima[] | null;
  hijos: readonly HijoPortalFamilia[] | null;
  consentimientos: readonly ConsentimientoDelPortal[] | null;
  /** Los propósitos que el portal ofrece firmar, en su orden. */
  propositos: readonly string[];
  /** Formatea centavos a pesos. Se inyecta para que esto no dependa de Intl. */
  pesos: (centavos: number) => string;
  ahora?: Date;
}

const SEMANA_MS = 7 * 86_400_000;

function plural(n: number, uno: string, varios: string) {
  return n === 1 ? uno : varios;
}

/** Cuántos permisos le toca firmar a ESTE tutor y aún no ha firmado. */
export function permisosSinFirmar(
  hijos: readonly HijoPortalFamilia[],
  consentimientos: readonly ConsentimientoDelPortal[],
  propositos: readonly string[],
): number {
  let faltan = 0;
  for (const h of hijos) {
    if (!(h.tutores[0]?.puedeConsentir ?? false)) continue;
    for (const p of propositos) {
      const firmado = consentimientos.some(
        (c) => c.alumnoId === h.id && c.proposito === p && c.estado === 'OTORGADO',
      );
      if (!firmado) faltan += 1;
    }
  }
  return faltan;
}

/**
 * Las cuatro cosas pendientes, siempre las cuatro y siempre en este orden:
 * avisos, pagos, entregas, permisos. Que no cambien de sitio es lo que deja
 * leerlas de un vistazo el segundo día.
 */
export function pendientesDeLaFamilia(e: EntradaPendientes): Pendiente[] {
  const ahora = (e.ahora ?? new Date()).getTime();
  const cargando = (clave: ClavePendiente, ancla: string): Pendiente => ({
    clave,
    tono: 'cargando',
    cifra: '…',
    texto: 'Consultando',
    ancla,
  });

  // 1. Avisos sin leer.
  let avisos: Pendiente;
  if (e.avisos === null) avisos = cargando('avisos', 'avisos');
  else {
    const n = e.avisos.filter((a) => !a.leidaEn).length;
    avisos =
      n === 0
        ? { clave: 'avisos', tono: 'ok', cifra: 'Al día', texto: 'Sin avisos por leer', ancla: 'avisos' }
        : {
            clave: 'avisos',
            tono: 'atencion',
            cifra: String(n),
            texto: plural(n, 'aviso sin leer', 'avisos sin leer'),
            ancla: 'avisos',
          };
  }

  // 2. Lo que se debe. Solo PENDIENTE y VENCIDO, como `deudaPorHijo`.
  let pagos: Pendiente;
  if (e.cargos === null) pagos = cargando('pagos', 'pagos');
  else {
    const debe = e.cargos.filter((c) => c.estado === 'PENDIENTE' || c.estado === 'VENCIDO');
    const total = debe.reduce((s, c) => s + c.montoCentavos, 0);
    const hayVencido = debe.some((c) => c.estado === 'VENCIDO');
    pagos =
      debe.length === 0
        ? { clave: 'pagos', tono: 'ok', cifra: 'Al corriente', texto: 'No debes nada', ancla: 'pagos' }
        : {
            clave: 'pagos',
            tono: hayVencido ? 'urgente' : 'atencion',
            cifra: e.pesos(total),
            texto: hayVencido ? 'por pagar, con algo vencido' : 'por pagar',
            ancla: 'pagos',
          };
  }

  // 3. Entregas de los próximos siete días. Una fila por hijo y tarea, igual
  //    que la lista de abajo: si dos hermanos tienen la misma, son dos.
  let entregas: Pendiente;
  if (e.tareas === null) entregas = cargando('entregas', 'entregas');
  else {
    const n = e.tareas.filter((t) => {
      const cuando = Date.parse(t.venceEn);
      return cuando >= ahora && cuando <= ahora + SEMANA_MS;
    }).length;
    entregas =
      n === 0
        ? { clave: 'entregas', tono: 'ok', cifra: '0', texto: 'entregas esta semana', ancla: 'entregas' }
        : {
            clave: 'entregas',
            tono: 'atencion',
            cifra: String(n),
            texto: plural(n, 'entrega esta semana', 'entregas esta semana'),
            ancla: 'entregas',
          };
  }

  // 4. Permisos que este tutor no ha firmado.
  let permisos: Pendiente;
  if (e.hijos === null || e.consentimientos === null) permisos = cargando('permisos', 'permisos');
  else {
    const n = permisosSinFirmar(e.hijos, e.consentimientos, e.propositos);
    permisos =
      n === 0
        ? { clave: 'permisos', tono: 'ok', cifra: 'Listo', texto: 'Nada por firmar', ancla: 'permisos' }
        : {
            clave: 'permisos',
            tono: 'atencion',
            cifra: String(n),
            texto: plural(n, 'permiso sin firmar por ti', 'permisos sin firmar por ti'),
            ancla: 'permisos',
          };
  }

  return [avisos, pagos, entregas, permisos];
}
