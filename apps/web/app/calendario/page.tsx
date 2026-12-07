'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  IconButton,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import dayjs, { type Dayjs } from 'dayjs';
import type { CursoConTareas, EventoCalendarioConCurso } from '@escuela/dominio';

import { EstadoError, EstadoVacio, FilasEsqueleto, Pagina, useAviso, usePermisos } from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import {
  aulaEscolar,
  calendarioEscolar,
  diasNoLaborablesEscolares,
  docentesEscolares,
  idsDeMisCursos,
  type AlcanceDocente,
  type DiaNoLaborable,
} from '../../lib/api';
import { correrDias, fechaEscolarDeHoy } from '../../lib/reloj';

import {
  aIcs,
  anclaDeHoy,
  CLAVE,
  conMayuscula,
  DIAS_SEMANA,
  DIAS_SEMANA_CORTOS,
  fechaLarga,
  franja,
  mesYAnio,
  porDia,
  rangoDeLaRejilla,
  rangoDeLaSemana,
  rejillaDeMes,
  semanaDe,
  tituloDeSemana,
  type Casilla,
} from './_piezas/mes';
import { PanelDelDia } from './_piezas/panel-dia';
import { describirSinClases, diasHabilesPerdidos, sinClasesPorDia } from './_piezas/sin-clases';

/**
 * Calendario escolar.
 *
 * Una rejilla de mes de verdad —lunes a domingo, con el relleno de los meses
 * vecinos—, una vista de semana para la maestra que planea los próximos cinco
 * días, y un panel del día elegido. Sin librería de calendario: la aritmética
 * está en `_piezas/mes.ts` y se prueba sola.
 *
 * ── Lo que se agregó en esta pasada ──
 *
 * - **Días sin clases** (`DiaNoLaborable`) pintados en la rejilla. Son lo
 *   primero que pregunta una familia, y vivían solo en la tabla que decide
 *   las faltas. Dirección los marca y los quita desde el panel del día.
 * - **Corregir y quitar** un evento. Antes un examen cancelado se quedaba en
 *   el calendario de todas las familias.
 * - **Vista de semana** y **exportar .ics** (Google Calendar, iPhone, Outlook).
 * - La cabecera decía «octubre» sobre la rejilla de noviembre en cualquier
 *   equipo en UTC; ver `mesYAnio` en `_piezas/mes.ts`.
 *
 * ── Dos cosas que hay que saber ──
 *
 * - El día de un evento es su día LOCAL del plantel, no los diez primeros
 *   caracteres del ISO.
 * - El filtro «solo mis materias» pregunta a `GET /docentes/mis-cursos`
 *   (`DocenteCurso`, con papel y vigencia). (T0-DOCENTE-ALCANCE.)
 */

/** Cuántos eventos caben en una casilla antes de resumir. */
const POR_CASILLA = 3;

type Ambito = 'todo' | 'plantel' | 'mias';
type Vista = 'mes' | 'semana';

const LLAVE_VISTA = 'ae.calendario.vista';

/**
 * La vista que la persona dejó la última vez; si nunca eligió, en el teléfono la semana (una lista de días con sus
 * eventos, como una agenda) y en pantalla grande el mes. Una rejilla de siete columnas en 360 px es la web apretada.
 */
function leerVista(porOmision: Vista): Vista {
  try {
    const guardada = localStorage.getItem(LLAVE_VISTA);
    return guardada === 'semana' || guardada === 'mes' ? guardada : porOmision;
  } catch {
    return porOmision;
  }
}

