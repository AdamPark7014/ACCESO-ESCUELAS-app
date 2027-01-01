'use client';

import * as React from 'react';
import {
  Button,
  Card,
  CardContent,
  Chip,
  IconButton,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import CloseIcon from '@mui/icons-material/Close';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import ForwardToInboxIcon from '@mui/icons-material/ForwardToInbox';
import type { Rol } from '../../../lib/api';
import { ROL } from './roles';
import { hayFiltro, sinFiltros, type EstadoCuenta, type FiltroUsuarios } from './filtro';

const ESTADOS: Array<{ id: EstadoCuenta; etiqueta: string }> = [
  { id: 'todas', etiqueta: 'Todas' },
  { id: 'activas', etiqueta: 'Con acceso' },
  { id: 'sin-estrenar', etiqueta: 'Sin estrenar' },
  { id: 'sin-acceso', etiqueta: 'Sin acceso' },
];

/**
 * Buscar, acotar y exportar las cuentas. `/` lleva el foco a la búsqueda,
 * como en cualquier herramienta de oficina seria; `Esc` la vacía.
 */
export function BarraUsuarios({
  filtro,
  onCambio,
  roles,
  conteoEstado,
  mostrando,
  total,
  onExportar,
  porInvitar,
  onReenviarTodas,
  ocupado,
}: {
  filtro: FiltroUsuarios;
  onCambio: (f: FiltroUsuarios) => void;
  roles: Array<[Rol, number]>;
  conteoEstado: Record<EstadoCuenta, number>;
  mostrando: number;
  total: number;
  onExportar: () => void;
  /** Cuántas de las que se ven nunca han entrado y se pueden invitar; 0 oculta el botón. */
  porInvitar: number;
  onReenviarTodas: () => void;
  ocupado: boolean;
}) {
  const busqueda = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      busqueda.current?.focus();
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, []);

  return (
    <Card id="lista-de-cuentas" sx={{ scrollMarginTop: 'calc(var(--ae-barra-alto, 64px) + 16px)' }}>
      <CardContent>
        <Stack spacing={1.5}>
          {/* Con `flexWrap` el botón largo de reenviar baja a otra línea en vez de aplastar el buscador (a 1180 px quedaba en 14 px). */}
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            spacing={1.5}
            useFlexGap
            alignItems={{ md: 'center' }}
            sx={{ flexWrap: { md: 'wrap' } }}
          >
            <TextField
              inputRef={busqueda}
              value={filtro.texto}
              onChange={(e) => onCambio({ ...filtro, texto: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && filtro.texto) onCambio({ ...filtro, texto: '' });
              }}
              placeholder="Buscar por nombre o correo"
              size="small"
              fullWidth
              sx={{ flex: { md: '1 1 240px' }, minWidth: { md: 240 } }}
              inputProps={{ 'aria-label': 'Buscar cuentas por nombre o correo', type: 'search' }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
                endAdornment: filtro.texto ? (
                  <InputAdornment position="end">
                    <IconButton
                      size="small"
                      aria-label="Vaciar la búsqueda"
                      onClick={() => onCambio({ ...filtro, texto: '' })}
                    >
                      <CloseIcon fontSize="small" />
                    </IconButton>
                  </InputAdornment>
                ) : (
                  <InputAdornment position="end">
                    <Typography
                      component="kbd"
                      aria-hidden
                      sx={{
                        fontSize: 'var(--ae-texto-xs)',
                        px: 0.75,
                        border: '1px solid var(--ae-borde)',
                        borderRadius: 'var(--ae-radio-sm)',
                        color: 'var(--ae-texto-tenue)',
                        display: { xs: 'none', md: 'inline' },
                      }}
                    >
                      /
                    </Typography>
                  </InputAdornment>
                ),
              }}
            />
            <TextField
              select
              size="small"
              label="Rol"
              value={filtro.rol}
              onChange={(e) => onCambio({ ...filtro, rol: e.target.value as Rol | 'todos' })}
              sx={{ width: { md: 220 }, flexShrink: 0 }}
            >
              <MenuItem value="todos">Todos los roles</MenuItem>
              {roles.map(([rol, n]) => (
                <MenuItem key={rol} value={rol}>
                  {ROL[rol].etiqueta} ({n})
                </MenuItem>
              ))}
            </TextField>
            <Button
              variant="outlined"
              startIcon={<FileDownloadOutlinedIcon />}
              onClick={onExportar}
              disabled={mostrando === 0}
              // En teléfono no sale: nadie baja una hoja de cálculo ahí, y era el control que pasaba el tope.
              sx={{ flexShrink: 0, whiteSpace: 'nowrap', display: { xs: 'none', sm: 'inline-flex' } }}
            >
              Exportar CSV
            </Button>
            {porInvitar > 0 && (
              <Button
                variant="outlined"
                startIcon={<ForwardToInboxIcon />}
                onClick={onReenviarTodas}
                disabled={ocupado}
                // En el teléfono baja a dos renglones: entero en uno se salía de su orilla a 360 px.
                sx={{ flexShrink: 0, whiteSpace: { xs: 'normal', sm: 'nowrap' } }}
              >
                Reenviar invitación a {porInvitar} sin estrenar
              </Button>
            )}
          </Stack>

          <Stack
            direction="row"
            spacing={1}
            alignItems="center"
            useFlexGap
            sx={{ flexWrap: 'wrap', rowGap: 1 }}
            role="group"
            aria-label="Estado de la cuenta"
          >
            {ESTADOS.map((e) => (
              <Chip
                key={e.id}
                label={`${e.etiqueta} · ${conteoEstado[e.id]}`}
                color={filtro.estado === e.id ? 'primary' : 'default'}
                variant={filtro.estado === e.id ? 'filled' : 'outlined'}
                onClick={() => onCambio({ ...filtro, estado: e.id })}
                aria-pressed={filtro.estado === e.id}
              />
            ))}
            <Typography
              variant="caption"
              role="status"
              sx={{ color: 'var(--ae-texto-suave)', ml: { sm: 'auto' } }}
            >
              {mostrando === total ? `${total} cuentas` : `${mostrando} de ${total} cuentas`}
            </Typography>
            {hayFiltro(filtro) && (
              <Button size="small" onClick={() => onCambio(sinFiltros(filtro))}>
                Quitar filtros
              </Button>
            )}
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}
