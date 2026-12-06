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
import AppsIcon from '@mui/icons-material/AppsRounded';
import LogoutIcon from '@mui/icons-material/LogoutOutlined';
import TuneIcon from '@mui/icons-material/TuneOutlined';
import AccountIcon from '@mui/icons-material/AccountCircleOutlined';
import SearchIcon from '@mui/icons-material/SearchOutlined';
import LockResetIcon from '@mui/icons-material/LockResetOutlined';
import TextIncreaseIcon from '@mui/icons-material/FormatSizeOutlined';

import { api, miAula, sesion } from '../lib/api';
import { hrefActivo } from '../lib/ruta-activa';
import { useUsuario } from './sesion-guard';
import { useAlertasAbiertas } from './alertas-abiertas';
import { useMensajesSinLeer } from '../app/mensajes/_piezas/sin-leer';
import { Marca } from './marca';
import { IconoModulo, Iniciales, inicialesDe, usePermisos, useDensidad, rolLegible } from './ui';
import type { Densidad } from './tema';
import type { Modulo } from '@escuela/diseno';
import { DESTINOS_NAVEGACION, destacadosDe } from '@escuela/dominio';
import { moduloDeRuta } from './modulos-menu';
import { DESTINOS, GRUPOS, TITULO_GRUPO, estaActivo, type Destino } from './destinos';
import { Lanzadera } from './lanzadera';
import { PaletaComandos, useAtajoPaleta, useTeclaAtajo, type AccionPaleta } from './paleta-comandos';

/** Los botones de la cabecera del teléfono, todos del mismo tamaño táctil (44 px, HIG). */
const BOTON_CABECERA = { width: 44, height: 44 } as const;

/**
 * El rótulo corto de la barra inferior. A 360 px cada pestaña mide 72 y el rótulo de 12 px da para unas diez letras:
 * «Colegiaturas» y «Justificantes» salían cortados con «…». El nombre completo sigue en el `title` y en la lanzadera.
 */
function rotuloDeBarra(d: Destino, familia: boolean): string {
  switch (d.href) {
    case '/colegiaturas':
      return familia ? 'Pagos' : 'Cobros';
    case '/inasistencia':
      return 'Faltas';
    case '/mi-aula/calificaciones':
      // «Mis calificaciones» se corta a «Mis calific…» en la barra del teléfono.
      return 'Notas';
    case '/justificantes':
      return 'Justificar';
    case '/reglas':
      return 'Reglas';
    default:
      return d.etiqueta;
  }
}

/** De la ruta de la web a la clave del paquete de dominio (la barra del teléfono se decide por claves). */
const CLAVE_DE_RUTA = new Map(DESTINOS_NAVEGACION.map((d) => [d.ruta, d.clave]));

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

function useAvisosSinLeer(
  activo: boolean,
  tenantId: string | null | undefined,
  /** El alumno con cuenta propia lee los de SU cuenta (`/mi-aula/avisos`); el tutor, los de la familia. */
  deAlumno = false,
) {
  const [sinLeer, setSinLeer] = React.useState(0);
  const ruta = usePathname();

  React.useEffect(() => {
    if (!activo || !tenantId) return;
    let vivo = true;
    const pedir: Promise<Array<{ leidaEn?: string | null }>> = deAlumno
      ? miAula.avisos(tenantId)
      : api.familia.notificaciones(tenantId);
    pedir
      .then((lista) => {
        if (vivo) setSinLeer(lista.filter((n) => !n.leidaEn).length);
      })
      // Un fallo aquí no puede tumbar el chasis: la insignia es un adorno
      // informativo y sin ella el panel sigue siendo usable.
      .catch(() => setSinLeer(0));
    return () => {
      vivo = false;
    };
    // Se recuenta al navegar: el tutor entra a /familia/avisos, marca leído
    // y vuelve; si no, la insignia se quedaría mintiendo.
  }, [activo, tenantId, ruta, deAlumno]);

  return sinLeer;
}

/* ══════════════════════════════════════════════════════════════════════════
   Piezas
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * La pizarra: el rótulo de cada sección del menú. Va sobre `--ae-menu-fondo`, así
 * que su color es el tenue de la pizarra (5.1:1), no el gris de una tarjeta.
 */
