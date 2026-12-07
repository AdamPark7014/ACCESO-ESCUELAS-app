'use client';

/**
 * Los destinos del menú, en un archivo propio para que añadir uno sea añadir
 * una línea.
 *
 * Los pintan tres sitios: el menú lateral (o el cajón en tableta), la barra
 * inferior del móvil y la paleta de comandos (Ctrl+K). Los tres leen esta
 * misma lista, así que un destino nuevo aparece en los tres a la vez y con
 * el mismo filtro de permisos. Los permisos salen de `ui/permisos.ts`, que
 * refleja los `@Roles` reales de la API: si un rol ve un destino aquí, el
 * servidor le contesta.
 */

import * as React from 'react';

import DashboardIcon from '@mui/icons-material/SpaceDashboardOutlined';
import PeopleIcon from '@mui/icons-material/PeopleAltOutlined';
import FamilyIcon from '@mui/icons-material/FamilyRestroomOutlined';
import DoorIcon from '@mui/icons-material/SensorDoorOutlined';
import CasetaIcon from '@mui/icons-material/DesktopWindowsOutlined';
import FactCheckIcon from '@mui/icons-material/FactCheckOutlined';
import PersonOffIcon from '@mui/icons-material/PersonOffOutlined';
import EventBusyIcon from '@mui/icons-material/EventBusyOutlined';
import ReportIcon from '@mui/icons-material/ReportOutlined';
import EventNoteIcon from '@mui/icons-material/EventNoteOutlined';
import SchoolIcon from '@mui/icons-material/MenuBookOutlined';
import CalendarIcon from '@mui/icons-material/CalendarMonthOutlined';
import BadgeIcon from '@mui/icons-material/BadgeOutlined';
import GradeIcon from '@mui/icons-material/GradingOutlined';
import StarIcon from '@mui/icons-material/GradeOutlined';
import PaymentsIcon from '@mui/icons-material/PaymentsOutlined';
import ShieldIcon from '@mui/icons-material/PolicyOutlined';
import RocketIcon from '@mui/icons-material/RocketLaunchOutlined';
import ManageAccountsIcon from '@mui/icons-material/ManageAccountsOutlined';
import HistoryIcon from '@mui/icons-material/HistoryEduOutlined';
import PaletteIcon from '@mui/icons-material/PaletteOutlined';
import HomeIcon from '@mui/icons-material/HomeOutlined';
import CampaignIcon from '@mui/icons-material/CampaignOutlined';
import FoundationIcon from '@mui/icons-material/FoundationOutlined';
import HowToRegIcon from '@mui/icons-material/HowToRegOutlined';
import RuleIcon from '@mui/icons-material/RuleOutlined';
import ReceiptIcon from '@mui/icons-material/ReceiptLongOutlined';
import ApartmentIcon from '@mui/icons-material/ApartmentOutlined';
import EventRepeatIcon from '@mui/icons-material/EventRepeatOutlined';
import ChatIcon from '@mui/icons-material/ChatBubbleOutline';
import FlagIcon from '@mui/icons-material/OutlinedFlag';
import EditCalendarIcon from '@mui/icons-material/EditCalendarOutlined';
import ViewTimelineIcon from '@mui/icons-material/ViewTimelineOutlined';
import AccountTreeIcon from '@mui/icons-material/AccountTreeOutlined';
import EventAvailableIcon from '@mui/icons-material/EventAvailableOutlined';

import type { Modulo } from '@escuela/diseno';

import { moduloDeRuta } from './modulos-menu';
import type { Permisos } from './ui';

export type GrupoDestino = 'principal' | 'escuela' | 'gobierno';

/** Orden en que se pintan los grupos. */
export const GRUPOS: GrupoDestino[] = ['principal', 'escuela', 'gobierno'];

