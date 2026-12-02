'use client';

import * as React from 'react';
import type { Rol } from '../../lib/api';
import { useUsuario } from '../sesion-guard';

/**
 * La matriz de permisos del panel, en un solo sitio.
 *
 * ── Qué había antes ──
 *
 * Quince de las dieciséis pantallas comparaban strings de rol en el JSX:
 * `usuario?.rol !== 'RECEPCION' && usuario?.rol !== 'TUTOR'`, repetido con
 * variaciones. Nadie podía responder «¿qué ve un DOCENTE?» sin leer las
 * dieciséis, y de hecho la respuesta era: ve Cobranza y Acceso en el menú, y
 * la API le contesta 403 en las dos.
 *
 * ── Qué es esto ──
 *
 * Un espejo de los decoradores `@Roles(...)` de `apps/api`, leídos uno a uno.
 * **No es la autoridad**: la autoridad es el guard del servidor y ahí se queda
 * —esto vive en el navegador y cualquiera lo puede editar—. Lo que hace es que
 * el panel no ofrezca botones que ya sabemos que van a rebotar.
 *
 * ── Cómo mantenerlo ──
 *
 * Si añades una pantalla, añade aquí su capacidad con el comentario de dónde
 * sale. Si la API cambia un `@Roles`, se cambia aquí. Las capacidades se
 * nombran por lo que la persona PUEDE HACER, no por la pantalla: `puedeCobrar`
 * sobrevive a que Cobranza se llame otra cosa.
 *
 * ```tsx
 * const p = usePermisos();
 * {p.puedeAbrirPuertas && <Button onClick={abrir}>Abrir</Button>}
 * ```
 */

export interface Permisos {
  rol: Rol | undefined;
  esTutor: boolean;
  esStaff: boolean;
  /** SUPER_ADMIN pasa todos los guards del servidor (roles.guard.ts, línea 21). */
  esSuperAdmin: boolean;

  // ── Acceso físico ────────────────────────────────────────────────────
  /** POST /accesos/abrir → ADMIN, DIRECTOR, OPERADOR. */
  puedeAbrirPuertas: boolean;
  /** GET /plataforma/sitios → ADMIN, DIRECTOR, OPERADOR, RECEPCION (DOCENTE fuera). */
  puedeVerAcceso: boolean;
  /** GET /accesos/eventos → mismos que sitios; sin DOCENTE (PII plantel). */
  puedeVerEventos: boolean;
  /** PATCH /plataforma/puertas/:id y espejar niveles → ADMIN, DIRECTOR. */
  puedeConfigurarPuertas: boolean;
  /** La pantalla de caseta: quien está físicamente en la entrada. */
  puedeOperarCaseta: boolean;

