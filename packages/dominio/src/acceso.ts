/**
 * La política de acceso del producto, en **un solo sitio**.
 *
 * ── Por qué existe este archivo ──
 *
 * En NEXARA la misma política está escrita cuatro veces —web en TypeScript,
 * API, Android en Kotlin, iOS en Swift—: unas 1 170 líneas copiadas a mano y
 * nada que las sincronice. La factura llegó dos veces en producción: un rol
 * entero se quedó **sin ningún panel** (pantalla muerta, sin más salida que
 * cerrar sesión), y el grupo más numeroso de empleados perdió media aplicación
 * teniendo el permiso, porque una normalización de rutas se quedó corta en uno
 * de los cuatro sitios. Su propia auditoría lo resume: «el problema no es que
 * la lista esté mal escrita: es que existe en Kotlin».
 *
 * Aquí vamos a tener web, Android y —cuando haya macOS en CI— iOS. Así que la
 * matriz se escribe una vez, en el paquete que comparten el servidor y la web,
 * y el servidor la sirve **ya resuelta** por `GET /tenants/:id/me/navegacion`.
 * Un cliente no vuelve a saber qué es un rol: recibe capacidades y destinos.
 *
 * ── Qué NO es ──
 *
 * No es la autoridad. La autoridad sigue siendo `RolesGuard` con sus
 * `@Roles(...)` en cada handler de `apps/api`, y ahí se queda. Esto es el
 * espejo que evita ofrecer botones que ya sabemos que van a rebotar con 403.
 * Un espejo mal puesto enseña una puerta que no abre; un guard mal puesto
 * abre una puerta de verdad. No son el mismo problema y no se mezclan.
 *
 * ── Cómo se mantiene ──
 *
 * Las capacidades se nombran por lo que la persona PUEDE HACER, no por la
 * pantalla: `puedeCobrar` sobrevive a que Cobranza se llame otra cosa. Cada
 * entrada lleva el endpoint del que sale. Si cambias un `@Roles` en la API,
 * se cambia aquí, y `acceso.spec.ts` avisa si la web se queda atrás.
 */

import type { RolUsuario } from './enums';
import { NIVELES_ESCOLARES } from './enums';

/* ══════════════════════════════════════════════════════════════════════════
   CAPACIDADES
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * El catálogo cerrado. El orden es el de la matriz de abajo y el de la
 * respuesta; sirve para leerlas juntas, nada más.
 */
export const CAPACIDADES = [
  // Acceso físico
  'puedeAbrirPuertas',
  'puedeVerAcceso',
  'puedeVerSaludLectores',
  'puedeVerEventos',
  'puedeConfigurarPuertas',
  'puedeOperarCaseta',
  // Escuela
  'puedeVerAlumnos',
  'puedeVerExpediente',
  'puedeVerFichaMedica',
  'puedeVerIncidencias',
  'puedeReportarIncidencias',
  'puedeCerrarIncidenciasDisciplinarias',
  'puedeVerHorario',
  'puedeEditarHorario',
  'puedePasarListaClase',
  'puedeGestionarAlumnos',
  'puedeVerFamilias',
  'puedeVerCorreoDeTutores',
  'puedeVerTelefonoDeTutores',
  'puedeVerEstadoBiometrico',
  'puedeGestionarFamilias',
  'puedeDarAccesoAlPortal',
  'puedeBorrarTutor',
  'puedeVerAsistencia',
  'puedeVerAula',
  'puedeDarClase',
  'puedeCrearCursos',
  'puedeCapturarCalificaciones',
  'puedeVerCatalogoMaterias',
  'puedeVerDocentesDeCurso',
  'puedeVerBoletas',
  'puedeVerBoletasNoPublicadas',
  'puedeVerInasistencia',
  'puedeVerJustificantes',
  'puedeJustificarAusencia',
  'puedeAprobarJustificantes',
  'puedePublicarBoletas',
  'puedeProyectarPasos',
  'puedeVerResumenJornada',
  'puedeConfigurarJornada',
  'puedeVerColaAvisos',
  'puedeGestionarProgramas',
  // Universidad (bloque 5): oferta por periodo, citas, bloqueos e inscripción en línea
  'puedeGestionarOferta',
  'puedeAprobarOferta',
  'puedePublicarOferta',
  'puedeGestionarCitas',
  'puedeGestionarBloqueos',
  'puedeInscribirseEnLinea',
  // Orquestación de acceso (ADR-0011)
  'puedeVerReglas',
  'puedeConfigurarReglas',
  'puedeAtenderAlertasPuerta',
  // Dinero
  'puedeCobrar',
  'puedeVerCargos',
  'puedeListarCiclos',
  'puedeCondonar',
  'puedePagar',
  'puedeAdministrarColegiaturas',
  'puedeCobrarColegiaturas',
  'puedeAnularCobros',
  'puedePagarColegiaturas',
  // Visitas
  'puedeGestionarVisitas',
  // Comunicación (decisión de Adam, 05-12-2026 19:59 UTC)
  'puedeEnviarComunicados',
  'puedeVerComunicados',
  'puedeMensajearFamilias',
  'puedeMensajearDocentes',
  'puedeRevisarConversacionReportada',
  // Privacidad y gobierno
  'puedeVerPrivacidad',
  'puedeResolverArco',
  'puedeVerBitacora',
  'puedeGestionarUsuarios',
  'puedeHacerOnboarding',
  'puedeVerGuiaDeEstilo',
  'puedeOperarPlataforma',
] as const;

export type Capacidad = (typeof CAPACIDADES)[number];

/**
 * Todas las capacidades con su sí o su no, siempre las mismas claves.
 *
 * Va como objeto completo y no como lista de las concedidas a propósito: si
 * mañana alguien borra una capacidad de la matriz, un cliente que pregunta
 * `capacidades.puedeCobrar` recibe `undefined` —falsy, botón escondido, nadie
 * se entera— mientras que la prueba de contrato, que compara los juegos de
 * claves, falla en CI. Un `false` explícito es información; una clave ausente
 * es un silencio.
 */
export type Capacidades = Record<Capacidad, boolean>;

/**
 * Qué roles tienen cada capacidad. Es el espejo de los `@Roles(...)`.
 *
 * `SUPER_ADMIN` **no se escribe**: `RolesGuard` lo deja pasar por todos los
 * handlers (`roles.guard.ts`), así que se concede aquí por comodín. La única
 * excepción está en `CAPACIDADES_SIN_COMODIN_SUPER_ADMIN`, abajo.
 */