export interface Destino {
  href: string;
  etiqueta: string;
  icono: React.ReactNode;
  /** De qué módulo es, y por tanto de qué color se pinta su icono. Sale de `modulos-menu.ts`. */
  modulo: Modulo;
  /** Qué capacidad hace falta. `undefined` = todos. */
  ve: (p: Permisos) => boolean;
  grupo: GrupoDestino;
  /**
   * Sinónimos para la paleta de comandos (Ctrl+K), en minúsculas y sin
   * acentos. Un director busca «faltas», no «Inasistencia»; una maestra
   * busca «calificaciones», no «Boletas».
   */
  palabras?: string;
  /** Peso para elegir los 4 de la barra inferior del móvil. */
  prioridad: number;
  /**
   * Contador opcional junto a la etiqueta (alertas sin atender, por ejemplo).
   * Es un gancho: quien lo use lo calcula en su hook y lo pasa al chasis por
   * `insignias` (ver `Chasis`), con el `href` como llave. Aquí solo se
   * declara que el destino lo admite.
   */
  insignia?: boolean;
}

const DESTINOS_SIN_MODULO: Array<Omit<Destino, 'modulo'>> = [
  // ── Principal ───────────────────────────────────────────────────────
  { href: '/', palabras: 'inicio portada tablero resumen hoy dashboard', etiqueta: 'Panel', icono: <DashboardIcon />, ve: (p) => !p.esTutor && p.rol !== 'ALUMNO', grupo: 'principal', prioridad: 100 },
  { href: '/familia', palabras: 'hijos portal tutor inicio', etiqueta: 'Mi familia', icono: <HomeIcon />, ve: (p) => p.esTutor, grupo: 'principal', prioridad: 100 },
  // CUENTAS-F1 — la entrada del alumno con cuenta propia.
  { href: '/mi-aula', palabras: 'alumno clases tareas calificaciones mis', etiqueta: 'Mis clases', icono: <HomeIcon />, ve: (p) => p.rol === 'ALUMNO', grupo: 'principal', prioridad: 100 },
  // A-03 — cada tarea calificada y el promedio vivo por materia, sin pasar por el maestro.
  { href: '/mi-aula/calificaciones', palabras: 'alumno notas promedio calificaciones tareas materias mis', etiqueta: 'Mis calificaciones', icono: <StarIcon />, ve: (p) => p.rol === 'ALUMNO', grupo: 'principal', prioridad: 96 },
  // Bloque 5: el universitario arma su horario del periodo (en K-12 `puedeInscribirseEnLinea` llega en falso).
  { href: '/mi-aula/inscripcion', palabras: 'alumno inscripcion horario materias secciones nrc creditos periodo cita', etiqueta: 'Inscripción', icono: <EditCalendarIcon />, ve: (p) => p.rol === 'ALUMNO' && p.puedeInscribirseEnLinea, grupo: 'principal', prioridad: 95 },
  // 05-12-2026 — mensajes directos maestro-familia y comunicados (el predicado va en una línea: lo lee acceso.spec.ts).
  { href: '/mensajes', palabras: 'mensajes comunicados chat maestro familia enterado avisos', etiqueta: 'Mensajes', icono: <ChatIcon />, ve: (p) => p.puedeMensajearFamilias || p.puedeMensajearDocentes || p.puedeEnviarComunicados || p.puedeVerComunicados, grupo: 'principal', prioridad: 94, insignia: true },
  // T1-DOCENTE — la portada del maestro. Prioridad 98 para que en móvil entre
  // en la barra inferior por delante de Asistencia: es su pantalla de trabajo,
  // y hasta ahora Boletas —la otra— quedaba enterrada bajo «Más».
  {
    href: '/docente', palabras: 'maestro maestra clase grupos lista',
    etiqueta: 'Mi jornada',
    icono: <HowToRegIcon />,
    ve: (p) => p.puedeDarClase,
    grupo: 'principal',
    prioridad: 98,
  },
  {
    href: '/caseta', palabras: 'entrada recepcion monitor puerta torniquete',
    etiqueta: 'Caseta',
    icono: <CasetaIcon />,
    // GET /accesos/eventos + abrir puertas: recepción y operación en la entrada.
    ve: (p) => p.puedeOperarCaseta,
    grupo: 'principal',
    prioridad: 95,
  },
  {
    href: '/acceso', palabras: 'puertas lectores torniquetes hikvision dispositivos eventos',
    etiqueta: 'Acceso',
    icono: <DoorIcon />,
    // GET /plataforma/sitios: sin DOCENTE (inventario del plantel). La pantalla es el padrón de
    // rostros: sin `puedeVerAlumnos` (recepción) solo enseñaba «No tienes permiso» (04-12-2026).
    // Y sin `puedeVerEstadoBiometrico` (prefectura entra como operación) no tiene nada que enseñarle (05-12-2026, b).
    ve: (p) => p.puedeVerAcceso && p.puedeVerAlumnos && p.puedeVerEstadoBiometrico,
    grupo: 'principal',
    prioridad: 90,
  },
  {
    href: '/asistencia', palabras: 'entradas salidas retardos pasos asistencia torniquete',
    etiqueta: 'Entradas',
    icono: <FactCheckIcon />,
    ve: (p) => p.puedeVerAsistencia,
    grupo: 'principal',
    prioridad: 85,
  },
  {
    href: '/inasistencia', palabras: 'faltas ausentes llamar familias',
    etiqueta: 'Inasistencia',
    icono: <PersonOffIcon />,
    // GET inasistencia/resumen: dirección, recepción y docente (scoped en API).
    ve: (p) => p.puedeVerInasistencia,
    grupo: 'principal',
    prioridad: 82,
  },
  {
    href: '/justificantes', palabras: 'faltas excusas permisos ausencia',
    etiqueta: 'Justificantes',
    icono: <EventBusyIcon />,
    // Staff en ventanilla; el tutor usa /familia/justificantes.
    ve: (p) => p.puedeVerJustificantes,
    grupo: 'principal',
    prioridad: 80,
  },
  {
    href: '/conducta', palabras: 'incidencias reportes disciplina prefectura acoso',
    etiqueta: 'Conducta',
    icono: <ReportIcon />,
    // La familia ve los reportes de sus hijos en el expediente, no en una bandeja.
    ve: (p) => p.puedeVerIncidencias && !p.esTutor,
    grupo: 'principal',
    prioridad: 79,
  },
  {
    href: '/horario', palabras: 'clases semana materias pase de lista',
    etiqueta: 'Horario',
    icono: <EventNoteIcon />,
    ve: (p) => p.puedeVerHorario,
    grupo: 'principal',
    prioridad: 78,
  },

  // ── Escuela ─────────────────────────────────────────────────────────
  { href: '/alumnos', palabras: 'estudiantes padron expediente rostro enrolar', etiqueta: 'Alumnos', icono: <PeopleIcon />, ve: (p) => p.puedeVerAlumnos, grupo: 'escuela', prioridad: 70 },
  { href: '/familias', palabras: 'tutores padres madres contactos', etiqueta: 'Familias', icono: <FamilyIcon />, ve: (p) => p.puedeVerFamilias, grupo: 'escuela', prioridad: 60 },
  { href: '/aula', palabras: 'cursos tareas materias grupos', etiqueta: 'Aula', icono: <SchoolIcon />, ve: (p) => p.puedeVerAula, grupo: 'escuela', prioridad: 75 },
  { href: '/calendario', palabras: 'fechas eventos agenda dias', etiqueta: 'Calendario', icono: <CalendarIcon />, ve: (p) => p.puedeVerAula, grupo: 'escuela', prioridad: 50 },
  { href: '/boletas', palabras: 'calificaciones notas periodos', etiqueta: 'Boletas', icono: <GradeIcon />, ve: (p) => p.puedeVerBoletas, grupo: 'escuela', prioridad: 55 },
  // T1-PUESTA-EN-MARCHA — materias, periodos y quién da cada curso. Va en
  // «escuela» y no en «gobierno» porque es trabajo académico, no de sistema, y
  // con prioridad baja porque se toca al montar el colegio y luego casi nunca.
  {
    href: '/estructura', palabras: 'ciclo escolar grupos grados letras cupo archivar año',
    etiqueta: 'Ciclos y grupos',
    icono: <EventRepeatIcon />,
    ve: (p) => p.puedeGestionarProgramas,
    grupo: 'escuela',
    prioridad: 16,
  },
  // Bloque 5 (universidad): periodos y secciones, planes de estudio, citas y bloqueos de inscripción.
  {
    href: '/oferta', palabras: 'oferta secciones nrc periodo semestre cupo aprobar publicar copiar universidad',
    etiqueta: 'Oferta académica',
    icono: <ViewTimelineIcon />,
    ve: (p) => p.puedeGestionarOferta || p.puedeAprobarOferta || p.puedePublicarOferta,
    grupo: 'escuela',
    prioridad: 18,
  },
  {
    href: '/planes-estudio', palabras: 'plan de estudios carrera materias creditos semestre prerrequisitos seriacion',
    etiqueta: 'Planes de estudio',
    icono: <AccountTreeIcon />,
    ve: (p) => p.puedeGestionarProgramas && p.ofertaLibre !== false,
    grupo: 'escuela',
    prioridad: 17,
  },
  {
    href: '/citas-inscripcion', palabras: 'citas inscripcion turnos bloqueos adeudo documentos universidad',
    etiqueta: 'Citas y bloqueos',
    icono: <EventAvailableIcon />,
    ve: (p) => p.puedeGestionarCitas || p.puedeGestionarBloqueos,
    grupo: 'escuela',
    prioridad: 17,
  },
  {
    href: '/academico', palabras: 'materias periodos ciclos docentes catalogo',
    etiqueta: 'Puesta en marcha',
    icono: <FoundationIcon />,
    ve: (p) => p.puedeVerCatalogoMaterias,
    grupo: 'escuela',
    prioridad: 15,
  },
  {
    href: '/cobranza', palabras: 'pagos colegiaturas cargos adeudos dinero',
    etiqueta: 'Cobranza',
    icono: <PaymentsIcon />,
    // Dirección ve resumen; OPERADOR cobra en ventanilla; el DOCENTE no entra.
    ve: (p) => p.puedeCobrar || p.puedeVerCargos || p.esTutor,
    grupo: 'escuela',
    prioridad: 65,
  },
  {
    href: '/colegiaturas', palabras: 'colegiatura inscripcion becas recargos caja recibos mensualidad',
    etiqueta: 'Colegiaturas',
    icono: <ReceiptIcon />,
    // Administración configura, caja cobra, la familia (o el universitario) paga.
    ve: (p) => p.puedeAdministrarColegiaturas || p.puedeCobrarColegiaturas || p.puedePagarColegiaturas,
    grupo: 'escuela',
    prioridad: 66,
  },
  {
    href: '/visitas', palabras: 'pase visitante invitado',
    etiqueta: 'Visitas',
    icono: <BadgeIcon />,
    // OJO: `VisitasController` es ADMIN/OPERADOR/RECEPCION. El DIRECTOR lo
    // veía en el menú y recibía 403 al entrar.
    ve: (p) => p.puedeGestionarVisitas,
    grupo: 'escuela',
    prioridad: 45,
  },

  {
    href: '/reglas', palabras: 'horarios permisos puertas grupos salidas autorizadas alertas tolerancia orquestacion',
    etiqueta: 'Reglas de acceso',
    icono: <RuleIcon />,
    // ADR-0011. Ver y simular: dirección y caseta; editar solo dirección (en la pantalla).
    // Su espejo vive en `packages/dominio/src/acceso.ts` (`DESTINOS_NAVEGACION`).
    ve: (p) => p.puedeVerReglas,
    grupo: 'escuela',
    prioridad: 58,
    insignia: true,
  },

  // ── Gobierno ────────────────────────────────────────────────────────
  { href: '/avisos', palabras: 'notificaciones mensajes correo cola', etiqueta: 'Cola de avisos', icono: <CampaignIcon />, ve: (p) => p.puedeVerColaAvisos, grupo: 'gobierno', prioridad: 45 },
  // Solo con un reporte de por medio; cada apertura queda en la bitácora.
  { href: '/mensajes/reportadas', palabras: 'conversaciones reportadas revisar mensajes dirección', etiqueta: 'Conversaciones reportadas', icono: <FlagIcon />, ve: (p) => p.puedeRevisarConversacionReportada, grupo: 'gobierno', prioridad: 42 },
  { href: '/privacidad', palabras: 'arco consentimiento datos personales lfpdppp', etiqueta: 'Privacidad', icono: <ShieldIcon />, ve: (p) => p.puedeVerPrivacidad, grupo: 'gobierno', prioridad: 40 },
  { href: '/onboarding', palabras: 'alta configuracion inicio hik-connect puesta', etiqueta: 'Alta del colegio', icono: <RocketIcon />, ve: (p) => p.puedeHacerOnboarding, grupo: 'gobierno', prioridad: 30 },
  { href: '/consola', palabras: 'escuelas planteles alta comision cuota plataforma operador', etiqueta: 'Consola de escuelas', icono: <ApartmentIcon />, ve: (p) => p.puedeOperarPlataforma, grupo: 'gobierno', prioridad: 30 },
  { href: '/usuarios', palabras: 'cuentas personal roles contrasenas', etiqueta: 'Usuarios', icono: <ManageAccountsIcon />, ve: (p) => p.puedeGestionarUsuarios, grupo: 'gobierno', prioridad: 25 },
  { href: '/bitacora', palabras: 'auditoria historial registro cambios', etiqueta: 'Bitácora', icono: <HistoryIcon />, ve: (p) => p.puedeVerBitacora, grupo: 'gobierno', prioridad: 20 },
  { href: '/estilo', palabras: 'diseno componentes colores tokens', etiqueta: 'Guía de estilo', icono: <PaletteIcon />, ve: (p) => p.puedeVerGuiaDeEstilo, grupo: 'gobierno', prioridad: 10 },
];

