'use client';

import * as React from 'react';
import { Box, Button, Card, Chip, Stack, Typography } from '@mui/material';
import EditIcon from '@mui/icons-material/EditOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';
import PlayCircleIcon from '@mui/icons-material/PlayCircleOutline';
import type { CicloDeEstructura } from '../../../lib/api';
import { estadoDeCiclo, fechaCorta, type EstadoDeCiclo } from './formulario';

/**
 * Los ciclos del colegio como tarjetas: cada una dice si es el vigente, el que sigue o uno ya cerrado, sus
 * fechas y cuántos grupos tiene, y se pulsa para ver sus grupos. Abrir, editar y cerrar solo salen para quien
 * puede (`puedeGestionar`): una dirección de nivel ve los ciclos pero no los cambia.
 */

const ESTADO: Record<EstadoDeCiclo, { texto: string; color: 'success' | 'default' | 'info' }> = {
  vigente: { texto: 'Vigente', color: 'success' },
  'por-activar': { texto: 'Por activar', color: 'info' },
  cerrado: { texto: 'Cerrado', color: 'default' },
};

export function TarjetasDeCiclos({
  ciclos,
  seleccionado,
  puedeGestionar,
  ocupado,
  onElegir,
  onEditar,
  onActivar,
  onCerrar,
}: {
  ciclos: readonly CicloDeEstructura[];
  seleccionado: string | null;
  puedeGestionar: boolean;
  ocupado: boolean;
  onElegir: (id: string) => void;
  onEditar: (c: CicloDeEstructura) => void;
  onActivar: (c: CicloDeEstructura) => void;
  onCerrar: (c: CicloDeEstructura) => void;
}) {
  return (
    <Box
      component="ul"
      aria-label="Ciclos escolares"
      sx={{
        listStyle: 'none',
        p: 0,
        m: 0,
        display: 'grid',
        gap: 2,
        gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))', xl: 'repeat(3, minmax(0, 1fr))' },
      }}
    >
      {ciclos.map((c) => {
        const estado = estadoDeCiclo(c);
        const elegido = c.id === seleccionado;
        return (
          <Box component="li" key={c.id} sx={{ minWidth: 0 }}>
            <Card
              variant="outlined"
              sx={{
                height: '100%',
                borderColor: elegido ? 'primary.main' : 'var(--ae-borde)',
                borderWidth: elegido ? 2 : 1,
                opacity: estado === 'cerrado' ? 0.85 : 1,
              }}
            >
              <Stack spacing={1.25} sx={{ p: 2, height: '100%' }}>
                <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                  <Typography variant="h5" component="h3" sx={{ overflowWrap: 'anywhere' }}>
                    {c.nombre}
                  </Typography>
                  <Chip
                    size="small"
                    color={ESTADO[estado].color}
                    variant={estado === 'cerrado' ? 'outlined' : 'filled'}
                    icon={estado === 'cerrado' ? <LockIcon /> : undefined}
                    label={ESTADO[estado].texto}
                  />
                </Stack>
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                  {fechaCorta(c.inicia)} al {fechaCorta(c.termina)}
                </Typography>
                <Typography variant="body2">
                  {c.grupos === 0 ? 'Sin grupos' : c.grupos === 1 ? '1 grupo' : `${c.grupos} grupos`}
                </Typography>

                <Stack direction="row" useFlexGap flexWrap="wrap" spacing={1} sx={{ mt: 'auto !important', pt: 0.5 }}>
                  {/* «Outlined» siempre: en la primera pantalla el único botón lleno es el de la acción principal. */}
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => onElegir(c.id)}
                    aria-pressed={elegido}
                    aria-label={elegido ? `Viendo sus grupos de ${c.nombre}` : `Ver sus grupos de ${c.nombre}`}
                    sx={elegido ? { bgcolor: 'action.selected', fontWeight: 700 } : undefined}
                  >
                    {elegido ? 'Viendo sus grupos' : 'Ver sus grupos'}
                  </Button>
                  {puedeGestionar && estado === 'por-activar' && (
                    <Button
                      size="small"
                      startIcon={<PlayCircleIcon />}
                      disabled={ocupado}
                      onClick={() => onActivar(c)}
                      aria-label={`Hacer vigente el ciclo ${c.nombre}`}
                    >
                      Hacer vigente
                    </Button>
                  )}
                  {puedeGestionar && estado !== 'cerrado' && (
                    <Button
                      size="small"
                      startIcon={<EditIcon />}
                      disabled={ocupado}
                      onClick={() => onEditar(c)}
                      aria-label={`Editar el ciclo ${c.nombre}`}
                    >
                      Editar
                    </Button>
                  )}
                  {puedeGestionar && estado !== 'cerrado' && (
                    <Button
                      size="small"
                      color="inherit"
                      disabled={ocupado}
                      onClick={() => onCerrar(c)}
                      aria-label={`Cerrar el ciclo ${c.nombre}`}
                    >
                      Cerrar
                    </Button>
                  )}
                </Stack>
              </Stack>
            </Card>
          </Box>
        );
      })}
    </Box>
  );
}
