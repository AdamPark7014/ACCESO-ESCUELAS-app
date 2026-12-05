'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
  useMediaQuery,
} from '@mui/material';
import HistoryIcon from '@mui/icons-material/History';
import FilterAltOffIcon from '@mui/icons-material/FilterAltOff';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import type { EntradaBitacora } from '@escuela/dominio';

import {
  Cargando,
  EstadoError,
  EstadoVacio,
  Iniciales,
  Pagina,
  Tabla,
  rolLegible,
  useAviso,
  usePermisos,
  type GridColDef,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import {
  MAX_POR_PAGINA_BITACORA,
  gobiernoBitacora,
  gobiernoUsuarios,
  type Rol,
  type UsuarioDelPanel,
} from '../../lib/api';
import { numero } from '../../lib/formato';
import { fechaEscolarDeHoy } from '../../lib/reloj';
import { aCsv, descargarCsv, nombreDeArchivo, type ColumnaCsv } from '../alumnos/_piezas/csv';
import { ListaMovilBitacora } from './_piezas/lista-movil';
import { RANGOS, rangoActivo, rangoDe, rangoInvalido } from './_piezas/rangos';

/** Tope de la exportación: diez páginas del máximo del servidor. */
const TOPE_EXPORTAR = 5000;

import {
  COLOR_GRAVEDAD,
  FAMILIAS,
  accionLegible,
  aIsoConOffset,
  cuandoCompleto,
  cuandoLegible,
  gravedadDe,
  resultadoLegible,
} from './_piezas/acciones';

/**
 * Bitácora — quién hizo qué en el panel.
 *
 * ── Lo que había ──
 *
 * `porPagina=200` en la primera petición y las doscientas filas pintadas de
 * golpe, sin filtros salvo un interruptor de «solo fallos». Con un plantel en
 * marcha eso son doscientos renglones que tapan justo lo que se venía a
 * buscar, y cada recarga arrastra el lote entero por la red.
 *
 * Lo llamativo es que **este es el único endpoint del sistema con paginación
 * de servidor de verdad** —`pagina`, `porPagina`, `total`— y con filtros por
 * usuario, por acción, por rango de fechas y por fallo. Todo eso estaba
 * escrito y sin usar.
 *
 * ── Lo que hace esta ──
 *
 * Pide 25 filas, las que caben en una pantalla, y deja al servidor el corte.
 * Los cinco filtros de la API son cinco controles, y el de acción va por
 * familias («Puertas», «Cuentas del panel») en vez de por prefijo tecleado.
 * Cada renglón se abre y enseña el registro completo; el método y la ruta
 * quedan en «detalle técnico», que es donde le sirven a quien abre un ticket
 * y donde no estorban a quien está auditando.
 */

interface Filtros {
  accion: string;
  usuarioId: string;
  desde: string;
  hasta: string;
  soloFallos: boolean;
}

const SIN_FILTROS: Filtros = {
  accion: '',
  usuarioId: '',
  desde: '',
  hasta: '',
  soloFallos: false,
};

/** Columnas que se esconden cuando la tabla no cabe en su tarjeta (la primera, primero): ver `Tabla`. */
const SECUNDARIAS = ['duracionMs', 'exito'] as const;

export default function BitacoraPage() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const tenantId = yo?.tenantId ?? null;

  const [filtros, setFiltros] = React.useState<Filtros>(SIN_FILTROS);
  const [pagina, setPagina] = React.useState(0); // base 0: el DataGrid cuenta así
  const [porPagina, setPorPagina] = React.useState(25);
  const [datos, setDatos] = React.useState<{ total: number; lista: EntradaBitacora[] } | null>(null);
  const [cargando, setCargando] = React.useState(true);
  const [error, setError] = React.useState<unknown>(null);
  const [abierta, setAbierta] = React.useState<EntradaBitacora | null>(null);
  const [personas, setPersonas] = React.useState<UsuarioDelPanel[]>([]);

  /**
   * El desplegable de personas sale de la lista de usuarios, que pide el mismo
   * rol que la bitácora (`@Roles('ADMIN')`). Filtrar por `usuarioId` tecleado
   * a mano sería pedirle a alguien que copie un identificador de la base.
   */
  React.useEffect(() => {
    if (!tenantId) return;
    gobiernoUsuarios
      .listar(tenantId)
      .then(setPersonas)
      .catch(() => setPersonas([]));
  }, [tenantId]);

  const aviso = useAviso();
  const esTelefono = useMediaQuery('(max-width:599.95px)');
  const [exportando, setExportando] = React.useState(false);
  const hoy = fechaEscolarDeHoy();
  const fechasMal = rangoInvalido(filtros.desde, filtros.hasta);

  const consultar = React.useCallback(async () => {
    /* Un rango al revés no se manda: el servidor contestaría «nada» y la
       pantalla lo pintaría como bitácora vacía. El campo ya dice qué pasa. */
    if (rangoInvalido(filtros.desde, filtros.hasta)) {
      setCargando(false);
      setDatos({ total: 0, lista: [] });
      return;
    }
    setCargando(true);
    setError(null);
    try {
      const r = await gobiernoBitacora.consultar({
        accion: filtros.accion || undefined,
        usuarioId: filtros.usuarioId || undefined,
        desde: filtros.desde ? aIsoConOffset(filtros.desde, 'inicio') : undefined,
        hasta: filtros.hasta ? aIsoConOffset(filtros.hasta, 'fin') : undefined,
        soloFallos: filtros.soloFallos || undefined,
        pagina: pagina + 1,
        porPagina,
      });
      setDatos({ total: r.total, lista: r.lista });
    } catch (e) {
      setError(e);
      setDatos({ total: 0, lista: [] });
    } finally {
      setCargando(false);
    }
  }, [filtros, pagina, porPagina]);

  React.useEffect(() => {
    void consultar();
  }, [consultar]);

  /**
   * Exporta TODO lo que cumple los filtros, no solo la página a la vista: va
   * pidiendo páginas de 500 (el tope del servidor) hasta `TOPE_EXPORTAR`. El
   * detalle ya viene redactado por el servidor (`redact.ts`); aquí no se
   * agrega nada que la pantalla no enseñe.
   */
  async function exportar() {
    if (fechasMal) return;
    setExportando(true);
    try {
      const filas: EntradaBitacora[] = [];
      let total = Infinity;
      for (let p = 1; filas.length < Math.min(total, TOPE_EXPORTAR); p++) {
        const r = await gobiernoBitacora.consultar({
          accion: filtros.accion || undefined,
          usuarioId: filtros.usuarioId || undefined,
          desde: filtros.desde ? aIsoConOffset(filtros.desde, 'inicio') : undefined,
          hasta: filtros.hasta ? aIsoConOffset(filtros.hasta, 'fin') : undefined,
          soloFallos: filtros.soloFallos || undefined,
          pagina: p,
          porPagina: MAX_POR_PAGINA_BITACORA,
        });
        total = r.total;
        filas.push(...r.lista);
        if (r.lista.length === 0) break;
      }
      const recorte = filas.slice(0, TOPE_EXPORTAR);
      const columnasCsv: ColumnaCsv<EntradaBitacora>[] = [
        { titulo: 'Cuándo', valor: (e) => cuandoCompleto(e.ocurrioEn) },
        { titulo: 'Instante (ISO)', valor: (e) => e.ocurrioEn },
        { titulo: 'Qué se hizo', valor: (e) => accionLegible(e.accion) },
        { titulo: 'Acción (clave)', valor: (e) => e.accion },
        { titulo: 'Quién', valor: (e) => e.usuarioEmail ?? 'Sin sesión' },
        { titulo: 'Rol', valor: (e) => e.usuarioRol ?? '' },
        { titulo: 'Resultado', valor: (e) => resultadoLegible(e.codigo, e.exito) },
        { titulo: 'Código', valor: (e) => e.codigo },
        { titulo: 'Tardó (ms)', valor: (e) => e.duracionMs },
        { titulo: 'Método', valor: (e) => e.metodo },
        { titulo: 'Ruta', valor: (e) => e.ruta },
      ];
      descargarCsv(
        nombreDeArchivo('bitacora', filtros.desde || null, filtros.hasta || hoy),
        aCsv(columnasCsv, recorte),
      );
      if (total > TOPE_EXPORTAR) {
        aviso.info(
          `Se exportaron los ${numero(TOPE_EXPORTAR)} registros más recientes de ${numero(total)}. Acota las fechas para bajar el resto.`,
        );
      } else {
        aviso.exito(`Listo: ${numero(recorte.length)} registros en el archivo.`);
      }
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setExportando(false);
    }
  }

  function fijar(cambio: Partial<Filtros>) {
    // Cualquier cambio de filtro vuelve a la primera página: quedarse en la
    // cuatro con un filtro nuevo enseña un vacío que parece un error.
    setPagina(0);
    setFiltros((f) => ({ ...f, ...cambio }));
  }

  const hayFiltros =
    filtros.accion !== '' ||
    filtros.usuarioId !== '' ||
    filtros.desde !== '' ||
    filtros.hasta !== '' ||
    filtros.soloFallos;

  const columnas: GridColDef<EntradaBitacora>[] = [
    {
      field: 'ocurrioEn',
      headerName: 'Cuándo',
      // 190 y no 155: con el año dentro («4 sep 2026, 20:31:45») la marca de
      // tiempo se cortaba a mitad de la hora, que en una bitácora es el dato.
      width: 210,
      renderCell: (p) => (
        <Typography variant="body2" className="ae-cifras" noWrap title={cuandoLegible(p.row.ocurrioEn)}>
          {cuandoLegible(p.row.ocurrioEn)}
        </Typography>
      ),
    },
    {
      field: 'accion',
      headerName: 'Qué se hizo',
      flex: 1,
      minWidth: 260,
      renderCell: (p) => {
        const g = gravedadDe(p.row);
        return (
          <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
            <Box
              aria-hidden
              sx={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                flexShrink: 0,
                bgcolor: COLOR_GRAVEDAD[g],
              }}
            />
            <Typography variant="body2" noWrap title={accionLegible(p.row.accion)}>
              {accionLegible(p.row.accion)}
            </Typography>
          </Stack>
        );
      },
    },
    {
      field: 'usuarioEmail',
      headerName: 'Quién',
      width: 220,
      renderCell: (p) =>
        p.row.usuarioEmail ? (
          <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
            <Iniciales nombre={p.row.usuarioEmail} tamano={24} />
            <Typography variant="body2" noWrap title={p.row.usuarioEmail}>
              {p.row.usuarioEmail}
            </Typography>
          </Stack>
        ) : (
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
            Sin sesión
          </Typography>
        ),
    },
    {
      field: 'exito',
      headerName: 'Resultado',
      width: 170,
      renderCell: (p) => (
        <Chip
          size="small"
          variant="outlined"
          label={resultadoLegible(p.row.codigo, p.row.exito)}
          sx={{
            color: p.row.exito ? 'var(--ae-texto-suave)' : 'var(--ae-acceso-denegado)',
            borderColor: p.row.exito ? 'var(--ae-borde)' : 'var(--ae-acceso-denegado)',
          }}
        />
      ),
    },
    {
      field: 'duracionMs',
      headerName: 'Tardó',
      width: 90,
      type: 'number',
      align: 'left',
      headerAlign: 'left',
      renderCell: (p) => <span className="ae-cifras">{p.row.duracionMs} ms</span>,
    },
  ];

  if (!permisos.puedeVerBitacora) {
    return (
      <Pagina titulo="Bitácora">
        <EstadoVacio
          titulo="Esta pantalla no es para tu rol"
          descripcion="La bitácora registra quién hizo qué en el panel y solo la consulta el rol de administración."
          icono={<HistoryIcon />}
        />
      </Pagina>
    );
  }

  const total = datos?.total ?? 0;

  return (
    <Pagina
      titulo="Bitácora"
      descripcion="Quién hizo qué desde el panel, con su hora y su resultado. Hik-Connect registra que la puerta se abrió; esto registra quién la mandó abrir."
    >
      {error != null && <EstadoError error={error} onReintentar={() => void consultar()} />}

      <Card component="search" aria-label="Filtros de la bitácora">
        <CardContent>
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              gridTemplateColumns: {
                xs: '1fr',
                sm: 'repeat(2, minmax(0, 1fr))',
                lg: 'repeat(4, minmax(0, 1fr))',
              },
            }}
          >
            <TextField
              select
              size="small"
              label="Qué se hizo"
              value={filtros.accion}
              onChange={(e) => fijar({ accion: e.target.value })}
              helperText="Agrupado por familia de acciones"
            >
              <MenuItem value="">Todo</MenuItem>
              {FAMILIAS.map((f) => (
                <MenuItem key={f.prefijo} value={f.prefijo}>
                  {f.etiqueta}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              select
              size="small"
              label="Quién"
              value={filtros.usuarioId}
              onChange={(e) => fijar({ usuarioId: e.target.value })}
              helperText="Solo cuentas del panel de este plantel"
            >
              <MenuItem value="">Cualquiera</MenuItem>
              {personas.map((u) => (
                <MenuItem key={u.id} value={u.id}>
                  {u.nombre}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              type="date"
              size="small"
              label="Desde"
              value={filtros.desde}
              onChange={(e) => fijar({ desde: e.target.value })}
              InputLabelProps={{ shrink: true }}
              inputProps={{ max: filtros.hasta || hoy }}
              error={fechasMal}
              helperText={fechasMal ? 'Tiene que ser antes de «Hasta»' : ' '}
            />

            <TextField
              type="date"
              size="small"
              label="Hasta"
              value={filtros.hasta}
              onChange={(e) => fijar({ hasta: e.target.value })}
              InputLabelProps={{ shrink: true }}
              inputProps={{ min: filtros.desde || undefined, max: hoy }}
              helperText="Incluye el día entero"
            />
          </Box>

          <Stack
            direction="row"
            spacing={1}
            useFlexGap
            sx={{ flexWrap: 'wrap', rowGap: 1, mt: 1.5 }}
            role="group"
            aria-label="Rango rápido de fechas"
          >
            {RANGOS.map((r) => {
              const activo = rangoActivo(filtros.desde, filtros.hasta, hoy) === r.id;
              return (
                <Chip
                  key={r.id}
                  label={r.etiqueta}
                  size="small"
                  color={activo ? 'primary' : 'default'}
                  variant={activo ? 'filled' : 'outlined'}
                  aria-pressed={activo}
                  onClick={() => fijar(activo ? { desde: '', hasta: '' } : rangoDe(r.id, hoy))}
                />
              );
            })}
          </Stack>

          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={2}
            alignItems={{ sm: 'center' }}
            justifyContent="space-between"
            sx={{ mt: 1 }}
          >
            <FormControlLabel
              control={
                <Switch
                  checked={filtros.soloFallos}
                  onChange={(e) => fijar({ soloFallos: e.target.checked })}
                />
              }
              label="Solo lo que no salió"
            />
            <Stack direction="row" spacing={2} alignItems="center">
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                {cargando
                  ? 'Contando…'
                  : `${numero(total)} ${total === 1 ? 'registro' : 'registros'}${hayFiltros ? ' con estos filtros' : ''}`}
              </Typography>
              <Button
                size="small"
                variant="outlined"
                startIcon={<FileDownloadOutlinedIcon />}
                onClick={() => void exportar()}
                disabled={exportando || cargando || total === 0 || fechasMal}
              >
                {exportando ? 'Preparando…' : 'Exportar CSV'}
              </Button>
              {hayFiltros && (
                <Button
                  size="small"
                  startIcon={<FilterAltOffIcon />}
                  onClick={() => {
                    setPagina(0);
                    setFiltros(SIN_FILTROS);
                  }}
                >
                  Quitar filtros
                </Button>
              )}
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      {esTelefono ? (
        <ListaMovilBitacora
          filas={datos?.lista ?? []}
          cargando={cargando}
          total={total}
          pagina={pagina}
          porPagina={porPagina}
          onPagina={setPagina}
          onAbrir={setAbierta}
          vacio={
            <EstadoVacio
              titulo={hayFiltros ? 'Nada con estos filtros' : 'La bitácora está vacía'}
              descripcion={
                hayFiltros
                  ? 'Prueba a ampliar el rango de fechas o a quitar el filtro de persona.'
                  : 'Todavía no se ha hecho nada desde el panel que merezca quedar registrado.'
              }
              accion={
                hayFiltros ? (
                  <Button variant="outlined" onClick={() => fijar(SIN_FILTROS)}>
                    Quitar filtros
                  </Button>
                ) : undefined
              }
            />
          }
        />
      ) : datos === null ? (
        /* La primera vez, UN bloque del alto de una página y no una tabla de cinco renglones: al llegar los movimientos la tabla
           crecía veinte renglones y su pie, que ya estaba pintado, se iba de la pantalla (CLS 0.11 a 1920, 0.15 a 1366 con la API lenta). */
        <Cargando etiqueta="Cargando los movimientos…" alto={520} />
      ) : (
      <Tabla
        filas={datos?.lista ?? []}
        columnas={columnas}
        cargando={cargando}
        secundarias={SECUNDARIAS}
        etiqueta="Movimientos del panel"
        porPagina={porPagina}
        onClicFila={(f) => setAbierta(f)}
        vacio={{
          titulo: hayFiltros ? 'Nada con estos filtros' : 'La bitácora está vacía',
          descripcion: hayFiltros
            ? 'Prueba a ampliar el rango de fechas o a quitar el filtro de persona.'
            : 'Todavía no se ha hecho nada desde el panel que merezca quedar registrado.',
          accion: hayFiltros ? (
            <Button variant="outlined" onClick={() => setFiltros(SIN_FILTROS)}>
              Quitar filtros
            </Button>
          ) : undefined,
        }}
        extra={{
          // Paginación de SERVIDOR: el DataGrid no tiene la lista entera, solo
          // la página, así que hay que decirle cuántas filas hay en total o
          // creerá que solo existen estas veinticinco.
          paginationMode: 'server',
          rowCount: total,
          paginationModel: { page: pagina, pageSize: porPagina },
          onPaginationModelChange: (m) => {
            setPagina(m.page);
            setPorPagina(m.pageSize);
          },
          pageSizeOptions: [25, 50, 100],
        }}
      />
      )}

      <Detalle entrada={abierta} onCerrar={() => setAbierta(null)} />
    </Pagina>
  );
}

/**
 * Un registro entero.
 *
 * El método y la ruta van al final y plegados. No es pudor: en una bitácora de
 * seguridad son datos reales y quien abre un ticket con soporte los necesita.
 * Pero quien audita busca «quién abrió la puerta principal el martes», y para
 * eso `POST /api/accesos/abrir` no aporta nada y sí ocupa la primera línea.
 */
function Detalle({
  entrada,
  onCerrar,
}: {
  entrada: EntradaBitacora | null;
  onCerrar: () => void;
}) {
  if (!entrada) return null;
  const g = gravedadDe(entrada);

  return (
    <Dialog open onClose={onCerrar} fullWidth maxWidth="sm" scroll="paper">
      <DialogTitle>{accionLegible(entrada.accion)}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {!entrada.exito && (
            <Alert severity="warning">
              No se llegó a hacer: {resultadoLegible(entrada.codigo, false).toLowerCase()}.
            </Alert>
          )}

          <Dato etiqueta="Cuándo">{cuandoCompleto(entrada.ocurrioEn)}</Dato>
          <Dato etiqueta="Quién">
            {entrada.usuarioEmail ?? 'Nadie con sesión iniciada'}
            {/* `entrada.usuarioRol` viene como la constante de la base
                (`SUPER_ADMIN`, `RECEPCION`). En minúsculas seguía siendo
                vocabulario de programador: «super_admin» no se lo dice a
                nadie. Se traduce con el `rolLegible` de `components/ui`, el
                mismo que rotula al usuario de la barra lateral y el que hay
                detrás de las etiquetas de Usuarios, para que el chasis, la
                administración de cuentas y la auditoría no usen tres nombres
                distintos para la misma persona.

                Llega como `string` y no como `Rol` (así lo declara la
                entidad); si el servidor añadiera un rol que aquí no está,
                `rolLegible` lo devuelve tal cual en vez de inventarle una
                etiqueta. */}
            {entrada.usuarioRol ? ` · ${rolLegible(entrada.usuarioRol as Rol)}` : ''}
          </Dato>
          <Dato etiqueta="Resultado">
            {resultadoLegible(entrada.codigo, entrada.exito)} · tardó {entrada.duracionMs} ms
          </Dato>
          <Dato etiqueta="Desde dónde">
            {entrada.ip ?? 'sin dirección registrada'}
            {entrada.userAgent ? ` · ${entrada.userAgent}` : ''}
          </Dato>

          {entrada.detalle && Object.keys(entrada.detalle).length > 0 && (
            <Box>
              <Typography variant="overline" sx={{ color: 'var(--ae-texto-tenue)' }}>
                Qué se envió
              </Typography>
              <Typography variant="caption" display="block" sx={{ color: 'var(--ae-texto-suave)', mb: 0.5 }}>
                Se guarda ya depurado: aquí nunca hay contraseñas, credenciales ni
                códigos QR.
              </Typography>
              <Box
                component="pre"
                className="ae-scroll-fino"
                sx={{
                  m: 0,
                  p: 1.5,
                  borderRadius: 'var(--ae-radio-sm)',
                  bgcolor: 'var(--ae-superficie-hundida)',
                  fontFamily: 'var(--ae-fuente-mono)',
                  fontSize: 'var(--ae-texto-xs)',
                  overflowX: 'auto',
                }}
              >
                {JSON.stringify(entrada.detalle, null, 2)}
              </Box>
            </Box>
          )}

          <Box
            component="details"
            sx={{ fontSize: 'var(--ae-texto-xs)', color: 'var(--ae-texto-tenue)' }}
          >
            <Box component="summary" sx={{ cursor: 'pointer' }}>
              Detalle técnico
            </Box>
            <Box component="code" sx={{ display: 'block', mt: 0.5, wordBreak: 'break-all' }}>
              {entrada.metodo} {entrada.ruta} · HTTP {entrada.codigo} · acción «{entrada.accion}»
            </Box>
          </Box>

          <Typography variant="caption" sx={{ color: COLOR_GRAVEDAD[g] }}>
            {g === 'fallo'
              ? 'Marcado como fallo: aparece con el filtro «solo lo que no salió».'
              : g === 'sensible'
                ? 'Movimiento sensible: cambia quién entra o qué puerta se abre.'
                : 'Movimiento ordinario.'}
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar} variant="contained">
          Cerrar
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function Dato({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <Box>
      <Typography variant="overline" sx={{ color: 'var(--ae-texto-tenue)' }}>
        {etiqueta}
      </Typography>
      <Typography variant="body2" sx={{ wordBreak: 'break-word' }}>
        {children}
      </Typography>
    </Box>
  );
}