/** Los destinos con su módulo ya resuelto: así una entrada nueva no tiene que acordarse del color. */
export const DESTINOS: Destino[] = DESTINOS_SIN_MODULO.map((d) => ({ ...d, modulo: moduloDeRuta(d.href) }));

export const TITULO_GRUPO: Record<Destino['grupo'], string> = {
  principal: 'Día a día',
  escuela: 'Escuela',
  gobierno: 'Administración',
};

/** Coincidencia de ruta activa. `/` solo con `/` exacto, o marcaría siempre. */
export function estaActivo(href: string, ruta: string): boolean {
  if (href === '/') return ruta === '/';
  return ruta === href || ruta.startsWith(`${href}/`);
}

/** Minúsculas y sin acentos, para buscar «inscripcion» y encontrar «inscripción». */
export function normalizarBusqueda(t: string): string {
  return t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Puntúa un destino contra lo tecleado. 0 = no casa. Gana el que empieza
 * igual que la etiqueta, luego el que la contiene, luego el que casa por
 * sinónimo. Cada palabra tecleada tiene que casar con algo.
 */
export function puntuar(d: Pick<Destino, 'etiqueta' | 'palabras' | 'href'>, consulta: string): number {
  const q = normalizarBusqueda(consulta);
  if (!q) return 1;
  const etiqueta = normalizarBusqueda(d.etiqueta);
  const sinonimos = normalizarBusqueda(`${d.palabras ?? ''} ${d.href.replace(/\//g, ' ')}`);
  let total = 0;
  for (const palabra of q.split(/\s+/)) {
    if (etiqueta.startsWith(palabra)) total += 100;
    else if (etiqueta.split(/\s+/).some((p) => p.startsWith(palabra))) total += 60;
    else if (etiqueta.includes(palabra)) total += 40;
    else if (sinonimos.split(/\s+/).some((p) => p.startsWith(palabra))) total += 20;
    else return 0;
  }
  return total;
}
