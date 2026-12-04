'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Alert,
  Box,
  Button,
  Collapse,
  Divider,
  IconButton,
  Link as MuiLink,
  Menu,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/EditOutlined';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';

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
} from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import {
  CALIFICACION_APROBATORIA,
  aulaEscolar,
  libroDeCalificaciones,
  periodosDelCiclo,
  type CategoriaDelLibro,
  type PeriodoDelCiclo,
  type LibroDelCurso,
} from '../../../lib/api';
import { fechaCorta } from '../../../lib/reloj';

/* ══════════════════════════════════════════════════════════════════════════
   LIBRO DE CALIFICACIONES — alumnos × tareas de un curso en el periodo

   Lo que el maestro viene a resolver:
     1. ¿Cómo va el grupo y quién está en riesgo?   ← KPIs y la columna final
     2. ¿Qué le falta a cada quien?                 ← celdas «sin entregar»
     3. ¿Cuánto vale cada cosa?                      ← categorías y pesos
   La calificación sugerida la calcula el servidor (lo vencido sin entregar
   cuenta como 0; lo exento no cuenta); aquí solo se pinta.
   ══════════════════════════════════════════════════════════════════════════ */

type Libro = LibroDelCurso;
type Celda = Libro['alumnos'][number]['celdas'][number];
type Tarea = Libro['tareas'][number];

const leerParam = (n: string) =>
  typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get(n);

/** Lo que dice una celda: nota, exenta, cero por no entregar o nada todavía. */
function valorDe(
  c: Celda,
  _t?: Tarea,
  _ahora?: number,
): { texto: string; tono?: 'peligro' | 'tenue' | 'aviso' } {
  switch (c.estado) {
    case 'EXENTA':
      return { texto: 'Exenta', tono: 'tenue' };
    case 'DEVUELTA':
      return { texto: 'Devuelta', tono: 'aviso' };
    case 'POR_CALIFICAR':
      return { texto: 'Por calificar', tono: 'tenue' };
    case 'SIN_ENTREGAR':
      // Cuenta como 0, pero no es un 0 de calificación: se dice.
      return { texto: 'No entregó', tono: 'peligro' };
    case 'CON_PRORROGA':
      return { texto: 'Con prórroga', tono: 'tenue' };
    case 'PENDIENTE':
      return { texto: '—', tono: 'tenue' };
    default:
      return c.calificacion === null
        ? { texto: '—', tono: 'tenue' }
        : {
            texto: String(c.calificacion),
            tono: c.calificacion < CALIFICACION_APROBATORIA ? 'peligro' : undefined,
          };
  }
}

const COLOR = {
  peligro: 'var(--ae-peligro)',
  tenue: 'var(--ae-texto-tenue)',
  aviso: 'var(--ae-aviso)',
} as const;

