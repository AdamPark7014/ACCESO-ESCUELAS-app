'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Chip,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import PrintIcon from '@mui/icons-material/PrintOutlined';
import ReceiptIcon from '@mui/icons-material/ReceiptLongOutlined';

import {
  EstadoError,
  EstadoVacio,
  FilasEsqueleto,
  SoloLector,
  useAviso,
  useConfirmar,
  usePermisos,
} from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import {
  colegiaturas,
  type MedioColegio,
  type PagoDeCaja,
  type PaginaDePagosCaja,
} from '../../../lib/api';
import { pesos } from '../../../lib/formato';
import { fechaEscolarDeHoy } from '../../../lib/reloj';
import {
  ETIQUETA_RANGO,
  cuantosCobros,
  filtrosAConsulta,
  filtrosIniciales,
  hayFiltros,
  rangoActivo,
  rangoRapido,
  resumenDeAlumnos,
  resumenDeConceptos,
  textoDePagina,
  type FiltrosPagos,
  type RangoRapido,
} from './caja-filtros';
import { ETIQUETA_MEDIO, fechaYHoraCorta } from './etiquetas';
import { DialogoRecibo } from './recibo';

/* ══════════════════════════════════════════════════════════════════════════
   CAJA · PAGOS — el historial de lo cobrado

   La cajera (o administración) encuentra un cobro por día, medio, quién lo
   cobró, alumno o folio; vuelve a imprimir su recibo y, si se equivocó, lo
   anula con motivo (el pago NO se borra: queda ANULADO con quién y por qué).
   Anular es solo de administración (capacidad `puedeAnularCobros`); lo demás
   lo decide el servidor y llega en cada fila (`puedeAnular`). Aquí solo se pinta.
   ══════════════════════════════════════════════════════════════════════════ */

const POR_PAGINA = 25;

/** Anular un cobro: pide el motivo, avisa y deja que la pantalla se refresque. */
export function useAnularCobro(tenantId: string | null, alAnular: () => void) {
  const confirmar = useConfirmar();
  const aviso = useAviso();
  return React.useCallback(
    async (p: PagoDeCaja) => {
      if (!tenantId) return;
      const r = await confirmar({
        titulo: `Anular el recibo ${p.folio ?? ''}`.trim(),
        descripcion: (
          <>
            Se anulan <strong className="ae-cifras">{pesos(p.montoCentavos)}</strong> cobrados en{' '}
            {ETIQUETA_MEDIO[p.medio].toLowerCase()} a {resumenDeAlumnos(p.alumnos)}. Los cargos (
            {resumenDeConceptos(p.conceptos)}) vuelven a deberse. El recibo queda en el historial como
            ANULADO, con tu nombre y el motivo.
          </>
        ),
        textoConfirmar: 'Anular cobro',
        destructivo: true,
        exigeMotivo: true,
        minimoMotivo: 8,
        etiquetaMotivo: 'Motivo de la anulación (queda en la bitácora)',
      });
      if (!r.confirmado) return;
      try {
        const res = await colegiaturas.anular(tenantId, p.id, r.motivo);
        aviso.exito(
          `${res.folio ?? 'El recibo'} quedó anulado. ${res.cargosReabiertos} ${
            res.cargosReabiertos === 1 ? 'cargo vuelve' : 'cargos vuelven'
          } a pendiente.`,
          'Cobro anulado',
        );
        alAnular();
      } catch (e) {
        aviso.desdeError(e);
      }
    },
    [tenantId, confirmar, aviso, alAnular],
  );
}

/**
 * Tabla densa de ERP (Odoo, ERPNext): relleno en la rejilla de 4 px y dos líneas de 14 px en 43 px de alto
 * (el canon pide filas de 32 a 44 px). `fixed` hace que cada columna mida lo que dice el `colgroup` y que lo
 * largo se corte con «…» dentro de su celda en vez de empujar a la vecina o a la página.
 */
const TABLA_DE_PAGOS = {
  tableLayout: 'fixed',
  '& .MuiTableCell-root': { px: 1.5, py: 0.5, overflow: 'hidden' },
  '& .MuiTableCell-head': { py: 1 },
} as const;
const LINEA_DE_TABLA = { fontSize: 'var(--ae-texto-sm)', lineHeight: '17px' } as const;

/** «Terminal en caja · ref. VOUCHER 481516». */
function medioYReferencia(p: PagoDeCaja): string {
  return `${ETIQUETA_MEDIO[p.medio]}${p.referencia ? ` · ref. ${p.referencia}` : ''}`;
}

