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

import DashboardIcon from '@mui/icons-material/SpaceDashboardOutlined';
import PeopleIcon from '@mui/icons-material/PeopleAltOutlined';
import FamilyIcon from '@mui/icons-material/FamilyRestroomOutlined';
import DoorIcon from '@mui/icons-material/SensorDoorOutlined';
import CasetaIcon from '@mui/icons-material/DesktopWindowsOutlined';
import FactCheckIcon from '@mui/icons-material/FactCheckOutlined';
import PersonOffIcon from '@mui/icons-material/PersonOffOutlined';
import EventBusyIcon from '@mui/icons-material/EventBusyOutlined';
import SchoolIcon from '@mui/icons-material/MenuBookOutlined';
import CalendarIcon from '@mui/icons-material/CalendarMonthOutlined';
import BadgeIcon from '@mui/icons-material/BadgeOutlined';
import GradeIcon from '@mui/icons-material/GradingOutlined';
import PaymentsIcon from '@mui/icons-material/PaymentsOutlined';
import ShieldIcon from '@mui/icons-material/PolicyOutlined';
import RocketIcon from '@mui/icons-material/RocketLaunchOutlined';
import ManageAccountsIcon from '@mui/icons-material/ManageAccountsOutlined';
import HistoryIcon from '@mui/icons-material/HistoryEduOutlined';
import PaletteIcon from '@mui/icons-material/PaletteOutlined';
import HomeIcon from '@mui/icons-material/HomeOutlined';
import NotificationsIcon from '@mui/icons-material/NotificationsNoneOutlined';
import CampaignIcon from '@mui/icons-material/CampaignOutlined';
import MenuIcon from '@mui/icons-material/Menu';
import MoreIcon from '@mui/icons-material/MoreHorizOutlined';
import LogoutIcon from '@mui/icons-material/LogoutOutlined';
import TuneIcon from '@mui/icons-material/TuneOutlined';
import FoundationIcon from '@mui/icons-material/FoundationOutlined';
import HowToRegIcon from '@mui/icons-material/HowToRegOutlined';
import AccountIcon from '@mui/icons-material/AccountCircleOutlined';

import { api, sesion } from '../lib/api';
import { useUsuario } from './sesion-guard';
import { Marca } from './marca';
import { Iniciales, usePermisos, useDensidad, rolLegible, type Permisos } from './ui';
import type { Densidad } from './tema';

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

interface Destino {
  href: string;
  etiqueta: string;
  icono: React.ReactNode;
  /** Qué capacidad hace falta. `undefined` = todos. */
  ve: (p: Permisos) => boolean;
  grupo: 'principal' | 'escuela' | 'gobierno';
  /** Peso para elegir los 4 de la barra inferior del móvil. */
  prioridad: number;
}