function csvDelLibro(l: Libro, ahora: number): string {
  const esc = (crudo: string) => {
    // Una celda que empieza con = + - @ la ejecuta Excel como fórmula.
    const v = /^[=+\-@\t\r]/.test(crudo) ? `'${crudo}` : crudo;
    return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  void ahora;
  const cab = ['Alumno', ...l.tareas.map((t) => t.titulo), 'Sugerida'];
  const filas = l.alumnos.map((a) => [
    a.nombre,
    // Lo que cuenta (0 si no entregó, vacío si no cuenta); el estado va aparte en pantalla.
    ...a.celdas.map((c) => (c.valor === null ? '' : String(c.valor))),
    a.sugerida === null ? '' : String(a.sugerida),
  ]);
  return [cab, ...filas].map((f) => f.map(esc).join(',')).join('\n');
}

export default function LibroPage() {
  const yo = useUsuario();
  const tenantId = yo?.tenantId ?? null;
  const tema = useTheme();
  const ancho = useMediaQuery(tema.breakpoints.up('md'));
  const aviso = useAviso();
  /** `undefined` = todavía no se lee la dirección (evita el parpadeo de «Elige un curso»). */
  const [cursoId, setCursoId] = React.useState<string | null | undefined>(undefined);
  const [curso, setCurso] = React.useState<{
    nombre: string;
    grupo: string;
  } | null>(null);
  const [libro, setLibro] = React.useState<Libro | null>(null);
  const [periodoId, setPeriodoId] = React.useState<string | null>(null);
  const [periodos, setPeriodos] = React.useState<PeriodoDelCiclo[]>([]);
  const [error, setError] = React.useState<unknown>(null);
  const ahora = React.useMemo(() => Date.now(), [libro]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    setCursoId(leerParam('curso'));
    setPeriodoId(leerParam('periodo'));
  }, []);

  const cargar = React.useCallback(async () => {
    if (!tenantId || !cursoId) return;
    setError(null);
    try {
      const [l, c] = await Promise.all([
        libroDeCalificaciones.libro(tenantId, cursoId, periodoId ?? undefined),
        aulaEscolar.curso(tenantId, cursoId).catch(() => null),
      ]);
      // Los periodos del ciclo, para poder abrir uno anterior y cerrarlo. Se esperan ANTES de enseñar el libro: el
      // selector de periodo vive en el encabezado y, si llegaba después, el encabezado crecía de 1 a 2 renglones y
      // empujaba todo lo de abajo (CLS 0.1 a 0.13 en tablet y laptop).
      const ps =
        c?.grupo?.cicloId
          ? await periodosDelCiclo
              .listar(tenantId, c.grupo.cicloId)
              .then((r) => [...r.periodos].sort((a, b) => a.orden - b.orden))
              .catch(() => [] as PeriodoDelCiclo[])
          : [];
      // Un solo render: título, selector de periodo y libro nacen juntos.
      setPeriodos(ps);
      if (c) setCurso({ nombre: c.nombre, grupo: c.grupo?.nombre ?? '' });
      setLibro(l);
    } catch (e) {
      setError(e);
    }
  }, [tenantId, cursoId, periodoId]);
  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  function elegirPeriodo(id: string) {
    setPeriodoId(id);
    setLibro(null);
    const u = new URL(window.location.href);
    u.searchParams.set('periodo', id);
    window.history.replaceState(null, '', u.toString());
  }

  const [menu, setMenu] = React.useState<{
    ancla: HTMLElement;
    alumnoId: string;
    nombre: string;
    tarea: Tarea;
    celda: Celda;
  } | null>(null);

  async function exentar(exenta: boolean) {
    if (!menu || !tenantId) return;
    const { tarea, alumnoId, nombre } = menu;
    setMenu(null);
    try {
      await libroDeCalificaciones.exentar(tenantId, tarea.id, alumnoId, exenta);
      aviso.exito(
        exenta
          ? `${nombre.split(/\s+/)[0]} ya no tiene que entregar «${tarea.titulo}»: no cuenta en su promedio.`
          : `«${tarea.titulo}» vuelve a contar para ${nombre.split(/\s+/)[0]}.`,
      );
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    }
  }

  async function asignar(t: Tarea, categoriaId: string | null) {
    if (!tenantId) return;
    try {
      await libroDeCalificaciones.asignarCategoria(tenantId, t.id, categoriaId);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    }
  }

  function descargar() {
    if (!libro) return;
    const url = URL.createObjectURL(
      new Blob(['﻿' + csvDelLibro(libro, ahora)], {
        type: 'text/csv;charset=utf-8',
      }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = `libro-${(curso?.nombre ?? 'curso').toLowerCase().replace(/[^a-z0-9áéíóúñü]+/gi, '-')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const sugeridas = (libro?.alumnos ?? [])
    .map((a) => a.sugerida)
    .filter((n): n is number => n !== null);
  const promedioGrupo = sugeridas.length
    ? Math.round((sugeridas.reduce((s, n) => s + n, 0) / sugeridas.length) * 10) / 10
    : null;
  const enRiesgo = sugeridas.filter((n) => n < CALIFICACION_APROBATORIA).length;
  const porCalificar = (libro?.alumnos ?? []).reduce(
    (s, a) => s + a.celdas.filter((c) => c.estado === 'POR_CALIFICAR').length,
    0,
  );

  const migas = cursoId ? (
    <MuiLink component={Link} href={`/aula?curso=${encodeURIComponent(cursoId)}`}>
      ← Volver al aula
    </MuiLink>
  ) : undefined;

  return (
    <Pagina
      titulo="Libro de calificaciones"
      descripcion={[curso?.nombre, curso?.grupo && `Grupo ${curso.grupo}`, libro?.periodo?.nombre]
        .filter(Boolean)
        .join(' · ')}
      migas={migas}
      acciones={
        <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 1 }}>
          {periodos.length > 1 && (
            <TextField
              select
              size="small"
              label="Periodo"
              value={periodoId ?? libro?.periodo?.id ?? ''}
              onChange={(e) => elegirPeriodo(e.target.value)}
              SelectProps={{ native: true }}
              // Ancho propio: el tema lo estira a toda la línea y «Descargar CSV» bajaba a un segundo renglón.
              sx={{ minWidth: 160, width: { xs: '100%', sm: 200 } }}
            >
              {periodos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                  {p.cerradoEn ? ' (cerrado)' : ''}
                </option>
              ))}
            </TextField>
          )}
          {libro && libro.alumnos.length > 0 && (
            <Button variant="outlined" startIcon={<FileDownloadOutlinedIcon />} onClick={descargar}>
              Descargar CSV
            </Button>
          )}
        </Stack>
      }
    >
      {cursoId === null && yo && (
        <EstadoVacio
          titulo="Elige un curso"
          descripcion="El libro se abre desde la materia, en el aula."
          accion={
            <Button component={Link} href="/aula" variant="contained">
              Ir al aula
            </Button>
          }
        />
      )}
      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}
      {cursoId && !libro && error == null && <Cargando etiqueta="Abriendo el libro…" alto={240} />}

      {libro && (
        <>
          <FilaKpis>
            <Kpi
              etiqueta="Promedio del grupo"
              valor={promedioGrupo ?? '—'}
              ayuda={`${sugeridas.length} de ${libro.alumnos.length} con calificación`}
              href="#calificaciones"
              etiquetaEnlace="Ver las calificaciones"
            />
            <Kpi
              etiqueta="En riesgo"
              valor={enRiesgo}
              ayuda={`debajo de ${CALIFICACION_APROBATORIA}`}
              tono={enRiesgo ? 'peligro' : undefined}
              href="#calificaciones"
              etiquetaEnlace="Ver quién va en riesgo"
            />
            <Kpi
              etiqueta="Tareas del periodo"
              valor={libro.tareas.length}
              href={`/aula?curso=${encodeURIComponent(cursoId ?? '')}#tareas`}
              etiquetaEnlace="Ver las tareas en el aula"
            />
            <Kpi
              etiqueta="Entregas por calificar"
              valor={porCalificar}
              tono={porCalificar ? 'aviso' : undefined}
              href={`/aula?curso=${encodeURIComponent(cursoId ?? '')}#tareas`}
              etiquetaEnlace="Calificar en el aula"
            />
          </FilaKpis>

          <Categorias
            tenantId={tenantId ?? ''}
            cursoId={cursoId ?? ''}
            libro={libro}
            alCambiar={() => void cargar()}
          />

          <Seccion
            id="calificaciones"
            titulo="Calificaciones"
            descripcion="Toca una celda para exentar a un alumno de esa tarea. Lo vencido sin entregar cuenta como 0."
          >
            {libro.alumnos.length === 0 || libro.tareas.length === 0 ? (
              <EstadoVacio
                titulo={
                  libro.alumnos.length === 0
                    ? 'El grupo no tiene alumnos'
                    : 'Sin tareas en este periodo'
                }
                descripcion={
                  libro.alumnos.length === 0
                    ? 'Cuando control escolar inscriba alumnos en el grupo aparecerán aquí.'
                    : 'Las tareas que venzan dentro del periodo aparecen como columnas.'
                }
              />
            ) : ancho ? (
              <Rejilla libro={libro} ahora={ahora} alAbrir={setMenu} alAsignar={asignar} />
            ) : (
              <ListaMovil libro={libro} ahora={ahora} alAbrir={setMenu} alAsignar={asignar} />
            )}
          </Seccion>
        </>
      )}

      <Menu anchorEl={menu?.ancla ?? null} open={Boolean(menu)} onClose={() => setMenu(null)}>
        {menu && (
          <Box sx={{ px: 2, py: 1, maxWidth: 280 }}>
            <Typography variant="body2" fontWeight={600} noWrap>
              {menu.nombre}
            </Typography>
            <Typography
              variant="caption"
              sx={{ color: 'var(--ae-texto-suave)' }}
              noWrap
              component="p"
            >
              {menu.tarea.titulo}
            </Typography>
          </Box>
        )}
        <Divider />
        {menu && !menu.celda.exenta && (
          <MenuItem onClick={() => void exentar(true)}>Exentar de esta tarea</MenuItem>
        )}
        {menu && menu.celda.exenta && (
          <MenuItem onClick={() => void exentar(false)}>Quitar la exención</MenuItem>
        )}
        {menu && cursoId && (
          <MenuItem
            component={Link}
            href={`/aula?curso=${encodeURIComponent(cursoId)}&tarea=${encodeURIComponent(menu.tarea.id)}`}
          >
            Calificar en el aula
          </MenuItem>
        )}
      </Menu>
    </Pagina>
  );
}

