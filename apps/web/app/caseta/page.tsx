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
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { createTheme, ThemeProvider, useTheme } from '@mui/material/styles';
import SearchIcon from '@mui/icons-material/SearchOutlined';
import ClearIcon from '@mui/icons-material/CloseOutlined';
import RefreshIcon from '@mui/icons-material/Refresh';
import BadgeIcon from '@mui/icons-material/BadgeOutlined';
import CasetaIcon from '@mui/icons-material/DesktopWindowsOutlined';
import FullscreenIcon from '@mui/icons-material/FullscreenOutlined';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExitOutlined';
import WifiOffIcon from '@mui/icons-material/WifiOffOutlined';
import SyncProblemIcon from '@mui/icons-material/SyncProblemOutlined';
import Link from 'next/link';
import type { SentidoPaso } from '@escuela/dominio';
import {
  Cargando,
  EstadoError,
  EstadoVacio,
  FilasEsqueleto,
  Pagina,
  useAviso,
  useConfirmar,
  usePermisos,
  SoloLector,
} from '../../components/ui';
import { crearTema } from '../../components/tema';
import { caseta, asistenciaEscolar, type PasoPorLaPuerta } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';
import { useSegundosDesde, useSondeo } from './sondeo';
import { PanelAlertas } from './_alertas/panel-alertas';
import {
  AnuncioDeUltimoPaso,
  FilaPaso,
  FilaSinPaso,
  TarjetaLector,
  normalizar,
  UltimoPaso,
  type LectorEnPantalla,
} from './piezas';
import {
  ATAJOS,
  UMBRAL_CONGELADA_S,
  atajoDe,
  coincideFiltro,
  frescura,
  resumenDePasos,
  type FiltroPaso,
} from './_piezas/pasos';

/* ══════════════════════════════════════════════════════════════════════════
   LA CASETA

   La pantalla del que está de pie en la puerta.

   ── Para quién es ──

   Un guardia frente a un monitor, a metro y medio, mientras entran
   trescientos niños en veinte minutos. No se sienta, no usa el ratón con
   calma y no tiene tiempo de interpretar nada. Las tres preguntas que hace
   son siempre las mismas:

     1. ¿Quién acaba de pasar?           → la tarjeta grande de arriba.
     2. ¿Ya pasó Fulanito?               → la búsqueda.
     3. Este niño no abre, ¿qué hago?    → abrir la puerta a distancia.

   Y hay una cuarta que él no hace pero es el único que puede contestar:
   ¿está vivo ese lector? Un torniquete muerto y un día sin faltas producen
   exactamente el mismo reporte de asistencia, y para cuando alguien lo nota
   ya hay un papá reclamando. Por eso el estado de los lectores está aquí, en
   la puerta, y no enterrado en un panel de administración.

   ── Por qué se sondea ──

   No hay canal en vivo en el API. Se pregunta cada cinco segundos, con las
   cuatro cautelas que explica `sondeo.ts` (una petición cada vez, pausa con
   la pestaña oculta, parada en errores sin remedio, y el techo de 120
   peticiones por minuto y por IP siempre presente).

   ── Lo que esta pantalla NO hace ──

   No enseña fotos: no existen y no van a existir (ADR-0005). No cierra
   puertas: existe abrir y no existe cerrar (ADR-0010), porque una salida que
   se puede bloquear desde una pantalla es una trampa en una evacuación.
   ══════════════════════════════════════════════════════════════════════════ */

/** Cada 5 s. Es el suelo que fija el límite de peticiones; no bajarlo. */
const CADA_PASOS_MS = 5_000;
/** La salud de un lector cambia despacio; a un minuto sobra y ahorra cuota. */
const CADA_LECTORES_MS = 60_000;
/**
 * Filas de la lista. A esta altura de letra son ya tres pantallas de scroll,
 * y nadie en una caseta baja tres pantallas: quien busca a alguien concreto
 * usa el buscador. Además la lista se repinta cada cinco segundos y no hay
 * razón para repintar doscientas tarjetas que nadie mira.
 */
const MAXIMO_FILAS = 20;

export default function CasetaPage() {
  return (
    <ConDensidadDeCaseta>
      <Caseta />
    </ConDensidadDeCaseta>
  );
}

/**
 * La caseta se queda en densidad cómoda pase lo que pase.
 *
 * No se usa `useDensidad().cambiar()` a propósito: eso escribe la preferencia
 * en el navegador y se la lleva puesta a todas las demás pantallas. Aquí la
 * densidad es una propiedad de ESTA pantalla, no del gusto de nadie, así que
 * se monta un tema propio para este subárbol y se deja intacto lo que el
 * usuario tenga elegido en el resto del panel.
 *
 * El color de marca se hereda del tema de arriba en vez de fijarlo: el día que
 * cada colegio traiga el suyo desde el API, la caseta lo seguirá sin tocar
 * nada. Pasar el `primary.main` ya corregido por `paletaDeMarca` otra vez es
 * inocuo — la corrección solo afecta a la tinta, no al relleno.
 */
