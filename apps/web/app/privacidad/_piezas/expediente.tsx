'use client';

import * as React from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import DeleteForeverIcon from '@mui/icons-material/DeleteForever';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import BlockIcon from '@mui/icons-material/Block';
import MoreTimeIcon from '@mui/icons-material/MoreTime';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import GavelIcon from '@mui/icons-material/Gavel';
import EventBusyIcon from '@mui/icons-material/EventBusy';
import type { SolicitudArcoConReloj } from '@escuela/dominio';

import { Iniciales } from '../../../components/ui';
import { puedeArco } from '../../../lib/api';
import {
  COLOR_ESTADO,
  COLOR_PLAZO,
  ESTADO_ARCO,
  TIPO_ARCO,
  describirInventario,
  fechaLarga,
  fechaYHora,
  situacionDelPlazo,
} from './arco';

/**
 * Un expediente ARCO, con su plazo y sus botones.
 *
 * ── Lo que había ──
 *
 * Hasta cinco botones seguidos, todos del mismo tamaño y **ninguno con
 * confirmación**: «En trámite», «Prorrogar», «Conceder», «Negar», «Ejecutar».
 * Un clic de más en el último borraba el expediente de un menor. El botón de
 * negar ni siquiera preguntaba el motivo: mandaba la cadena fija «Negada por
 * responsable de datos», que es exactamente lo que la ley pide que NO se haga
 * —la negativa tiene que estar fundada— y lo que quedaba escrito en el acta.
 *
 * ── Lo que hace este ──
 *
 * Enseña primero de quién es el expediente y qué plazo corre, y solo después
 * qué se puede hacer. Los botones que el servidor rechazaría no se pintan:
 * `puedeArco()` replica las transiciones de `privacidad.service.ts`. Y el
 * único destructivo va aparte, en rojo, separado por una línea de los demás.
 *
 * Las confirmaciones NO viven aquí: esta pieza avisa y la pantalla decide,
 * porque el diálogo necesita el `useConfirmar` de la página y porque así la
 * misma tarjeta sirve para el tutor, que no tiene ningún botón.
 */
export interface PropsExpediente {
  solicitud: SolicitudArcoConReloj;
  /** «YYYY-MM-DD». Se pasa desde arriba para que todas las tarjetas coincidan. */
  hoy: string;
  puedeResolver: boolean;
  /** La lee la familia que la presentó: los textos van dirigidos a ella. */
  paraFamilia?: boolean;
  /** Hay una acción en vuelo sobre este expediente. */
  ocupada: boolean;
  onTramitar: () => void;
  onProrrogar: () => void;
  onResolver: (concedida: boolean) => void;
  onEjecutar: () => void;
}