/* ── Rejilla de escritorio ─────────────────────────────────────────────── */

function Rejilla({
  libro,
  ahora,
  alAbrir,
  alAsignar,
}: {
  libro: Libro;
  ahora: number;
  alAbrir: (m: {
    ancla: HTMLElement;
    alumnoId: string;
    nombre: string;
    tarea: Tarea;
    celda: Celda;
  }) => void;
  alAsignar: (t: Tarea, categoriaId: string | null) => void;
}) {
  const celdaBase = {
    px: 1.5,
    py: 1,
    borderBottom: '1px solid var(--ae-borde)',
    textAlign: 'right' as const,
    whiteSpace: 'nowrap' as const,
  };
  return (
    <Paper variant="outlined" sx={{ overflow: 'auto', maxHeight: '70vh' }}>
      <Box
        component="table"
        sx={{
          borderCollapse: 'separate',
          borderSpacing: 0,
          width: '100%',
          fontSize: 14,
        }}
      >
        <Box component="thead">
          <Box component="tr">
            <Box
              component="th"
              scope="col"
              sx={{
                ...celdaBase,
                textAlign: 'left',
                position: 'sticky',
                left: 0,
                top: 0,
                zIndex: 3,
                bgcolor: 'var(--ae-superficie)',
                minWidth: 220,
              }}
            >
              Alumno
            </Box>
            {libro.tareas.map((t) => (
              <Box
                component="th"
                scope="col"
                key={t.id}
                sx={{
                  ...celdaBase,
                  position: 'sticky',
                  top: 0,
                  zIndex: 2,
                  bgcolor: 'var(--ae-superficie)',
                  verticalAlign: 'bottom',
                  fontWeight: 600,
                  minWidth: 120,
                  maxWidth: 160,
                }}
              >
                <Typography variant="body2" fontWeight={600} noWrap title={t.titulo}>
                  {t.titulo}
                </Typography>
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }} component="p">
                  {t.venceEn ? fechaCorta(t.venceEn) : 'sin fecha'}
                </Typography>
                {libro.categorias.length > 0 && (
                  <TextField
                    select
                    size="small"
                    variant="standard"
                    value={t.categoriaId ?? ''}
                    onChange={(e) => alAsignar(t, e.target.value || null)}
                    SelectProps={{ native: true }}
                    inputProps={{ 'aria-label': `Categoría de ${t.titulo}` }}
                    sx={{
                      mt: 0.5,
                      width: '100%',
                      '& select': {
                        fontSize: 12,
                        color: t.categoriaId ? undefined : 'var(--ae-aviso)',
                      },
                    }}
                  >
                    <option value="">Sin categoría</option>
                    {libro.categorias.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre}
                      </option>
                    ))}
                  </TextField>
                )}
              </Box>
            ))}
            <Box
              component="th"
              scope="col"
              sx={{
                ...celdaBase,
                position: 'sticky',
                top: 0,
                right: 0,
                zIndex: 3,
                bgcolor: 'var(--ae-superficie)',
                borderLeft: '1px solid var(--ae-borde)',
                fontWeight: 700,
                verticalAlign: 'bottom',
              }}
            >
              Sugerida
            </Box>
          </Box>
        </Box>
        <Box component="tbody">
          {libro.alumnos.map((a) => (
            <Box component="tr" key={a.alumnoId}>
              <Box
                component="th"
                scope="row"
                sx={{
                  ...celdaBase,
                  textAlign: 'left',
                  fontWeight: 500,
                  position: 'sticky',
                  left: 0,
                  zIndex: 1,
                  bgcolor: 'var(--ae-superficie)',
                }}
              >
                {a.nombre}
              </Box>
              {a.celdas.map((c, i) => {
                const t = libro.tareas[i];
                const v = valorDe(c, t, ahora);
                return (
                  // La línea de abajo de la celda de nota va como sombra interior y no como borde: con 1 px de borde la fila
                  // medía 45 al tacto (44 del botón + 1) y el canon de un ERP es 32–44.
                  <Box
                    component="td"
                    key={c.tareaId}
                    sx={{ ...celdaBase, p: 0, borderBottom: 'none', boxShadow: 'inset 0 -1px 0 var(--ae-borde)' }}
                  >
                    <Box
                      component="button"
                      type="button"
                      onClick={(e: React.MouseEvent<HTMLElement>) =>
                        alAbrir({
                          ancla: e.currentTarget,
                          alumnoId: a.alumnoId,
                          nombre: a.nombre,
                          tarea: t,
                          celda: c,
                        })
                      }
                      aria-label={`${a.nombre}, ${t.titulo}: ${v.texto}`}
                      className="ae-cifras"
                      sx={{
                        all: 'unset',
                        boxSizing: 'border-box',
                        width: '100%',
                        px: 1.5,
                        py: 0.5,
                        // 36 con ratón (canon de un ERP de escritorio: 28–36); 44 al tacto (iPad, tablet del maestro).
                        minHeight: 36,
                        '@media (pointer: coarse)': { minHeight: 44 },
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'flex-end',
                        cursor: 'pointer',
                        color: v.tono ? COLOR[v.tono] : undefined,
                        fontStyle: c.exenta ? 'italic' : undefined,
                        '&:hover': { bgcolor: 'var(--ae-superficie-hundida)' },
                        // Al tacto no hay «hover»: sin esto el dedo no ve que la celda lo recibió.
                        '&:active': { bgcolor: 'var(--ae-superficie-hundida)' },
                        '&:focus-visible': {
                          outline: '2px solid var(--ae-foco)',
                          outlineOffset: -2,
                        },
                      }}
                    >
                      {v.texto}
                    </Box>
                  </Box>
                );
              })}
              <Box
                component="td"
                className="ae-cifras"
                sx={{
                  ...celdaBase,
                  position: 'sticky',
                  right: 0,
                  bgcolor: 'var(--ae-superficie)',
                  borderLeft: '1px solid var(--ae-borde)',
                  fontWeight: 700,
                  color:
                    a.sugerida !== null && a.sugerida < CALIFICACION_APROBATORIA
                      ? 'var(--ae-peligro)'
                      : undefined,
                }}
              >
                {a.sugerida ?? '—'}
              </Box>
            </Box>
          ))}
        </Box>
      </Box>
    </Paper>
  );
}

