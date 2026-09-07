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
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import Link from 'next/link';

import RefreshIcon from '@mui/icons-material/Refresh';
import { fechaCorta, fechaEscolarDeHoy, hora } from '../lib/reloj';
import { numero } from '../lib/formato';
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
  normalizarError,
  panelPortada,
  type Conexion,
  type Sitio,
} from '../lib/api';
import { useUsuario } from '../components/sesion-guard';
import {
  Cargando,
  EstadoError,
  EstadoVacio,
  FilaKpis,
  Kpi,
  KpisEsqueleto,
  Pagina,
  Seccion,
  useAviso,
  useConfirmar,
  usePermisos,
  type PropsKpi,
} from '../components/ui';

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
};

/** Una fila de la bandeja de pendientes. */
interface Alerta {
  clave: string;
  /** `peligro` solo para lo que tiene consecuencia legal o de seguridad. */
  severidad: 'error' | 'warning' | 'info';
  icono: React.ReactNode;
  titulo: string;
  cuerpo: React.ReactNode;
  destino?: { href: string; etiqueta: string };
}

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

export default function Panel() {
  const usuario = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const confirmar = useConfirmar();

  const tenantId = usuario?.tenantId ?? '';
  const [datos, setDatos] = React.useState<Datos>(TODO_CARGANDO);
  const [actualizadoEn, setActualizadoEn] = React.useState<Date | null>(null);
  const [intento, setIntento] = React.useState(0);
  const [abriendo, setAbriendo] = React.useState<string | null>(null);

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
  } = permisos;

  /**
   * El reenrolamiento y la salud de puertas comparten roles con el acceso
   * (`ADMIN`, `DIRECTOR`, `OPERADOR`), pero son controladores distintos y
   * conviene que se lea en el sitio donde se decide, no de memoria.
   */
  const puedeVerReenrolamiento = puedeVerAcceso;

  /**
   * Quien da clase y NO lleva la cobranza: el docente. Dirección y
   * administración también dan clase según la matriz, pero su portada es la
   * del plantel entero, no la de sus grupos.
   */
  const esDocentePuro = puedeDarClase && !puedeCobrar;

  /**
   * ¿Este rol puede consultar alguna fuente de alerta?
   *
   * Se calcula de los permisos y no del resultado de las peticiones, para que
   * la sección no parpadee: un docente veía «Requiere atención · Buscando
   * pendientes…» medio segundo y luego el hueco desaparecía.
   */
  const hayFuentesDeAlerta =
    puedeVerAcceso || puedeVerReenrolamiento || puedeVerPrivacidad || puedeGestionarAlumnos;

  React.useEffect(() => {
    if (!tenantId) return;
    let vivo = true;
    setDatos(TODO_CARGANDO);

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
      // El resumen lo pueden pedir los siete roles (ResumenController). Al
      // tutor le llega contado sobre su familia, no sobre el plantel.
      pedir(true, () => panelPortada.resumen(tenantId)),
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
      pedir(esDocentePuro, () => panelPortada.cursos(tenantId)),
      pedir(puedeAbrirPuertas, () => api.sitios()),
      pedir(puedeVerAcceso, () => api.conexion()),
    ]).then(
      ([resumen, salud, puertas, reenrolamiento, arco, visitas, cursos, sitios, conexion]) => {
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
        });
        setActualizadoEn(new Date());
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
  ]);

  const cargando = datos.resumen.estado === 'cargando';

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
   * 2. Ya no hace falta filtrar nada: esta petición solo se hace cuando quien
   *    mira es un DOCENTE puro, y a un DOCENTE `alcanceDe()` de
   *    `aula.controller.ts` le recorta la respuesta con `DocenteCurso` y su
   *    vigencia. Lo que llega YA son sus cursos.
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

  /* ── Bandeja de pendientes ──────────────────────────────────────────── */

  const alertas = React.useMemo<Alerta[]>(() => {
    const lista: Alerta[] = [];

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
            <Stack spacing={1} sx={{ mt: 0.5 }}>
              <Typography variant="body2">
                Puede ser una avería y puede ser normal — un torniquete de salida no marca
                nada hasta la hora de salida. Esto es lo que se sabe de cada uno:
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
                    <Typography
                      variant="body2"
                      sx={{ color: 'var(--ae-texto-suave)' }}
                    >
                      {p.motivo}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            </Stack>
          ),
          destino: { href: '/acceso', etiqueta: 'Revisar el acceso' },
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
          ? { href: '/onboarding', etiqueta: 'Ir a onboarding' }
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

    // 5. Advertencias del despliegue (JWT en el valor de ejemplo, etc.). Solo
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

    return lista;
  }, [datos, salud, puedeResolverArco, puedeHacerOnboarding]);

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
    return l;
  }, [datos.puertas.estado, datos.reenrolamiento.estado, datos.arco.estado]);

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
        {
          etiqueta: 'Por pagar',
          valor:
            resumen?.cargosPendientes !== undefined ? numero(resumen.cargosPendientes) : '—',
          ayuda: plural(
            resumen?.cargosPendientes ?? null,
            'cargo pendiente de tu familia',
            'cargos pendientes de tu familia',
          ),
          tono: resumen && resumen.cargosPendientes > 0 ? 'aviso' : 'neutro',
          icono: <PaymentsIcon />,
        },
      ];
    }

    const comunes: PropsKpi[] = [
      {
        etiqueta: 'Pasos de hoy',
        valor: marcajes !== null ? numero(marcajes) : '—',
        ayuda:
          alumnos !== null
            ? `entradas y salidas de ${numero(alumnos)} alumnos`
            : 'entradas y salidas registradas hoy',
        tono: 'permitido',
        icono: <DoorIcon />,
        detalle:
          'Un marcaje es un paso por un torniquete, no un alumno: un día completo son dos por alumno. El día se corta en la zona horaria del colegio, no en UTC.',
      },
    ];

    // DOCENTE: lo suyo son sus grupos, no el tablero de dirección.
    if (puedeDarClase && !puedeCobrar) {
      return [
        ...comunes,
        {
          etiqueta: 'Mis grupos',
          valor: misGrupos !== null ? numero(misGrupos) : '—',
          ayuda: plural(misGrupos, 'grupo en el que das clase', 'grupos en los que das clase'),
          icono: <GroupsIcon />,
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
        },
        {
          etiqueta: 'Tareas abiertas',
          valor: tareasPorVencer !== null ? numero(tareasPorVencer) : '—',
          ayuda: 'aún sin vencer, en tus cursos',
          tono: tareasPorVencer ? 'aviso' : 'neutro',
          icono: <AssignmentIcon />,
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
      },
    ];

    if (puedeCobrar) {
      tablero.push({
        etiqueta: 'Cargos pendientes',
        valor:
          resumen?.cargosPendientes !== undefined ? numero(resumen.cargosPendientes) : '—',
        ayuda:
          alumnos !== null ? `sobre ${numero(alumnos)} alumnos` : 'sin pagar todavía',
        tono: resumen && resumen.cargosPendientes > 0 ? 'aviso' : 'exito',
        icono: <PaymentsIcon />,
      });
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
      });
    }

    return tablero;
  }, [
    esTutor,
    resumen,
    salud,
    misCursos,
    misGrupos,
    tareasPorVencer,
    visitasHoy,
    visitasAhora,
    datos.puertas,
    puedeCobrar,
    puedeDarClase,
    puedeGestionarAlumnos,
    puedeGestionarVisitas,
    puedeVerAcceso,
  ]);

  /* ── Atajos: a dónde va cada rol después de mirar la portada ────────── */

  const atajos = React.useMemo<Array<{ href: string; etiqueta: string; icono: React.ReactNode }>>(
    () => {
      if (esTutor) {
        return [{ href: '/familia', etiqueta: 'Ir a mi familia', icono: <HomeIcon /> }];
      }
      const l: Array<{ href: string; etiqueta: string; icono: React.ReactNode }> = [];
      if (permisos.puedeOperarCaseta) {
        l.push({ href: '/caseta', etiqueta: 'Abrir la caseta', icono: <DoorIcon /> });
      }
      if (puedeVerAsistencia) {
        l.push({ href: '/asistencia', etiqueta: 'Asistencia de hoy', icono: <FactCheckIcon /> });
      }
      if (puedeGestionarVisitas) {
        l.push({ href: '/visitas', etiqueta: 'Registrar una visita', icono: <BadgeIcon /> });
      }
      if (puedeDarClase) {
        l.push({ href: '/aula', etiqueta: 'Mi aula', icono: <SchoolIcon /> });
      }
      if (puedeCobrar) {
        l.push({ href: '/cobranza', etiqueta: 'Revisar cobranza', icono: <PaymentsIcon /> });
      }
      // Cuatro es el tope: una fila de atajos más larga deja de ser un atajo
      // y se convierte en un segundo menú peor que el de la izquierda.
      return l.slice(0, 4);
    },
    [
      esTutor,
      permisos.puedeOperarCaseta,
      puedeVerAsistencia,
      puedeGestionarVisitas,
      puedeDarClase,
      puedeCobrar,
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

  const saludo = usuario?.nombre?.trim().split(' ')[0];
  const descripcion = esTutor
    ? `${saludo ? `Hola, ${saludo}. ` : ''}Todo lo de abajo es de tu familia, no del colegio entero.`
    : `${saludo ? `Hola, ${saludo}. ` : ''}Lo que hay que atender hoy, y cómo va el plantel.`;

  return (
    <Pagina
      titulo="Panel"
      descripcion={descripcion}
      acciones={
        <Stack direction="row" spacing={1} alignItems="center">
          {actualizadoEn && (
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
              Datos de las {hora(actualizadoEn.toISOString())}
            </Typography>
          )}
          <Button
            variant="outlined"
            startIcon={<RefreshIcon />}
            onClick={() => setIntento((n) => n + 1)}
            disabled={cargando}
          >
            Actualizar
          </Button>
        </Stack>
      }
    >
      {/* ══ 1. LO QUE HAY QUE ATENDER ═══════════════════════════════════
          Si el rol no puede consultar NINGUNA de las fuentes de alerta —el
          caso del docente y el de recepción— la sección entera desaparece.
          Una cabecera «Requiere atención» permanentemente vacía enseña a no
          mirarla, y el día que traiga algo tampoco se mirará. */}
      {(hayFuentesDeAlerta || fallos.length > 0) && (
        <Seccion
          titulo="Requiere atención"
          descripcion="Lo que no se ve solo: lectores callados, rostros caducados y plazos legales."
        >
          {cargando && <Cargando etiqueta="Buscando pendientes…" alto={80} />}

          {!cargando && alertas.length === 0 && revisado.length > 0 && (
            <Alert severity="success" icon={<CheckCircleIcon />}>
              <AlertTitle>Nada pendiente ahora mismo</AlertTitle>
              {/* Solo se afirma lo que se comprobó. */}
              {frase(revisado)}
            </Alert>
          )}

          {!cargando &&
            alertas.map((a) => (
              <Alert key={a.clave} severity={a.severidad} icon={a.icono}>
                <AlertTitle>{a.titulo}</AlertTitle>
                {a.cuerpo}
                {/* El enlace va DEBAJO, no en la ranura `action` de MUI: esa
                    ranura es una columna a la derecha y en 375 px parte
                    «Revisar el acceso» en tres líneas al lado del título. */}
                {a.destino && (
                  <Button
                    size="small"
                    component={Link}
                    href={a.destino.href}
                    endIcon={<ArrowIcon />}
                    sx={{ mt: 1, ml: -1 }}
                  >
                    {a.destino.etiqueta}
                  </Button>
                )}
              </Alert>
            ))}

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

      {/* ══ 2. CÓMO VA EL DÍA ═══════════════════════════════════════════ */}
      <Seccion
        titulo={esTutor ? 'Tu familia hoy' : 'El plantel hoy'}
        descripcion={
          esTutor
            ? 'Contado solo sobre tus hijos.'
            : 'El día se corta en la zona horaria del colegio, no en la del servidor.'
        }
      >
        <FilaKpis>
          {cargando ? (
            <KpisEsqueleto n={4} />
          ) : (
            tarjetas.map((t) => <Kpi key={t.etiqueta} {...t} />)
          )}
        </FilaKpis>
      </Seccion>

      {/* ══ 3. A DÓNDE IR AHORA ═════════════════════════════════════════ */}
      {atajos.length > 0 && (
        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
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

      {/* ══ 4. PUERTAS: SECUNDARIO, A PROPÓSITO ═════════════════════════ */}
      {puedeAbrirPuertas && (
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
                  <Button variant="contained" component={Link} href="/onboarding">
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
                      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
                        {s.puertas.map((p) => (
                          <Button
                            key={p.id}
                            variant="outlined"
                            startIcon={<DoorIcon />}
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
