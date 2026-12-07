'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Collapse,
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import RefreshIcon from '@mui/icons-material/Refresh';
import { esFinDeSemana, fechaCorta, fechaEscolarDeHoy, fechaLarga, hora } from '../lib/reloj';
import { numero, pesos } from '../lib/formato';
import CheckCircleIcon from '@mui/icons-material/CheckCircleOutlined';
import SensorsOffIcon from '@mui/icons-material/SensorsOffOutlined';
import FaceRetouchingIcon from '@mui/icons-material/FaceRetouchingNaturalOutlined';
import GavelIcon from '@mui/icons-material/GavelOutlined';
import CloudOffIcon from '@mui/icons-material/CloudOffOutlined';
import SettingsWarnIcon from '@mui/icons-material/ReportGmailerrorredOutlined';
import DoorIcon from '@mui/icons-material/SensorDoorOutlined';
import PeopleIcon from '@mui/icons-material/PeopleAltOutlined';
import FactCheckIcon from '@mui/icons-material/FactCheckOutlined';
import PaymentsIcon from '@mui/icons-material/PaymentsOutlined';
import BadgeIcon from '@mui/icons-material/BadgeOutlined';
import SchoolIcon from '@mui/icons-material/MenuBookOutlined';
import AssignmentIcon from '@mui/icons-material/AssignmentOutlined';
import GroupsIcon from '@mui/icons-material/Diversity3Outlined';
import HomeIcon from '@mui/icons-material/HomeOutlined';
import LockResetIcon from '@mui/icons-material/LockResetOutlined';
import ArrowIcon from '@mui/icons-material/ArrowForwardOutlined';
import PersonOffIcon from '@mui/icons-material/PersonOffOutlined';
import CampaignIcon from '@mui/icons-material/CampaignOutlined';
import ScienceIcon from '@mui/icons-material/ScienceOutlined';
import ExpandIcon from '@mui/icons-material/ExpandMoreOutlined';
import EventIcon from '@mui/icons-material/EventOutlined';
import ReceiptIcon from '@mui/icons-material/ReceiptLongOutlined';
import RuleIcon from '@mui/icons-material/RuleOutlined';
import GradingIcon from '@mui/icons-material/GradingOutlined';
import AccountTreeIcon from '@mui/icons-material/AccountTreeOutlined';

import type {
  CursoConTareas,
  ReenrolamientoPendiente,
  ResumenTenant,
  SaludEscuela,
  SaludPuerta,
  SolicitudArcoConReloj,
  Visita,
} from '@escuela/dominio';

import {
  api,
  arcoAbierta,
  colegiaturas,
  avisosEscolares,
  inasistenciaEscolar,
  normalizarError,
  panelDinero,
  panelPortada,
  type Conexion,
  type ResumenColaAvisos,
  type ResumenInasistencia,
  type Sitio,
  type ReporteColegio,
  type TotalesDeCobranza,
} from '../lib/api';
/*
 * T1-DIRECCION — el dinero se importa de `/cobranza`, no se vuelve a sumar.
 *
 * `desdeSobre` traduce los agregados del servidor y `cobradoDeVerdadCentavos`
 * hace la resta de lo simulado. Las dos viven en la pantalla de cobranza, están
 * cubiertas por sus propias pruebas y son la razón de que el panel y `/cobranza`
 * no puedan discrepar. Es la única importación cruzada entre rutas de este
 * turno, y es deliberada: la alternativa era una segunda implementación de la
 * misma aritmética de centavos.
 */
import { cobradoDeVerdadCentavos, desdeSobre } from './cobranza/_piezas/dinero';
import {
  leerCola,
  ordenarAusentes,
  porLlamar,
  sinPasosEseDia,
  titular,
} from './inasistencia/_piezas/ausentes';
import { useUsuario } from '../components/sesion-guard';
import {
  Cargando,
  EstadoError,
  EstadoVacio,
  FilaKpis,
  Kpi,
  Pagina,
  Seccion,
  useAviso,
  useConfirmar,
  usePermisos,
  type PropsKpi,
} from '../components/ui';
import { nombreDePila } from '../lib/nombre';

/* ══════════════════════════════════════════════════════════════════════════
   LA PORTADA

   ── Qué había antes ──

   Una rejilla de cuatro números desnudos («Alumnos: 202»), una lista de
   botones para abrir puertas como primer contenido de la pantalla, y —esto
   era lo raro— el formulario de cambio de contraseña incrustado abajo. Se
   mudó a `/cuenta`.

   Tres cosas estaban mal de fondo:

   1. **Los números no decían nada.** «202 alumnos» no informa a nadie. «227
      marcajes hoy, de 202 alumnos» sí: son entradas y salidas, y la
      proporción dice si el día va normal.

   2. **Las tarjetas desaparecían en silencio.** Cada indicador se pedía a la
      API y, si el rol recibía un 403, la tarjeta simplemente no se pintaba:
      la rejilla cambiaba de forma y el usuario no sabía que faltaba nada.
      Ahora el juego de tarjetas lo decide `usePermisos` ANTES de llamar, así
      que cada rol ve siempre la misma portada y no hay 403 en la consola.

   3. **Lo más valioso del producto estaba enterrado.** Un lector mudo, un
      rostro caducado y un plazo legal a punto de vencer son las tres cosas
      por las que alguien paga esto, y vivían en texto gris en otras
      pantallas. Ahora son lo primero.

   ── El aviso sobre la salud de lectores ──

   Un torniquete de salida está legítimamente mudo toda la mañana: no
   registra pasos hasta la hora de salida. Pintarlo como avería enseña a la
   escuela a ignorar la alerta, que es la peor cosa que le puede pasar a una
   alerta. Por eso aquí NUNCA se dice «averiado»: se enseña literalmente el
   `motivo` que calcula el dominio (`escuela/dominio/salud-puertas.ts`), que
   ya distingue «el plantel está en calma» de «el plantel registra pasos por
   otras puertas y esta lleva rato muda».
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * El resultado de pedirle algo a la API desde una portada con roles.
 *
 * `vedado` es la clave: significa «este rol no puede pedirlo, así que ni se
 * intentó». Es distinto de `falló`, y la distinción es lo que permite escribir
 * «—, tu rol no ve esto» en vez de dejar un hueco o pintar un error rojo por
 * algo que funciona como debe.
 */
type Traido<T> =
  | { estado: 'cargando' }
  | { estado: 'vedado' }
  | { estado: 'listo'; dato: T }
  | { estado: 'falló'; error: unknown };

const CARGANDO: Traido<never> = { estado: 'cargando' };

/** Atajo para leer el dato cuando existe, sin encadenar comprobaciones. */
function dato<T>(t: Traido<T>): T | null {
  return t.estado === 'listo' ? t.dato : null;
}

interface Datos {
  resumen: Traido<ResumenTenant>;
  salud: Traido<SaludEscuela>;
  puertas: Traido<SaludPuerta[]>;
  reenrolamiento: Traido<ReenrolamientoPendiente>;
  arco: Traido<SolicitudArcoConReloj[]>;
  visitas: Traido<Visita[]>;
  cursos: Traido<CursoConTareas[]>;
  sitios: Traido<Sitio[]>;
  conexion: Traido<Conexion>;
  /** T1-DIRECCION — la pregunta de las 8:30, con nombres. */
  inasistencia: Traido<ResumenInasistencia>;
  /** T1-DIRECCION — si los avisos salen o se atascan. */
  colaAvisos: Traido<ResumenColaAvisos>;
  /** T1-DIRECCION — el dinero en centavos, del mismo sitio que `/cobranza`. */
  dinero: Traido<TotalesDeCobranza>;
  /** Colegiaturas del colegio (no la cuota de la plataforma): cobrado del mes y vencido. */
  colegio: Traido<ReporteColegio>;
}

const TODO_CARGANDO: Datos = {
  resumen: CARGANDO,
  salud: CARGANDO,
  puertas: CARGANDO,
  reenrolamiento: CARGANDO,
  arco: CARGANDO,
  visitas: CARGANDO,
  cursos: CARGANDO,
  sitios: CARGANDO,
  conexion: CARGANDO,
  inasistencia: CARGANDO,
  colaAvisos: CARGANDO,
  dinero: CARGANDO,
  colegio: CARGANDO,
};

/** Cuántos nombres caben en una alerta antes de dejar de ser una alerta. */
const NOMBRES_EN_LA_ALERTA = 8;

/** Una fila de la bandeja de pendientes. */
interface Alerta {
  clave: string;
  /** `peligro` solo para lo que tiene consecuencia legal o de seguridad. */
  severidad: 'error' | 'warning' | 'info';
  icono: React.ReactNode;
  titulo: string;
  cuerpo: React.ReactNode;
  /**
   * La lista larga (nombres, puertas), plegada por omisión. La alerta dice
   * qué pasa en dos líneas; quien quiere los nombres los despliega. Antes la
   * lista iba abierta y una mañana con 194 ausentes y tres lectores mudos
   * empujaba los indicadores a la tercera pantalla del móvil.
   */
  lista?: { etiqueta: string; contenido: React.ReactNode };
  destino?: { href: string; etiqueta: string };
}

/** Orden de la bandeja: lo legal y de seguridad primero, lo informativo al final. */
const PESO_SEVERIDAD: Record<Alerta['severidad'], number> = { error: 0, warning: 1, info: 2 };

/**
 * Una alerta de la bandeja, con su lista plegable.
 *
 * El enlace va DEBAJO, no en la ranura `action` de MUI: esa ranura es una
 * columna a la derecha y en 375 px parte «Revisar el acceso» en tres líneas
 * al lado del título.
 */
