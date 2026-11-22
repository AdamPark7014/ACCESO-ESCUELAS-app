'use client';

import * as React from 'react';
import { Box, Button, Divider, Stack, Typography } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import { Iniciales } from '../../../components/ui';
import { cuandoVence } from '../../../lib/formato';
import type { TareaProxima, TareasDelHijo } from './tareas';

/**
 * Las entregas de la portada, en un bloque por hijo.
 *
 * El recorte lo hace `tareasPorHijo` (cuatro por hijo) y aquí se dice en voz
 * alta: «Ver las 9 de Ana». Nada se esconde en silencio —la trampa 7 del
 * contrato de paridad—, y un hijo sin entregas aparece con su frase en vez de
 * desaparecer.
 *
 * Lo que NO se dice: si la entregó. El conteo del servidor es del grupo
 * (`PARIDAD-PORTAL-MOVIL.md`, sección 4); por eso no hay palomita aquí.
 */

function Fila({ t, urgente }: { t: TareaProxima; urgente: boolean }) {
  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      spacing={{ xs: 0.25, sm: 2 }}
      justifyContent="space-between"
      alignItems={{ sm: 'baseline' }}
      component="li"
    >
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
          {t.titulo}
        </Typography>
        <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
          {t.curso}
        </Typography>
      </Box>
      <Typography
        variant="caption"
        sx={{
          color: urgente ? 'var(--ae-aviso)' : 'var(--ae-texto-suave)',
          flexShrink: 0,
          fontWeight: 700,
        }}
      >
        {cuandoVence(t.venceEn)}
      </Typography>
    </Stack>
  );
}

/** Vence hoy o mañana: es lo único que merece el tono de aviso. */
function esUrgente(iso: string): boolean {
  const texto = cuandoVence(iso);
  return texto === 'vence hoy' || texto === 'vence mañana';
}

function BloqueDelHijo({
  grupo,
  todas,
  conCabecera,
}: {
  grupo: TareasDelHijo;
  todas: TareaProxima[];
  conCabecera: boolean;
}) {
  const [abierto, setAbierto] = React.useState(false);
  const lista = abierto ? todas : grupo.visibles;
  const pila = grupo.hijo.trim().split(/\s+/)[0] ?? grupo.hijo;
  const idLista = `entregas-${grupo.hijoId ?? 'sin-hijo'}`;

  return (
    <Stack spacing={1.25}>
      {conCabecera && (
        <Stack direction="row" spacing={1} alignItems="center">
          <Iniciales nombre={grupo.hijo} tamano={28} />
          <Typography variant="subtitle2" component="h3" sx={{ minWidth: 0, flex: 1 }}>
            {grupo.hijo}
          </Typography>
          <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)', flexShrink: 0 }}>
            {grupo.total === 0
              ? 'nada pendiente'
              : grupo.total === 1
                ? '1 entrega'
                : `${grupo.total} entregas`}
          </Typography>
        </Stack>
      )}

      {grupo.total === 0 ? (
        <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
          {pila} no tiene entregas en las próximas tres semanas.
        </Typography>
      ) : (
        <Stack
          id={idLista}
          component="ul"
          spacing={1.25}
          divider={<Divider flexItem component="li" aria-hidden />}
          sx={{ listStyle: 'none', p: 0, m: 0 }}
        >
          {lista.map((t) => (
            <Fila key={`${t.id}:${t.hijoId ?? ''}`} t={t} urgente={esUrgente(t.venceEn)} />
          ))}
        </Stack>
      )}

      {grupo.ocultas > 0 && (
        <Button
          size="small"
          onClick={() => setAbierto((v) => !v)}
          aria-expanded={abierto}
          aria-controls={idLista}
          endIcon={abierto ? <ExpandLessIcon /> : <ExpandMoreIcon />}
          sx={{ alignSelf: 'flex-start', minHeight: 'var(--ae-tactil-min, 44px)' }}
        >
          {abierto ? 'Ver menos' : `Ver las ${grupo.total} de ${pila}`}
        </Button>
      )}
    </Stack>
  );
}

export function EntregasPorHijo({
  grupos,
  todas,
}: {
  grupos: TareasDelHijo[];
  /** La lista completa sin recorte, para desplegar. */
  todas: TareaProxima[];
}) {
  const conCabecera = grupos.length > 1;
  return (
    <Stack spacing={2.5} divider={<Divider flexItem />}>
      {grupos.map((g) => (
        <BloqueDelHijo
          key={g.hijoId ?? 'sin-hijo'}
          grupo={g}
          todas={todas.filter((t) => t.hijoId === g.hijoId)}
          conCabecera={conCabecera}
        />
      ))}
    </Stack>
  );
}