export function Expediente({
  solicitud: s,
  hoy,
  puedeResolver,
  paraFamilia = false,
  ocupada,
  onTramitar,
  onProrrogar,
  onResolver,
  onEjecutar,
}: PropsExpediente) {
  const tipo = TIPO_ARCO[s.tipo];
  const estado = ESTADO_ARCO[s.estado];
  const siguiente = paraFamilia ? estado.paraFamilia : estado.siguiente;
  const plazo = situacionDelPlazo({
    estado: s.estado,
    respondidaEn: s.respondidaEn,
    ejecutadaEn: s.ejecutadaEn,
    prorrogaUsada: s.prorrogaUsada,
    reloj: s.reloj,
    hoy,
  });

  const acciones = puedeArco({
    estado: s.estado,
    respondidaEn: s.respondidaEn,
    ejecutadaEn: s.ejecutadaEn,
    prorrogaUsada: s.prorrogaUsada,
    // Sin prórroga usada, el vencimiento que trae el reloj ES el original.
    // Con prórroga usada da igual: prorrogar ya está descartado por bandera.
    venceRespuestaOriginal: s.reloj.venceRespuesta,
    hoy,
  });

  // El alumno desaparece cuando una cancelación se ejecuta. El hueco es la
  // prueba de que se borró, no un dato que falte, y así hay que contarlo.
  const nombreAlumno = s.alumno?.persona.nombre ?? null;

  return (
    <Card component="article" sx={{ borderLeft: `4px solid ${COLOR_ESTADO[estado.tono]}` }}>
      <CardContent>
        <Stack spacing={2}>
          {/* ── Quién y qué pide ─────────────────────────────────────────── */}
          <Stack direction="row" spacing={1.5} alignItems="flex-start">
            {nombreAlumno ? (
              <Iniciales nombre={nombreAlumno} tamano={40} />
            ) : (
              <Box
                aria-hidden
                sx={{
                  width: 40,
                  height: 40,
                  flexShrink: 0,
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: 'var(--ae-superficie-hundida)',
                  color: 'var(--ae-texto-tenue)',
                }}
              >
                <DeleteForeverIcon fontSize="small" />
              </Box>
            )}

            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography variant="h6" component="h3" sx={{ wordBreak: 'break-word' }}>
                {tipo.etiqueta} · {nombreAlumno ?? 'Expediente ya borrado'}
              </Typography>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                {nombreAlumno
                  ? paraFamilia
                    ? tipo.paraFamilia
                    : tipo.resumen
                  : 'La cancelación se ejecutó y el expediente del alumno ya no existe. Queda esta constancia.'}
              </Typography>
              <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                Recibida el {fechaYHora(s.recibidaEn)}
                {s.tutor ? ` · la presentó ${s.tutor.nombre}` : ' · presentada en ventanilla'}
              </Typography>
            </Box>

            <Chip
              size="small"
              label={estado.etiqueta}
              sx={{
                flexShrink: 0,
                color: COLOR_ESTADO[estado.tono],
                borderColor: COLOR_ESTADO[estado.tono],
                fontWeight: 700,
              }}
              variant="outlined"
            />
          </Stack>

          {/* ── El plazo legal ───────────────────────────────────────────── */}
          <Box
            sx={{
              p: 1.5,
              borderRadius: 'var(--ae-radio-md)',
              bgcolor: 'var(--ae-superficie-hundida)',
            }}
          >
            <Stack direction="row" spacing={1} alignItems="flex-start">
              <Box sx={{ display: 'flex', color: COLOR_PLAZO[plazo.gravedad], mt: 0.25 }} aria-hidden>
                {plazo.gravedad === 'vencido' ? (
                  <EventBusyIcon fontSize="small" />
                ) : (
                  <GavelIcon fontSize="small" />
                )}
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography
                  variant="body2"
                  sx={{ fontWeight: 700, color: COLOR_PLAZO[plazo.gravedad] }}
                >
                  {plazo.cuando
                    ? `${plazo.titulo}: ${plazo.gravedad === 'vencido' ? 'venció' : 'vence'} el ${fechaLarga(plazo.cuando)}`
                    : plazo.titulo}
                  {plazo.gravedad === 'en-riesgo' && ' · quedan 5 días hábiles o menos'}
                </Typography>
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                  {plazo.fundamento}
                  {s.prorrogaUsada && ' La prórroga ya se usó: no cabe otra.'}
                </Typography>
                {siguiente && (
                  <Typography variant="caption" display="block" sx={{ color: 'var(--ae-texto-suave)' }}>
                    {siguiente}
                  </Typography>
                )}
              </Box>
            </Stack>
          </Box>

          {/* ── Cómo se resolvió ─────────────────────────────────────────── */}
          {s.motivoResolucion && (
            <Box>
              <Typography variant="overline" sx={{ color: 'var(--ae-texto-tenue)' }}>
                Fundamento de la resolución
              </Typography>
              <Typography variant="body2">{s.motivoResolucion}</Typography>
            </Box>
          )}

          {/* ── El acta de borrado ───────────────────────────────────────── */}
          {s.constancia && <Constancia constancia={s.constancia} />}

          {/* ── Botones ──────────────────────────────────────────────────── */}
          {puedeResolver && (acciones.tramitar || acciones.prorrogar || acciones.resolver) && (
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={0}
              // En el teléfono, una debajo de otra y del mismo ancho; desde 600 px, en fila.
              sx={{ flexWrap: 'wrap', gap: 1, '& .MuiButton-root, & > span': { width: { xs: '100%', sm: 'auto' } } }}
            >
              {acciones.tramitar && (
                <Button size="small" variant="outlined" disabled={ocupada} onClick={onTramitar}>
                  Ponerla en trámite
                </Button>
              )}
              {acciones.prorrogar && (
                <Tooltip title="Amplía el plazo por un periodo igual. Solo puede hacerse una vez y hay que avisar al tutor.">
                  <span>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<MoreTimeIcon />}
                      disabled={ocupada}
                      onClick={onProrrogar}
                    >
                      Prorrogar
                    </Button>
                  </span>
                </Tooltip>
              )}
              {acciones.resolver && (
                <>
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={<DoneAllIcon />}
                    disabled={ocupada}
                    onClick={() => onResolver(true)}
                  >
                    Conceder
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<BlockIcon />}
                    disabled={ocupada}
                    onClick={() => onResolver(false)}
                  >
                    Negar
                  </Button>
                </>
              )}
            </Stack>
          )}

          {/* Ejecutar va aparte y con línea de por medio: es el único que
              cambia el mundo fuera de esta tabla, y en una cancelación borra
              el expediente de un menor. */}
          {puedeResolver && acciones.ejecutar && (
            <>
              <Divider />
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1.5}
                alignItems={{ sm: 'center' }}
                justifyContent="space-between"
              >
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                  {tipo.alEjecutar}
                </Typography>
                <Button
                  size="small"
                  variant="contained"
                  color={tipo.destructiva ? 'error' : 'primary'}
                  startIcon={tipo.destructiva ? <DeleteForeverIcon /> : <PlayArrowIcon />}
                  disabled={ocupada}
                  onClick={onEjecutar}
                  sx={{ flexShrink: 0 }}
                >
                  {tipo.destructiva ? 'Borrar el expediente' : 'Marcar como cumplida'}
                </Button>
              </Stack>
            </>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

/**
 * La constancia de cancelación, legible.
 *
 * Va plegada porque es un documento de archivo, no algo que se consulte a
 * diario, pero **no se esconde**: es la única prueba de que el borrado ocurrió
 * y de qué alcance tuvo. La huella se enseña entera al desplegar, en
 * monoespaciada y con un botón para copiarla, porque quien la necesita la
 * necesita completa para cotejarla.
 */
function Constancia({
  constancia,
}: {
  constancia: { huellaSha256: string; inventario: Record<string, number>; creadoEn: string };
}) {
  const lineas = describirInventario(constancia.inventario);

  return (
    <Accordion
      disableGutters
      elevation={0}
      sx={{ border: '1px solid var(--ae-borde)', borderRadius: 'var(--ae-radio-md)' }}
    >
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Typography variant="body2" sx={{ fontWeight: 700 }}>
          Constancia del borrado · {fechaYHora(constancia.creadoEn)}
        </Typography>
      </AccordionSummary>
      <AccordionDetails>
        <Stack spacing={1.5}>
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            Esto es lo que se eliminó. Son conteos: la constancia nunca guarda el contenido
            borrado. La bitácora del panel y esta constancia se conservan a propósito — son la
            prueba de que la cancelación se cumplió.
          </Typography>

          <Box component="dl" sx={{ m: 0, display: 'grid', gap: 0.75 }}>
            {lineas.map((l) => (
              <Box
                key={l.etiqueta}
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr auto', sm: 'minmax(0, 1fr) auto' },
                  alignItems: 'baseline',
                  gap: 1,
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography component="dt" variant="body2">
                    {l.etiqueta}
                  </Typography>
                  {l.nota && (
                    <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                      {l.nota}
                    </Typography>
                  )}
                </Box>
                <Typography
                  component="dd"
                  variant="body2"
                  className="ae-cifras"
                  sx={{ m: 0, fontWeight: 700 }}
                >
                  {l.cantidad}
                </Typography>
              </Box>
            ))}
          </Box>

          <Box>
            <Typography variant="overline" sx={{ color: 'var(--ae-texto-tenue)' }}>
              Huella de integridad
            </Typography>
            <Typography
              variant="caption"
              component="p"
              sx={{
                fontFamily: 'var(--ae-fuente-mono)',
                wordBreak: 'break-all',
                color: 'var(--ae-texto-suave)',
              }}
            >
              {constancia.huellaSha256}
            </Typography>
          </Box>
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}