/**
 * La norma de quiosco del capataz (04-12-2026; decidida por la coordinación por delegación de Adam, pendiente de su
 * confirmación directa): la caseta se lee de pie y de lejos, así que se mide con SU vara y no con la de un ERP de
 * escritorio: objetivos de 48 px o más, ninguna letra bajo 16 px, cuerpo de 18, contraste de 7:1 en el texto y como mucho
 * cinco tamaños de letra. Los cinco de aquí: 16 (la única letra chica: leyendas y etiquetas), 18 (cuerpo), 22 (apoyo),
 * 36 (título) y 72 (el reloj). El armazón de la app (menú, barras) no entra: es el de todo el producto.
 */
const LETRA_QUIOSCO = { chica: '16px', cuerpo: '18px', apoyo: '22px', titulo: '36px' } as const;

/**
 * Tintas de la caseta con 7:1 o más sobre el papel (#f5f4f0) y sobre blanco. Sustituyen, SOLO dentro de esta pantalla, a los
 * tokens de texto suave y tenue y a los del semáforo (que a 5–6,9:1 cumplen para un ERP pero no para leer de lejos con luz
 * de pasillo). El color sigue significando lo mismo; solo baja de tono.
 */
const TINTAS_QUIOSCO = {
  '--ae-texto-suave': '#3f4a55',
  '--ae-texto-tenue': '#3f4a55',
  '--ae-acceso-permitido': '#14532d',
  '--ae-acceso-denegado': '#991b1b',
  '--ae-acceso-retardo': '#78350f',
  '--ae-acceso-silencioso': '#3f4a55',
  display: 'contents',
} as React.CSSProperties;

function ConDensidadDeCaseta({ children }: { children: React.ReactNode }) {
  const heredado = useTheme();
  const tema = React.useMemo(() => {
    const base = crearTema('comoda', { color: heredado.palette.primary.main });
    /**
     * El objetivo táctil de la caseta, que es más grande que el de «cómoda».
     *
     * `--ae-tactil-caseta` (72 px) está en los tokens con su motivo escrito
     * —«lo que necesita el operador de caseta que teclea sin mirar»— y no lo
     * consumía nadie: la caseta se quedaba en los 56 px de la densidad cómoda.
     *
     * Se aplica aquí, sobre el tema propio de esta pantalla, y no subiendo
     * `comoda` en `tema.ts`: «Cómoda» también la puede elegir cualquiera desde
     * el menú de su cuenta, y engordarle los botones a todo el panel por una
     * necesidad de la puerta sería resolver esto en la capa equivocada.
     */
    return createTheme(base, {
      typography: {
        body1: { fontSize: LETRA_QUIOSCO.cuerpo },
        body2: { fontSize: LETRA_QUIOSCO.cuerpo },
        subtitle1: { fontSize: LETRA_QUIOSCO.cuerpo },
        subtitle2: { fontSize: LETRA_QUIOSCO.cuerpo },
        button: { fontSize: LETRA_QUIOSCO.cuerpo },
        caption: { fontSize: LETRA_QUIOSCO.chica },
        overline: { fontSize: LETRA_QUIOSCO.chica },
        h3: { fontSize: LETRA_QUIOSCO.apoyo },
        h4: { fontSize: LETRA_QUIOSCO.apoyo },
        h5: { fontSize: LETRA_QUIOSCO.cuerpo },
        h6: { fontSize: LETRA_QUIOSCO.cuerpo },
      },
      components: {
        MuiButton: {
          styleOverrides: {
            root: { minHeight: 'var(--ae-tactil-caseta)', fontSize: LETRA_QUIOSCO.cuerpo },
            sizeSmall: { minHeight: 'var(--ae-tactil-caseta)', fontSize: LETRA_QUIOSCO.cuerpo },
          },
        },
        MuiChip: {
          styleOverrides: {
            root: { fontSize: LETRA_QUIOSCO.chica, '&.MuiChip-clickable': { height: 'auto', minHeight: 48 } },
            sizeSmall: { fontSize: LETRA_QUIOSCO.chica },
          },
        },
        MuiIconButton: {
          styleOverrides: {
            root: {
              minWidth: 'var(--ae-tactil-caseta)',
              minHeight: 'var(--ae-tactil-caseta)',
            },
          },
        },
      },
    });
  }, [heredado.palette.primary.main]);
  return (
    <ThemeProvider theme={tema}>
      {/* `display: contents`: no agrega caja; solo reparte las tintas y el título de 36 px a lo que va dentro. */}
      <Box style={TINTAS_QUIOSCO} sx={{ '& h1': { fontSize: LETRA_QUIOSCO.titulo } }}>
        {children}
      </Box>
    </ThemeProvider>
  );
}

