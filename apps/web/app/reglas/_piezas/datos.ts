'use client';

/**
 * Catálogos que la pantalla de reglas necesita para hablar en nombres y no en
 * ids: alumnos (con su grupo), grupos y puertas. Se cargan una vez y, si uno
 * falla, los demás siguen: un catálogo de puertas caído no impide editar una
 * regla de nivel.
 */
import * as React from 'react';
import { caseta } from '../../../lib/api';
import { fechaEscolarDeHoy, ZONA_ESCOLAR } from '../../../lib/reloj';

export interface OpcionPersona {
  id: string;
  nombre: string;
  grupo: string | null;
  nivel: string;
}

export interface Catalogos {
  personas: OpcionPersona[];
  grupos: Array<{ id: string; nombre: string; nivel: string }>;
  puertas: Array<{ id: string; nombre: string; sitio: string; sentido: string }>;
  nombres: {
    personas: Record<string, string>;
    grupos: Record<string, string>;
    puertas: Record<string, string>;
  };
}

const VACIO: Catalogos = {
  personas: [],
  grupos: [],
  puertas: [],
  nombres: { personas: {}, grupos: {}, puertas: {} },
};

export function useCatalogos(tenantId: string | null): Catalogos {
  const [c, setC] = React.useState<Catalogos>(VACIO);
  React.useEffect(() => {
    if (!tenantId) return;
    let vivo = true;
    void Promise.allSettled([caseta.padron(tenantId), caseta.sitios()]).then(([padron, sitios]) => {
      if (!vivo) return;
      const personas: OpcionPersona[] = [];
      const grupos = new Map<string, { id: string; nombre: string; nivel: string }>();
      if (padron.status === 'fulfilled') {
        for (const a of padron.value) {
          if (!a.persona.id || !a.activo) continue;
          personas.push({ id: a.persona.id, nombre: a.persona.nombre, grupo: a.grupo?.nombre ?? null, nivel: a.nivel });
          if (a.grupo) grupos.set(a.grupo.id, { id: a.grupo.id, nombre: a.grupo.nombre, nivel: a.nivel });
        }
      }
      const puertas: Catalogos['puertas'] = [];
      if (sitios.status === 'fulfilled') {
        for (const s of sitios.value) {
          for (const p of s.puertas ?? []) {
            puertas.push({ id: p.id, nombre: p.nombre, sitio: s.nombre, sentido: p.sentido ?? 'DESCONOCIDO' });
          }
        }
      }
      personas.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
      const gs = [...grupos.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
      setC({
        personas,
        grupos: gs,
        puertas,
        nombres: {
          personas: Object.fromEntries(personas.map((p) => [p.id, p.nombre])),
          grupos: Object.fromEntries(gs.map((g) => [g.id, g.nombre])),
          puertas: Object.fromEntries(puertas.map((p) => [p.id, p.nombre])),
        },
      });
    });
    return () => {
      vivo = false;
    };
  }, [tenantId]);
  return c;
}

/** Hoy en el plantel, «AAAA-MM-DD». */
export const hoyPlantel = (): string => fechaEscolarDeHoy();

/** Ahora en el plantel, «HH:MM». */
export function horaPlantel(): string {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: ZONA_ESCOLAR,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date());
}