const ESTILO_ROTULO_SECCION = {
  bgcolor: 'transparent',
  color: 'var(--ae-menu-texto-tenue)',
  fontSize: 'var(--ae-texto-2xs)',
  fontWeight: 700,
  letterSpacing: 'var(--ae-tracking-ancho)',
  textTransform: 'uppercase',
  lineHeight: 2.4,
  // 12 px de aire entre una sección y la anterior (la primera pega con la barra de búsqueda).
  '&:not(:first-of-type)': { mt: 1.5 },
} as const;

/**
 * Un destino del menú sobre la pizarra.
 *
 * Reposo: texto claro y su icono de módulo —trazo del color del módulo sobre un
 * cuadrito tintado al 16 %—. Activo: fondo un poco más claro y la barra de tiza
 * pegada al borde del menú (la tiza solo marca lo activo y lo urgente). La
 * cifra de pendientes también es de tiza: es lo urgente.
 *
 * Todo va aquí y no repetido en cada destino: el menú pintaba la misma pieza
 * tres veces (destinos, avisos y justificantes del tutor).
 */
function ItemDeMenu({
  href,
  etiqueta,
  secundario,
  icono,
  modulo,
  activo,
  onNavegar,
  cuenta = 0,
  cuentaEtiqueta = 'pendientes',
}: {
  href: string;
  etiqueta: string;
  secundario?: string;
  icono: React.ReactNode;
  modulo: Modulo;
  activo: boolean;
  onNavegar?: () => void;
  cuenta?: number;
  cuentaEtiqueta?: string;
}) {
  return (
    <ListItemButton
      component={Link}
      href={href}
      onClick={onNavegar}
      selected={activo}
      // Lo que faltaba: decir dónde estás. Sin esto, con doce
      // destinos idénticos, el director navega a ciegas.
      aria-current={activo ? 'page' : undefined}
      sx={{
        position: 'relative',
        mb: 0.5,
        // Al tacto, 8 px entre destinos: si no, el dedo toca el de al lado.
        '@media (pointer: coarse)': { mb: 1, minHeight: 48 },
        minHeight: 40,
        // `min-width: 0` y los textos con «…» más abajo: el menú no se desplaza de lado nunca.
        minWidth: 0,
        gap: 1.5,
        py: 0.5,
        px: 1.5,
        color: activo ? 'var(--ae-menu-texto-fuerte)' : 'var(--ae-menu-texto)',
        '&:hover': { bgcolor: 'var(--ae-menu-hover)', color: 'var(--ae-menu-texto-fuerte)' },
        '&.Mui-selected, &.Mui-selected:hover, &.Mui-selected.Mui-focusVisible': { bgcolor: 'var(--ae-menu-activo)' },
        // La barra de tiza vive en el borde del menú (8 px a la izquierda, que es el relleno de la lista).
        '&.Mui-selected::before': {
          content: '""',
          position: 'absolute',
          left: -8,
          top: 8,
          bottom: 8,
          width: 3,
          borderRadius: '0 3px 3px 0',
          bgcolor: 'var(--ae-tiza)',
        },
        // El anillo de foco de la página es tinta azul: sobre la pizarra no se ve. Aquí va de tiza.
        '&:focus-visible, &.Mui-focusVisible': { outline: '2px solid var(--ae-tiza)', outlineOffset: -2 },
      }}
    >
      <IconoModulo modulo={modulo} sobre="pizarra" tamano={28}>
        {icono}
      </IconoModulo>
      <ListItemText
        primary={etiqueta}
        secondary={secundario}
        sx={{ m: 0, minWidth: 0 }}
        primaryTypographyProps={{ fontWeight: activo ? 700 : 500, fontSize: 'var(--ae-texto-sm)', noWrap: true }}
        secondaryTypographyProps={{ fontSize: 'var(--ae-texto-xs)', color: 'var(--ae-menu-texto-tenue)', noWrap: true }}
      />
      {cuenta > 0 && (
        <Box
          component="span"
          aria-label={`${cuenta} ${cuentaEtiqueta}`}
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
          className="ae-cifras"
        >
          {cuenta > 99 ? '99+' : cuenta}
        </Box>
      )}
    </ListItemButton>
  );
}

