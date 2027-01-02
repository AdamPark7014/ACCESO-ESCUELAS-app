'use client';

import * as React from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import type { Theme } from '@mui/material/styles';
import AddIcon from '@mui/icons-material/Add';
import EventRepeatIcon from '@mui/icons-material/EventRepeatOutlined';
import HandshakeIcon from '@mui/icons-material/VolunteerActivismOutlined';

import {
  EstadoError,
  FilaKpis,
  Kpi,
  KpisEsqueleto,
  Seccion,
  Tabla,
  useAviso,
  useConfirmar,
  type GridColDef,
} from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import {
  asistenciaEscolar,
  colegiaturas,
  type BecaColegio,
  type CargoColegioAdmin,
  type ConceptoCobro,
  type ConfigCobroColegio,
  type CuentasCobroColegio,
  type ReporteColegio,
  type TipoConceptoCobro,
} from '../../../lib/api';
import { numero, pesos } from '../../../lib/formato';
import { VistaCaja } from './caja';
import { TablaAdaptable } from './tabla-adaptable';
import { ETIQUETA_MEDIO, ETIQUETA_TIPO, fechaCorta } from './comun';

import { CampoFecha } from '../../../components/ui/campo-fecha';
/* ══════════════════════════════════════════════════════════════════════════
   COLEGIATURAS — la vista de dirección y administración

   Resumen (¿cómo vamos este mes y quién debe?), Cargos, Caja, Conceptos,
   Becas y Ajustes (recargos y cuentas de cobro). Cada pestaña es una tarea.
   ══════════════════════════════════════════════════════════════════════════ */

// La caja no es una pestaña con otras tres dentro: Cobrar, Pagos y Corte van aquí arriba, a un toque.
const PESTANAS = ['resumen', 'cargos', 'cobrar', 'pagos', 'corte', 'conceptos', 'ajustes'] as const;
type Pestana = (typeof PESTANAS)[number];
const TITULO: Record<Pestana, string> = {
  resumen: 'Resumen',
  cargos: 'Cargos',
  cobrar: 'Cobrar',
  pagos: 'Pagos',
  corte: 'Corte del día',
  conceptos: 'Conceptos y becas',
  ajustes: 'Ajustes',
};

const DE_CAJA: readonly Pestana[] = ['cobrar', 'pagos', 'corte'];

export function VistaAdministracion() {
  const [pestana, setPestana] = React.useState<Pestana>('resumen');
  // En teléfono siete pestañas son demasiadas para una tira (capataz: tope de cinco). Ahí Cobrar, Pagos y Corte
  // se quedan dentro de «Caja», como antes; de tableta para arriba van las siete a un toque.
  const angosto = useMediaQuery((t: Theme) => t.breakpoints.down('sm'));
  const enCaja = DE_CAJA.includes(pestana);
  return (
    <Stack spacing={3}>
      <Tabs
        value={angosto && enCaja ? 'caja' : pestana}
        onChange={(_e, v: Pestana | 'caja') => setPestana(v === 'caja' ? 'cobrar' : v)}
        variant="scrollable"
        allowScrollButtonsMobile
        // Seis secciones no caben en un teléfono: el desplazamiento de lado de las pestañas es a propósito.
        data-scroll-x
        aria-label="Secciones de colegiaturas"
      >
        {PESTANAS.filter((p) => !angosto || !DE_CAJA.includes(p) || p === 'cobrar').map((p) =>
          angosto && p === 'cobrar' ? (
            <Tab key="caja" value="caja" label="Caja" />
          ) : (
            <Tab key={p} value={p} label={TITULO[p]} />
          ),
        )}
      </Tabs>
      {pestana === 'resumen' && <Resumen irA={setPestana} />}
      {pestana === 'cargos' && <Cargos />}
      {(pestana === 'cobrar' || pestana === 'pagos' || pestana === 'corte') && (
        <VistaCaja vista={pestana} alCambiar={setPestana} conPestanas={angosto} />
      )}
      {pestana === 'conceptos' && (
        <>
          <Seccion titulo="Conceptos de cobro">
            <Conceptos />
          </Seccion>
          <Seccion titulo="Becas">
            <Becas />
          </Seccion>
        </>
      )}
      {pestana === 'ajustes' && <Ajustes />}
    </Stack>
  );
}

function useTenant() {
  return useUsuario()?.tenantId ?? null;
}

/* ── Resumen ──────────────────────────────────────────────────────────── */

