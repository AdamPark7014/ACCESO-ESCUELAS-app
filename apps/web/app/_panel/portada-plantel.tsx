'use client';

import * as React from 'react';
import { Alert, AlertTitle, Box, Button, Chip, Stack, Typography } from '@mui/material';
import Link from 'next/link';

import RefreshIcon from '@mui/icons-material/Refresh';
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
import LockResetIcon from '@mui/icons-material/LockResetOutlined';
import PersonOffIcon from '@mui/icons-material/PersonOffOutlined';
import CampaignIcon from '@mui/icons-material/CampaignOutlined';
import ScienceIcon from '@mui/icons-material/ScienceOutlined';
import EventIcon from '@mui/icons-material/EventOutlined';
import ReceiptIcon from '@mui/icons-material/ReceiptLongOutlined';
import RuleIcon from '@mui/icons-material/RuleOutlined';
import FamilyIcon from '@mui/icons-material/FamilyRestroomOutlined';

import type {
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
  avisosEscolares,
  gobiernoPadron,
  colegiaturas,
  inasistenciaEscolar,
  normalizarError,
  panelDinero,
  panelPortada,
  type Conexion,
  type CorteDeCaja,
  type ReporteColegio,
  type ResumenColaAvisos,
  type ResumenInasistencia,
  type TotalesDeCobranza,
} from '../../lib/api';
/*
 * El dinero se importa de `/cobranza`, no se vuelve a sumar: `desdeSobre` traduce los agregados del servidor y
 * `cobradoDeVerdadCentavos` hace la resta de lo simulado. Las dos viven en la pantalla de cobranza y están
 * cubiertas por sus pruebas, que es la razón de que el panel y `/cobranza` no puedan discrepar.
 */
import { cobradoDeVerdadCentavos, desdeSobre } from '../cobranza/_piezas/dinero';
import {
  ordenarAusentes,
  porLlamar,
  sinPasosEseDia,
  titular,
} from '../inasistencia/_piezas/ausentes';
import { useUsuario } from '../../components/sesion-guard';
import {
  Cargando,
  EstadoError,
  FilaKpis,
  Kpi,
  Pagina,
  Seccion,
  usePermisos,
  type PropsKpi,
} from '../../components/ui';
import { numero, pesos } from '../../lib/formato';
import { useJornada } from '../../lib/jornada';
import { nombreDePila } from '../../lib/nombre';
import { esFinDeSemana, fechaCorta, fechaEscolarDeHoy, fechaLarga, hhmmLegible, hora } from '../../lib/reloj';

import { Alerta, AlertaDelPanel, ordenarAlertas } from './alertas';
import {
  CARGANDO,
  dato,
  esHoy,
  formatearSilencio,
  frase,
  plural,
  saludoDelDia,
  suscribirRefresco,
  type Traido,
} from './comun';
import { cierreDeEntrada, yaCerroLaEntrada } from './jornada-docente';
import { PuertasADistancia } from './puertas';

/* ══════════════════════════════════════════════════════════════════════════
   LA PORTADA DEL PLANTEL (administración, dirección, rectoría, prefectura, caseta, recepción,
   caja, control escolar y orientación)

   Tres cosas que no se negocian, y por las que existe cada bloque de abajo:

   1. **Cada número lleva a su lista.** «Pasos de hoy» abre las entradas; «Colegiaturas vencidas», las
      colegiaturas. Una cifra que no se puede pulsar obliga a buscar la pantalla en el menú.
   2. **Las tarjetas no desaparecen en silencio.** El juego de indicadores lo decide `usePermisos` ANTES de
      llamar, así que cada rol ve siempre la misma portada y no hay 403 en la consola.
   3. **Lo más valioso va primero.** Un lector callado, un rostro caducado y un plazo legal a punto de vencer
      son las tres cosas por las que alguien paga esto: «Requiere atención» va debajo de los números, a la
      vista sin bajar.

   Un torniquete de salida está legítimamente mudo toda la mañana: pintarlo como avería enseña a la escuela
   a ignorar la alerta. Por eso NUNCA se dice «averiado»: se enseña el `motivo` que calcula el dominio
   (`escuela/dominio/salud-puertas.ts`), que distingue «el plantel está en calma» de «el plantel registra
   pasos por otras puertas y esta lleva rato muda».

   Los tutores no pasan por aquí (su portada es `/familia`), ni los docentes (`PortadaDocente`) ni los
   alumnos (`PortadaAlumno`): `page.tsx` reparte.
   ══════════════════════════════════════════════════════════════════════════ */

interface Datos {
  resumen: Traido<ResumenTenant>;
  salud: Traido<SaludEscuela>;
  /** Los mismos conteos que `/alumnos`, ya recortados a lo que dirige quien mira. */
  padron: Traido<Awaited<ReturnType<typeof gobiernoPadron.resumen>>>;
  puertas: Traido<SaludPuerta[]>;
  reenrolamiento: Traido<ReenrolamientoPendiente>;
  arco: Traido<SolicitudArcoConReloj[]>;
  visitas: Traido<Visita[]>;
  conexion: Traido<Conexion>;
  /** La pregunta de las 8:30, con nombres. */
  inasistencia: Traido<ResumenInasistencia>;
  /** Si los avisos salen o se atascan. */
  colaAvisos: Traido<ResumenColaAvisos>;
  /** El dinero en centavos, del mismo sitio que `/cobranza`. */
  dinero: Traido<TotalesDeCobranza>;
  /** Colegiaturas del colegio (no la cuota de la plataforma): cobrado del mes y vencido. */
  colegio: Traido<ReporteColegio>;
  /** Lo cobrado hoy en la ventanilla: el número de la caja. */
  corte: Traido<CorteDeCaja>;
}

const TODO_CARGANDO: Datos = {
  resumen: CARGANDO,
  salud: CARGANDO,
  padron: CARGANDO,
  puertas: CARGANDO,
  reenrolamiento: CARGANDO,
  arco: CARGANDO,
  visitas: CARGANDO,
  conexion: CARGANDO,
  inasistencia: CARGANDO,
  colaAvisos: CARGANDO,
  dinero: CARGANDO,
  colegio: CARGANDO,
  corte: CARGANDO,
};

/** Cómo se llama, para quien lee, lo que no se pudo traer. */
const DE_QUE_FALLO: Record<keyof Datos, string> = {
  resumen: 'los números del día',
  salud: 'la configuración del servidor',
  padron: 'los rostros por autorizar',
  puertas: 'los lectores',
  reenrolamiento: 'los rostros por volver a enrolar',
  arco: 'los plazos de privacidad',
  visitas: 'las visitas',
  conexion: 'Hik-Connect',
  inasistencia: 'las faltas de hoy',
  colaAvisos: 'la cola de avisos',
  dinero: 'la cobranza',
  colegio: 'las colegiaturas',
  corte: 'el corte de caja',
};