function AlertaDelPanel({ a }: { a: Alerta }) {
  const [abierta, setAbierta] = React.useState(false);
  const idLista = React.useId();
  return (
    <Alert
      severity={a.severidad}
      icon={a.icono}
      sx={{
        '& .MuiAlert-message': { width: '100%', minWidth: 0 },
        // Una línea de más de ~75 caracteres cansa (capataz: «línea larguísima», 115 en 1366 px).
        '& .MuiAlert-message p': { maxWidth: '58ch' },
      }}
    >
      <AlertTitle sx={{ fontWeight: 700 }}>{a.titulo}</AlertTitle>
      {a.cuerpo}
      {a.lista && (
        <Collapse in={abierta} id={idLista}>
          <Box sx={{ mt: 1 }}>{a.lista.contenido}</Box>
        </Collapse>
      )}
      {(a.destino || a.lista) && (
        <Stack direction="row" sx={{ mt: 1, ml: -1, flexWrap: 'wrap', gap: 1 }}>
          {a.destino && (
            <Button size="small" component={Link} href={a.destino.href} endIcon={<ArrowIcon />}>
              {a.destino.etiqueta}
            </Button>
          )}
          {a.lista && (
            <Button
              size="small"
              color="inherit"
              onClick={() => setAbierta((v) => !v)}
              aria-expanded={abierta}
              aria-controls={idLista}
              endIcon={
                <ExpandIcon
                  sx={{
                    transform: abierta ? 'rotate(180deg)' : 'none',
                    transition: 'transform var(--ae-dur-normal) var(--ae-curva)',
                  }}
                />
              }
              sx={{ color: 'var(--ae-texto-suave)' }}
            >
              {abierta ? 'Ocultar' : a.lista.etiqueta}
            </Button>
          )}
        </Stack>
      )}
    </Alert>
  );
}

/** Cada cuánto se refrescan solos los datos con la pestaña a la vista. */
const REFRESCO_MS = 5 * 60 * 1000;

/* ══════════════════════════════════════════════════════════════════════════
   EL PANEL LEÍA LA HORA DEL PORTÁTIL, NO LA DEL COLEGIO

   Aquí vivían tres formateadores propios y ninguno fijaba zona. Es la misma
   pantalla del fallo que ya costó caro una vez —«hoy» calculado en UTC dejaba
   el panel en cero marcajes a las siete de la tarde con la escuela abierta—,
   y el fallo había vuelto por la puerta de al lado:

     · `esHoy()` comparaba día, mes y año «en el reloj de quien mira la
       pantalla». Un director revisando desde Madrid veía como visitas de hoy
       las de mañana, y perdía las de la tarde de su propio plantel.
     · `hora()` y `fechaCorta()` escribían en la zona del navegador.

   Ahora todo pasa por `lib/reloj`, que ancla en `America/Mexico_City`. El
   plantel tiene una hora y es la suya, la mire quien la mire y desde donde la
   mire.
   ══════════════════════════════════════════════════════════════════════════ */

/** «1 grupos en los que das clase» delata que nadie leyó la pantalla. */
const plural = (n: number | null, uno: string, varios: string) => (n === 1 ? uno : varios);

/** Une trozos en una frase de verdad: coma, «y» al final, mayúscula y punto. */
function frase(trozos: string[]): string {
  const t = trozos.join(', ').replace(/, ([^,]*)$/, ' y $1');
  return t.charAt(0).toLocaleUpperCase('es-MX') + t.slice(1) + '.';
}

/**
 * Mismo día del calendario ESCOLAR, no el de quien mira la pantalla.
 *
 * `fechaEscolarDeHoy` acepta cualquier instante y devuelve el día que era ese
 * instante en el plantel; comparar dos de esos es comparar días del colegio.
 */
function esHoy(iso: string): boolean {
  return fechaEscolarDeHoy(new Date(iso)) === fechaEscolarDeHoy();
}

/** Lo primero de cada papel de un solo ámbito, en orden. */
const ORDEN_ATAJOS: Record<string, string[]> = {
  CAJA: ['/colegiaturas'],
  PREFECTO: ['/inasistencia', '/justificantes', '/caseta', '/asistencia'],
  ORIENTADOR: ['/inasistencia', '/justificantes', '/asistencia'],
  CONTROL_ESCOLAR: ['/alumnos', '/boletas', '/asistencia'],
  DIRECTOR_ACADEMICO: ['/academico', '/boletas', '/inasistencia', '/aula'],
  RECTOR: ['/inasistencia', '/colegiaturas', '/academico', '/cobranza'],
};

/** La frase de la portada para cada papel: qué viene a resolver aquí. */
const LEMA_PAPEL: Record<string, string> = {
  CAJA: 'Cobros del día, pagos en caja y estados de cuenta.',
  PREFECTO: 'Entradas, faltas, retardos y justificantes de hoy.',
  ORIENTADOR: 'Faltas, justificantes y los alumnos que necesitan seguimiento.',
  CONTROL_ESCOLAR: 'Inscripciones, grupos, expedientes y boletas.',
  DIRECTOR_ACADEMICO: 'Cómo van los grupos, las materias y las boletas.',
  RECTOR: 'Cómo va la institución hoy: asistencia, académico y cobranza.',
};

/**
 * El alumno no tiene panel de plantel: su portada es `/mi-aula`. Antes caía
 * aquí y pedía `/resumen` (403 en cada entrada) para pintar recuentos que no
 * son suyos. Componente aparte para no condicionar los hooks del panel.
 */
export default function Panel() {
  const usuario = useUsuario();
  const router = useRouter();
  const esAlumno = usuario?.rol === 'ALUMNO';
  React.useEffect(() => {
    if (esAlumno) router.replace('/mi-aula');
  }, [esAlumno, router]);
  if (esAlumno) return null;
  return <PanelPlantel />;
}

