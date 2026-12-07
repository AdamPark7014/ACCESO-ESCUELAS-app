/**
 * A qué módulo —y por tanto a qué color— pertenece cada destino del menú.
 *
 * Los colores viven en `@escuela/diseno` (`COLOR_MODULO`); aquí solo se decide
 * quién es de quién. La llave es la ruta del destino, que es la misma que usan
 * el menú lateral, la barra inferior del teléfono y `DESTINOS_NAVEGACION` de
 * `@escuela/dominio`. Un destino nuevo sin entrada aquí cae en `ajustes` (gris)
 * y `modulos-menu.spec.ts` lo canta por su nombre.
 *
 * Criterio del reparto (boceto aprobado, 04-12-2026): el color dice DE QUÉ
 * trata la pantalla, no a quién se la enseña. «Mi jornada» del maestro es su
 * portada, igual que el Panel de administración; «Caseta» y «Reglas de acceso»
 * son control de acceso, gris azulado; justificantes e inasistencia cuelgan de
 * asistencia, que es de donde nacen.
 */

import type { Modulo } from '@escuela/diseno';

export const MODULO_DE_RUTA: Readonly<Record<string, Modulo>> = {
  // Portadas de cada rol.
  '/': 'panel',
  '/familia': 'panel',
  '/docente': 'panel',
  '/mi-aula': 'aula',
  '/mi-aula/calificaciones': 'boletas',
  '/mi-aula/avisos': 'avisos',
  '/mi-aula/inscripcion': 'horario',

  // Asistencia y lo que nace de ella.
  '/asistencia': 'asistencia',
  '/inasistencia': 'asistencia',
  '/justificantes': 'asistencia',
  '/familia/justificantes': 'asistencia',

  '/conducta': 'conducta',
  '/horario': 'horario',

  // Escuela.
  '/alumnos': 'alumnos',
  '/familias': 'familias',
  '/aula': 'aula',
  '/calendario': 'calendario',
  '/boletas': 'boletas',

  // Dinero.
  '/cobranza': 'dinero',
  '/colegiaturas': 'dinero',

  // Control de acceso.
  '/caseta': 'acceso',
  '/acceso': 'acceso',
  '/reglas': 'acceso',
  '/visitas': 'acceso',

  // Comunicación y datos personales.
  '/avisos': 'avisos',
  '/familia/avisos': 'avisos',
  '/mensajes': 'avisos',
  '/mensajes/reportadas': 'avisos',
  '/privacidad': 'privacidad',

  // Administración del plantel y de la plataforma.
  '/academico': 'ajustes',
  '/estructura': 'ajustes',
  // Universidad (bloque 5): la oferta y la inscripción son horario; el plan de estudios, aula; citas y bloqueos, alumnos.
  '/oferta': 'horario',
  '/planes-estudio': 'aula',
  '/citas-inscripcion': 'alumnos',
  '/onboarding': 'ajustes',
  '/consola': 'ajustes',
  '/usuarios': 'ajustes',
  '/bitacora': 'ajustes',
  '/estilo': 'ajustes',
};

/** El módulo de un destino. Lo que no esté en la tabla es administrativo (gris). */
export function moduloDeRuta(href: string): Modulo {
  return MODULO_DE_RUTA[href] ?? 'ajustes';
}
