'use client';

/**
 * La lanzadera de módulos del teléfono: la hoja a pantalla completa que abre «Más».
 *
 * Es la biblioteca de aplicaciones de iOS aplicada al menú: todos los módulos del
 * rol, con su color, repartidos por sección y con un buscador arriba. No es el
 * menú de escritorio metido en un cajón (el defecto de antes: veinte renglones
 * grises detrás de una hamburguesa). Lo que se abre a diario ya está en la barra
 * inferior, a un toque (`destacadosDe`, en `@escuela/dominio`); aquí vive lo
 * ocasional y el buscador, que usa los mismos destinos y el mismo `puntuar` que
 * la paleta Ctrl+K.
 *
 * Reglas del teléfono que cumple (capataz, «menú móvil»): hoja a todo el ancho,
 * fichas de 64 px, letra de 14 px (el cuerpo de la escala), botón de cerrar de
 * 48 px, el fondo no se desplaza, Esc y el toque en una ficha la cierran. Solo
 * existe en el DOM mientras está abierta (Dialog sin `keepMounted`): una lista
 * de veinte enlaces escondidos no es navegación, es peso.
 */

import * as React from 'react';
import { Box, Dialog, IconButton, InputBase, Slide, Typography } from '@mui/material';
import type { TransitionProps } from '@mui/material/transitions';
import CloseIcon from '@mui/icons-material/CloseRounded';
import SearchIcon from '@mui/icons-material/SearchOutlined';
import Link from 'next/link';
import { colorDeModulo } from '@escuela/diseno';

import { IconoModulo } from './ui';
import { hrefActivo } from '../lib/ruta-activa';
import { puntuar, type Destino } from './destinos';
import type { AccionPaleta } from './paleta-comandos';
import { seccionesDeLanzadera } from '../lib/lanzadera';

const SubeDesdeAbajo = React.forwardRef(function SubeDesdeAbajo(
  props: TransitionProps & { children: React.ReactElement<unknown> },
  ref: React.Ref<unknown>,
) {
  return <Slide direction="up" ref={ref} {...props} />;
});

const ESTILO_ROTULO = {
  m: 0,
  px: 0.5,
  fontSize: 'var(--ae-texto-2xs)',
  fontWeight: 700,
  letterSpacing: 'var(--ae-tracking-ancho)',
  textTransform: 'uppercase',
  color: 'var(--ae-texto-suave)',
  lineHeight: 2,
} as const;

/** Una ficha: el icono de su color, su nombre completo (hasta dos renglones) y, si hay, sus pendientes. */
function Ficha({
  destino,
  activo,
  cuenta,
  onNavegar,
}: {
  destino: Destino;
  activo: boolean;
  cuenta: number;
  onNavegar: () => void;
}) {
  const color = colorDeModulo(destino.modulo, 'claro');
  return (
    <Box
      component={Link}
      href={destino.href}
      onClick={onNavegar}
      aria-current={activo ? 'page' : undefined}
      data-modulo={destino.modulo}
      sx={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        gap: 1.25,
        minWidth: 0,
        minHeight: 64,
        px: 1.25,
        py: 1,
        borderRadius: 'var(--ae-radio-md)',
        textDecoration: 'none',
        color: 'var(--ae-texto)',
        // El color del módulo teñido sobre el papel: cada ficha se reconoce antes de leerla.
        bgcolor: `color-mix(in srgb, ${color} ${activo ? 14 : 7}%, var(--ae-superficie))`,
        border: `1px solid color-mix(in srgb, ${color} ${activo ? 70 : 24}%, var(--ae-superficie))`,
        boxShadow: activo ? `inset 0 0 0 1px ${color}` : 'none',
        WebkitTapHighlightColor: 'transparent',
        '&:active': { bgcolor: `color-mix(in srgb, ${color} 18%, var(--ae-superficie))` },
        '&:focus-visible': { outline: '2px solid var(--ae-primario-texto)', outlineOffset: 2 },
      }}
    >
      <IconoModulo modulo={destino.modulo} sobre="claro" tamano={36}>
        {destino.icono}
      </IconoModulo>
      <Typography
        component="span"
        sx={{
          flex: 1,
          minWidth: 0,
          fontSize: 'var(--ae-texto-sm)',
          fontWeight: 600,
          lineHeight: 1.25,
          // Solo parte una palabra si no cabe entera en su renglón (a 360 px «Colegiaturas» roza el borde).
          overflowWrap: 'break-word',
          hyphens: 'manual',
        }}
      >
        {destino.etiqueta}
      </Typography>
      {cuenta > 0 && (
        <Box
          component="span"
          aria-label={`${cuenta} pendientes`}
          className="ae-cifras"
          sx={{
            flexShrink: 0,
            minWidth: 22,
            height: 22,
            px: 0.75,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 'var(--ae-radio-pill)',
            bgcolor: 'var(--ae-tiza)',
            color: 'var(--ae-tiza-texto)',
            fontSize: 'var(--ae-texto-2xs)',
            fontWeight: 700,
          }}
        >
          {cuenta > 99 ? '99+' : cuenta}
        </Box>
      )}
    </Box>
  );
}