/** Cuántos nombres caben en una alerta antes de dejar de ser una alerta. */
const NOMBRES_EN_LA_ALERTA = 8;

/** Lo primero de cada papel de un solo ámbito, en orden. */
const ORDEN_ATAJOS: Record<string, string[]> = {
  CAJA: ['/colegiaturas'],
  PREFECTO: ['/inasistencia', '/justificantes', '/caseta', '/asistencia'],
  ORIENTADOR: ['/inasistencia', '/justificantes', '/asistencia'],
  CONTROL_ESCOLAR: ['/alumnos', '/asistencia'],
  RECTOR: ['/inasistencia', '/colegiaturas', '/cobranza'],
  RECEPCION: ['/visitas', '/caseta', '/inasistencia', '/justificantes'],
  OPERADOR: ['/caseta', '/visitas', '/asistencia', '/inasistencia'],
};

/** La frase de la portada para cada papel: qué viene a resolver aquí. */
const LEMA_PAPEL: Record<string, string> = {
  CAJA: 'Cobros del día, pagos en caja y estados de cuenta.',
  PREFECTO: 'Entradas, faltas, retardos y justificantes de hoy.',
  ORIENTADOR: 'Faltas, justificantes y los alumnos que necesitan seguimiento.',
  CONTROL_ESCOLAR: 'Inscripciones, grupos y expedientes.',
  RECTOR: 'Cómo va la institución hoy: entradas, faltas y cobranza.',
  RECEPCION: 'Visitas de hoy, quién está dentro y quién faltó.',
  OPERADOR: 'La caseta, las puertas y los lectores del plantel.',
};

/** El canal como lo diría una persona: «inapp» es jerga nuestra. Mismos nombres que en Cola de avisos. */
const CANAL_LEGIBLE: Record<string, string> = {
  INAPP: 'app y portal',
  CORREO: 'correo',
  WHATSAPP: 'WhatsApp',
  SMS: 'SMS',
};