function PanelPlantel() {
  const usuario = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const confirmar = useConfirmar();

  const tenantId = usuario?.tenantId ?? '';
  const [datos, setDatos] = React.useState<Datos>(TODO_CARGANDO);
  const [actualizadoEn, setActualizadoEn] = React.useState<Date | null>(null);
  const [intento, setIntento] = React.useState(0);
  const [abriendo, setAbriendo] = React.useState<string | null>(null);
  const [refrescando, setRefrescando] = React.useState(false);
  const hayDatosRef = React.useRef(false);

  /*
   * Refresco solo: cada cinco minutos con la pestaña a la vista, y al volver
   * a ella si los datos ya tienen más de cinco minutos. El panel se deja
   * abierto toda la mañana en la computadora de dirección; un «0 pasos» de
   * las 7:10 todavía en pantalla a las 9:00 es un dato falso.
   */
  const actualizadoRef = React.useRef<Date | null>(null);
  actualizadoRef.current = actualizadoEn;
  React.useEffect(() => {
    const refrescar = () => setIntento((n) => n + 1);
    const viejo = () =>
      !actualizadoRef.current || Date.now() - actualizadoRef.current.getTime() > REFRESCO_MS;
    const reloj = window.setInterval(() => {
      if (document.visibilityState === 'visible') refrescar();
    }, REFRESCO_MS);
    const alVolver = () => {
      if (document.visibilityState === 'visible' && viejo()) refrescar();
    };
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      window.clearInterval(reloj);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, []);

  const {
    esTutor,
    puedeVerAcceso,
    puedeAbrirPuertas,
    puedeGestionarAlumnos,
    puedeVerPrivacidad,
    puedeResolverArco,
    puedeCobrar,
    puedeGestionarVisitas,
    puedeDarClase,
    puedeHacerOnboarding,
    puedeVerAsistencia,
    puedeVerInasistencia,
    puedeVerColaAvisos,
    puedeVerCargos,
  } = permisos;

  /**
   * El reenrolamiento y la salud de puertas comparten roles con el acceso
   * (`ADMIN`, `DIRECTOR`, `OPERADOR`), pero son controladores distintos y
   * conviene que se lea en el sitio donde se decide, no de memoria.
   */
  // Además, la API niega la lista a quien no ve el estado del rostro (prefectura y caja entran como operación):
  // pedirla solo dejaba un 403 en la consola de cada portada (decisión b, 05-12-2026).
  const puedeVerReenrolamiento = permisos.puedeVerSaludLectores && permisos.puedeVerEstadoBiometrico;

  /**
   * El docente, y solo el docente: su portada son SUS grupos. Dirección y
   * administración también dan clase según la matriz, pero su portada es la
   * del plantel entero.
   *
   * B-21 — antes era `puedeDarClase && !puedeCobrar`, y dirección académica
   * (que actúa como DIRECTOR en el ámbito académico, sin el dinero) caía ahí y
   * se pintaba como maestro: «Mis grupos / Mis cursos / Tareas abiertas». Se
   * decide por el papel, no por una resta de capacidades.
   */
  const esDocentePuro = permisos.rol === 'DOCENTE';
  /** Dirección, administración y caja ven las colegiaturas del colegio en la portada. */
  // El reporte del mes es de quien administra el dinero; caja cobra en ventanilla y no lo pide
  // (antes lo pedía y la portada de caja enseñaba «No tienes permiso», 04-12-2026).
  const puedeVerColegiaturas = !esTutor && permisos.puedeAdministrarColegiaturas;
  /** El papel de quien mira: decide el orden de los atajos y la frase de arriba. */
  const rolPortada = usuario?.rol ?? null;

  /**
   * ¿Este rol puede consultar alguna fuente de alerta?
   *
   * Se calcula de los permisos y no del resultado de las peticiones, para que
   * la sección no parpadee: un docente veía «Requiere atención · Buscando
   * pendientes…» medio segundo y luego el hueco desaparecía.
   */
  const hayFuentesDeAlerta =
    puedeVerAcceso ||
    puedeVerReenrolamiento ||
    puedeVerPrivacidad ||
    puedeGestionarAlumnos ||
    puedeVerInasistencia ||
    puedeVerColaAvisos;

  React.useEffect(() => {
    if (!tenantId) return;
    let vivo = true;
    /*
     * Solo la primera carga vacía la pantalla. Un refresco —el botón o el
     * automático de cada cinco minutos— deja los datos viejos a la vista
     * hasta que llegan los nuevos: si no, el panel parpadea a esqueletos
     * delante del director cada vez que se actualiza solo.
     */
    if (!hayDatosRef.current) setDatos(TODO_CARGANDO);
    else setRefrescando(true);

    /**
     * Pide solo si el rol puede. No basta con envolver la llamada en un
     * `catch` que se traga el 403: el 403 igual queda en la consola del
     * navegador, en la bitácora del servidor y en la pestaña de red que el
     * cliente abre justo en la demo.
     */
    function pedir<T>(permitido: boolean, f: () => Promise<T>): Promise<Traido<T>> {
      if (!permitido) return Promise.resolve<Traido<T>>({ estado: 'vedado' });
      return f().then(
        (d): Traido<T> => ({ estado: 'listo', dato: d }),
        (error: unknown): Traido<T> => ({ estado: 'falló', error }),
      );
    }

    Promise.all([
      // El resumen lo pueden pedir los roles de plantel (ResumenController; el alumno no llega aquí). Al
      // tutor le llega contado sobre su familia, no sobre el plantel.
      // El docente cuenta SUS alumnos (los de los grupos donde da clase), no también los de su titularidad.
      pedir(true, () => panelPortada.resumen(tenantId, { mios: esDocentePuro })),
      // /health/escuela solo exige tener tenant, pero los recuentos son de
      // trabajo interno: no se le enseñan a un tutor ni a recepción.
      pedir(puedeGestionarAlumnos, () => panelPortada.salud()),
      pedir(puedeVerAcceso, () => api.saludPuertas()),
      pedir(puedeVerReenrolamiento, () => panelPortada.reenrolamiento(tenantId)),
      pedir(puedeVerPrivacidad, () => panelPortada.arco(tenantId)),
      pedir(puedeGestionarVisitas, () => panelPortada.visitas(tenantId)),
      // Solo el docente ve sus cursos en la portada. Dirección también puede
      // pedirlos, pero traerse los treinta y nueve del plantel para no
      // enseñarlos es medio segundo regalado en la pantalla que más se abre.
      // `mios`: el docente VE también los cursos de los grupos donde es titular (lectura), y esos no son suyos.
      pedir(esDocentePuro, () => panelPortada.cursos(tenantId, { mios: true })),
      pedir(puedeAbrirPuertas, () => api.sitios()),
      pedir(permisos.puedeVerSaludLectores, () => api.conexion()),
      /*
       * T1-DIRECCION — las tres que faltaban.
       *
       * `inasistencia` sin fecha: el servidor resuelve «hoy» en la zona del
       * plantel, que es lo que ya hace bien y lo que el navegador no debe
       * adivinar. A un DOCENTE la respuesta le llega recortada a sus grupos
       * vigentes; TUTOR y OPERADOR no están en la ruta y ni se les pide.
       *
       * `dinero` lleva las dos condiciones a la vez y no una sola:
       * `puedeVerCargos` es quién puede pedirlo (`PagosController`: dirección,
       * OPERADOR y el TUTOR, a quien el servidor recorta a sus hijos), y
       * `puedeCobrar || esTutor` es quién lo va a ver pintado. A OPERADOR le
       * dejarían pedirlo y su panel no enseña dinero: sería medio segundo
       * regalado en la pantalla que más se abre.
       */
      pedir(puedeVerInasistencia, () =>
        inasistenciaEscolar.resumen(tenantId, undefined, { mios: esDocentePuro }),
      ),
      pedir(puedeVerColaAvisos, () => avisosEscolares.cola(tenantId)),
      pedir(puedeVerCargos && (puedeCobrar || esTutor), () => panelDinero.totales(tenantId)),
      // Colegiaturas: lo que de verdad cobra el colegio. Del día 1 del mes a mañana.
      pedir(puedeVerColegiaturas, () => {
        const hoy = new Date();
        const inicio = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
        const manana = new Date(hoy.getTime() + 86_400_000);
        return colegiaturas.reporte(tenantId, inicio.toISOString(), manana.toISOString());
      }),
    ]).then(
      ([
        resumen,
        salud,
        puertas,
        reenrolamiento,
        arco,
        visitas,
        cursos,
        sitios,
        conexion,
        inasistencia,
        colaAvisos,
        dinero,
        colegio,
      ]) => {
        if (!vivo) return;
        setDatos({
          resumen,
          salud,
          puertas,
          reenrolamiento,
          arco,
          visitas,
          cursos,
          sitios,
          conexion,
          inasistencia,
          colaAvisos,
          dinero,
          colegio,
        });
        setActualizadoEn(new Date());
        setRefrescando(false);
        hayDatosRef.current = true;
      },
    );

    return () => {
      vivo = false;
    };
  }, [
    tenantId,
    intento,
    puedeVerAcceso,
    puedeAbrirPuertas,
    puedeGestionarAlumnos,
    puedeVerPrivacidad,
    puedeGestionarVisitas,
    esDocentePuro,
    puedeVerReenrolamiento,
    puedeVerInasistencia,
    puedeVerColaAvisos,
    puedeVerCargos,
    puedeCobrar,
    puedeVerColegiaturas,
    esTutor,
  ]);

  const cargando = datos.resumen.estado === 'cargando';
  /* Mientras llega cualquier fuente de la primera carga, lo que va debajo de «Requiere atención» (puertas y pie) espera:
     las alertas llegan en número variable y lo empujaban hacia abajo (capataz: «salto-de-diseno», CLS 0.107 en tablet de
     820). Algo que aparece abajo no brinca; algo que baja, sí. Solo en la primera carga: al refrescar no se esconde. */
  const primeraCargaPendiente = Object.values(datos).some((d) => d.estado === 'cargando');

  /* ── Datos derivados ────────────────────────────────────────────────── */

  const resumen = dato(datos.resumen);
  const salud = dato(datos.salud);

  /**
   * Los cursos que imparte QUIEN mira.
   *
   * T0-DOCENTE-ALCANCE — aquí había un `filter(c => c.docenteUsuarioId === yo)`
   * y era lo que dejaba la portada del maestro en «Mis grupos: 0 · Mis cursos:
   * 0 · Tareas abiertas: 0». Dos motivos, y basta con uno:
   *
   * 1. Ese campo guarda **un** titular congelado. El auxiliar, el suplente y el
   *    co-titular no aparecen en él nunca, así que el filtro les vaciaba la
   *    portada aunque tuvieran seis grupos.
   * 2. Ya no hace falta filtrar nada en el cliente: esta petición solo se hace
   *    cuando quien mira es un DOCENTE, y va con `?mios=1`. Sin ese parámetro
   *    `alcanceDe()` de `aula.controller.ts` le devuelve, además de lo que da,
   *    los cursos de los grupos donde es titular o coordina (solo lectura): el
   *    panel decía «Mis cursos 9» y «Mis grupos 6» sobre 5 y 5 (A-21). Con
   *    `mios` el servidor responde solo con lo que da hoy.
   *
   * Por eso no se pide `GET /docentes/mis-cursos` aquí: contestaría lo mismo y
   * sin las tareas, que es lo que esta pantalla necesita contar. En el aula, en
   * boletas y en el calendario sí se pide, porque allí dirección ve el plantel
   * entero y hay que distinguir lo propio de lo ajeno.
   */
  const misCursos = React.useMemo(() => {
    const todos = dato(datos.cursos);
    if (!todos || !usuario) return null;
    return todos;
  }, [datos.cursos, usuario]);

  const misGrupos = React.useMemo(
    () => (misCursos ? new Set(misCursos.map((c) => c.grupoId)).size : null),
    [misCursos],
  );

  const tareasPorVencer = React.useMemo(() => {
    if (!misCursos) return null;
    const ahora = Date.now();
    return misCursos.reduce(
      (n, c) => n + c.tareas.filter((t) => !t.venceEn || Date.parse(t.venceEn) >= ahora).length,
      0,
    );
  }, [misCursos]);

  const visitasHoy = React.useMemo(() => {
    const lista = dato(datos.visitas);
    if (!lista) return null;
    return lista.filter((v) => esHoy(v.desde) && v.estado !== 'CANCELADA');
  }, [datos.visitas]);

  const visitasAhora = React.useMemo(() => {
    if (!visitasHoy) return null;
    const ahora = Date.now();
    return visitasHoy.filter(
      (v) => Date.parse(v.desde) <= ahora && ahora <= Date.parse(v.hasta),
    ).length;
  }, [visitasHoy]);

  /* ── T1-DIRECCION: quién faltó, a quién se avisó, cuánto se debe ─────── */

  const inasistencia = dato(datos.inasistencia);

  /**
   * Los cuatro números de la mañana, contados sobre la lista NOMINAL.
   *
   * `null` mientras no se pudo leer: el panel distingue «no lo comprobé» de
   * «no hay nada», y un cero inventado en esta tarjeta le dice al director que
   * hoy no faltó nadie.
   */
  /**
   * B-20 — un día sin ni un solo paso no prueba ninguna falta. Es la regla de
   * Asistencia, y aquí también: «Faltaron hoy 292» contra «no pinta 292
   * faltas» eran dos definiciones de la misma palabra.
   */
  const sinPasos = sinPasosEseDia(inasistencia);

  const ausencias = React.useMemo(
    () => (inasistencia && !sinPasosEseDia(inasistencia) ? titular(inasistencia.detalle) : null),
    [inasistencia],
  );

  /**
   * A quién hay que llamar, en el orden de las llamadas.
   *
   * NO es `!avisado`: ver `_piezas/ausentes.ts`. Un `YA_AVISADO` llega con
   * `avisado: false` y esa familia ya está enterada.
   */
  const llamadas = React.useMemo(
    () =>
      inasistencia && !sinPasosEseDia(inasistencia)
        ? ordenarAusentes(porLlamar(inasistencia.detalle))
        : [],
    [inasistencia],
  );

  /** Colegiaturas: cobrado del mes (con su comisión) y lo vencido por cobrar. */
  const colegio = React.useMemo(() => {
    const r = dato(datos.colegio);
    if (!r) return null;
    const cobradoMes = r.cobrado.reduce((s, m) => s + m.centavos, 0);
    const vencido = r.morosidad.reduce((s, g) => s + g.centavos, 0);
    const alumnosVencidos = r.morosidad.reduce((s, g) => s + g.alumnos, 0);
    return { cobradoMes, vencido, alumnosVencidos, hayMovimiento: cobradoMes > 0 || vencido > 0 };
  }, [datos.colegio]);

  /** Los totales de cobranza del servidor, en el tipo de `/cobranza`. */
  const totalesDinero = React.useMemo(() => {
    const t = dato(datos.dinero);
    return t ? desdeSobre(t) : null;
  }, [datos.dinero]);

  /**
   * Avisos que NO llegaron a la familia: fallidos y descartados.
   *
   * Lo PENDIENTE no cuenta: eso es trabajo en curso, no una avería, y meterlo
   * aquí dejaría la alerta encendida todo el día en un colegio que funciona.
   */
  const avisosPerdidos = React.useMemo(() => {
    const cola = dato(datos.colaAvisos);
    if (!cola) return null;
    return cola.conteos.filter((c) => c.estado === 'FALLIDO' || c.estado === 'DESCARTADO');
  }, [datos.colaAvisos]);

  const avisosRotos = avisosPerdidos?.reduce((s, c) => s + c.total, 0) ?? 0;

  /* ── Bandeja de pendientes ──────────────────────────────────────────── */

  const alertas = React.useMemo<Alerta[]>(() => {
    const lista: Alerta[] = [];

    // 0. Bloque 4: más alumnos activos que los contratados. Es un aviso para la dirección; no bloquea nada.
    const conteo = dato(datos.resumen);
    if (conteo?.excedeContratados && conteo.alumnosContratados != null) {
      lista.push({
        clave: 'contratados',
        severidad: 'info',
        icono: <PeopleIcon />,
        titulo: `${numero(conteo.alumnos)} alumnos activos de ${numero(conteo.alumnosContratados)} contratados`,
        cuerpo: (
          <Typography variant="body2">
            Ya rebasan lo que se contrató. Todo sigue funcionando igual; platícalo con quien lleva tu cuenta para
            ajustar el plan.
          </Typography>
        ),
      });
    }

    // 1. Lectores mudos. NUNCA se dice «averiado»: se dice lo que el dominio
    //    sabe, que es cuánto lleva callado y si el plantel sí registra pasos.
    const puertas = dato(datos.puertas);
    if (puertas) {
      const dudosas = puertas.filter((p) => p.estado === 'SILENCIOSA' || p.estado === 'SIN_DATOS');
      if (dudosas.length > 0) {
        lista.push({
          clave: 'lectores',
          severidad: 'warning',
          icono: <SensorsOffIcon />,
          titulo:
            dudosas.length === 1
              ? 'Un lector lleva rato sin registrar pasos'
              : `${dudosas.length} lectores llevan rato sin registrar pasos`,
          cuerpo: (
            <Typography variant="body2">
              Puede ser una avería y puede ser normal — un torniquete de salida no marca nada
              hasta la hora de salida.{' '}
              <Box component="span" sx={{ fontWeight: 600 }}>
                {dudosas.map((p) => p.nombre).join(', ')}
              </Box>
              .
            </Typography>
          ),
          lista: {
            etiqueta: dudosas.length === 1 ? 'Ver lo que se sabe' : 'Ver lo que se sabe de cada uno',
            contenido: (
              <Stack component="ul" spacing={0.75} sx={{ m: 0, pl: 2.5 }}>
                {dudosas.map((p) => (
                  <Box component="li" key={p.puertaId}>
                    <Typography variant="body2" component="span" sx={{ fontWeight: 600 }}>
                      {p.nombre}
                    </Typography>
                    {p.minutosSinEventos !== null && (
                      <Typography variant="body2" component="span">
                        {' '}
                        · {formatearSilencio(p.minutosSinEventos)} sin pasos
                      </Typography>
                    )}
                    <Typography
                      variant="body2"
                      sx={{ color: 'var(--ae-texto-suave)' }}
                    >
                      {p.motivo}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            ),
          },
          destino: permisos.puedeVerAlumnos ? { href: '/acceso', etiqueta: 'Revisar el acceso' } : undefined,
        });
      }
    }

    // 2. Rostros que caducaron con el ciclo (ADR-0006). Lista de trabajo, no
    //    incidencia: el alumno sigue entrando con credencial alterna.
    const reenrol = dato(datos.reenrolamiento);
    if (reenrol && reenrol.total > 0) {
      const conAlterna = reenrol.alumnos.filter((a) => a.credencialAlterna).length;
      lista.push({
        clave: 'reenrolamiento',
        severidad: 'warning',
        icono: <FaceRetouchingIcon />,
        titulo: `${numero(reenrol.total)} alumnos con el rostro por volver a enrolar`,
        cuerpo: (
          <Typography variant="body2">
            Su enrolamiento es de un ciclo anterior y caducó al empezar
            {reenrol.ciclo ? ` ${reenrol.ciclo.nombre}` : ' el ciclo nuevo'}. Mientras tanto
            entran con credencial alterna
            {conAlterna > 0
              ? ` — ${numero(conAlterna)} ya la tienen asignada.`
              : ', que hay que darles de alta.'}
          </Typography>
        ),
        destino: { href: '/alumnos', etiqueta: 'Ver la lista' },
      });
    }

    // 3. Plazos ARCO. Días HÁBILES, y solo de expedientes vivos: `relojArco()`
    //    no mira `ejecutadaEn`, así que una solicitud ya cerrada seguiría
    //    llegando «en riesgo» para siempre (ver `arcoAbierta` en lib/api).
    const arco = dato(datos.arco);
    if (arco) {
      const enRiesgo = arco.filter((s) => arcoAbierta(s.estado) && s.reloj.enRiesgo);
      if (enRiesgo.length > 0) {
        const proxima = enRiesgo
          .map((s) => s.reloj.venceRespuesta)
          .sort()
          .at(0);
        lista.push({
          clave: 'arco',
          severidad: 'error',
          icono: <GavelIcon />,
          titulo:
            enRiesgo.length === 1
              ? 'Una solicitud de privacidad con el plazo encima'
              : `${enRiesgo.length} solicitudes de privacidad con el plazo encima`,
          cuerpo: (
            <Typography variant="body2">
              La ley cuenta días hábiles y quedan cinco o menos
              {proxima ? `; la más próxima vence el ${fechaCorta(proxima)}` : ''}.{' '}
              {puedeResolverArco
                ? 'Responder no es lo mismo que conceder: contestar a tiempo ya cumple el plazo.'
                : 'Dirección es quien la resuelve.'}
            </Typography>
          ),
          destino: { href: '/privacidad', etiqueta: 'Abrir privacidad' },
        });
      }
    }

    // 4. Hik-Connect sin credenciales. NO es una caída: es configuración
    //    nuestra que falta, y confundirlo cuesta una llamada al proveedor.
    const conexion = dato(datos.conexion);
    const falloConexion =
      datos.conexion.estado === 'falló' ? normalizarError(datos.conexion.error) : null;
    const sinConfigurar =
      (conexion !== null && !conexion.configurado) || falloConexion?.causa === 'sin-configurar';

    if (sinConfigurar) {
      lista.push({
        clave: 'hct',
        severidad: 'info',
        icono: <CloudOffIcon />,
        titulo: 'Hik-Connect for Teams todavía no está conectado',
        cuerpo: (
          <Typography variant="body2">
            El servidor no tiene credenciales del fabricante, así que no se sincronizan
            dispositivos ni llegan eventos nuevos. No está caído: le falta configuración, y la
            pone un administrador. Todo lo que ya está en la base se sigue viendo.
          </Typography>
        ),
        destino: puedeHacerOnboarding
          ? { href: '/onboarding', etiqueta: 'Ir al alta del colegio' }
          : undefined,
      });
    } else if (falloConexion && falloConexion.causa !== 'permiso') {
      lista.push({
        clave: 'hct-error',
        severidad: 'warning',
        icono: <CloudOffIcon />,
        titulo: falloConexion.titulo,
        cuerpo: <Typography variant="body2">{falloConexion.mensaje}</Typography>,
      });
    }

    /* 5. T1-DIRECCION — la pregunta de las 8:30, contestada con nombres.
     *
     * Va con nombres y no con un conteo porque «12 ausencias» no se puede
     * atender: se atiende llamando a doce familias, y para eso hacen falta los
     * doce nombres. El servidor los manda desde siempre.
     *
     * `porLlamar` NO es `!avisado`. El motivo de retención más común es
     * `YA_AVISADO`, que llega con `avisado: false` y significa lo contrario:
     * esa familia ya tiene su aviso. Meterla aquí manda a dirección a
     * telefonear para repetir lo ya dicho, y a la tercera vez nadie mira la
     * tarjeta. Los que sí entran son aquellos a los que el sistema no va a
     * avisar —expediente sin tutor, o un candado que retuvo el aviso a
     * propósito—, y el motivo se dice, no se esconde. */
    if (sinPasos && inasistencia) {
      lista.push({
        clave: 'sin-pasos',
        severidad: 'info',
        icono: <SensorsOffIcon />,
        titulo: 'Hoy no hay ni un solo paso registrado',
        cuerpo: (
          <Box sx={{ maxWidth: '30em' }}>
            <Typography variant="body2">
              {esDocentePuro
                ? 'Con cero pasos registrados en el colegio'
                : `Con ${numero(inasistencia.alumnos.evaluables)} alumnos activos y cero pasos`}
              , lo más probable es que los lectores no estén reportando, no que haya faltado
              todo el colegio. Por eso no se cuenta ninguna falta ni se llama a ninguna familia.
            </Typography>
          </Box>
        ),
        destino: permisos.puedeVerAsistencia
          ? { href: '/asistencia', etiqueta: 'Ver la asistencia' }
          : undefined,
      });
    }
    if (ausencias && ausencias.ausencias > 0) {
      const hayQueLlamar = ausencias.porLlamar > 0;
      const primeros = llamadas.slice(0, NOMBRES_EN_LA_ALERTA);
      lista.push({
        clave: 'inasistencia',
        severidad: hayQueLlamar ? 'warning' : 'info',
        icono: <PersonOffIcon />,
        titulo: hayQueLlamar
          ? `${numero(ausencias.porLlamar)} de ${numero(ausencias.ausencias)} ausentes sin que nadie avise a su familia`
          : `${numero(ausencias.ausencias)} ${plural(ausencias.ausencias, 'alumno faltó hoy', 'alumnos faltaron hoy')}`,
        cuerpo: (
          // El tope va en la caja y no en el párrafo: `main p.MuiTypography-root` de `globals.css` (36em, 89 letras de este
          // texto) le gana en especificidad a un `maxWidth` puesto en el propio `<p>`.
          <Box sx={{ maxWidth: '30em' }}>
            <Typography variant="body2">
              {numero(ausencias.yaAvisados)} ya tienen su aviso hecho y{' '}
              {numero(ausencias.porAvisar)} entran en la cola en cuanto se lancen.
              {hayQueLlamar
                ? ' Al resto no le va a llegar nada: o el expediente no tiene tutor, o un candado retuvo el aviso a propósito.'
                : ''}
            </Typography>
          </Box>
        ),
        lista:
          primeros.length > 0
            ? {
                etiqueta: `Ver a quién llamar primero (${numero(primeros.length)})`,
                contenido: (
              <Stack component="ul" spacing={0.5} sx={{ m: 0, pl: 2.5 }}>
                {primeros.map((a) => (
                  <Box component="li" key={a.alumnoId}>
                    <Typography variant="body2" component="span" sx={{ fontWeight: 600 }}>
                      {a.nombre}
                    </Typography>
                    <Typography variant="body2" component="span">
                      {' '}
                      · {a.grupo ?? 'sin grupo'} · sin entrada a las {a.horaCorte}
                    </Typography>
                  </Box>
                ))}
                {llamadas.length > primeros.length && (
                  <Typography component="li" variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                    y {numero(llamadas.length - primeros.length)} más.
                  </Typography>
                )}
              </Stack>
                ),
              }
            : undefined,
        destino: { href: '/inasistencia', etiqueta: 'Ver quién faltó' },
      });
    }

    /* 6. T1-DIRECCION — la cola de avisos atascada.
     *
     * Un aviso FALLIDO o DESCARTADO es una familia que no se enteró, y hasta
     * hoy eso solo se veía entrando a `/avisos`. No se cuenta lo PENDIENTE: eso
     * es trabajo en curso, no una avería. */
    if (avisosPerdidos && avisosRotos > 0) {
      lista.push({
        clave: 'cola-avisos',
        severidad: 'warning',
        icono: <CampaignIcon />,
        titulo: `${numero(avisosRotos)} ${plural(avisosRotos, 'aviso no llegó a la familia', 'avisos no llegaron a la familia')}`,
        cuerpo: (
          <Typography variant="body2">
            {avisosPerdidos
              .map(
                (c) =>
                  `${numero(c.total)} por ${c.canal.toLowerCase()} ${
                    c.estado === 'FALLIDO' ? 'fallaron' : 'se descartaron'
                  }`,
              )
              .join(' y ')}
            . Un fallo se puede reintentar; un descarte se dejó de intentar a propósito —sin
            canal, sin destinatario o caducado— y hay que resolverlo a mano.
          </Typography>
        ),
        destino: { href: '/avisos', etiqueta: 'Abrir la cola de avisos' },
      });
    }

    // 7. Advertencias del despliegue (JWT en el valor de ejemplo, etc.). Solo
    //    para quien puede arreglarlas; a nadie más le sirve la angustia.
    if (salud && salud.advertencias.length > 0 && puedeHacerOnboarding) {
      lista.push({
        clave: 'despliegue',
        severidad: 'warning',
        icono: <SettingsWarnIcon />,
        titulo: 'Hay que revisar la configuración del servidor',
        cuerpo: (
          <Stack component="ul" spacing={0.5} sx={{ m: 0, pl: 2.5 }}>
            {salud.advertencias.map((a) => (
              <Typography component="li" variant="body2" key={a}>
                {a}
              </Typography>
            ))}
          </Stack>
        ),
      });
    }

    // Estable: dentro de cada severidad se respeta el orden de arriba.
    return lista
      .map((a, i) => [a, i] as const)
      .sort(([x, i], [y, j]) => PESO_SEVERIDAD[x.severidad] - PESO_SEVERIDAD[y.severidad] || i - j)
      .map(([a]) => a);
  }, [
    datos,
    salud,
    ausencias,
    sinPasos,
    inasistencia,
    llamadas,
    avisosPerdidos,
    avisosRotos,
    puedeResolverArco,
    puedeHacerOnboarding,
    permisos.puedeVerAsistencia,
    esDocentePuro,
  ]);

  /**
   * Qué se llegó a revisar de verdad, en palabras.
   *
   * Sin esto, el «nada pendiente» mentía: a un docente, que no puede pedir ni
   * la salud de puertas ni el reenrolamiento ni los expedientes ARCO, le
   * aparecía «los lectores reportan y no hay plazos encima» sin que nadie
   * hubiera mirado ni una cosa ni la otra. Una tranquilidad que no se ha
   * comprobado es peor que no decir nada.
   */
  const revisado = React.useMemo<string[]>(() => {
    const l: string[] = [];
    if (datos.puertas.estado === 'listo') l.push('los lectores reportan');
    if (datos.reenrolamiento.estado === 'listo') l.push('no falta ningún rostro por enrolar');
    if (datos.arco.estado === 'listo') l.push('no hay plazos legales encima');
    // Solo cuando la lista nominal se pudo leer. Si el resumen de inasistencia
    // falló, «hoy no faltó nadie» sería justo la tranquilidad que no toca dar.
    // Sin ni un paso registrado no se comprobó nada: ver `sinPasos`.
    if (datos.inasistencia.estado === 'listo' && !sinPasos) {
      l.push('nadie faltó sin que se avisara');
    }
    if (datos.colaAvisos.estado === 'listo') l.push('la cola de avisos sale sin errores');
    return l;
  }, [
    datos.puertas.estado,
    datos.reenrolamiento.estado,
    datos.arco.estado,
    datos.inasistencia.estado,
    datos.colaAvisos.estado,
    sinPasos,
  ]);

  /** Solo los fallos de verdad. Un `vedado` no es un error. */
  const fallos = React.useMemo(
    () =>
      Object.entries(datos)
        .filter(([, t]) => (t as Traido<unknown>).estado === 'falló')
        .map(([clave, t]) => ({ clave, error: (t as { error: unknown }).error })),
    [datos],
  );

  /* ── Indicadores según quién mira ───────────────────────────────────── */

  const tarjetas = React.useMemo<PropsKpi[]>(() => {
    const marcajes = resumen?.marcajesHoy ?? null;
    const alumnos = resumen?.alumnos ?? null;

    if (esTutor) {
      return [
        {
          etiqueta: 'Mis hijos',
          valor: alumnos !== null ? numero(alumnos) : '—',
          ayuda: plural(
            resumen?.alumnos ?? null,
            'inscrito en el colegio',
            'inscritos en el colegio',
          ),
          icono: <PeopleIcon />,
          href: '/familia',
          etiquetaEnlace: 'Ver a mis hijos',
        },
        {
          etiqueta: 'Sus pasos de hoy',
          valor: marcajes !== null ? numero(marcajes) : '—',
          ayuda: 'entradas y salidas registradas hoy',
          tono: 'permitido',
          icono: <DoorIcon />,
          detalle:
            'Cada paso por un torniquete cuenta uno. Un día normal son dos por hijo: entrada y salida.',
        },
        /*
         * T1-DIRECCION — el padre veía «Por pagar: 2» y no sabía si eran
         * seiscientos pesos o seis mil. El importe sale de los mismos
         * agregados que `/cobranza`, recortados por el servidor a sus hijos.
         * El conteo de cargos baja a la línea de ayuda, que es su sitio.
         */
        {
          etiqueta: 'Por pagar',
          valor: totalesDinero ? pesos(totalesDinero.porCobrarCentavos) : '—',
          ayuda: totalesDinero
            ? `${numero(
                totalesDinero.porEstado.PENDIENTE + totalesDinero.porEstado.VENCIDO,
              )} ${plural(
                totalesDinero.porEstado.PENDIENTE + totalesDinero.porEstado.VENCIDO,
                'cargo sin pagar',
                'cargos sin pagar',
              )}${totalesDinero.vencidoCentavos > 0 ? `, ${pesos(totalesDinero.vencidoCentavos)} fuera de plazo` : ''}`
            : 'no se pudo leer tu estado de cuenta',
          tono: totalesDinero && totalesDinero.porCobrarCentavos > 0 ? 'aviso' : 'neutro',
          icono: <PaymentsIcon />,
          href: '/cobranza',
          etiquetaEnlace: 'Ver mi estado de cuenta',
          detalle:
            'Suma lo pendiente y lo vencido: una colegiatura no deja de deberse por pasarse de fecha. Lo vencido no se puede pagar en línea; eso se arregla con la administración.',
        },
      ];
    }

    // Caja no mira torniquetes: su número es el de la ventanilla de cobro.
    const comunes: PropsKpi[] = rolPortada === 'CAJA' ? [] : [
      {
        etiqueta: 'Pasos de hoy',
        valor: marcajes !== null ? numero(marcajes) : '—',
        ayuda:
          alumnos !== null
            ? `entradas y salidas de ${numero(alumnos)} alumnos`
            : 'entradas y salidas registradas hoy',
        tono: 'permitido',
        icono: <DoorIcon />,
        href: permisos.puedeVerAsistencia ? '/asistencia' : undefined,
        etiquetaEnlace: 'Ver la asistencia',
        detalle:
          'Un marcaje es un paso por un torniquete, no un alumno: un día completo son dos por alumno. El día se corta en la zona horaria del colegio, no en UTC.',
      },
    ];

    /*
     * T1-DIRECCION — «faltaron hoy» al lado de los pasos.
     *
     * Es el número de la mañana y no estaba en ninguna parte del panel. Va en
     * `comunes` porque lo mira el mismo juego de roles que puede pedir el
     * resumen de inasistencia: dirección, caseta y el docente, a quien el
     * servidor le recorta a sus grupos.
     *
     * Si la petición no salió, el valor es «—» y la ayuda lo dice: un cero
     * aquí es «hoy llegaron todos», que es la mentira más cara de esta
     * pantalla.
     */
    if (puedeVerInasistencia) {
      comunes.push({
        etiqueta: 'Sin registro de entrada hoy',
        valor: ausencias ? numero(ausencias.ausencias) : '—',
        ayuda: sinPasos
          ? 'sin ni un paso registrado: no se puede saber quién entró'
          : ausencias
          ? ausencias.ausencias === 0
            ? 'hoy todos tienen registro de entrada'
            : ausencias.porLlamar > 0
              ? `${numero(ausencias.porLlamar)} sin avisar a la familia`
              : 'todas las familias ya están avisadas'
          : 'no se pudo leer la inasistencia de hoy',
        tono: ausencias && ausencias.porLlamar > 0 ? 'aviso' : 'neutro',
        icono: <PersonOffIcon />,
        href: '/inasistencia',
        etiquetaEnlace: 'Ver quién faltó',
        detalle:
          'Ausencias detectadas después del corte de cada nivel, que no es la misma hora para todos. Un retardo no es una falta, y el alumno con justificante no cuenta. La lista con nombres está en Inasistencia.',
      });
    }

    // DOCENTE: lo suyo son sus grupos, no el tablero de dirección.
    if (esDocentePuro) {
      return [
        ...comunes,
        {
          etiqueta: 'Mis grupos',
          valor: misGrupos !== null ? numero(misGrupos) : '—',
          ayuda: plural(misGrupos, 'grupo en el que das clase', 'grupos en los que das clase'),
          icono: <GroupsIcon />,
          href: permisos.puedeVerAula ? '/aula' : undefined,
          etiquetaEnlace: 'Ir a mi aula',
        },
        {
          etiqueta: 'Mis cursos',
          valor: misCursos !== null ? numero(misCursos.length) : '—',
          // Decía «de 39 en el plantel», y salía de contar la misma lista: el
          // servidor solo manda los del docente, así que era «de N de N». Lo
          // que sí es cierto y sirve es de cuándo vale el número.
          ayuda: 'materias que das ahora mismo',
          detalle:
            'Cuenta las materias en las que figuras hoy como docente —titular, auxiliar o suplente—. Una suplencia con fecha de fin deja de contar el día que vence.',
          icono: <SchoolIcon />,
          href: '/aula',
          etiquetaEnlace: 'Ver mis materias',
        },
        {
          etiqueta: 'Tareas abiertas',
          valor: tareasPorVencer !== null ? numero(tareasPorVencer) : '—',
          ayuda: 'aún sin vencer, en tus cursos',
          tono: tareasPorVencer ? 'aviso' : 'neutro',
          icono: <AssignmentIcon />,
          href: '/aula#tareas',
          etiquetaEnlace: 'Ver mis tareas',
        },
      ];
    }

    // RECEPCIÓN: la ventanilla. Ni cobranza ni consentimientos; visitas.
    if (puedeGestionarVisitas && !puedeCobrar) {
      return [
        {
          etiqueta: 'Visitas de hoy',
          valor: visitasHoy !== null ? numero(visitasHoy.length) : '—',
          ayuda: plural(
            visitasHoy?.length ?? null,
            'pase programado para hoy',
            'pases programados para hoy',
          ),
          icono: <BadgeIcon />,
          href: '/visitas',
          etiquetaEnlace: 'Ver las visitas',
        },
        {
          etiqueta: 'Dentro ahora',
          valor: visitasAhora !== null ? numero(visitasAhora) : '—',
          ayuda: 'con el pase vigente en este momento',
          tono: visitasAhora ? 'permitido' : 'neutro',
          icono: <BadgeIcon />,
        },
        ...comunes,
        {
          etiqueta: 'Alumnos',
          valor: alumnos !== null ? numero(alumnos) : '—',
          ayuda: 'inscritos en el plantel',
          icono: <PeopleIcon />,
        },
      ];
    }

    // DIRECCIÓN / ADMINISTRACIÓN / OPERACIÓN: el conjunto.
    const tablero: PropsKpi[] = [
      ...comunes,
      {
        etiqueta: 'Alumnos',
        valor: alumnos !== null ? numero(alumnos) : '—',
        ayuda:
          resumen !== null
            ? `y ${numero(resumen.tutores)} tutores dados de alta`
            : 'inscritos en el plantel',
        icono: <PeopleIcon />,
        href: permisos.puedeVerAlumnos ? '/alumnos' : undefined,
        etiquetaEnlace: 'Ver el padrón',
      },
    ];

    /*
     * T1-DIRECCION — «Cargos pendientes: 77 · sobre 202 alumnos».
     *
     * Setenta y siete es un conteo de filas. Un director lee 77 y no sabe si
     * son veintitrés mil pesos o setecientos setenta mil, que es exactamente
     * la pregunta con la que abre el panel. Ahora el titular es el importe y
     * el conteo baja a la ayuda, que es donde un denominador se lee bien.
     *
     * Los centavos vienen de `panelDinero`, que pregunta por la MISMA puerta
     * que `/cobranza` (`GET /cobranza/cargos` con su sobre de totales). No se
     * suman aquí: ver el bloque T1-DIRECCION de `lib/api.ts`.
     */
    if (cargando && (puedeCobrar || puedeVerColegiaturas)) {
      // Mientras llegan los datos aún no se sabe si el colegio tiene movimiento («Colegiaturas vencidas»)
      // o no («Por cobrar»), pero en los dos casos hay UNA tarjeta de dinero: se reserva su sitio.
      tablero.push({
        etiqueta: 'Colegiaturas vencidas',
        valor: '—',
        icono: <PaymentsIcon />,
        href: '/colegiaturas',
        etiquetaEnlace: 'Abrir colegiaturas',
        ayuda: ' ',
      });
    } else if (colegio?.hayMovimiento) {
      tablero.push({
        etiqueta: 'Colegiaturas vencidas',
        valor: pesos(colegio.vencido),
        ayuda: `${numero(colegio.alumnosVencidos)} ${plural(colegio.alumnosVencidos, 'alumno', 'alumnos')} con adeudo · este mes se han cobrado ${pesos(colegio.cobradoMes)}`,
        tono: colegio.vencido > 0 ? 'aviso' : 'exito',
        icono: <PaymentsIcon />,
        href: '/colegiaturas',
        etiquetaEnlace: 'Abrir colegiaturas',
        detalle:
          'Colegiaturas, inscripciones y demás cargos del colegio que ya pasaron su fecha de pago, sin contar becas. Lo cobrado es del día 1 del mes a hoy, en línea, en caja o por transferencia.',
      });
    }
    if (!cargando && puedeCobrar && !colegio?.hayMovimiento) {
      const cargosPorCobrar = totalesDinero
        ? totalesDinero.porEstado.PENDIENTE + totalesDinero.porEstado.VENCIDO
        : null;
      tablero.push({
        etiqueta: 'Por cobrar',
        valor: totalesDinero ? pesos(totalesDinero.porCobrarCentavos) : '—',
        ayuda:
          totalesDinero && cargosPorCobrar !== null
            ? `${numero(cargosPorCobrar)} ${plural(cargosPorCobrar, 'cargo', 'cargos')}${
                totalesDinero.vencidoCentavos > 0
                  ? ` · ${pesos(totalesDinero.vencidoCentavos)} ya vencidos`
                  : ''
              }`
            : 'no se pudo leer la cobranza',
        tono: totalesDinero && totalesDinero.porCobrarCentavos > 0 ? 'aviso' : 'exito',
        icono: <PaymentsIcon />,
        href: '/cobranza',
        etiquetaEnlace: 'Abrir cobranza',
        detalle:
          'Pendiente más vencido: la deuda no se borra al pasarse de fecha. No cuenta lo condonado, que es dinero al que el colegio renunció. Es la misma cifra que enseña Cobranza, pedida al mismo endpoint.',
      });

      /*
       * El quinto indicador solo aparece si hay simulación, igual que en
       * `/cobranza`. Un cargo dado por pagado sin que entrara un peso es
       * idéntico a un cobro en la base —mismo estado, misma fecha— y por eso
       * la resta tiene que llegar hasta aquí: si se queda en la pantalla de
       * cobranza, el panel enseña como caja un dinero que no existe.
       */
      if (totalesDinero && totalesDinero.simuladoCargos > 0) {
        tablero.push({
          etiqueta: 'En caja de verdad',
          valor: pesos(cobradoDeVerdadCentavos(totalesDinero)),
          ayuda: `${pesos(totalesDinero.simuladoCentavos)} de lo «cobrado» no entró`,
          tono: 'peligro',
          icono: <ScienceIcon />,
          detalle:
            'Un cargo se puede dar por pagado sin cobrarlo: sirve para probar la plataforma, lo firma dirección con su motivo y queda en la bitácora. Mientras esto no sea cero, «cobrado» no es lo que hay en el banco.',
        });
      }
    }

    if (puedeGestionarAlumnos) {
      const sinRostro = salud?.alumnosSinConsentimientoFacial ?? null;
      tablero.push({
        etiqueta: 'Sin rostro autorizado',
        valor: sinRostro !== null ? numero(sinRostro) : '—',
        ayuda:
          alumnos !== null
            ? `de ${numero(alumnos)} alumnos; pasan con credencial`
            : 'sin consentimiento del tutor',
        tono: sinRostro ? 'aviso' : 'exito',
        icono: <FaceRetouchingIcon />,
        href: '/alumnos',
        etiquetaEnlace: 'Ver a quién le falta',
        detalle:
          'No se puede tratar el rostro de un menor sin consentimiento escrito de su tutor (LFPDPPP). Estos alumnos no están bloqueados: entran con credencial alterna.',
      });
    } else if (puedeVerAcceso) {
      // OPERACIÓN no gestiona consentimientos, pero sí le toca el hardware.
      const puertas = dato(datos.puertas);
      const activas = puertas?.filter((p) => p.estado === 'ACTIVA').length ?? null;
      tablero.push({
        etiqueta: 'Lectores reportando',
        valor:
          activas !== null && puertas ? `${activas}/${puertas.length}` : '—',
        ayuda: 'puertas que registraron pasos hace poco',
        tono: puertas && activas === puertas.length ? 'exito' : 'aviso',
        icono: <FactCheckIcon />,
        // El enlace solo si la pantalla de acceso le abre (recepción no ve el padrón).
        href: permisos.puedeVerAlumnos ? '/acceso' : undefined,
        etiquetaEnlace: 'Revisar los lectores',
      });
    }

    return tablero;
  }, [
    rolPortada,
    esTutor,
    resumen,
    salud,
    misCursos,
    misGrupos,
    tareasPorVencer,
    visitasHoy,
    visitasAhora,
    ausencias,
    sinPasos,
    totalesDinero,
    colegio,
    datos.puertas,
    puedeCobrar,
    esDocentePuro,
    puedeGestionarAlumnos,
    puedeGestionarVisitas,
    puedeVerAcceso,
    puedeVerInasistencia,
    permisos.puedeVerAsistencia,
    permisos.puedeVerAula,
    permisos.puedeVerAlumnos,
    cargando,
    puedeVerColegiaturas,
  ]);

  /* ── Atajos: a dónde va cada rol después de mirar la portada ────────── */

  const atajos = React.useMemo<Array<{ href: string; etiqueta: string; icono: React.ReactNode }>>(
    () => {
      if (esTutor) {
        return [{ href: '/familia', etiqueta: 'Ir a mi familia', icono: <HomeIcon /> }];
      }
      const l: Array<{ href: string; etiqueta: string; icono: React.ReactNode }> = [];
      /*
       * T1-DIRECCION — `/inasistencia` encabeza, y `/avisos` entra cuando hay
       * algo roto.
       *
       * Ninguno de los dos figuraba aquí, y son las dos pantallas de la
       * mañana: quién faltó, y si los avisos salieron. El orden de esta lista
       * es el que decide cuáles sobreviven al tope de cuatro, así que va por
       * urgencia y no por el orden del menú de la izquierda.
       *
       * `/avisos` es condicional a propósito: un atajo permanente a una cola
       * vacía es un botón que nadie pulsa nunca, y el día que haga falta
       * tampoco se pulsará. Cuando hay avisos que no llegaron, sube al segundo
       * puesto y además la alerta de arriba lleva su propio enlace.
       */
      if (puedeVerInasistencia) {
        l.push({ href: '/inasistencia', etiqueta: 'Quién faltó hoy', icono: <PersonOffIcon /> });
      }
      // Los papeles de un solo ámbito (caja, prefectura, control escolar,
      // orientación, dirección académica) tienen su pantalla del día; sin
      // esto su portada no llevaba a ninguna parte (02-12-2026).
      if (permisos.puedeCobrarColegiaturas || permisos.puedeAdministrarColegiaturas) {
        l.push({
          href: '/colegiaturas',
          etiqueta: rolPortada === 'CAJA' ? 'Cobrar en caja' : 'Colegiaturas',
          icono: <ReceiptIcon />,
        });
      }
      if (permisos.puedeVerJustificantes) {
        l.push({ href: '/justificantes', etiqueta: 'Justificantes', icono: <RuleIcon /> });
      }
      if (permisos.puedeGestionarAlumnos) {
        l.push({ href: '/alumnos', etiqueta: 'Alumnos', icono: <PeopleIcon /> });
      }
      if (permisos.puedePublicarBoletas || permisos.puedeVerBoletasNoPublicadas) {
        l.push({ href: '/boletas', etiqueta: 'Boletas', icono: <GradingIcon /> });
      }
      // B-38 — el atajo sigue a la MISMA capacidad que abre la pantalla (y su entrada del menú). Con
      // `puedeGestionarProgramas` también se le ofrecía a control escolar, que al pulsarlo leía «Esta pantalla
      // es de dirección y administración».
      if (permisos.puedeVerCatalogoMaterias) {
        l.push({ href: '/academico', etiqueta: 'Académico', icono: <AccountTreeIcon /> });
      }
      if (puedeVerColaAvisos && avisosRotos > 0) {
        l.push({ href: '/avisos', etiqueta: 'Avisos sin entregar', icono: <CampaignIcon /> });
      }
      if (permisos.puedeOperarCaseta) {
        l.push({ href: '/caseta', etiqueta: 'Abrir la caseta', icono: <DoorIcon /> });
      }
      if (puedeCobrar) {
        l.push({ href: '/cobranza', etiqueta: 'Revisar cobranza', icono: <PaymentsIcon /> });
      }
      if (puedeDarClase) {
        l.push({ href: '/aula', etiqueta: 'Mi aula', icono: <SchoolIcon /> });
      }
      if (puedeGestionarVisitas) {
        l.push({ href: '/visitas', etiqueta: 'Registrar una visita', icono: <BadgeIcon /> });
      }
      if (puedeVerAsistencia) {
        l.push({ href: '/asistencia', etiqueta: 'Asistencia de hoy', icono: <FactCheckIcon /> });
      }
      // Cada papel pone primero lo suyo; lo demás conserva el orden de urgencia.
      const orden = ORDEN_ATAJOS[rolPortada ?? ''] ?? [];
      const peso = (href: string) => {
        const i = orden.indexOf(href);
        return i === -1 ? orden.length : i;
      };
      const unicos = l.filter((a, i) => l.findIndex((b) => b.href === a.href) === i);
      unicos.sort((a, b) => peso(a.href) - peso(b.href));
      // Cuatro es el tope: una fila de atajos más larga deja de ser un atajo
      // y se convierte en un segundo menú peor que el de la izquierda.
      return unicos.slice(0, 4);
    },
    [
      rolPortada,
      permisos.puedeCobrarColegiaturas,
      permisos.puedeAdministrarColegiaturas,
      permisos.puedeVerJustificantes,
      permisos.puedeGestionarAlumnos,
      permisos.puedePublicarBoletas,
      permisos.puedeVerBoletasNoPublicadas,
      permisos.puedeVerCatalogoMaterias,
      esTutor,
      permisos.puedeOperarCaseta,
      puedeVerAsistencia,
      puedeGestionarVisitas,
      puedeDarClase,
      puedeCobrar,
      puedeVerInasistencia,
      puedeVerColaAvisos,
      avisosRotos,
    ],
  );

  /* ── Puertas: acción secundaria, y con confirmación ─────────────────── */

  const sitios = dato(datos.sitios);

  async function abrir(puertaId: string, nombre: string, sitio: string) {
    const r = await confirmar({
      titulo: `¿Abrir ${nombre}?`,
      descripcion: (
        <>
          Se manda la orden de apertura a <strong>{nombre}</strong>, en {sitio}. La puerta se
          abre físicamente y cualquiera que esté delante puede pasar.
        </>
      ),
      advertencia: 'Queda registrado en la bitácora con tu usuario y la hora.',
      textoConfirmar: 'Abrir la puerta',
    });
    if (!r.confirmado) return;

    setAbriendo(puertaId);
    try {
      await api.abrirPuerta([puertaId]);
      aviso.exito(`Se envió la apertura de ${nombre}.`);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setAbriendo(null);
    }
  }

  /* ── Pintura ────────────────────────────────────────────────────────── */

  const saludo = nombreDePila(usuario?.nombre);
  const hoy = fechaLarga(new Date(), { conAno: false });
  const finDeSemana = esFinDeSemana();
  const hola = saludo ? `Hola, ${saludo}. ` : '';
  const descripcion = esTutor
    ? `${hola}Todo lo de abajo es de tu familia, no del colegio entero.`
    : rolPortada && LEMA_PAPEL[rolPortada]
      ? `${hola}${LEMA_PAPEL[rolPortada]}`
      : esDocentePuro
      ? `${saludo ? `Hola, ${saludo}. ` : ''}Cómo van tus grupos hoy y lo que hay que atender.`
      : `${saludo ? `Hola, ${saludo}. ` : ''}Cómo va el plantel y lo que hay que atender hoy.`;

  /** Para el resumen junto al título de «Requiere atención». */
  const urgentes = alertas.filter((a) => a.severidad === 'error').length;
  const porRevisar = alertas.length - urgentes;

  return (
    <Pagina
      titulo="Panel"
      descripcion={
        <>
          <Box
            component="span"
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.5,
              mb: 0.25,
              color: 'var(--ae-texto)',
              fontWeight: 600,
              '&::first-letter': { textTransform: 'uppercase' },
            }}
          >
            <EventIcon sx={{ fontSize: 16, color: 'var(--ae-texto-tenue)' }} aria-hidden />
            {hoy}
            {finDeSemana && !esTutor ? ' · fin de semana' : ''}
          </Box>
          {descripcion}
        </>
      }
      acciones={
        <Stack direction="row" spacing={1} alignItems="center">
          {/* Siempre pintado, con su ancho reservado: al aparecer «Datos de las 4:06 a. m.» empujaba el
              botón «Actualizar» 127 px a la izquierda (CLS del 04-12-2026). */}
          <Typography
            variant="caption"
            sx={{ color: 'var(--ae-texto-tenue)', minWidth: 132, textAlign: 'right' }}
            role="status"
            aria-live="polite"
          >
            {actualizadoEn
              ? refrescando
                ? 'Actualizando…'
                : `Datos de las ${hora(actualizadoEn.toISOString())}`
              : ' '}
          </Typography>
          <Button
            variant="outlined"
            startIcon={<RefreshIcon />}
            onClick={() => setIntento((n) => n + 1)}
            disabled={cargando || refrescando}
          >
            Actualizar
          </Button>
        </Stack>
      }
    >
      {/* ══ 1. CÓMO VA EL DÍA ═══════════════════════════════════════════
          Los indicadores van primero. Son una sola fila en escritorio y no
          tapan nada: la bandeja de pendientes queda justo debajo, a la vista
          sin bajar. Antes iban después de las alertas, y una mañana con
          lectores mudos y ausentes dejaba los números a tres pantallas de
          distancia en el móvil — que es justo cuando el director los busca. */}
      <Seccion
        titulo={esTutor ? 'Tu familia hoy' : esDocentePuro ? 'Tus grupos hoy' : 'El plantel hoy'}
        descripcion={
          esTutor
            ? 'Contado solo sobre tus hijos.'
            : 'El día se corta en la zona horaria del colegio, no en la del servidor.'
        }
      >
        {/* Las mismas tarjetas, en modo carga: el juego lo deciden los permisos, no los datos, así que el
            esqueleto ya tiene el número y el alto finales y nada se mueve al llegar (CLS 0.18 con
            cuatro esqueletos que se volvían cinco tarjetas). */}
        <FilaKpis>
          {tarjetas.map((t) => (
            <Kpi key={t.etiqueta} {...t} cargando={cargando} />
          ))}
        </FilaKpis>
      </Seccion>

      {/* ══ 2. A DÓNDE IR AHORA ═════════════════════════════════════════ */}
      {atajos.length > 0 && (
        <Stack
          // En el teléfono van una debajo de otra y del mismo ancho (capataz `botones-apilados-desparejos`: 145 a
          // 181 px según el rótulo); desde 600 px, en fila.
          direction={{ xs: 'column', sm: 'row' }}
          spacing={0}
          sx={{
            flexWrap: 'wrap',
            gap: 1,
            '& > .MuiButton-root': { width: { xs: '100%', sm: 'auto' }, justifyContent: { xs: 'flex-start', sm: 'center' } },
          }}
        >
          {atajos.map((a, i) => (
            <Button
              key={a.href}
              component={Link}
              href={a.href}
              variant={i === 0 ? 'contained' : 'outlined'}
              startIcon={a.icono}
            >
              {a.etiqueta}
            </Button>
          ))}
        </Stack>
      )}

      {/* ══ 3. LO QUE HAY QUE ATENDER ═══════════════════════════════════
          Si el rol no puede consultar NINGUNA de las fuentes de alerta —el
          caso del docente y el de recepción— la sección entera desaparece.
          Una cabecera «Requiere atención» permanentemente vacía enseña a no
          mirarla, y el día que traiga algo tampoco se mirará. */}
      {(hayFuentesDeAlerta || fallos.length > 0) && (
        <Seccion
          titulo="Requiere atención"
          descripcion="Lo que no se ve solo: lectores callados, rostros caducados y plazos legales."
          acciones={
            !cargando && alertas.length > 0 ? (
              <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', gap: 0.75 }}>
                {urgentes > 0 && (
                  <Chip
                    size="small"
                    color="error"
                    label={`${urgentes} ${plural(urgentes, 'urgente', 'urgentes')}`}
                  />
                )}
                {porRevisar > 0 && (
                  <Chip
                    size="small"
                    variant="outlined"
                    label={`${porRevisar} por revisar`}
                  />
                )}
              </Stack>
            ) : undefined
          }
        >
          {cargando && <Cargando etiqueta="Buscando pendientes…" alto={80} />}

          {!cargando && alertas.length === 0 && revisado.length > 0 && (
            <Alert severity="success" icon={<CheckCircleIcon />}>
              <AlertTitle>Nada pendiente ahora mismo</AlertTitle>
              {/* Solo se afirma lo que se comprobó. */}
              {frase(revisado)}
            </Alert>
          )}

          {!cargando && alertas.map((a) => <AlertaDelPanel key={a.clave} a={a} />)}

          {/* Un fallo de red en una tarjeta no debe tumbar la portada, pero
              tampoco puede desaparecer: quien mira tiene que saber que ese
              número está viejo. */}
          {fallos.map((f) => (
            <EstadoError
              key={f.clave}
              error={f.error}
              onReintentar={() => setIntento((n) => n + 1)}
            />
          ))}
        </Seccion>
      )}

      {/* ══ 4. PUERTAS: SECUNDARIO, A PROPÓSITO ═════════════════════════ */}
      {puedeAbrirPuertas && !primeraCargaPendiente && (
        <Seccion
          titulo="Abrir una puerta a distancia"
          descripcion="Para cuando alguien se queda fuera. El sentido de cada puerta y el inventario se configuran en Acceso."
          acciones={
            <Button component={Link} href="/acceso" size="small">
              Ir a Acceso
            </Button>
          }
        >
          {datos.sitios.estado === 'cargando' && <Cargando etiqueta="Buscando puertas…" alto={60} />}

          {sitios !== null && sitios.length === 0 && (
            <EstadoVacio
              titulo="Todavía no hay puertas en el inventario"
              descripcion="El inventario de sitios y puertas se copia desde Hik-Connect. Hasta que se espeje no hay nada que abrir desde aquí."
              icono={<DoorIcon />}
              accion={
                puedeHacerOnboarding ? (
                  <Button variant="outlined" component={Link} href="/onboarding">
                    Espejar el inventario
                  </Button>
                ) : (
                  <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                    Lo hace dirección desde Onboarding.
                  </Typography>
                )
              }
            />
          )}

          {sitios !== null && sitios.length > 0 && (
            <Card>
              <CardContent>
                <Stack spacing={2} divider={<Divider flexItem />}>
                  {sitios.map((s) => (
                    <Box key={s.id}>
                      <Stack
                        direction="row"
                        spacing={1}
                        alignItems="center"
                        sx={{ mb: 1.5, flexWrap: 'wrap', gap: 1 }}
                      >
                        <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>
                          {s.nombre}
                        </Typography>
                        <Chip
                          size="small"
                          variant="outlined"
                          label={
                            s.puertas.length === 1 ? '1 puerta' : `${s.puertas.length} puertas`
                          }
                        />
                      </Stack>
                      {/* En el teléfono, una debajo de otra y del mismo ancho (capataz: «botones apilados
                          desparejos»); desde 600 px, en fila. */}
                      <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ flexWrap: 'wrap', gap: 1 }}>
                        {s.puertas.map((p) => (
                          <Button
                            key={p.id}
                            variant="outlined"
                            startIcon={<DoorIcon />}
                            sx={{ justifyContent: { xs: 'flex-start', sm: 'center' } }}
                            disabled={abriendo === p.id}
                            onClick={() => void abrir(p.id, p.nombre, s.nombre)}
                          >
                            {abriendo === p.id ? 'Abriendo…' : p.nombre}
                          </Button>
                        ))}
                      </Stack>
                    </Box>
                  ))}
                </Stack>
              </CardContent>
            </Card>
          )}
        </Seccion>
      )}

      {/* ══ 5. PIE ══════════════════════════════════════════════════════
          El cambio de contraseña VIVÍA aquí, incrustado en la portada. Se
          mudó a `/cuenta`. Lo suyo sería colgarlo del menú del avatar, pero
          ese menú es de `components/navegacion.tsx` y no es de esta oleada:
          mientras tanto, este enlace. */}
      {!primeraCargaPendiente && (
        <Box>
          <Button
            component={Link}
            href="/cuenta"
            size="small"
            startIcon={<LockResetIcon />}
            sx={{ color: 'var(--ae-texto-suave)' }}
          >
            Cambiar mi contraseña
          </Button>
        </Box>
      )}
    </Pagina>
  );
}

/** «4622 minutos» no se lee. «3 días» sí. */
function formatearSilencio(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 48) return horas === 1 ? '1 hora' : `${horas} horas`;
  const dias = Math.floor(horas / 24);
  return `${dias} días`;
}