export const MATRIZ_CAPACIDADES: Readonly<Record<Capacidad, readonly RolUsuario[]>> = Object.freeze(
  {
    // ── Acceso físico ──────────────────────────────────────────────────
    /** POST /accesos/abrir → accesos.controller.ts */
    puedeAbrirPuertas: ['ADMIN', 'DIRECTOR', 'OPERADOR'],
    /** GET /plataforma/sitios → DOCENTE fuera: el inventario es del plantel. */
    puedeVerAcceso: ['ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION'],
    /** Conexión con la plataforma de lectores y rostros por reenrolar (no recepción). */
    puedeVerSaludLectores: ['ADMIN', 'DIRECTOR', 'OPERADOR'],
    /** GET /accesos/eventos → los mismos que sitios; sin DOCENTE (PII plantel). */
    puedeVerEventos: ['ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION'],
    /** PATCH /plataforma/puertas/:id y espejar niveles. */
    puedeConfigurarPuertas: ['ADMIN', 'DIRECTOR'],
    /** La pantalla de caseta: quien está físicamente en la entrada. */
    puedeOperarCaseta: ['ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION'],

    // ── Escuela ────────────────────────────────────────────────────────
    /** GET /tenants/:id/alumnos → escuela.controller.ts (clase). */
    /**
     * Operación es la caseta: abre puertas, ve eventos y video, nada más (Adam, 04-12-2026).
     * No ve el padrón, ni familias, ni deuda.
     */
    puedeVerAlumnos: ['ADMIN', 'DIRECTOR', 'DOCENTE'],
    /**
     * Abrir el expediente de un alumno, `/alumnos/:alumnoId`.
     *
     * `ExpedienteController` lleva `@Roles('ADMIN','DIRECTOR','DOCENTE',
     * 'TUTOR','SUPER_ADMIN')`, y **no coincide con `puedeVerAlumnos` por los
     * dos extremos**: sí al TUTOR —ve el de sus hijos, y ese expediente es el
     * único sitio del producto escrito para él— y no a OPERADOR, que abre
     * puertas y no lee notas, deuda ni teléfonos de las familias.
     *
     * Enlazar el expediente con `puedeVerAlumnos` lo ofrecería a quien recibe
     * 403 y se lo negaría a quien la pantalla atiende. Es exactamente el
     * defecto que este archivo viene a evitar, y por eso son dos capacidades.
     *
     * **No es un destino de menú**: `/alumnos/:alumnoId` cuelga de un alumno
     * concreto, no de una entrada del navegador. Viaja como capacidad para que
     * el teléfono sepa si puede pintar el enlace desde la tarjeta del hijo o
     * desde la lista de una clase.
     */
    puedeVerExpediente: ['ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR'],
    /** Ficha médica y de emergencia (ficha-medica.controller.ts). Docente: recortada; edita familia o dirección con DATOS_SALUD. */
    puedeVerFichaMedica: ['ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR'],
    /** Conducta e incidencias (incidencias.controller.ts). Docente: las suyas; tutor: las avisadas de sus hijos. */
    puedeVerIncidencias: ['ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR'],
    /**
     * Levantar un reporte y darle seguimiento a los propios. Prefectura entra como DIRECTOR por su
     * ámbito «disciplina»; **orientación** también, por «orientacion» (Adam, 05-12-2026, c: abre y
     * sigue sus propios casos). Lo que orientación puede hacer con un caso lo decide el servicio por
     * tipo y autor: ver `puedeCerrarIncidenciasDisciplinarias`.
     */
    puedeReportarIncidencias: ['ADMIN', 'DIRECTOR', 'DOCENTE'],
    /**
     * Cerrar una incidencia de **disciplina** (conducta, acoso, daño material): prefectura y
     * dirección. Orientación NO (Adam, 05-12-2026, c); sí puede cerrar los casos de orientación
     * que ella misma abrió (académica, salud, otra). Por eso aquí falta el ámbito «orientacion».
     */
    puedeCerrarIncidenciasDisciplinarias: ['ADMIN', 'DIRECTOR'],
    /** Horario semanal (horario.controller.ts): cada quien el de sus grupos. */
    puedeVerHorario: ['ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'ALUMNO'],
    /** Armar el horario: dirección y control escolar / dirección académica por su ámbito. */
    puedeEditarHorario: ['ADMIN', 'DIRECTOR'],
    /** Pase de lista por clase: quien da la materia, o dirección. */
    puedePasarListaClase: ['ADMIN', 'DIRECTOR', 'DOCENTE'],
    puedeGestionarAlumnos: ['ADMIN', 'DIRECTOR'],
    /** FamiliasController (clase). */
    puedeVerFamilias: ['ADMIN', 'DIRECTOR', 'RECEPCION'],
    /**
     * El correo de los tutores (decisión de Adam, 05-12-2026, b): administración, dirección,
     * recepción y los papeles que atienden familias (control escolar, orientación, **caja**).
     * Prefectura NO: ve el teléfono para llamar, no el correo.
     */
    puedeVerCorreoDeTutores: ['ADMIN', 'DIRECTOR', 'RECEPCION'],
    /**
     * El teléfono de los tutores: los mismos que el correo más **prefectura**, que necesita
     * llamar al adulto cuando un alumno falta o hay un reporte (Adam, 05-12-2026, b).
     */
    puedeVerTelefonoDeTutores: ['ADMIN', 'DIRECTOR', 'RECEPCION'],
    /**
     * El estado del rostro y de la autorización biométrica del menor: si consintió, si está
     * enrolado, si toca re-enrolar. **Ni caja ni prefectura lo ven** (Adam, 05-12-2026, b):
     * ninguna de las dos lo necesita para cobrar ni para disciplina. Por eso aquí NO está el
     * ámbito `acceso` (prefectura entra como operación) ni `caja` ni `disciplina`.
     */
    puedeVerEstadoBiometrico: ['ADMIN', 'DIRECTOR', 'DOCENTE', 'OPERADOR', 'RECEPCION'],
    /**
     * Crear y corregir familias, tutores y vínculos.
     *
     * **Ver no es gestionar.** Antes la pantalla no los distinguía: un DOCENTE
     * y una RECEPCION entraban a Familias y veían los botones de alta, que el
     * servidor les contestaba con 403.
     */
    puedeGestionarFamilias: ['ADMIN', 'DIRECTOR'],
    /** `POST familias/:id/tutores` ya abre cuenta de portal. */
    puedeDarAccesoAlPortal: ['ADMIN', 'DIRECTOR'],
    /**
     * Borrar un expediente no se deshace, corregirlo sí: solo administración y
     * dirección. (Operación ya no toca familias desde el 04-12-2026.)
     */
    puedeBorrarTutor: ['ADMIN', 'DIRECTOR'],
    /** GET asistencia → todos menos RECEPCION. */
    puedeVerAsistencia: ['ADMIN', 'DIRECTOR', 'DOCENTE', 'OPERADOR', 'TUTOR'],
    /** AulaController (clase). Ni OPERADOR ni RECEPCION. */
    puedeVerAula: ['ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'ALUMNO'],
    /** Enseñar: tareas, materiales, rúbricas, calendario por curso. */
    puedeDarClase: ['ADMIN', 'DIRECTOR', 'DOCENTE'],
    /** POST /cursos. El docente opera cursos ya dados de alta. */
    puedeCrearCursos: ['ADMIN', 'DIRECTOR'],
    /** GET/POST calificaciones. OPERADOR fuera: PII académico. */
    puedeCapturarCalificaciones: ['ADMIN', 'DIRECTOR', 'DOCENTE'],
    /**
     * Abrir «Puesta en marcha» (`/academico`). **ADMIN y DIRECTOR.**
     *
     * Es la única entrada de esta matriz **más estrecha** que el `@Roles` de
     * la que sale, y es a propósito. `GET /materias` sí admite al DOCENTE
     * (`materias.controller.ts:21`), pero esta capacidad no gobierna esa
     * lectura: gobierna la pantalla entera, y esa pantalla al docente **le
     * miente**. El diagnóstico que enseña se alimenta además de `GET /cursos`
     * —que el servidor le recorta a los suyos: leía «tu colegio tiene 3
     * cursos» sobre un plantel de 39— y de dos vistas previas de migración
     * que son ADMIN/DIRECTOR y le devolvían 403, dejándole tres tarjetas en
     * gris. Un diagnóstico falso es peor que no tenerlo: el maestro no puede
     * arreglar nada de ahí —las altas son de dirección— y se lleva una idea
     * equivocada del estado del colegio.
     *
     * Si algún día hace falta ofrecerle el catálogo de materias a secas,
     * **eso es otra capacidad**, no ensanchar ésta.
     */
    puedeVerCatalogoMaterias: ['ADMIN', 'DIRECTOR'],
    /** GET /cursos/:cursoId/docentes. */
    puedeVerDocentesDeCurso: ['ADMIN', 'DIRECTOR', 'DOCENTE'],
    /**
     * GET boletas / calificaciones. OPERADOR fuera. El ALUMNO ve **solo las suyas y publicadas**, en todos los
     * niveles (`alumnoVeSuBoleta`, decisión del 05-12-2026): la versión que le toca por nivel y grado es
     * `presentacionDeBoleta`.
     */
    puedeVerBoletas: ['ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'ALUMNO'],
    /** Borradores sin publicar: la familia solo ve publicadas. */
    puedeVerBoletasNoPublicadas: ['ADMIN', 'DIRECTOR', 'DOCENTE'],
    /** GET inasistencia/resumen (el DOCENTE, acotado en el servicio). */
    puedeVerInasistencia: ['ADMIN', 'DIRECTOR', 'DOCENTE', 'RECEPCION'],
    /**
     * La ventanilla de justificantes. El TUTOR usa el portal de familia. Control escolar entra desde
     * el 05-12-2026 (e): aprueba o rechaza lo que llega.
     */
    puedeVerJustificantes: ['ADMIN', 'DIRECTOR', 'RECEPCION'],
    /**
     * Aprobar o rechazar un justificante (Adam, 05-12-2026, e): **solo prefectura y control escolar**.
     * Un justificante vale cuando uno de los dos lo aprueba; administración y dirección no (por eso la
     * lista nombra los dos papeles y no el rol «dirección», que ellos usan como «como»).
     */
    puedeAprobarJustificantes: ['PREFECTO', 'CONTROL_ESCOLAR'],
    /**
     * Registrar o quitar un justificante desde el portal de familia.
     *
     * Es la única entrada sin comodín de SUPER_ADMIN: exige `tutorId`, y un
     * superadministrador no tiene expediente de familia. Ver abajo.
     */
    puedeJustificarAusencia: ['TUTOR'],
    /** POST ciclos/:id/boletas/publicar. */
    puedePublicarBoletas: ['ADMIN', 'DIRECTOR'],
    /**
     * POST /asistencia/proyectar.
     *
     * Ojo: NO coincide con `puedeVerAsistencia`, que sí incluye al TUTOR. Ver
     * es de la familia, proyectar es del plantel.
     */
    puedeProyectarPasos: ['ADMIN', 'DIRECTOR', 'OPERADOR'],
    /** GET /jornada/resumen → caseta y dirección; DOCENTE fuera. */
    puedeVerResumenJornada: ['ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION'],
    /** PATCH jornada / reclasificar. */
    puedeConfigurarJornada: ['ADMIN', 'DIRECTOR'],
    /** GET/POST …/avisos/cola. */
    puedeVerColaAvisos: ['ADMIN', 'DIRECTOR'],
    /** Carreras de universidad y a qué programa va cada grupo (programas.controller.ts). */
    puedeGestionarProgramas: ['ADMIN', 'DIRECTOR'],
    /** Periodos lectivos y secciones propuestas del periodo (oferta.controller.ts). Dirección académica y control escolar. */
    puedeGestionarOferta: ['ADMIN', 'DIRECTOR'],
    /** PROPUESTA → APROBADA: lo decide la parte académica (dirección académica actúa como DIRECTOR en `academico`). */
    puedeAprobarOferta: ['ADMIN', 'DIRECTOR'],
    /** APROBADA → PUBLICADA y cierre de secciones bajo el mínimo: control escolar. */
    puedePublicarOferta: ['ADMIN', 'DIRECTOR'],
    /** Citas de inscripción en lote o una por una (citas.controller.ts). */
    puedeGestionarCitas: ['ADMIN', 'DIRECTOR'],
    /** Bloqueos de inscripción: poner, liberar y sincronizar los de adeudo (control escolar; caja cobra y el de adeudo se quita solo). */
    puedeGestionarBloqueos: ['ADMIN', 'DIRECTOR'],
    /**
     * El universitario arma su horario en línea (mi-inscripcion.controller.ts). La web y las apps además lo
     * limitan por nivel con `alumnoSeInscribeEnLinea`: en K-12 la regla de grupo fijo inscribe sola.
     */
    puedeInscribirseEnLinea: ['ALUMNO'],
    /** GET /reglas-acceso, simular. La caseta ve por qué salta una alerta. */
    puedeVerReglas: ['ADMIN', 'DIRECTOR', 'OPERADOR'],
    /** POST/PATCH/DELETE /reglas-acceso. Decisión de dirección, auditada. */
    puedeConfigurarReglas: ['ADMIN', 'DIRECTOR'],
    /** GET/PATCH /alertas-acceso. Quien está en la puerta y quien responde por ella. */
    puedeAtenderAlertasPuerta: ['ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION'],

    // ── Dinero ─────────────────────────────────────────────────────────
    /** GET cobranza/resumen. El DOCENTE recibe 403 aquí. */
    puedeCobrar: ['ADMIN', 'DIRECTOR'],
    /** GET cobranza/cargos (el tutor solo los suyos). */
    puedeVerCargos: ['ADMIN', 'DIRECTOR', 'TUTOR'],
    /** GET /ciclos: emitir cargos, publicar boletas. */
    puedeListarCiclos: ['ADMIN', 'DIRECTOR', 'DOCENTE'],
    /** POST cargos/:id/condonar. Exige motivo escrito. */
    puedeCondonar: ['ADMIN', 'DIRECTOR'],
    /** POST cargos/:id/checkout. */
    puedePagar: ['ADMIN', 'DIRECTOR', 'TUTOR'],
    /** Colegiaturas: conceptos, cargos, becas, recargos, cuentas de cobro (colegiaturas.controller.ts). */
    puedeAdministrarColegiaturas: ['ADMIN', 'DIRECTOR'],
    /** Colegiaturas: estado de cuenta y cobro en ventanilla (`POST colegiaturas/caja`). */
    puedeCobrarColegiaturas: ['ADMIN', 'DIRECTOR'],
    /**
     * `POST colegiaturas/pagos/:id/anular`: anular un cobro de ventanilla. **Solo administración** (Adam,
     * 05-12-2026): la caja, dirección y rectoría no lo anulan; ven el historial y piden la anulación.
     * Tampoco el soporte de la plataforma (`SUPER_ADMIN`, incluida una sesión abierta desde la consola):
     * está en `CAPACIDADES_SIN_COMODIN_SUPER_ADMIN`, abajo.
     */
    puedeAnularCobros: ['ADMIN'],
    /** `POST colegiaturas/pagar`: la familia, o el alumno universitario lo suyo. */
    puedePagarColegiaturas: ['TUTOR', 'ALUMNO'],

    // ── Visitas ────────────────────────────────────────────────────────
    /** VisitasController. OJO: DIRECTOR no está, y no es una errata. */
    puedeGestionarVisitas: ['ADMIN', 'OPERADOR', 'RECEPCION'],

    // ── Comunicación ───────────────────────────────────────────────────
    /**
     * `POST comunicados`: administración y rectoría a todo el plantel, cada dirección a su nivel o carrera y cada
     * maestro a los grupos y cursos que atiende (`puedeMandarComunicadoA`, en `comunicados.ts`). Caja, prefectura y
     * recepción no mandan; los demás papeles tampoco (ante la duda, no): su ámbito no es `comunicacion`.
     */
    puedeEnviarComunicados: ['ADMIN', 'DIRECTOR', 'DOCENTE'],
    /** `GET comunicados`: lo que reciben las familias y los alumnos con cuenta. Quien manda ve sus enviados con la capacidad de arriba. */
    puedeVerComunicados: ['TUTOR', 'ALUMNO'],
    /** Mensajes directos, lado del maestro: solo con las familias de sus alumnos. */
    puedeMensajearFamilias: ['DOCENTE'],
    /** Mensajes directos, lado de la familia: solo con los maestros de sus hijos. */
    puedeMensajearDocentes: ['TUTOR'],
    /**
     * Abrir una conversación reportada: administración (todo el plantel; decisión de Adam, 06-12-2026), la dirección
     * (con su recorte) y la rectoría. Cada apertura queda en la bitácora, igual para los tres.
     */
    puedeRevisarConversacionReportada: ['ADMIN', 'DIRECTOR'],

    // ── Privacidad y gobierno ──────────────────────────────────────────
    /** La pantalla de ARCO: GET privacidad/arco. */
    puedeVerPrivacidad: ['ADMIN', 'DIRECTOR', 'TUTOR'],
    /** Resolver / ejecutar una solicitud ARCO. */
    puedeResolverArco: ['ADMIN', 'DIRECTOR'],
    /** BitacoraController → @Roles('ADMIN'). */
    puedeVerBitacora: ['ADMIN'],
    /** UsuariosController → @Roles('ADMIN'). */
    puedeGestionarUsuarios: ['ADMIN'],
    /** Onboarding y sincronización inicial. */
    puedeHacerOnboarding: ['ADMIN', 'DIRECTOR'],
    /**
     * La guía de estilo (componentes y estados de error de muestra). Es
     * herramienta de quien construye la plataforma, no de la escuela: en el menú
     * de administración enseñaba «No tienes permiso para esto» de ejemplo y
     * parecía un error real (Adam, 04-12-2026). Solo SUPER_ADMIN, por comodín.
     */
    puedeVerGuiaDeEstilo: [],
    /** Consola central de la plataforma (`/consola`): solo SUPER_ADMIN, por comodín. */
    puedeOperarPlataforma: [],
  },
);

/* ══════════════════════════════════════════════════════════════════════════
   ÁMBITOS Y PAPELES QUE ACTÚAN COMO OTRO
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * La parte del colegio a la que pertenece una ruta. Cada controlador (o
 * handler) declara la suya con `@Ambito(...)` en la API.
 */
export const AMBITOS = [
  'academico',
  'control-escolar',
  'disciplina',
  'orientacion',
  'caja',
  'dinero',
  'acceso',
  'visitas',
  'familia',
  'gobierno',
  // Comunicados, mensajes directos y su revisión (05-12-2026): ningún papel «como» otro lo cubre, salvo rectoría (`'*'`).
  'comunicacion',
] as const;
export type Ambito = (typeof AMBITOS)[number];

/**
 * Los papeles nuevos (prefectura, orientación, control escolar, caja,
 * rectoría, dirección académica) no tienen su propia lista en cada `@Roles`:
 * **actúan como** un rol existente, pero solo dentro de ciertos ámbitos. Así
 * una prefecta pasa por las rutas de disciplina como dirección y por la
 * puerta como operación, y nada más. `RolesGuard` aplica esta misma tabla y,
 * cuando deja pasar por equivalencia, el servicio ve el rol «como» (y el
 * real queda en `rolReal`).
 *
 * Una ruta sin ámbito no admite equivalencias: falla cerrado.
 */
export const EQUIVALENCIAS: Readonly<
  Partial<Record<RolUsuario, ReadonlyArray<{ como: RolUsuario; ambitos: readonly Ambito[] | '*' }>>>
> = Object.freeze({
  RECTOR: [{ como: 'DIRECTOR', ambitos: '*' }],
  DIRECTOR_ACADEMICO: [
    { como: 'DIRECTOR', ambitos: ['academico', 'control-escolar', 'disciplina', 'orientacion'] },
  ],
  CONTROL_ESCOLAR: [{ como: 'DIRECTOR', ambitos: ['control-escolar'] }],
  // El de menor privilegio primero: gana la primera que cubre la ruta.
  PREFECTO: [
    { como: 'OPERADOR', ambitos: ['acceso'] },
    { como: 'DIRECTOR', ambitos: ['disciplina'] },
  ],
  ORIENTADOR: [{ como: 'DIRECTOR', ambitos: ['orientacion'] }],
  CAJA: [{ como: 'DIRECTOR', ambitos: ['caja'] }],
});

/**
 * Con qué rol entra `rol` a una ruta que admite `permitidos` y pertenece a
 * `ambitos`. Devuelve el propio rol si está en la lista, el rol «como» si una
 * equivalencia lo cubre, o `null`.
 */
export function rolEfectivo(
  rol: RolUsuario,
  permitidos: readonly RolUsuario[],
  ambitos: readonly Ambito[] | undefined,
): RolUsuario | null {
  if (permitidos.includes(rol)) return rol;
  if (!ambitos?.length) return null;
  for (const e of EQUIVALENCIAS[rol] ?? []) {
    if (!permitidos.includes(e.como)) continue;
    if (e.ambitos === '*' || ambitos.some((a) => (e.ambitos as readonly Ambito[]).includes(a))) {
      return e.como;
    }
  }
  return null;
}

/**
 * En qué ámbitos se ejerce cada capacidad. La API usa estas mismas listas en
 * sus `@Ambito(...)`, así que el espejo y la autoridad no se separan.
 */
export const AMBITO_DE_CAPACIDAD: Readonly<Record<Capacidad, readonly Ambito[]>> = Object.freeze({
  puedeAbrirPuertas: ['acceso'],
  puedeVerAcceso: ['acceso'],
  puedeVerSaludLectores: ['acceso'],
  puedeVerEventos: ['acceso'],
  puedeConfigurarPuertas: ['acceso'],
  puedeOperarCaseta: ['acceso'],
  puedeVerAlumnos: ['control-escolar', 'academico', 'disciplina', 'orientacion', 'caja'],
  puedeVerExpediente: ['control-escolar', 'academico', 'disciplina', 'orientacion'],
  puedeVerFichaMedica: ['control-escolar', 'academico', 'disciplina', 'orientacion'],
  puedeVerIncidencias: ['disciplina', 'orientacion'],
  puedeReportarIncidencias: ['disciplina', 'orientacion'],
  puedeCerrarIncidenciasDisciplinarias: ['disciplina'],
  puedeVerHorario: ['academico', 'control-escolar', 'disciplina', 'orientacion'],
  puedeEditarHorario: ['academico', 'control-escolar'],
  puedePasarListaClase: ['academico'],
  puedeGestionarAlumnos: ['control-escolar'],
  puedeVerFamilias: ['control-escolar', 'orientacion', 'caja'],
  puedeVerCorreoDeTutores: ['control-escolar', 'orientacion', 'caja'],
  puedeVerTelefonoDeTutores: ['control-escolar', 'orientacion', 'caja', 'disciplina'],
  puedeVerEstadoBiometrico: ['control-escolar', 'academico', 'orientacion'],
  puedeGestionarFamilias: ['control-escolar'],
  puedeDarAccesoAlPortal: ['control-escolar'],
  puedeBorrarTutor: ['gobierno'],
  puedeVerAsistencia: ['disciplina', 'academico', 'orientacion', 'control-escolar'],
  puedeVerAula: ['academico'],
  puedeDarClase: ['academico'],
  puedeCrearCursos: ['academico'],
  puedeCapturarCalificaciones: ['academico'],
  puedeVerCatalogoMaterias: ['academico'],
  puedeVerDocentesDeCurso: ['academico'],
  puedeVerBoletas: ['academico', 'control-escolar', 'orientacion'],
  puedeVerBoletasNoPublicadas: ['academico', 'control-escolar', 'orientacion'],
  puedeVerInasistencia: ['disciplina', 'orientacion', 'academico'],
  puedeVerJustificantes: ['disciplina', 'orientacion', 'control-escolar'],
  puedeAprobarJustificantes: ['disciplina', 'control-escolar'],
  puedeJustificarAusencia: ['familia'],
  puedePublicarBoletas: ['control-escolar'],
  puedeProyectarPasos: ['acceso'],
  puedeVerResumenJornada: ['acceso', 'disciplina'],
  puedeConfigurarJornada: ['gobierno'],
  puedeVerColaAvisos: ['gobierno'],
  puedeGestionarProgramas: ['control-escolar', 'academico'],
  puedeGestionarOferta: ['control-escolar', 'academico'],
  puedeAprobarOferta: ['academico'],
  puedePublicarOferta: ['control-escolar'],
  puedeGestionarCitas: ['control-escolar'],
  puedeGestionarBloqueos: ['control-escolar'],
  puedeInscribirseEnLinea: ['familia'],
  puedeVerReglas: ['acceso', 'disciplina'],
  puedeConfigurarReglas: ['gobierno'],
  puedeAtenderAlertasPuerta: ['acceso', 'disciplina'],
  puedeCobrar: ['dinero'],
  puedeVerCargos: ['dinero', 'caja'],
  puedeListarCiclos: ['control-escolar', 'dinero', 'academico'],
  puedeCondonar: ['dinero'],
  puedePagar: ['dinero', 'caja'],
  puedeAdministrarColegiaturas: ['dinero'],
  puedeCobrarColegiaturas: ['dinero', 'caja'],
  // Ningún papel «como» otro entra aquí: las equivalencias (caja, rectoría) apuntan a dirección y esta
  // capacidad es de administración.
  puedeAnularCobros: ['dinero'],
  puedePagarColegiaturas: ['familia'],
  puedeGestionarVisitas: ['visitas'],
  puedeEnviarComunicados: ['comunicacion'],
  puedeVerComunicados: ['familia'],
  puedeMensajearFamilias: ['comunicacion'],
  puedeMensajearDocentes: ['familia'],
  puedeRevisarConversacionReportada: ['comunicacion'],
  puedeVerPrivacidad: ['gobierno'],
  puedeResolverArco: ['gobierno'],
  puedeVerBitacora: ['gobierno'],
  puedeGestionarUsuarios: ['gobierno'],
  puedeHacerOnboarding: ['gobierno'],
  puedeVerGuiaDeEstilo: ['gobierno'],
  puedeOperarPlataforma: ['gobierno'],
});

/**
 * Las capacidades que NO heredan el comodín de `SUPER_ADMIN`.
 *
 * `RolesGuard` deja pasar a SUPER_ADMIN por cualquier handler, así que por
 * defecto aquí también. Pero `puedeJustificarAusencia` mueve el portal de
 * familia, que necesita un `tutorId`: un superadministrador entraría al
 * formulario y el servicio le contestaría que no tiene hijos. Ofrecer ese
 * botón sería enseñar una puerta que no abre, que es justo lo que este
 * archivo viene a evitar.
 *
 * `puedeAnularCobros` es la otra: el dinero del colegio lo responde su propia administración, y si el soporte
 * de la plataforma necesita anular un cobro, se lo pide a ella (coordinación, 05-12-2026, siguiendo la decisión
 * de Adam «solo administración anula»). Aquí no basta con `@Roles('ADMIN')`, porque `RolesGuard` deja pasar a
 * SUPER_ADMIN por cualquier handler: la ruta lleva además `SoloAdministracionGuard` y el servicio lo vuelve a
 * negar (`puedeAnularPorRol`).
 */
export const CAPACIDADES_SIN_COMODIN_SUPER_ADMIN: readonly Capacidad[] = Object.freeze([
  'puedeJustificarAusencia',
  'puedeAnularCobros',
  // El soporte de la plataforma no manda comunicados a las familias ni lee conversaciones del colegio, y no tiene
  // `tutorId` ni `alumnoId` para recibirlos: la API lo niega aunque llame a mano (`SinSoporteGuard`).
  'puedeEnviarComunicados',
  'puedeVerComunicados',
  'puedeMensajearFamilias',
  'puedeMensajearDocentes',
  'puedeRevisarConversacionReportada',
]);

/**
 * Resuelve las capacidades de un rol.
 *
 * Los roles se comparan **por igualdad exacta**. Nunca por `includes` sobre el
 * nombre visible ni por prefijo: en NEXARA un `startsWith` sobre la etiqueta
 * del rol fue el segundo defecto que llegó a producción.
 */
export function capacidadesDe(rol: RolUsuario | undefined): Capacidades {
  const salida = {} as Capacidades;
  for (const capacidad of CAPACIDADES) {
    salida[capacidad] = tiene(rol, capacidad);
  }
  return salida;
}

function tiene(rol: RolUsuario | undefined, capacidad: Capacidad): boolean {
  if (rol === undefined) return false;
  if (rol === 'SUPER_ADMIN' && !CAPACIDADES_SIN_COMODIN_SUPER_ADMIN.includes(capacidad)) {
    return true;
  }
  if (MATRIZ_CAPACIDADES[capacidad].includes(rol)) return true;
  // Papeles que actúan como otro rol dentro de ciertos ámbitos.
  return rolEfectivo(rol, MATRIZ_CAPACIDADES[capacidad], AMBITO_DE_CAPACIDAD[capacidad]) !== null;
}

/* ══════════════════════════════════════════════════════════════════════════
   IDENTIDAD
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * Cómo se llama cada rol en pantalla.
 *
 * Viaja resuelto porque un cliente tonto no tiene por qué traducir enums: la
 * ficha del menú pintaba `ADMIN` y `TUTOR` en mayúsculas de enum, que es el
 * mismo defecto que se quitó de la bitácora. Un rol es una palabra, no una
 * constante.
 */
export const ETIQUETA_ROL: Readonly<Record<RolUsuario, string>> = Object.freeze({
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
});

/** La etiqueta, tolerando un rol que aún no se conoce. */
export const rolLegible = (rol: RolUsuario | undefined): string =>
  rol ? (ETIQUETA_ROL[rol] ?? rol) : '';

/**
 * Las tres banderas de audiencia. No son capacidades —no dicen qué puede
 * hacer nadie— pero deciden a qué mitad del producto pertenece la persona, y
 * eso lo necesitan tanto la respuesta como los predicados de los destinos.
 *
 * `esStaff` mira `undefined` aparte a propósito: sin rol no eres personal del
 * colegio, eres nadie.
 */
export interface BanderasRol {
  esTutor: boolean;
  esStaff: boolean;
  esSuperAdmin: boolean;
}

export function banderasDe(rol: RolUsuario | undefined): BanderasRol {
  return {
    esTutor: rol === 'TUTOR',
    // El alumno tampoco es personal del colegio (CUENTAS-F1).
    esStaff: rol !== undefined && rol !== 'TUTOR' && rol !== 'ALUMNO',
    esSuperAdmin: rol === 'SUPER_ADMIN',
  };
}

/** Quién pregunta. Sale del token, no del cuerpo de la petición. */
export interface QuienNavega {
  id: string;
  email: string;
  nombre?: string | null;
  rol: RolUsuario;
  tenantId?: string | null;
  tutorId?: string | null;
}

/** Quién es, ya masticado: sin enums crudos y sin banderas que deducir. */
export interface IdentidadNavegacion {
  id: string;
  email: string;
  nombre: string | null;
  rol: RolUsuario;
  /** «Docente», no `DOCENTE`. */
  rolEtiqueta: string;
  /** `null` solo para SUPER_ADMIN. */
  tenantId: string | null;
  /** Expediente de familia; `null` si no hay vínculo. */
  tutorId: string | null;
  esTutor: boolean;
  esStaff: boolean;
  esSuperAdmin: boolean;
}

/* ══════════════════════════════════════════════════════════════════════════
   DESTINOS
   ══════════════════════════════════════════════════════════════════════════ */

export const GRUPOS_NAVEGACION = ['principal', 'escuela', 'gobierno'] as const;
export type GrupoNavegacion = (typeof GRUPOS_NAVEGACION)[number];

export const ETIQUETA_GRUPO: Readonly<Record<GrupoNavegacion, string>> = Object.freeze({
  principal: 'Día a día',
  escuela: 'Escuela',
  gobierno: 'Administración',
});

/**
 * Un sitio al que esta persona puede ir.
 *
 * **El icono no viaja.** Viaja la `clave`, y cada cliente pone el suyo: la web
 * un `<SchoolIcon />` de MUI, Android un vector de su carpeta `drawable`.
 * Mandar el nombre de un icono de MUI obligaría a que Kotlin conociera MUI,
 * que es la misma trampa —la política del cliente escrita en otro lenguaje—
 * un piso más abajo.
 *
 * `ruta` es el camino de la web. Un cliente nativo enruta por `clave` y usa
 * `ruta` solo si abre un WebView o comparte un enlace.
 */
export interface DestinoNavegacion {
  /** Identificador estable. No cambia aunque cambien la ruta y la etiqueta. */
  clave: string;
  ruta: string;
  etiqueta: string;
  grupo: GrupoNavegacion;
  /** Peso para elegir los pocos que caben en una barra inferior. */
  prioridad: number;
}

interface ReglaDestino extends DestinoNavegacion {
  /**
   * Qué hace falta para verlo. Recibe las capacidades ya resueltas y las dos
   * banderas de identidad, porque hay destinos que no son una capacidad sino
   * una audiencia (`/familia` es del tutor, `/` es de todos los demás).
   */
  visible: (c: Capacidades, quien: { esTutor: boolean; esAlumno: boolean }) => boolean;
}

/**
 * La lista, en el orden en que se pinta dentro de cada grupo.
 *
 * Es la traducción de `DESTINOS` de `apps/web/components/navegacion.tsx`, y
 * `acceso.spec.ts` ejecuta los predicados `ve:` de aquel archivo contra esta
 * lista para que no se separen sin que CI lo grite.
 */
const DESTINOS: readonly ReglaDestino[] = Object.freeze([
  // ── Día a día ────────────────────────────────────────────────────────
  {
    clave: 'panel',
    ruta: '/',
    etiqueta: 'Panel',
    grupo: 'principal',
    prioridad: 100,
    visible: (_c, q) => !q.esTutor && !q.esAlumno,
  },
  {
    clave: 'mi-familia',
    ruta: '/familia',
    etiqueta: 'Mi familia',
    grupo: 'principal',
    prioridad: 100,
    visible: (_c, q) => q.esTutor,
  },
  {
    // CUENTAS-F1 — la entrada del alumno con cuenta propia.
    clave: 'mi-aula',
    ruta: '/mi-aula',
    etiqueta: 'Mis clases',
    grupo: 'principal',
    prioridad: 100,
    visible: (_c, q) => q.esAlumno,
  },
  {
    // A-03 (05-12-2026): cada tarea calificada y el promedio vivo, por materia. Solo del alumno.
    clave: 'mis-calificaciones',
    ruta: '/mi-aula/calificaciones',
    etiqueta: 'Mis calificaciones',
    grupo: 'principal',
    prioridad: 96,
    visible: (_c, q) => q.esAlumno,
  },
  {
    // Bloque 5 (07-12-2026): el universitario arma su horario del periodo. La web lo quita por nivel.
    clave: 'mi-inscripcion',
    ruta: '/mi-aula/inscripcion',
    etiqueta: 'Inscripción',
    grupo: 'principal',
    prioridad: 95,
    visible: (c, q) => q.esAlumno && c.puedeInscribirseEnLinea,
  },
  {
    // Mensajes directos maestro-familia y comunicados (05-12-2026): lo ve quien manda, quien recibe y quien conversa.
    clave: 'mensajes',
    ruta: '/mensajes',
    etiqueta: 'Mensajes',
    grupo: 'principal',
    prioridad: 94,
    visible: (c) =>
      c.puedeMensajearFamilias || c.puedeMensajearDocentes || c.puedeEnviarComunicados || c.puedeVerComunicados,
  },
  {
    clave: 'mi-jornada',
    ruta: '/docente',
    etiqueta: 'Mi jornada',
    grupo: 'principal',
    prioridad: 98,
    visible: (c) => c.puedeDarClase,
  },
  {
    clave: 'caseta',
    ruta: '/caseta',
    etiqueta: 'Caseta',
    grupo: 'principal',
    prioridad: 95,
    visible: (c) => c.puedeOperarCaseta,
  },
  {
    clave: 'acceso',
    ruta: '/acceso',
    etiqueta: 'Acceso',
    grupo: 'principal',
    prioridad: 90,
    // Es el padrón de rostros: sin `puedeVerAlumnos` (recepción) solo enseñaba «No tienes permiso».
    // Y sin `puedeVerEstadoBiometrico` (prefectura entra como operación) no tiene nada que enseñarle (05-12-2026, b).
    visible: (c) => c.puedeVerAcceso && c.puedeVerAlumnos && c.puedeVerEstadoBiometrico,
  },
  {
    clave: 'asistencia',
    ruta: '/asistencia',
    etiqueta: 'Entradas',
    grupo: 'principal',
    prioridad: 85,
    visible: (c) => c.puedeVerAsistencia,
  },
  {
    clave: 'inasistencia',
    ruta: '/inasistencia',
    etiqueta: 'Inasistencia',
    grupo: 'principal',
    prioridad: 82,
    visible: (c) => c.puedeVerInasistencia,
  },
  {
    clave: 'justificantes',
    ruta: '/justificantes',
    etiqueta: 'Justificantes',
    grupo: 'principal',
    prioridad: 80,
    visible: (c) => c.puedeVerJustificantes,
  },
  {
    clave: 'conducta',
    ruta: '/conducta',
    etiqueta: 'Conducta',
    grupo: 'principal',
    prioridad: 79,
    // La familia ve los reportes de sus hijos en el expediente, no en una bandeja.
    visible: (c, q) => c.puedeVerIncidencias && !q.esTutor,
  },
  {
    clave: 'horario',
    ruta: '/horario',
    etiqueta: 'Horario',
    grupo: 'principal',
    prioridad: 78,
    visible: (c) => c.puedeVerHorario,
  },

  // ── Escuela ──────────────────────────────────────────────────────────
  {
    clave: 'alumnos',
    ruta: '/alumnos',
    etiqueta: 'Alumnos',
    grupo: 'escuela',
    prioridad: 70,
    visible: (c) => c.puedeVerAlumnos,
  },
  {
    clave: 'familias',
    ruta: '/familias',
    etiqueta: 'Familias',
    grupo: 'escuela',
    prioridad: 60,
    visible: (c) => c.puedeVerFamilias,
  },
  {
    clave: 'aula',
    ruta: '/aula',
    etiqueta: 'Aula',
    grupo: 'escuela',
    prioridad: 75,
    visible: (c) => c.puedeVerAula,
  },
  {
    clave: 'calendario',
    ruta: '/calendario',
    etiqueta: 'Calendario',
    grupo: 'escuela',
    prioridad: 50,
    visible: (c) => c.puedeVerAula,
  },
  {
    clave: 'boletas',
    ruta: '/boletas',
    etiqueta: 'Boletas',
    grupo: 'escuela',
    prioridad: 55,
    visible: (c) => c.puedeVerBoletas,
  },
  {
    clave: 'estructura',
    ruta: '/estructura',
    etiqueta: 'Ciclos y grupos',
    grupo: 'escuela',
    prioridad: 16,
    visible: (c) => c.puedeGestionarProgramas,
  },
  {
    // Bloque 5: periodos lectivos y secciones del periodo, de la propuesta a la publicación.
    clave: 'oferta',
    ruta: '/oferta',
    etiqueta: 'Oferta académica',
    grupo: 'escuela',
    prioridad: 18,
    visible: (c) => c.puedeGestionarOferta || c.puedeAprobarOferta || c.puedePublicarOferta,
  },
  {
    clave: 'planes-estudio',
    ruta: '/planes-estudio',
    etiqueta: 'Planes de estudio',
    grupo: 'escuela',
    prioridad: 17,
    visible: (c) => c.puedeGestionarProgramas,
  },
  {
    clave: 'citas-inscripcion',
    ruta: '/citas-inscripcion',
    etiqueta: 'Citas y bloqueos',
    grupo: 'escuela',
    prioridad: 17,
    visible: (c) => c.puedeGestionarCitas || c.puedeGestionarBloqueos,
  },
  {
    clave: 'puesta-en-marcha',
    ruta: '/academico',
    etiqueta: 'Puesta en marcha',
    grupo: 'escuela',
    prioridad: 15,
    visible: (c) => c.puedeVerCatalogoMaterias,
  },
  {
    clave: 'cobranza',
    ruta: '/cobranza',
    etiqueta: 'Cobranza',
    grupo: 'escuela',
    prioridad: 65,
    // Dirección ve el resumen y el tutor paga lo
    // suyo. El DOCENTE no entra por ninguna de las tres.
    visible: (c, q) => c.puedeCobrar || c.puedeVerCargos || q.esTutor,
  },
  {
    clave: 'colegiaturas',
    ruta: '/colegiaturas',
    etiqueta: 'Colegiaturas',
    grupo: 'escuela',
    prioridad: 66,
    // Administración las configura, caja cobra en ventanilla, la familia (o el
    // universitario) paga en línea lo suyo.
    visible: (c) =>
      c.puedeAdministrarColegiaturas || c.puedeCobrarColegiaturas || c.puedePagarColegiaturas,
  },
  {
    clave: 'visitas',
    ruta: '/visitas',
    etiqueta: 'Visitas',
    grupo: 'escuela',
    prioridad: 45,
    visible: (c) => c.puedeGestionarVisitas,
  },
  {
    // ADR-0011 — reglas de acceso del plantel y alertas de puerta.
    clave: 'reglas-acceso',
    ruta: '/reglas',
    etiqueta: 'Reglas de acceso',
    grupo: 'escuela',
    prioridad: 58,
    visible: (c) => c.puedeVerReglas,
  },

  // ── Administración ───────────────────────────────────────────────────
  {
    clave: 'avisos',
    ruta: '/avisos',
    etiqueta: 'Cola de avisos',
    grupo: 'gobierno',
    prioridad: 45,
    visible: (c) => c.puedeVerColaAvisos,
  },
  {
    // Solo con un reporte de por medio; cada apertura queda en la bitácora.
    clave: 'conversaciones-reportadas',
    ruta: '/mensajes/reportadas',
    etiqueta: 'Conversaciones reportadas',
    grupo: 'gobierno',
    prioridad: 42,
    visible: (c) => c.puedeRevisarConversacionReportada,
  },
  {
    clave: 'privacidad',
    ruta: '/privacidad',
    etiqueta: 'Privacidad',
    grupo: 'gobierno',
    prioridad: 40,
    visible: (c) => c.puedeVerPrivacidad,
  },
  {
    clave: 'onboarding',
    ruta: '/onboarding',
    etiqueta: 'Alta del colegio',
    grupo: 'gobierno',
    prioridad: 30,
    visible: (c) => c.puedeHacerOnboarding,
  },
  {
    clave: 'consola',
    ruta: '/consola',
    etiqueta: 'Consola de escuelas',
    grupo: 'gobierno',
    prioridad: 30,
    visible: (c) => c.puedeOperarPlataforma,
  },
  {
    clave: 'usuarios',
    ruta: '/usuarios',
    etiqueta: 'Usuarios',
    grupo: 'gobierno',
    prioridad: 25,
    visible: (c) => c.puedeGestionarUsuarios,
  },
  {
    clave: 'bitacora',
    ruta: '/bitacora',
    etiqueta: 'Bitácora',
    grupo: 'gobierno',
    prioridad: 20,
    visible: (c) => c.puedeVerBitacora,
  },
  {
    clave: 'estilo',
    ruta: '/estilo',
    etiqueta: 'Guía de estilo',
    grupo: 'gobierno',
    prioridad: 10,
    visible: (c) => c.puedeVerGuiaDeEstilo,
  },
]);

/** La lista completa sin resolver, para quien la necesite (pruebas, catálogo). */
export const DESTINOS_NAVEGACION: readonly DestinoNavegacion[] = Object.freeze(
  DESTINOS.map(sinPredicado),
);

/**
 * El destino que nadie pierde nunca.
 *
 * En NEXARA un rol entero se quedó sin ningún panel: la pantalla se montaba
 * vacía y la única salida era cerrar sesión. Con sesión válida siempre hay al
 * menos un sitio a donde ir, y no depende de que la matriz de arriba esté
 * bien: si el filtro devolviera cero, `destinosDe` mete este a la fuerza.
 */
function destinoBase(esTutor: boolean, esAlumno = false): ReglaDestino {
  const clave = esTutor ? 'mi-familia' : esAlumno ? 'mi-aula' : 'panel';
  const base = DESTINOS.find((d) => d.clave === clave);
  // No puede faltar: `DESTINOS` es una constante de este archivo. Si alguien
  // borra una de las dos entradas, que reviente aquí y no en el teléfono.
  if (!base) throw new Error(`El destino base «${clave}» ya no existe en DESTINOS`);
  return base;
}

function sinPredicado(d: ReglaDestino): DestinoNavegacion {
  return {
    clave: d.clave,
    ruta: d.ruta,
    etiqueta: d.etiqueta,
    grupo: d.grupo,
    prioridad: d.prioridad,
  };
}

/**
 * Los destinos de un rol, en el orden en que se pintan: por grupo, y dentro
 * del grupo en el orden de `DESTINOS`.
 *
 * El orden de declaración **no** es el de prioridad, y es a propósito: Aula
 * (75) va después de Familias (60) en el menú lateral porque así se lee, pero
 * gana en la barra inferior del móvil, donde solo caben cuatro.
 */
export function destinosDe(rol: RolUsuario | undefined): DestinoNavegacion[] {
  const capacidades = capacidadesDe(rol);
  // Por `banderasDe` y no por un `rol === 'TUTOR'` suelto: el archivo entero
  // existe para que una comparación de rol se escriba UNA vez.
  const { esTutor } = banderasDe(rol);
  const esAlumno = rol === 'ALUMNO';
  const quien = { esTutor, esAlumno };

  const visibles = DESTINOS.filter((d) => d.visible(capacidades, quien));
  const elegidos = visibles.length > 0 ? visibles : [destinoBase(esTutor, esAlumno)];

  return GRUPOS_NAVEGACION.flatMap((grupo) =>
    elegidos.filter((d) => d.grupo === grupo).map(sinPredicado),
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   LA BARRA DEL TELÉFONO

   Antes la barra inferior llevaba «los cuatro de más prioridad» y daba igual
   quién eras: administración abría la aplicación y encontraba Panel, Mi
   jornada, Caseta y Acceso —lo que se toca al montar el colegio y casi nunca
   después— mientras Alumnos, Asistencia y Colegiaturas, que son su día, quedaban
   en un «Más» con veinte módulos dentro (el capataz lo marca como `friccion-mas`).

   Ahora cada quien lleva en la barra lo que abre todos los días, a un toque, y
   el resto vive en la lanzadera de módulos. «Lo que abre todos los días» se
   decide por **lo que puede hacer**, no por su nombre de rol: un papel nuevo
   que cobra en ventanilla cae en el perfil de caja sin que nadie lo apunte.
   ══════════════════════════════════════════════════════════════════════════ */

/** Cuántos destinos caben en la barra inferior de un teléfono de 375 px, dejando sitio al «Más». */
export const DESTACADOS_EN_BARRA = 4;

/**
 * Hasta cuántos destinos totales caben en la barra SIN «Más»: cinco columnas
 * de 72 px a 360. Quien tiene cinco o menos los lleva todos y no necesita la
 * lanzadera (caja, operación y alumno de prepa son así).
 */
export const MAXIMO_SIN_MAS = DESTACADOS_EN_BARRA + 1;

interface PerfilDeUso {
  id: string;
  /** Qué hace falta para caer en este perfil. El primero que case, gana. */
  cuando: (c: Capacidades, quien: { esTutor: boolean; esAlumno: boolean }) => boolean;
  /** Claves de `DESTINOS`, de lo que más se abre a lo que menos. */
  diario: readonly string[];
}

/**
 * Los perfiles de uso, del más específico al más general. Cada lista nombra
 * más destinos de los que caben: se toman los primeros que la persona VE, así
 * que una recepción sin Alumnos y una dirección con todo comparten forma.
 */
const PERFILES_DE_USO: readonly PerfilDeUso[] = Object.freeze([
  {
    id: 'alumno',
    cuando: (_c, q) => q.esAlumno,
    // Lo de cada día: sus clases, sus notas, su horario y (si paga) su colegiatura; la boleta y el calendario
    // se abren de vez en cuando y viven en «Más».
    diario: ['mi-aula', 'mis-calificaciones', 'horario', 'colegiaturas', 'mi-inscripcion', 'aula', 'calendario', 'boletas'],
  },
  {
    id: 'familia',
    cuando: (_c, q) => q.esTutor,
    diario: ['mi-familia', 'aula', 'colegiaturas', 'horario', 'boletas'],
  },
  {
    // Maestro: da clase pero no crea cursos (eso es de dirección).
    id: 'docencia',
    cuando: (c) => c.puedeDarClase && !c.puedeCrearCursos,
    diario: ['mi-jornada', 'aula', 'horario', 'conducta', 'alumnos'],
  },
  {
    // Caja: cobra en ventanilla pero no configura colegiaturas.
    id: 'caja',
    cuando: (c) => c.puedeCobrarColegiaturas && !c.puedeAdministrarColegiaturas,
    diario: ['colegiaturas', 'cobranza', 'alumnos', 'familias', 'panel'],
  },
  {
    // La entrada sin padrón (recepción, operación): puertas, visitas y justificantes.
    id: 'entrada',
    cuando: (c) => c.puedeOperarCaseta && !c.puedeVerAlumnos,
    diario: ['caseta', 'justificantes', 'visitas', 'inasistencia', 'asistencia', 'panel'],
  },
  {
    // Prefectura: la entrada, pero con el padrón y la conducta.
    id: 'prefectura',
    cuando: (c) => c.puedeOperarCaseta && !c.puedeAdministrarColegiaturas,
    diario: ['panel', 'caseta', 'conducta', 'inasistencia', 'asistencia', 'alumnos'],
  },
  {
    // Orientación: abre y sigue sus casos, pero no cierra los de disciplina (Adam, 05-12-2026, c).
    id: 'orientacion',
    cuando: (c) => c.puedeVerIncidencias && !c.puedeCerrarIncidenciasDisciplinarias,
    diario: ['panel', 'conducta', 'alumnos', 'inasistencia', 'justificantes'],
  },
  {
    // Control escolar y dirección académica: programas, boletas y horarios.
    id: 'academico',
    cuando: (c) => c.puedeGestionarProgramas && !c.puedeAdministrarColegiaturas,
    diario: ['panel', 'alumnos', 'aula', 'boletas', 'horario', 'asistencia'],
  },
  {
    // Administración, dirección y rectoría: la escuela entera, con su dinero.
    id: 'direccion',
    cuando: (c) => c.puedeAdministrarColegiaturas,
    diario: ['panel', 'alumnos', 'asistencia', 'colegiaturas', 'inasistencia'],
  },
]);

/** El perfil de uso de un rol (`general` si ninguno casa). Solo para pruebas y diagnóstico. */
export function perfilDeUsoDe(rol: RolUsuario | undefined): string {
  const quien = { esTutor: banderasDe(rol).esTutor, esAlumno: rol === 'ALUMNO' };
  return PERFILES_DE_USO.find((p) => p.cuando(capacidadesDe(rol), quien))?.id ?? 'general';
}

/**
 * Las claves que van en la barra inferior, en orden, para quien ve `visibles`
 * (por omisión, todos los destinos de su rol).
 *
 * Con cinco destinos o menos van todos. Con más, los cuatro que su perfil abre
 * a diario, y si el perfil se queda corto (el alumno de prepa no tiene
 * Colegiaturas) se completa por `prioridad`. El resto va a «Más».
 *
 * `visibles` se puede pasar porque la web filtra además por reglas que solo
 * conoce ella (el alumno de prepa no paga) y el orden tiene que salir igual.
 */
export function destacadosDe(
  rol: RolUsuario | undefined,
  visibles?: readonly string[],
): string[] {
  const claves = visibles ?? destinosDe(rol).map((d) => d.clave);
  const quedan = new Set(claves);
  const quien = { esTutor: banderasDe(rol).esTutor, esAlumno: rol === 'ALUMNO' };
  const perfil = PERFILES_DE_USO.find((p) => p.cuando(capacidadesDe(rol), quien));
  const prioridad = new Map(DESTINOS.map((d) => [d.clave, d.prioridad]));

  const elegidos = (perfil?.diario ?? []).filter((c) => quedan.has(c));
  const resto = claves
    .filter((c) => !elegidos.includes(c))
    .sort((a, b) => (prioridad.get(b) ?? 0) - (prioridad.get(a) ?? 0));
  const orden = [...elegidos, ...resto];

  return orden.slice(0, claves.length <= MAXIMO_SIN_MAS ? claves.length : DESTACADOS_EN_BARRA);
}

/* ══════════════════════════════════════════════════════════════════════════
   LA RESPUESTA
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * Todo lo que un cliente necesita para pintar su navegación sin saber qué es
 * un rol. Es lo que devuelve `GET /tenants/:tenantId/me/navegacion`.
 */
export interface Navegacion {
  usuario: IdentidadNavegacion;
  capacidades: Capacidades;
  /** En orden de pintado. **Nunca vacío.** */
  destinos: DestinoNavegacion[];
  /** Los grupos que hoy tienen algo, con su título y en su orden. */
  grupos: { clave: GrupoNavegacion; etiqueta: string }[];
  /** Clave del destino al que mandar a esta persona al entrar. */
  inicio: string;
  /**
   * Claves de los que van en la barra inferior, en orden: lo que ese perfil de
   * uso abre a diario (`destacadosDe`). Cuatro, o todos si son cinco o menos.
   * Va resuelto para que el teléfono no tenga que reordenar ni saber que el
   * número es cuatro.
   */
  destacados: string[];
}

/** Arma la respuesta entera a partir de quién pregunta. Función pura. */
export function resolverNavegacion(quien: QuienNavega): Navegacion {
  const { rol } = quien;
  const banderas = banderasDe(rol);
  const destinos = destinosDe(rol);

  return {
    usuario: {
      id: quien.id,
      email: quien.email,
      nombre: quien.nombre ?? null,
      rol,
      rolEtiqueta: rolLegible(rol),
      tenantId: quien.tenantId ?? null,
      tutorId: quien.tutorId ?? null,
      ...banderas,
    },
    capacidades: capacidadesDe(rol),
    destinos,
    grupos: GRUPOS_NAVEGACION.filter((g) => destinos.some((d) => d.grupo === g)).map((g) => ({
      clave: g,
      etiqueta: ETIQUETA_GRUPO[g],
    })),
    inicio: (
      destinos.find((d) => d.clave === destinoBase(banderas.esTutor, rol === 'ALUMNO').clave) ??
      destinos[0]
    ).clave,
    destacados: destacadosDe(
      rol,
      destinos.map((d) => d.clave),
    ),
  };
}

/**
 * ¿Una cuenta ALUMNO paga su propia colegiatura? Solo el universitario: en
 * K-12 la paga la familia (misma regla que `colegiaturas.service.ts`, que
 * busca al alumno con `nivel: 'UNIVERSIDAD'`). La web la usa para no enseñar
 * «Colegiaturas» a quien la API le respondería 403.
 */
export function alumnoPagaSuColegiatura(nivel: string | null | undefined): boolean {
  return nivel === 'UNIVERSIDAD';
}

/**
 * ¿Una cuenta ALUMNO abre **su propia** boleta publicada? Sí, en **todos los niveles** (decisión de Adam,
 * tarjeta del 05-12-2026 19:59 UTC, que reemplaza la del mismo día que la dejaba solo a preparatoria y
 * universidad). Lo que cambia por nivel y grado no es **si** la ve sino **cómo**: `presentacionDeBoleta`
 * (`boleta-alumno.ts`) da una versión visual simple al más chico, una con color a primaria alta y la completa de
 * secundaria en adelante. Nunca un borrador ni la boleta de otro alumno: eso lo decide la API.
 *
 * Sigue siendo una función por nivel, en un solo sitio, que la API y la web comparten (misma forma que
 * `alumnoPagaSuColegiatura`): un nivel que no se reconoce no la ve, para que la web no ofrezca «Boletas» a quien
 * todavía no se sabe de qué nivel es.
 */
export function alumnoVeSuBoleta(nivel: string | null | undefined): boolean {
  return typeof nivel === 'string' && (NIVELES_ESCOLARES as readonly string[]).includes(nivel);
}

/**
 * ¿Una cuenta ALUMNO arma su propio horario en línea? Solo el universitario (bloque 5): en K-12 la regla de grupo
 * fijo lo inscribe en las clases de su grupo y no hay nada que elegir. Misma forma que `alumnoPagaSuColegiatura`.
 */
export function alumnoSeInscribeEnLinea(nivel: string | null | undefined): boolean {
  return nivel === 'UNIVERSIDAD';
}
