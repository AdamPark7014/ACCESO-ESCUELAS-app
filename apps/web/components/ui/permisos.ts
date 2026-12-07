'use client';

import * as React from 'react';
import type { Rol, UsuarioSesion } from '../../lib/api';
import {
  alumnoPagaSuColegiatura,
  alumnoVeSuBoleta,
  alumnoSeInscribeEnLinea,
  banderasDe,
  capacidadesDe,
  dineroDeDireccion,
} from '@escuela/dominio';
import { useUsuario } from '../sesion-guard';
import { segunOfertaLibre } from '../../lib/oferta-libre';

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
  /** GET/PUT alumnos/:id/ficha-medica → ADMIN, DIRECTOR, DOCENTE (recortada), TUTOR. */
  puedeVerFichaMedica: boolean;
  /** GET incidencias → ADMIN, DIRECTOR, DOCENTE (las suyas), TUTOR (las avisadas). */
  puedeVerIncidencias: boolean;
  /** POST incidencias → ADMIN, DIRECTOR (y prefectura), DOCENTE. */
  puedeReportarIncidencias: boolean;
  /** Cerrar una incidencia de disciplina → ADMIN, DIRECTOR, prefectura. Orientación no. */
  puedeCerrarIncidenciasDisciplinarias: boolean;
  /** GET horario → todos los del aula (cada quien sus grupos). */
  puedeVerHorario: boolean;
  /** POST/DELETE horario → dirección y control escolar. */
  puedeEditarHorario: boolean;
  /** PUT cursos/:id/pase/:fecha → quien da la materia, o dirección. */
  puedePasarListaClase: boolean;
  /** GET /plataforma/conexion y /reenrolamiento-pendiente → ADMIN, DIRECTOR, OPERADOR (sin recepción). */
  puedeVerSaludLectores: boolean;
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
  /** El correo de los tutores → administración, dirección, recepción, control escolar, orientación y caja (no prefectura). */
  puedeVerCorreoDeTutores: boolean;
  /** El teléfono de los tutores → los mismos y prefectura (para llamar). */
  puedeVerTelefonoDeTutores: boolean;
  /** Si el menor consintió, si su rostro está enrolado, si toca re-enrolar → ni caja ni prefectura. */
  puedeVerEstadoBiometrico: boolean;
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
  /** Aprobar o rechazar un justificante → solo prefectura y control escolar. */
  puedeAprobarJustificantes: boolean;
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
  /** Carreras de universidad y el programa de cada grupo. */
  puedeGestionarProgramas: boolean;
  /** Bloque 5 (universidad): oferta por periodo, su aprobación y publicación, citas, bloqueos e inscripción en línea. */
  puedeGestionarOferta: boolean;
  puedeAprobarOferta: boolean;
  puedePublicarOferta: boolean;
  puedeGestionarCitas: boolean;
  puedeGestionarBloqueos: boolean;
  /** El plantel tiene universidad (nivel de oferta libre). Solo lo fija `usePermisos` desde la sesión. */
  ofertaLibre?: boolean;
  /** Solo el alumno universitario (`alumnoSeInscribeEnLinea`): en K-12 lo inscribe su grupo. */
  puedeInscribirseEnLinea: boolean;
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
  /** Colegiaturas: conceptos, cargos, becas, recargos y cuentas de cobro. */
  puedeAdministrarColegiaturas: boolean;
  /** Colegiaturas: estado de cuenta y cobro en ventanilla (incluye CAJA). */
  puedeCobrarColegiaturas: boolean;
  /** Anular un cobro de ventanilla: solo administración (Adam, 05-12-2026). */
  puedeAnularCobros: boolean;
  /** Pagar colegiaturas en línea: la familia o el alumno universitario. */
  puedePagarColegiaturas: boolean;

  // ── Visitas ──────────────────────────────────────────────────────────
  /** VisitasController → ADMIN, OPERADOR, RECEPCION. OJO: DIRECTOR no está. */
  puedeGestionarVisitas: boolean;

  // ── Comunicación (decisión de Adam, 05-12-2026 19:59 UTC) ─────────────
  /** POST comunicados → ADMIN, DIRECTOR (su nivel o carrera) y rectoría, DOCENTE (sus grupos). */
  puedeEnviarComunicados: boolean;
  /** GET comunicados → las familias y los alumnos con cuenta. */
  puedeVerComunicados: boolean;
  /** Mensajes directos, lado del maestro → DOCENTE. */
  puedeMensajearFamilias: boolean;
  /** Mensajes directos, lado de la familia → TUTOR. */
  puedeMensajearDocentes: boolean;
  /** Abrir una conversación reportada → DIRECTOR y rectoría; cada apertura queda en la bitácora. */
  puedeRevisarConversacionReportada: boolean;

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
  /** Consola central de la plataforma: todas las escuelas. Solo SUPER_ADMIN. */
  puedeOperarPlataforma: boolean;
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
  PREFECTO: 'Prefectura',
  ORIENTADOR: 'Orientación',
  CONTROL_ESCOLAR: 'Control escolar',
  CAJA: 'Caja',
  RECTOR: 'Rectoría',
  DIRECTOR_ACADEMICO: 'Dirección académica',
};