function Caseta() {
  const usuario = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const tenantId = usuario?.tenantId ?? null;

  const [busqueda, setBusqueda] = React.useState('');
  /** Todos · entradas · salidas · no pasaron. «No pasaron» es el que se usa. */
  const [filtro, setFiltro] = React.useState<FiltroPaso>('todos');
  const buscadorRef = React.useRef<HTMLInputElement>(null);
  const enLinea = useEnLinea();
  const [completa, setCompleta] = React.useState(false);
  const [abriendo, setAbriendo] = React.useState<string | null>(null);
  /** personaId → nombre + grupo. Sale del roster ligero, no del padrón gordo. */
  const [padron, setPadron] = React.useState<
    Array<{ personaId: string; nombre: string; grupo: string | null }>
  >([]);
  const [sentidos, setSentidos] = React.useState<Map<string, SentidoPaso>>(new Map());

  // ── Lo que se sondea ────────────────────────────────────────────────────
  const pasos = useSondeo(() => caseta.pasos(), {
    cadaMs: CADA_PASOS_MS,
    habilitado: permisos.puedeVerEventos,
  });
  const lectores = useSondeo(() => caseta.saludDeLectores(), {
    cadaMs: CADA_LECTORES_MS,
    habilitado: permisos.puedeVerAcceso,
  });

  // ── Lo que se pide UNA vez ──────────────────────────────────────────────
  // El inventario da el sentido de cada puerta, que es lo que permite decir
  // «entró» en vez de «pasó» y distinguir el silencio normal de la puerta de
  // salida del silencio sospechoso de la de entrada.
  React.useEffect(() => {
    if (!permisos.puedeVerAcceso) return;
    let vivo = true;
    caseta
      .sitios()
      .then((sitios) => {
        if (!vivo) return;
        const m = new Map<string, SentidoPaso>();
        for (const s of sitios) for (const p of s.puertas) m.set(p.id, p.sentido);
        setSentidos(m);
      })
      // Sin inventario la pantalla sigue sirviendo: se pierde el sentido de
      // la puerta, no la lista de pases. No merece un error a pantalla
      // completa.
      .catch(() => setSentidos(new Map()));
    return () => {
      vivo = false;
    };
  }, [permisos.puedeVerAcceso]);

  // El roster solo aporta el grupo del alumno y la respuesta a «existe pero
  // no ha pasado». RECEPCION no lo tiene y la pantalla se apaña sin él.
  React.useEffect(() => {
    if (!permisos.puedeVerAlumnos || !tenantId) return;
    let vivo = true;
    asistenciaEscolar
      .roster(tenantId)
      .then((lista) => {
        if (!vivo) return;
        setPadron(
          lista
            .filter((a) => a.activo && a.persona?.id)
            .map((a) => ({
              personaId: a.persona.id as string,
              nombre: a.persona.nombre,
              grupo: a.grupo?.nombre ?? null,
            })),
        );
      })
      .catch(() => setPadron([]));
    return () => {
      vivo = false;
    };
  }, [permisos.puedeVerAlumnos, tenantId]);

  // ── Derivados ───────────────────────────────────────────────────────────
  const listaPasos = React.useMemo(() => pasos.datos ?? [], [pasos.datos]);

  const porPersona = React.useMemo(() => {
    const m = new Map<string, { nombre: string; grupo: string | null }>();
    for (const a of padron) {
      m.set(a.personaId, { nombre: a.nombre, grupo: a.grupo });
    }
    return m;
  }, [padron]);

  const grupoDe = React.useCallback(
    (paso: PasoPorLaPuerta) =>
      paso.personaId ? (porPersona.get(paso.personaId)?.grupo ?? null) : null,
    [porPersona],
  );

  const consulta = normalizar(busqueda);

  const filtrados = React.useMemo(() => {
    if (!consulta && filtro === 'todos') return listaPasos;
    return listaPasos.filter(
      (p) =>
        coincideFiltro(p, filtro) &&
        (!consulta || normalizar(p.persona?.nombre ?? p.personaNombre ?? '').includes(consulta)),
    );
  }, [listaPasos, consulta, filtro]);

  /**
   * Los alumnos que coinciden con la búsqueda y NO aparecen en la ventana de
   * pases. Sin esto, buscar a alguien que todavía no ha llegado y buscar a
   * alguien cuyo nombre se escribe distinto dan el mismo resultado: nada.
   */
  const sinPasoTodavia = React.useMemo(() => {
    if (!consulta || porPersona.size === 0) return [];
    const yaPasaron = new Set(listaPasos.map((p) => p.personaId).filter(Boolean) as string[]);
    const fuera: Array<{ id: string; nombre: string; grupo: string | null }> = [];
    for (const [id, a] of porPersona) {
      if (yaPasaron.has(id)) continue;
      if (!normalizar(a.nombre).includes(consulta)) continue;
      fuera.push({ id, ...a });
      if (fuera.length >= 8) break;
    }
    return fuera;
  }, [consulta, porPersona, listaPasos]);

  const resumen = React.useMemo(() => resumenDePasos(listaPasos), [listaPasos]);

  const enPantalla: LectorEnPantalla[] = React.useMemo(() => {
    const lista = (lectores.datos ?? []).map((l) => {
      const sentido = sentidos.get(l.puertaId) ?? null;
      return {
        ...l,
        sentido,
        // El torniquete de salida está callado toda la mañana por diseño del
        // horario, no por avería. Marcarlo en rojo cada día es la forma más
        // rápida de que el guardia deje de mirar los avisos.
        silencioEsperado: l.estado === 'SILENCIOSA' && sentido === 'SALIDA',
      };
    });
    // Lo que hay que revisar primero, arriba.
    const peso = (l: LectorEnPantalla) => (l.estado === 'ACTIVA' || l.silencioEsperado ? 1 : 0);
    return lista.sort((a, b) => peso(a) - peso(b));
  }, [lectores.datos, sentidos]);

  const conProblema = enPantalla.filter((l) => l.estado !== 'ACTIVA' && !l.silencioEsperado);

  // ── Pantalla completa ───────────────────────────────────────────────────
  // El monitor de la caseta es un quiosco: sin barra del navegador y sin menú
  // lateral cabe un nombre más grande. Se sale con Esc o con el mismo botón.
  React.useEffect(() => {
    const alCambiar = () => setCompleta(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', alCambiar);
    return () => document.removeEventListener('fullscreenchange', alCambiar);
  }, []);
  const alternarPantallaCompleta = React.useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  }, []);

  // ── Atajos de teclado ───────────────────────────────────────────────────
  // El guardia no suelta el teclado para ir al ratón: «/» busca, Esc limpia,
  // R actualiza, 1–4 filtran, F pantalla completa. Ver `_piezas/pasos.ts`.
  const refrescarPasos = pasos.refrescar;
  React.useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const escribiendo = Boolean(
        t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable),
      );
      // Con un diálogo abierto (confirmar apertura) las teclas son suyas.
      if (document.querySelector('[role="dialog"]')) return;
      const a = atajoDe(e, escribiendo);
      if (!a) return;
      if (a.accion === 'limpiar') {
        setBusqueda('');
        setFiltro('todos');
        return;
      }
      e.preventDefault();
      if (a.accion === 'buscar') buscadorRef.current?.focus();
      else if (a.accion === 'refrescar') refrescarPasos();
      else if (a.accion === 'pantalla-completa') alternarPantallaCompleta();
      else if (a.accion === 'filtro' && a.filtro) setFiltro(a.filtro);
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [refrescarPasos, alternarPantallaCompleta]);

  // ── Abrir una puerta ────────────────────────────────────────────────────
  async function abrirPuerta(puertaId: string, nombre: string) {
    const r = await confirmar({
      titulo: `¿Abrir ${nombre}?`,
      descripcion:
        'Se abre ahora mismo, a distancia, para que pase quien está esperando. Queda registrado con tu usuario y la hora.',
      advertencia:
        'La puerta se vuelve a cerrar sola. Desde aquí no se puede cerrar nada, y es a propósito: en una evacuación nadie debe poder bloquear una salida desde una pantalla.',
      textoConfirmar: 'Abrir',
    });
    if (!r.confirmado) return;

    setAbriendo(puertaId);
    try {
      await caseta.abrir([puertaId]);
      aviso.exito(`Se envió la apertura de ${nombre}.`);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setAbriendo(null);
    }
  }

  /* ── Sin permiso para ver los pases ───────────────────────────────────── */

  // RECEPCION llega aquí desde el menú y el servidor no le da ni los pases ni
  // el estado de los lectores. Es mejor decírselo de frente y ofrecerle lo
  // que sí puede hacer, que enseñarle tres errores rojos repetidos cada cinco
  // segundos.
  if (!permisos.puedeVerEventos) {
    return (
      <Pagina titulo="Caseta" descripcion="Quién acaba de cruzar los torniquetes del plantel.">
        <EstadoVacio
          icono={<CasetaIcon />}
          titulo="Tu cuenta todavía no puede ver los pases"
          descripcion="El registro de quién cruza los torniquetes está reservado a dirección, administración y al personal de acceso. Pídeselo a administración: en cuanto te lo habiliten, esta pantalla se llena sola."
          accion={
            permisos.puedeGestionarVisitas ? (
              <Button
                component={Link}
                href="/visitas"
                variant="contained"
                startIcon={<BadgeIcon />}
              >
                Dar un pase de visita
              </Button>
            ) : undefined
          }
        />
      </Pagina>
    );
  }

  /* ── La pantalla ──────────────────────────────────────────────────────── */

  const hero = filtrados[0];
  const resto = filtrados.slice(1, MAXIMO_FILAS);
  const primeraCarga = pasos.cargandoPrimeraVez;

  return (
    <Pagina
      titulo="Caseta"
      descripcion="Quién acaba de cruzar los torniquetes. La lista se actualiza sola; no hace falta recargar."
      acciones={
        <Stack direction="row" spacing={1} alignItems="center">
          <Actualizacion
            actualizadoEn={pasos.actualizadoEn}
            refrescando={pasos.refrescando}
            motivoPausa={pasos.motivoPausa}
            onRefrescar={pasos.refrescar}
            enLinea={enLinea}
          />
          <Tooltip title={completa ? 'Salir de pantalla completa (F)' : 'Pantalla completa (F)'}>
            <IconButton
              onClick={alternarPantallaCompleta}
              aria-label={completa ? 'Salir de pantalla completa' : 'Pantalla completa'}
              aria-pressed={completa}
            >
              {completa ? <FullscreenExitIcon /> : <FullscreenIcon />}
            </IconButton>
          </Tooltip>
        </Stack>
      }
    >
      {/* Mientras llegan los pases y el estado de los lectores, UN solo bloque en lugar de la pantalla entera: el aviso de
          «lector en silencio» (que solo existe cuando los lectores ya llegaron) empujaba todo 160 px al aparecer arriba
          (CLS 0.13 a 820). Al llegar lo primero el bloque se quita y entra la pantalla completa, de nodos nuevos. */}
      {pasos.cargandoPrimeraVez || lectores.cargandoPrimeraVez ? (
        <Cargando etiqueta="Cargando la caseta…" alto={560} />
      ) : (
        <>
        {/* La región viva. Va la primera del documento para que el anuncio no
            dependa de dónde tenga el foco el operador. Durante la primera carga
            no se monta: diría «todavía no ha pasado nadie» cuando lo cierto es
            que aún no se sabe. */}
        {!primeraCarga && <AnuncioDeUltimoPaso paso={hero} grupo={hero ? grupoDe(hero) : null} />}

        {/* Lo primero que hay que saber es si lo que se ve es de ahora. Va en
            su propio componente porque mira el reloj cada segundo. */}
        <AvisoDeFrescura
          actualizadoEn={pasos.actualizadoEn}
          motivoPausa={pasos.motivoPausa}
          enLinea={enLinea}
          refrescando={pasos.refrescando}
          onRefrescar={pasos.refrescar}
        />

        {/* Un lector mudo es lo único que merece robarle el sitio de arriba a
            la lista, porque es lo único que nadie más va a notar hoy. */}
        {conProblema.length > 0 && (
          <Alert severity="warning" role="status">
            <AlertTitle>
              {conProblema.length === 1
                ? 'Un lector lleva rato sin registrar a nadie'
                : `${conProblema.length} lectores llevan rato sin registrar a nadie`}
            </AlertTitle>
            {conProblema.map((l) => l.nombre).join(' · ')} — revísalos antes de dar la asistencia de
            hoy por buena. Si un alumno no abre, ábrele desde{' '}
            {/* 48 px de alto: es un objetivo táctil de la caseta (capataz, norma de quiosco). */}
            <Box
              component="a"
              href="#puertas"
              // `&&`: la regla de `globals.css` para enlaces al tacto (`main a:not(…)`, 44 px) pesa más que una sola clase.
              sx={{ display: 'inline-flex', alignItems: 'center', '&&': { minHeight: 48 }, color: 'inherit', fontWeight: 700 }}
            >
              Puertas
            </Box>
            .
          </Alert>
        )}

        {pasos.error !== null && <EstadoError error={pasos.error} onReintentar={pasos.refrescar} />}

        {/* Dos columnas y no tres bloques en rejilla: una tarjeta que abarque
            varias filas reparte su altura entre ellas y deja un hueco muerto
            debajo del buscador. Cada columna es una sola celda. */}
        <Box
          sx={{
            display: 'grid',
            gap: 3,
            gridTemplateColumns: {
              xs: '1fr',
              lg: 'minmax(0, 2fr) minmax(0, 1fr)',
            },
            alignItems: 'start',
          }}
        >
          {/* ── Búsqueda, el último que pasó y la lista ── */}
          <Stack spacing={2} sx={{ minWidth: 0 }}>
            {/* El buscador es el landmark de búsqueda de la pantalla (`<search>`): lector de pantalla y capataz lo tratan como bloque propio. */}
            <Box component="search" aria-label="Buscar a un alumno entre los pases">
              <TextField
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por nombre"
                label="Buscar un alumno"
                autoComplete="off"
                inputRef={buscadorRef}
                helperText="Atajo: «/» para buscar, Esc para borrar."
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon />
                    </InputAdornment>
                  ),
                  endAdornment: busqueda ? (
                    <InputAdornment position="end">
                      <IconButton aria-label="Borrar la búsqueda" onClick={() => setBusqueda('')}>
                        <ClearIcon />
                      </IconButton>
                    </InputAdornment>
                  ) : undefined,
                  // La caja y el campo de 56 px: un objetivo de 48 o más para teclear de pie (capataz, norma de quiosco).
                  sx: { fontSize: 'var(--ae-texto-xl)', minHeight: 56, '& .MuiOutlinedInput-input': { height: 56, boxSizing: 'border-box', py: 0 } },
                }}
              />
            </Box>

            {/* «¿Ya pasó Fulanito?» es la segunda pregunta de la caseta, y su
                respuesta llegaba en silencio: la lista se filtraba sola sin que
                el lector de pantalla dijera cuántos quedaron. Se anuncia el
                recuento, no la lista — quien busca quiere saber si hay algo, y
                después ya navega. */}
            {consulta !== '' && !primeraCarga && (
              <SoloLector como="p" role="status" aria-live="polite" aria-atomic="true">
                {filtrados.length === 0
                  ? sinPasoTodavia.length > 0
                    ? `Sin pases de «${busqueda.trim()}». ${sinPasoTodavia.length} en el padrón que todavía no pasan.`
                    : `Ningún pase coincide con «${busqueda.trim()}».`
                  : `${filtrados.length} ${filtrados.length === 1 ? 'pase' : 'pases'} de «${busqueda.trim()}».`}
              </SoloLector>
            )}

            {/* El resumen va en una línea, no en tarjetas de indicador: en la
                caseta cada centímetro que ocupa un número es un centímetro que
                le quita a la cara de quien está pasando. Cada cifra es además
                un filtro: «¿quién no pasó?» se contesta con una tecla (4). */}
            {!primeraCarga && (
              <Stack spacing={0.75}>
                <Stack
                  direction="row"
                  role="group"
                  aria-label="Filtrar los pases"
                  sx={{ flexWrap: 'wrap', gap: 1 }}
                >
                  {(
                    [
                      ['todos', 'En total', resumen.todos, '1'],
                      ['entradas', 'Entradas', resumen.entradas, '2'],
                      ['salidas', 'Salidas', resumen.salidas, '3'],
                      ['no-pasaron', 'No pasaron', resumen.denegados, '4'],
                    ] as const
                  ).map(([valor, texto, n, tecla]) => {
                    const activo = filtro === valor;
                    const rojo = valor === 'no-pasaron' && n > 0;
                    return (
                      <Chip
                        key={valor}
                        onClick={() => setFiltro(valor)}
                        aria-pressed={activo}
                        aria-keyshortcuts={tecla}
                        color={activo ? (rojo ? 'error' : 'primary') : 'default'}
                        variant={activo ? 'filled' : 'outlined'}
                        label={
                          <>
                            <Box component="span" className="ae-cifras" sx={{ fontWeight: 700 }}>
                              {n}
                            </Box>{' '}
                            {texto.toLowerCase()}
                          </>
                        }
                        sx={{
                          fontSize: 'var(--ae-texto-base)',
                          height: 40,
                          ...(rojo && !activo
                            ? {
                                borderColor: 'var(--ae-acceso-denegado)',
                                color: 'var(--ae-acceso-denegado)',
                              }
                            : {}),
                        }}
                      />
                    );
                  })}
                </Stack>
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                  En los últimos {listaPasos.length} pases registrados.
                </Typography>
              </Stack>
            )}

            {/* ALERTAS DE PUERTA
                Aquí, arriba de la lista de eventos, se monta el panel de alertas
                del motor de reglas de acceso (app/caseta/_alertas/, del hilo
                coordinador). No mover sin avisar. */}
            <PanelAlertas modo="caseta" />

            {primeraCarga ? (
              <FilasEsqueleto n={1} alto={148} />
            ) : hero ? (
              <UltimoPasoConReloj paso={hero} grupo={grupoDe(hero)} buscando={Boolean(consulta)} />
            ) : null}

            {primeraCarga ? (
              <FilasEsqueleto n={5} alto={76} />
            ) : filtrados.length === 0 ? (
              <EstadoVacio
                titulo={
                  consulta
                    ? 'Nadie con ese nombre ha pasado'
                    : filtro !== 'todos'
                      ? 'Ningún pase con ese filtro'
                      : 'Todavía no ha pasado nadie'
                }
                descripcion={
                  consulta
                    ? sinPasoTodavia.length > 0
                      ? 'No aparece en los pases recientes. Abajo están los alumnos del padrón que coinciden con lo que escribiste.'
                      : `Ningún pase reciente coincide con «${busqueda.trim()}». Puede que todavía no haya llegado, o que su nombre esté escrito de otra forma.`
                    : filtro === 'no-pasaron'
                      ? 'Nadie ha sido rechazado en los pases recientes.'
                      : filtro !== 'todos'
                        ? 'No hay pases de ese tipo en los recientes.'
                        : 'Los torniquetes no han registrado ningún paso todavía. En cuanto alguien cruce, aparece aquí solo.'
                }
                accion={
                  consulta || filtro !== 'todos' ? (
                    <Button
                      variant="outlined"
                      onClick={() => {
                        setBusqueda('');
                        setFiltro('todos');
                      }}
                    >
                      Ver todos los pases
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                {resto.length > 0 && (
                  <Typography
                    variant="overline"
                    component="h2"
                    sx={{ color: 'var(--ae-texto-suave)' }}
                  >
                    {consulta || filtro !== 'todos'
                      ? `Otros pases del filtro (${resto.length})`
                      : 'Pases anteriores'}
                  </Typography>
                )}
                <Stack component="ul" spacing={1.25} sx={{ p: 0, m: 0 }}>
                  {resto.map((p) => (
                    <FilaPaso key={p.id} paso={p} grupo={grupoDe(p)} />
                  ))}
                </Stack>
                {filtrados.length > MAXIMO_FILAS && (
                  <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                    Se enseñan los {MAXIMO_FILAS} más recientes de {filtrados.length}. Busca por
                    nombre para encontrar a alguien concreto.
                  </Typography>
                )}
              </>
            )}

            {sinPasoTodavia.length > 0 && (
              <Stack spacing={1.25} sx={{ mt: 1 }}>
                <Typography variant="overline" component="h2" sx={{ color: 'var(--ae-texto-suave)' }}>
                  Del padrón, sin pasos en la lista
                </Typography>
                <Stack component="ul" spacing={1.25} sx={{ p: 0, m: 0 }}>
                  {sinPasoTodavia.map((a) => (
                    <FilaSinPaso key={a.id} nombre={a.nombre} grupo={a.grupo} />
                  ))}
                </Stack>
              </Stack>
            )}
            <Typography
              variant="caption"
              component="p"
              sx={{
                color: 'var(--ae-texto-tenue)',
                display: { xs: 'none', md: 'block' },
              }}
            >
              Atajos: {ATAJOS.map((a) => `${a.tecla} ${a.que}`).join(' · ')}.
            </Typography>
          </Stack>

          {/* ── Lectores y apertura ── */}
          <Stack spacing={2} sx={{ minWidth: 0 }}>
            <Typography variant="h4" component="h2" id="puertas" sx={{ scrollMarginTop: 80 }}>
              Puertas
            </Typography>

            {lectores.error !== null ? (
              <EstadoError error={lectores.error} onReintentar={lectores.refrescar} compacto />
            ) : lectores.cargandoPrimeraVez ? (
              <FilasEsqueleto n={3} alto={110} />
            ) : enPantalla.length === 0 ? (
              <EstadoVacio
                titulo="Sin puertas en el inventario"
                descripcion="Todavía no se ha copiado el inventario de puertas del colegio, así que no hay nada que vigilar ni que abrir."
              />
            ) : (
              <Stack component="ul" spacing={1.5} sx={{ p: 0, m: 0 }}>
                {enPantalla.map((l) => (
                  <TarjetaLector
                    key={l.puertaId}
                    lector={l}
                    puedeAbrir={permisos.puedeAbrirPuertas}
                    abriendo={abriendo === l.puertaId}
                    onAbrir={abrirPuerta}
                  />
                ))}
              </Stack>
            )}

            {permisos.puedeAbrirPuertas && enPantalla.length > 0 && (
              <Card sx={{ bgcolor: 'var(--ae-superficie-hundida)' }}>
                <CardContent>
                  <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                    Abrir es para la credencial que falla y el niño que se queda fuera. Se pide
                    confirmación y queda registrado con tu usuario. Cerrar no aparece porque no
                    existe: las puertas se cierran solas y ninguna pantalla puede bloquear una salida.
                  </Typography>
                </CardContent>
              </Card>
            )}
          </Stack>
        </Box>
        </>
      )}
    </Pagina>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   Piezas que necesitan reloj propio
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * «Al día», «Hace 40 segundos», «Hace 3 minutos».
 *
 * Por debajo de diez segundos no se pone un número: cambiaría cada segundo en
 * la esquina de la pantalla y lo único que conseguiría es que el ojo se vaya
 * ahí en vez de a la cara del que está pasando.
 */
