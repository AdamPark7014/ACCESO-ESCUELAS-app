'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  Stack,
  Switch,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import PersonAddAlt1Icon from '@mui/icons-material/PersonAddAlt1';
import EditIcon from '@mui/icons-material/Edit';
import KeyIcon from '@mui/icons-material/Key';
import BadgeIcon from '@mui/icons-material/Badge';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import PersonOffIcon from '@mui/icons-material/PersonOff';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';

import {
  Cargando,
  EstadoError,
  EstadoVacio,
  FilaKpis,
  Iniciales,
  Kpi,
  KpisEsqueleto,
  Pagina,
  Tabla,
  useAviso,
  useConfirmar,
  usePermisos,
  type GridColDef,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import { gobiernoUsuarios, puedeUsuario, type Rol, type UsuarioDelPanel } from '../../lib/api';

import { ROL, ultimoAccesoLegible } from './_piezas/roles';
import { DialogoAlta, DialogoEditar, DialogoPassword } from './_piezas/dialogos';
import { BarraUsuarios } from './_piezas/barra';
import { TarjetasUsuarios } from './_piezas/tarjetas';
import {
  FILTRO_INICIAL,
  cumpleEstado,
  filtrarUsuarios,
  hayFiltro,
  rolesPresentes,
  type EstadoCuenta,
  type FiltroUsuarios,
} from './_piezas/filtro';
import { aCsv, descargarCsv, nombreDeArchivo, type ColumnaCsv } from '../alumnos/_piezas/csv';
import { fechaEscolarDeHoy } from '../../lib/reloj';

/**
 * Usuarios — quién entra al panel y con qué alcance.
 *
 * ── Lo que había ──
 *
 * `window.prompt('Nueva contraseña (mínimo 10 caracteres)')`. En claro, sin
 * repetición, sin validar, y con la contraseña de otra persona escrita en una
 * caja gris del sistema operativo que se puede fotografiar desde el pasillo.
 * Al lado, un desplegable de rol y un interruptor de activo que aplicaban al
 * instante y sin preguntar: un clic de más en la fila equivocada dejaba al
 * plantel sin administrador o al director sin permisos, y lo único que
 * aparecía era un `Alert` rojo con el texto crudo del 400.
 *
 * ── Lo que hace esta ──
 *
 * Los tres límites que impone el servidor —nadie se cambia su propio rol,
 * nadie se desactiva a sí mismo, no se puede dejar el plantel sin
 * administrador activo— se calculan **antes** de pintar el control, con
 * `puedeUsuario()`. Lo que no se puede hacer sale deshabilitado y con el
 * motivo escrito al pasar el ratón, en vez de habilitado y con un error rojo
 * después. La contraseña se escribe en un diálogo propio, oculta, repetida y
 * con generador.
 */

/** Columnas que se esconden cuando la tabla no cabe en su tarjeta (la primera, primero): ver `Tabla`. */
const SECUNDARIAS = ['ultimoAcceso', 'activo'] as const;

export default function UsuariosPage() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const tenantId = yo?.tenantId ?? null;

  const [lista, setLista] = React.useState<UsuarioDelPanel[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [guardando, setGuardando] = React.useState(false);
  const [alta, setAlta] = React.useState(false);
  const [editando, setEditando] = React.useState<UsuarioDelPanel | null>(null);
  const [cambiandoPassword, setCambiandoPassword] = React.useState<UsuarioDelPanel | null>(null);

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setError(null);
    try {
      setLista(await gobiernoUsuarios.listar(tenantId));
    } catch (e) {
      setError(e);
      setLista([]);
    }
  }, [tenantId]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const todos = lista ?? [];
  const quien = React.useMemo(
    () => ({ id: yo?.id ?? '', rol: (yo?.rol ?? 'OPERADOR') as Rol }),
    [yo?.id, yo?.rol],
  );

  /* En el teléfono la tabla se desplazaba de lado y escondía el interruptor
     de acceso y los botones. Ahí va una tarjeta por persona. */
  const esTelefono = useMediaQuery('(max-width:599.95px)');
  const [filtro, setFiltro] = React.useState<FiltroUsuarios>(FILTRO_INICIAL);
  const filtrados = React.useMemo(() => filtrarUsuarios(todos, filtro), [todos, filtro]);
  const roles = React.useMemo(() => rolesPresentes(todos), [todos]);
  const conteoEstado = React.useMemo(() => {
    const c = {} as Record<EstadoCuenta, number>;
    for (const e of ['todas', 'activas', 'sin-estrenar', 'sin-acceso'] as EstadoCuenta[]) {
      c[e] = todos.filter((u) => cumpleEstado(u, e)).length;
    }
    return c;
  }, [todos]);

  /* Lo que se ve, tal cual, sin contraseñas (la API nunca las devuelve). */
  function exportar() {
    const columnasCsv: ColumnaCsv<UsuarioDelPanel>[] = [
      { titulo: 'Nombre', valor: (u) => u.nombre },
      { titulo: 'Correo', valor: (u) => u.email },
      { titulo: 'Rol', valor: (u) => ROL[u.rol].etiqueta },
      { titulo: 'Acceso', valor: (u) => (u.activo ? 'Activa' : 'Desactivada') },
      { titulo: 'Última entrada', valor: (u) => u.ultimoAcceso ?? 'Nunca' },
      { titulo: 'Alta', valor: (u) => u.creadoEn },
    ];
    descargarCsv(
      nombreDeArchivo('usuarios-del-panel', fechaEscolarDeHoy()),
      aCsv(columnasCsv, filtrados),
    );
  }

  /** Cada cifra de arriba abre su lista: pone el filtro y baja a las cuentas. */
  const verLista = (f: Partial<FiltroUsuarios>) => {
    setFiltro({ ...FILTRO_INICIAL, ...f });
    requestAnimationFrame(() => document.getElementById('lista-de-cuentas')?.scrollIntoView({ block: 'start' }));
  };

  const conteos = React.useMemo(() => {
    const activos = todos.filter((u) => u.activo);
    return {
      activos: activos.length,
      administradores: activos.filter((u) => u.rol === 'ADMIN' || u.rol === 'SUPER_ADMIN').length,
      inactivos: todos.length - activos.length,
      sinEstrenar: activos.filter((u) => !u.ultimoAcceso).length,
    };
  }, [todos]);

  /* ── Acciones ──────────────────────────────────────────────────────────── */

  async function crear(datos: { nombre: string; email: string; password: string; rol: Rol }) {
    if (!tenantId) return;
    setGuardando(true);
    try {
      const creado = await gobiernoUsuarios.crear(tenantId, datos);
      aviso.exito(
        `${creado.nombre} ya puede entrar como ${ROL[creado.rol].etiqueta.toLowerCase()}. Entrégale la contraseña en persona.`,
      );
      setAlta(false);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  async function guardarEdicion(u: UsuarioDelPanel, cambios: { nombre?: string; rol?: Rol }) {
    if (!tenantId) return;
    setGuardando(true);
    try {
      await gobiernoUsuarios.actualizar(tenantId, u.id, cambios);
      aviso.exito(
        cambios.rol
          ? `${cambios.nombre ?? u.nombre} pasa a ${ROL[cambios.rol].etiqueta.toLowerCase()}.`
          : 'Nombre actualizado.',
      );
      setEditando(null);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  async function cambiarActivo(u: UsuarioDelPanel, activo: boolean) {
    if (!tenantId) return;

    if (!activo) {
      const r = await confirmar({
        titulo: `¿Desactivar la cuenta de ${u.nombre}?`,
        descripcion: (
          <>
            Deja de poder entrar <strong>en su siguiente petición</strong>, aunque tenga la sesión
            abierta ahora mismo. La cuenta no se borra: se conserva para que la bitácora no quede
            con huecos, y se puede volver a activar desde aquí.
          </>
        ),
        destructivo: true,
        textoConfirmar: 'Desactivar',
      });
      if (!r.confirmado) return;
    }

    setGuardando(true);
    try {
      await gobiernoUsuarios.actualizar(tenantId, u.id, { activo });
      aviso.exito(activo ? `${u.nombre} vuelve a tener acceso.` : `${u.nombre} ya no puede entrar.`);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  async function restablecer(u: UsuarioDelPanel, passwordNueva: string) {
    if (!tenantId) return;
    setGuardando(true);
    try {
      await gobiernoUsuarios.restablecerPassword(tenantId, u.id, passwordNueva);
      aviso.exito(`Contraseña restablecida. Entrégasela a ${u.nombre} en persona.`);
      setCambiandoPassword(null);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  /* ── Columnas ──────────────────────────────────────────────────────────── */

  /* El interruptor de acceso y los botones de gestión, una sola vez: los usa
     la tabla de escritorio y las tarjetas del teléfono. */
  function controlAcceso(u: UsuarioDelPanel) {
    const reglas = puedeUsuario(u, quien, todos);
    // Reactivar nunca está prohibido; lo que las reglas frenan es apagar.
    const bloqueado = u.activo && !reglas.desactivar;
    const control = (
      <Switch
        size="small"
        checked={u.activo}
        disabled={bloqueado || guardando}
        onChange={(e) => void cambiarActivo(u, e.target.checked)}
        inputProps={{ 'aria-label': `Acceso de ${u.nombre}` }}
      />
    );
    return bloqueado ? (
      <Tooltip title={reglas.porQueNo ?? ''}>
        {/* El `span` hace falta: un control deshabilitado no emite los
            eventos que el Tooltip necesita para aparecer. */}
        <span>{control}</span>
      </Tooltip>
    ) : (
      control
    );
  }

  function accionesDe(u: UsuarioDelPanel) {
    const reglas = puedeUsuario(u, quien, todos);
    return (
      <Stack direction="row" spacing={0.5}>
        <Tooltip title="Cambiar el nombre o el rol">
          <IconButton size="small" onClick={() => setEditando(u)} aria-label={`Editar a ${u.nombre}`}>
            <EditIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title={reglas.restablecer ? 'Restablecer la contraseña' : (reglas.porQueNo ?? '')}>
          <span>
            <IconButton
              size="small"
              disabled={!reglas.restablecer}
              onClick={() => setCambiandoPassword(u)}
              aria-label={`Restablecer la contraseña de ${u.nombre}`}
            >
              <KeyIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
      </Stack>
    );
  }

  const columnas: GridColDef<UsuarioDelPanel>[] = [
    {
      field: 'nombre',
      headerName: 'Persona',
      flex: 1,
      minWidth: 230,
      renderCell: (p) => (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
          <Iniciales nombre={p.row.nombre} tamano={28} />
          <Box sx={{ minWidth: 0 }}>
            <Stack direction="row" spacing={0.5} alignItems="center">
              <Typography variant="body2" noWrap title={p.row.nombre}>
                {p.row.nombre}
              </Typography>
              {p.row.id === yo?.id && <Chip size="small" label="tú" />}
            </Stack>
            <Typography variant="body2" noWrap title={p.row.email} sx={{ color: 'var(--ae-texto-suave)' }}>
              {p.row.email}
            </Typography>
          </Box>
        </Stack>
      ),
    },
    {
      field: 'rol',
      headerName: 'Puede hacer',
      width: 190,
      valueGetter: (_, row) => ROL[row.rol].etiqueta,
      renderCell: (p) => (
        <Tooltip title={ROL[p.row.rol].resumen}>
          <Chip size="small" variant="outlined" label={ROL[p.row.rol].etiqueta} />
        </Tooltip>
      ),
    },
    {
      field: 'ultimoAcceso',
      headerName: 'Última entrada',
      width: 150,
      valueGetter: (_, row) => row.ultimoAcceso ?? '',
      renderCell: (p) => (
        <Typography
          variant="caption"
          sx={{ color: p.row.ultimoAcceso ? 'var(--ae-texto-suave)' : 'var(--ae-texto-tenue)' }}
        >
          {ultimoAccesoLegible(p.row.ultimoAcceso)}
        </Typography>
      ),
    },
    {
      field: 'activo',
      headerName: 'Acceso',
      width: 120,
      sortable: true,
      renderCell: (p) => controlAcceso(p.row),
    },
    {
      field: 'acciones',
      headerName: 'Gestionar',
      width: 120,
      sortable: false,
      align: 'right',
      headerAlign: 'right',
      renderCell: (p) => accionesDe(p.row),
    },
  ];

  /* ── Pintura ───────────────────────────────────────────────────────────── */

  if (!permisos.puedeGestionarUsuarios) {
    return (
      <Pagina titulo="Usuarios">
        <EstadoVacio
          titulo="Esta pantalla no es para tu rol"
          descripcion="Las cuentas del panel las administra únicamente el rol de administración. Si necesitas dar de alta a alguien, pídeselo a quien administre el plantel."
          icono={<BadgeIcon />}
        />
      </Pagina>
    );
  }

  const cargando = lista === null;
  const reglasEditando = editando ? puedeUsuario(editando, quien, todos) : null;

  return (
    <Pagina
      titulo="Usuarios"
      descripcion="Quién entra al panel del colegio y hasta dónde llega. No son las personas que abren la puerta con la cara: eso vive en Hik-Connect y se gestiona desde Acceso."
      acciones={
        <Button variant="contained" startIcon={<PersonAddAlt1Icon />} onClick={() => setAlta(true)}>
          Nueva cuenta
        </Button>
      }
    >
      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}

      <FilaKpis>
        {cargando ? (
          <KpisEsqueleto n={4} />
        ) : (
          <>
            <Kpi
              etiqueta="Cuentas con acceso"
              valor={conteos.activos}
              ayuda={`de ${todos.length} dadas de alta`}
              icono={<BadgeIcon fontSize="small" />}
              alPulsar={() => verLista({ estado: 'activas' })}
              etiquetaEnlace="Ver las cuentas con acceso"
            />
            <Kpi
              etiqueta="Con administración"
              valor={conteos.administradores}
              ayuda={
                conteos.administradores === 1
                  ? 'solo una: si se pierde, nadie más gestiona usuarios'
                  : 'pueden gestionar usuarios y bitácora'
              }
              tono={conteos.administradores === 1 ? 'aviso' : 'neutro'}
              icono={<AdminPanelSettingsIcon fontSize="small" />}
              detalle="El sistema impide quitar el rol o desactivar al último administrador activo del plantel."
              alPulsar={() => verLista({ rol: 'ADMIN', estado: 'activas' })}
              etiquetaEnlace="Ver las cuentas con administración"
            />
            <Kpi
              etiqueta="Sin estrenar"
              valor={conteos.sinEstrenar}
              ayuda="cuentas activas que nunca han entrado"
              icono={<HelpOutlineIcon fontSize="small" />}
              detalle="Suele significar que la contraseña temporal no llegó a su destinatario."
              alPulsar={() => verLista({ estado: 'sin-estrenar' })}
              etiquetaEnlace="Ver las cuentas sin estrenar"
            />
            <Kpi
              etiqueta="Sin acceso"
              valor={conteos.inactivos}
              ayuda="desactivadas, no borradas"
              icono={<PersonOffIcon fontSize="small" />}
              detalle="Las cuentas no se borran nunca: si desaparecieran, la bitácora quedaría con huecos."
              alPulsar={() => verLista({ estado: 'sin-acceso' })}
              etiquetaEnlace="Ver las cuentas sin acceso"
            />
          </>
        )}
      </FilaKpis>

      {/* Mientras llega la lista, UN solo bloque en lugar del aviso, la barra y la tabla: al llegar los datos se quita
          y entran nodos nuevos. Con la tabla ya pintada en esqueleto, el aviso y la barra la empujaban 200 px (CLS 0.24). */}
      {cargando ? (
        <Cargando etiqueta="Cargando las cuentas…" alto={420} />
      ) : (
        <>
        {conteos.administradores === 1 && !cargando && (
          <Alert severity="warning">
            Solo hay una cuenta con administración en el plantel. Si se pierde el acceso a ella,
            nadie podrá dar de alta usuarios ni consultar la bitácora sin soporte. Nombra a una
            segunda persona.
          </Alert>
        )}

        {!cargando && todos.length > 0 && (
          <BarraUsuarios
            filtro={filtro}
            onCambio={setFiltro}
            roles={roles}
            conteoEstado={conteoEstado}
            mostrando={filtrados.length}
            total={todos.length}
            onExportar={exportar}
          />
        )}

        {esTelefono && !cargando ? (
          <TarjetasUsuarios
            filas={filtrados}
            yoId={yo?.id ?? null}
            controlAcceso={controlAcceso}
            acciones={accionesDe}
            vacio={
              hayFiltro(filtro) && todos.length > 0
                ? 'Ninguna cuenta coincide. Prueba con otra palabra o quita los filtros.'
                : 'Aquí aparecerán las personas del plantel que entran al panel.'
            }
          />
        ) : (
        <Tabla
          filas={filtrados}
          columnas={columnas}
          cargando={cargando}
          secundarias={SECUNDARIAS}
          etiqueta="Cuentas del panel"
          porPagina={25}
          /* Dos renglones por persona (nombre y correo): a 40 px se encimaban. */
          alto={56 + Math.min(Math.max(filtrados.length, cargando ? 5 : 1), 25) * 58 + 52}
          extra={{ density: 'standard', rowHeight: 58 }}
          vacio={
            hayFiltro(filtro) && todos.length > 0
              ? {
                  titulo: 'Ninguna cuenta coincide',
                  descripcion: 'Prueba con otra palabra o quita los filtros.',
                  accion: (
                    <Button size="small" onClick={() => setFiltro(FILTRO_INICIAL)}>
                      Quitar filtros
                    </Button>
                  ),
                }
              : {
                  titulo: 'Ninguna cuenta todavía',
                  descripcion: 'Aquí aparecerán las personas del plantel que entran al panel.',
                }
          }
        />
        )}
        </>
      )}

      <DialogoAlta
        abierto={alta}
        guardando={guardando}
        puedeCrearSuper={permisos.esSuperAdmin}
        onCerrar={() => setAlta(false)}
        onCrear={(d) => void crear(d)}
      />

      <DialogoEditar
        usuario={editando}
        tenantId={tenantId ?? null}
        guardando={guardando}
        puedeCambiarRol={reglasEditando?.cambiarRol ?? false}
        porQueNo={reglasEditando?.porQueNo ?? null}
        onCerrar={() => setEditando(null)}
        onGuardar={(cambios) => editando && void guardarEdicion(editando, cambios)}
      />

      <DialogoPassword
        usuario={cambiandoPassword}
        guardando={guardando}
        onCerrar={() => setCambiandoPassword(null)}
        onRestablecer={(p) => cambiandoPassword && void restablecer(cambiandoPassword, p)}
      />
    </Pagina>
  );
}
