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
} from '@mui/material';
import PersonAddAlt1Icon from '@mui/icons-material/PersonAddAlt1';
import EditIcon from '@mui/icons-material/Edit';
import KeyIcon from '@mui/icons-material/Key';
import BadgeIcon from '@mui/icons-material/Badge';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import PersonOffIcon from '@mui/icons-material/PersonOff';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';

import {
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
            <Typography variant="caption" noWrap sx={{ color: 'var(--ae-texto-tenue)' }}>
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
      renderCell: (p) => {
        const reglas = puedeUsuario(p.row, quien, todos);
        // Reactivar nunca está prohibido; lo que las reglas frenan es apagar.
        const bloqueado = p.row.activo && !reglas.desactivar;
        const control = (
          <Switch
            size="small"
            checked={p.row.activo}
            disabled={bloqueado || guardando}
            onChange={(e) => void cambiarActivo(p.row, e.target.checked)}
            inputProps={{ 'aria-label': `Acceso de ${p.row.nombre}` }}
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
      },
    },
    {
      field: 'acciones',
      headerName: 'Gestionar',
      width: 120,
      sortable: false,
      align: 'right',
      headerAlign: 'right',
      renderCell: (p) => {
        const reglas = puedeUsuario(p.row, quien, todos);
        return (
          <Stack direction="row" spacing={0.5}>
            <Tooltip title="Cambiar el nombre o el rol">
              <IconButton size="small" onClick={() => setEditando(p.row)} aria-label={`Editar a ${p.row.nombre}`}>
                <EditIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={reglas.restablecer ? 'Restablecer la contraseña' : (reglas.porQueNo ?? '')}>
              <span>
                <IconButton
                  size="small"
                  disabled={!reglas.restablecer}
                  onClick={() => setCambiandoPassword(p.row)}
                  aria-label={`Restablecer la contraseña de ${p.row.nombre}`}
                >
                  <KeyIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
        );
      },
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
            />
            <Kpi
              etiqueta="Sin estrenar"
              valor={conteos.sinEstrenar}
              ayuda="cuentas activas que nunca han entrado"
              icono={<HelpOutlineIcon fontSize="small" />}
              detalle="Suele significar que la contraseña temporal no llegó a su destinatario."
            />
            <Kpi
              etiqueta="Sin acceso"
              valor={conteos.inactivos}
              ayuda="desactivadas, no borradas"
              icono={<PersonOffIcon fontSize="small" />}
              detalle="Las cuentas no se borran nunca: si desaparecieran, la bitácora quedaría con huecos."
            />
          </>
        )}
      </FilaKpis>

      {conteos.administradores === 1 && !cargando && (
        <Alert severity="warning">
          Solo hay una cuenta con administración en el plantel. Si se pierde el acceso a ella,
          nadie podrá dar de alta usuarios ni consultar la bitácora sin soporte. Nombra a una
          segunda persona.
        </Alert>
      )}

      <Tabla
        filas={todos}
        columnas={columnas}
        cargando={cargando}
        etiqueta="Cuentas del panel"
        porPagina={25}
        vacio={{
          titulo: 'Ninguna cuenta todavía',
          descripcion: 'Aquí aparecerán las personas del plantel que entran al panel.',
        }}
      />

      <DialogoAlta
        abierto={alta}
        guardando={guardando}
        puedeCrearSuper={permisos.esSuperAdmin}
        onCerrar={() => setAlta(false)}
        onCrear={(d) => void crear(d)}
      />

      <DialogoEditar
        usuario={editando}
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
