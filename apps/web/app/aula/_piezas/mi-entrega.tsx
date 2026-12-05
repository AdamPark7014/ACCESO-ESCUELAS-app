'use client';

import * as React from 'react';
import Link from 'next/link';
import { Alert, Box, Button, Card, CardContent, Chip, Divider, Stack, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircleOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';

import { Cargando, EstadoError, Seccion, useAviso } from '../../../components/ui';
import {
  intentosDeTarea,
  type IntentoDeEntrega,
  type IntentosDelAlumno,
} from '../../../lib/api';
import { tamanoLegible } from '../../../lib/formato';
import { fechaYHora } from '../../../lib/reloj';
import {
  estadoDeMiEntrega,
  intentoDeLaRubrica,
  intentosRecientesPrimero,
  motivoSinEntrega,
  type EntregaPublicada,
} from './mi-entrega-logica';

/**
 * «Mi entrega» — lo que el alumno ve de SU trabajo en una tarea (A-03).
 *
 * Qué mandó y cuándo (con el recibo y si llegó a tiempo o tarde), en qué va («por calificar», «devuelta»),
 * y, **solo cuando el maestro ya publicó**, la calificación, lo que escribió y la rúbrica con el nivel que le
 * tocó en cada criterio. Nada de lo que está en borrador sale de la API (`EntregasService.listar` lo quita
 * antes de contestar), así que esta pantalla no tiene nada que esconder: pinta lo que llega.
 *
 * Es del alumno de la sesión: la ruta ignora cualquier `alumnoId`. La familia ve lo de su hijo por el portal.
 */

interface CriterioConNiveles {
  id: string;
  nombre: string;
  maxPuntos: number;
  niveles?: Array<{ id: string; nombre: string; puntos: number; descripcion: string; orden: number }>;
}

export interface TareaParaMiEntrega {
  id: string;
  titulo: string;
  tipoEntrega: string;
  puntos?: number | null;
  rubrica: { nombre: string; criterios: CriterioConNiveles[] } | null;
}

const COLOR_TONO = {
  exito: 'success',
  aviso: 'warning',
  neutro: 'default',
} as const;

function FilaDeArchivo({
  tenantId,
  archivo,
}: {
  tenantId: string;
  archivo: IntentoDeEntrega['archivos'][number];
}) {
  const aviso = useAviso();
  const [bajando, setBajando] = React.useState(false);
  return (
    <Button
      variant="outlined"
      size="small"
      startIcon={bajando ? <InsertDriveFileOutlinedIcon /> : <FileDownloadOutlinedIcon />}
      disabled={bajando}
      onClick={async () => {
        setBajando(true);
        try {
          await intentosDeTarea.descargar(tenantId, archivo);
        } catch (e) {
          aviso.desdeError(e);
        } finally {
          setBajando(false);
        }
      }}
      aria-label={`Descargar ${archivo.nombre} · ${tamanoLegible(archivo.bytes)}`}
      sx={{ justifyContent: 'flex-start', textAlign: 'left', maxWidth: '100%' }}
    >
      <Box component="span" sx={{ overflowWrap: 'anywhere' }}>
        {archivo.nombre} · {tamanoLegible(archivo.bytes)}
      </Box>
    </Button>
  );
}

function Intento({
  tenantId,
  intento,
  resumenObservacion,
}: {
  tenantId: string;
  intento: IntentoDeEntrega;
  /** El comentario que ya sale arriba: no se repite en el intento que lo explica. */
  resumenObservacion: string | null;
}) {
  const calificado = intento.calificacion !== null;
  return (
    <Stack spacing={1}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 1 }}>
        <Typography variant="subtitle2" component="h3">
          Intento {intento.numero}
        </Typography>
        <Chip
          size="small"
          variant="outlined"
          color={intento.tarde ? 'warning' : 'success'}
          label={intento.tarde ? 'Entregado tarde' : 'Entregado a tiempo'}
        />
        {intento.estado === 'DEVUELTO' && <Chip size="small" color="warning" label="Devuelto para corregir" />}
        {calificado && <Chip size="small" variant="outlined" label={`Calificación: ${intento.calificacion}`} />}
      </Stack>
      <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
        Enviado el {fechaYHora(intento.enviadoEn)} · recibo{' '}
        <Box component="span" className="ae-cifras" sx={{ fontWeight: 600, color: 'var(--ae-texto)' }}>
          {intento.recibo}
        </Box>
      </Typography>
      {intento.archivos.length > 0 && (
        <Stack spacing={1} alignItems="flex-start">
          {intento.archivos.map((a) => (
            <FilaDeArchivo key={a.id} tenantId={tenantId} archivo={a} />
          ))}
        </Stack>
      )}
      {intento.texto && (
        <Box
          sx={{
            p: 1.5,
            borderRadius: 'var(--ae-radio-md)',
            bgcolor: 'var(--ae-superficie-hundida)',
            border: '1px solid var(--ae-borde)',
          }}
        >
          <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {intento.texto}
          </Typography>
        </Box>
      )}
      {intento.observacion && intento.observacion !== resumenObservacion && (
        <Typography variant="body2" sx={{ fontStyle: 'italic' }}>
          «{intento.observacion}»
        </Typography>
      )}
    </Stack>
  );
}