  // ── Escuela ──────────────────────────────────────────────────────────
  /** GET /tenants/:id/alumnos → ADMIN, DIRECTOR, DOCENTE, OPERADOR. */
  puedeVerAlumnos: boolean;
  /**
   * Abrir el expediente de un alumno, `/alumnos/:alumnoId`.
   *
   * `ExpedienteController` lleva `@Roles('ADMIN','DIRECTOR','DOCENTE','TUTOR',
   * 'SUPER_ADMIN')`, y **no coincide con `puedeVerAlumnos` por los dos
   * extremos**: sí al TUTOR —ve el de sus hijos, y el suyo es el único camino
   * que tiene— y no a OPERADOR, que abre puertas y no lee notas, deuda ni
   * teléfonos de las familias. Usar `puedeVerAlumnos` para enlazar aquí
   * ofrecería el enlace a quien recibe 403 y se lo negaría a quien la pantalla
   * está escrita para atender.
   */
  puedeVerExpediente: boolean;
  /** POST alumnos/familias → ADMIN, DIRECTOR (+ OPERADOR en familias). */
  puedeGestionarAlumnos: boolean;
  /** FamiliasController GET → ADMIN, DIRECTOR, OPERADOR, RECEPCION. */
  puedeVerFamilias: boolean;
  /**
   * Crear y corregir familias, tutores y vínculos → ADMIN, DIRECTOR, OPERADOR.
   *
   * **Ver no es gestionar**, y hasta ahora la pantalla no los distinguía: un
   * DOCENTE y una RECEPCION entraban a Familias y veían los botones de alta,
   * que el servidor les contestaba con 403. Enseñar un botón que rebota es
   * peor que no enseñarlo.
   */
  puedeGestionarFamilias: boolean;
  /**
   * Abrir, reponer y revocar el acceso al portal de un tutor → los mismos que
   * pueden crear tutores, porque `POST familias/:id/tutores` ya abre cuenta.
   */
  puedeDarAccesoAlPortal: boolean;
  /**
   * Borrar el expediente de un tutor → solo ADMIN y DIRECTOR. Es la única
   * mutación de Familias que OPERADOR no tiene, y no es un descuido: borrar
   * un expediente no se deshace, corregirlo sí.
   */
  puedeBorrarTutor: boolean;
  /** GET asistencia → todos menos RECEPCION. */
  puedeVerAsistencia: boolean;
  /** AulaController → ADMIN, DIRECTOR, DOCENTE, TUTOR. Ni OPERADOR ni RECEPCION. */
  puedeVerAula: boolean;
  /**
   * Enseñar en aula: tareas, materiales, rúbricas, calendario por curso.
   * POST /cursos (alta de curso) es solo ADMIN/DIRECTOR — ver `puedeCrearCursos`.
   */
  puedeDarClase: boolean;
  /** POST /cursos → ADMIN, DIRECTOR. El docente opera cursos ya dados de alta. */
  puedeCrearCursos: boolean;
  /**
   * GET/POST calificaciones → ADMIN, DIRECTOR, DOCENTE. OPERADOR fuera: PII
   * académico que operación no necesita para cobrar ni abrir puertas.
   */
  puedeCapturarCalificaciones: boolean;
  /**
   * Abrir «Puesta en marcha» (`/academico`): el catálogo de materias, los
   * periodos con sus pesos y los migradores del espinazo. **ADMIN y DIRECTOR.**
   *
   * El DOCENTE estuvo dentro y había que sacarlo, porque esa pantalla le
   * mentía. `GET /materias` sí lo admite —de ahí salió este permiso—, pero el
   * diagnóstico que la pantalla enseña se alimenta además de:
   *
   *   - `GET /cursos`, que **al docente se lo recorta el servidor a los
   *     suyos**: leía «tu colegio tiene 3 cursos» sobre un plantel de 39;
   *   - `vistaPreviaMigracion` de docentes y de periodos, ADMIN/DIRECTOR, que
   *     le devolvían 403 y le dejaban tres tarjetas en gris.
   *
   * Un diagnóstico que miente es peor que no tenerlo: el maestro no puede
   * arreglar nada de ahí —las altas son de dirección— y se lleva una idea
   * falsa del estado del colegio. No hace falta partirlo en dos capacidades:
   * esta gobierna la entrada del menú y el guard de la pantalla, y nada más
   * (`components/navegacion.tsx`, `app/academico/page.tsx`).
   */
  puedeVerCatalogoMaterias: boolean;
  /** GET /cursos/:cursoId/docentes → ADMIN, DIRECTOR, DOCENTE. Sin OPERADOR. */
  puedeVerDocentesDeCurso: boolean;
  /** GET boletas / calificaciones → ADMIN, DIRECTOR, DOCENTE, TUTOR. OPERADOR fuera. */
  puedeVerBoletas: boolean;
  /**
   * Borradores de boleta (sin publicar). Tutor y OPERADOR fuera: la familia
   * solo ve publicadas; operación no entra a calificaciones ni boletas.
   */
  puedeVerBoletasNoPublicadas: boolean;
  /** GET inasistencia/resumen → ADMIN, DIRECTOR, DOCENTE (scoped), RECEPCION. */
  puedeVerInasistencia: boolean;
  /**
   * GET/POST/DELETE /justificantes → ADMIN, DIRECTOR, RECEPCION.
   * DOCENTE no lista; el TUTOR usa el portal de familia.
   */
  puedeVerJustificantes: boolean;
  /** Registrar o quitar justificantes desde el portal de familia → TUTOR. */
  puedeJustificarAusencia: boolean;
  /** POST ciclos/:id/boletas/publicar → ADMIN, DIRECTOR. */
  puedePublicarBoletas: boolean;
  /**
   * POST /asistencia/proyectar → ADMIN, DIRECTOR, OPERADOR. DOCENTE fuera.
   *
   * Ojo: NO coincide con `puedeVerAsistencia`, que sí incluye al TUTOR. Ver
   * es de la familia, proyectar es del plantel.
   */
  puedeProyectarPasos: boolean;
  /** GET /jornada/resumen → caseta y dirección; DOCENTE fuera. */
  puedeVerResumenJornada: boolean;
  /** PATCH jornada / reclasificar → ADMIN, DIRECTOR. */
  puedeConfigurarJornada: boolean;
  /** GET/POST …/avisos/cola → ADMIN, DIRECTOR, SUPER_ADMIN. */
  puedeVerColaAvisos: boolean;
  /** GET /reglas-acceso y el simulador (ADR-0011). */
  puedeVerReglas: boolean;
  /** Alta, edición y borrado de reglas: dirección. */
  puedeConfigurarReglas: boolean;
  /** Ver y atender las alertas de puerta. */
  puedeAtenderAlertasPuerta: boolean;

