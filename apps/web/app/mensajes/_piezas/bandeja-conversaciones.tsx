'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  List,
  ListItemButton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import CloseIcon from '@mui/icons-material/Close';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DoneIcon from '@mui/icons-material/Done';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import PersonSearchOutlinedIcon from '@mui/icons-material/PersonSearchOutlined';
import { EstadoError, EstadoVacio, FilasEsqueleto, Iniciales, SoloLector } from '../../../components/ui';
import type { Contacto, ContactosDisponibles, ConversacionDeLista } from '../../../lib/api-mensajes';
import {
  avisoDeFamiliasSinCuenta,
  etiquetaDeNoLeidos,
  filtrarContactos,
  filtrarConversaciones,
  noLeidosEnPalabras,
  palomitasDeUltimo,
  vacioDeContactos,
} from './conversaciones';
import { marcaDeLista } from './dias';
import { marcarAperturaDesdeLaLista } from './comunes';

/**
 * La lista de conversaciones, estilo WhatsApp: avatar con iniciales, nombre y detalle, el extracto del último
 * mensaje (con palomitas si lo escribí yo), la hora, y el contador de no leídos. Arriba, el buscador y «Nuevo
 * mensaje»; este es el único botón principal de la pestaña.
 */

export interface PropsBandejaDeConversaciones {
  items: ConversacionDeLista[] | null;
  error: unknown;
  onReintentar: () => void;
  seleccionadaId: string | null;
  telefono: boolean;
  hayMas: boolean;
  cargandoMas: boolean;
  /** El error de la última vez que se pidieron más conversaciones (la lista que ya se ve no se toca). */
  errorMas?: unknown;
  onMas: () => void;
  onNueva: () => void;
  hrefDe: (conversacionId: string) => string;
}