/** La rúbrica con el nivel que le tocó en cada criterio (o, sin calificar, solo cómo se va a calificar). */
function RubricaDelAlumno({
  rubrica,
  intento,
}: {
  rubrica: NonNullable<TareaParaMiEntrega['rubrica']>;
  intento: IntentoDeEntrega | null;
}) {
  const elegidos = new Map((intento?.evaluaciones ?? []).map((e) => [e.criterioId, e]));
  return (
    <Stack spacing={1.5} component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
      {rubrica.criterios.map((c) => {
        const eleccion = elegidos.get(c.id);
        const niveles = [...(c.niveles ?? [])].sort((a, b) => a.orden - b.orden);
        return (
          <Box
            component="li"
            key={c.id}
            sx={{
              border: '1px solid var(--ae-borde)',
              borderRadius: 'var(--ae-radio-md)',
              bgcolor: 'var(--ae-superficie)',
              p: 1.5,
            }}
          >
            <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={1}>
              <Typography variant="subtitle2" component="h3">
                {c.nombre}
              </Typography>
              <Typography variant="body2" className="ae-cifras" sx={{ color: 'var(--ae-texto-suave)', whiteSpace: 'nowrap' }}>
                {eleccion?.puntos != null ? `${eleccion.puntos} de ${c.maxPuntos}` : `hasta ${c.maxPuntos}`}
              </Typography>
            </Stack>
            {niveles.length > 0 && (
              <Stack component="ul" spacing={1.25} sx={{ listStyle: 'none', m: 0, mt: 1, p: 0 }}>
                {niveles.map((n) => {
                  const mio = eleccion?.nivelId === n.id;
                  return (
                    <Box
                      component="li"
                      key={n.id}
                      aria-current={mio ? 'true' : undefined}
                      sx={{
                        display: 'flex',
                        gap: 1,
                        alignItems: 'flex-start',
                        px: 1,
                        py: 0.75,
                        borderRadius: 'var(--ae-radio-sm)',
                        border: mio ? '2px solid var(--ae-primario)' : '2px solid transparent',
                        bgcolor: mio ? 'var(--ae-superficie-hundida)' : 'transparent',
                      }}
                    >
                      {mio ? (
                        <CheckCircleIcon
                          // 20 px fijos, igual que el hueco de los niveles sin marcar: el `small` del tema mide 22.9 px y
                          // corría 3 px el texto del nivel que le tocó (capataz: «bordes casi alineados 67 y 70 px»).
                          sx={{ fontSize: 20, color: 'var(--ae-primario-texto)', mt: '2px', flexShrink: 0 }}
                          aria-hidden
                        />
                      ) : (
                        <Box aria-hidden sx={{ width: 20, flexShrink: 0 }} />
                      )}
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="body2" sx={{ fontWeight: mio ? 700 : 500 }}>
                          {n.nombre} · {n.puntos} {n.puntos === 1 ? 'punto' : 'puntos'}
                          {mio ? ' (tu nivel)' : ''}
                        </Typography>
                        {n.descripcion && (
                          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', overflowWrap: 'anywhere' }}>
                            {n.descripcion}
                          </Typography>
                        )}
                      </Box>
                    </Box>
                  );
                })}
              </Stack>
            )}
            {eleccion?.comentario && (
              <Typography variant="body2" sx={{ mt: 1, fontStyle: 'italic' }}>
                «{eleccion.comentario}»
              </Typography>
            )}
          </Box>
        );
      })}
    </Stack>
  );
}