function Resumen({ irA }: { irA: (p: Pestana) => void }) {
  const t = useTenant();
  const [r, setR] = React.useState<ReporteColegio | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const cargar = React.useCallback(async () => {
    if (!t) return;
    const hoy = new Date();
    const desde = new Date(hoy.getFullYear(), hoy.getMonth(), 1).toISOString();
    const hasta = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1).toISOString();
    try {
      setR(await colegiaturas.reporte(t, desde, hasta));
    } catch (e) {
      setError(e);
    }
  }, [t]);
  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  if (error) return <EstadoError error={error} onReintentar={() => void cargar()} />;
  if (!r) return <KpisEsqueleto />;
  const cobrado = r.cobrado.reduce((s, c) => s + c.centavos, 0);
  const comision = r.cobrado.reduce((s, c) => s + c.comisionCentavos, 0);
  const moroso = r.morosidad.reduce((s, m) => s + m.centavos, 0);
  const alumnosMorosos = r.morosidad.reduce((s, m) => s + m.alumnos, 0);
  return (
    <Stack spacing={3}>
      <FilaKpis compacta>
        <Kpi
          etiqueta="Cobrado este mes"
          valor={pesos(cobrado)}
          ayuda="en línea y en caja"
          href="#como-pagaron"
          etiquetaEnlace="Ver cómo pagaron"
        />
        <Kpi
          etiqueta="Vencido hoy"
          valor={pesos(moroso)}
          ayuda={`${numero(alumnosMorosos)} alumnos con atraso`}
          tono={moroso ? 'aviso' : undefined}
          href="#atraso-por-grupo"
          etiquetaEnlace="Ver el atraso por grupo"
        />
        <Kpi
          etiqueta="Recargos cobrados"
          valor={pesos(r.recargosCentavos)}
          ayuda="este mes"
          alPulsar={() => irA('ajustes')}
          etiquetaEnlace="Ver cómo se calculan los recargos"
        />
        <Kpi
          etiqueta="Comisión de la plataforma"
          valor={pesos(comision)}
          ayuda="descontada de lo cobrado en línea"
          href="#como-pagaron"
          etiquetaEnlace="Ver cómo pagaron"
        />
      </FilaKpis>
      <Seccion id="como-pagaron" titulo="Cómo pagaron">
        <TablaAdaptable
          movil={(f) => ({
            titulo: ETIQUETA_MEDIO[f.medio],
            detalle: `${numero(f.pagos)} ${f.pagos === 1 ? 'pago' : 'pagos'}`,
            cifra: pesos(f.centavos),
          })}
          filas={r.cobrado.map((c) => ({ id: c.medio, ...c }))}
          columnas={[
            {
              field: 'medio',
              headerName: 'Medio',
              flex: 1,
              valueFormatter: (v: keyof typeof ETIQUETA_MEDIO) => ETIQUETA_MEDIO[v],
            },
            { field: 'pagos', headerName: 'Pagos', type: 'number', width: 100 },
            {
              field: 'centavos',
              headerName: 'Cobrado',
              type: 'number',
              width: 160,
              valueFormatter: (v: number) => pesos(v),
            },
          ]}
          etiqueta="Cobrado por medio de pago"
          vacio={{
            titulo: 'Sin cobros este mes',
            descripcion: 'Cuando entre el primer pago aparecerá aquí.',
          }}
        />
      </Seccion>
      <Seccion id="atraso-por-grupo" titulo="Atraso por grupo" descripcion="Cargos vencidos sin pagar, de hoy.">
        <TablaAdaptable
          movil={(f) => ({
            titulo: f.grupo,
            detalle: `${numero(f.alumnos)} alumnos`,
            cifra: pesos(f.centavos),
          })}
          filas={r.morosidad.map((m) => ({ id: m.grupo, ...m }))}
          columnas={[
            { field: 'grupo', headerName: 'Grupo', flex: 1 },
            { field: 'alumnos', headerName: 'Alumnos', type: 'number', width: 110 },
            {
              field: 'centavos',
              headerName: 'Vencido',
              type: 'number',
              width: 160,
              valueFormatter: (v: number) => pesos(v),
            },
          ]}
          etiqueta="Atraso por grupo"
          exportar="atraso-por-grupo"
          vacio={{
            titulo: 'Nadie está atrasado',
            descripcion: 'Todos los cargos vencidos están pagados.',
          }}
        />
      </Seccion>
    </Stack>
  );
}

/* ── Cargos ───────────────────────────────────────────────────────────── */

