'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';

import { useUsuario } from '../components/sesion-guard';
import { Cargando, usePermisos } from '../components/ui';

import { PortadaAlumno } from './_panel/portada-alumno';
import { PortadaDocente } from './_panel/portada-docente';
import { PortadaPlantel } from './_panel/portada-plantel';

/**
 * «/» — la portada de cada papel (11-12-2026).
 *
 * Antes eran 1,800 líneas en un solo archivo, con la portada del docente, la del tutor y la del alumno
 * mezcladas con las del plantel y con indicadores de aula, tareas y boletas que ya no existen. Ahora esta
 * página solo reparte; cada portada vive en `app/_panel/`:
 *
 *  - tutor     → `/familia`: su portada es la de sus hijos, no un panel del plantel.
 *  - alumno    → `PortadaAlumno`: saludo, colegiatura si la paga él y qué hace el sistema por él.
 *  - docente   → `PortadaDocente`: «Mi jornada», quién de sus grupos entró hoy (solo consulta).
 *  - el resto  → `PortadaPlantel`: administración, dirección, rectoría, prefectura, caseta,
 *                recepción, caja, control escolar y orientación.
 *
 * Un solo reparto aquí evita que cada portada decida por su cuenta a quién le toca.
 */
export default function Panel() {
  const router = useRouter();
  const permisos = usePermisos();
  const usuario = useUsuario();

  const rol = permisos.rol;
  const esTutor = permisos.esTutor;

  React.useEffect(() => {
    if (esTutor) router.replace('/familia');
  }, [esTutor, router]);

  // Mientras no se sabe quién es o se le manda a su portada, no se pinta la del plantel: un destello
  // del panel de administración delante de un padre de familia es un error de privacidad, no de estilo.
  if (!usuario || !rol || esTutor) return <Cargando etiqueta="Abriendo tu portada…" alto={240} />;

  if (rol === 'ALUMNO') return <PortadaAlumno />;
  if (rol === 'DOCENTE') return <PortadaDocente />;
  return <PortadaPlantel />;
}