function antiguedad(segundos: number): string {
  if (segundos < 10) return 'Al día';
  if (segundos < 60) return `Hace ${segundos} segundos`;
  const minutos = Math.floor(segundos / 60);
  if (minutos === 1) return 'Hace un minuto';
  if (minutos < 60) return `Hace ${minutos} minutos`;
  const horas = Math.floor(minutos / 60);
  return horas === 1 ? 'Hace una hora' : `Hace ${horas} horas`;
}

/**
 * El semáforo del sondeo: si esto no se ve, el guardia no tiene forma de
 * saber si está mirando datos de ahora o una pantalla congelada desde las
 * siete de la mañana. Una pantalla que se actualiza sola y no lo dice es
 * peor que una que no se actualiza.
 *
 * Va en su propio componente porque el segundero repinta cada segundo y no
 * hay ninguna razón para arrastrar a la lista de pases en cada tic.
 */
function Actualizacion({
  actualizadoEn,
  refrescando,
  motivoPausa,
  onRefrescar,
  enLinea = true,
}: {
  actualizadoEn: Date | null;
  refrescando: boolean;
  motivoPausa: 'pestaña-oculta' | 'error' | null;
  onRefrescar: () => void;
  enLinea?: boolean;
}) {
  const segundos = useSegundosDesde(actualizadoEn);
  const pausado = motivoPausa !== null;
  const texto = segundos === null ? 'Buscando pases…' : antiguedad(segundos);

  return (
    <Stack direction="row" spacing={1} alignItems="center">
      {/**
       * El estado del sondeo, para quien no ve el semáforo.
       *
       * Ojo con lo que NO se hace aquí: el texto visible de al lado cambia cada
       * segundo («Hace 12 segundos», «Hace 13 segundos»…), así que ponerle
       * `role="status"` encima convertiría el lector de pantalla en un
       * segundero hablado y no se podría usar la pantalla. Lo que sí importa
       * anunciar es el cambio de ESTADO —se paró, volvió a andar—, que ocurre
       * un puñado de veces al día. Por eso la región viva lleva solo la frase
       * de estado, y el cronómetro se queda fuera.
       *
       * Que se detenga es lo grave: significa que lo que hay en pantalla puede
       * llevar horas congelado, y sin esto era invisible para un lector.
       */}
      <SoloLector como="p" role="status" aria-live="polite" aria-atomic="true">
        {motivoPausa === 'error'
          ? 'Atención: la lista de pases dejó de actualizarse sola. Lo que se ve puede estar viejo; usa «Actualizar ahora».'
          : motivoPausa === 'pestaña-oculta'
            ? 'La lista está en pausa porque esta pestaña no se ve.'
            : 'La lista de pases se está actualizando sola.'}
      </SoloLector>

      <Box
        aria-hidden
        sx={{
          width: 12,
          height: 12,
          borderRadius: '50%',
          flexShrink: 0,
          // Rojo si lleva 30 s sin respuesta buena aunque el reloj siga
          // armado: un verde sobre datos viejos es la mentira que más cuesta.
          bgcolor:
            !enLinea ||
            motivoPausa === 'error' ||
            (segundos !== null && segundos >= UMBRAL_CONGELADA_S)
              ? 'var(--ae-acceso-denegado)'
              : pausado
                ? 'var(--ae-acceso-silencioso)'
                : 'var(--ae-acceso-permitido)',
        }}
      />
      <Typography
        variant="body2"
        className="ae-cifras"
        sx={{ color: 'var(--ae-texto-suave)', whiteSpace: 'nowrap' }}
      >
        {!enLinea
          ? 'Sin conexión'
          : pausado
            ? motivoPausa === 'pestaña-oculta'
              ? 'En pausa mientras no se ve'
              : 'Detenido'
            : texto}
      </Typography>
      <Tooltip title="Traer los pases de ahora mismo">
        <span>
          <IconButton onClick={onRefrescar} disabled={refrescando} aria-label="Actualizar ahora">
            <RefreshIcon />
          </IconButton>
        </span>
      </Tooltip>
    </Stack>
  );
}