function Cargos() {
  const t = useTenant();
  const aviso = useAviso();
  const [estado, setEstado] = React.useState('PENDIENTE');
  const [filas, setFilas] = React.useState<CargoColegioAdmin[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [condonar, setCondonar] = React.useState<CargoColegioAdmin | null>(null);
  const [plan, setPlan] = React.useState<CargoColegioAdmin | null>(null);

  const cargar = React.useCallback(async () => {
    if (!t) return;
    setFilas(null);
    try {
      setFilas(await colegiaturas.cargos(t, { estado }));
    } catch (e) {
      setError(e);
    }
  }, [t, estado]);
  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const columnas: GridColDef<CargoColegioAdmin>[] = [
    {
      field: 'alumnoNombre',
      headerName: 'Alumno',
      flex: 1.2,
      minWidth: 180,
      renderCell: ({ row }) => (
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" noWrap>
            {row.alumnoNombre}
          </Typography>
          <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }} noWrap>
            {row.grupo ?? 'Sin grupo'}
          </Typography>
        </Box>
      ),
    },
    { field: 'descripcion', headerName: 'Concepto', flex: 1.4, minWidth: 200 },
    {
      field: 'venceEn',
      headerName: 'Vence',
      width: 130,
      valueFormatter: (v: string) => fechaCorta(v),
    },
    {
      field: 'total',
      headerName: 'Hoy',
      type: 'number',
      width: 130,
      valueGetter: (_v, row) =>
        row.desglose?.totalCentavos ?? row.montoCentavos - row.descuentoCentavos,
      valueFormatter: (v: number) => pesos(v),
    },
    {
      field: 'acciones',
      headerName: 'Acciones',
      width: 110,
      sortable: false,
      renderCell: ({ row }) =>
        row.estado === 'PENDIENTE' ? (
          <Stack direction="row">
            <Tooltip title="Plan de pagos">
              <IconButton
                size="small"
                onClick={() => setPlan(row)}
                aria-label={`Plan de pagos de ${row.descripcion}`}
              >
                <EventRepeatIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Condonar">
              <IconButton
                size="small"
                onClick={() => setCondonar(row)}
                aria-label={`Condonar ${row.descripcion}`}
              >
                <HandshakeIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        ) : (
          <Chip size="small" variant="outlined" label={row.estado.toLowerCase()} />
        ),
    },
  ];

  return (
    <Stack spacing={2}>
      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}
      <TextField
        select
        size="small"
        label="Estado"
        value={estado}
        onChange={(e) => setEstado(e.target.value)}
        sx={{ maxWidth: 220 }}
      >
        <MenuItem value="PENDIENTE">Pendientes</MenuItem>
        <MenuItem value="PAGADO">Pagados</MenuItem>
        <MenuItem value="CONDONADO">Condonados</MenuItem>
        <MenuItem value="CANCELADO">Cancelados</MenuItem>
      </TextField>
      <TablaAdaptable
        movil={(f) => ({
          titulo: f.alumnoNombre ?? 'Alumno',
          detalle: `${f.descripcion} · vence ${fechaCorta(f.venceEn)}`,
          cifra: pesos(f.desglose?.totalCentavos ?? f.montoCentavos - f.descuentoCentavos),
          accion:
            f.estado === 'PENDIENTE' ? (
              <Stack direction="row">
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<EventRepeatIcon />}
                  onClick={() => setPlan(f)}
                  aria-label={`Plan de pagos de ${f.descripcion}`}
                >
                  Plan de pagos
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<HandshakeIcon />}
                  onClick={() => setCondonar(f)}
                  aria-label={`Condonar ${f.descripcion}`}
                >
                  Condonar
                </Button>
              </Stack>
            ) : undefined,
        })}
        filas={filas ?? []}
        columnas={columnas}
        cargando={filas === null && !error}
        buscar="Buscar alumno o concepto"
        exportar="cargos-colegiaturas"
        etiqueta="Cargos de colegiaturas"
        vacio={{
          titulo: 'Sin cargos',
          descripcion: 'Genera los cargos del mes desde la pestaña Conceptos.',
        }}
      />
      {condonar && t && (
        <DialogoTexto
          titulo={`Condonar «${condonar.descripcion}»`}
          etiqueta="Motivo (queda en la bitácora)"
          accion="Condonar"
          onCerrar={() => setCondonar(null)}
          onAceptar={async (motivo) => {
            await colegiaturas.condonar(t, condonar.id, motivo);
            aviso.exito('Cargo condonado.');
            setCondonar(null);
            void cargar();
          }}
        />
      )}
      {plan && t && (
        <DialogoPlan
          cargo={plan}
          onCerrar={() => setPlan(null)}
          onAceptar={async (n, primero) => {
            await colegiaturas.plan(t, plan.id, n, primero);
            aviso.exito(`Dividido en ${n} pagos.`);
            setPlan(null);
            void cargar();
          }}
        />
      )}
    </Stack>
  );
}