/** «Anulado por Ana: se cobró al alumno equivocado». */
function textoDeAnulacion(p: PagoDeCaja): string {
  const a = p.anulacion;
  if (!a) return '';
  return `Anulado${a.por?.nombre ? ` por ${a.por.nombre}` : ''}${a.motivo ? `: ${a.motivo}` : ''}`;
}

/**
 * «Anulado» con palabra y color: nunca solo color. En el corte de un día, un cobro que se anuló DESPUÉS
 * sigue contando ese día y se marca «Anulado después».
 */
export function EstadoDelPago({ p }: { p: PagoDeCaja & { anuladoDespues?: boolean } }) {
  if (p.estado !== 'ANULADO') return null;
  return <Chip size="small" color="error" label={p.anuladoDespues ? 'Anulado después' : 'Anulado'} />;
}

/** Quién cobró: nombre en ventanilla, «En línea» si pagó la familia en la pasarela. */
export function Cobro({ p }: { p: PagoDeCaja }) {
  if (p.cajero) return <>{p.cajero.nombre ?? 'Cajera'}</>;
  return <>En línea</>;
}

function AccionesDelPago({
  p,
  onRecibo,
  onAnular,
  enTabla = false,
}: {
  p: PagoDeCaja;
  onRecibo: (p: PagoDeCaja) => void;
  onAnular: (p: PagoDeCaja) => void;
  /** En la tabla los botones van en un renglón; en la lista del teléfono pueden pasar al siguiente. */
  enTabla?: boolean;
}) {
  // Solo administración anula (Adam, 05-12-2026). La capacidad lo dice antes de pedir nada; la fila trae
  // además lo que decide el servidor (cobro ya anulado, pago en línea). Nadie ve un botón que se le niegue,
  // ni apagado: al tacto no hay «pasar el ratón»; el porqué va una sola vez arriba de la lista (VistaPagos).
  const permisos = usePermisos();
  const puedeAnular = permisos.puedeAnularCobros && p.puedeAnular;
  return (
    <Stack
      direction="row"
      spacing={0.5}
      alignItems="center"
      justifyContent={enTabla ? 'flex-end' : 'flex-start'}
      sx={{ flexWrap: enTabla ? 'nowrap' : 'wrap', whiteSpace: enTabla ? 'nowrap' : 'normal' }}
    >
      <Button
        size="small"
        startIcon={<PrintIcon />}
        onClick={() => onRecibo(p)}
        aria-label={`Reimprimir el recibo ${p.folio ?? ''}`.trim()}
        disabled={!p.folio}
      >
        Reimprimir
      </Button>
      {puedeAnular && (
        <Button
          size="small"
          color="error"
          onClick={() => onAnular(p)}
          aria-label={`Anular el recibo ${p.folio ?? ''}`.trim()}
        >
          Anular
        </Button>
      )}
    </Stack>
  );
}

/**
 * La lista de cobros: tabla desde 1280 px y renglones de lista en el teléfono y la tableta (con el menú lateral
 * de 264 px, bajo 1280 no caben las columnas sin cortar el texto). La tabla es de columnas fijas: lo largo se
 * corta con «…» y se lee completo en el `title`; nunca se encima con la columna de al lado ni se desplaza de lado.
 */