  // ── Dinero ───────────────────────────────────────────────────────────
  /** GET cobranza/resumen → ADMIN, DIRECTOR. El DOCENTE recibe 403 aquí. */
  puedeCobrar: boolean;
  /** GET cobranza/cargos → ADMIN, DIRECTOR, OPERADOR, TUTOR (el tutor solo los suyos). */
  puedeVerCargos: boolean;
  /** GET /ciclos (emitir cargos / publicar boletas) → ADMIN, DIRECTOR. */
  puedeListarCiclos: boolean;
  /** POST cargos/:id/condonar → ADMIN, DIRECTOR. Exige motivo escrito. */
  puedeCondonar: boolean;
  /** POST cargos/:id/checkout → ADMIN, DIRECTOR, OPERADOR, TUTOR. */
  puedePagar: boolean;

  // ── Visitas ──────────────────────────────────────────────────────────
  /** VisitasController → ADMIN, OPERADOR, RECEPCION. OJO: DIRECTOR no está. */
  puedeGestionarVisitas: boolean;

  // ── Privacidad y gobierno ────────────────────────────────────────────
  /** GET privacidad/arco → ADMIN, DIRECTOR, TUTOR. */
  puedeVerPrivacidad: boolean;
  /** Resolver / ejecutar ARCO → ADMIN, DIRECTOR. */
  puedeResolverArco: boolean;
  /** BitacoraController → @Roles('ADMIN'). */
  puedeVerBitacora: boolean;
  /** UsuariosController → @Roles('ADMIN'). */
  puedeGestionarUsuarios: boolean;
  /** Onboarding y sincronización inicial → ADMIN, DIRECTOR. */
  puedeHacerOnboarding: boolean;
  /** La guía de estilo. No toca la API; es herramienta de quien configura. */
  puedeVerGuiaDeEstilo: boolean;
}

/**
 * Cómo se llama cada rol en pantalla.
 *
 * Vive aquí, y no en la pantalla de usuarios, porque el chasis lo necesita
 * antes que nadie: la ficha del menú lateral pintaba `ADMIN` y `TUTOR` en
 * mayúsculas de enum, que es el mismo defecto que se quitó de la bitácora.
 * Un rol es una palabra, no una constante.
 *
 * `app/usuarios/_piezas/roles.ts` añade encima el resumen de cada uno —eso sí
 * es de esa pantalla— pero la etiqueta sale de aquí para que no haya dos.
 */
export const ETIQUETA_ROL: Record<Rol, string> = {
  SUPER_ADMIN: 'Superadministrador',
  ADMIN: 'Administración',
  DIRECTOR: 'Dirección',
  DOCENTE: 'Docente',
  OPERADOR: 'Operación',
  RECEPCION: 'Recepción',
  TUTOR: 'Familia',
  ALUMNO: 'Alumno',
};

/** La etiqueta, tolerando un rol que aún no se conoce. */
export const rolLegible = (rol: Rol | undefined): string =>
  rol ? (ETIQUETA_ROL[rol] ?? rol) : '';

const es = (rol: Rol | undefined, ...roles: Rol[]) =>
  rol === 'SUPER_ADMIN' || (rol !== undefined && roles.includes(rol));

/**
 * Versión pura, sin hook. La usan la navegación, la guía de estilo y
 * cualquier cosa que necesite calcular permisos de un rol que no es el propio.
 */
