/**
 * Qué ve cada cargo en `/mensajes`, decidido por las capacidades del dominio y no por comparaciones de rol.
 *
 *  · DOCENTE → pestaña «Mensajes» (lado maestro) y «Comunicados» (los que manda).
 *  · TUTOR → «Mensajes» (lado familia, si puede escribirle a los maestros) y «Comunicados» (los que recibe).
 *  · ALUMNO → solo «Comunicados».
 *  · ADMIN, DIRECTOR, RECTOR → solo «Comunicados» (los que mandan). La rectoría no mensajea.
 *  · SUPER_ADMIN y los demás cargos: nada. El soporte de la plataforma no lee ni manda mensajes de un colegio.
 *
 * La API es la autoridad (devuelve 403); esto solo evita enseñar lo que ya se sabe que va a rebotar.
 */

import type { Pestana } from './consulta';

export interface CapacidadesDeMensajes {
  puedeEnviarComunicados: boolean;
  puedeVerComunicados: boolean;
  puedeMensajearFamilias: boolean;
  puedeMensajearDocentes: boolean;
  puedeRevisarConversacionReportada: boolean;
}

/** De qué lado de la conversación está esta cuenta, o `null` si no conversa. */
export type LadoDeMensajes = 'DOCENTE' | 'TUTOR' | null;

export interface VistaDeMensajes {
  pestanas: Pestana[];
  mensajes: LadoDeMensajes;
  /** Recibe comunicados (bandeja de la familia y del alumno). */
  recibeComunicados: boolean;
  /** Manda comunicados (lista de enviados, «Nuevo comunicado»). */
  mandaComunicados: boolean;
}

export function vistaDe(c: CapacidadesDeMensajes): VistaDeMensajes {
  const mensajes: LadoDeMensajes = c.puedeMensajearFamilias ? 'DOCENTE' : c.puedeMensajearDocentes ? 'TUTOR' : null;
  const pestanas: Pestana[] = [];
  if (mensajes) pestanas.push('mensajes');
  if (c.puedeEnviarComunicados || c.puedeVerComunicados) pestanas.push('comunicados');
  return {
    pestanas,
    mensajes,
    recibeComunicados: c.puedeVerComunicados,
    mandaComunicados: c.puedeEnviarComunicados,
  };
}

export const PESTANAS: Readonly<Record<Pestana, string>> = Object.freeze({
  mensajes: 'Mensajes',
  comunicados: 'Comunicados',
});