function EnlacesDelMenu({
  destinos,
  ruta,
  onNavegar,
  avisos,
  esTutor,
  esAlumno = false,
  insignias,
}: {
  destinos: Destino[];
  ruta: string;
  onNavegar?: () => void;
  avisos: number;
  esTutor: boolean;
  /** El alumno con cuenta propia también tiene «Mis avisos» (A-01), los de su cuenta. */
  esAlumno?: boolean;
  insignias?: Record<string, number>;
}) {
  const grupos = GRUPOS;
  // Una sola entrada encendida: la más específica (`/mi-aula/calificaciones` apaga a `/mi-aula`).
  const encendida = hrefActivo(
    [
      ...destinos.map((d) => d.href),
      ...(esAlumno ? ['/mi-aula/avisos'] : []),
      ...(esTutor ? ['/familia/avisos', '/familia/justificantes'] : []),
    ],
    ruta,
  );

  return (
    // `div` y no `ul`: los destinos son enlaces (`<a>`) y un `<ul>` solo admite
    // `<li>` (axe list). La navegación ya tiene su landmark `<nav>`.
    <List component="div" sx={{ px: 1, py: 0 }}>
      {grupos.map((grupo) => {
        const delGrupo = destinos.filter((d) => d.grupo === grupo);
        if (delGrupo.length === 0) return null;
        return (
          <React.Fragment key={grupo}>
            <ListSubheader component="div" disableSticky sx={ESTILO_ROTULO_SECCION}>
              {TITULO_GRUPO[grupo]}
            </ListSubheader>
            {delGrupo.map((d) => (
              <ItemDeMenu
                key={d.href}
                href={d.href}
                etiqueta={d.etiqueta}
                icono={d.icono}
                modulo={d.modulo}
                activo={d.href === encendida}
                onNavegar={onNavegar}
                cuenta={d.insignia ? (insignias?.[d.href] ?? 0) : 0}
              />
            ))}
          </React.Fragment>
        );
      })}

      {esAlumno && (
        <>
          <ListSubheader component="div" disableSticky sx={ESTILO_ROTULO_SECCION}>
            Avisos
          </ListSubheader>
          <ItemDeMenu
            href="/mi-aula/avisos"
            etiqueta="Mis avisos"
            icono={<NotificationsIcon />}
            modulo={moduloDeRuta('/mi-aula/avisos')}
            activo={encendida === '/mi-aula/avisos'}
            onNavegar={onNavegar}
            cuenta={avisos}
            cuentaEtiqueta="sin leer"
          />
        </>
      )}

      {esTutor && (
        <>
          <ListSubheader component="div" disableSticky sx={ESTILO_ROTULO_SECCION}>
            Avisos
          </ListSubheader>
          <ItemDeMenu
            href="/familia/avisos"
            etiqueta="Mis avisos"
            icono={<NotificationsIcon />}
            modulo={moduloDeRuta('/familia/avisos')}
            activo={encendida === '/familia/avisos'}
            onNavegar={onNavegar}
            cuenta={avisos}
            cuentaEtiqueta="sin leer"
          />
          <ItemDeMenu
            href="/familia/justificantes"
            etiqueta="Avisar ausencia"
            secundario="Justificar falta de un hijo"
            icono={<EventBusyIcon />}
            modulo={moduloDeRuta('/familia/justificantes')}
            activo={encendida === '/familia/justificantes'}
            onNavegar={onNavegar}
          />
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
          sx={
            compacto
              ? { ...BOTON_CABECERA, p: 0.5 }
              : { p: 0.5, '&:hover': { bgcolor: 'var(--ae-menu-hover)' } }
          }
        >
          {/* Las iniciales son adorno: el nombre ya va en el aria-label del botón.
              En el menú (pizarra) el avatar lleva un aro claro: su color sale del
              nombre y es oscuro a propósito, y sin aro se pierde en el fondo. */}
          <Box
            aria-hidden
            sx={{
              display: 'flex',
              borderRadius: '50%',
              ...(compacto ? null : { boxShadow: '0 0 0 2px var(--ae-menu-barra)' }),
            }}
          >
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
        // Sobre la pizarra: un campo hundido, de vidrio, con borde fino.
        border: '1px solid var(--ae-menu-linea)',
        borderRadius: 'var(--ae-radio-md)',
        bgcolor: 'var(--ae-menu-hover)',
        color: 'var(--ae-menu-texto)',
        font: 'inherit',
        fontSize: 'var(--ae-texto-sm)',
        cursor: 'pointer',
        textAlign: 'left',
        transition: 'border-color var(--ae-dur-rapida) var(--ae-curva)',
        '&:hover': { borderColor: 'var(--ae-menu-barra)' },
        '&:focus-visible': { outline: '2px solid var(--ae-tiza)', outlineOffset: 2 },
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
          border: '1px solid var(--ae-menu-barra)',
          borderRadius: 'var(--ae-radio-sm)',
          color: 'var(--ae-menu-texto)',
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
  // La hoja de módulos del teléfono («Más»). El cajón de arriba es solo del tablet.
  const [lanzadera, setLanzadera] = React.useState(false);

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

  React.useEffect(() => {
    if (movil) setCajon(false);
    else setLanzadera(false);
  }, [movil]);

  const destinos = React.useMemo(() => DESTINOS.filter((d) => d.ve(permisos)), [permisos]);
  const esAlumno = permisos.rol === 'ALUMNO';
  // Los dos que reciben avisos en su bandeja: la familia (`/familia/avisos`) y el alumno con cuenta (`/mi-aula/avisos`).
  const conAvisos = permisos.esTutor || esAlumno;
  const rutaAvisos = esAlumno ? '/mi-aula/avisos' : '/familia/avisos';
  const avisos = useAvisosSinLeer(conAvisos, usuario?.tenantId, esAlumno);
  // ADR-0011 — contador de alertas de puerta abiertas en «Reglas de acceso».
  const alertasAbiertas = useAlertasAbiertas(permisos.puedeVerReglas, usuario?.tenantId);
  // Mensajes sin leer (maestro/familia) + comunicados sin leer (familia/alumno): lo suma `useMensajesSinLeer`.
  const mensajesSinLeer = useMensajesSinLeer(permisos, usuario?.tenantId);
  const insigniasEfectivas = React.useMemo(
    () => ({ '/reglas': alertasAbiertas, '/mensajes': mensajesSinLeer, ...insignias }),
    [alertasAbiertas, mensajesSinLeer, insignias],
  );
  const paleta = useAtajoPaleta();
  const { cambiar: cambiarDensidad } = useDensidad();

  // Con veintitantos destinos el activo puede quedar fuera de la vista del menú (Cobranza, Usuarios…): al
  // cambiar de ruta o abrir el cajón se desplaza lo justo para que se vea. Sin animación.
  const zonaDelMenu = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    const zona = zonaDelMenu.current;
    const activo = zona?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!zona || !activo) return;
    const z = zona.getBoundingClientRect();
    const a = activo.getBoundingClientRect();
    if (a.height === 0) return;
    if (a.top < z.top + 8) zona.scrollTop -= z.top + 8 - a.top;
    else if (a.bottom > z.bottom - 8) zona.scrollTop += a.bottom - (z.bottom - 8);
  }, [ruta, cajon, escritorio]);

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

  // La barra inferior es de cada quien: lo que su perfil abre a diario (`destacadosDe`, en el paquete de dominio,
  // por lo que puede hacer y no por cómo se llama su rol), a un toque. Cuatro y un «Más» que abre la lanzadera, o
  // todos si no pasan de cinco. Antes eran «los cuatro de más prioridad»: administración abría la app y encontraba
  // Panel, Mi jornada, Caseta y Acceso, con Alumnos, Asistencia y Colegiaturas escondidos tras un «Más» de veinte.
  const enBarra = React.useMemo(() => {
    const claves = destinos.map((d) => CLAVE_DE_RUTA.get(d.href) ?? d.href);
    return destacadosDe(usuario?.rol, claves)
      .map((c) => destinos.find((d) => (CLAVE_DE_RUTA.get(d.href) ?? d.href) === c))
      .filter((d): d is Destino => Boolean(d));
  }, [destinos, usuario?.rol]);
  const hayMas = destinos.length > enBarra.length;
  // La entrada más específica que casa: en «Mis calificaciones» no se enciende también «Mis clases».
  const hrefActual = hrefActivo(
    [
      ...destinos.map((d) => d.href),
      ...(esAlumno ? ['/mi-aula/avisos'] : []),
      ...(permisos.esTutor ? ['/familia/avisos', '/familia/justificantes'] : []),
    ],
    ruta,
  );
  const activoEnBarra = enBarra.findIndex((d) => d.href === hrefActual);
  // En un destino que no está en la barra, «Más» se queda marcado: como en iOS, dice dónde estás.
  const activoEnMas = hayMas && activoEnBarra === -1 && hrefActual !== null;

  // Lo que el tutor además trae en su menú: sus avisos y avisar una ausencia. En la lanzadera van con los demás.
  const destinosLanzadera = React.useMemo<Destino[]>(() => {
    if (esAlumno) {
      // El alumno trae sus avisos además de sus destinos: en la lanzadera van con los demás.
      return [
        ...destinos,
        {
          href: '/mi-aula/avisos',
          etiqueta: 'Mis avisos',
          icono: <NotificationsIcon />,
          palabras: 'notificaciones mensajes',
          modulo: moduloDeRuta('/mi-aula/avisos'),
          ve: () => true,
          grupo: 'principal',
          prioridad: 0,
          insignia: true,
        },
      ];
    }
    if (!permisos.esTutor) return destinos;
    const extra = (href: string, etiqueta: string, icono: React.ReactNode, palabras: string): Destino => ({
      href,
      etiqueta,
      icono,
      palabras,
      modulo: moduloDeRuta(href),
      ve: () => true,
      grupo: 'principal',
      prioridad: 0,
      insignia: href === '/familia/avisos',
    });
    return [
      ...destinos,
      extra('/familia/avisos', 'Mis avisos', <NotificationsIcon />, 'notificaciones mensajes'),
      extra('/familia/justificantes', 'Avisar ausencia', <EventBusyIcon />, 'justificar falta hijo'),
    ];
  }, [destinos, permisos.esTutor, esAlumno]);
  const insigniasLanzadera = React.useMemo(
    () => ({ ...insigniasEfectivas, [rutaAvisos]: avisos }),
    [insigniasEfectivas, avisos, rutaAvisos],
  );

  const lineaMenu = { borderColor: 'var(--ae-menu-linea)' } as const;

  const contenidoMenu = (
    <Stack
      sx={{
        height: '100%',
        // El pizarrón: azul casi negro con su retícula de puntos de 16 px (el motivo de marca, solo aquí).
        bgcolor: 'var(--ae-menu-fondo)',
        backgroundImage: 'radial-gradient(var(--ae-menu-reticula) 1px, transparent 1px)',
        backgroundSize: '16px 16px',
        color: 'var(--ae-menu-texto)',
      }}
    >
      <Box sx={{ px: 2.5, pt: 2, pb: 1.5, color: 'var(--ae-menu-texto-fuerte)' }}>
        <Marca tamano={34} conNombre sobreOscuro />
      </Box>
      <Box sx={{ px: 1.5, pb: 1.5 }}>
        <BotonBuscar
          onAbrir={() => {
            setCajon(false);
            paleta.abrir();
          }}
        />
      </Box>
      <Divider sx={lineaMenu} />
      {/* Sin scroll horizontal nunca: los textos largos se cortan con «…» en su renglón (Adam, 04-12).
          `ae-scroll-menu` pinta la barra delgada con los tonos de la pizarra. */}
      <Box
        ref={zonaDelMenu}
        className="ae-scroll-fino ae-scroll-discreto ae-scroll-menu"
        sx={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', py: 1 }}
      >
        <EnlacesDelMenu
          destinos={destinos}
          ruta={ruta}
          onNavegar={() => setCajon(false)}
          avisos={avisos}
          esTutor={permisos.esTutor}
          esAlumno={esAlumno}
          insignias={insigniasEfectivas}
        />
      </Box>
      <Divider sx={lineaMenu} />
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ p: 1.5, minWidth: 0 }}>
        <MenuDeCuenta />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          {/* `title`: un nombre largo se corta con «…» y así se lee completo (capataz: texto-truncado-sin-tooltip). */}
          <Typography variant="body2" sx={{ fontWeight: 600, color: 'var(--ae-menu-texto-fuerte)' }} noWrap title={usuario?.nombre?.trim() || usuario?.email}>
            {usuario?.nombre?.trim() || usuario?.email}
          </Typography>
          <Typography variant="caption" sx={{ color: 'var(--ae-menu-texto-tenue)' }} noWrap>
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
                // El menú es la pizarra, en claro y en oscuro (ver `--ae-menu-*`).
                bgcolor: 'var(--ae-menu-fondo)',
                borderRight: '1px solid var(--ae-menu-fondo-hondo)',
              },
            }}
          >
            {contenidoMenu}
          </Drawer>
        </Box>
      )}

      {/* ── Cajón temporal (< 900 px) ─────────────────────────────────── */}
      {!escritorio && !movil && (
        <Drawer
          variant="temporary"
          open={cajon}
          onClose={() => setCajon(false)}
          ModalProps={{ keepMounted: true }}
          // En el teléfono, hoja a todo lo ancho (capataz: la cajita de 68 % se veía encimada).
          PaperProps={{ sx: { width: movil ? '100%' : 'var(--ae-menu-ancho)', bgcolor: 'var(--ae-menu-fondo)' } }}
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
              {/* En el teléfono no hay hamburguesa: la barra de abajo lleva lo diario y «Más» abre la lanzadera. */}
              {!movil && (
                <IconButton
                  edge="start"
                  onClick={() => setCajon(true)}
                  aria-label="Abrir el menú"
                  aria-expanded={cajon}
                  sx={BOTON_CABECERA}
                >
                  <MenuIcon />
                </IconButton>
              )}
              <Box sx={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
                {/* La marca vuelve a la portada de cada quien: en el teléfono es el único camino de vuelta cuando
                    la portada (Panel) no va en la barra. 44 px de alto, el mínimo al tacto. */}
                <Box
                  component={Link}
                  href={destinos[0]?.href ?? '/'}
                  sx={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, maxWidth: '100%', color: 'inherit', textDecoration: 'none' }}
                >
                  <Marca tamano={28} conNombre />
                </Box>
              </Box>
              <IconButton onClick={paleta.abrir} aria-label="Buscar pantalla o acción" sx={BOTON_CABECERA}>
                <SearchIcon />
              </IconButton>
              {conAvisos && (
                <IconButton
                  component={Link}
                  href={rutaAvisos}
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
            value={activoEnBarra !== -1 ? activoEnBarra : activoEnMas ? enBarra.length : false}
            showLabels
            sx={{ height: 'var(--ae-barra-inferior-alto)', bgcolor: 'transparent', px: 1 }}
          >
            {enBarra.map((d) => (
              <BottomNavigationAction
                key={d.href}
                component={Link}
                href={d.href}
                // El rótulo se corta en pantallas angostas: el `title` lo deja leer entero.
                label={<span title={d.etiqueta}>{rotuloDeBarra(d, permisos.esTutor || permisos.rol === 'ALUMNO')}</span>}
                // El mismo color de módulo que el menú: asistencia verde azulado, alumnos azul…
                icon={
                  <IconoModulo modulo={d.modulo} sobre="claro" tamano={32}>
                    {d.icono}
                  </IconoModulo>
                }
                aria-current={d.href === hrefActual ? 'page' : undefined}
                sx={ESTILO_PESTANA}
              />
            ))}
            {hayMas && (
              <BottomNavigationAction
                label="Más"
                // Es el color de la marca y no el de ningún módulo: abre todos.
                icon={
                  <Badge
                    color="error"
                    variant="dot"
                    // «Más» avisa por lo que esconde: los avisos de la familia y, si «Mensajes» no cupo en la barra, sus sin leer.
                    invisible={
                      (!conAvisos || avisos === 0) && (mensajesSinLeer === 0 || enBarra.some((d) => d.href === '/mensajes'))
                    }
                  >
                    <Box
                      component="span"
                      aria-hidden
                      sx={{
                        display: 'inline-grid',
                        placeItems: 'center',
                        width: 32,
                        height: 32,
                        borderRadius: '8px',
                        color: 'var(--ae-primario-texto)',
                        bgcolor: 'var(--ae-primario-fondo)',
                        '& svg': { fontSize: 20 },
                      }}
                    >
                      <AppsIcon />
                    </Box>
                  </Badge>
                }
                onClick={() => setLanzadera(true)}
                aria-label="Más: todos los módulos"
                aria-haspopup="dialog"
                aria-expanded={lanzadera}
                sx={ESTILO_PESTANA}
              />
            )}
          </BottomNavigation>
        </Box>
      )}

      {movil && (
        <Lanzadera
          abierta={lanzadera}
          onCerrar={() => setLanzadera(false)}
          destinos={destinosLanzadera}
          acciones={accionesPaleta}
          insignias={insigniasLanzadera}
          ruta={ruta}
        />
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
