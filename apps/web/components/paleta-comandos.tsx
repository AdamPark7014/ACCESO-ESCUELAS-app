'use client';

/**
 * La paleta de comandos: Ctrl+K (⌘K en Mac) o «/» desde cualquier pantalla.
 *
 * Con veintidós destinos repartidos en tres grupos, el menú lateral ya no se
 * recorre de un vistazo, y recepción —que trabaja con el teclado porque tiene
 * las manos en el lector de credenciales— pierde segundos en cada cambio de
 * pantalla. La paleta busca por nombre y por sinónimo («faltas» encuentra
 * Inasistencia, «calificaciones» encuentra Boletas), sin acentos y sin
 * mayúsculas.
 *
 * No inventa destinos: lee la misma lista filtrada por permisos que pinta el
 * menú (`destinos.tsx`). Si un rol no ve una pantalla en el menú, tampoco la
 * encuentra aquí.
 *
 * Accesibilidad: es un `combobox` con su `listbox`. El foco se queda en el
 * campo de búsqueda y la opción activa se anuncia con
 * `aria-activedescendant`, que es el patrón de la APG para este caso.
 */

import * as React from 'react';
import {
  Box,
  Dialog,
  InputBase,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Stack,
  Typography,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/SearchOutlined';
import HistoryIcon from '@mui/icons-material/HistoryOutlined';
import { useRouter } from 'next/navigation';

import { GRUPOS, TITULO_GRUPO, puntuar, type Destino } from './destinos';

/** Algo que la paleta puede hacer además de navegar. */
export interface AccionPaleta {
  id: string;
  etiqueta: string;
  descripcion?: string;
  icono: React.ReactNode;
  palabras?: string;
  /** Navegar o ejecutar. Si trae `href`, navega. */
  href?: string;
  ejecutar?: () => void;
}

interface Opcion {
  id: string;
  etiqueta: string;
  descripcion?: string;
  icono: React.ReactNode;
  seccion: string;
  href?: string;
  ejecutar?: () => void;
}

const LLAVE_RECIENTES = 'ae.paleta.recientes';
const MAX_RECIENTES = 4;

function leerRecientes(): string[] {
  try {
    const crudo = localStorage.getItem(LLAVE_RECIENTES);
    const lista = crudo ? (JSON.parse(crudo) as unknown) : [];
    return Array.isArray(lista) ? lista.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function guardarReciente(href: string) {
  try {
    const lista = [href, ...leerRecientes().filter((h) => h !== href)].slice(0, MAX_RECIENTES);
    localStorage.setItem(LLAVE_RECIENTES, JSON.stringify(lista));
  } catch {
    // Navegación privada o almacenamiento bloqueado: los recientes son una
    // comodidad, no una función.
  }
}

/** ¿El usuario está escribiendo en un campo? Entonces «/» es una barra, no un atajo. */
function escribiendo(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

/**
 * Engancha Ctrl+K / ⌘K y «/» al documento. Devuelve el estado de apertura
 * para que el chasis pinte la paleta y el botón que la abre.
 */
export function useAtajoPaleta() {
  const [abierta, setAbierta] = React.useState(false);

  React.useEffect(() => {
    function alTeclear(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setAbierta((v) => !v);
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !escribiendo(e.target)) {
        // Si hay un diálogo abierto (una confirmación, por ejemplo), no se
        // le roba el teclado.
        if (document.querySelector('[role="dialog"]')) return;
        e.preventDefault();
        setAbierta(true);
      }
    }
    document.addEventListener('keydown', alTeclear);
    return () => document.removeEventListener('keydown', alTeclear);
  }, []);

  return { abierta, abrir: () => setAbierta(true), cerrar: () => setAbierta(false) };
}

/** «Ctrl K» o «⌘ K», según la máquina. Se calcula en el cliente. */
export function useTeclaAtajo(): string {
  const [tecla, setTecla] = React.useState('Ctrl K');
  React.useEffect(() => {
    if (typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)) {
      setTecla('⌘ K');
    }
  }, []);
  return tecla;
}

export function PaletaComandos({
  abierta,
  onCerrar,
  destinos,
  acciones = [],
}: {
  abierta: boolean;
  onCerrar: () => void;
  destinos: Destino[];
  acciones?: AccionPaleta[];
}) {
  const router = useRouter();
  const [consulta, setConsulta] = React.useState('');
  const [activa, setActiva] = React.useState(0);
  const [recientes, setRecientes] = React.useState<string[]>([]);
  const idBase = React.useId();
  const idLista = `${idBase}-lista`;
  const listaRef = React.useRef<HTMLUListElement>(null);

  React.useEffect(() => {
    if (abierta) {
      setConsulta('');
      setActiva(0);
      setRecientes(leerRecientes());
    }
  }, [abierta]);

  const opciones = React.useMemo<Opcion[]>(() => {
    const deDestino = (d: Destino, seccion: string): Opcion => ({
      id: `d:${d.href}`,
      etiqueta: d.etiqueta,
      icono: d.icono,
      seccion,
      href: d.href,
    });
    const deAccion = (a: AccionPaleta): Opcion => ({
      id: `a:${a.id}`,
      etiqueta: a.etiqueta,
      descripcion: a.descripcion,
      icono: a.icono,
      seccion: 'Acciones',
      href: a.href,
      ejecutar: a.ejecutar,
    });

    if (!consulta.trim()) {
      const l: Opcion[] = [];
      const porHref = new Map(destinos.map((d) => [d.href, d]));
      for (const h of recientes) {
        const d = porHref.get(h);
        if (d) l.push({ ...deDestino(d, 'Recientes'), id: `r:${d.href}` });
      }
      for (const g of GRUPOS) {
        for (const d of destinos.filter((x) => x.grupo === g)) l.push(deDestino(d, TITULO_GRUPO[g]));
      }
      for (const a of acciones) l.push(deAccion(a));
      return l;
    }

    const puntuadas: Array<[number, Opcion]> = [];
    for (const d of destinos) {
      const p = puntuar(d, consulta);
      if (p > 0) puntuadas.push([p, deDestino(d, 'Ir a')]);
    }
    for (const a of acciones) {
      const p = puntuar({ etiqueta: a.etiqueta, palabras: `${a.palabras ?? ''} ${a.descripcion ?? ''}`, href: '' }, consulta);
      if (p > 0) puntuadas.push([p - 1, deAccion(a)]);
    }
    return puntuadas.sort((x, y) => y[0] - x[0]).map(([, o]) => o);
  }, [consulta, destinos, acciones, recientes]);

  React.useEffect(() => {
    setActiva((i) => Math.min(i, Math.max(opciones.length - 1, 0)));
  }, [opciones.length]);

  // Que la opción activa no se quede fuera de la vista al bajar con flechas.
  React.useEffect(() => {
    const el = listaRef.current?.querySelector<HTMLElement>(`[data-indice="${activa}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activa]);

  function elegir(o: Opcion | undefined) {
    if (!o) return;
    onCerrar();
    if (o.href) {
      if (o.id.startsWith('d:') || o.id.startsWith('r:')) guardarReciente(o.href);
      router.push(o.href);
    } else {
      o.ejecutar?.();
    }
  }

  function alTeclear(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiva((i) => (opciones.length ? (i + 1) % opciones.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiva((i) => (opciones.length ? (i - 1 + opciones.length) % opciones.length : 0));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiva(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiva(Math.max(opciones.length - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      elegir(opciones[activa]);
    }
  }

  let seccionPrevia = '';

  return (
    <Dialog
      open={abierta}
      onClose={onCerrar}
      maxWidth="sm"
      aria-label="Buscar una pantalla o una acción"
      // Arriba, no centrada: así la lista crece hacia abajo sin que el
      // campo de búsqueda salte al escribir.
      sx={{ '& .MuiDialog-container': { alignItems: 'flex-start' } }}
      PaperProps={{
        sx: {
          mt: { xs: 2, sm: '12vh' },
          mx: { xs: 1.5, sm: 4 },
          width: { xs: 'calc(100% - 24px)', sm: '100%' },
          borderRadius: 'var(--ae-radio-lg)',
          boxShadow: 'var(--ae-sombra-lg)',
          overflow: 'hidden',
        },
      }}
    >
      <Stack
        direction="row"
        spacing={1.5}
        alignItems="center"
        sx={{ px: 2, py: 1.25, borderBottom: '1px solid var(--ae-borde)' }}
      >
        <SearchIcon sx={{ color: 'var(--ae-texto-tenue)' }} aria-hidden />
        <InputBase
          autoFocus
          fullWidth
          placeholder="Buscar pantalla o acción… (faltas, pagos, puertas)"
          value={consulta}
          onChange={(e) => {
            setConsulta(e.target.value);
            setActiva(0);
          }}
          onKeyDown={alTeclear}
          inputProps={{
            role: 'combobox',
            'aria-expanded': true,
            'aria-controls': idLista,
            'aria-autocomplete': 'list',
            'aria-activedescendant': opciones[activa] ? `${idBase}-${activa}` : undefined,
            'aria-label': 'Buscar una pantalla o una acción',
            autoComplete: 'off',
            spellCheck: false,
          }}
          sx={{ fontSize: 'var(--ae-texto-base)', minHeight: 'var(--ae-tactil-min)' }}
        />
        <Box
          component="kbd"
          sx={{
            display: { xs: 'none', sm: 'inline-flex' },
            px: 0.75,
            py: 0.25,
            fontSize: 'var(--ae-texto-2xs)',
            fontFamily: 'var(--ae-fuente-mono)',
            color: 'var(--ae-texto-suave)',
            border: '1px solid var(--ae-borde-fuerte)',
            borderRadius: 'var(--ae-radio-sm)',
          }}
        >
          Esc
        </Box>
      </Stack>

      <Box className="ae-scroll-fino" sx={{ maxHeight: { xs: '65dvh', sm: '52vh' }, overflowY: 'auto' }}>
        {opciones.length === 0 ? (
          <Box sx={{ px: 3, py: 5, textAlign: 'center' }} role="status">
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              Nada coincide con «{consulta.trim()}»
            </Typography>
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
              Prueba con otra palabra. Solo aparecen las pantallas que tu rol puede abrir.
            </Typography>
          </Box>
        ) : (
          <List id={idLista} role="listbox" ref={listaRef} aria-label="Resultados" sx={{ py: 0.5, px: 0.75 }}>
            {opciones.map((o, i) => {
              const cabecera = o.seccion !== seccionPrevia ? o.seccion : null;
              seccionPrevia = o.seccion;
              return (
                <React.Fragment key={o.id}>
                  {cabecera && (
                    <ListSubheader
                      role="presentation"
                      disableSticky
                      sx={{
                        bgcolor: 'transparent',
                        color: 'var(--ae-texto-tenue)',
                        fontSize: 'var(--ae-texto-2xs)',
                        fontWeight: 700,
                        letterSpacing: 'var(--ae-tracking-ancho)',
                        textTransform: 'uppercase',
                        lineHeight: 2.6,
                        px: 1.25,
                      }}
                    >
                      {cabecera}
                    </ListSubheader>
                  )}
                  <ListItemButton
                    id={`${idBase}-${i}`}
                    data-indice={i}
                    role="option"
                    aria-selected={i === activa}
                    selected={i === activa}
                    tabIndex={-1}
                    onMouseMove={() => i !== activa && setActiva(i)}
                    onClick={() => elegir(o)}
                    sx={{
                      borderRadius: 'var(--ae-radio-md)',
                      '&.Mui-selected, &.Mui-selected:hover': { bgcolor: 'var(--ae-primario-fondo)' },
                    }}
                  >
                    <ListItemIcon sx={{ minWidth: 38, color: i === activa ? 'var(--ae-primario-texto)' : 'var(--ae-texto-suave)' }}>
                      {o.seccion === 'Recientes' ? <HistoryIcon /> : o.icono}
                    </ListItemIcon>
                    <ListItemText
                      primary={o.etiqueta}
                      secondary={o.descripcion}
                      primaryTypographyProps={{ fontSize: 'var(--ae-texto-sm)', fontWeight: 600 }}
                      secondaryTypographyProps={{ fontSize: 'var(--ae-texto-xs)' }}
                    />
                    {i === activa && (
                      <Typography
                        aria-hidden
                        variant="caption"
                        sx={{ color: 'var(--ae-texto-tenue)', display: { xs: 'none', sm: 'block' } }}
                      >
                        Entrar ↵
                      </Typography>
                    )}
                  </ListItemButton>
                </React.Fragment>
              );
            })}
          </List>
        )}
      </Box>

      <Stack
        direction="row"
        spacing={2}
        sx={{
          display: { xs: 'none', sm: 'flex' },
          px: 2,
          py: 1,
          borderTop: '1px solid var(--ae-borde)',
          bgcolor: 'var(--ae-superficie-hundida)',
          color: 'var(--ae-texto-suave)',
          fontSize: 'var(--ae-texto-2xs)',
        }}
        aria-hidden
      >
        <span>↑ ↓ para moverte</span>
        <span>↵ para abrir</span>
        <span>Esc para cerrar</span>
      </Stack>
    </Dialog>
  );
}
