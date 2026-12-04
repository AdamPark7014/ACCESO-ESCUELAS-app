'use client';

import * as React from 'react';
import {
  AppBar,
  Badge,
  Box,
  BottomNavigation,
  BottomNavigationAction,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Menu,
  MenuItem,
  Stack,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import EventBusyIcon from '@mui/icons-material/EventBusyOutlined';
import NotificationsIcon from '@mui/icons-material/NotificationsNoneOutlined';
import MenuIcon from '@mui/icons-material/Menu';
import MoreIcon from '@mui/icons-material/MoreHorizOutlined';
import LogoutIcon from '@mui/icons-material/LogoutOutlined';
import TuneIcon from '@mui/icons-material/TuneOutlined';
import AccountIcon from '@mui/icons-material/AccountCircleOutlined';
import SearchIcon from '@mui/icons-material/SearchOutlined';
import LockResetIcon from '@mui/icons-material/LockResetOutlined';
import TextIncreaseIcon from '@mui/icons-material/FormatSizeOutlined';

import { api, sesion } from '../lib/api';
import { useUsuario } from './sesion-guard';
import { useAlertasAbiertas } from './alertas-abiertas';
import { Marca } from './marca';
import { Iniciales, inicialesDe, usePermisos, useDensidad, rolLegible } from './ui';
import type { Densidad } from './tema';
import { DESTINOS, GRUPOS, TITULO_GRUPO, estaActivo, type Destino } from './destinos';
import { PaletaComandos, useAtajoPaleta, useTeclaAtajo, type AccionPaleta } from './paleta-comandos';

/** Los botones de la cabecera del teléfono, todos del mismo tamaño táctil (44 px, HIG). */
const BOTON_CABECERA = { width: 44, height: 44 } as const;

// Compatibilidad: quien importaba estas piezas desde aquí las sigue encontrando.
export { DESTINOS, estaActivo, type Destino };

/* ══════════════════════════════════════════════════════════════════════════
   EL MENÚ

   Antes: catorce `<Button color="inherit">` en una fila de una AppBar. En un
   portátil se desbordaban a dos líneas; en 375 px la barra de 56 px escupía
   los botones fuera de la pantalla. Y no había ninguna marca de dónde estabas:
   un director con doce destinos idénticos no sabe en cuál está.

   Ahora: una sola lista de destinos, agrupada, filtrada por capacidades reales
   (ver `ui/permisos.ts`), y pintada de tres formas según el ancho. Los enlaces
   son los mismos que había, salvo `/caseta`, que la crea otro agente.
   ══════════════════════════════════════════════════════════════════════════ */


/* ══════════════════════════════════════════════════════════════════════════
   Insignia de avisos del tutor
   ══════════════════════════════════════════════════════════════════════════ */

function useAvisosSinLeer(activo: boolean, tenantId: string | null | undefined) {
  const [sinLeer, setSinLeer] = React.useState(0);
  const ruta = usePathname();

  React.useEffect(() => {
    if (!activo || !tenantId) return;
    let vivo = true;
    api.familia
      .notificaciones(tenantId)
      .then((lista) => {
        if (vivo) setSinLeer(lista.filter((n: { leidaEn?: string | null }) => !n.leidaEn).length);
      })
      // Un fallo aquí no puede tumbar el chasis: la insignia es un adorno
      // informativo y sin ella el panel sigue siendo usable.
      .catch(() => setSinLeer(0));
    return () => {
      vivo = false;
    };
    // Se recuenta al navegar: el tutor entra a /familia/avisos, marca leído
    // y vuelve; si no, la insignia se quedaría mintiendo.
  }, [activo, tenantId, ruta]);

  return sinLeer;
}

/* ══════════════════════════════════════════════════════════════════════════
   Piezas
   ══════════════════════════════════════════════════════════════════════════ */

function EnlacesDelMenu({
  destinos,
  ruta,
  onNavegar,
  avisos,
  esTutor,
  insignias,
}: {
  destinos: Destino[];
  ruta: string;
  onNavegar?: () => void;
  avisos: number;
  esTutor: boolean;
  insignias?: Record<string, number>;
}) {
  const grupos = GRUPOS;

  return (
    // `div` y no `ul`: los destinos son enlaces (`<a>`) y un `<ul>` solo admite
    // `<li>` (axe list). La navegación ya tiene su landmark `<nav>`.
    <List component="div" sx={{ px: 1, py: 0 }}>
      {grupos.map((grupo) => {
        const delGrupo = destinos.filter((d) => d.grupo === grupo);
        if (delGrupo.length === 0) return null;
        return (
          <React.Fragment key={grupo}>
            <ListSubheader
              component="div"
              disableSticky
              sx={{
                bgcolor: 'transparent',
                color: 'var(--ae-texto-tenue)',
                fontSize: 'var(--ae-texto-2xs)',
                fontWeight: 700,
                letterSpacing: 'var(--ae-tracking-ancho)',
                textTransform: 'uppercase',
                lineHeight: 2.4,
              }}
            >
              {TITULO_GRUPO[grupo]}
            </ListSubheader>
            {delGrupo.map((d) => {
              const activo = estaActivo(d.href, ruta);
              const cuenta = d.insignia ? (insignias?.[d.href] ?? 0) : 0;
              return (
                <ListItemButton
                  key={d.href}
                  component={Link}
                  href={d.href}
                  onClick={onNavegar}
                  selected={activo}
                  // Lo que faltaba: decir dónde estás. Sin esto, con doce
                  // destinos idénticos, el director navega a ciegas.
                  aria-current={activo ? 'page' : undefined}
                  sx={{
                    mb: 0.25,
                    // Al tacto, 8 px entre destinos: si no, el dedo toca el de al lado.
                    '@media (pointer: coarse)': { mb: 1 },
                    // Renglones de 48 px: la meta del menú en el teléfono.
                    minHeight: 48,
                    color: activo ? 'var(--ae-primario-texto)' : 'var(--ae-texto-suave)',
                    '&.Mui-selected': {
                      bgcolor: 'var(--ae-primario-fondo)',
                      '&:hover': { bgcolor: 'var(--ae-primario-fondo)' },
                    },
                  }}
                >
                  <ListItemIcon sx={{ minWidth: 38, color: 'inherit' }}>{d.icono}</ListItemIcon>
                  <ListItemText
                    primary={d.etiqueta}
                    primaryTypographyProps={{ fontWeight: activo ? 700 : 500, fontSize: 'var(--ae-texto-sm)' }}
                  />
                  {cuenta > 0 && (
                    <Box
                      component="span"
                      aria-label={`${cuenta} pendientes`}
                      sx={{
                        minWidth: 22,
                        height: 22,
                        px: 0.75,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: 'var(--ae-radio-pill)',
                        bgcolor: 'var(--ae-peligro)',
                        color: 'var(--ae-texto-invertido)',
                        fontSize: 'var(--ae-texto-2xs)',
                        fontWeight: 700,
                      }}
                      className="ae-cifras"
                    >
                      {cuenta > 99 ? '99+' : cuenta}
                    </Box>
                  )}
                </ListItemButton>
              );
            })}
          </React.Fragment>
        );
      })}

      {esTutor && (
        <>
          <ListSubheader
            component="div"
            disableSticky
            sx={{
              bgcolor: 'transparent',
              color: 'var(--ae-texto-tenue)',
              fontSize: 'var(--ae-texto-2xs)',
              fontWeight: 700,
              letterSpacing: 'var(--ae-tracking-ancho)',
              textTransform: 'uppercase',
              lineHeight: 2.4,
            }}
          >
            Avisos
          </ListSubheader>
          <ListItemButton
            component={Link}
            href="/familia/avisos"
            onClick={onNavegar}
            selected={estaActivo('/familia/avisos', ruta)}
            aria-current={estaActivo('/familia/avisos', ruta) ? 'page' : undefined}
            sx={{ mb: 0.25, minHeight: 48, '@media (pointer: coarse)': { mb: 1 } }}
          >
            <ListItemIcon sx={{ minWidth: 38, color: 'inherit' }}>
              <Badge badgeContent={avisos} color="error" max={99}>
                <NotificationsIcon />
              </Badge>
            </ListItemIcon>
            <ListItemText
              primary="Mis avisos"
              secondary={avisos > 0 ? `${avisos} sin leer` : undefined}
              primaryTypographyProps={{ fontSize: 'var(--ae-texto-sm)' }}
            />
          </ListItemButton>
          <ListItemButton
            component={Link}
            href="/familia/justificantes"
            onClick={onNavegar}
            selected={estaActivo('/familia/justificantes', ruta)}
            aria-current={estaActivo('/familia/justificantes', ruta) ? 'page' : undefined}
            sx={{ mb: 0.25, minHeight: 48, '@media (pointer: coarse)': { mb: 1 } }}
          >
            <ListItemIcon sx={{ minWidth: 38, color: 'inherit' }}>
              <EventBusyIcon />
            </ListItemIcon>
            <ListItemText
              primary="Avisar ausencia"
              secondary="Justificar falta de un hijo"
              primaryTypographyProps={{ fontSize: 'var(--ae-texto-sm)' }}
            />
          </ListItemButton>
        </>
      )}
    </List>
  );
}

function MenuDeCuenta({ compacto = false }: { compacto?: boolean }) {
  const usuario = useUsuario();
  const { densidad, cambiar } = useDensidad();
  const ruta = usePathname() ?? '/';
  const [ancla, setAncla] = React.useState<HTMLElement | null>(null);
  const nombre = usuario?.nombre?.trim() || usuario?.email || 'Usuario';
  const abierto = Boolean(ancla);
  // El chasis monta este menú dos veces —una en el pie del menú lateral y otra
  // en la barra del móvil—, y aunque nunca se ven a la vez, dos `id` iguales en
  // el documento romperían `aria-controls`. `useId` da uno distinto a cada uno.
  const idBase = React.useId();
  const idBoton = `${idBase}-boton`;
  const idMenu = `${idBase}-menu`;

  function salir() {
    sesion.cerrar();
    window.location.href = '/';
  }

  const DENSIDADES: Array<{ v: Densidad; etiqueta: string; ayuda: string }> = [
    { v: 'comoda', etiqueta: 'Cómoda', ayuda: 'Caseta: se lee de pie, de lejos' },
    { v: 'media', etiqueta: 'Media', ayuda: 'Escritorio: más datos por pantalla' },
    { v: 'tactil', etiqueta: 'Táctil', ayuda: 'Móvil: objetivos de 44 px' },
  ];

  return (
    <>
      <Tooltip title="Tu cuenta">
        <IconButton
          id={idBoton}
          onClick={(e) => setAncla(e.currentTarget)}
          aria-label={`${inicialesDe(nombre)}, cuenta de ${nombre}`}
          aria-haspopup="menu"
          // Faltaban las dos: sin `aria-expanded` el lector no dice nunca si el
          // menú está abierto o cerrado —el botón del cajón de al lado sí lo
          // decía—, y sin `aria-controls` no hay forma de relacionarlos.
          aria-expanded={abierto}
          aria-controls={abierto ? idMenu : undefined}
          sx={compacto ? { ...BOTON_CABECERA, p: 0.5 } : { p: 0.5 }}
        >
          {/* Las iniciales son adorno: el nombre ya va en el aria-label del botón. */}
          <Box aria-hidden sx={{ display: 'flex' }}>
            <Iniciales nombre={nombre} tamano={compacto ? 32 : 28} />
          </Box>
        </IconButton>
      </Tooltip>

      <Menu
        id={idMenu}
        anchorEl={ancla}
        open={abierto}
        onClose={() => setAncla(null)}
        // El `role="menu"` salía sin nombre accesible: al abrirlo se anunciaba
        // «menú» a secas. Se apunta al botón, que ya dice de quién es la cuenta.
        MenuListProps={{ 'aria-labelledby': idBoton }}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        slotProps={{ paper: { sx: { minWidth: 260 } } }}
      >
        {/* `role="presentation"`: `role="menu"` solo admite hijos `menuitem*`,
            y esto es una ficha de identidad, no una opción. El nombre y el
            correo ya se anuncian en el `aria-label` del botón del avatar. */}
        <Box component="li" role="presentation" sx={{ px: 2, py: 1.5, listStyle: 'none' }}>
          <Typography sx={{ fontWeight: 700 }} noWrap>
            {nombre}
          </Typography>
          <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)', display: 'block' }} noWrap>
            {usuario?.email}
          </Typography>
          <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
            {rolLegible(usuario?.rol)}
          </Typography>
        </Box>
        <Divider />

        {/* «Mi cuenta» estaba escrita y no se podía encontrar: la pantalla
            existía en `/cuenta` y no colgaba de ningún menú, así que solo se
            llegaba tecleando la URL. Va aquí y no en el menú lateral porque
            cambiar la contraseña es una tarea de cuenta, y las tareas de
            cuenta se buscan bajo el avatar. */}
        <MenuItem
          component={Link}
          href="/cuenta"
          onClick={() => setAncla(null)}
          selected={estaActivo('/cuenta', ruta)}
          aria-current={estaActivo('/cuenta', ruta) ? 'page' : undefined}
        >
          <ListItemIcon>
            <AccountIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="Mi cuenta" secondary="Tus datos y tu contraseña" />
        </MenuItem>

        <Divider />

        <Box component="li" role="presentation" sx={{ px: 2, pt: 1.5, pb: 0.5, listStyle: 'none' }}>
          <Stack direction="row" spacing={0.75} alignItems="center">
            <TuneIcon fontSize="small" sx={{ color: 'var(--ae-texto-tenue)' }} />
            <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
              Tamaño de la interfaz
            </Typography>
          </Stack>
        </Box>
        {/* Un grupo de opciones excluyentes, no tres botones sueltos. Con el
            `role="menuitem"` de fábrica, `selected` es solo una clase CSS: MUI
            únicamente emite `aria-selected` cuando el papel es `option`, así
            que cuál está activa se comunicaba **solo por color**. Con
            `menuitemradio` + `aria-checked` el lector dice «Media, marcado». */}
        {DENSIDADES.map((d) => (
          <MenuItem
            key={d.v}
            role="menuitemradio"
            aria-checked={densidad === d.v}
            selected={densidad === d.v}
            onClick={() => cambiar(d.v)}
          >
            <ListItemText primary={d.etiqueta} secondary={d.ayuda} />
          </MenuItem>
        ))}

        <Divider />
        <MenuItem onClick={salir}>
          <ListItemIcon>
            <LogoutIcon fontSize="small" />
          </ListItemIcon>
          Cerrar sesión
        </MenuItem>
      </Menu>
    </>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   Chasis
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * Las pestañas de la barra inferior, con la etiqueta atada a un solo renglón.
 *
 * Tenía puesto `--ae-texto-2xs`, pero MUI vuelve a fijar el tamaño en el
 * estado seleccionado con una regla más específica
 * (`.MuiBottomNavigationAction-label.Mui-selected`), así que la pestaña activa
 * crecía a 14 px. Con eso «Mi familia» —la etiqueta más larga, y la del
 * portal, que es la pantalla que se abre en el teléfono— se partía en tres
 * renglones y **se salía 6 px por debajo de la barra**: medido a 375 px, la
 * anchura de la pestaña es 75 px y la etiqueta ocupaba 48 de alto contra los
 * 17 de las demás.
 *
 * Se fija el tamaño también en `Mui-selected` y se prohíbe el salto de línea.
 * Una etiqueta que no cabe se recorta, que es incómodo; una que desborda la
 * barra tapa el contenido y no se lee, que es peor.
 *
 * Va fuera del render por lo de siempre: un `sx={{…}}` en el JSX es un objeto
 * nuevo por repintado, y esto lo pintan las veinticuatro pantallas.
 */
const ESTILO_PESTANA = {
  minWidth: 0,
  px: 0.5,
  '& .MuiBottomNavigationAction-label': {
    fontSize: 'var(--ae-texto-2xs)',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    maxWidth: '100%',
  },
  '& .MuiBottomNavigationAction-label.Mui-selected': {
    fontSize: 'var(--ae-texto-2xs)',
  },
} as const;

/**
 * El botón que abre la paleta de comandos, con pinta de buscador. En
 * escritorio enseña el atajo; nadie descubre un Ctrl+K que no ve escrito.
 */
function BotonBuscar({ onAbrir }: { onAbrir: () => void }) {
  const tecla = useTeclaAtajo();
  return (
    <Box
      component="button"
      type="button"
      onClick={onAbrir}
      aria-keyshortcuts="Control+K Meta+K /"
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        width: '100%',
        minHeight: 36,
        '@media (pointer: coarse)': { minHeight: 44 },
        px: 1.5,
        border: '1px solid var(--ae-borde)',
        borderRadius: 'var(--ae-radio-md)',
        bgcolor: 'var(--ae-superficie-hundida)',
        color: 'var(--ae-texto-suave)',
        font: 'inherit',
        fontSize: 'var(--ae-texto-sm)',
        cursor: 'pointer',
        textAlign: 'left',
        transition: 'border-color var(--ae-dur-rapida) var(--ae-curva)',
        '&:hover': { borderColor: 'var(--ae-borde-fuerte)' },
      }}
    >
      <SearchIcon fontSize="small" aria-hidden />
      <Box component="span" sx={{ flex: 1 }}>
        Buscar pantalla…
      </Box>
      <Box
        component="kbd"
        aria-hidden
        sx={{
          px: 0.75,
          fontSize: 'var(--ae-texto-2xs)',
          fontFamily: 'var(--ae-fuente-mono)',
          border: '1px solid var(--ae-borde-fuerte)',
          borderRadius: 'var(--ae-radio-sm)',
          bgcolor: 'var(--ae-superficie)',
        }}
      >
        {tecla}
      </Box>
    </Box>
  );
}

