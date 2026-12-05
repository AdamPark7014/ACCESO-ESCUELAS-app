'use client';

import * as React from 'react';
import Link from 'next/link';
import { Alert, Box, Button, Chip, LinearProgress, Paper, Stack, Typography } from '@mui/material';
import LockIcon from '@mui/icons-material/LockOutlined';
import GradeIcon from '@mui/icons-material/GradeOutlined';

import {
  Cargando,
  EstadoError,
  EstadoVacio,
  FilaKpis,
  Kpi,
  Pagina,
  Seccion,
  usePermisos,
} from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import { miAula, type CalificacionesDelAlumno } from '../../../lib/api';
import { fechaMedia } from '../../../lib/reloj';
import {
  ASPECTO_DE_ESTADO,
  contarPorEstado,
  coincideConFiltro,
  enlaceDeTarea,
  FRASE_DE_FILTRO,
  promedioDeMaterias,
  type FiltroDeTareas,
} from '../_piezas/calificaciones';

/**
 * Mis calificaciones — cada tarea de cada materia, con lo que el maestro ya publicó, y el promedio al día (A-03).
 *
 * Qué responde, en este orden:
 *   1. ¿Cómo voy?            ← el promedio de cada materia, en vivo.
 *   2. ¿De dónde sale?       ← cada tarea con su estado, su nota y lo que me escribió el maestro.
 *   3. ¿Dónde lo veo entero? ← cada tarea abre su entrega, su rúbrica y su mensaje.
 *
 * El promedio sale de la **misma** cuenta que el libro del maestro y que «Mis clases» (el servidor lo calcula
 * una sola vez). Se dice en pantalla que es el **promedio en vivo y no la calificación de la boleta**: la
 * boleta la captura el maestro por periodo y puede ser otra cifra (A-08, dos verdades). Solo se ve lo que el
 * maestro ya publicó: la nota en borrador no sale de la API.
 */