const DESTINOS: Destino[] = [
  // ── Principal ───────────────────────────────────────────────────────
  { href: '/', etiqueta: 'Panel', icono: <DashboardIcon />, ve: (p) => !p.esTutor, grupo: 'principal', prioridad: 100 },
  { href: '/familia', etiqueta: 'Mi familia', icono: <HomeIcon />, ve: (p) => p.esTutor, grupo: 'principal', prioridad: 100 },
  // T1-DOCENTE — la portada del maestro. Prioridad 98 para que en móvil entre
  // en la barra inferior por delante de Asistencia: es su pantalla de trabajo,
  // y hasta ahora Boletas —la otra— quedaba enterrada bajo «Más».
  {
    href: '/docente',
    etiqueta: 'Mi jornada',
    icono: <HowToRegIcon />,
    ve: (p) => p.puedeDarClase,
    grupo: 'principal',
    prioridad: 98,
  },
  {
    href: '/caseta',
    etiqueta: 'Caseta',
    icono: <CasetaIcon />,
    // GET /accesos/eventos + abrir puertas: recepción y operación en la entrada.
    ve: (p) => p.puedeOperarCaseta,
    grupo: 'principal',
    prioridad: 95,
  },
  {
    href: '/acceso',
    etiqueta: 'Acceso',
    icono: <DoorIcon />,
    // GET /plataforma/sitios: sin DOCENTE (inventario del plantel).
    ve: (p) => p.puedeVerAcceso,
    grupo: 'principal',
    prioridad: 90,
  },
  {
    href: '/asistencia',
    etiqueta: 'Asistencia',
    icono: <FactCheckIcon />,
    ve: (p) => p.puedeVerAsistencia,
    grupo: 'principal',
    prioridad: 85,
  },
  {
    href: '/inasistencia',
    etiqueta: 'Inasistencia',
    icono: <PersonOffIcon />,
    // GET inasistencia/resumen: dirección, recepción y docente (scoped en API).
    ve: (p) => p.puedeVerInasistencia,
    grupo: 'principal',
    prioridad: 82,
  },
  {
    href: '/justificantes',
    etiqueta: 'Justificantes',
    icono: <EventBusyIcon />,
    // Staff en ventanilla; el tutor usa /familia/justificantes.
    ve: (p) => p.puedeVerJustificantes,
    grupo: 'principal',
    prioridad: 80,
  },

  // ── Escuela ─────────────────────────────────────────────────────────
  { href: '/alumnos', etiqueta: 'Alumnos', icono: <PeopleIcon />, ve: (p) => p.puedeVerAlumnos, grupo: 'escuela', prioridad: 70 },
  { href: '/familias', etiqueta: 'Familias', icono: <FamilyIcon />, ve: (p) => p.puedeVerFamilias, grupo: 'escuela', prioridad: 60 },
  { href: '/aula', etiqueta: 'Aula', icono: <SchoolIcon />, ve: (p) => p.puedeVerAula, grupo: 'escuela', prioridad: 75 },
  { href: '/calendario', etiqueta: 'Calendario', icono: <CalendarIcon />, ve: (p) => p.puedeVerAula, grupo: 'escuela', prioridad: 50 },
  { href: '/boletas', etiqueta: 'Boletas', icono: <GradeIcon />, ve: (p) => p.puedeVerBoletas, grupo: 'escuela', prioridad: 55 },
  // T1-PUESTA-EN-MARCHA — materias, periodos y quién da cada curso. Va en
  // «escuela» y no en «gobierno» porque es trabajo académico, no de sistema, y
  // con prioridad baja porque se toca al montar el colegio y luego casi nunca.
  {
    href: '/academico',
    etiqueta: 'Puesta en marcha',
    icono: <FoundationIcon />,
    ve: (p) => p.puedeVerCatalogoMaterias,
    grupo: 'escuela',
    prioridad: 15,
  },
  {
    href: '/cobranza',
    etiqueta: 'Cobranza',
    icono: <PaymentsIcon />,
    // Dirección ve resumen; OPERADOR cobra en ventanilla; el DOCENTE no entra.
    ve: (p) => p.puedeCobrar || p.puedeVerCargos || p.esTutor,
    grupo: 'escuela',
    prioridad: 65,
  },
  {
    href: '/visitas',
    etiqueta: 'Visitas',
    icono: <BadgeIcon />,
    // OJO: `VisitasController` es ADMIN/OPERADOR/RECEPCION. El DIRECTOR lo
    // veía en el menú y recibía 403 al entrar.
    ve: (p) => p.puedeGestionarVisitas,
    grupo: 'escuela',
    prioridad: 45,
  },

  // ── Gobierno ────────────────────────────────────────────────────────
  { href: '/avisos', etiqueta: 'Cola de avisos', icono: <CampaignIcon />, ve: (p) => p.puedeVerColaAvisos, grupo: 'gobierno', prioridad: 45 },
  { href: '/privacidad', etiqueta: 'Privacidad', icono: <ShieldIcon />, ve: (p) => p.puedeVerPrivacidad, grupo: 'gobierno', prioridad: 40 },
  { href: '/onboarding', etiqueta: 'Onboarding', icono: <RocketIcon />, ve: (p) => p.puedeHacerOnboarding, grupo: 'gobierno', prioridad: 30 },
  { href: '/usuarios', etiqueta: 'Usuarios', icono: <ManageAccountsIcon />, ve: (p) => p.puedeGestionarUsuarios, grupo: 'gobierno', prioridad: 25 },
  { href: '/bitacora', etiqueta: 'Bitácora', icono: <HistoryIcon />, ve: (p) => p.puedeVerBitacora, grupo: 'gobierno', prioridad: 20 },
  { href: '/estilo', etiqueta: 'Guía de estilo', icono: <PaletteIcon />, ve: (p) => p.puedeVerGuiaDeEstilo, grupo: 'gobierno', prioridad: 10 },
];

const TITULO_GRUPO: Record<Destino['grupo'], string> = {
  principal: 'Día a día',
  escuela: 'Escuela',
  gobierno: 'Administración',
};