/* ── Teléfono: un alumno por fila, se abre para ver sus tareas ─────────── */

function ListaMovil({
  libro,
  ahora,
  alAbrir,
  alAsignar,
}: {
  libro: Libro;
  ahora: number;
  alAsignar: (t: Tarea, categoriaId: string | null) => void;
  alAbrir: (m: {
    ancla: HTMLElement;
    alumnoId: string;
    nombre: string;
    tarea: Tarea;
    celda: Celda;
  }) => void;
}) {
  const [abierto, setAbierto] = React.useState<string | null>(null);
  const [verColumnas, setVerColumnas] = React.useState(false);
  return (
    <Stack spacing={1.5}>
      {libro.categorias.length > 0 && (
        <Box>
          <Button
            onClick={() => setVerColumnas((v) => !v)}
            endIcon={
              <ExpandMoreIcon
                sx={{
                  transform: verColumnas ? 'rotate(180deg)' : 'none',
                  transition: 'transform 160ms',
                }}
              />
            }
            aria-expanded={verColumnas}
          >
            Categoría de cada tarea
          </Button>
          <Collapse in={verColumnas} unmountOnExit>
            <Paper variant="outlined" sx={{ p: 2, mt: 1 }}>
              <Stack spacing={1.5}>
                {libro.tareas.map((t) => (
                  <TextField
                    key={t.id}
                    select
                    size="small"
                    label={t.titulo}
                    value={t.categoriaId ?? ''}
                    onChange={(e) => alAsignar(t, e.target.value || null)}
                    SelectProps={{ native: true }}
                  >
                    <option value="">Sin categoría</option>
                    {libro.categorias.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre}
                      </option>
                    ))}
                  </TextField>
                ))}
              </Stack>
            </Paper>
          </Collapse>
        </Box>
      )}
      <Paper variant="outlined" component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {libro.alumnos.map((a, n) => {
          const esta = abierto === a.alumnoId;
          const ceros = a.celdas.filter((c) => c.estado === 'SIN_ENTREGAR').length;
          return (
            <li key={a.alumnoId}>
              {n > 0 && <Divider component="div" />}
              <Box
                component="button"
                type="button"
                onClick={() => setAbierto(esta ? null : a.alumnoId)}
                aria-expanded={esta}
                sx={{
                  all: 'unset',
                  boxSizing: 'border-box',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.5,
                  width: '100%',
                  px: 2,
                  py: 0.5,
                  // 56 y no 69: una fila con título y subtítulo en el teléfono mide 56 como mínimo (capataz,
                  // «movil-fila-apretada» pide ≥ 56); el relleno de arriba y abajo ya no lo estira.
                  minHeight: 56,
                  cursor: 'pointer',
                  '&:active': { bgcolor: 'var(--ae-superficie-hundida)' },
                  '&:focus-visible': {
                    outline: '2px solid var(--ae-foco)',
                    outlineOffset: -2,
                  },
                }}
              >
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" fontWeight={600} noWrap>
                    {a.nombre}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      color: ceros ? 'var(--ae-peligro)' : 'var(--ae-texto-suave)',
                    }}
                  >
                    {ceros ? `${ceros} sin entregar` : 'al corriente'}
                  </Typography>
                </Box>
                <Typography
                  variant="h5"
                  component="span"
                  className="ae-cifras"
                  sx={{
                    color:
                      a.sugerida !== null && a.sugerida < CALIFICACION_APROBATORIA
                        ? 'var(--ae-peligro)'
                        : undefined,
                  }}
                >
                  {a.sugerida ?? '—'}
                </Typography>
                <ExpandMoreIcon
                  aria-hidden
                  sx={{
                    transform: esta ? 'rotate(180deg)' : 'none',
                    transition: 'transform 160ms',
                  }}
                />
              </Box>
              <Collapse in={esta} unmountOnExit>
                <Box sx={{ px: 2, pb: 1.5 }}>
                  {a.porCategoria.length > 1 && (
                    <Typography
                      variant="caption"
                      component="p"
                      sx={{ mb: 1, color: 'var(--ae-texto-suave)' }}
                    >
                      {a.porCategoria
                        .map((c) => `${c.nombre} ${c.promedio ?? '—'} (${c.peso} %)`)
                        .join(' · ')}
                    </Typography>
                  )}
                  {a.celdas.map((c, i) => {
                    const t = libro.tareas[i];
                    const v = valorDe(c, t, ahora);
                    return (
                      <Box
                        key={c.tareaId}
                        component="button"
                        type="button"
                        onClick={(e: React.MouseEvent<HTMLElement>) =>
                          alAbrir({
                            ancla: e.currentTarget,
                            alumnoId: a.alumnoId,
                            nombre: a.nombre,
                            tarea: t,
                            celda: c,
                          })
                        }
                        sx={{
                          all: 'unset',
                          boxSizing: 'border-box',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 1,
                          width: '100%',
                          minHeight: 44,
                          borderTop: '1px solid var(--ae-borde)',
                          cursor: 'pointer',
                          '&:active': { bgcolor: 'var(--ae-superficie-hundida)' },
                          '&:focus-visible': {
                            outline: '2px solid var(--ae-foco)',
                            outlineOffset: -2,
                          },
                        }}
                      >
                        <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>
                          {t.titulo}
                        </Typography>
                        <Typography
                          variant="body2"
                          className="ae-cifras"
                          sx={{
                            color: v.tono ? COLOR[v.tono] : undefined,
                            fontStyle: c.exenta ? 'italic' : undefined,
                          }}
                        >
                          {v.texto}
                        </Typography>
                      </Box>
                    );
                  })}
                </Box>
              </Collapse>
            </li>
          );
        })}
      </Paper>
    </Stack>
  );
}