export default function PantallaCalendario() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const tenantId = yo?.tenantId ?? null;
  const puedeCrear = permisos.puedeDarClase;
  /** Dirección: ADMIN/DIRECTOR. Los mismos que el API deja tocar eventos del plantel y días sin clases. */
  const esDireccion = permisos.puedeCrearCursos;

  const esTelefono = useMediaQuery(useTheme().breakpoints.down('sm'), { noSsr: true });
  // Se decide en el primer pintado (no en un efecto): cambiar de vista después movía toda la pantalla.
  const [vista, setVista] = React.useState<Vista>(() => leerVista(esTelefono ? 'semana' : 'mes'));

  // «Hoy» es hoy en el plantel, no en el reloj del navegador.
  const [ancla, setAncla] = React.useState<Dayjs>(() => anclaDeHoy());
  const [diaElegido, setDiaElegido] = React.useState<string>(() => fechaEscolarDeHoy());

  const [eventos, setEventos] = React.useState<EventoCalendarioConCurso[] | null>(null);
  const yaHuboEventos = React.useRef(false);
  const [sinClases, setSinClases] = React.useState<DiaNoLaborable[]>([]);
  const [error, setError] = React.useState<unknown>(null);
  const [cursos, setCursos] = React.useState<CursoConTareas[]>([]);
  const [cursosListos, setCursosListos] = React.useState(false);
  const [ambito, setAmbito] = React.useState<Ambito>('todo');
  /** Qué materias da quien mira, según `DocenteCurso`. `null` = todavía no se sabe. */
  const [alcance, setAlcance] = React.useState<AlcanceDocente | null>(null);

  const semana = React.useMemo(() => semanaDe(diaElegido), [diaElegido]);
  const rango = React.useMemo(
    () => (vista === 'mes' ? rangoDeLaRejilla(ancla) : rangoDeLaSemana(diaElegido)),
    // En semana el rango depende de la semana, no del día exacto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [vista, ancla, vista === 'semana' ? semana[0]!.clave : ''],
  );

  const casillas = React.useMemo(() => rejillaDeMes(ancla), [ancla]);
  const clavesVisibles: Casilla[] = vista === 'mes' ? casillas : semana;
  const primeraClave = clavesVisibles[0]!.clave;
  const ultimaClave = clavesVisibles[clavesVisibles.length - 1]!.clave;

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setError(null);
    const [ev, dias] = await Promise.allSettled([
      calendarioEscolar.eventos(tenantId, rango.desde, rango.hasta),
      diasNoLaborablesEscolares.dias(tenantId, { desde: primeraClave, hasta: ultimaClave }),
    ]);
    if (ev.status === 'fulfilled') setEventos(ev.value);
    else {
      setEventos([]);
      setError(ev.reason);
    }
    // Sin días no laborables el calendario sigue sirviendo: se pinta sin
    // ellos en vez de tumbar la pantalla entera.
    setSinClases(dias.status === 'fulfilled' ? dias.value : []);
  }, [tenantId, rango.desde, rango.hasta, primeraClave, ultimaClave]);

  React.useEffect(() => {
    setEventos(null);
    void cargar();
  }, [cargar]);

  React.useEffect(() => {
    if (!tenantId || !puedeCrear) return;
    aulaEscolar
      .cursos(tenantId)
      .then(setCursos)
      .catch(() => setCursos([]))
      .finally(() => setCursosListos(true));
  }, [tenantId, puedeCrear]);

  React.useEffect(() => {
    // `puedeCrear` es ADMIN/DIRECTOR/DOCENTE, justo los roles que
    // `DocentesController` deja preguntar. Al TUTOR le devolvería un 403.
    if (!tenantId || !puedeCrear) return;
    let cancelado = false;
    docentesEscolares
      .misCursos(tenantId)
      .then((a) => {
        if (!cancelado) setAlcance(a);
      })
      .catch(() => {
        if (!cancelado) setAlcance(null);
      });
    return () => {
      cancelado = true;
    };
  }, [tenantId, puedeCrear]);

  const idsMisCursos = React.useMemo(() => idsDeMisCursos(alcance), [alcance]);

  const visibles = React.useMemo(() => {
    const lista = eventos ?? [];
    if (ambito === 'plantel') return lista.filter((e) => e.cursoId === null);
    if (ambito === 'mias') return lista.filter((e) => e.cursoId && idsMisCursos.has(e.cursoId));
    return lista;
  }, [eventos, ambito, idsMisCursos]);

  const mapa = React.useMemo(() => porDia(visibles), [visibles]);
  const mapaSinClases = React.useMemo(() => sinClasesPorDia(sinClases), [sinClases]);
  const delDia = mapa.get(diaElegido) ?? [];

  const enVista = React.useMemo(
    () => clavesVisibles.filter((c) => c.delMes).reduce((n, c) => n + (mapa.get(c.clave)?.length ?? 0), 0),
    [clavesVisibles, mapa],
  );
  const perdidos = React.useMemo(
    () => diasHabilesPerdidos(mapaSinClases, clavesVisibles),
    [mapaSinClases, clavesVisibles],
  );

  const puedeTocar = React.useCallback(
    (ev: EventoCalendarioConCurso) =>
      esDireccion || (puedeCrear && ev.cursoId !== null && idsMisCursos.has(ev.cursoId)),
    [esDireccion, puedeCrear, idsMisCursos],
  );

  function cambiarVista(v: Vista | null) {
    if (!v) return;
    setVista(v);
    try {
      localStorage.setItem(LLAVE_VISTA, v);
    } catch {
      /* sin almacenamiento: la vista no se recuerda y ya */
    }
    if (v === 'mes') setAncla(dayjs(diaElegido).startOf('month'));
  }

  function mover(paso: number) {
    if (vista === 'mes') {
      const nuevo = ancla.add(paso, 'month');
      setAncla(nuevo);
      // El día elegido sigue al mes: el panel no puede quedarse hablando de
      // un día que ya no está en la rejilla.
      const hoy = fechaEscolarDeHoy();
      setDiaElegido(hoy.slice(0, 7) === nuevo.format('YYYY-MM') ? hoy : nuevo.format(CLAVE));
    } else {
      const nuevo = correrDias(diaElegido, paso * 7);
      setDiaElegido(nuevo);
      setAncla(dayjs(nuevo).startOf('month'));
    }
  }

  function volverAHoy() {
    const hoy = fechaEscolarDeHoy();
    setAncla(anclaDeHoy(hoy));
    setDiaElegido(hoy);
  }

  function exportarIcs() {
    if (visibles.length === 0) {
      aviso.aviso('No hay eventos que exportar en lo que estás viendo.');
      return;
    }
    const texto = aIcs(visibles, new Date(), 'Calendario escolar');
    const url = URL.createObjectURL(new Blob([texto], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `calendario-${vista === 'mes' ? ancla.format('YYYY-MM') : `semana-${semana[0]!.clave}`}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    aviso.exito(`${visibles.length} ${visibles.length === 1 ? 'evento exportado' : 'eventos exportados'}. Ábrelo con tu calendario.`);
  }

  // Atajos de teclado: ← → para moverse, «t» para hoy. Solo si el foco no
  // está en un campo de texto, que es donde la flecha mueve el cursor.
  React.useEffect(() => {
    function alTeclear(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="listbox"]'))) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowLeft' && e.shiftKey) mover(-1);
      else if (e.key === 'ArrowRight' && e.shiftKey) mover(1);
      else if (e.key === 't' || e.key === 'T') volverAHoy();
    }
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  });

  if (!tenantId) {
    return (
      <Pagina titulo="Calendario">
        <EstadoVacio
          titulo="Tu usuario no tiene colegio asignado"
          descripcion="El calendario es de un plantel. Pide a administración que te asocie a uno."
        />
      </Pagina>
    );
  }

  const cargando = eventos === null;
  // La primera vez no hay eventos que enseñar: en tablet y escritorio la rejilla se pintaba vacía (casillas de 108 px) y
  // al llegar los títulos crecía hasta 233 px y empujaba todo (capataz, CLS 0.133 a 820 px). Mientras tanto va un
  // esqueleto del alto de la rejilla vacía; al cambiar de mes ya hay rejilla y solo se atenúa.
  if (eventos !== null) yaHuboEventos.current = true;
  const primeraCarga = cargando && !yaHuboEventos.current;
  const tituloPeriodo = vista === 'mes' ? conMayuscula(mesYAnio(ancla)) : tituloDeSemana(diaElegido);

  return (
    <Pagina
      titulo="Calendario"
      descripcion={
        permisos.esTutor
          ? 'Los eventos del plantel, los de las materias de tus hijos y los días sin clases. Elige un día para ver el detalle.'
          : 'Juntas, exámenes, días sin clases y ceremonias del plantel. Elige un día para ver el detalle, agendar o corregir.'
      }
      acciones={
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={vista}
            onChange={(_, v: Vista | null) => cambiarVista(v)}
            aria-label="Vista del calendario"
          >
            <ToggleButton value="mes">Mes</ToggleButton>
            <ToggleButton value="semana">Semana</ToggleButton>
          </ToggleButtonGroup>
          <Tooltip title="Exportar a Google Calendar, iPhone u Outlook (.ics)">
            <span>
              <Button size="small" variant="outlined" startIcon={<FileDownloadOutlinedIcon />} onClick={exportarIcs} disabled={cargando}>
                .ics
              </Button>
            </span>
          </Tooltip>
        </Stack>
      }
    >
      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}

      {/* ── Navegación y filtro ───────────────────────────────────────────── */}
      <Card component="search" aria-label="Navegación y filtro del calendario">
        <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }} justifyContent="space-between">
            <Stack direction="row" spacing={0.5} alignItems="center">
              <IconButton onClick={() => mover(-1)} aria-label={vista === 'mes' ? 'Mes anterior' : 'Semana anterior'}>
                <ChevronLeftIcon />
              </IconButton>
              <Typography
                component="p"
                aria-live="polite"
                className="ae-cifras"
                sx={{ minWidth: { xs: 0, sm: 230 }, flex: { xs: 1, sm: 'none' }, textAlign: 'center', fontWeight: 700, fontSize: 'var(--ae-texto-base)', whiteSpace: { xs: 'normal', sm: 'nowrap' } }}
              >
                {tituloPeriodo}
              </Typography>
              <IconButton onClick={() => mover(1)} aria-label={vista === 'mes' ? 'Mes siguiente' : 'Semana siguiente'}>
                <ChevronRightIcon />
              </IconButton>
              {/* En el teléfono «Hoy» baja al renglón de abajo: el título de la semana («30 de noviembre – 6 de diciembre
                  de 2026») ocupa dos líneas y no deja sitio a un botón entre las dos flechas. */}
              <Button onClick={volverAHoy} aria-keyshortcuts="t" sx={{ minWidth: 0, display: { xs: 'none', sm: 'inline-flex' } }}>
                Hoy
              </Button>
            </Stack>

            {/* El selector «Mostrar» llega con las materias, después del resto: el renglón reserva su alto (40 px) para
                que al aparecer no empuje la página 20 px (CLS). */}
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }} sx={{ minHeight: { sm: puedeCrear ? 40 : 0 } }}>
              <Button onClick={volverAHoy} variant="outlined" sx={{ display: { xs: 'inline-flex', sm: 'none' }, alignSelf: 'flex-start' }}>
                Ir a hoy
              </Button>
              {/* Mientras llegan los eventos se reserva el renglón con la frase larga (invisible): al llegar los datos el
                  texto pasaba de una línea a dos y bajaba todo 20 px. */}
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', visibility: cargando ? 'hidden' : 'visible' }} className="ae-cifras">
                {cargando
                  ? '00 eventos · 00 días hábiles sin clases'
                  : `${enVista} ${enVista === 1 ? 'evento' : 'eventos'}${perdidos > 0 ? ` · ${perdidos} ${perdidos === 1 ? 'día hábil' : 'días hábiles'} sin clases` : ''}`}
              </Typography>
              {/* En el teléfono el renglón va en columna y el `minHeight` de arriba no alcanza: mientras llegan las materias
                  se guarda el alto del selector (40 px) para que al aparecer no baje la rejilla 72 px (capataz, CLS a 360). */}
              {puedeCrear && !cursosListos && <Box aria-hidden sx={{ height: 40, display: { xs: 'block', sm: 'none' } }} />}
              {puedeCrear && cursos.length > 0 && (
                <TextField
                  select
                  size="small"
                  label="Mostrar"
                  value={ambito}
                  onChange={(e) => setAmbito(e.target.value as Ambito)}
                  sx={{ minWidth: 220 }}
                  helperText={
                    ambito === 'mias'
                      ? alcance === null
                        ? 'Preguntando qué materias das…'
                        : `Das ${idsMisCursos.size} ${idsMisCursos.size === 1 ? 'materia' : 'materias'}; el resto del plantel está oculto.`
                      : undefined
                  }
                >
                  <MenuItem value="todo">Todo el calendario</MenuItem>
                  <MenuItem value="plantel">Solo eventos del plantel</MenuItem>
                  <MenuItem value="mias">Solo mis materias</MenuItem>
                </TextField>
              )}
            </Stack>
          </Stack>
          <Leyenda />
        </CardContent>
      </Card>

      <Box
        sx={{
          display: 'grid',
          gap: 2,
          // En semana las siete columnas necesitan todo el ancho; el panel
          // del día baja. En mes el panel va al lado desde `lg`.
          gridTemplateColumns: { xs: '1fr', lg: vista === 'mes' ? 'minmax(0, 1fr) 360px' : '1fr' },
          alignItems: 'start',
        }}
      >
        {vista === 'mes' ? (
          <RejillaMes
            ancla={ancla}
            casillas={casillas}
            mapa={mapa}
            mapaSinClases={mapaSinClases}
            diaElegido={diaElegido}
            onElegir={setDiaElegido}
            cargando={cargando}
            primeraCarga={primeraCarga}
          />
        ) : (
          <VistaSemana
            dias={semana}
            mapa={mapa}
            mapaSinClases={mapaSinClases}
            diaElegido={diaElegido}
            onElegir={setDiaElegido}
            cargando={cargando}
          />
        )}

        {/* Cuando el panel va debajo de la rejilla (antes de `lg`), en la primera carga espera a que llegue el mes: la
            rejilla real mide más que el esqueleto (las casillas crecen con sus eventos) y lo empujaba fuera de la pantalla
            (capataz: «salto-de-diseno», CLS 0.13 en tablet de 820). Algo que aparece abajo no brinca; algo que baja, sí. */}
        <Card
          component="aside"
          aria-label="Detalle del día elegido"
          sx={{
            position: { lg: vista === 'mes' ? 'sticky' : 'static' },
            top: { lg: 16 },
            display: primeraCarga && vista === 'mes' ? { xs: 'none', lg: 'block' } : undefined,
          }}
        >
          <CardContent>
            <PanelDelDia
              tenantId={tenantId}
              clave={diaElegido}
              eventos={delDia}
              sinClases={mapaSinClases.get(diaElegido) ?? []}
              cargando={cargando}
              cursos={cursos}
              esTutor={permisos.esTutor}
              puedeCrear={puedeCrear}
              esDireccion={esDireccion}
              puedeTocar={puedeTocar}
              onCambio={cargar}
            />
          </CardContent>
        </Card>
      </Box>
    </Pagina>
  );
}

/* ── Leyenda ────────────────────────────────────────────────────────────── */

function Leyenda() {
  const muestra = (sx: object) => (
    <Box aria-hidden component="span" sx={{ width: 16, height: 16, borderRadius: 'var(--ae-radio-sm)', display: 'inline-block', flexShrink: 0, ...sx }} />
  );
  return (
    <Stack
      direction="row"
      spacing={2}
      useFlexGap
      flexWrap="wrap"
      sx={{ mt: 1, color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)' }}
      aria-label="Qué significa cada color"
    >
      <Stack direction="row" spacing={1} alignItems="center">
        {muestra({ bgcolor: 'var(--ae-aviso-fondo)', border: '1px solid var(--ae-aviso)' })}
        <span>Todo el plantel</span>
      </Stack>
      <Stack direction="row" spacing={1} alignItems="center">
        {muestra({ bgcolor: 'var(--ae-primario-fondo)' })}
        <span>De una materia</span>
      </Stack>
      <Stack direction="row" spacing={1} alignItems="center">
        {muestra({ background: RAYADO, border: '1px solid var(--ae-borde-fuerte)' })}
        <span>Sin clases</span>
      </Stack>
    </Stack>
  );
}

/** El rayado de «sin clases»: se distingue del fin de semana sin depender del color. */
const RAYADO =
  'repeating-linear-gradient(135deg, var(--ae-superficie-hundida) 0 5px, var(--ae-superficie) 5px 10px)';

/* ── Rejilla del mes ────────────────────────────────────────────────────── */

function RejillaMes({
  ancla,
  casillas,
  mapa,
  mapaSinClases,
  diaElegido,
  onElegir,
  cargando,
  primeraCarga,
}: {
  ancla: Dayjs;
  casillas: Casilla[];
  mapa: Map<string, EventoCalendarioConCurso[]>;
  mapaSinClases: Map<string, DiaNoLaborable[]>;
  diaElegido: string;
  onElegir: (clave: string) => void;
  cargando: boolean;
  primeraCarga: boolean;
}) {
  if (primeraCarga) {
    const semanas = casillas.length / 7;
    // Encabezado de 34 px más cada semana con su alto mínimo: 64 en el teléfono (puntos) y 108 + borde en tablet.
    return (
      <Card aria-busy aria-label={`Cargando el calendario de ${mesYAnio(ancla)}`}>
        <Skeleton variant="rectangular" animation="wave" sx={{ height: { xs: 34 + semanas * 65, sm: 34 + semanas * 109 }, bgcolor: 'var(--ae-superficie-hundida)' }} />
      </Card>
    );
  }
  return (
    <Card>
      <Box
        component="table"
        aria-label={`Calendario de ${mesYAnio(ancla)}`}
        // Mientras llegan los eventos la rejilla ya está pintada (los días no dependen de ellos): solo se apaga un poco.
        // Antes se le añadía debajo un esqueleto de 80 px que luego se quitaba y empujaba la página (CLS 0.17).
        aria-busy={cargando}
        sx={{
          opacity: cargando ? 0.6 : 1,
          transition: 'opacity var(--ae-dur-rapida) var(--ae-curva)',
          width: '100%',
          borderCollapse: 'collapse',
          tableLayout: 'fixed',
          '& th': {
            padding: '8px 4px',
            fontSize: '0.75rem',
            letterSpacing: 'var(--ae-tracking-ancho)',
            textTransform: 'uppercase',
            color: 'var(--ae-texto-suave)',
            borderBottom: '1px solid var(--ae-borde)',
          },
          // `height: 1px` en la celda y `height: 100%` en el botón: así todas las casillas de una semana miden lo mismo (si no,
          // la de fin de semana dejaba un hueco blanco bajo su fondo gris cuando la de al lado tenía dos eventos).
          '& td': { padding: 0, border: '1px solid var(--ae-borde)', verticalAlign: 'top', height: '1px' },
          '& tr > td:first-of-type': { borderLeft: 0 },
          '& tr > td:last-of-type': { borderRight: 0 },
          '& tbody tr:last-of-type > td': { borderBottom: 0 },
        }}
      >
        <thead>
          <tr>
            {DIAS_SEMANA.map((d, i) => (
              <th key={d} scope="col">
                <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                  {d}
                </Box>
                <Box component="abbr" title={d} sx={{ display: { xs: 'inline', sm: 'none' }, textDecoration: 'none' }}>
                  {DIAS_SEMANA_CORTOS[i]}
                </Box>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: casillas.length / 7 }, (_, semana) => (
            <tr key={semana}>
              {casillas.slice(semana * 7, semana * 7 + 7).map((c) => {
                const delDiaCasilla = mapa.get(c.clave) ?? [];
                const cerrado = mapaSinClases.get(c.clave) ?? [];
                const elegido = c.clave === diaElegido;
                const etiquetaCerrado = cerrado.length > 0 ? `Sin clases: ${cerrado.map(describirSinClases).join(', ')}. ` : '';
                return (
                  <Box component="td" key={c.clave}>
                    <Box
                      component="button"
                      type="button"
                      onClick={() => onElegir(c.clave)}
                      aria-pressed={elegido}
                      aria-current={c.esHoy ? 'date' : undefined}
                      aria-label={`${c.dia}${delDiaCasilla
                        .slice(0, POR_CASILLA)
                        .map((ev) => ` ${ev.titulo}`)
                        .join('')}${delDiaCasilla.length > POR_CASILLA ? ` +${delDiaCasilla.length - POR_CASILLA} más` : ''}. ${fechaLarga(c.clave)}. ${etiquetaCerrado}${
                        delDiaCasilla.length === 0
                          ? 'Sin eventos'
                          : `${delDiaCasilla.length} ${delDiaCasilla.length === 1 ? 'evento' : 'eventos'}`
                      }`}
                      sx={{
                        all: 'unset',
                        boxSizing: 'border-box',
                        // Flex en columna: un <button> centra su contenido en
                        // vertical, y el «9» quedaba más alto que el «11».
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'flex-start',
                        width: '100%',
                        height: '100%',
                        minHeight: { xs: 64, sm: 108 },
                        p: { xs: 0.5, sm: 1 },
                        cursor: 'pointer',
                        background: elegido
                          ? 'var(--ae-primario-fondo)'
                          : cerrado.length > 0
                            ? RAYADO
                            : c.finDeSemana
                              ? 'var(--ae-superficie-hundida)'
                              : 'transparent',
                        boxShadow: elegido ? 'inset 0 0 0 2px var(--ae-primario)' : 'none',
                        // Los días de otro mes se distinguen por el color del número, no
                        // con opacidad: al 45 % el texto bajaba a 2.9:1 (capataz).
                        overflow: 'hidden',
                        outlineOffset: '-3px',
                        transition: 'background-color var(--ae-dur-rapida) var(--ae-curva)',
                        '&:hover': { bgcolor: 'var(--ae-superficie-hundida)' },
                        '&:focus-visible': { outline: 'var(--ae-foco-grosor) solid var(--ae-foco)' },
                      }}
                    >
                      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={0.5}>
                        <Box
                          component="span"
                          className="ae-cifras"
                          sx={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minWidth: 24,
                            height: 24,
                            borderRadius: 'var(--ae-radio-pill)',
                            fontSize: 'var(--ae-texto-sm)',
                            fontWeight: c.esHoy ? 700 : 500,
                            bgcolor: c.esHoy ? 'var(--ae-primario)' : 'transparent',
                            // Lo que el sistema calcula que SE LEE sobre la marca.
                            color: c.esHoy
                              ? 'var(--ae-primario-contraste)'
                              : c.delMes
                                ? 'inherit'
                                : 'var(--ae-texto-suave)',
                            fontStyle: c.delMes ? 'normal' : 'italic',
                          }}
                        >
                          {c.dia}
                        </Box>
                        {' '}
                      </Stack>

                      {/* Espacios entre los bloques: sin ellos el texto visible de la casilla se junta («30Examen…») y el nombre
                          accesible, que sí lleva espacios, ya no lo contiene (axe label-content-name-mismatch). */}
                      {' '}
                      {/* En el teléfono, puntos; en pantalla grande, títulos. */}
                      <Stack direction="row" spacing={0.5} sx={{ display: { xs: 'flex', sm: 'none' }, mt: 1, flexWrap: 'wrap', gap: 0.5 }}>
                        {delDiaCasilla.slice(0, 4).map((ev) => (
                          <Box
                            key={ev.id}
                            sx={{
                              width: 8,
                              height: 8,
                              borderRadius: 'var(--ae-radio-pill)',
                              bgcolor: ev.cursoId ? 'var(--ae-primario)' : 'var(--ae-aviso)',
                            }}
                          />
                        ))}
                      </Stack>

                      <Stack spacing={0.5} sx={{ mt: 0.5, display: { xs: 'none', sm: 'flex' } }}>
                        {delDiaCasilla.slice(0, POR_CASILLA).map((ev) => (
                          <React.Fragment key={ev.id}>
                          <Box
                            sx={{
                              fontSize: 'var(--ae-texto-sm)',
                              lineHeight: 1.3,
                              px: 0.5,
                              py: 0.5,
                              borderRadius: 'var(--ae-radio-sm)',
                              // Plantel con borde, materia sin él: no depende del color.
                              bgcolor: ev.cursoId ? 'var(--ae-primario-fondo)' : 'var(--ae-aviso-fondo)',
                              border: ev.cursoId ? '1px solid transparent' : '1px solid var(--ae-aviso)',
                              color: 'var(--ae-texto)',
                              // El título entero, en los renglones que haga falta: a 14 px en una casilla de 95 px, «Examen d…» no
                              // dice nada, y un recorte a dos renglones dejaba el tercero escondido y encimado con el siguiente.
                              flexShrink: 0,
                              // Partir por sílabas con guion («comunica-ción») y no letra a letra: con `anywhere`, en la casilla de
                              // 95 px de 1366 salía «Pensamie / nto matemátic / o». Si el navegador no trae diccionario, corta la
                              // palabra solo cuando no cabe entera.
                              overflowWrap: 'break-word',
                              hyphens: 'auto',
                              WebkitHyphens: 'auto',
                            }}
                            title={ev.titulo}
                          >
                            {ev.titulo}
                          </Box>
                          {' '}
                          </React.Fragment>
                        ))}
                        {delDiaCasilla.length > POR_CASILLA && (
                          <Box component="span" sx={{ fontSize: 'var(--ae-texto-xs)', color: 'var(--ae-texto-suave)', px: 0.5 }}>
                            +{delDiaCasilla.length - POR_CASILLA} más
                          </Box>
                        )}
                      </Stack>
                    </Box>
                  </Box>
                );
              })}
            </tr>
          ))}
        </tbody>
      </Box>
    </Card>
  );
}

/* ── Vista de semana ────────────────────────────────────────────────────── */

function VistaSemana({
  dias,
  mapa,
  mapaSinClases,
  diaElegido,
  onElegir,
  cargando,
}: {
  dias: Casilla[];
  mapa: Map<string, EventoCalendarioConCurso[]>;
  mapaSinClases: Map<string, DiaNoLaborable[]>;
  diaElegido: string;
  onElegir: (clave: string) => void;
  cargando: boolean;
}) {
  return (
    <Card>
      <Box
        component="ol"
        aria-label="Días de la semana"
        sx={{
          listStyle: 'none',
          m: 0,
          p: 0,
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'repeat(7, minmax(0, 1fr))' },
        }}
      >
        {dias.map((d, i) => {
          const evs = mapa.get(d.clave) ?? [];
          const cerrado = mapaSinClases.get(d.clave) ?? [];
          const elegido = d.clave === diaElegido;
          return (
            <Box
              component="li"
              key={d.clave}
              sx={{
                borderRight: { md: i < 6 ? '1px solid var(--ae-borde)' : 0 },
                borderBottom: { xs: i < 6 ? '1px solid var(--ae-borde)' : 0, md: 0 },
                minHeight: { md: 360 },
                background: cerrado.length > 0 ? RAYADO : d.finDeSemana ? 'var(--ae-superficie-hundida)' : 'transparent',
              }}
            >
              <Box
                component="button"
                type="button"
                onClick={() => onElegir(d.clave)}
                aria-pressed={elegido}
                aria-current={d.esHoy ? 'date' : undefined}
                sx={{
                  all: 'unset',
                  boxSizing: 'border-box',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'flex-start',
                  width: '100%',
                  height: '100%',
                  p: 1,
                  cursor: 'pointer',
                  boxShadow: elegido ? 'inset 0 0 0 2px var(--ae-primario)' : 'none',
                  '&:hover': { bgcolor: 'var(--ae-superficie-hundida)' },
                  '&:focus-visible': { outline: 'var(--ae-foco-grosor) solid var(--ae-foco)', outlineOffset: '-3px' },
                }}
              >
                <Stack direction={{ xs: 'row', md: 'column' }} spacing={{ xs: 1, md: 0 }} alignItems={{ xs: 'baseline', md: 'flex-start' }} sx={{ mb: 1 }}>
                  <Typography
                    component="span"
                    sx={{ fontSize: '0.75rem', fontWeight: 600, letterSpacing: 'var(--ae-tracking-ancho)', textTransform: 'uppercase', color: 'var(--ae-texto-suave)' }}
                  >
                    {DIAS_SEMANA[i]}
                  </Typography>
                  <Typography
                    component="span"
                    className="ae-cifras"
                    sx={{
                      fontSize: { xs: '1rem', md: '1.5rem' },
                      fontWeight: 700,
                      lineHeight: 1.2,
                      color: d.esHoy ? 'var(--ae-primario)' : 'var(--ae-texto)',
                    }}
                  >
                    {d.dia}
                  </Typography>
                </Stack>
                {cerrado.length > 0 && (
                  <Typography variant="caption" component="p" sx={{ fontWeight: 600, color: 'var(--ae-texto-suave)', mb: 1 }}>
                    Sin clases · {cerrado.map(describirSinClases).join(', ')}
                  </Typography>
                )}
                {cargando ? (
                  <FilasEsqueleto n={1} alto={36} />
                ) : evs.length === 0 ? (
                  cerrado.length === 0 && (
                    <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                      Nada agendado
                    </Typography>
                  )
                ) : (
                  <Stack spacing={1}>
                    {evs.map((ev) => (
                      <Box
                        key={ev.id}
                        sx={{
                          px: 1,
                          py: 0.5,
                          borderRadius: 'var(--ae-radio-sm)',
                          bgcolor: ev.cursoId ? 'var(--ae-primario-fondo)' : 'var(--ae-aviso-fondo)',
                          borderLeft: ev.cursoId ? '3px solid var(--ae-primario)' : '3px solid var(--ae-aviso)',
                        }}
                      >
                        <Typography lang="es" sx={{ fontSize: 'var(--ae-texto-sm)', fontWeight: 600, lineHeight: 1.3, overflowWrap: 'break-word', hyphens: 'auto' }}>
                          {ev.titulo}
                        </Typography>
                        <Typography className="ae-cifras" sx={{ fontSize: 'var(--ae-texto-xs)', color: 'var(--ae-texto-suave)' }}>
                          {franja(ev)}
                          {ev.curso ? ` · ${ev.curso.nombre}` : ''}
                        </Typography>
                      </Box>
                    ))}
                  </Stack>
                )}
              </Box>
            </Box>
          );
        })}
      </Box>
    </Card>
  );
}
