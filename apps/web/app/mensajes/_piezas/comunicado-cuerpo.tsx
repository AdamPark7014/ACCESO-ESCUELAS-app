'use client';

import * as React from 'react';
import { Box, Button, Chip, CircularProgress, Stack, Typography } from '@mui/material';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import DownloadIcon from '@mui/icons-material/Download';
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import { Iniciales, SoloLector, useAviso } from '../../../components/ui';
import { tamanoLegible } from '../../../lib/formato';
import { fechaYHora } from '../../../lib/reloj';
import {
  comunicadosApi,
  type AdjuntoDeComunicado,
  type AutorDeComunicado,
  type ComunicadoDetalle,
} from '../../../lib/api-mensajes';
import { claseDeAdjunto, etiquetaDeAdjunto, resumenDeDestinos } from './comunicados';

/**
 * El cuerpo de un comunicado tal como se lee: título, quién lo mandó y cuándo, a quién, el texto completo y los
 * adjuntos con su botón de descarga. Lo usan la familia y el alumno (al leer) y quien lo mandó (en el detalle de
 * acuses), así que no sabe nada de «Enterado» ni de acuses: eso va afuera.
 *
 * Los adjuntos se descargan con una petición autenticada (un `<a href>` no manda la sesión) y se entregan con su
 * nombre. Mientras baja uno, solo ese botón se ocupa.
 */

function IconoDeAdjunto({ tipo }: { tipo: string }) {
  const clase = claseDeAdjunto(tipo);
  if (clase === 'PDF') return <PictureAsPdfOutlinedIcon aria-hidden />;
  if (clase === 'IMAGEN') return <ImageOutlinedIcon aria-hidden />;
  return <InsertDriveFileOutlinedIcon aria-hidden />;
}

function FilaDeAdjunto({
  tenantId,
  comunicadoId,
  adjunto,
}: {
  tenantId: string;
  comunicadoId: string;
  adjunto: AdjuntoDeComunicado;
}) {
  const aviso = useAviso();
  const [bajando, setBajando] = React.useState(false);

  async function descargar() {
    setBajando(true);
    try {
      await comunicadosApi.descargarAdjunto(tenantId, comunicadoId, adjunto);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setBajando(false);
    }
  }

  return (
    <Stack
      component="li"
      direction="row"
      spacing={1.5}
      alignItems="center"
      sx={{
        listStyle: 'none',
        p: 1.25,
        border: '1px solid var(--ae-borde)',
        borderRadius: 'var(--ae-radio-md)',
        bgcolor: 'var(--ae-superficie)',
      }}
    >
      <Box sx={{ color: 'var(--ae-texto-suave)', display: 'flex', flexShrink: 0 }}>
        <IconoDeAdjunto tipo={adjunto.tipo} />
      </Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
          {adjunto.nombre}
        </Typography>
        <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
          {etiquetaDeAdjunto(adjunto.tipo)} · {tamanoLegible(adjunto.bytes)}
        </Typography>
      </Box>
      <Button
        variant="outlined"
        size="small"
        onClick={() => void descargar()}
        disabled={bajando}
        startIcon={bajando ? <CircularProgress size={16} color="inherit" /> : <DownloadIcon />}
        aria-label={`Descargar ${adjunto.nombre}`}
        sx={{ flexShrink: 0, minHeight: 44 }}
      >
        {bajando ? 'Descargando…' : 'Descargar'}
      </Button>
    </Stack>
  );
}

/** Lo mínimo para leer un comunicado: el detalle de la familia lo trae completo; el de acuses no trae autor. */
export type ComunicadoParaLeer = Pick<ComunicadoDetalle, 'id' | 'titulo' | 'cuerpo' | 'creadoEn' | 'destinos' | 'adjuntos'> & {
  autor?: AutorDeComunicado | null;
};

export function CuerpoDeComunicado({
  tenantId,
  comunicado,
  encabezado = 'h2',
  sinTitulo = false,
}: {
  tenantId: string;
  comunicado: ComunicadoParaLeer;
  /** Qué nivel de encabezado lleva el título (`h1` si la pantalla no tiene otro). */
  encabezado?: 'h1' | 'h2';
  /** La pantalla ya puso el título (es su `h1`): aquí solo van quién, cuándo, el texto y los adjuntos. */
  sinTitulo?: boolean;
}) {
  const para = resumenDeDestinos(comunicado.destinos, comunicado.destinos.length || 1);
  const autor = comunicado.autor ?? null;
  return (
    <Stack spacing={2.5}>
      <Box>
        {!sinTitulo && (
          <Typography variant="h3" component={encabezado} sx={{ overflowWrap: 'anywhere' }}>
            {comunicado.titulo}
          </Typography>
        )}
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: sinTitulo ? 0 : 1.5 }}>
          {autor && <Iniciales nombre={autor.nombre} tamano={36} />}
          <Box sx={{ minWidth: 0 }}>
            {autor && (
              <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
                {autor.nombre}
                {autor.etiquetaRol && (
                  <Typography component="span" variant="body2" sx={{ color: 'var(--ae-texto-suave)', fontWeight: 400 }}>
                    {' · '}
                    {autor.etiquetaRol}
                  </Typography>
                )}
              </Typography>
            )}
            <Typography
              variant="caption"
              component="time"
              dateTime={comunicado.creadoEn}
              sx={{ color: 'var(--ae-texto-suave)', display: 'block' }}
            >
              {fechaYHora(comunicado.creadoEn)}
            </Typography>
          </Box>
        </Stack>
        {para && (
          <Typography variant="caption" sx={{ display: 'block', mt: 1, color: 'var(--ae-texto-suave)', overflowWrap: 'anywhere' }}>
            Para: {para}
          </Typography>
        )}
      </Box>

      <Typography
        variant="body1"
        sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.6, maxWidth: '72ch' }}
      >
        {comunicado.cuerpo}
      </Typography>

      {comunicado.adjuntos.length > 0 && (
        <Box component="section" aria-labelledby={`adjuntos-${comunicado.id}`}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
            <AttachFileIcon fontSize="small" aria-hidden sx={{ color: 'var(--ae-texto-suave)' }} />
            <Typography variant="subtitle2" component="h3" id={`adjuntos-${comunicado.id}`}>
              {comunicado.adjuntos.length === 1 ? '1 archivo adjunto' : `${comunicado.adjuntos.length} archivos adjuntos`}
            </Typography>
          </Stack>
          <Stack component="ul" spacing={1} sx={{ m: 0, p: 0 }}>
            {comunicado.adjuntos.map((a) => (
              <FilaDeAdjunto key={a.id} tenantId={tenantId} comunicadoId={comunicado.id} adjunto={a} />
            ))}
          </Stack>
        </Box>
      )}
    </Stack>
  );
}

/** La cuenta de adjuntos de una tarjeta de lista: un clip y el número, con su texto para el lector de pantalla. */
export function ClipDeAdjuntos({ cuantos }: { cuantos: number }) {
  if (cuantos <= 0) return null;
  return (
    <Chip
      size="small"
      variant="outlined"
      icon={<AttachFileIcon aria-hidden />}
      label={
        <>
          <span aria-hidden>{cuantos}</span>
          <SoloLector>{cuantos === 1 ? '1 archivo adjunto' : `${cuantos} archivos adjuntos`}</SoloLector>
        </>
      }
      sx={{ borderColor: 'var(--ae-borde)', color: 'var(--ae-texto-suave)' }}
    />
  );
}
