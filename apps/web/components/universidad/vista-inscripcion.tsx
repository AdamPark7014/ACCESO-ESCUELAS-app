'use client';

import * as React from 'react';
import { Alert, AlertTitle, Box, Button, LinearProgress, Paper, Stack, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircleOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';
import ScheduleIcon from '@mui/icons-material/ScheduleOutlined';
import WarningIcon from '@mui/icons-material/ErrorOutlineOutlined';

import { Seccion } from '../ui';
import { Etiqueta } from './etiqueta';
import { pesos } from '../../lib/formato';
import { fechaCorta } from '../../lib/reloj';
import {
  horarioLegible,
  type MateriaParaInscribir,
  type ProyeccionConPeriodo,
  type SeccionParaInscribir,
} from '../../lib/api-universidad';

/**
 * Lo que ve quien se inscribe (el alumno en «Inscripción», o control escolar por él en ventanilla): su cita, si hay
 * algo que lo detiene, lo que ya lleva con su póliza, y las materias de su plan con sus secciones publicadas.
 *
 * Cada sección dice por qué no se puede antes de pulsar (sin cupo, choca con NRC tal, le falta Cálculo I…): el
 * servidor revisa todo otra vez al inscribir, pero nadie debería enterarse por un error.
 */
export function VistaInscripcion({
  datos,
  ocupado,
  alInscribir,
  alDarDeBaja,
  ventanilla = false,
}: {
  datos: ProyeccionConPeriodo;
  /** Id de la sección que se está moviendo (para el botón que espera). */
  ocupado: string | null;
  alInscribir: (s: SeccionParaInscribir, m: MateriaParaInscribir) => void;
  alDarDeBaja: (cursoId: string, nombre: string) => void;
  /** Control escolar inscribe fuera de la cita: no se le bloquea por ventana. */
  ventanilla?: boolean;
}) {
  const { periodo, cita, ventana, bloqueos, inscritas, creditos, poliza } = datos;
  const lleno = Math.min(100, Math.round((creditos / Math.max(1, periodo.creditosMax)) * 100));
  const abiertaParaMi = ventanilla || ventana.abierta;
  const porSemestre = React.useMemo(() => {
    const m = new Map<number, MateriaParaInscribir[]>();
    for (const x of datos.materias) m.set(x.semestre, [...(m.get(x.semestre) ?? []), x]);
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [datos.materias]);

  return (
    <Stack spacing={3}>
      {bloqueos.length > 0 && (
        <Alert severity="error" icon={<LockIcon />}>
          <AlertTitle>{ventanilla
            ? bloqueos.length === 1
              ? 'Tiene un bloqueo'
              : `Tiene ${bloqueos.length} bloqueos`
            : bloqueos.length === 1
              ? 'Tienes un bloqueo'
              : `Tienes ${bloqueos.length} bloqueos`}</AlertTitle>
          {bloqueos.map((b) => (
            <Typography key={b.id} variant="body2" sx={{ overflowWrap: 'anywhere' }}>
              {b.descripcion}
              {b.automatico ? ' Se quita solo en cuanto el pago se registra.' : ' Acude a control escolar para liberarlo.'}
            </Typography>
          ))}
        </Alert>
      )}

      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 } }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={{ xs: 2, md: 4 }} alignItems={{ md: 'center' }}>
          <Stack direction="row" spacing={1.5} alignItems="flex-start" sx={{ flex: 1, minWidth: 0 }}>
            <Box
              aria-hidden
              sx={{
                width: 40,
                height: 40,
                borderRadius: 'var(--ae-radio-md)',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
                bgcolor: abiertaParaMi ? 'var(--ae-exito-fondo)' : 'var(--ae-aviso-fondo)',
                color: abiertaParaMi ? 'var(--ae-exito)' : 'var(--ae-aviso)',
              }}
            >
              {abiertaParaMi ? <CheckCircleIcon /> : <ScheduleIcon />}
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="subtitle1" component="p" sx={{ fontWeight: 700 }}>
                {ventanilla
                  ? 'Inscripción por ventanilla'
                  : ventana.abierta
                    ? 'Tu inscripción está abierta'
                    : 'Todavía no puedes inscribirte'}
              </Typography>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', overflowWrap: 'anywhere' }}>
                {ventanilla
                  ? 'Control escolar inscribe sin esperar la cita; cupo, choque, prerrequisitos, tope y bloqueos sí cuentan.'
                  : ventana.abierta
                    ? `${cita ? `Abrió el ${fechaCorta(cita.abre)} y cierra` : 'Cierra'} el ${fechaCorta(periodo.inscripcionCierra)}.`
                    : (ventana.mensaje ?? '')}
              </Typography>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                Altas y bajas hasta el {fechaCorta(periodo.altasBajasCierra)}.
              </Typography>
            </Box>
          </Stack>

          <Box sx={{ minWidth: { md: 260 } }}>
            <Stack direction="row" justifyContent="space-between" alignItems="baseline">
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                Llevas
              </Typography>
              <Typography variant="body1" className="ae-cifras" sx={{ fontWeight: 700 }}>
                {creditos} de {periodo.creditosMax} créditos
              </Typography>
            </Stack>
            <LinearProgress
              variant="determinate"
              value={lleno}
              aria-label={`Llevas ${creditos} de ${periodo.creditosMax} créditos`}
              sx={{ height: 8, borderRadius: 'var(--ae-radio-pill)', mt: 0.75 }}
            />
            <Typography variant="body2" sx={{ mt: 1 }}>
              Costo estimado:{' '}
              <Box component="strong" className="ae-cifras">
                {pesos(poliza.estimadoCentavos)}
              </Box>
              {poliza.precioCreditoCentavos > 0 && (
                <Box component="span" sx={{ color: 'var(--ae-texto-suave)' }}>
                  {' '}
                  ({pesos(poliza.precioCreditoCentavos)} por crédito)
                </Box>
              )}
            </Typography>
          </Box>
        </Stack>
      </Paper>

      <Seccion
        titulo={ventanilla ? 'Materias inscritas' : 'Mis materias inscritas'}
        descripcion={
          inscritas.length
            ? `${inscritas.length} ${inscritas.length === 1 ? 'materia' : 'materias'} en ${periodo.nombre}.`
            : ventanilla
              ? 'Todavía no tiene materias en este periodo.'
              : 'Todavía no tienes materias en este periodo.'
        }
      >
        {inscritas.length > 0 && (
          <Paper variant="outlined" component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {inscritas.map((i, n) => (
              <Box
                component="li"
                key={i.cursoId}
                sx={{ px: 2, py: 1.5, borderTop: n ? '1px solid var(--ae-borde)' : 'none' }}
              >
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 2 }} alignItems={{ sm: 'center' }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body1" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
                      {i.nombre}
                    </Typography>
                    <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', overflowWrap: 'anywhere' }}>
                      {[i.nrc ? `NRC ${i.nrc}` : null, `${i.creditos} créditos`, horarioLegible(i.horario), i.docente]
                        .filter(Boolean)
                        .join(' · ')}
                    </Typography>
                  </Box>
                  {(ventanilla || datos.bajasAbiertas) && (
                    <Button
                      variant="outlined"
                      color="error"
                      disabled={ocupado === i.cursoId}
                      onClick={() => alDarDeBaja(i.cursoId, i.nombre)}
                      sx={{ alignSelf: { xs: 'stretch', sm: 'center' } }}
                    >
                      {ocupado === i.cursoId ? 'Dando de baja…' : 'Dar de baja'}
                    </Button>
                  )}
                </Stack>
              </Box>
            ))}
          </Paper>
        )}
      </Seccion>

      <Seccion
        titulo={datos.plan ? `Materias ${ventanilla ? 'de su' : 'de tu'} plan (${datos.plan.clave})` : 'Materias'}
        descripcion={
          datos.plan
            ? datos.plan.nombre
            : ventanilla
              ? 'No tiene plan de estudios asignado: asígnaselo para que pueda inscribir materias.'
              : 'No tienes plan de estudios asignado: pide a control escolar que te lo asigne.'
        }
      >
        <Stack spacing={3}>
          {porSemestre.map(([semestre, materias]) => (
            <Box key={semestre} component="section" aria-label={`Semestre ${semestre}`}>
              <Typography
                variant="overline"
                component="h3"
                sx={{ color: 'var(--ae-texto-suave)', display: 'block', mb: 1, letterSpacing: '0.06em' }}
              >
                Semestre {semestre}
              </Typography>
              <Stack spacing={1.5}>
                {materias.map((m) => (
                  <TarjetaMateria
                    key={m.materiaId}
                    m={m}
                    ocupado={ocupado}
                    bloqueado={!abiertaParaMi || bloqueos.length > 0}
                    alInscribir={alInscribir}
                    ventanilla={ventanilla}
                  />
                ))}
              </Stack>
            </Box>
          ))}
        </Stack>
      </Seccion>
    </Stack>
  );
}