/** Coincidencia de ruta activa. `/` solo con `/` exacto, o marcaría siempre. */
function estaActivo(href: string, ruta: string): boolean {
  if (href === '/') return ruta === '/';
  return ruta === href || ruta.startsWith(`${href}/`);
}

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
}: {
  destinos: Destino[];
  ruta: string;
  onNavegar?: () => void;
  avisos: number;
  esTutor: boolean;
}) {
  const grupos: Destino['grupo'][] = ['principal', 'escuela', 'gobierno'];

  return (
    <List sx={{ px: 1, py: 0 }}>
      {grupos.map((grupo) => {
        const delGrupo = destinos.filter((d) => d.grupo === grupo);
        if (delGrupo.length === 0) return null;
        return (
          <React.Fragment key={grupo}>
            <ListSubheader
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
                </ListItemButton>
              );
            })}
          </React.Fragment>
        );
      })}

      {esTutor && (
        <>
          <ListSubheader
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
            sx={{ mb: 0.25 }}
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
            sx={{ mb: 0.25 }}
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
          aria-label={`Cuenta de ${nombre}`}
          aria-haspopup="menu"
          // Faltaban las dos: sin `aria-expanded` el lector no dice nunca si el
          // menú está abierto o cerrado —el botón del cajón de al lado sí lo
          // decía—, y sin `aria-controls` no hay forma de relacionarlos.
          aria-expanded={abierto}
          aria-controls={abierto ? idMenu : undefined}
          sx={{ p: 0.5 }}
        >
          <Iniciales nombre={nombre} tamano={compacto ? 32 : 36} />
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
        <Box role="presentation" sx={{ px: 2, py: 1.5 }}>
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

        <Box role="presentation" sx={{ px: 2, pt: 1.5, pb: 0.5 }}>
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

export function Chasis({ children }: { children: React.ReactNode }) {
  const tema = useTheme();
  const usuario = useUsuario();
  const permisos = usePermisos();
  const ruta = usePathname() ?? '/';
  const [cajon, setCajon] = React.useState(false);

  // `noSsr` para que el primer render del cliente ya sepa el ancho. Sin él,
  // el móvil pinta un instante el menú lateral de escritorio y salta.
  const escritorio = useMediaQuery(tema.breakpoints.up('md'), { noSsr: true });
  const movil = useMediaQuery(tema.breakpoints.down('sm'), { noSsr: true });

  const destinos = React.useMemo(() => DESTINOS.filter((d) => d.ve(permisos)), [permisos]);
  const avisos = useAvisosSinLeer(permisos.esTutor, usuario?.tenantId);

  // La barra inferior lleva CUATRO destinos y un «Más». Cuatro cabe en 375 px
  // con etiqueta legible; cinco ya obliga a truncar palabras.
  const enBarra = React.useMemo(
    () => [...destinos].sort((a, b) => b.prioridad - a.prioridad).slice(0, 4),
    [destinos],
  );
  const activoEnBarra = enBarra.findIndex((d) => estaActivo(d.href, ruta));

  const contenidoMenu = (
    <Stack sx={{ height: '100%' }}>
      <Box sx={{ px: 2.5, py: 2 }}>
        <Marca tamano={34} conNombre />
      </Box>
      <Divider />
      <Box className="ae-scroll-fino" sx={{ flex: 1, overflowY: 'auto', py: 1 }}>
        <EnlacesDelMenu
          destinos={destinos}
          ruta={ruta}
          onNavegar={() => setCajon(false)}
          avisos={avisos}
          esTutor={permisos.esTutor}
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
          PaperProps={{ sx: { width: 'var(--ae-menu-ancho)' } }}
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
              >
                <MenuIcon />
              </IconButton>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Marca tamano={28} conNombre />
              </Box>
              {permisos.esTutor && (
                <IconButton
                  component={Link}
                  href="/familia/avisos"
                  aria-label={avisos > 0 ? `Avisos, ${avisos} sin leer` : 'Avisos'}
                >
                  <Badge badgeContent={avisos} color="error" max={99}>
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
            sx={{ height: 'var(--ae-barra-inferior-alto)', bgcolor: 'transparent' }}
          >
            {enBarra.map((d) => (
              <BottomNavigationAction
                key={d.href}
                component={Link}
                href={d.href}
                label={d.etiqueta}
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
              aria-label="Ver el resto del menú"
              aria-expanded={cajon}
              sx={ESTILO_PESTANA}
            />
          </BottomNavigation>
        </Box>
      )}
    </Box>
  );
}

/**
 * Compatibilidad: el layout antiguo importaba `<Navegacion />` suelta. Ya no
 * existe como pieza independiente —el menú y el `<main>` tienen que decidirse
 * juntos para que el hueco del cajón cuadre—, así que esto es el chasis entero.
 */
export const Navegacion = Chasis;
