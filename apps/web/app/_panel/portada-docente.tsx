'use client';

import * as React from 'react';
import { Alert, AlertTitle, Box, Button, ButtonBase, Card, Chip, Collapse, LinearProgress, Stack, Typography, useMediaQuery } from '@mui/material';
import ExpandIcon from '@mui/icons-material/ExpandMoreOutlined';
import RefreshIcon from '@mui/icons-material/Refresh';
import SensorsOffIcon from '@mui/icons-material/SensorsOffOutlined';
import EventIcon from '@mui/icons-material/EventOutlined';
import Link from 'next/link';

import { useUsuario } from '../../components/sesion-guard';
import {
  Cargando,
  EstadoError,
  EstadoVacio,
  EtiquetaAcceso,
  Iniciales,
  Pagina,
  usePermisos,
} from '../../components/ui';
import { asistenciaEscolar } from '../../lib/api';
import { numero } from '../../lib/formato';
import { useJornada } from '../../lib/jornada';
import { nombreDePila } from '../../lib/nombre';
import { esFinDeSemana, fechaEscolarDeHoy, fechaLarga, hora } from '../../lib/reloj';

import { plural, saludoDelDia, suscribirRefresco } from './comun';
import {
  fraseDePendientes,
  SIN_GRUPO,
  armarJornada,
  cierreDeEntrada,
  pasaElFiltro,
  pintaDeEstado,
  sospechaDeLector,
  yaCerroLaEntrada,
  type AlumnoEnLista,
  type FiltroDeAlumnos,
  type GrupoDeLaJornada,
} from './jornada-docente';

import type { MarcajeAsistencia } from '@escuela/dominio';

/**
 * «Mi jornada»: la portada del maestro (11-12-2026).
 *
 * Es de solo consulta, y es a propósito. QuillSlate controla accesos: no se pasa lista ni se
 * califica. La pregunta del maestro al abrir es una —¿ya llegaron mis alumnos?— y la
 * contesta por grupo y por alumno con lo que registró el torniquete. Es la misma pantalla que
 * tiene la app Android, con la misma regla de la hora: nada se pinta como falta hasta que cierra
 * la entrada (ver `jornada-docente.ts`).
 *
 * Los datos son los de siempre —matrícula del maestro y pasos del día—, así que no hay una
 * petición propia que mantener y el servidor sigue siendo quien recorta por rol.
 */

const MINUTO_MS = 60_000;

/** Cuánto pesa cada filtro en la barra: el rótulo y qué cuenta. */
const FILTROS: Array<{ id: FiltroDeAlumnos; texto: string }> = [
  { id: 'todos', texto: 'Todos' },
  { id: 'sin-entrar', texto: 'Sin entrar' },
  { id: 'con-retardo', texto: 'Con retardo' },
];