const antesDelPunto = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export default function MisCalificacionesPage() {
  const permisos = usePermisos();
  const yo = useUsuario();
  const tenantId = yo?.tenantId ?? null;
  const [datos, setDatos] = React.useState<CalificacionesDelAlumno | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [filtro, setFiltro] = React.useState<FiltroDeTareas>('TODAS');
  const lista = React.useRef<HTMLDivElement>(null);

  /** Una cifra de arriba deja a la vista sus tareas y baja a la lista: en el teléfono no se ve desde las cifras. */
  const verTareas = React.useCallback((f: FiltroDeTareas) => {
    setFiltro(f);
    requestAnimationFrame(() => lista.current?.scrollIntoView({ block: 'start' }));
  }, []);

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setError(null);
    try {
      setDatos(await miAula.calificaciones(tenantId));
    } catch (e) {
      setError(e);
    }
  }, [tenantId]);
  React.useEffect(() => {
    if (yo?.rol === 'ALUMNO') void cargar();
  }, [cargar, yo?.rol]);

  if (yo && yo.rol !== 'ALUMNO') {
    return (
      <Pagina titulo="Mis calificaciones">
        <EstadoVacio
          icono={<LockIcon />}
          titulo="Esta pantalla es del alumno"
          descripcion={
            permisos.esTutor
              ? 'Las calificaciones de tus hijos están en «Mi familia».'
              : 'Las calificaciones de los grupos se capturan en «Boletas» y en el libro de cada curso.'
          }
        />
      </Pagina>
    );
  }

  const cursos = datos?.cursos ?? [];
  const promedio = promedioDeMaterias(cursos);
  const cuenta = contarPorEstado(cursos);
  // Con filtro, cada materia enseña solo sus tareas de ese estado y las que no tienen ninguna se esconden. El
  // promedio de la materia no cambia: es el de todas sus tareas.
  const cursosVisibles =
    filtro === 'TODAS'
      ? cursos
      : cursos
          .map((c) => ({ ...c, tareas: c.tareas.filter((t) => coincideConFiltro(t.estado, filtro)) }))
          .filter((c) => c.tareas.length > 0);

  return (
    <Pagina
      titulo="Mis calificaciones"
      descripcion={datos?.periodo ? `${datos.periodo.nombre} · promedio en vivo` : 'Tus tareas y tu promedio al día.'}
      migas={
        <Link href="/mi-aula" style={{ color: 'var(--ae-enlace)' }}>
          Mis clases
        </Link>
      }
    >
      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}
      {datos === null && error == null && <Cargando etiqueta="Buscando tus calificaciones…" alto={200} />}

      {datos && (
        <>
          <Alert severity="info" icon={false}>
            Este es tu <strong>promedio en vivo</strong>: se actualiza con cada nota que tu maestro publica.
            {permisos.puedeVerBoletas
              ? ' La calificación de tu boleta la captura tu maestro al cerrar el periodo y puede ser distinta.'
              : ' La boleta del periodo la captura tu maestro y la recibe tu familia.'}
            {permisos.puedeVerBoletas && (
              <Box sx={{ mt: 1 }}>
                <Button component={Link} href="/boletas" variant="outlined" size="small" sx={{ whiteSpace: 'nowrap' }}>
                  Ver mi boleta
                </Button>
              </Box>
            )}
          </Alert>

          <FilaKpis>
            <Kpi
              etiqueta="Promedio del periodo"
              valor={promedio ?? '—'}
              ayuda={`${cursos.filter((c) => c.total !== null).length} materias con nota`}
              alPulsar={() => verTareas('TODAS')}
              etiquetaEnlace="Ver todas las materias"
            />
            <Kpi
              etiqueta="Calificadas"
              valor={cuenta.CALIFICADA}
              ayuda="con nota publicada"
              alPulsar={() => verTareas('CALIFICADA')}
              etiquetaEnlace="Ver las tareas calificadas"
            />
            <Kpi
              etiqueta="Por calificar"
              valor={cuenta.POR_CALIFICAR + cuenta.DEVUELTA}
              ayuda={cuenta.DEVUELTA > 0 ? `${cuenta.DEVUELTA} devuelta${cuenta.DEVUELTA === 1 ? '' : 's'} para corregir` : 'ya las entregaste'}
              tono={cuenta.DEVUELTA > 0 ? 'aviso' : undefined}
              alPulsar={() => verTareas('POR_CALIFICAR')}
              etiquetaEnlace="Ver las tareas por calificar"
            />
            <Kpi
              etiqueta="Sin entregar"
              valor={cuenta.SIN_ENTREGAR}
              ayuda="vencidas, cuentan 0"
              tono={cuenta.SIN_ENTREGAR > 0 ? 'aviso' : undefined}
              alPulsar={() => verTareas('SIN_ENTREGAR')}
              etiquetaEnlace="Ver las tareas sin entregar"
            />
          </FilaKpis>

          {cursos.length === 0 && (
            <EstadoVacio
              icono={<GradeIcon />}
              titulo="Todavía no hay calificaciones"
              descripcion="Cuando tus maestros publiquen tareas y calificaciones, las verás aquí por materia."
              accion={
                <Button component={Link} href="/mi-aula" variant="contained">
                  Ir a Mis clases
                </Button>
              }
            />
          )}

          <Box ref={lista} sx={{ scrollMarginTop: 72, display: 'flex', flexDirection: 'column', gap: 3 }}>
            {filtro !== 'TODAS' && (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5 }}>
                <Typography variant="body2" role="status">
                  Mostrando solo las tareas {FRASE_DE_FILTRO[filtro]}.
                </Typography>
                <Button size="small" variant="outlined" onClick={() => setFiltro('TODAS')}>
                  Ver todas
                </Button>
              </Box>
            )}
            {filtro !== 'TODAS' && cursosVisibles.length === 0 && (
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                Ahora mismo ninguna tarea está en este estado.
              </Typography>
            )}

            {cursosVisibles.map((c) => (
              <Seccion
                key={c.cursoId}
                id={`materia-${c.cursoId}`}
                titulo={c.curso}
                descripcion={
                  c.porCategoria.length > 0
                    ? c.porCategoria
                        .map((k) => `${k.nombre} ${k.peso} %${k.promedio !== null ? ` · ${antesDelPunto(k.promedio)}` : ''}`)
                        .join('  ·  ')
                    : 'Sin categorías: cuenta el promedio de todas las tareas.'
                }
              >
                <Paper variant="outlined" component="section" aria-label={`Tareas de ${c.curso}`}>
                  <Stack direction="row" spacing={2} alignItems="center" sx={{ px: 2, py: 1.5 }}>
                    <Box sx={{ flex: 1 }}>
                      <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                        Promedio en vivo de la materia
                      </Typography>
                      <LinearProgress
                        variant="determinate"
                        value={c.total === null ? 0 : Math.max(0, Math.min(100, c.total))}
                        aria-label={`Promedio de ${c.curso}`}
                        sx={{ height: 8, borderRadius: 'var(--ae-radio-pill)', mt: 0.75 }}
                      />
                    </Box>
                    <Typography variant="h4" component="p" className="ae-cifras" sx={{ minWidth: 64, textAlign: 'right' }}>
                      {c.total === null ? '—' : antesDelPunto(c.total)}
                    </Typography>
                  </Stack>

                  {c.tareas.length === 0 ? (
                    <Typography variant="body2" sx={{ px: 2, pb: 2, color: 'var(--ae-texto-suave)' }}>
                      Esta materia todavía no tiene tareas en el periodo.
                    </Typography>
                  ) : (
                    <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, borderTop: '1px solid var(--ae-borde)' }}>
                      {c.tareas.map((t, n) => {
                        const aspecto = ASPECTO_DE_ESTADO[t.estado];
                        return (
                          <Box
                            component="li"
                            key={t.tareaId}
                            sx={{ borderTop: n > 0 ? '1px solid var(--ae-borde)' : 'none', px: 2, py: 1.5 }}
                          >
                            <Stack
                              direction={{ xs: 'column', sm: 'row' }}
                              spacing={{ xs: 1, sm: 2 }}
                              alignItems={{ sm: 'center' }}
                            >
                              <Box sx={{ flex: 1, minWidth: 0 }}>
                                <Typography
                                  variant="body2"
                                  component={Link}
                                  href={enlaceDeTarea(c.cursoId, t.tareaId)}
                                  sx={{
                                    fontWeight: 600,
                                    color: 'var(--ae-enlace)',
                                    overflowWrap: 'anywhere',
                                    textDecoration: 'none',
                                    '&:hover': { textDecoration: 'underline' },
                                  }}
                                >
                                  {t.titulo}
                                </Typography>
                                <Typography variant="body2" component="p" sx={{ color: 'var(--ae-texto-suave)' }}>
                                  {[
                                    t.categoria,
                                    t.venceEn ? `vence ${fechaMedia(t.venceEn)}` : 'sin fecha',
                                    t.puntos ? `vale ${t.puntos} puntos` : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </Typography>
                                {t.observacion && (
                                  <Typography variant="body2" sx={{ mt: 0.5, fontStyle: 'italic', overflowWrap: 'anywhere' }}>
                                    «{t.observacion}»
                                  </Typography>
                                )}
                              </Box>
                              <Stack
                                direction="row"
                                spacing={1.5}
                                alignItems="center"
                                sx={{ flexShrink: 0, justifyContent: { xs: 'space-between', sm: 'flex-end' } }}
                              >
                                <Chip size="small" color={aspecto.color} variant={aspecto.color === 'default' ? 'outlined' : 'filled'} label={aspecto.etiqueta} />
                                <Typography
                                  variant="h5"
                                  component="p"
                                  className="ae-cifras"
                                  sx={{ minWidth: 44, textAlign: 'right' }}
                                  aria-label={t.calificacion === null ? 'Sin calificación' : `Calificación ${t.calificacion}`}
                                >
                                  {t.calificacion === null ? '—' : antesDelPunto(t.calificacion)}
                                </Typography>
                              </Stack>
                            </Stack>
                          </Box>
                        );
                      })}
                    </Box>
                  )}
                </Paper>
              </Seccion>
            ))}
          </Box>
        </>
      )}
    </Pagina>
  );
}