export function ListaDePagos({
  pagos,
  etiqueta,
  onRecibo,
  onAnular,
}: {
  pagos: ReadonlyArray<PagoDeCaja & { anuladoDespues?: boolean }>;
  etiqueta: string;
  onRecibo: (p: PagoDeCaja) => void;
  onAnular: (p: PagoDeCaja) => void;
}) {
  const tema = useTheme();
  const lista = useMediaQuery(tema.breakpoints.down(1280), { noSsr: true });

  if (lista) {
    return (
      <Paper variant="outlined" component="ul" aria-label={etiqueta} sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {pagos.map((p, i) => (
          <Box
            component="li"
            key={p.id}
            sx={{ px: 2, py: 1.5, borderTop: i ? '1px solid var(--ae-borde)' : 'none' }}
          >
            <Stack direction="row" spacing={1.5} justifyContent="space-between" alignItems="flex-start">
              <Box sx={{ minWidth: 0 }}>
                <Typography fontWeight={600} sx={{ fontSize: 'var(--ae-texto-sm)' }}>
                  {resumenDeAlumnos(p.alumnos)}
                </Typography>
                <Typography sx={{ color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)' }}>
                  {p.folio ?? 'Sin folio'} · {fechaYHoraCorta(p.pagadoEn ?? p.creadoEn)}
                </Typography>
                <Typography sx={{ color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)' }}>
                  {ETIQUETA_MEDIO[p.medio]} · <Cobro p={p} />
                </Typography>
              </Box>
              <Stack alignItems="flex-end" spacing={0.5} sx={{ flexShrink: 0 }}>
                <Typography
                  className="ae-cifras"
                  fontWeight={600}
                  sx={{
                    fontSize: 'var(--ae-texto-sm)',
                    textDecoration: p.estado === 'ANULADO' ? 'line-through' : undefined,
                  }}
                >
                  {pesos(p.montoCentavos)}
                </Typography>
                <EstadoDelPago p={p} />
              </Stack>
            </Stack>
            {p.anulacion && (
              <Typography sx={{ mt: 0.5, color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)' }}>
                {textoDeAnulacion(p)}
              </Typography>
            )}
            <Box sx={{ mt: 0.5 }}>
              <AccionesDelPago p={p} onRecibo={onRecibo} onAnular={onAnular} />
            </Box>
          </Box>
        ))}
      </Paper>
    );
  }

  return (
    <TableContainer component={Paper} variant="outlined">
      <Table size="small" aria-label={etiqueta} sx={TABLA_DE_PAGOS}>
        <colgroup>
          <col style={{ width: 112 }} />
          {/* «28 dic, 11:15 a.m.» mide 111 px más el relleno; con 128 se cortaba en las horas de dos cifras. */}
          <col style={{ width: 144 }} />
          <col />
          <col style={{ width: 248 }} />
          <col style={{ width: 104 }} />
          <col style={{ width: 196 }} />
        </colgroup>
        <TableHead>
          <TableRow sx={{ bgcolor: 'var(--ae-superficie-hundida)' }}>
            <TableCell>Folio</TableCell>
            <TableCell>Fecha y hora</TableCell>
            <TableCell>Alumno y concepto</TableCell>
            <TableCell>Medio y quién cobró</TableCell>
            <TableCell align="right">Importe</TableCell>
            <TableCell align="right">
              <SoloLector>Acciones</SoloLector>
            </TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {pagos.map((p) => (
            <TableRow key={p.id} hover>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                <Typography className="ae-cifras" fontWeight={600} sx={LINEA_DE_TABLA}>
                  {p.folio ?? '—'}
                </Typography>
                <EstadoDelPago p={p} />
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                <Typography noWrap sx={LINEA_DE_TABLA} title={fechaYHoraCorta(p.pagadoEn ?? p.creadoEn)}>
                  {fechaYHoraCorta(p.pagadoEn ?? p.creadoEn)}
                </Typography>
              </TableCell>
              <TableCell>
                <Typography
                  fontWeight={600}
                  noWrap
                  sx={LINEA_DE_TABLA}
                  title={p.alumnos.join(', ')}
                >
                  {resumenDeAlumnos(p.alumnos)}
                </Typography>
                {/* El motivo de una anulación se lee completo: es la explicación de un dinero que ya no está. */}
                <Typography
                  noWrap={!p.anulacion}
                  sx={{ ...LINEA_DE_TABLA, color: 'var(--ae-texto-suave)' }}
                  title={p.anulacion ? textoDeAnulacion(p) : p.conceptos.join(', ')}
                >
                  {p.anulacion ? textoDeAnulacion(p) : resumenDeConceptos(p.conceptos)}
                </Typography>
              </TableCell>
              <TableCell>
                <Typography noWrap sx={LINEA_DE_TABLA} title={medioYReferencia(p)}>
                  {medioYReferencia(p)}
                </Typography>
                <Typography
                  noWrap
                  sx={{ ...LINEA_DE_TABLA, color: 'var(--ae-texto-suave)' }}
                  title={p.cajero?.nombre ?? 'En línea'}
                >
                  <Cobro p={p} />
                </Typography>
              </TableCell>
              <TableCell
                align="right"
                className="ae-cifras"
                sx={{ whiteSpace: 'nowrap', textDecoration: p.estado === 'ANULADO' ? 'line-through' : undefined }}
              >
                {pesos(p.montoCentavos)}
              </TableCell>
              <TableCell align="right">
                <AccionesDelPago p={p} onRecibo={onRecibo} onAnular={onAnular} enTabla />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

export function VistaPagos({ inicial }: { inicial?: Partial<FiltrosPagos> }) {
  const yo = useUsuario();
  const permisos = usePermisos();
  const tenantId = yo?.tenantId ?? null;
  const hoy = React.useMemo(() => fechaEscolarDeHoy(), []);
  const [filtros, setFiltros] = React.useState<FiltrosPagos>(() => filtrosIniciales(hoy, inicial));
  // Lo que se teclea en «Alumno o folio» tarda un momento en volverse filtro (no pide en cada letra).
  const [busqueda, setBusqueda] = React.useState(filtros.q);
  const [pagina, setPagina] = React.useState(1);
  const [datos, setDatos] = React.useState<PaginaDePagosCaja | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [cargando, setCargando] = React.useState(true);
  const [recibo, setRecibo] = React.useState<string | null>(null);
  const pedido = React.useRef(0);

  React.useEffect(() => {
    const id = window.setTimeout(() => {
      setFiltros((f) => (f.q === busqueda ? f : { ...f, q: busqueda }));
      setPagina(1);
    }, 300);
    return () => window.clearTimeout(id);
  }, [busqueda]);

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    const mio = ++pedido.current;
    setCargando(true);
    setError(null);
    try {
      const r = await colegiaturas.pagos(tenantId, filtrosAConsulta(filtros, pagina, POR_PAGINA));
      // Una respuesta vieja (el filtro ya cambió) no pisa a la nueva.
      if (mio === pedido.current) setDatos(r);
    } catch (e) {
      if (mio === pedido.current) setError(e);
    } finally {
      if (mio === pedido.current) setCargando(false);
    }
  }, [tenantId, filtros, pagina]);
  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const anular = useAnularCobro(tenantId, () => void cargar());
  const cambiar = (c: Partial<FiltrosPagos>) => {
    setFiltros((f) => ({ ...f, ...c }));
    setPagina(1);
  };
  const aplicarRango = (r: RangoRapido) => cambiar(rangoRapido(r, hoy));
  const activo = rangoActivo(filtros.desde, filtros.hasta, hoy);
  const quitarFiltros = () => {
    setBusqueda('');
    setFiltros(filtrosIniciales(hoy));
    setPagina(1);
  };
  const cajeros = datos?.cajeros ?? [];

  return (
    <Stack spacing={2}>
      <Paper variant="outlined" sx={{ p: 2 }}>
        <Stack spacing={2}>
          <Stack
            direction="row"
            spacing={1}
            role="group"
            aria-label="Periodo"
            sx={{ flexWrap: 'wrap', gap: 1 }}
          >
            {(Object.keys(ETIQUETA_RANGO) as RangoRapido[]).map((r) => (
              <Chip
                key={r}
                label={ETIQUETA_RANGO[r]}
                clickable
                color={activo === r ? 'primary' : 'default'}
                variant={activo === r ? 'filled' : 'outlined'}
                onClick={() => aplicarRango(r)}
                aria-pressed={activo === r}
              />
            ))}
          </Stack>
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              // Dos columnas desde el teléfono: seis campos uno bajo otro eran media pantalla antes de ver un cobro.
              gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' },
            }}
          >
            <TextField
              label="Desde"
              type="date"
              value={filtros.desde}
              onChange={(e) => cambiar({ desde: e.target.value })}
              InputLabelProps={{ shrink: true }}
              inputProps={{ max: hoy }}
            />
            <TextField
              label="Hasta"
              type="date"
              value={filtros.hasta}
              onChange={(e) => cambiar({ hasta: e.target.value })}
              InputLabelProps={{ shrink: true }}
              inputProps={{ max: hoy }}
            />
            <TextField
              select
              label="Medio de pago"
              value={filtros.medio}
              onChange={(e) => cambiar({ medio: e.target.value as FiltrosPagos['medio'] })}
              SelectProps={{ displayEmpty: true }}
              InputLabelProps={{ shrink: true }}
            >
              <MenuItem value="">Todos</MenuItem>
              {(Object.keys(ETIQUETA_MEDIO) as MedioColegio[]).map((m) => (
                <MenuItem key={m} value={m}>
                  {ETIQUETA_MEDIO[m]}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Estado"
              value={filtros.estado}
              onChange={(e) => cambiar({ estado: e.target.value as FiltrosPagos['estado'] })}
              SelectProps={{ displayEmpty: true }}
              InputLabelProps={{ shrink: true }}
            >
              <MenuItem value="">Todos</MenuItem>
              <MenuItem value="PAGADO">Cobrados</MenuItem>
              <MenuItem value="ANULADO">Anulados</MenuItem>
            </TextField>
            <TextField
              select
              label="Cobró"
              value={filtros.cajeroId}
              onChange={(e) => cambiar({ cajeroId: e.target.value })}
              SelectProps={{ displayEmpty: true }}
              InputLabelProps={{ shrink: true }}
            >
              <MenuItem value="">Todas</MenuItem>
              {cajeros.map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.nombre}
                </MenuItem>
              ))}
              {/* Un filtro que llegó de otra pestaña y la lista todavía no trae a esa persona. */}
              {filtros.cajeroId && !cajeros.some((c) => c.id === filtros.cajeroId) && (
                <MenuItem value={filtros.cajeroId}>Esa persona</MenuItem>
              )}
            </TextField>
            <TextField
              label="Alumno o folio"
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Nombre o folio"
              autoComplete="off"
              inputProps={{ inputMode: 'search', enterKeyHint: 'search', maxLength: 80 }}
              InputLabelProps={{ shrink: true }}
            />
          </Box>
          {hayFiltros(filtros, hoy) && (
            <Box>
              <Button size="small" onClick={quitarFiltros}>
                Quitar filtros
              </Button>
            </Box>
          )}
        </Stack>
      </Paper>

      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}

      {/* El resumen reserva su renglón desde que carga: la lista no salta al llegar. */}
      <Typography
        role="status"
        aria-live="polite"
        sx={{ color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)', minHeight: '1.5em' }}
      >
        {datos && (
          <>
            <Box component="span" className="ae-cifras" sx={{ color: 'var(--ae-texto)', fontWeight: 600 }}>
              {cuantosCobros(datos.totales.cobrados.pagos)} · {pesos(datos.totales.cobrados.centavos)}
            </Box>{' '}
            cobrados
            {datos.totales.anulados.pagos > 0 && (
              <>
                {' · '}
                <Box component="span" className="ae-cifras">
                  {datos.totales.anulados.pagos} anulados ({pesos(datos.totales.anulados.centavos)})
                </Box>
              </>
            )}
          </>
        )}
      </Typography>

      {!permisos.puedeAnularCobros && (
        <Typography sx={{ color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)' }}>
          Solo administración anula un cobro. Si te equivocaste, avísale con el folio del recibo.
        </Typography>
      )}

      {datos === null && !error && <FilasEsqueleto n={6} alto={52} />}

      {datos && datos.items.length === 0 && (
        <EstadoVacio
          icono={<ReceiptIcon />}
          titulo="No hay cobros con estos filtros"
          descripcion="Prueba con otro día o quita los filtros. Un cobro de hoy aparece aquí en cuanto se registra."
          accion={
            hayFiltros(filtros, hoy) ? (
              <Button onClick={quitarFiltros}>Quitar filtros</Button>
            ) : (
              <Button onClick={() => aplicarRango('mes')}>Ver todo el mes</Button>
            )
          }
        />
      )}

      {datos && datos.items.length > 0 && (
        <Box aria-busy={cargando} sx={{ opacity: cargando ? 0.6 : 1, transition: 'opacity 120ms' }}>
          <ListaDePagos
            pagos={datos.items}
            etiqueta="Cobros de caja"
            onRecibo={(p) => setRecibo(p.id)}
            onAnular={(p) => void anular(p)}
          />
        </Box>
      )}

      {datos && datos.paginas > 1 && (
        <Stack direction="row" spacing={2} alignItems="center" justifyContent="space-between">
          <Button disabled={pagina <= 1 || cargando} onClick={() => setPagina((p) => p - 1)}>
            Anterior
          </Button>
          <Typography className="ae-cifras" sx={{ fontSize: 'var(--ae-texto-sm)' }}>
            {textoDePagina(datos.pagina, datos.paginas)}
          </Typography>
          <Button disabled={pagina >= datos.paginas || cargando} onClick={() => setPagina((p) => p + 1)}>
            Siguiente
          </Button>
        </Stack>
      )}

      {recibo && tenantId && (
        <DialogoRecibo tenantId={tenantId} pagoId={recibo} onCerrar={() => setRecibo(null)} />
      )}
    </Stack>
  );
}