export function PortadaDocente() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const tenantId = yo?.tenantId ?? null;

  const [alumnos, setAlumnos] = React.useState<AlumnoEnLista[] | null>(null);
  const [marcajes, setMarcajes] = React.useState<MarcajeAsistencia[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [actualizadoEn, setActualizadoEn] = React.useState<Date | null>(null);
  const [intento, setIntento] = React.useState(0);
  const [refrescando, setRefrescando] = React.useState(false);
  const hayDatosRef = React.useRef(false);

  // La hora corre sola: al llegar al cierre de la entrada el rojo y el aviso del lector aparecen
  // sin que el maestro tenga que recargar.
  const [ahora, setAhora] = React.useState(() => new Date());
  React.useEffect(() => {
    const reloj = window.setInterval(() => setAhora(new Date()), MINUTO_MS);
    return () => window.clearInterval(reloj);
  }, []);

  const actualizadoRef = React.useRef<Date | null>(null);
  actualizadoRef.current = actualizadoEn;
  React.useEffect(
    () =>
      suscribirRefresco(
        () => setIntento((n) => n + 1),
        () => !actualizadoRef.current || Date.now() - actualizadoRef.current.getTime() > 5 * MINUTO_MS,
      ),
    [],
  );

  React.useEffect(() => {
    if (!tenantId) return;
    let vivo = true;
    if (hayDatosRef.current) setRefrescando(true);
    // Para un docente el servidor ya recorta las dos respuestas a sus grupos vigentes.
    Promise.all([asistenciaEscolar.roster(tenantId), asistenciaEscolar.delDia(tenantId, fechaEscolarDeHoy())]).then(
      ([roster, pasos]) => {
        if (!vivo) return;
        setAlumnos(
          roster.map((a) => ({
            id: a.id,
            nombre: a.persona.nombre,
            activo: a.activo,
            nivel: a.nivel,
            grupoId: a.grupo?.id ?? a.grupoId ?? null,
            grupo: a.grupo?.nombre ?? SIN_GRUPO,
          })),
        );
        setMarcajes(pasos);
        setError(null);
        setActualizadoEn(new Date());
        setRefrescando(false);
        hayDatosRef.current = true;
      },
      (e: unknown) => {
        if (!vivo) return;
        setError(e);
        setRefrescando(false);
        // Un refresco que falla deja a la vista lo último que se supo; solo la primera carga se vacía.
        if (!hayDatosRef.current) {
          setAlumnos(null);
          setMarcajes(null);
        }
      },
    );
    return () => {
      vivo = false;
    };
  }, [tenantId, intento]);

  // La jornada solo sirve para saber a qué hora cierra la entrada; si no se puede leer, la portada
  // sigue y simplemente no alarma (ver `yaCerroLaEntrada`).
  const { jornada } = useJornada(tenantId);

  const j = React.useMemo(() => (alumnos && marcajes ? armarJornada(alumnos, marcajes) : null), [alumnos, marcajes]);
  const cierre = React.useMemo(
    () => cierreDeEntrada(jornada, j?.grupos.map((g) => g.nivel) ?? []),
    [jornada, j],
  );
  const yaCerro = yaCerroLaEntrada(cierre, ahora);
  const lector = React.useMemo(() => (j ? sospechaDeLector(j.grupos, yaCerro) : null), [j, yaCerro]);

  const [filtro, setFiltro] = React.useState<FiltroDeAlumnos>('todos');
  // `null` = como llega. En el teléfono todos los grupos llegan plegados (un grupo de 15 con sus renglones mide más
  // que la pantalla; igual que en la app); donde hay lugar llega abierto el primero. Al tocar uno, la elección pasa
  // a ser del maestro.
  const hayLugar = useMediaQuery('(min-width:900px)');
  const [abiertos, setAbiertos] = React.useState<Set<string> | null>(null);

  const cargando = !error && (alumnos === null || marcajes === null);
  const saludo = nombreDePila(yo?.nombre);
  const finDeSemana = esFinDeSemana();
  const sinPasosHoy = (marcajes?.length ?? 0) === 0;

  /** Con un filtro puesto se abren todos los grupos que tienen algo que enseñar: el filtro ES la lista. */
  const estaAbierto = (g: GrupoDeLaJornada, indice: number) =>
    filtro !== 'todos' || (abiertos ? abiertos.has(g.id) : hayLugar && indice === 0);
  const alternar = (id: string) =>
    setAbiertos((previos) => {
      const siguiente = new Set(previos ?? (hayLugar && j?.grupos[0] ? [j.grupos[0].id] : []));
      if (siguiente.has(id)) siguiente.delete(id);
      else siguiente.add(id);
      return siguiente;
    });

  const hoyLargo = fechaLarga(new Date(), { conAno: false });

  return (
    <Pagina
      titulo="Mi jornada"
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
            {hoyLargo}
          </Box>
          {saludo ? `${saludoDelDia(ahora)}, ${saludo}. ` : ''}Así van tus alumnos hoy.
        </>
      }
      acciones={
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
      {cargando && <Cargando etiqueta="Buscando a tus alumnos…" alto={360} />}

      {error != null && <EstadoError error={error} onReintentar={() => setIntento((n) => n + 1)} />}

      {j && j.grupos.length === 0 && (
        <EstadoVacio
          titulo="Todavía no tienes grupos asignados"
          descripcion="Cuando control escolar o dirección te asigne un grupo, tus alumnos aparecen aquí con su entrada de cada día."
        />
      )}

      {j && j.grupos.length > 0 && (
        <>
          {/* ══ 1. CUÁNTOS ENTRARON ═════════════════════════════════════ */}
          <Card component="section" aria-labelledby="titular-jornada" sx={{ p: { xs: 2, sm: 2.5 } }}>
            <Stack spacing={1.5}>
              <Box>
                <Typography
                  variant="h2"
                  component="h2"
                  id="titular-jornada"
                  className="ae-cifras"
                  sx={{ fontSize: { xs: 'var(--ae-texto-xl)', sm: 'var(--ae-texto-xl-alto)' }, fontWeight: 700, lineHeight: 'var(--ae-interlinea-apretada)' }}
                >
                  {finDeSemana && sinPasosHoy
                    ? 'Hoy no hay entradas: es fin de semana'
                    : `${numero(j.conEntrada)} de ${numero(j.alumnos)} ${plural(j.alumnos, 'alumno entró', 'alumnos entraron')} hoy`}
                </Typography>
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', mt: 0.5 }}>
                  {fraseDePendientes(j.sinEntrada, j.retardos, yaCerro, cierre)}
                </Typography>
              </Box>

              <LinearProgress
                variant="determinate"
                value={j.alumnos === 0 ? 0 : (j.conEntrada / j.alumnos) * 100}
                aria-label="Alumnos que ya entraron"
                sx={{
                  height: 8,
                  borderRadius: 'var(--ae-radio-pill)',
                  bgcolor: 'var(--ae-superficie-hundida)',
                  '& .MuiLinearProgress-bar': { bgcolor: 'var(--ae-acceso-permitido)', borderRadius: 'var(--ae-radio-pill)' },
                }}
              />

              {/* Los tres números son el filtro: tocar «Sin entrar 21» deja solo a esos alumnos, y el chip activo lo dice. */}
              <Stack direction="row" role="group" aria-label="Qué alumnos ver" sx={{ flexWrap: 'wrap', gap: 1 }}>
                {FILTROS.map((f) => {
                  const n =
                    f.id === 'todos' ? j.alumnos : f.id === 'sin-entrar' ? j.sinEntrada : j.retardos;
                  const activo = filtro === f.id;
                  return (
                    <Chip
                      key={f.id}
                      clickable
                      onClick={() => setFiltro(f.id)}
                      aria-pressed={activo}
                      color={activo ? 'primary' : 'default'}
                      variant={activo ? 'filled' : 'outlined'}
                      label={`${f.texto} · ${numero(n)}`}
                      sx={{ minHeight: 36, '@media (pointer: coarse)': { minHeight: 44 }, fontWeight: 600 }}
                    />
                  );
                })}
              </Stack>
            </Stack>
          </Card>

          {/* ══ 2. EL LECTOR, SOLO CON LA ENTRADA CERRADA ═══════════════ */}
          {lector && lector.tipo !== 'NINGUNO' && (
            <Alert severity="warning" icon={<SensorsOffIcon />} sx={{ '& .MuiAlert-message': { minWidth: 0 } }}>
              <AlertTitle sx={{ fontWeight: 700 }}>
                {lector.tipo === 'SIN_SENAL'
                  ? 'No hay pasos registrados en tus grupos'
                  : lector.grupos.length === 1
                    ? `Ni un paso registrado en ${lector.grupos[0]!.nombre}`
                    : `Ni un paso registrado en ${numero(lector.grupos.length)} de tus grupos`}
              </AlertTitle>
              <Typography variant="body2" sx={{ maxWidth: '58ch' }}>
                {lector.tipo === 'SIN_SENAL'
                  ? 'Puede ser un día sin clases o un lector sin señal; desde aquí no se distingue. Pregunta en caseta o en dirección antes de dar faltas por buenas.'
                  : `${lector.grupos.map((g) => g.nombre).join(', ')}. Los demás grupos sí registraron: ve a ver el torniquete antes de contarlos como faltas.`}
              </Typography>
            </Alert>
          )}

          {/* ══ 3. A DÓNDE IR ═══════════════════════════════════════════ */}
          {(permisos.puedeVerInasistencia || permisos.puedeVerAsistencia) && (
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              sx={{
                flexWrap: 'wrap',
                gap: 1,
                '& > .MuiButton-root': { width: { xs: '100%', sm: 'auto' }, justifyContent: { xs: 'flex-start', sm: 'center' } },
              }}
            >
              {permisos.puedeVerInasistencia && (
                <Button component={Link} href="/inasistencia" variant="contained">
                  Quién faltó hoy
                </Button>
              )}
              {permisos.puedeVerAsistencia && (
                <Button component={Link} href="/asistencia" variant="outlined">
                  Entradas del día
                </Button>
              )}
            </Stack>
          )}

          {/* ══ 4. CADA GRUPO CON SUS ALUMNOS ═══════════════════════════ */}
          <Stack component="ul" spacing={1.5} sx={{ listStyle: 'none', m: 0, p: 0 }} aria-label="Tus grupos">
            {j.grupos.map((g, i) => {
              const alumnosVisibles = g.alumnos.filter((f) => pasaElFiltro(f, filtro));
              if (filtro !== 'todos' && alumnosVisibles.length === 0) return null;
              return (
                <Box component="li" key={g.id}>
                  <TarjetaDeGrupo
                    grupo={g}
                    alumnos={alumnosVisibles}
                    abierto={estaAbierto(g, i)}
                    alAlternar={() => alternar(g.id)}
                    yaCerro={yaCerro}
                    bloqueado={filtro !== 'todos'}
                  />
                </Box>
              );
            })}
            {filtro !== 'todos' && j.grupos.every((g) => !g.alumnos.some((f) => pasaElFiltro(f, filtro))) && (
              <Box component="li">
                <EstadoVacio
                  titulo={filtro === 'sin-entrar' ? 'Todos tus alumnos ya entraron' : 'Nadie ha entrado tarde'}
                  descripcion={
                    filtro === 'sin-entrar'
                      ? 'No queda nadie por llegar en tus grupos.'
                      : 'Ninguno de tus alumnos tiene retardo hoy.'
                  }
                  accion={
                    <Button variant="outlined" onClick={() => setFiltro('todos')}>
                      Ver a todos
                    </Button>
                  }
                />
              </Box>
            )}
          </Stack>
        </>
      )}
    </Pagina>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   Un grupo
   ══════════════════════════════════════════════════════════════════════════ */

function TarjetaDeGrupo({
  grupo,
  alumnos,
  abierto,
  alAlternar,
  yaCerro,
  bloqueado,
}: {
  grupo: GrupoDeLaJornada;
  alumnos: GrupoDeLaJornada['alumnos'];
  abierto: boolean;
  alAlternar: () => void;
  yaCerro: boolean | null;
  /** Con un filtro puesto la lista no se pliega: es el resultado del filtro. */
  bloqueado: boolean;
}) {
  const idLista = React.useId();
  const resumen = [
    `${numero(grupo.conEntrada)} de ${numero(grupo.esperados)} con entrada`,
    grupo.retardos > 0 ? `${numero(grupo.retardos)} con retardo` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Card component="article" aria-label={grupo.nombre}>
      <ButtonBase
        onClick={bloqueado ? undefined : alAlternar}
        aria-expanded={abierto}
        aria-controls={idLista}
        disabled={bloqueado}
        sx={{
          display: 'block',
          width: '100%',
          textAlign: 'left',
          px: { xs: 2, sm: 2.5 },
          py: 1.5,
          minHeight: 64,
          '&:hover': { bgcolor: 'var(--ae-superficie-hundida)' },
          '&.Mui-disabled': { pointerEvents: 'auto', opacity: 1 },
        }}
      >
        <Stack direction="row" alignItems="center" spacing={1.5}>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
              {grupo.nombre}
            </Typography>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              {resumen}
            </Typography>
            <LinearProgress
              variant="determinate"
              value={grupo.esperados === 0 ? 0 : (grupo.conEntrada / grupo.esperados) * 100}
              aria-hidden
              sx={{
                mt: 1,
                height: 4,
                borderRadius: 'var(--ae-radio-pill)',
                bgcolor: 'var(--ae-superficie-hundida)',
                '& .MuiLinearProgress-bar': { bgcolor: 'var(--ae-acceso-permitido)', borderRadius: 'var(--ae-radio-pill)' },
              }}
            />
          </Box>
          {!bloqueado && (
            <ExpandIcon
              aria-hidden
              sx={{
                color: 'var(--ae-texto-tenue)',
                transform: abierto ? 'rotate(180deg)' : 'none',
                transition: 'transform var(--ae-dur-normal) var(--ae-curva)',
              }}
            />
          )}
        </Stack>
      </ButtonBase>

      <Collapse in={abierto} id={idLista} unmountOnExit>
        <Stack
          component="ul"
          sx={{ listStyle: 'none', m: 0, p: 0, borderTop: '1px solid var(--ae-borde)' }}
        >
          {alumnos.map((f) => {
            const pinta = pintaDeEstado(f.estado, yaCerro);
            const detalle = f.entradaIso && f.estado !== 'SIN_ENTRADA' ? `Entrada ${hora(f.entradaIso)}` : null;
            return (
              <Stack
                component="li"
                key={f.id}
                direction="row"
                alignItems="center"
                spacing={1.5}
                sx={{
                  px: { xs: 2, sm: 2.5 },
                  minHeight: 56,
                  py: 0.75,
                  borderBottom: '1px solid var(--ae-borde)',
                  '&:last-of-type': { borderBottom: 0 },
                }}
              >
                <Iniciales nombre={f.alumno} tamano={32} />
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
                    {f.alumno}
                  </Typography>
                  {detalle && (
                    <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                      {detalle}
                    </Typography>
                  )}
                </Box>
                <EtiquetaAcceso estado={pinta.tono} texto={pinta.texto} />
              </Stack>
            );
          })}
        </Stack>
      </Collapse>
    </Card>
  );
}