/** El último paso, con el «hace N segundos» vivo sin repintar la lista. */
function UltimoPasoConReloj({
  paso,
  grupo,
  buscando,
}: {
  paso: PasoPorLaPuerta;
  grupo: string | null;
  buscando: boolean;
}) {
  const ocurrio = React.useMemo(() => new Date(paso.ocurrioEn), [paso.ocurrioEn]);
  const segundos = useSegundosDesde(Number.isNaN(ocurrio.getTime()) ? null : ocurrio);
  return <UltimoPaso paso={paso} grupo={grupo} segundos={segundos} buscando={buscando} />;
}

/**
 * ¿Hay red? `navigator.onLine` no es infalible —dice «sí» con un cable
 * conectado a un switch sin salida— pero cuando dice «no» siempre tiene razón,
 * y es la causa más común de una caseta congelada.
 */
function useEnLinea(): boolean {
  const [enLinea, setEnLinea] = React.useState(true);
  React.useEffect(() => {
    const actualizar = () => setEnLinea(navigator.onLine);
    actualizar();
    window.addEventListener('online', actualizar);
    window.addEventListener('offline', actualizar);
    return () => {
      window.removeEventListener('online', actualizar);
      window.removeEventListener('offline', actualizar);
    };
  }, []);
  return enLinea;
}