export function Lanzadera({
  abierta,
  onCerrar,
  destinos,
  acciones,
  insignias,
  ruta,
}: {
  abierta: boolean;
  onCerrar: () => void;
  destinos: readonly Destino[];
  /** Lo mismo que la paleta: Mi cuenta, cambiar la contraseña, cerrar sesión… Solo salen al buscar. */
  acciones: readonly AccionPaleta[];
  insignias?: Record<string, number>;
  ruta: string;
}) {
  const [consulta, setConsulta] = React.useState('');
  const idBase = React.useId();

  // Cada apertura empieza limpia, y navegar (por la ficha, la paleta o el botón atrás) la cierra.
  React.useEffect(() => {
    if (abierta) setConsulta('');
  }, [abierta]);
  const rutaPrevia = React.useRef(ruta);
  React.useEffect(() => {
    if (rutaPrevia.current !== ruta && abierta) onCerrar();
    rutaPrevia.current = ruta;
  }, [ruta, abierta, onCerrar]);

  const secciones = React.useMemo(() => seccionesDeLanzadera(destinos, consulta), [destinos, consulta]);
  // Una sola ficha encendida: la más específica (`/mi-aula/calificaciones` apaga a `/mi-aula`).
  const encendida = hrefActivo(destinos.map((d) => d.href), ruta);
  const accionesCoincidentes = React.useMemo(() => {
    if (!consulta.trim()) return [];
    return acciones.filter(
      (a) => puntuar({ etiqueta: a.etiqueta, palabras: `${a.palabras ?? ''} ${a.descripcion ?? ''}`, href: '' }, consulta) > 0,
    );
  }, [acciones, consulta]);
  const buscando = consulta.trim().length > 0;
  const hayResultados = secciones.length > 0 || accionesCoincidentes.length > 0;

  return (
    <Dialog
      fullScreen
      open={abierta}
      onClose={onCerrar}
      aria-label="Todos los módulos"
      slots={{ transition: SubeDesdeAbajo }}
      PaperProps={{ sx: { bgcolor: 'var(--ae-fondo)', backgroundImage: 'none' } }}
    >
      {/* Arriba el buscador y el cierre, fijos: la lista se desplaza por debajo. */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: 2,
          pt: 'max(12px, env(safe-area-inset-top))',
          pb: 1.5,
          borderBottom: '1px solid var(--ae-borde)',
          bgcolor: 'var(--ae-superficie)',
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            flex: 1,
            minWidth: 0,
            height: 48,
            px: 1.5,
            borderRadius: 'var(--ae-radio-md)',
            border: '1px solid var(--ae-borde-control)',
            bgcolor: 'var(--ae-superficie-hundida)',
            '&:focus-within': { outline: '2px solid var(--ae-primario-texto)', outlineOffset: 1 },
          }}
        >
          <SearchIcon aria-hidden sx={{ color: 'var(--ae-texto-suave)' }} />
          <InputBase
            fullWidth
            value={consulta}
            onChange={(e) => setConsulta(e.target.value)}
            placeholder="Buscar un módulo…"
            inputProps={{
              'aria-label': 'Buscar un módulo o una acción',
              'aria-controls': `${idBase}-lista`,
              role: 'searchbox',
              enterKeyHint: 'search',
              autoComplete: 'off',
              spellCheck: false,
              // 16 px: con menos, el iPhone hace zoom al enfocar.
              style: { fontSize: 'var(--ae-texto-base)', height: 46, padding: 0 },
            }}
          />
        </Box>
        <IconButton onClick={onCerrar} aria-label="Cerrar" sx={{ width: 48, height: 48, flexShrink: 0 }}>
          <CloseIcon />
        </IconButton>
      </Box>

      <Box
        component="nav"
        aria-label="Todos los módulos"
        id={`${idBase}-lista`}
        sx={{
          flex: 1,
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          px: 2,
          pt: 1,
          pb: 'max(24px, env(safe-area-inset-bottom))',
        }}
      >
        {!hayResultados && (
          <Box role="status" sx={{ px: 1, py: 6, textAlign: 'center' }}>
            <Typography sx={{ fontWeight: 600 }}>Nada coincide con «{consulta.trim()}»</Typography>
            <Typography sx={{ color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)' }}>
              Solo salen los módulos que tu rol puede abrir.
            </Typography>
          </Box>
        )}

        {secciones.map((seccion) => (
          <Box key={seccion.titulo ?? 'resultados'} component="section" sx={{ mt: 1.5 }}>
            {seccion.titulo && (
              <Typography component="h2" sx={{ ...ESTILO_ROTULO, mb: 0.5 }}>
                {seccion.titulo}
              </Typography>
            )}
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1 }}>
              {seccion.fichas.map((d) => (
                <Ficha
                  key={d.href}
                  destino={d}
                  activo={d.href === encendida}
                  cuenta={d.insignia ? (insignias?.[d.href] ?? 0) : 0}
                  onNavegar={onCerrar}
                />
              ))}
            </Box>
          </Box>
        ))}

        {buscando && accionesCoincidentes.length > 0 && (
          <Box component="section" sx={{ mt: 2 }}>
            <Typography component="h2" sx={{ ...ESTILO_ROTULO, mb: 0.5 }}>
              Acciones
            </Typography>
            <Box sx={{ display: 'grid', gap: 1 }}>
              {accionesCoincidentes.map((a) => {
                const contenido = (
                  <>
                    <Box component="span" aria-hidden sx={{ display: 'inline-flex', color: 'var(--ae-primario-texto)' }}>
                      {a.icono}
                    </Box>
                    <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
                      <Box component="span" sx={{ display: 'block', fontWeight: 600, fontSize: 'var(--ae-texto-sm)' }}>
                        {a.etiqueta}
                      </Box>
                      {a.descripcion && (
                        <Box component="span" sx={{ display: 'block', color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-xs)' }}>
                          {a.descripcion}
                        </Box>
                      )}
                    </Box>
                  </>
                );
                const estilo = {
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.5,
                  minHeight: 56,
                  px: 1.5,
                  py: 1,
                  border: '1px solid var(--ae-borde)',
                  borderRadius: 'var(--ae-radio-md)',
                  bgcolor: 'var(--ae-superficie)',
                  color: 'var(--ae-texto)',
                  textDecoration: 'none',
                  font: 'inherit',
                  textAlign: 'left',
                  width: '100%',
                  cursor: 'pointer',
                } as const;
                return a.href ? (
                  <Box key={a.id} component={Link} href={a.href} onClick={onCerrar} sx={estilo}>
                    {contenido}
                  </Box>
                ) : (
                  <Box
                    key={a.id}
                    component="button"
                    type="button"
                    onClick={() => {
                      onCerrar();
                      a.ejecutar?.();
                    }}
                    sx={estilo}
                  >
                    {contenido}
                  </Box>
                );
              })}
            </Box>
          </Box>
        )}
      </Box>
    </Dialog>
  );
}