export function permisosDe(rol: Rol | undefined): Permisos {
  return {
    rol,
    esTutor: rol === 'TUTOR',
    esStaff: rol !== undefined && rol !== 'TUTOR' && rol !== 'ALUMNO',
    esSuperAdmin: rol === 'SUPER_ADMIN',

    puedeAbrirPuertas: es(rol, 'ADMIN', 'DIRECTOR', 'OPERADOR'),
    // DOCENTE fuera: sitios e inventario de puertas son del plantel, no del aula.
    puedeVerAcceso: es(rol, 'ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION'),
    puedeVerEventos: es(rol, 'ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION'),
    puedeConfigurarPuertas: es(rol, 'ADMIN', 'DIRECTOR'),
    puedeOperarCaseta: es(rol, 'ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION'),

    puedeVerAlumnos: es(rol, 'ADMIN', 'DIRECTOR', 'DOCENTE', 'OPERADOR'),
    puedeVerExpediente: es(rol, 'ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR'),
    puedeGestionarAlumnos: es(rol, 'ADMIN', 'DIRECTOR'),
    puedeVerFamilias: es(rol, 'ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION'),
    puedeGestionarFamilias: es(rol, 'ADMIN', 'DIRECTOR', 'OPERADOR'),
    puedeDarAccesoAlPortal: es(rol, 'ADMIN', 'DIRECTOR', 'OPERADOR'),
    puedeBorrarTutor: es(rol, 'ADMIN', 'DIRECTOR'),
    puedeVerAsistencia: es(rol, 'ADMIN', 'DIRECTOR', 'DOCENTE', 'OPERADOR', 'TUTOR'),
    puedeVerAula: es(rol, 'ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'ALUMNO'),
    puedeDarClase: es(rol, 'ADMIN', 'DIRECTOR', 'DOCENTE'),
    puedeCrearCursos: es(rol, 'ADMIN', 'DIRECTOR'),
    puedeCapturarCalificaciones: es(rol, 'ADMIN', 'DIRECTOR', 'DOCENTE'),
    // Sin DOCENTE a propósito: ver el porqué en la declaración de arriba.
    puedeVerCatalogoMaterias: es(rol, 'ADMIN', 'DIRECTOR'),
    puedeVerDocentesDeCurso: es(rol, 'ADMIN', 'DIRECTOR', 'DOCENTE'),
    puedeVerBoletas: es(rol, 'ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR'),
    puedeVerBoletasNoPublicadas: es(rol, 'ADMIN', 'DIRECTOR', 'DOCENTE'),
    puedeVerInasistencia: es(rol, 'ADMIN', 'DIRECTOR', 'DOCENTE', 'RECEPCION'),
    puedeVerJustificantes: es(rol, 'ADMIN', 'DIRECTOR', 'RECEPCION'),
    puedeJustificarAusencia: rol === 'TUTOR',
    puedePublicarBoletas: es(rol, 'ADMIN', 'DIRECTOR'),
    puedeProyectarPasos: es(rol, 'ADMIN', 'DIRECTOR', 'OPERADOR'),
    puedeVerResumenJornada: es(rol, 'ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION'),
    puedeConfigurarJornada: es(rol, 'ADMIN', 'DIRECTOR'),
    puedeVerColaAvisos: es(rol, 'ADMIN', 'DIRECTOR'),
    puedeVerReglas: es(rol, 'ADMIN', 'DIRECTOR', 'OPERADOR'),
    puedeConfigurarReglas: es(rol, 'ADMIN', 'DIRECTOR'),
    puedeAtenderAlertasPuerta: es(rol, 'ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION'),

    puedeCobrar: es(rol, 'ADMIN', 'DIRECTOR'),
    puedeVerCargos: es(rol, 'ADMIN', 'DIRECTOR', 'OPERADOR', 'TUTOR'),
    puedeListarCiclos: es(rol, 'ADMIN', 'DIRECTOR'),
    puedeCondonar: es(rol, 'ADMIN', 'DIRECTOR'),
    puedePagar: es(rol, 'ADMIN', 'DIRECTOR', 'OPERADOR', 'TUTOR'),

    puedeGestionarVisitas: es(rol, 'ADMIN', 'OPERADOR', 'RECEPCION'),

    puedeVerPrivacidad: es(rol, 'ADMIN', 'DIRECTOR', 'TUTOR'),
    puedeResolverArco: es(rol, 'ADMIN', 'DIRECTOR'),
    puedeVerBitacora: es(rol, 'ADMIN'),
    puedeGestionarUsuarios: es(rol, 'ADMIN'),
    puedeHacerOnboarding: es(rol, 'ADMIN', 'DIRECTOR'),
    puedeVerGuiaDeEstilo: es(rol, 'ADMIN'),
  };
}

export function usePermisos(): Permisos {
  const usuario = useUsuario();
  return React.useMemo(() => permisosDe(usuario?.rol), [usuario?.rol]);
}
