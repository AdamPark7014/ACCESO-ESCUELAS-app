'use client';

import * as React from 'react';
import { Box, Button, ButtonBase, Card, Chip, Divider, Stack, Typography } from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import type { EntradaBitacora } from '@escuela/dominio';
import { Cargando } from '../../../components/ui';
import { numero } from '../../../lib/formato';
import {
  COLOR_GRAVEDAD,
  accionLegible,
  cuandoLegible,
  gravedadDe,
  resultadoLegible,
} from './acciones';

/**
 * La bitácora en el teléfono. La tabla se desplazaba de lado y escondía
 * quién y con qué resultado —justo lo que se viene a auditar—. Aquí cada
 * movimiento es un renglón de dos líneas que se abre igual que en escritorio,
 * con la misma paginación de servidor (anterior / siguiente).
 */
export function ListaMovilBitacora({
  filas,
  cargando,
  total,
  pagina,
  porPagina,
  onPagina,
  onAbrir,
  vacio,
}: {
  filas: readonly EntradaBitacora[];
  cargando: boolean;
  total: number;
  pagina: number;
  porPagina: number;
  onPagina: (p: number) => void;
  onAbrir: (e: EntradaBitacora) => void;
  vacio: React.ReactNode;
}) {
  if (cargando) return <Cargando />;
  if (filas.length === 0) return <>{vacio}</>;
  const desde = pagina * porPagina + 1;
  const hasta = Math.min(total, desde + filas.length - 1);
  const ultima = hasta >= total;

  return (
    <Card>
      <Stack component="ul" aria-label="Movimientos del panel" divider={<Divider component="li" aria-hidden />} sx={{ listStyle: 'none', p: 0, m: 0 }}>
        {filas.map((e) => (
          <li key={e.id}>
            <ButtonBase
              onClick={() => onAbrir(e)}
              sx={{ display: 'block', width: '100%', textAlign: 'left', px: 2, py: 1.25 }}
              aria-label={`${accionLegible(e.accion)}, ${cuandoLegible(e.ocurrioEn)}. Ver detalle.`}
            >
              <Stack direction="row" spacing={1} alignItems="center">
                <Box aria-hidden sx={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, bgcolor: COLOR_GRAVEDAD[gravedadDe(e)] }} />
                <Typography variant="body2" sx={{ fontWeight: 600, minWidth: 0, flex: 1, overflowWrap: 'anywhere' }}>
                  {accionLegible(e.accion)}
                </Typography>
              </Stack>
              <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" sx={{ mt: 0.5, pl: 2 }}>
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)', minWidth: 0, overflowWrap: 'anywhere' }}>
                  <span className="ae-cifras">{cuandoLegible(e.ocurrioEn)}</span>
                  {' · '}
                  {e.usuarioEmail ?? 'Sin sesión'}
                </Typography>
                {!e.exito && (
                  <Chip
                    size="small"
                    variant="outlined"
                    label={resultadoLegible(e.codigo, e.exito)}
                    sx={{ flexShrink: 0, color: 'var(--ae-acceso-denegado)', borderColor: 'var(--ae-acceso-denegado)' }}
                  />
                )}
              </Stack>
            </ButtonBase>
          </li>
        ))}
      </Stack>
      <Divider />
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 1, py: 0.5 }}>
        <Button size="small" startIcon={<ChevronLeftIcon />} disabled={pagina === 0} onClick={() => onPagina(pagina - 1)} sx={{ minHeight: 44 }}>
          Anteriores
        </Button>
        <Typography variant="caption" role="status" sx={{ color: 'var(--ae-texto-suave)' }}>
          {numero(desde)}–{numero(hasta)} de {numero(total)}
        </Typography>
        <Button size="small" endIcon={<ChevronRightIcon />} disabled={ultima} onClick={() => onPagina(pagina + 1)} sx={{ minHeight: 44 }}>
          Siguientes
        </Button>
      </Stack>
    </Card>
  );
}