function FilaDeConversacion({
  c,
  seleccionada,
  telefono,
  href,
}: {
  c: ConversacionDeLista;
  seleccionada: boolean;
  telefono: boolean;
  href: string;
}) {
  const sinLeer = c.noLeidos > 0;
  const palomitas = palomitasDeUltimo(c.ultimo);
  const cuenta = etiquetaDeNoLeidos(c.noLeidos);
  return (
    <ListItemButton
      component={Link}
      href={href}
      // En el teléfono abrir una conversación es ir a otra pantalla (el atrás del navegador vuelve a la lista); en
      // escritorio es cambiar de panel y no llena el historial.
      replace={!telefono}
      scroll={false}
      selected={seleccionada}
      aria-current={seleccionada ? 'true' : undefined}
      onClick={() => {
        if (telefono) marcarAperturaDesdeLaLista();
      }}
      sx={{
        gap: 1.5,
        px: 2,
        py: 1.25,
        minHeight: 72,
        alignItems: 'center',
        borderBottom: '1px solid var(--ae-borde)',
        '&.Mui-selected': { bgcolor: 'var(--ae-primario-fondo)' },
        '&.Mui-selected:hover': { bgcolor: 'var(--ae-primario-fondo)' },
      }}
    >
      <Iniciales nombre={c.contraparte.nombre} tamano={44} />
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Stack direction="row" spacing={1} alignItems="baseline" justifyContent="space-between">
          <Typography
            variant="subtitle2"
            component="span"
            noWrap
            title={c.contraparte.nombre}
            sx={{ fontWeight: sinLeer ? 700 : 600, minWidth: 0 }}
          >
            {c.contraparte.nombre}
          </Typography>
          {c.ultimo && (
            <Typography
              variant="caption"
              component="time"
              dateTime={c.ultimo.creadoEn}
              className="ae-cifras"
              sx={{
                flexShrink: 0,
                color: sinLeer ? 'var(--ae-primario-texto)' : 'var(--ae-texto-tenue)',
                fontWeight: sinLeer ? 700 : 400,
              }}
            >
              {marcaDeLista(c.ultimo.creadoEn)}
            </Typography>
          )}
        </Stack>
        {c.contraparte.detalle && (
          <Typography
            variant="caption"
            noWrap
            title={c.contraparte.detalle}
            sx={{ display: 'block', color: 'var(--ae-texto-suave)' }}
          >
            {c.contraparte.detalle}
          </Typography>
        )}
        <Stack direction="row" spacing={0.5} alignItems="center" sx={{ minWidth: 0, mt: 0.25 }}>
          {palomitas && (
            <Box
              component="span"
              sx={{ display: 'inline-flex', flexShrink: 0, color: palomitas === 'VISTO' ? 'var(--ae-primario-texto)' : 'var(--ae-texto-tenue)' }}
            >
              {palomitas === 'VISTO' ? <DoneAllIcon sx={{ fontSize: 16 }} aria-hidden /> : <DoneIcon sx={{ fontSize: 16 }} aria-hidden />}
              <SoloLector>{palomitas === 'VISTO' ? 'Visto: ' : 'Enviado: '}</SoloLector>
            </Box>
          )}
          <Typography
            variant="body2"
            noWrap
            title={c.ultimo?.extracto}
            sx={{ flex: 1, minWidth: 0, color: sinLeer ? 'var(--ae-texto)' : 'var(--ae-texto-suave)', fontWeight: sinLeer ? 600 : 400 }}
          >
            {c.ultimo?.extracto ?? 'Sin mensajes'}
          </Typography>
          {cuenta && (
            <Box
              component="span"
              sx={{
                flexShrink: 0,
                minWidth: 22,
                height: 22,
                px: 0.75,
                borderRadius: 'var(--ae-radio-pill)',
                bgcolor: 'var(--ae-primario)',
                color: 'var(--ae-primario-contraste)',
                fontSize: 'var(--ae-texto-xs)',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <span aria-hidden>{cuenta}</span>
              <SoloLector>{noLeidosEnPalabras(c.noLeidos)}</SoloLector>
            </Box>
          )}
        </Stack>
      </Box>
    </ListItemButton>
  );
}

export function BandejaDeConversaciones({
  items,
  error,
  onReintentar,
  seleccionadaId,
  telefono,
  hayMas,
  cargandoMas,
  errorMas,
  onMas,
  onNueva,
  hrefDe,
}: PropsBandejaDeConversaciones) {
  const [busqueda, setBusqueda] = React.useState('');
  const visibles = React.useMemo(() => (items ? filtrarConversaciones(items, busqueda) : []), [items, busqueda]);
  const buscando = busqueda.trim().length > 0;

  return (
    <Box
      component="section"
      aria-label="Conversaciones"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        height: telefono ? 'auto' : '100%',
        border: '1px solid var(--ae-borde)',
        borderRadius: 'var(--ae-radio-lg)',
        bgcolor: 'var(--ae-superficie)',
        overflow: 'hidden',
      }}
    >
      <Stack spacing={1.5} sx={{ flex: 'none', p: 2, borderBottom: '1px solid var(--ae-borde)' }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
          <Typography variant="h5" component="h2">
            Conversaciones
          </Typography>
          <Button variant="contained" startIcon={<EditOutlinedIcon />} onClick={onNueva}>
            Nuevo mensaje
          </Button>
        </Stack>
        <TextField
          type="search"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por nombre o mensaje"
          inputProps={{ 'aria-label': 'Buscar conversaciones' }}
          sx={{ '& .MuiInputBase-input': { fontSize: '1rem' } }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon aria-hidden fontSize="small" />
              </InputAdornment>
            ),
            endAdornment: buscando ? (
              <InputAdornment position="end">
                <IconButton size="small" aria-label="Borrar la búsqueda" onClick={() => setBusqueda('')}>
                  <CloseIcon fontSize="small" />
                </IconButton>
              </InputAdornment>
            ) : undefined,
          }}
        />
      </Stack>

      <Box className="ae-scroll-fino" sx={{ flex: 1, minHeight: 0, overflowY: telefono ? 'visible' : 'auto' }}>
        {error != null && (
          <Box sx={{ p: 2 }}>
            <EstadoError error={error} onReintentar={onReintentar} />
          </Box>
        )}

        {items === null && error == null && (
          <Box sx={{ p: 2 }}>
            <FilasEsqueleto n={5} alto={64} />
          </Box>
        )}

        {items !== null && items.length === 0 && (
          <EstadoVacio
            enTarjeta={false}
            icono={<ChatBubbleOutlineIcon />}
            titulo="Aún no tienes conversaciones"
            descripcion="Cuando escribas o te escriban, aparecerán aquí. Empieza eligiendo a quién escribirle."
            accion={
              <Button variant="outlined" startIcon={<EditOutlinedIcon />} onClick={onNueva}>
                Elegir a quién escribir
              </Button>
            }
          />
        )}

        {items !== null && items.length > 0 && visibles.length === 0 && (
          <EstadoVacio
            enTarjeta={false}
            icono={<PersonSearchOutlinedIcon />}
            titulo="Nada coincide con tu búsqueda"
            descripcion={`No hay conversaciones con «${busqueda.trim()}». Prueba con otro nombre o borra la búsqueda.`}
            accion={
              <Button variant="outlined" onClick={() => setBusqueda('')}>
                Borrar la búsqueda
              </Button>
            }
          />
        )}

        {visibles.length > 0 && (
          <List disablePadding aria-label="Lista de conversaciones">
            {visibles.map((c) => (
              <FilaDeConversacion
                key={c.id}
                c={c}
                seleccionada={c.id === seleccionadaId}
                telefono={telefono}
                href={hrefDe(c.id)}
              />
            ))}
          </List>
        )}

        {errorMas != null && (
          <Box sx={{ px: 2, pt: 2 }}>
            <EstadoError error={errorMas} onReintentar={onMas} compacto={false} />
          </Box>
        )}

        {hayMas && !buscando && (
          <Box sx={{ p: 2, textAlign: 'center' }}>
            <Button variant="outlined" onClick={onMas} disabled={cargandoMas}>
              {cargandoMas ? 'Cargando…' : 'Ver más conversaciones'}
            </Button>
          </Box>
        )}
      </Box>
    </Box>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   EL SELECTOR DE CONTACTOS («Nuevo mensaje»)
   ══════════════════════════════════════════════════════════════════════════ */

export interface PropsSelectorDeContactos {
  abierto: boolean;
  lado: 'DOCENTE' | 'TUTOR';
  telefono: boolean;
  /** `null` mientras carga. */
  datos: ContactosDisponibles | null;
  error: unknown;
  onReintentar: () => void;
  onCerrar: () => void;
  onElegir: (c: Contacto) => void;
}

export function SelectorDeContactos({
  abierto,
  lado,
  telefono,
  datos,
  error,
  onReintentar,
  onCerrar,
  onElegir,
}: PropsSelectorDeContactos) {
  const [busqueda, setBusqueda] = React.useState('');
  React.useEffect(() => {
    if (abierto) setBusqueda('');
  }, [abierto]);
  const visibles = React.useMemo(() => (datos ? filtrarContactos(datos.contactos, busqueda) : []), [datos, busqueda]);
  const sinCuenta = datos ? avisoDeFamiliasSinCuenta(datos.sinCuenta) : null;
  const vacio = vacioDeContactos(lado);

  return (
    <Dialog
      open={abierto}
      onClose={onCerrar}
      fullScreen={telefono}
      fullWidth
      maxWidth="sm"
      aria-labelledby="contactos-titulo"
    >
      <DialogTitle id="contactos-titulo" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        <span>Nuevo mensaje</span>
        <IconButton aria-label="Cerrar" onClick={onCerrar} edge="end">
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ p: 0 }}>
        <Stack spacing={1.5} sx={{ p: 2 }}>
          <TextField
            autoFocus={!telefono}
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder={lado === 'DOCENTE' ? 'Buscar a una familia o a un alumno' : 'Buscar a un maestro'}
            inputProps={{ 'aria-label': 'Buscar contacto' }}
            sx={{ '& .MuiInputBase-input': { fontSize: '1rem' } }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon aria-hidden fontSize="small" />
                </InputAdornment>
              ),
            }}
          />
          {sinCuenta && <Alert severity="info">{sinCuenta}</Alert>}
        </Stack>

        {error != null && (
          <Box sx={{ px: 2, pb: 2 }}>
            <EstadoError error={error} onReintentar={onReintentar} />
          </Box>
        )}
        {datos === null && error == null && (
          <Box sx={{ px: 2, pb: 2 }}>
            <FilasEsqueleto n={4} alto={60} />
          </Box>
        )}
        {datos !== null && datos.contactos.length === 0 && (
          <EstadoVacio enTarjeta={false} icono={<PersonSearchOutlinedIcon />} titulo={vacio.titulo} descripcion={vacio.descripcion} />
        )}
        {datos !== null && datos.contactos.length > 0 && visibles.length === 0 && (
          <EstadoVacio
            enTarjeta={false}
            icono={<PersonSearchOutlinedIcon />}
            titulo="Nadie coincide con tu búsqueda"
            descripcion={`No encontré a «${busqueda.trim()}». Revisa el nombre o borra la búsqueda.`}
            accion={
              <Button variant="outlined" onClick={() => setBusqueda('')}>
                Borrar la búsqueda
              </Button>
            }
          />
        )}
        {visibles.length > 0 && (
          <List disablePadding aria-label="Contactos">
            {visibles.map((c) => (
              <ListItemButton
                key={c.id}
                onClick={() => onElegir(c)}
                sx={{ gap: 1.5, px: 2, py: 1.25, minHeight: 64, borderTop: '1px solid var(--ae-borde)' }}
              >
                <Iniciales nombre={c.nombre} tamano={40} />
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography variant="subtitle2" component="span" noWrap title={c.nombre} sx={{ display: 'block', fontWeight: 600 }}>
                    {c.nombre}
                  </Typography>
                  {c.detalle && (
                    <Typography
                      variant="caption"
                      noWrap
                      title={c.detalle}
                      sx={{ display: 'block', color: 'var(--ae-texto-suave)' }}
                    >
                      {c.detalle}
                    </Typography>
                  )}
                </Box>
                {c.conversacionId && (
                  <Typography variant="caption" sx={{ flexShrink: 0, color: 'var(--ae-texto-tenue)' }}>
                    Ya conversan
                  </Typography>
                )}
              </ListItemButton>
            ))}
          </List>
        )}
      </DialogContent>
    </Dialog>
  );
}