function DialogoTexto({
  titulo,
  etiqueta,
  accion,
  onCerrar,
  onAceptar,
}: {
  titulo: string;
  etiqueta: string;
  accion: string;
  onCerrar: () => void;
  onAceptar: (texto: string) => Promise<void>;
}) {
  const aviso = useAviso();
  const [texto, setTexto] = React.useState('');
  const [ocupado, setOcupado] = React.useState(false);
  return (
    <Dialog open onClose={onCerrar} maxWidth="xs" fullWidth>
      <DialogTitle>{titulo}</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          fullWidth
          multiline
          minRows={2}
          label={etiqueta}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          sx={{ mt: 1 }}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar}>Cancelar</Button>
        <Button
          variant="contained"
          disabled={texto.trim().length < 8 || ocupado}
          onClick={async () => {
            setOcupado(true);
            try {
              await onAceptar(texto.trim());
            } catch (e) {
              aviso.desdeError(e);
            } finally {
              setOcupado(false);
            }
          }}
        >
          {accion}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function DialogoPlan({
  cargo,
  onCerrar,
  onAceptar,
}: {
  cargo: CargoColegioAdmin;
  onCerrar: () => void;
  onAceptar: (n: number, primero: string) => Promise<void>;
}) {
  const aviso = useAviso();
  const [n, setN] = React.useState('3');
  const [primero, setPrimero] = React.useState(new Date().toISOString().slice(0, 10));
  const neto = cargo.montoCentavos - cargo.descuentoCentavos;
  return (
    <Dialog open onClose={onCerrar} maxWidth="xs" fullWidth>
      <DialogTitle>Plan de pagos</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography variant="body2">
            {cargo.descripcion} · {pesos(neto)}. El cargo original queda cancelado y se crean las
            parcialidades, una por mes.
          </Typography>
          <TextField select label="Pagos" value={n} onChange={(e) => setN(e.target.value)}>
            {[2, 3, 4, 5, 6, 8, 10, 12].map((x) => (
              <MenuItem key={x} value={String(x)}>
                {x} pagos de {pesos(Math.floor(neto / x))}
              </MenuItem>
            ))}
          </TextField>
          <CampoFecha
            label="Primer pago vence"
            value={primero}
            onChange={(v) => setPrimero(v)}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar}>Cancelar</Button>
        <Button
          variant="contained"
          onClick={async () => {
            try {
              await onAceptar(Number(n), primero);
            } catch (e) {
              aviso.desdeError(e);
            }
          }}
        >
          Dividir
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/* ── Conceptos y generación ───────────────────────────────────────────── */

const TIPOS = Object.keys(ETIQUETA_TIPO) as TipoConceptoCobro[];
const NIVELES = ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD'];

function Conceptos() {
  const t = useTenant();
  const aviso = useAviso();
  const [filas, setFilas] = React.useState<ConceptoCobro[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [nuevo, setNuevo] = React.useState(false);
  const [generar, setGenerar] = React.useState<ConceptoCobro | null>(null);
  const cargar = React.useCallback(async () => {
    if (!t) return;
    try {
      setFilas(await colegiaturas.conceptos(t));
    } catch (e) {
      setError(e);
    }
  }, [t]);
  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  return (
    <Stack spacing={2}>
      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}
      <Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setNuevo(true)}>
          Nuevo concepto
        </Button>
      </Box>
      <TablaAdaptable
        movil={(f) => ({
          titulo: f.nombre,
          detalle: `${ETIQUETA_TIPO[f.tipo]}${f.activo ? '' : ' · inactivo'}`,
          cifra: pesos(f.montoCentavos),
          accion: f.activo ? (
            <Button size="small" onClick={() => setGenerar(f)}>
              Generar
            </Button>
          ) : undefined,
        })}
        filas={filas ?? []}
        cargando={filas === null && !error}
        etiqueta="Conceptos de cobro"
        columnas={[
          { field: 'nombre', headerName: 'Concepto', flex: 1.4, minWidth: 180 },
          {
            field: 'tipo',
            headerName: 'Tipo',
            width: 140,
            valueFormatter: (v: TipoConceptoCobro) => ETIQUETA_TIPO[v],
          },
          {
            field: 'nivel',
            headerName: 'Nivel',
            width: 140,
            valueFormatter: (v: string | null) =>
              v ? v.charAt(0) + v.slice(1).toLowerCase() : 'Todos',
          },
          {
            field: 'montoCentavos',
            headerName: 'Monto',
            type: 'number',
            width: 130,
            valueFormatter: (v: number) => pesos(v),
          },
          {
            field: 'acciones',
            headerName: 'Acciones',
            width: 160,
            sortable: false,
            renderCell: ({ row }) =>
              row.activo ? (
                <Button size="small" onClick={() => setGenerar(row)}>
                  Generar cargos
                </Button>
              ) : (
                <Chip size="small" label="Inactivo" variant="outlined" />
              ),
          },
        ]}
        vacio={{
          titulo: 'Sin conceptos',
          descripcion: 'Crea la colegiatura, la inscripción y lo que cobre el colegio.',
        }}
      />
      {nuevo && t && (
        <DialogoConcepto
          onCerrar={() => setNuevo(false)}
          onGuardar={async (c) => {
            await colegiaturas.crearConcepto(t, c);
            aviso.exito('Concepto creado.');
            setNuevo(false);
            void cargar();
          }}
        />
      )}
      {generar && t && (
        <DialogoGenerar tenantId={t} concepto={generar} onCerrar={() => setGenerar(null)} />
      )}
    </Stack>
  );
}

function DialogoConcepto({
  onCerrar,
  onGuardar,
}: {
  onCerrar: () => void;
  onGuardar: (c: Partial<ConceptoCobro>) => Promise<void>;
}) {
  const aviso = useAviso();
  const [f, setF] = React.useState({
    nombre: '',
    tipo: 'COLEGIATURA' as TipoConceptoCobro,
    monto: '',
    nivel: '',
    aplicaRecargo: true,
    becable: true,
  });
  return (
    <Dialog open onClose={onCerrar} maxWidth="xs" fullWidth>
      <DialogTitle>Nuevo concepto</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField
            label="Nombre"
            value={f.nombre}
            onChange={(e) => setF({ ...f, nombre: e.target.value })}
            autoFocus
            placeholder="Colegiatura primaria"
          />
          <TextField
            select
            label="Tipo"
            value={f.tipo}
            onChange={(e) => setF({ ...f, tipo: e.target.value as TipoConceptoCobro })}
          >
            {TIPOS.map((x) => (
              <MenuItem key={x} value={x}>
                {ETIQUETA_TIPO[x]}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label="Monto ($)"
            type="number"
            value={f.monto}
            onChange={(e) => setF({ ...f, monto: e.target.value })}
            inputProps={{ min: 1, step: 0.01 }}
          />
          <TextField
            select
            label="Nivel"
            value={f.nivel}
            onChange={(e) => setF({ ...f, nivel: e.target.value })}
          >
            <MenuItem value="">Todos</MenuItem>
            {NIVELES.map((x) => (
              <MenuItem key={x} value={x}>
                {x.charAt(0) + x.slice(1).toLowerCase()}
              </MenuItem>
            ))}
          </TextField>
          <FormControlLabel
            control={
              <Switch
                checked={f.aplicaRecargo}
                onChange={(e) => setF({ ...f, aplicaRecargo: e.target.checked })}
              />
            }
            label="Lleva recargo si se paga tarde"
          />
          <FormControlLabel
            control={
              <Switch
                checked={f.becable}
                onChange={(e) => setF({ ...f, becable: e.target.checked })}
              />
            }
            label="Las becas lo descuentan"
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar}>Cancelar</Button>
        <Button
          variant="contained"
          disabled={!f.nombre.trim() || !(Number(f.monto) > 0)}
          onClick={async () => {
            try {
              await onGuardar({
                nombre: f.nombre.trim(),
                tipo: f.tipo,
                montoCentavos: Math.round(Number(f.monto) * 100),
                nivel: f.nivel || null,
                aplicaRecargo: f.aplicaRecargo,
                becable: f.becable,
              });
            } catch (e) {
              aviso.desdeError(e);
            }
          }}
        >
          Guardar
        </Button>
      </DialogActions>
    </Dialog>
  );
}

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

function DialogoGenerar({
  tenantId,
  concepto,
  onCerrar,
}: {
  tenantId: string;
  concepto: ConceptoCobro;
  onCerrar: () => void;
}) {
  const aviso = useAviso();
  const hoy = new Date();
  const [anio, setAnio] = React.useState(hoy.getFullYear());
  const [meses, setMeses] = React.useState<number[]>([hoy.getMonth()]);
  const [dia, setDia] = React.useState('10');
  const [grupos, setGrupos] = React.useState<Array<{ id: string; nombre: string }>>([]);
  const [grupoId, setGrupoId] = React.useState('');
  const [ocupado, setOcupado] = React.useState(false);
  const unico = concepto.tipo !== 'COLEGIATURA' && concepto.tipo !== 'TRANSPORTE';
  const [vence, setVence] = React.useState(
    new Date(hoy.getTime() + 15 * 86_400_000).toISOString().slice(0, 10),
  );

  React.useEffect(() => {
    asistenciaEscolar
      .grupos(tenantId)
      .then((g) => setGrupos(g.map((x) => ({ id: x.id, nombre: x.nombre }))))
      .catch(() => setGrupos([]));
  }, [tenantId]);

  const periodos = unico
    ? [{ periodo: '', venceEn: vence }]
    : meses
        .slice()
        .sort((a, b) => a - b)
        .map((m) => ({
          periodo: `${anio}-${String(m + 1).padStart(2, '0')}`,
          venceEn: `${anio}-${String(m + 1).padStart(2, '0')}-${String(Math.min(28, Number(dia) || 10)).padStart(2, '0')}`,
        }));

  return (
    <Dialog open onClose={onCerrar} maxWidth="sm" fullWidth>
      <DialogTitle>Generar cargos de «{concepto.nombre}»</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Autocomplete
            options={grupos}
            getOptionLabel={(g) => g.nombre}
            value={grupos.find((g) => g.id === grupoId) ?? null}
            onChange={(_e, v) => setGrupoId(v?.id ?? '')}
            renderInput={(p) => (
              <TextField
                {...p}
                label="Grupo"
                helperText={
                  concepto.nivel ? `Vacío = todo ${concepto.nivel.toLowerCase()}` : 'Elige un grupo'
                }
              />
            )}
          />
          {unico ? (
            <CampoFecha
              label="Vence"
              value={vence}
              onChange={(v) => setVence(v)}
            />
          ) : (
            <>
              <Stack direction="row" spacing={2}>
                <TextField
                  label="Año"
                  type="number"
                  value={anio}
                  onChange={(e) => setAnio(Number(e.target.value))}
                  sx={{ width: 120 }}
                />
                <TextField
                  label="Día de vencimiento"
                  type="number"
                  value={dia}
                  onChange={(e) => setDia(e.target.value)}
                  inputProps={{ min: 1, max: 28 }}
                  sx={{ width: 180 }}
                />
              </Stack>
              <Stack direction="row" flexWrap="wrap" useFlexGap spacing={1}>
                {MESES.map((m, i) => (
                  <Chip
                    key={m}
                    label={m}
                    color={meses.includes(i) ? 'primary' : 'default'}
                    variant={meses.includes(i) ? 'filled' : 'outlined'}
                    onClick={() =>
                      setMeses((xs) => (xs.includes(i) ? xs.filter((x) => x !== i) : [...xs, i]))
                    }
                  />
                ))}
              </Stack>
            </>
          )}
          <Alert severity="info">
            {pesos(concepto.montoCentavos)} por alumno y periodo. Las becas activas se aplican solas
            y volver a generar el mismo mes no duplica.
          </Alert>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar}>Cancelar</Button>
        <Button
          variant="contained"
          disabled={ocupado || periodos.length === 0 || (!grupoId && !concepto.nivel)}
          onClick={async () => {
            setOcupado(true);
            try {
              const r = await colegiaturas.generar(tenantId, {
                conceptoId: concepto.id,
                periodos,
                ...(grupoId ? { grupoId } : {}),
              });
              aviso.exito(
                `${numero(r.creados)} cargos nuevos para ${numero(r.alumnos)} alumnos${r.omitidos ? ` (${numero(r.omitidos)} ya existían)` : ''}.`,
              );
              onCerrar();
            } catch (e) {
              aviso.desdeError(e);
            } finally {
              setOcupado(false);
            }
          }}
        >
          Generar
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/* ── Becas ────────────────────────────────────────────────────────────── */

function Becas() {
  const t = useTenant();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [filas, setFilas] = React.useState<BecaColegio[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [nueva, setNueva] = React.useState(false);
  const cargar = React.useCallback(async () => {
    if (!t) return;
    try {
      setFilas(await colegiaturas.becas(t));
    } catch (e) {
      setError(e);
    }
  }, [t]);
  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const darDeBaja = async (b: BecaColegio) => {
    if (!t) return;
    const alumno = b.alumno.persona?.nombre ?? 'este alumno';
    const r = await confirmar({
      titulo: `¿Dar de baja «${b.nombre}» de ${alumno}?`,
      descripcion: 'Sus cargos pendientes se recalculan sin este descuento, así que su familia puede deber más. Lo ya pagado no cambia.',
      textoConfirmar: 'Dar de baja',
      destructivo: true,
    });
    if (!r.confirmado) return;
    try {
      await colegiaturas.desactivarBeca(t, b.id);
      aviso.exito('Beca dada de baja; los cargos pendientes se recalcularon.');
      void cargar();
    } catch (e) {
      aviso.desdeError(e);
    }
  };

  return (
    <Stack spacing={2}>
      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}
      <Box>
        {/* En contorno: comparte pestaña con «Nuevo concepto», que es el principal. */}
        <Button variant="outlined" startIcon={<AddIcon />} onClick={() => setNueva(true)}>
          Nueva beca
        </Button>
      </Box>
      <TablaAdaptable
        movil={(f) => ({
          titulo: f.alumno.persona?.nombre ?? 'Alumno',
          detalle: `${f.nombre} · ${f.tipo === 'PORCENTAJE' ? `${f.valor / 100} %` : pesos(f.valor)}${f.activa ? '' : ' · inactiva'}`,
          accion: f.activa ? (
            <Button size="small" onClick={() => void darDeBaja(f)}>
              Dar de baja
            </Button>
          ) : undefined,
        })}
        filas={filas ?? []}
        cargando={filas === null && !error}
        etiqueta="Becas"
        buscar="Buscar alumno"
        columnas={[
          {
            field: 'alumno',
            headerName: 'Alumno',
            flex: 1.2,
            valueGetter: (_v, r) => r.alumno.persona?.nombre ?? '',
          },
          { field: 'nombre', headerName: 'Beca', flex: 1 },
          {
            field: 'valor',
            headerName: 'Descuento',
            width: 130,
            valueGetter: (_v, r) =>
              r.tipo === 'PORCENTAJE' ? `${r.valor / 100} %` : pesos(r.valor),
          },
          {
            field: 'tipos',
            headerName: 'Aplica a',
            flex: 1,
            valueGetter: (_v, r) => r.tipos.map((x) => ETIQUETA_TIPO[x]).join(', '),
          },
          {
            field: 'activa',
            headerName: 'Acciones',
            width: 130,
            sortable: false,
            renderCell: ({ row }) =>
              row.activa ? (
                <Button size="small" onClick={() => void darDeBaja(row)}>
                  Dar de baja
                </Button>
              ) : (
                <Chip size="small" label="Inactiva" variant="outlined" />
              ),
          },
        ]}
        vacio={{
          titulo: 'Sin becas',
          descripcion: 'Las becas descuentan solas cada cargo que se genere.',
        }}
      />
      {nueva && t && (
        <DialogoBeca
          tenantId={t}
          onCerrar={() => setNueva(false)}
          onCreada={() => {
            setNueva(false);
            void cargar();
          }}
        />
      )}
    </Stack>
  );
}

function DialogoBeca({
  tenantId,
  onCerrar,
  onCreada,
}: {
  tenantId: string;
  onCerrar: () => void;
  onCreada: () => void;
}) {
  const aviso = useAviso();
  const [alumnos, setAlumnos] = React.useState<Array<{ id: string; nombre: string }>>([]);
  const [f, setF] = React.useState({
    alumnoId: '',
    nombre: 'Beca de excelencia',
    tipo: 'PORCENTAJE' as 'PORCENTAJE' | 'MONTO',
    valor: '50',
    motivo: '',
    desde: new Date().toISOString().slice(0, 10),
  });
  React.useEffect(() => {
    asistenciaEscolar
      .alumnos(tenantId)
      .then((a) => setAlumnos(a.map((x) => ({ id: x.id, nombre: x.persona?.nombre ?? 'Alumno' }))))
      .catch(() => setAlumnos([]));
  }, [tenantId]);
  return (
    <Dialog open onClose={onCerrar} maxWidth="xs" fullWidth>
      <DialogTitle>Nueva beca</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Autocomplete
            options={alumnos}
            getOptionLabel={(a) => a.nombre}
            onChange={(_e, v) => setF({ ...f, alumnoId: v?.id ?? '' })}
            renderInput={(p) => <TextField {...p} label="Alumno" />}
          />
          <TextField
            label="Nombre"
            value={f.nombre}
            onChange={(e) => setF({ ...f, nombre: e.target.value })}
          />
          <Stack direction="row" spacing={2}>
            <TextField
              select
              label="Tipo"
              value={f.tipo}
              onChange={(e) => setF({ ...f, tipo: e.target.value as 'PORCENTAJE' | 'MONTO' })}
              sx={{ minWidth: 150 }}
            >
              <MenuItem value="PORCENTAJE">Porcentaje</MenuItem>
              <MenuItem value="MONTO">Monto fijo</MenuItem>
            </TextField>
            <TextField
              label={f.tipo === 'PORCENTAJE' ? '%' : '$ por cargo'}
              type="number"
              value={f.valor}
              onChange={(e) => setF({ ...f, valor: e.target.value })}
            />
          </Stack>
          <CampoFecha
            label="Desde"
            value={f.desde}
            onChange={(v) => setF({ ...f, desde: v })}
          />
          <TextField
            label="Motivo"
            value={f.motivo}
            onChange={(e) => setF({ ...f, motivo: e.target.value })}
            multiline
          />
          <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
            Descuenta las colegiaturas. Se aplica también a sus cargos pendientes.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar}>Cancelar</Button>
        <Button
          variant="contained"
          disabled={!f.alumnoId || !(Number(f.valor) > 0)}
          onClick={async () => {
            try {
              await colegiaturas.crearBeca(tenantId, {
                alumnoId: f.alumnoId,
                nombre: f.nombre.trim(),
                tipo: f.tipo,
                valor:
                  f.tipo === 'PORCENTAJE'
                    ? Math.round(Number(f.valor) * 100)
                    : Math.round(Number(f.valor) * 100),
                tipos: ['COLEGIATURA'],
                desde: f.desde,
                motivo: f.motivo.trim() || undefined,
                aplicarAPendientes: true,
              });
              aviso.exito('Beca creada.');
              onCreada();
            } catch (e) {
              aviso.desdeError(e);
            }
          }}
        >
          Crear beca
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/* ── Ajustes ──────────────────────────────────────────────────────────── */

function Ajustes() {
  const t = useTenant();
  const aviso = useAviso();
  const [cfg, setCfg] = React.useState<ConfigCobroColegio | null>(null);
  const [cuentas, setCuentas] = React.useState<CuentasCobroColegio | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const cargar = React.useCallback(async () => {
    if (!t) return;
    try {
      const [c, k] = await Promise.all([colegiaturas.config(t), colegiaturas.cuentas(t)]);
      setCfg(c);
      setCuentas(k);
    } catch (e) {
      setError(e);
    }
  }, [t]);
  React.useEffect(() => {
    void cargar();
  }, [cargar]);
  if (error) return <EstadoError error={error} onReintentar={() => void cargar()} />;
  if (!cfg || !cuentas) return <KpisEsqueleto />;

  const valorVisible =
    cfg.recargoModo === 'PORCENTAJE' ? cfg.recargoValor / 100 : cfg.recargoValor / 100;
  const conectar = async (p: 'STRIPE' | 'MERCADOPAGO') => {
    try {
      const r =
        p === 'STRIPE'
          ? await colegiaturas.conectarStripe(t!)
          : await colegiaturas.autorizarMercadoPago(t!);
      window.location.assign(r.url);
    } catch (e) {
      aviso.desdeError(e);
    }
  };

  return (
    <Stack spacing={3}>
      <Seccion titulo="Recargos por pago tardío">
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          <TextField
            select
            label="Recargo"
            value={cfg.recargoModo}
            onChange={(e) =>
              setCfg({ ...cfg, recargoModo: e.target.value as ConfigCobroColegio['recargoModo'] })
            }
            sx={{ minWidth: 180 }}
          >
            <MenuItem value="NINGUNO">Sin recargo</MenuItem>
            <MenuItem value="PORCENTAJE">Porcentaje</MenuItem>
            <MenuItem value="FIJO">Monto fijo</MenuItem>
          </TextField>
          {cfg.recargoModo !== 'NINGUNO' && (
            <>
              <TextField
                label={cfg.recargoModo === 'PORCENTAJE' ? '%' : '$'}
                type="number"
                value={valorVisible}
                onChange={(e) =>
                  setCfg({ ...cfg, recargoValor: Math.round(Number(e.target.value) * 100) })
                }
                sx={{ width: 120 }}
              />
              <TextField
                label="Días de gracia"
                type="number"
                value={cfg.recargoDiasGracia}
                onChange={(e) => setCfg({ ...cfg, recargoDiasGracia: Number(e.target.value) })}
                sx={{ width: 176 }}
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={cfg.recargoMensual}
                    onChange={(e) => setCfg({ ...cfg, recargoMensual: e.target.checked })}
                  />
                }
                label="Cada mes de atraso"
              />
            </>
          )}
        </Stack>
        <Box>
          <Button
            variant="contained"
            onClick={async () => {
              try {
                await colegiaturas.guardarConfig(t!, {
                  recargoModo: cfg.recargoModo,
                  recargoValor: cfg.recargoValor,
                  recargoDiasGracia: cfg.recargoDiasGracia,
                  recargoMensual: cfg.recargoMensual,
                });
                aviso.exito('Recargos guardados. Aplican a lo que se cobre desde hoy.');
              } catch (e) {
                aviso.desdeError(e);
              }
            }}
          >
            Guardar recargos
          </Button>
        </Box>
      </Seccion>
      <Seccion
        titulo="Cobro en línea"
        descripcion={`El dinero cae en la cuenta del colegio. La plataforma descuenta ${cuentas.comisionBps / 100} % por cobro en línea.`}
      >
        {(['STRIPE', 'MERCADOPAGO'] as const).map((p) => {
          const c = cuentas.cuentas.find((x) => x.proveedor === p);
          return (
            <Stack
              key={p}
              direction={{ xs: 'column', sm: 'row' }}
              spacing={1.5}
              alignItems={{ sm: 'center' }}
              justifyContent="space-between"
            >
              <Box>
                <Typography variant="body2" fontWeight={600}>
                  {p === 'STRIPE' ? 'Tarjeta (Stripe)' : 'Mercado Pago'}
                </Typography>
                {/* Sin cuenta no hace falta decir «Sin conectar»: el botón «Conectar» ya lo dice. */}
                {c && (
                  <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                    {c.cobrosHabilitados ? 'Recibiendo pagos' : `Alta en proceso (${c.estado.toLowerCase()})`}
                  </Typography>
                )}
              </Box>
              {!c?.cobrosHabilitados && (
                <Button variant="outlined" onClick={() => void conectar(p)}>
                  {c ? 'Terminar alta' : 'Conectar'}
                </Button>
              )}
            </Stack>
          );
        })}
      </Seccion>
    </Stack>
  );
}