export function Chasis({
  children,
  insignias,
}: {
  children: React.ReactNode;
  /**
   * Contadores por destino (`{ '/reglas': 3 }`). Solo se pintan en los
   * destinos que declaran `insignia: true` en `destinos.tsx`.
   */
  insignias?: Record<string, number>;
}) {
  const tema = useTheme();
  const usuario = useUsuario();
  const permisos = usePermisos();
  const ruta = usePathname() ?? '/';
  const [cajon, setCajon] = React.useState(false);

  // `noSsr` para que el primer render del cliente ya sepa el ancho. Sin él,
  // el móvil pinta un instante el menú lateral de escritorio y salta.
  const escritorio = useMediaQuery(tema.breakpoints.up('md'), { noSsr: true });
  const movil = useMediaQuery(tema.breakpoints.down('sm'), { noSsr: true });
  // Con el menú abierto, la página de atrás no se desplaza.
  // `overflow: hidden` no basta (el scroll por código y el de iOS lo atraviesan):
  // se fija el `<body>` en su lugar y al cerrar se devuelve a donde estaba.
  React.useEffect(() => {
    if (!cajon) return;
    const y = window.scrollY;
    const b = document.body.style;
    const antes = { position: b.position, top: b.top, width: b.width };
    b.position = 'fixed';
    b.top = `-${y}px`;
    b.width = '100%';
    return () => {
      b.position = antes.position;
      b.top = antes.top;
      b.width = antes.width;
      window.scrollTo(0, y);
    };
  }, [cajon]);

  const destinos = React.useMemo(() => DESTINOS.filter((d) => d.ve(permisos)), [permisos]);
  const avisos = useAvisosSinLeer(permisos.esTutor, usuario?.tenantId);
  // ADR-0011 — contador de alertas de puerta abiertas en «Reglas de acceso».
  const alertasAbiertas = useAlertasAbiertas(permisos.puedeVerReglas, usuario?.tenantId);
  const insigniasEfectivas = React.useMemo(
    () => ({ '/reglas': alertasAbiertas, ...insignias }),
    [alertasAbiertas, insignias],
  );
  const paleta = useAtajoPaleta();
  const { cambiar: cambiarDensidad } = useDensidad();

  const accionesPaleta = React.useMemo<AccionPaleta[]>(
    () => [
      { id: 'cuenta', etiqueta: 'Mi cuenta', descripcion: 'Tus datos, tu rol y tus preferencias', icono: <AccountIcon />, href: '/cuenta', palabras: 'perfil datos' },
      { id: 'contrasena', etiqueta: 'Cambiar mi contraseña', icono: <LockResetIcon />, href: '/cuenta#contrasena', palabras: 'password clave seguridad' },
      { id: 'd-comoda', etiqueta: 'Interfaz cómoda', descripcion: 'Letra grande, para la caseta', icono: <TextIncreaseIcon />, ejecutar: () => cambiarDensidad('comoda'), palabras: 'tamano grande letra densidad' },
      { id: 'd-media', etiqueta: 'Interfaz media', descripcion: 'Más datos por pantalla, para escritorio', icono: <TextIncreaseIcon />, ejecutar: () => cambiarDensidad('media'), palabras: 'tamano compacta densidad' },
      { id: 'd-tactil', etiqueta: 'Interfaz táctil', descripcion: 'Botones de 44 px, para el móvil', icono: <TextIncreaseIcon />, ejecutar: () => cambiarDensidad('tactil'), palabras: 'tamano movil dedo densidad' },
      {
        id: 'salir',
        etiqueta: 'Cerrar sesión',
        icono: <LogoutIcon />,
        palabras: 'salir logout',
        ejecutar: () => {
          sesion.cerrar();
          window.location.href = '/';
        },
      },
    ],
    [cambiarDensidad],
  );

  // La barra inferior lleva CUATRO destinos y un «Más». Cuatro cabe en 375 px
  // con etiqueta legible; cinco ya obliga a truncar palabras.
  const enBarra = React.useMemo(
    () => [...destinos].sort((a, b) => b.prioridad - a.prioridad).slice(0, 4),
    [destinos],
  );
  const activoEnBarra = enBarra.findIndex((d) => estaActivo(d.href, ruta));

  const contenidoMenu = (
    <Stack sx={{ height: '100%' }}>
      <Box sx={{ px: 2.5, pt: 2, pb: 1.5 }}>
        <Marca tamano={34} conNombre />
      </Box>
      <Box sx={{ px: 1.5, pb: 1.5 }}>
        <BotonBuscar
          onAbrir={() => {
            setCajon(false);
            paleta.abrir();
          }}
        />
      </Box>
      <Divider />
      {/* Sin scroll horizontal nunca: los textos largos se cortan con «…» en su renglón (Adam, 04-12). */}
      <Box className="ae-scroll-fino ae-scroll-discreto" sx={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', py: 1 }}>
        <EnlacesDelMenu
          destinos={destinos}
          ruta={ruta}
          onNavegar={() => setCajon(false)}
          avisos={avisos}
          esTutor={permisos.esTutor}
          insignias={insigniasEfectivas}
        />
      </Box>
      <Divider />
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ p: 1.5, minWidth: 0 }}>
        <MenuDeCuenta />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
            {usuario?.nombre?.trim() || usuario?.email}
          </Typography>
          <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }} noWrap>
            {rolLegible(usuario?.rol)}
          </Typography>
        </Box>
      </Stack>
    </Stack>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100dvh' }}>
      {/* ── Menú lateral permanente (≥ 900 px) ────────────────────────── */}
      {escritorio && (
        <Box
          component="nav"
          aria-label="Menú principal"
          sx={{ width: 'var(--ae-menu-ancho)', flexShrink: 0 }}
        >
          <Drawer
            variant="permanent"
            open
            PaperProps={{
              sx: {
                width: 'var(--ae-menu-ancho)',
                boxSizing: 'border-box',
                borderRight: '1px solid var(--ae-borde)',
              },
            }}
          >
            {contenidoMenu}
          </Drawer>
        </Box>
      )}

      {/* ── Cajón temporal (< 900 px) ─────────────────────────────────── */}
      {!escritorio && (
        <Drawer
          variant="temporary"
          open={cajon}
          onClose={() => setCajon(false)}
          ModalProps={{ keepMounted: true }}
          // En el teléfono, hoja a todo lo ancho (capataz: la cajita de 68 % se veía encimada).
          PaperProps={{ sx: { width: movil ? '100%' : 'var(--ae-menu-ancho)' } }}
        >
          {/* El `aria-label` estaba en el `<Drawer>`, y en la variante
              temporal MUI lo derrama sobre la raíz del Modal —un `div` sin
              papel—, así que el `<nav>` de dentro se quedaba sin nombre: por
              debajo de 900 px la aplicación tenía un punto de referencia de
              navegación anónimo. Va donde tiene que ir, igual que en la rama
              de escritorio. */}
          <Box component="nav" aria-label="Menú principal" sx={{ height: '100%' }}>
            {contenidoMenu}
          </Box>
        </Drawer>
      )}

      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        {/* ── Barra superior, solo cuando no hay menú lateral ─────────── */}
        {!escritorio && (
          <AppBar position="sticky" sx={{ zIndex: 'var(--ae-capa-cabecera)' }}>
            <Toolbar sx={{ gap: 1, minHeight: 'var(--ae-barra-alto)' }}>
              <IconButton
                edge="start"
                onClick={() => setCajon(true)}
                aria-label="Abrir el menú"
                aria-expanded={cajon}
                sx={BOTON_CABECERA}
              >
                <MenuIcon />
              </IconButton>
              <Box sx={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
                <Marca tamano={28} conNombre />
              </Box>
              <IconButton onClick={paleta.abrir} aria-label="Buscar pantalla o acción" sx={BOTON_CABECERA}>
                <SearchIcon />
              </IconButton>
              {permisos.esTutor && (
                <IconButton
                  component={Link}
                  href="/familia/avisos"
                  aria-label={avisos > 0 ? `Avisos, ${avisos} sin leer` : 'Avisos'}
                  sx={BOTON_CABECERA}
                >
                  <Badge badgeContent={avisos || undefined} color="error" max={99} aria-hidden>
                    <NotificationsIcon />
                  </Badge>
                </IconButton>
              )}
              <MenuDeCuenta compacto />
            </Toolbar>
          </AppBar>
        )}

        <Box
          component="main"
          id="contenido"
          tabIndex={-1}
          sx={{
            flex: 1,
            width: '100%',
            maxWidth: 1280,
            mx: 'auto',
            px: { xs: 2, sm: 3 },
            // `pt`/`pb` por separado y NO `py` + `pb`: en `sx`, la forma corta
            // gana a la larga aunque se escriba después, así que el hueco de
            // la barra inferior se perdía y la última fila de cualquier lista
            // quedaba tapada, sin forma de llegar a ella.
            pt: { xs: 2.5, sm: 4 },
            pb: movil ? 'calc(var(--ae-barra-inferior-alto) + 24px)' : { xs: 2.5, sm: 4 },
            minWidth: 0,
          }}
        >
          {children}
        </Box>
      </Box>

      {/* ── Barra inferior (< 600 px) ─────────────────────────────────── */}
      {movil && (
        <Box
          component="nav"
          aria-label="Destinos principales"
          sx={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            zIndex: 'var(--ae-capa-cabecera)',
            borderTop: '1px solid var(--ae-borde)',
            bgcolor: 'var(--ae-superficie)',
            // El iPhone come la franja del gesto de inicio.
            pb: 'env(safe-area-inset-bottom)',
          }}
        >
          <BottomNavigation
            value={activoEnBarra === -1 ? false : activoEnBarra}
            showLabels
            sx={{ height: 'var(--ae-barra-inferior-alto)', bgcolor: 'transparent', px: 1 }}
          >
            {enBarra.map((d) => (
              <BottomNavigationAction
                key={d.href}
                component={Link}
                href={d.href}
                // El rótulo se corta en pantallas angostas: el `title` lo deja leer entero.
                label={<span title={d.etiqueta}>{d.etiqueta}</span>}
                icon={d.icono}
                aria-current={estaActivo(d.href, ruta) ? 'page' : undefined}
                sx={ESTILO_PESTANA}
              />
            ))}
            <BottomNavigationAction
              label="Más"
              icon={
                <Badge
                  color="error"
                  variant="dot"
                  invisible={!permisos.esTutor || avisos === 0}
                >
                  <MoreIcon />
                </Badge>
              }
              onClick={() => setCajon(true)}
              aria-label="Más: ver el resto del menú"
              aria-expanded={cajon}
              sx={ESTILO_PESTANA}
            />
          </BottomNavigation>
        </Box>
      )}

      <PaletaComandos
        abierta={paleta.abierta}
        onCerrar={paleta.cerrar}
        destinos={destinos}
        acciones={accionesPaleta}
      />
    </Box>
  );
}

/**
 * Compatibilidad: el layout antiguo importaba `<Navegacion />` suelta. Ya no
 * existe como pieza independiente —el menú y el `<main>` tienen que decidirse
 * juntos para que el hueco del cajón cuadre—, así que esto es el chasis entero.
 */
export const Navegacion = Chasis;