/** La etiqueta, tolerando un rol que aún no se conoce. */
export const rolLegible = (rol: Rol | undefined): string => (rol ? (ETIQUETA_ROL[rol] ?? rol) : '');

/**
 * Versión pura, sin hook. La usan la navegación, la guía de estilo y
 * cualquier cosa que necesite calcular permisos de un rol que no es el propio.
 */
export function permisosDe(rol: Rol | undefined): Permisos {
  // Una sola matriz: la del paquete compartido (`@escuela/dominio/acceso`), que
  // es la que sirve el endpoint de navegación y la que aplica `RolesGuard`
  // (incluye los papeles que actúan como otro rol dentro de su ámbito).
  return { rol, ...banderasDe(rol), ...capacidadesDe(rol) };
}

/**
 * Lo que el nivel del alumno le quita a la matriz. Versión pura de lo que hace `usePermisos`, para que se
 * pueda probar sin montar React.
 *
 * Solo el alumno universitario paga lo suyo (en K-12 paga la familia): al de prepa ni siquiera se le enseña
 * «Colegiaturas» en el menú (la API le daba 403, 04-12-2026). La boleta propia la ve el alumno **de todos los
 * niveles** (Adam, tarjeta del 05-12-2026 19:59 UTC): «Boletas» vuelve a su menú; lo que cambia por nivel y
 * grado es la versión que se le pinta (`presentacionDeBoleta`). Sin saber su nivel no se le ofrece.
 */
export function permisosDeAlumnoPorNivel(p: Permisos, nivel: string | null | undefined): Permisos {
  if (p.rol !== 'ALUMNO') return p;
  return {
    ...p,
    puedePagarColegiaturas: p.puedePagarColegiaturas && alumnoPagaSuColegiatura(nivel),
    puedeVerBoletas: p.puedeVerBoletas && alumnoVeSuBoleta(nivel),
    puedeInscribirseEnLinea: p.puedeInscribirseEnLinea && alumnoSeInscribeEnLinea(nivel),
  };
}

/**
 * Lo que el alcance de la dirección le quita a la matriz. Una dirección con nivel o carrera ve en Cobranza solo
 * los adeudos de su recorte, en lectura (Adam, 05-12-2026): no cobra, no condona, no emite cargos ni ve
 * Colegiaturas, y la API le niega cada una de esas rutas. Sin asignación tampoco lee cargos. Ningún papel ve un
 * módulo, un botón ni un atajo que luego le contesta 403. Sin dato de alcance (otro papel) no cambia nada.
 */
export function permisosDeDireccionPorAlcance(p: Permisos, alcance: UsuarioSesion['direccionAlcance']): Permisos {
  return dineroDeDireccion(p, p.rol, alcance);
}

export function usePermisos(): Permisos {
  const usuario = useUsuario();
  // `ofertaLibre` llega en GET /auth/yo (bloque 5); el tipo de sesión de lib/api.ts aún no lo nombra.
  const ofertaLibre = (usuario as (UsuarioSesion & { ofertaLibre?: boolean }) | null | undefined)?.ofertaLibre;
  return React.useMemo(
    () =>
      segunOfertaLibre(
        permisosDeDireccionPorAlcance(
          permisosDeAlumnoPorNivel(permisosDe(usuario?.rol), usuario?.nivelAlumno),
          usuario?.direccionAlcance,
        ),
        ofertaLibre,
      ),
    [usuario?.rol, usuario?.nivelAlumno, usuario?.direccionAlcance, ofertaLibre],
  );
}