function TarjetaMateria({
  m,
  ocupado,
  bloqueado,
  alInscribir,
  ventanilla,
}: {
  m: MateriaParaInscribir;
  ocupado: string | null;
  bloqueado: boolean;
  alInscribir: (s: SeccionParaInscribir, m: MateriaParaInscribir) => void;
  ventanilla: boolean;
}) {
  const faltan = m.prerrequisitos.filter((p) => !p.acreditada);
  const yaLaLleva = m.secciones.some((s) => s.inscrita);
  return (
    <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
      <Stack
        direction="row"
        spacing={1.5}
        alignItems="center"
        sx={{ px: 2, py: 1.5 }}
      >
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="body1" component="h4" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
            {m.nombre}
          </Typography>
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            {[m.clave, `${m.creditos} créditos`, m.obligatoria ? 'obligatoria' : 'optativa'].filter(Boolean).join(' · ')}
          </Typography>
          {!m.acreditada && faltan.length > 0 && (
            <Stack direction="row" spacing={0.75} alignItems="flex-start" sx={{ mt: 0.5 }}>
              <LockIcon aria-hidden sx={{ fontSize: 18, mt: '1px', color: 'var(--ae-aviso)' }} />
              <Typography variant="body2" sx={{ color: 'var(--ae-texto)', overflowWrap: 'anywhere' }}>
                {ventanilla ? 'Antes necesita acreditar' : 'Antes necesitas acreditar'} {faltan.map((p) => p.nombre).join(', ')}.
              </Typography>
            </Stack>
          )}
        </Box>
        {m.acreditada ? <Etiqueta tono="exito">Acreditada</Etiqueta> : yaLaLleva ? <Etiqueta tono="primario">Inscrita</Etiqueta> : null}
      </Stack>

      {!m.acreditada && (
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, borderTop: '1px solid var(--ae-borde)' }}>
          {m.secciones.length === 0 && (
            <Typography component="li" variant="body2" sx={{ px: 2, py: 1.5, color: 'var(--ae-texto-suave)' }}>
              Sin secciones abiertas este periodo.
            </Typography>
          )}
          {m.secciones.map((s, n) => {
            const motivo = s.rechazos[0]?.mensaje ?? null;
            // El prerrequisito ya se dice una vez en la materia: no se repite en cada sección.
            const motivoVisible = s.rechazos.find((r) => r.motivo !== 'PRERREQUISITO')?.mensaje ?? null;
            const sePuede = !bloqueado && !motivo;
            return (
              <Box
                component="li"
                key={s.id}
                sx={{ px: 2, py: 1.5, borderTop: n ? '1px solid var(--ae-borde)' : 'none' }}
              >
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 2 }} alignItems={{ sm: 'center' }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {s.nrc ? `NRC ${s.nrc}` : s.nombre} · {horarioLegible(s.horario)}
                    </Typography>
                    <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', overflowWrap: 'anywhere' }}>
                      {[
                        s.docente ?? 'Maestro por asignar',
                        s.inscrita ? null : s.lugares == null ? 'cupo abierto' : s.lugares === 0 ? 'sin lugares' : s.lugares === 1 ? 'queda 1 lugar' : `quedan ${s.lugares} lugares`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Typography>
                    {!s.inscrita && motivoVisible && (
                      <Stack direction="row" spacing={0.75} alignItems="flex-start" sx={{ mt: 0.5 }}>
                        <WarningIcon aria-hidden sx={{ fontSize: 18, mt: '1px', color: 'var(--ae-aviso)' }} />
                        <Typography variant="body2" sx={{ color: 'var(--ae-texto)', overflowWrap: 'anywhere' }}>
                          {motivoVisible}
                        </Typography>
                      </Stack>
                    )}
                  </Box>
                  {s.inscrita ? (
                    <Box sx={{ alignSelf: { xs: 'flex-start', sm: 'center' } }}>
                      <Etiqueta tono="primario">{ventanilla ? 'Su sección' : 'Tu sección'}</Etiqueta>
                    </Box>
                  ) : sePuede ? (
                    <Button
                      variant="contained"
                      disabled={ocupado === s.id}
                      onClick={() => alInscribir(s, m)}
                      sx={{ alignSelf: { xs: 'stretch', sm: 'center' }, whiteSpace: 'nowrap' }}
                    >
                      {ocupado === s.id ? 'Inscribiendo…' : ventanilla ? 'Inscribir' : 'Inscribirme'}
                    </Button>
                  ) : null}
                </Stack>
              </Box>
            );
          })}
        </Box>
      )}
    </Paper>
  );
}