/**
 * El aviso de pantalla congelada.
 *
 * El semáforo de la esquina es discreto a propósito, y por eso no basta: si la
 * red se cae a las 7:31, el guardia sigue viendo al último niño de las 7:30 en
 * tamaño de cartel y cree que la fila se detuvo. Pasados 30 s sin respuesta
 * buena (seis vueltas del sondeo), esto ocupa el ancho entero en rojo y dice
 * qué hacer: abrir a mano. Lo dice ADR-0010 — cuando el sistema no sabe, la
 * puerta física manda.
 */
function AvisoDeFrescura({
  actualizadoEn,
  motivoPausa,
  enLinea,
  refrescando,
  onRefrescar,
}: {
  actualizadoEn: Date | null;
  motivoPausa: 'pestaña-oculta' | 'error' | null;
  enLinea: boolean;
  refrescando: boolean;
  onRefrescar: () => void;
}) {
  const segundos = useSegundosDesde(actualizadoEn);
  const estado = frescura({
    segundosDesdeUltima: segundos,
    motivoPausa,
    enLinea,
  });
  if (estado !== 'congelada' && estado !== 'sin-red') return null;

  const desde =
    segundos === null
      ? ''
      : segundos < 60
        ? ` La última respuesta llegó hace ${segundos} segundos.`
        : ` La última respuesta llegó ${antiguedad(segundos).toLowerCase()}.`;
  return (
    <Alert
      severity="error"
      role="alert"
      icon={
        estado === 'sin-red' ? (
          <WifiOffIcon fontSize="inherit" />
        ) : (
          <SyncProblemIcon fontSize="inherit" />
        )
      }
      sx={{ fontSize: 'var(--ae-texto-lg)', alignItems: 'center' }}
      action={
        <Button
          color="inherit"
          variant="outlined"
          startIcon={<RefreshIcon />}
          disabled={refrescando}
          onClick={onRefrescar}
        >
          {refrescando ? 'Intentando…' : 'Reintentar'}
        </Button>
      }
    >
      <AlertTitle sx={{ fontSize: 'var(--ae-texto-xl)' }}>
        {estado === 'sin-red'
          ? 'Sin conexión: la pantalla no se está actualizando'
          : 'La pantalla dejó de actualizarse'}
      </AlertTitle>
      Lo que ves puede no ser de ahora.{desde} Mientras vuelve, si alguien no abre con su rostro o
      su credencial, ábrele a mano en la puerta.
    </Alert>
  );
}