export function PortadaPlantel() {
  const usuario = useUsuario();
  const permisos = usePermisos();

  const tenantId = usuario?.tenantId ?? '';
  const [datos, setDatos] = React.useState<Datos>(TODO_CARGANDO);
  const [actualizadoEn, setActualizadoEn] = React.useState<Date | null>(null);
  const [intento, setIntento] = React.useState(0);
  const [refrescando, setRefrescando] = React.useState(false);
  const hayDatosRef = React.useRef(false);

  const actualizadoRef = React.useRef<Date | null>(null);
  actualizadoRef.current = actualizadoEn;
  React.useEffect(
    () =>
      suscribirRefresco(
        () => setIntento((n) => n + 1),
        () => !actualizadoRef.current || Date.now() - actualizadoRef.current.getTime() > 5 * 60 * 1000,
      ),
    [],
  );

  const {
    puedeVerAcceso,
    puedeAbrirPuertas,
    puedeGestionarAlumnos,
    puedeVerPrivacidad,
    puedeResolverArco,
    puedeCobrar,
    puedeGestionarVisitas,
    puedeHacerOnboarding,
    puedeVerAsistencia,
    puedeVerInasistencia,
    puedeVerColaAvisos,
    puedeVerCargos,
  } = permisos;

  // La salud de puertas y el reenrolamiento comparten roles con el acceso, pero la API niega la lista a quien no
  // ve el estado del rostro (prefectura y caja entran como operación): pedirla solo dejaba un 403 en la consola.
  const puedeVerReenrolamiento = permisos.puedeVerSaludLectores && permisos.puedeVerEstadoBiometrico;
  // El reporte del mes es de quien administra el dinero; caja cobra en ventanilla y no lo pide.
  const puedeVerColegiaturas = permisos.puedeAdministrarColegiaturas;
  // El corte del día es de quien cobra en ventanilla sin administrar el dinero (caja); administración ve el del mes.
  const puedeVerCorte = permisos.puedeCobrarColegiaturas && !permisos.puedeAdministrarColegiaturas;
  /** El papel de quien mira: decide el orden de los atajos y la frase de arriba. */
  const rolPortada = usuario?.rol ?? null;

  /**
   * ¿Este rol puede consultar alguna fuente de alerta? Se calcula de los permisos y no de las peticiones, para que
   * la sección no parpadee: «Requiere atención · Buscando pendientes…» medio segundo y luego el hueco desaparecía.
   */
  const hayFuentesDeAlerta =
    puedeVerAcceso ||
    puedeVerReenrolamiento ||
    puedeVerPrivacidad ||
    permisos.puedeVerSaludLectores ||
    puedeVerInasistencia ||
    puedeVerColaAvisos ||
    // La salud del servidor solo da una alerta (la configuración del despliegue) y solo a quien puede arreglarla.
    (puedeGestionarAlumnos && puedeHacerOnboarding);

  React.useEffect(() => {
    if (!tenantId) return;
    let vivo = true;
    // Solo la primera carga vacía la pantalla: un refresco deja los datos viejos a la vista hasta que llegan los
    // nuevos, o el panel parpadea a esqueletos delante del director cada vez que se actualiza solo.
    if (!hayDatosRef.current) setDatos(TODO_CARGANDO);
    else setRefrescando(true);

    /**
     * Pide solo si el rol puede. No basta con envolver la llamada en un `catch` que se traga el 403: el 403 igual
     * queda en la consola del navegador, en la bitácora del servidor y en la pestaña de red que el cliente abre
     * justo en la demo.
     */
    function pedir<T>(permitido: boolean, f: () => Promise<T>): Promise<Traido<T>> {
      if (!permitido) return Promise.resolve<Traido<T>>({ estado: 'vedado' });
      return f().then(
        (d): Traido<T> => ({ estado: 'listo', dato: d }),
        (error: unknown): Traido<T> => ({ estado: 'falló', error }),
      );
    }

    Promise.all([
      // El resumen lo pueden pedir todos los roles de plantel (`ResumenController`).
      pedir(true, () => panelPortada.resumen(tenantId)),
      // De aquí solo se usan las advertencias del servidor, y solo las ve quien puede arreglarlas.
      pedir(puedeGestionarAlumnos && puedeHacerOnboarding, () => panelPortada.salud()),
      pedir(puedeGestionarAlumnos, () => gobiernoPadron.resumen(tenantId)),
      pedir(puedeVerAcceso, () => api.saludPuertas()),
      pedir(puedeVerReenrolamiento, () => panelPortada.reenrolamiento(tenantId)),
      pedir(puedeVerPrivacidad, () => panelPortada.arco(tenantId)),
      pedir(puedeGestionarVisitas, () => panelPortada.visitas(tenantId)),
      pedir(permisos.puedeVerSaludLectores, () => api.conexion()),
      // Sin fecha: el servidor resuelve «hoy» en la zona del plantel, que es lo que ya hace bien y lo que el
      // navegador no debe adivinar.
      pedir(puedeVerInasistencia, () => inasistenciaEscolar.resumen(tenantId)),
      pedir(puedeVerColaAvisos, () => avisosEscolares.cola(tenantId)),
      // `puedeVerCargos` es quién puede pedirlo; `puedeCobrar`, quién lo va a ver pintado.
      pedir(puedeVerCargos && puedeCobrar, () => panelDinero.totales(tenantId)),
      // Colegiaturas: lo que de verdad cobra el colegio. Del día 1 del mes a mañana.
      pedir(puedeVerColegiaturas, () => {
        const hoy = new Date();
        const inicio = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
        const manana = new Date(hoy.getTime() + 86_400_000);
        return colegiaturas.reporte(tenantId, inicio.toISOString(), manana.toISOString());
      }),
      pedir(puedeVerCorte, () => colegiaturas.corte(tenantId)),
    ]).then(
      ([
        resumen,
        salud,
        padron,
        puertas,
        reenrolamiento,
        arco,
        visitas,
        conexion,
        inasistencia,
        colaAvisos,
        dinero,
        colegio,
        corte,
      ]) => {
        if (!vivo) return;
        setDatos({
          resumen,
          salud,
          padron,
          puertas,
          reenrolamiento,
          arco,
          visitas,
          conexion,
          inasistencia,
          colaAvisos,
          dinero,
          colegio,
          corte,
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
    puedeGestionarAlumnos,
    puedeVerPrivacidad,
    puedeGestionarVisitas,
    permisos.puedeVerSaludLectores,
    puedeVerReenrolamiento,
    puedeVerInasistencia,
    puedeVerColaAvisos,
    puedeVerCargos,
    puedeCobrar,
    puedeVerColegiaturas,
    puedeVerCorte,
  ]);

  const cargando = datos.resumen.estado === 'cargando';
  /* Mientras llega cualquier fuente de la primera carga, lo que va debajo de «Requiere atención» (puertas y pie)
     espera: las alertas llegan en número variable y lo empujaban hacia abajo (capataz: «salto-de-diseno»). Algo que
     aparece abajo no brinca; algo que baja, sí. Solo en la primera carga: al refrescar no se esconde. */
  const primeraCargaPendiente = Object.values(datos).some((d) => d.estado === 'cargando');

  /* ── La hora a la que cierra la entrada ─────────────────────────────── */

  // Antes de que cierre la entrada «sin registro» no es una falta: nadie ha tenido tiempo de llegar. Se lee la
  // jornada (la puede pedir cualquier rol del plantel) para poder decirlo con la hora.
  const { jornada } = useJornada(tenantId || null);
  const cierre = React.useMemo(
    () => cierreDeEntrada(jornada, jornada?.niveles.map((n) => n.nivel) ?? []),
    [jornada],
  );
  const yaCerro = yaCerroLaEntrada(cierre);

  /* ── Datos derivados ────────────────────────────────────────────────── */

  const resumen = dato(datos.resumen);
  const salud = dato(datos.salud);
  const padron = dato(datos.padron);

  const visitasHoy = React.useMemo(() => {
    const lista = dato(datos.visitas);
    if (!lista) return null;
    return lista.filter((v) => esHoy(v.desde) && v.estado !== 'CANCELADA');
  }, [datos.visitas]);

  const visitasAhora = React.useMemo(() => {
    if (!visitasHoy) return null;
    const ahora = Date.now();
    return visitasHoy.filter((v) => Date.parse(v.desde) <= ahora && ahora <= Date.parse(v.hasta)).length;
  }, [visitasHoy]);

  const inasistencia = dato(datos.inasistencia);

  /**
   * Un día sin ni un solo paso no prueba ninguna falta (B-20): es la regla de Entradas, y aquí también.
   * «Faltaron hoy 292» contra «no pinta 292 faltas» eran dos definiciones de la misma palabra.
   */
  const sinPasos = sinPasosEseDia(inasistencia);

  /**
   * Alumnos sin clases hoy (vacaciones, puente). Un cero de faltas en esos días no dice que todos entraron: con 283
   * entradas de 292 el Panel decía «hoy todos tienen registro de entrada» (capataz, 28-12-2026).
   */
  const sinClasesHoy = inasistencia?.descartes?.DIA_NO_LABORABLE ?? 0;
  const nadieTieneClases = sinClasesHoy > 0 && inasistencia?.alumnos.evaluables === 0;

  /** Todavía no llega la hora de contar faltas: el servidor descartó a todos por «aún no es hora». */
  const aunNoEsHora =
    !!inasistencia &&
    inasistencia.alumnos.evaluables === 0 &&
    (inasistencia.descartes?.AUN_NO_ES_HORA ?? 0) > 0;

  const ausencias = React.useMemo(
    () => (inasistencia && !sinPasosEseDia(inasistencia) ? titular(inasistencia.detalle) : null),
    [inasistencia],
  );

  /**
   * A quién hay que llamar, en el orden de las llamadas. NO es `!avisado`: un `YA_AVISADO` llega con `avisado: false`
   * y esa familia ya está enterada (ver `_piezas/ausentes.ts`).
   */
  const llamadas = React.useMemo(
    () =>
      inasistencia && !sinPasosEseDia(inasistencia) ? ordenarAusentes(porLlamar(inasistencia.detalle)) : [],
    [inasistencia],
  );

  /** Colegiaturas: cobrado del mes y lo vencido por cobrar. */
  const colegio = React.useMemo(() => {
    const r = dato(datos.colegio);
    if (!r) return null;
    const cobradoMes = r.cobrado.reduce((s, m) => s + m.centavos, 0);
    const vencido = r.morosidad.reduce((s, g) => s + g.centavos, 0);
    const alumnosVencidos = r.morosidad.reduce((s, g) => s + g.alumnos, 0);
    return { cobradoMes, vencido, alumnosVencidos, hayMovimiento: cobradoMes > 0 || vencido > 0 };
  }, [datos.colegio]);

  const totalesDinero = React.useMemo(() => {
    const t = dato(datos.dinero);
    return t ? desdeSobre(t) : null;
  }, [datos.dinero]);

  /** Avisos que NO llegaron a la familia: fallidos y descartados. Lo PENDIENTE es trabajo en curso, no una avería. */
  const avisosPerdidos = React.useMemo(() => {
    const cola = dato(datos.colaAvisos);
    if (!cola) return null;
    return cola.conteos.filter((c) => c.estado === 'FALLIDO' || c.estado === 'DESCARTADO');
  }, [datos.colaAvisos]);

  const avisosRotos = avisosPerdidos?.reduce((s, c) => s + c.total, 0) ?? 0;

  /* ── Bandeja de pendientes ──────────────────────────────────────────── */

  const alertas = React.useMemo<Alerta[]>(() => {
    const lista: Alerta[] = [];

    // 0. Más alumnos activos que los contratados. Aviso para la dirección; no bloquea nada.
    if (resumen?.excedeContratados && resumen.alumnosContratados != null) {
      lista.push({
        clave: 'contratados',
        severidad: 'info',
        icono: <PeopleIcon />,
        titulo: `${numero(resumen.alumnos)} alumnos activos de ${numero(resumen.alumnosContratados)} contratados`,
        cuerpo: (
          <Typography variant="body2">
            Todo sigue funcionando igual. Cuando quieras, ajusta el plan con quien lleva tu cuenta.
          </Typography>
        ),
      });
    }

    // 1. Lectores mudos. NUNCA se dice «averiado»: se dice lo que el dominio sabe.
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
              <Box component="span" sx={{ fontWeight: 600 }}>
                {dudosas.map((p) => p.nombre).join(', ')}
              </Box>
              .
            </Typography>
          ),
          lista: {
            etiqueta: dudosas.length === 1 ? 'Ver lo que se sabe' : 'Ver lo que se sabe de cada uno',
            contenido: (
              <Stack spacing={1}>
                <Typography variant="body2">
                  Puede ser una avería o algo normal: un torniquete de salida no marca nada hasta la hora de salida.
                </Typography>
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
                      <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                        {p.motivo}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
              </Stack>
            ),
          },
          destino: permisos.puedeVerAlumnos ? { href: '/acceso', etiqueta: 'Revisar el acceso' } : undefined,
        });
      }
    }

    // 2. Rostros que caducaron con el ciclo (ADR-0006). Lista de trabajo, no incidencia: el alumno entra con
    //    credencial alterna.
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
            Mientras tanto entran con credencial alterna
            {conAlterna > 0 ? ` (${numero(conAlterna)} ya la tienen)` : ', que hay que darles de alta'}.
          </Typography>
        ),
        lista: {
          etiqueta: 'Por qué',
          contenido: (
            <Typography variant="body2">
              Su enrolamiento es de un ciclo anterior y caducó al empezar
              {reenrol.ciclo ? ` ${reenrol.ciclo.nombre}` : ' el ciclo nuevo'}.
            </Typography>
          ),
        },
        destino: { href: '/alumnos', etiqueta: 'Ver la lista' },
      });
    }

    // 3. Plazos ARCO. Días HÁBILES, y solo de expedientes vivos: `relojArco()` no mira `ejecutadaEn`, así que una
    //    solicitud ya cerrada seguiría llegando «en riesgo» para siempre (ver `arcoAbierta` en lib/api).
    const arco = dato(datos.arco);
    if (arco) {
      const enRiesgo = arco.filter((s) => arcoAbierta(s.estado) && s.reloj.enRiesgo);
      if (enRiesgo.length > 0) {
        const proxima = enRiesgo
          .map((s) => s.reloj.venceRespuesta)
          .sort()
          .at(0);
        // Con el plazo ya pasado no se puede decir «vence el…»: es una fecha que quedó atrás. Se comparan días
        // escolares, no instantes: el día en que vence todavía es «vence».
        const vencida = proxima ? proxima.slice(0, 10) < fechaEscolarDeHoy() : false;
        lista.push({
          clave: 'arco',
          severidad: 'error',
          icono: <GavelIcon />,
          titulo:
            enRiesgo.length === 1
              ? `Una solicitud de privacidad con el plazo ${vencida ? 'vencido' : 'encima'}`
              : `${enRiesgo.length} solicitudes de privacidad con el plazo ${vencida ? 'vencido o encima' : 'encima'}`,
          cuerpo: (
            <Typography variant="body2">
              {proxima
                ? vencida
                  ? `El plazo para responder venció el ${fechaCorta(proxima)}`
                  : `La más próxima vence el ${fechaCorta(proxima)}`
                : 'Quedan cinco días hábiles o menos'}
              {puedeResolverArco ? '.' : '; dirección es quien la resuelve.'}
            </Typography>
          ),
          lista: {
            etiqueta: 'Cómo cuenta el plazo',
            contenido: (
              <Typography variant="body2">
                La ley cuenta días hábiles. Responder no es lo mismo que conceder: contestar a tiempo ya cumple el
                plazo.
              </Typography>
            ),
          },
          destino: { href: '/privacidad', etiqueta: 'Abrir privacidad' },
        });
      }
    }

    // 4. Hik-Connect sin credenciales. NO es una caída: es configuración nuestra que falta.
    const conexion = dato(datos.conexion);
    const falloConexion = datos.conexion.estado === 'falló' ? normalizarError(datos.conexion.error) : null;
    const sinConfigurar =
      (conexion !== null && !conexion.configurado) || falloConexion?.causa === 'sin-configurar';

    // Que falte configurar la conexión solo se le dice a quien puede arreglarlo: a prefectura o recepción les es ruido.
    if (sinConfigurar) {
      if (puedeHacerOnboarding) {
        lista.push({
          clave: 'hct',
          severidad: 'info',
          icono: <CloudOffIcon />,
          titulo: 'Hik-Connect for Teams todavía no está conectado',
          cuerpo: <Typography variant="body2">Falta configuración en el servidor; no es una caída.</Typography>,
          lista: {
            etiqueta: 'Qué pasa mientras tanto',
            contenido: (
              <Typography variant="body2">
                Sin las credenciales del fabricante no se sincronizan dispositivos ni llegan eventos nuevos. Lo que ya
                está guardado se sigue viendo, y quien administra el servidor la configura.
              </Typography>
            ),
          },
          destino: { href: '/onboarding', etiqueta: 'Ir al alta del colegio' },
        });
      }
    } else if (conexion?.conectado === false) {
      lista.push({
        clave: 'hct-sin-conexion',
        severidad: 'warning',
        icono: <CloudOffIcon />,
        titulo: 'No hay conexión con los torniquetes',
        cuerpo: (
          <Typography variant="body2">
            El sistema de los torniquetes no contesta, así que los pasos de hoy pueden tardar en aparecer aquí. Si sigue
            así en unos minutos, avisa a soporte.
          </Typography>
        ),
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

    /* 5. La pregunta de las 8:30, contestada con nombres. Va con nombres y no con un conteo porque «12 ausencias» no
     * se puede atender: se atiende llamando a doce familias. `porLlamar` NO es `!avisado`: los que sí entran son
     * aquellos a los que el sistema no va a avisar —expediente sin tutor, o un candado que retuvo el aviso—. */
    // Antes de que cierre la entrada, un plantel sin pasos es lo normal de las 7 de la mañana, no una alarma.
    if (sinPasos && inasistencia && yaCerro !== false) {
      lista.push({
        clave: 'sin-pasos',
        severidad: 'info',
        icono: <SensorsOffIcon />,
        titulo: 'Hoy no hay ni un solo paso registrado',
        cuerpo: (
          <Typography variant="body2">
            Lo más probable es que los lectores no estén reportando; por eso no se cuenta ninguna falta.
          </Typography>
        ),
        destino: puedeVerAsistencia ? { href: '/asistencia', etiqueta: 'Ver las entradas' } : undefined,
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
          <Typography variant="body2">
            {hayQueLlamar
              ? 'No les llegará aviso: sin tutor registrado o con el aviso retenido. Toca llamarles.'
              : `${numero(ausencias.yaAvisados)} con aviso hecho y ${numero(ausencias.porAvisar)} por salir en la cola.`}
          </Typography>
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

    /* 6. La cola de avisos atascada. Un aviso FALLIDO o DESCARTADO es una familia que no se enteró. */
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
                  `${numero(c.total)} por ${CANAL_LEGIBLE[c.canal] ?? c.canal.toLowerCase()} ${c.estado === 'FALLIDO' ? 'fallaron' : 'se descartaron'}`,
              )
              .join(' y ')}
            .
          </Typography>
        ),
        lista: {
          etiqueta: 'Qué hacer con cada uno',
          contenido: (
            <Typography variant="body2">
              Un fallo se puede reintentar. Un descarte se dejó de intentar a propósito —sin canal, sin destinatario o
              caducado— y hay que resolverlo a mano.
            </Typography>
          ),
        },
        destino: { href: '/avisos', etiqueta: 'Abrir la cola de avisos' },
      });
    }

    // 7. Advertencias del despliegue (JWT en el valor de ejemplo, etc.). Solo para quien puede arreglarlas.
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

    return ordenarAlertas(lista);
  }, [
    datos.puertas,
    datos.reenrolamiento,
    datos.arco,
    datos.conexion,
    resumen,
    salud,
    ausencias,
    sinPasos,
    inasistencia,
    llamadas,
    avisosPerdidos,
    avisosRotos,
    puedeResolverArco,
    puedeHacerOnboarding,
    puedeVerAsistencia,
    permisos.puedeVerAlumnos,
    yaCerro,
  ]);

  /**
   * Qué se llegó a revisar de verdad, en palabras. Sin esto el «nada pendiente» mentía: a un rol que no puede pedir
   * ni la salud de puertas ni el reenrolamiento le aparecía «los lectores reportan» sin que nadie hubiera mirado.
   * Una tranquilidad que no se ha comprobado es peor que no decir nada.
   */
  const revisado = React.useMemo<string[]>(() => {
    const l: string[] = [];
    if (datos.puertas.estado === 'listo') l.push('los lectores reportan');
    if (datos.reenrolamiento.estado === 'listo') l.push('no falta ningún rostro por enrolar');
    if (datos.arco.estado === 'listo') l.push('no hay plazos legales encima');
    // Solo cuando la lista nominal se pudo leer, y con la hora de contar faltas ya cumplida.
    if (datos.inasistencia.estado === 'listo' && !sinPasos && !aunNoEsHora && !nadieTieneClases) {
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
    aunNoEsHora,
    nadieTieneClases,
  ]);

  /** Solo los fallos de verdad. Un `vedado` no es un error. */
  const fallos = React.useMemo(
    () =>
      (Object.keys(datos) as Array<keyof Datos>)
        .filter((clave) => datos[clave].estado === 'falló')
        .map((clave) => ({ clave, error: (datos[clave] as { error: unknown }).error })),
    [datos],
  );

  /**
   * ¿Se pinta «Requiere atención»? Con fuentes y cargando, sí (el esqueleto reserva el sitio); ya cargado, solo si hay
   * algo que decir: una alerta, lo que se comprobó o un fallo. Un encabezado con la caja vacía debajo es peor que nada.
   */
  const mostrarAtencion =
    (hayFuentesDeAlerta && cargando) || alertas.length > 0 || revisado.length > 0 || fallos.length > 0;

  /* ── Indicadores según quién mira. Cada uno lleva a su lista. ───────── */

  const tarjetas = React.useMemo<PropsKpi[]>(() => {
    const marcajes = resumen?.marcajesHoy ?? null;
    const alumnos = resumen?.alumnos ?? null;

    // Caja no mira torniquetes: su número es el de la ventanilla de cobro.
    const comunes: PropsKpi[] =
      rolPortada === 'CAJA'
        ? []
        : [
            {
              etiqueta: 'Pasos de hoy',
              valor: marcajes !== null ? numero(marcajes) : '—',
              ayuda:
                alumnos !== null
                  ? `entradas y salidas de ${numero(alumnos)} alumnos`
                  : 'entradas y salidas registradas hoy',
              tono: 'permitido',
              icono: <DoorIcon />,
              modulo: 'asistencia',
              href: puedeVerAsistencia ? '/asistencia' : permisos.puedeOperarCaseta ? '/caseta' : undefined,
              etiquetaEnlace: puedeVerAsistencia ? 'Ver las entradas' : 'Abrir la caseta',
              detalle: 'Cada paso por un torniquete cuenta uno: un día completo son dos por alumno, entrada y salida.',
            },
          ];

    // El número de la mañana: quién no ha entrado. Si no se pudo leer, «—» y la ayuda lo dice; un cero aquí es «hoy
    // llegaron todos», que es la mentira más cara de esta pantalla.
    if (puedeVerInasistencia) {
      comunes.push({
        etiqueta: 'Sin registro de entrada',
        valor: aunNoEsHora || nadieTieneClases || !ausencias ? '—' : numero(ausencias.ausencias),
        ayuda: aunNoEsHora
          ? cierre
            ? `aún es temprano: la entrada cierra a las ${hhmmLegible(cierre)}`
            : 'aún es temprano para contar faltas'
          : nadieTieneClases
            ? 'hoy no hay clases: no se cuentan faltas'
          : sinPasos
            ? 'sin ni un paso registrado: no se puede saber quién entró'
            : ausencias
              ? ausencias.ausencias === 0
                ? sinClasesHoy > 0
                  ? 'ninguna falta entre quienes sí tienen clases hoy'
                  : 'hoy no falta nadie'
                : ausencias.porLlamar > 0
                  ? `${numero(ausencias.porLlamar)} sin avisar a la familia`
                  : 'todas las familias ya están avisadas'
              : 'no se pudo leer la inasistencia de hoy',
        tono: !aunNoEsHora && ausencias && ausencias.porLlamar > 0 ? 'aviso' : 'neutro',
        icono: <PersonOffIcon />,
        modulo: 'asistencia',
        href: '/inasistencia',
        etiquetaEnlace: 'Ver quién faltó',
        detalle:
          'Se cuenta después de que cierra la entrada de cada nivel. Un retardo no es una falta, y el alumno con justificante no cuenta.',
      });
    }

    // RECEPCIÓN: la ventanilla. Ni cobranza ni consentimientos; visitas.
    if (puedeGestionarVisitas && !puedeCobrar) {
      return [
        {
          etiqueta: 'Visitas de hoy',
          valor: visitasHoy !== null ? numero(visitasHoy.length) : '—',
          ayuda: plural(visitasHoy?.length ?? null, 'pase programado para hoy', 'pases programados para hoy'),
          icono: <BadgeIcon />,
          modulo: 'acceso',
          href: '/visitas',
          etiquetaEnlace: 'Ver las visitas',
        },
        {
          etiqueta: 'Dentro ahora',
          valor: visitasAhora !== null ? numero(visitasAhora) : '—',
          ayuda: 'con el pase vigente en este momento',
          tono: visitasAhora ? 'permitido' : 'neutro',
          icono: <BadgeIcon />,
          modulo: 'acceso',
          href: '/visitas',
          etiquetaEnlace: 'Ver quién está dentro',
        },
        ...comunes,
        ...(permisos.puedeVerFamilias
          ? [
              {
                etiqueta: 'Alumnos',
                valor: alumnos !== null ? numero(alumnos) : '—',
                ayuda: 'inscritos en el plantel',
                icono: <FamilyIcon />,
                modulo: 'familias' as const,
                href: '/familias',
                etiquetaEnlace: 'Ver las familias',
              },
            ]
          : []),
      ];
    }

    // DIRECCIÓN / ADMINISTRACIÓN / OPERACIÓN: el conjunto. CAJA empieza por lo que cobró hoy.
    const tablero: PropsKpi[] = [...comunes];
    if (puedeVerCorte) {
      const corte = dato(datos.corte);
      const t = corte?.totales ?? null;
      tablero.push({
        etiqueta: 'Cobrado hoy',
        valor: t ? pesos(t.cobradoCentavos) : '—',
        ayuda: t
          ? t.pagos === 0
            ? 'todavía no hay cobros hoy'
            : `${numero(t.pagos)} ${plural(t.pagos, 'cobro', 'cobros')} · ${pesos(t.enCajaCentavos)} en caja y ${pesos(t.enLineaCentavos)} en línea`
          : 'no se pudo leer el corte de hoy',
        tono: t && t.pagos > 0 ? 'exito' : 'neutro',
        icono: <PaymentsIcon />,
        modulo: 'dinero',
        href: '/colegiaturas?vista=corte',
        etiquetaEnlace: 'Ver el corte de caja',
        detalle: 'Lo cobrado en el plantel desde las 00:00 de hoy, por ventanilla y en línea. Las anulaciones se restan en el corte.',
      });
    }
    if (permisos.puedeVerAlumnos || permisos.puedeVerFamilias) {
      tablero.push({
        etiqueta: 'Alumnos',
        valor: alumnos !== null ? numero(alumnos) : '—',
        ayuda: resumen !== null ? `y ${numero(resumen.tutores)} tutores dados de alta` : 'inscritos en el plantel',
        icono: <PeopleIcon />,
        modulo: 'alumnos',
        href: permisos.puedeVerAlumnos ? '/alumnos' : '/familias',
        etiquetaEnlace: permisos.puedeVerAlumnos ? 'Ver el padrón' : 'Ver las familias',
      });
    }

    /*
     * El titular del dinero es el importe, no el conteo de filas: «77 cargos» no dice si son veintitrés mil pesos o
     * setecientos mil. Los centavos vienen de `panelDinero` (el mismo `GET /cobranza/cargos` que `/cobranza`) y no
     * se suman aquí.
     */
    if (cargando && (puedeCobrar || puedeVerColegiaturas)) {
      // Mientras llegan los datos aún no se sabe si el colegio tiene movimiento («Colegiaturas vencidas») o no
      // («Por cobrar»), pero en los dos casos hay UNA tarjeta de dinero: se reserva su sitio.
      tablero.push({
        etiqueta: 'Colegiaturas vencidas',
        valor: '—',
        icono: <PaymentsIcon />,
        modulo: 'dinero',
        href: '/colegiaturas',
        etiquetaEnlace: 'Abrir colegiaturas',
        ayuda: ' ',
      });
    } else if (colegio?.hayMovimiento) {
      tablero.push({
        etiqueta: 'Colegiaturas vencidas',
        valor: pesos(colegio.vencido),
        ayuda: `${numero(colegio.alumnosVencidos)} ${plural(colegio.alumnosVencidos, 'alumno', 'alumnos')} con adeudo · este mes han pagado ${pesos(colegio.cobradoMes)}`,
        tono: colegio.vencido > 0 ? 'aviso' : 'exito',
        icono: <PaymentsIcon />,
        modulo: 'dinero',
        href: '/colegiaturas',
        etiquetaEnlace: 'Abrir colegiaturas',
        detalle:
          'Lo que ya pasó su fecha de pago, sin contar becas. Lo cobrado es del día 1 del mes a hoy, en línea, en caja o por transferencia.',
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
                totalesDinero.vencidoCentavos > 0 ? ` · ${pesos(totalesDinero.vencidoCentavos)} ya vencidos` : ''
              }`
            : 'no se pudo leer la cobranza',
        tono: totalesDinero && totalesDinero.porCobrarCentavos > 0 ? 'aviso' : 'exito',
        icono: <PaymentsIcon />,
        modulo: 'dinero',
        href: '/cobranza',
        etiquetaEnlace: 'Abrir cobranza',
        detalle: 'Pendiente más vencido: la deuda no se borra al pasarse de fecha. No cuenta lo condonado.',
      });

      // Solo aparece si hay simulación, igual que en `/cobranza`: un cargo dado por pagado sin que entrara un peso es
      // idéntico a un cobro en la base, y por eso la resta tiene que llegar hasta aquí.
      if (totalesDinero && totalesDinero.simuladoCargos > 0) {
        tablero.push({
          etiqueta: 'En caja de verdad',
          valor: pesos(cobradoDeVerdadCentavos(totalesDinero)),
          ayuda: `${pesos(totalesDinero.simuladoCentavos)} de lo «cobrado» no entró`,
          tono: 'peligro',
          icono: <ScienceIcon />,
          modulo: 'dinero',
          href: '/cobranza',
          etiquetaEnlace: 'Ver el detalle en cobranza',
          detalle: 'Un cargo se puede dar por pagado sin cobrarlo para probar la plataforma. Mientras esto no sea cero, «cobrado» no es lo que hay en el banco.',
        });
      }
    }

    if (puedeGestionarAlumnos) {
      // Del padrón y no de `/health/escuela`: aquel cuenta todo el colegio y con bajas, y la dirección de un nivel
      // leía «87 de 13 alumnos». Así la cifra es la misma que la lista a la que lleva.
      const sinRostro = padron?.sinAutorizacion ?? null;
      tablero.push({
        etiqueta: 'Rostro por autorizar',
        valor: sinRostro !== null ? numero(sinRostro) : '—',
        ayuda:
          alumnos !== null ? `de ${numero(alumnos)} alumnos; pasan con credencial` : 'sin consentimiento del tutor',
        tono: sinRostro ? 'aviso' : 'exito',
        icono: <FaceRetouchingIcon />,
        modulo: 'privacidad',
        href: '/alumnos?falta=sin-autorizacion',
        etiquetaEnlace: 'Ver a quién le falta',
        detalle:
          'No se puede tratar el rostro de un menor sin el consentimiento escrito de su tutor. Estos alumnos no están bloqueados: entran con credencial alterna.',
      });
    } else if (puedeVerAcceso) {
      // OPERACIÓN no gestiona consentimientos, pero sí le toca el hardware.
      const puertas = dato(datos.puertas);
      const activas = puertas?.filter((p) => p.estado === 'ACTIVA').length ?? null;
      tablero.push({
        etiqueta: 'Lectores reportando',
        valor: activas !== null && puertas ? `${activas}/${puertas.length}` : '—',
        ayuda: 'puertas que registraron pasos hace poco',
        tono: puertas && activas === puertas.length ? 'exito' : 'aviso',
        icono: <FactCheckIcon />,
        modulo: 'acceso',
        // El enlace solo si la pantalla de acceso le abre (recepción no ve el padrón); si no, la caseta.
        href: permisos.puedeVerAlumnos ? '/acceso' : permisos.puedeOperarCaseta ? '/caseta' : undefined,
        etiquetaEnlace: permisos.puedeVerAlumnos ? 'Revisar los lectores' : 'Abrir la caseta',
      });
    }

    return tablero;
  }, [
    rolPortada,
    resumen,
    padron,
    visitasHoy,
    visitasAhora,
    ausencias,
    sinPasos,
    aunNoEsHora,
    cierre,
    totalesDinero,
    colegio,
    datos.puertas,
    puedeCobrar,
    puedeGestionarAlumnos,
    puedeGestionarVisitas,
    puedeVerAcceso,
    puedeVerInasistencia,
    puedeVerAsistencia,
    permisos.puedeOperarCaseta,
    permisos.puedeVerAlumnos,
    permisos.puedeVerFamilias,
    cargando,
    puedeVerColegiaturas,
    puedeVerCorte,
    datos.corte,
  ]);

  /* ── Atajos: a dónde va cada rol después de mirar la portada ────────── */

  const atajos = React.useMemo<Array<{ href: string; etiqueta: string; icono: React.ReactNode }>>(() => {
    const l: Array<{ href: string; etiqueta: string; icono: React.ReactNode }> = [];
    // `/inasistencia` encabeza. El orden de esta lista decide cuáles sobreviven al tope, así que va por urgencia y no
    // por el orden del menú. Los avisos sin entregar no van aquí: ya tienen su botón en «Requiere atención».
    if (puedeVerInasistencia) {
      l.push({ href: '/inasistencia', etiqueta: 'Quién faltó hoy', icono: <PersonOffIcon /> });
    }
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
    if (permisos.puedeOperarCaseta) {
      l.push({ href: '/caseta', etiqueta: 'Abrir la caseta', icono: <DoorIcon /> });
    }
    if (puedeCobrar) {
      l.push({ href: '/cobranza', etiqueta: 'Revisar cobranza', icono: <PaymentsIcon /> });
    }
    if (puedeGestionarVisitas) {
      l.push({ href: '/visitas', etiqueta: 'Registrar una visita', icono: <BadgeIcon /> });
    }
    if (puedeVerAsistencia) {
      l.push({ href: '/asistencia', etiqueta: 'Entradas de hoy', icono: <FactCheckIcon /> });
    }
    // Cada papel pone primero lo suyo; lo demás conserva el orden de urgencia.
    const orden = ORDEN_ATAJOS[rolPortada ?? ''] ?? [];
    const peso = (href: string) => {
      const i = orden.indexOf(href);
      return i === -1 ? orden.length : i;
    };
    const unicos = l.filter((a, i) => l.findIndex((b) => b.href === a.href) === i);
    unicos.sort((a, b) => peso(a.href) - peso(b.href));
    // Cuatro es el tope: una fila de atajos más larga deja de ser un atajo y se convierte en un segundo menú peor
    // que el de la izquierda.
    return unicos.slice(0, 4);
  }, [
    rolPortada,
    permisos.puedeCobrarColegiaturas,
    permisos.puedeAdministrarColegiaturas,
    permisos.puedeVerJustificantes,
    permisos.puedeGestionarAlumnos,
    permisos.puedeOperarCaseta,
    puedeVerAsistencia,
    puedeGestionarVisitas,
    puedeCobrar,
    puedeVerInasistencia,
  ]);

  /* ── Pintura ────────────────────────────────────────────────────────── */

  const saludo = nombreDePila(usuario?.nombre);
  const hoy = fechaLarga(new Date(), { conAno: false });
  const finDeSemana = esFinDeSemana();
  const hola = saludo ? `${saludoDelDia()}, ${saludo}. ` : '';
  const descripcion = `${hola}${
    rolPortada && LEMA_PAPEL[rolPortada] ? LEMA_PAPEL[rolPortada] : 'Cómo va el plantel y lo que hay que atender hoy.'
  }`;

  /** Para el resumen junto al título de «Requiere atención». */
  const urgentes = alertas.filter((a) => a.severidad === 'error').length;
  const porRevisar = alertas.length - urgentes;

  /* Un atajo a donde ya lleva una tarjeta de arriba es el mismo botón dos veces. */
  const atajosUtiles = atajos.filter((a) => !tarjetas.some((k) => k.href?.split('?')[0] === a.href));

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
            {finDeSemana ? ' · fin de semana' : ''}
          </Box>
          {descripcion}
        </>
      }
      acciones={
        // La hora de los datos va en el título del botón y no al lado: «Datos de las 3:38 a. m.» era ruido que
        // nadie pidió y empujaba el botón.
        <Button
          variant="outlined"
          startIcon={<RefreshIcon />}
          onClick={() => setIntento((n) => n + 1)}
          disabled={cargando || refrescando}
          title={actualizadoEn ? `Actualizado a las ${hora(actualizadoEn.toISOString())}` : undefined}
        >
          {refrescando ? 'Actualizando…' : 'Actualizar'}
        </Button>
      }
    >
      {/* ══ 1. CÓMO VA EL DÍA ═══════════════════════════════════════════
          Los indicadores van primero y no tapan nada: la bandeja de pendientes queda justo debajo, a la vista sin
          bajar. Las mismas tarjetas, en modo carga: el juego lo deciden los permisos, no los datos, así que el
          esqueleto ya tiene el número y el alto finales y nada se mueve al llegar. */}
      <Seccion titulo="Hoy en el colegio">
        {/* La ayuda de cada número en 14 px y no en 12: en la portada es la frase que dice qué significa la cifra, y con
            tres o cuatro tarjetas y pocos párrafos era el texto de cuerpo dominante de la pantalla (capataz:
            `canon-cuerpo`, el canon del ERP es 13–14 px). Solo aquí; `Kpi` no se toca para no mover las demás pantallas. */}
        <Box sx={{ '& .ae-kpi-ayuda': { fontSize: 'var(--ae-texto-sm)' } }}>
          <FilaKpis>
            {tarjetas.map((t) => (
              <Kpi key={t.etiqueta} {...t} cargando={cargando} />
            ))}
          </FilaKpis>
        </Box>
      </Seccion>

      {/* ══ 2. A DÓNDE IR AHORA ═════════════════════════════════════════ */}
      {/* Un botón solo no es una fila de atajos: queda huérfano y ya está en el menú. */}
      {atajosUtiles.length > 1 && (
        <Stack
          // En el teléfono van una debajo de otra y del mismo ancho (capataz `botones-apilados-desparejos`); desde
          // 600 px, en fila.
          direction={{ xs: 'column', sm: 'row' }}
          spacing={0}
          sx={{
            flexWrap: 'wrap',
            gap: 1,
            '& > .MuiButton-root': {
              width: { xs: '100%', sm: 'auto' },
              justifyContent: { xs: 'flex-start', sm: 'center' },
            },
          }}
        >
          {atajosUtiles.map((a, i) => (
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
          Si el rol no puede consultar NINGUNA de las fuentes de alerta la sección entera desaparece: una cabecera
          «Requiere atención» permanentemente vacía enseña a no mirarla, y el día que traiga algo tampoco se mirará. */}
      {mostrarAtencion && (
        <Seccion
          titulo="Requiere atención"
          acciones={
            !cargando && alertas.length > 0 ? (
              <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', gap: 0.75 }}>
                {urgentes > 0 && (
                  <Chip size="small" color="error" label={`${urgentes} ${plural(urgentes, 'urgente', 'urgentes')}`} />
                )}
                {porRevisar > 0 && <Chip size="small" variant="outlined" label={`${porRevisar} por revisar`} />}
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

          {/* Un fallo de red en una tarjeta no debe tumbar la portada, pero tampoco puede desaparecer: quien mira
              tiene que saber que ese número está viejo. */}
          {fallos.length > 0 && <FalloDelPanel fallos={fallos} onReintentar={() => setIntento((n) => n + 1)} />}
        </Seccion>
      )}

      {/* ══ 4. PUERTAS: SECUNDARIO, A PROPÓSITO ═════════════════════════ */}
      {puedeAbrirPuertas && !primeraCargaPendiente && (
        <PuertasADistancia puedeHacerOnboarding={puedeHacerOnboarding} />
      )}

      {/* ══ 5. PIE ══════════════════════════════════════════════════════
          El cambio de contraseña vive en `/cuenta`; este enlace es el camino corto desde la portada. */}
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

/**
 * Lo que no se pudo traer, en UN solo aviso.
 *
 * Con el servidor caído fallaban las once fuentes a la vez y salían cuatro o cinco tarjetas iguales («Error del
 * servidor / Vuelve a intentarlo») una debajo de otra. Aquí van juntas: qué números quedaron sin leer y un solo
 * «Reintentar». La sesión vencida sí va aparte: tiene su propia salida (volver a entrar).
 */
function FalloDelPanel({
  fallos,
  onReintentar,
}: {
  fallos: Array<{ clave: keyof Datos; error: unknown }>;
  onReintentar: () => void;
}) {
  const primero = normalizarError(fallos[0]?.error);
  const deSesion = fallos.find((f) => normalizarError(f.error).causa === 'sesion');
  if (deSesion) return <EstadoError error={deSesion.error} onReintentar={onReintentar} />;
  if (fallos.length === 1) return <EstadoError error={fallos[0].error} onReintentar={onReintentar} />;

  const nombres = fallos.map((f) => DE_QUE_FALLO[f.clave]);
  return (
    // El botón va debajo y no en la ranura de la derecha: en el teléfono esa ranura deja el texto en una columna de
    // diez letras.
    <Alert severity="error" role="alert" sx={{ '& .MuiAlert-message': { width: '100%', minWidth: 0 } }}>
      <AlertTitle>No se pudo leer una parte del panel</AlertTitle>
      Sin leer: {nombres.join(', ').replace(/, ([^,]*)$/, ' y $1')}. {primero.mensaje}
      <Box sx={{ mt: 1, ml: -1 }}>
        <Button size="small" startIcon={<RefreshIcon />} onClick={onReintentar}>
          Reintentar
        </Button>
      </Box>
    </Alert>
  );
}
