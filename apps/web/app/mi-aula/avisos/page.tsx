'use client';

import Link from 'next/link';

import { miAula } from '../../../lib/api';
import { BandejaDeAvisos } from '../../familia/avisos/_piezas/bandeja';
import { enlaceDeAvisoAlumno } from '../../familia/avisos/_piezas/destino';

/**
 * Mis avisos — lo que el colegio le manda al alumno con cuenta propia (A-01, mitad del alumno): tarea nueva,
 * calificación, boleta y mensajes de sus maestros. Es la bandeja de la familia (`familia/avisos/_piezas`)
 * leyendo `GET /mi-aula/avisos`, con los botones que abren SU tarea, SU nota y SU boleta.
 *
 * Solo salen los de su cuenta: los de su familia son otra bandeja, y por ningún canal externo (solo aquí).
 */
export default function MisAvisosPage() {
  return (
    <BandejaDeAvisos
      cargar={(tenantId) => miAula.avisos(tenantId)}
      marcarLeido={(tenantId, id) => miAula.marcarAvisoLeido(tenantId, id)}
      enlaceDe={enlaceDeAvisoAlumno}
      conCanales={false}
      migas={
        <Link href="/mi-aula" style={{ color: 'var(--ae-enlace)' }}>
          Mis clases
        </Link>
      }
      vacioTodos={{
        descripcion:
          'Aquí te avisamos cuando tus maestros dejen una tarea nueva, publiquen una calificación o llegue tu boleta.',
        volver: { href: '/mi-aula', etiqueta: 'Ir a Mis clases' },
      }}
    />
  );
}