export function MiEntrega({
  tenantId,
  tarea,
  entrega,
}: {
  tenantId: string;
  tarea: TareaParaMiEntrega;
  /** La entrega que cuenta, tal como viene en `GET /cursos/:id` (solo lo publicado). */
  entrega: EntregaPublicada | null;
}) {
  const [datos, setDatos] = React.useState<IntentosDelAlumno | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [intento, setIntento] = React.useState(0);

  React.useEffect(() => {
    let vivo = true;
    setDatos(null);
    setError(null);
    intentosDeTarea.mios(tenantId, tarea.id).then(
      (d) => vivo && setDatos(d),
      (e) => vivo && setError(e),
    );
    return () => {
      vivo = false;
    };
  }, [tenantId, tarea.id, intento]);

  const intentos = datos?.intentos ?? [];
  const estado = datos
    ? estadoDeMiEntrega({ tipoEntrega: tarea.tipoEntrega, intentos, entrega })
    : null;
  const comentario = entrega?.observacion ?? null;
  const puedeEntregar = datos?.puede && datos.puede.permitido ? datos.puede : null;
  const sinEntrega = datos ? motivoSinEntrega(datos.puede) : null;
  const rubricaDe = intentoDeLaRubrica(intentos);

  return (
    <>
      <Seccion
        titulo="Mi entrega"
        descripcion="Lo que mandaste, cuándo llegó y, cuando tu maestro la califique, la nota y lo que te escribió."
      >
        <Card>
          <CardContent>
            {error != null && (
              <EstadoError
                error={error}
                onReintentar={() => setIntento((n) => n + 1)}
                compacto
              />
            )}
            {datos === null && error == null && <Cargando etiqueta="Buscando tu entrega…" alto={80} />}
            {datos && estado && (
              <Stack spacing={2}>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 1 }}>
                  <Chip color={COLOR_TONO[estado.tono]} label={estado.etiqueta} />
                  {entrega && entrega.calificacion !== null && (
                    <Typography variant="h4" component="p" className="ae-cifras" aria-label={`Calificación: ${entrega.calificacion}`}>
                      {entrega.calificacion}
                      {tarea.puntos ? (
                        <Typography component="span" variant="body2" sx={{ color: 'var(--ae-texto-suave)', ml: 0.5 }}>
                          / {tarea.puntos}
                        </Typography>
                      ) : null}
                    </Typography>
                  )}
                </Stack>

                {comentario && (
                  <Box
                    sx={{
                      p: 1.5,
                      borderRadius: 'var(--ae-radio-md)',
                      borderLeft: '4px solid var(--ae-primario)',
                      bgcolor: 'var(--ae-superficie-hundida)',
                    }}
                  >
                    <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)', display: 'block' }}>
                      Lo que te escribió tu maestro
                    </Typography>
                    <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                      {comentario}
                    </Typography>
                  </Box>
                )}

                {estado.clave === 'DEVUELTA' && (
                  <Alert severity="warning">
                    Tu maestro te la devolvió para que la corrijas
                    {intentos[intentos.length - 1]?.observacion ? `: «${intentos[intentos.length - 1]!.observacion}»` : '.'}
                  </Alert>
                )}

                {intentos.length === 0 && (
                  <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                    {estado.clave === 'EN_PAPEL'
                      ? 'Esta tarea se entrega en clase, en papel: aquí aparecerá su calificación cuando el maestro la capture.'
                      : 'Todavía no has mandado nada en esta tarea.'}
                  </Typography>
                )}

                {intentosRecientesPrimero(intentos).map((i, n) => (
                  <React.Fragment key={i.id}>
                    {n > 0 && <Divider />}
                    <Intento tenantId={tenantId} intento={i} resumenObservacion={comentario} />
                  </React.Fragment>
                ))}

                {(puedeEntregar || sinEntrega) && (
                  <Stack
                    direction={{ xs: 'column', sm: 'row' }}
                    spacing={1.5}
                    alignItems={{ sm: 'center' }}
                    sx={{ pt: intentos.length > 0 ? 0.5 : 0 }}
                  >
                    {puedeEntregar && (
                      <Button component={Link} href="/mi-aula#lo-que-sigue" variant="contained">
                        {puedeEntregar.tarde
                          ? 'Entregar tarde en Mis clases'
                          : intentos.length > 0
                            ? 'Mandar otro intento en Mis clases'
                            : 'Entregar en Mis clases'}
                      </Button>
                    )}
                    {!puedeEntregar && sinEntrega && (
                      <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                        {sinEntrega}
                      </Typography>
                    )}
                    {datos.excepcion && (
                      <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                        Tu maestro te dio una prórroga o intentos extra.
                      </Typography>
                    )}
                  </Stack>
                )}
              </Stack>
            )}
          </CardContent>
        </Card>
      </Seccion>

      {tarea.rubrica && tarea.rubrica.criterios.length > 0 && (
        <Seccion
          titulo={`Rúbrica: ${tarea.rubrica.nombre}`}
          descripcion={
            rubricaDe
              ? 'Así calificó tu maestro cada criterio. Marcado, el nivel que te tocó.'
              : 'Así se va a calificar: qué se mira y cuánto vale cada nivel.'
          }
        >
          <RubricaDelAlumno rubrica={tarea.rubrica} intento={rubricaDe} />
        </Seccion>
      )}
    </>
  );
}
