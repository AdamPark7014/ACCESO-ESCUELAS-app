/**
 * Qué se dice de cada hijo en «Hoy». Sin React y sin pintar: la regla se lee
 * entera y se prueba aparte.
 *
 * El dato grande es la HORA y su verbo («Entró 8:05 a.m.», «Salió 1:20 p.m.»):
 * «entró» sin hora no le sirve a quien decide si le da tiempo de volver por él.
 * La pastilla solo matiza —a tiempo, con retardo, pasó la hora— y no repite el
 * verbo. Tampoco se inventa nada: sin marcaje de salida jamás se dice «sigue en
 * la escuela», solo que no consta su salida.
 *
 * La puntualidad la decide el servidor (`dia-escolar.ts`); esto repite el
 * veredicto, no lo reconstruye.
 */

import type { EstadoDelDia } from './dia-escolar';

export type TonoDelDia = 'permitido' | 'retardo' | 'aviso' | 'neutro';

export interface PresentacionDelDia {
  /** La línea grande: «Entró 8:05 a.m.». */
  titular: string;
  tonoTitular: TonoDelDia;
  /** Una línea de apoyo, o `null` si no hace falta. */
  detalle: string | null;
  /** La pastilla de la derecha: solo matiza la hora. `null` = no lleva. */
  pastilla: { texto: string; tono: 'permitido' | 'retardo' | 'denegado' } | null;
  /** «Avisar que no va» solo mientras no ha entrado y es día de clases. */
  puedeAvisarAusencia: boolean;
}

export function presentarDia(estado: EstadoDelDia): PresentacionDelDia {
  switch (estado.tipo) {
    case 'dentro': {
      const pastilla =
        estado.entradaAMano || estado.retardo === 'sin-juzgar'
          ? null
          : estado.retardo === 'retardo'
            ? ({ texto: 'Con retardo', tono: 'retardo' } as const)
            : ({ texto: 'A tiempo', tono: 'permitido' } as const);
      return {
        titular: estado.entrada ? `Entró ${estado.entrada}` : 'Ya entró',
        tonoTitular: estado.retardo === 'retardo' ? 'retardo' : estado.retardo === 'puntual' ? 'permitido' : 'neutro',
        // La llegada tecleada por el colegio consta, pero no trae la hora del torniquete.
        detalle: estado.entradaAMano ? 'El colegio la registró a mano' : null,
        pastilla,
        puedeAvisarAusencia: false,
      };
    }

    case 'salio': {
      const entro = estado.entrada !== null || estado.entradaAMano;
      const detalle = estado.entrada
        ? `Entró ${estado.entrada}`
        : estado.entradaAMano
          ? 'El colegio registró su entrada a mano'
          : 'No consta su entrada de hoy';
      return {
        titular: estado.salida ? `Salió ${estado.salida}` : 'Ya salió',
        tonoTitular: entro ? 'permitido' : 'neutro',
        detalle,
        pastilla:
          estado.entradaAMano || estado.retardo === 'sin-juzgar'
            ? null
            : estado.retardo === 'retardo'
              ? { texto: 'Entró con retardo', tono: 'retardo' }
              : { texto: 'Entró a tiempo', tono: 'permitido' },
        puedeAvisarAusencia: false,
      };
    }

    case 'paso-sin-sentido':
      return {
        titular: estado.cuando ? `Cruzó la puerta ${estado.cuando}` : 'Cruzó la puerta',
        tonoTitular: 'neutro',
        detalle: 'No sabemos si entró o salió',
        pastilla: null,
        puedeAvisarAusencia: false,
      };

    case 'sin-paso':
    default: {
      if (estado.finDeSemana) {
        return {
          titular: 'Fin de semana',
          tonoTitular: 'neutro',
          detalle: 'Hoy no se esperan entradas',
          pastilla: null,
          puedeAvisarAusencia: false,
        };
      }
      const h = estado.horario;
      if (h?.esperado) {
        return {
          titular: 'Sin entrada todavía',
          tonoTitular: 'aviso',
          detalle: `Su entrada cerró a las ${h.limite}`,
          pastilla: { texto: 'Pasó la hora', tono: 'denegado' },
          puedeAvisarAusencia: true,
        };
      }
      return {
        titular: 'Aún no entra',
        tonoTitular: 'neutro',
        // Sin jornada no se sabe a qué hora cierra: no se inventa una.
        detalle: h ? `Su entrada cierra a las ${h.limite}` : null,
        pastilla: null,
        puedeAvisarAusencia: true,
      };
    }
  }
}

/** «2 días sin entrada este periodo». `null` si no hay ninguno o aún no se sabe. */
export function diasSinEntradaTexto(faltas: number | null | undefined): string | null {
  if (!faltas || faltas < 1) return null;
  return `${faltas} ${faltas === 1 ? 'día' : 'días'} sin entrada este periodo`;
}