/* ── Categorías y pesos ────────────────────────────────────────────────── */

function Categorias({
  tenantId,
  cursoId,
  libro,
  alCambiar,
}: {
  tenantId: string;
  cursoId: string;
  libro: Libro;
  alCambiar: () => void;
}) {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [editando, setEditando] = React.useState<CategoriaDelLibro | 'nueva' | null>(null);
  const [nombre, setNombre] = React.useState('');
  const [peso, setPeso] = React.useState('');
  const [guardando, setGuardando] = React.useState(false);
  const cats = libro.categorias;
  const libre = Math.round((100 - libro.sumaPesos) * 100) / 100;

  function abrir(c: CategoriaDelLibro | 'nueva') {
    setEditando(c);
    setNombre(c === 'nueva' ? '' : c.nombre);
    setPeso(c === 'nueva' ? (libre > 0 ? String(libre) : '') : String(c.peso));
  }

  const pesoNum = Number(peso.replace(',', '.'));
  const pesoMal =
    peso.trim() !== '' && (!Number.isFinite(pesoNum) || pesoNum <= 0 || pesoNum > 100);

  async function guardar() {
    if (!editando) return;
    setGuardando(true);
    try {
      await libroDeCalificaciones.guardarCategoria(tenantId, cursoId, {
        ...(editando === 'nueva'
          ? { orden: cats.length }
          : { id: editando.id, orden: editando.orden }),
        nombre: nombre.trim(),
        peso: pesoNum,
      });
      setEditando(null);
      alCambiar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  async function borrar(c: CategoriaDelLibro) {
    const suyas = libro.tareas.filter((t) => t.categoriaId === c.id).length;
    if (suyas > 0) {
      aviso.aviso(
        `«${c.nombre}» tiene ${suyas} ${suyas === 1 ? 'tarea' : 'tareas'}. Pásalas a otra categoría y luego quítala.`,
      );
      return;
    }
    const r = await confirmar({
      titulo: `¿Quitar «${c.nombre}»?`,
      descripcion: 'No tiene tareas. Su peso queda libre para otra categoría.',
      textoConfirmar: 'Quitar',
      destructivo: true,
    });
    if (!r.confirmado) return;
    try {
      await libroDeCalificaciones.borrarCategoria(tenantId, cursoId, c.id);
      alCambiar();
    } catch (e) {
      aviso.desdeError(e);
    }
  }

  return (
    <Seccion
      titulo="Categorías y pesos"
      descripcion={
        cats.length === 0
          ? 'Sin categorías, todas las tareas pesan según sus puntos. Con categorías (tareas, exámenes, proyecto…) cada una vale su porcentaje.'
          : `Suman ${libro.sumaPesos} %.`
      }
    >
      <Stack spacing={1.5}>
        {cats.length > 0 && libro.sumaPesos !== 100 && (
          <Alert severity="warning">
            Los pesos suman {libro.sumaPesos} %; faltan {libre} % para llegar a 100. La sugerida se
            calcula con lo que hay, repartido.
          </Alert>
        )}
        {libro.sinCategoria > 0 && (
          <Alert severity="warning">
            {libro.sinCategoria === 1
              ? 'Una tarea no tiene categoría y no cuenta para el total.'
              : `${libro.sinCategoria} tareas no tienen categoría y no cuentan para el total.`}{' '}
            Asígnasela abajo, en la cabecera de su columna (en el teléfono, en «Categoría de cada tarea»).
          </Alert>
        )}
        {cats.length > 0 && (
          <Paper variant="outlined" component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {cats.map((c, n) => (
              <li key={c.id}>
                {n > 0 && <Divider component="div" />}
                <Stack
                  direction="row"
                  alignItems="center"
                  spacing={1}
                  sx={{ pl: 2, pr: 1, py: 0.5, minHeight: 48 }}
                >
                  <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap>
                    {c.nombre}
                  </Typography>
                  <Typography variant="body2" className="ae-cifras" fontWeight={600}>
                    {c.peso} %
                  </Typography>
                  <IconButton aria-label={`Editar ${c.nombre}`} onClick={() => abrir(c)}>
                    <EditIcon fontSize="small" />
                  </IconButton>
                  <IconButton aria-label={`Quitar ${c.nombre}`} onClick={() => void borrar(c)}>
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </Stack>
              </li>
            ))}
          </Paper>
        )}
        <Collapse in={editando !== null} unmountOnExit>
          <Paper variant="outlined" sx={{ p: 2 }}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={1.5}
              alignItems={{ sm: 'flex-start' }}
            >
              <TextField
                size="small"
                label="Nombre"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                inputProps={{ maxLength: 60 }}
                placeholder="Exámenes"
                sx={{ flex: 1 }}
                autoFocus
              />
              <TextField
                size="small"
                label="Peso (%)"
                value={peso}
                onChange={(e) => setPeso(e.target.value)}
                inputProps={{ inputMode: 'decimal' }}
                error={pesoMal}
                helperText={
                  pesoMal
                    ? 'Mayor que 0 y hasta 100'
                    : editando === 'nueva' && libre > 0
                      ? `Quedan ${libre} %`
                      : ' '
                }
                sx={{ width: { xs: '100%', sm: 140 } }}
              />
              <Stack direction="row" spacing={1} sx={{ pt: { sm: 0.25 } }}>
                <Button onClick={() => setEditando(null)} disabled={guardando}>
                  Cancelar
                </Button>
                <Button
                  variant="contained"
                  disabled={guardando || !nombre.trim() || peso.trim() === '' || pesoMal}
                  onClick={() => void guardar()}
                >
                  {guardando ? 'Guardando…' : 'Guardar'}
                </Button>
              </Stack>
            </Stack>
          </Paper>
        </Collapse>
        {editando === null && (
          <Box>
            <Button
              startIcon={<AddIcon />}
              onClick={() => abrir('nueva')}
              disabled={libre <= 0 && cats.length > 0}
            >
              Agregar categoría
            </Button>
            {libre <= 0 && cats.length > 0 && (
              <Typography variant="caption" component="p" sx={{ color: 'var(--ae-texto-suave)' }}>
                Los pesos ya suman 100 %: baja el de alguna para agregar otra.
              </Typography>
            )}
          </Box>
        )}
      </Stack>
    </Seccion>
  );
}
