'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import FilterAltOffIcon from '@mui/icons-material/FilterAltOff';
import PaidIcon from '@mui/icons-material/PaidOutlined';
import PendingIcon from '@mui/icons-material/PendingActionsOutlined';
import OverdueIcon from '@mui/icons-material/RunningWithErrorsOutlined';
import GiftIcon from '@mui/icons-material/VolunteerActivismOutlined';
import PostAddIcon from '@mui/icons-material/PostAddOutlined';
import SearchIcon from '@mui/icons-material/Search';
import ReceiptIcon from '@mui/icons-material/ReceiptLongOutlined';
import type { CargoConAlumno, CicloEscolar } from '@escuela/dominio';

import {
  Cargando,
  EstadoError,
  EstadoVacio,
  FilaKpis,
  Iniciales,
  Kpi,
  KpisEsqueleto,
  Pagina,
  Seccion,
  Tabla,
  useAviso,
  useConfirmar,
  usePermisos,
  type GridColDef,
} from '../../../components/ui';
import {
  MINIMO_MOTIVO_CONDONACION,
  cobranzaEscolar,
  esProhibido,
} from '../../../lib/api';
import { useUsuario } from '../../../components/sesion-guard';

import {
  PINTA,
  QUIEN_PAGA,
  aFilas,
  importeUnitario,
  normalizar,
  numero,
  pesos,
  porFamilia,
  porcentaje,
  sePuedeCobrar,
  sePuedeCondonar,
  totalizar,
  type FilaCargo,
  type FilaFamilia,
} from './dinero';
import { useFiltros, type FiltroEstado } from './filtros';
import { AvisoSimulado, DialogoPago } from './dialogo-pago';
import { usePagar } from './pagar';
import { textoDeRetorno, useRetornoDePago } from './retorno-pago';

/* ══════════════════════════════════════════════════════════════════════════
   COBRANZA VISTA DESDE LA DIRECCIÓN DEL COLEGIO

   ── Lo que había ──

   Una tarjeta por cargo. Con 201 cargos eso son 201 tarjetas apiladas, sin
   ordenar, sin filtrar y sin un solo total: para saber cuánto se ha cobrado
   había que sumar a mano. El único dato agregado que daba la pantalla era
   esta línea, literal:

       Por estado: PENDIENTE=77 · PAGADO=76 · CONDONADO=24 · VENCIDO=24

   Un `Object.entries(...).join(' · ')` impreso en la cara del usuario, con
   las constantes del enum en mayúsculas, sin importes y sin jerarquía.

   ── Lo que hace esta ──

   Contesta las tres preguntas de quien administra el cobro, en este orden:

     1. ¿Cuánto entró, cuánto falta y cuánto se perdonó?  → los indicadores
     2. ¿Quién debe?                                      → la tabla y el
                                                            corte por familia
     3. ¿Ya emití los cargos de este ciclo?               → el botón de arriba

   Los importes se recalculan aquí sumando centavos enteros de la selección
   activa; ver la nota 5 del bloque P7-DINERO en `lib/api.ts` sobre por qué no
   se usa `/cobranza/resumen`.
   ══════════════════════════════════════════════════════════════════════════ */

/** El filtro por estado, con «todos» delante. */
const OPCIONES_ESTADO: Array<{ valor: FiltroEstado; etiqueta: string }> = [
  { valor: 'todos', etiqueta: 'Todos los estados' },
  { valor: 'PENDIENTE', etiqueta: 'Pendientes de pago' },
  { valor: 'VENCIDO', etiqueta: 'Vencidos' },
  { valor: 'PAGADO', etiqueta: 'Pagados' },
  { valor: 'CONDONADO', etiqueta: 'Condonados' },
];

export function Administracion() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const { filtros, fijar, limpiar, hayFiltros } = useFiltros();
  const retorno = useRetornoDePago();
  const tenantId = yo?.tenantId ?? null;

  const [cargos, setCargos] = React.useState<CargoConAlumno[] | null>(null);
  const [ciclos, setCiclos] = React.useState<CicloEscolar[]>([]);
  const [familias, setFamilias] = React.useState<ReadonlyMap<string, string>>(new Map());
  const [sinFamilias, setSinFamilias] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);
  const [cargando, setCargando] = React.useState(true);
  const [emitiendo, setEmitiendo] = React.useState(false);
  const [condonando, setCondonando] = React.useState<string | null>(null);

  /* ── Carga ─────────────────────────────────────────────────────────────
     Dos fases. Los cargos son la pantalla: si fallan, no hay nada que
     enseñar. Los ciclos y las familias son contexto —el nombre de la familia
     y el desplegable para emitir— y su 403 o su caída no puede dejar en
     blanco una tabla de dinero que sí tenemos. */

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setCargando(true);
    setError(null);
    try {
      setCargos(await cobranzaEscolar.cargos(tenantId));
    } catch (e) {
      setCargos(null);
      setError(e);
    } finally {
      setCargando(false);
    }
  }, [tenantId]);

  const cargarContexto = React.useCallback(async () => {
    if (!tenantId) return;
    const [c, f] = await Promise.allSettled([
      cobranzaEscolar.ciclos(tenantId),
      cobranzaEscolar.familias(tenantId),
    ]);
    if (c.status === 'fulfilled') setCiclos(c.value);
    if (f.status === 'fulfilled') {
      setFamilias(new Map(f.value.map((x) => [x.id, x.nombre])));
      setSinFamilias(false);
    } else {
      // Un DOCENTE no debería llegar aquí (el menú no le ofrece Cobranza),
      // pero si llega, la tabla se queda sin la columna de familia y hay que
      // decirlo en vez de pintar «Familia sin identificar» 201 veces.
      setSinFamilias(true);
    }
  }, [tenantId]);

  React.useEffect(() => {
    void cargar();
    void cargarContexto();
  }, [cargar, cargarContexto]);

  /* ── Derivados ─────────────────────────────────────────────────────── */

  const todas = React.useMemo(() => aFilas(cargos ?? [], familias), [cargos, familias]);

  /** Los ciclos que de verdad se pueden filtrar: los que tienen cargos. */
  const ciclosConCargos = React.useMemo(() => {
    const vistos = new Map<string, string>();
    for (const f of todas) if (!vistos.has(f.cicloId)) vistos.set(f.cicloId, f.ciclo);
    return [...vistos].map(([id, nombre]) => ({ id, nombre }));
  }, [todas]);

  /** El ámbito de los indicadores: el ciclo elegido, o todo. */
  const delCiclo = React.useMemo(
    () => (filtros.cicloId ? todas.filter((f) => f.cicloId === filtros.cicloId) : todas),
    [todas, filtros.cicloId],
  );

  /** Y encima de eso, el estado y la búsqueda: lo que ve la tabla. */
  const filtradas = React.useMemo(() => {
    const texto = normalizar(filtros.busqueda);
    return delCiclo.filter(
      (f) =>
        (filtros.estado === 'todos' || f.estado === filtros.estado) &&
        (texto === '' || f.buscable.includes(texto)),
    );
  }, [delCiclo, filtros.estado, filtros.busqueda]);

  /**
   * Los indicadores siguen al CICLO, no al estado ni a la búsqueda.
   *
   * Si siguieran a todo, filtrar por «pendientes» dejaría «Cobrado: $0.00» en
   * pantalla, que es falso y además asusta. El ciclo sí es un ámbito legítimo
   * —«cómo va el cobro de 2026-2027»— y el pie de cada indicador lo dice.
   */
  const totales = React.useMemo(
    () => totalizar((cargos ?? []).filter((c) => !filtros.cicloId || c.cicloId === filtros.cicloId)),
    [cargos, filtros.cicloId],
  );

  const familiasResumen = React.useMemo(() => porFamilia(filtradas), [filtradas]);
  const variosCiclos = ciclosConCargos.length > 1 || ciclos.length > 1;
  const ambito = filtros.cicloId
    ? (ciclosConCargos.find((c) => c.id === filtros.cicloId)?.nombre ??
      ciclos.find((c) => c.id === filtros.cicloId)?.nombre ??
      'el ciclo elegido')
    : 'todos los ciclos';

  /* ── Cobrar ────────────────────────────────────────────────────────── */

  const pago = usePagar(tenantId, cargar);

  /** El cargo al que vuelve la pasarela, para poder decir cómo quedó. */
  const cargoDelRetorno = React.useMemo(
    () => (retorno.cargoId ? todas.find((f) => f.id === retorno.cargoId) : undefined),
    [retorno.cargoId, todas],
  );

  /* ── Emitir ────────────────────────────────────────────────────────── */

  /**
   * A qué ciclo se le emiten los cargos: al que está filtrado, y si no hay
   * filtro, al vigente. Nunca «al primero de la lista»: emitir es crear
   * deuda para doscientas familias y no puede depender de un orden.
   */
  const cicloParaEmitir = React.useMemo(() => {
    if (filtros.cicloId) return ciclos.find((c) => c.id === filtros.cicloId) ?? null;
    return ciclos.find((c) => c.vigente) ?? null;
  }, [ciclos, filtros.cicloId]);

  async function emitir() {
    if (!tenantId || !cicloParaEmitir) return;
    const unitario = importeUnitario(
      (cargos ?? []).filter((c) => c.cicloId === cicloParaEmitir.id),
    );
    const r = await confirmar({
      titulo: `¿Emitir los cargos de ${cicloParaEmitir.nombre}?`,
      descripcion: (
        <>
          Se crea un cargo{unitario !== null ? ` de ${pesos(unitario)}` : ' con el importe que el colegio tenga configurado'}{' '}
          por cada alumno activo del plantel. Quien ya tenga cargo de este ciclo no se duplica ni se
          reabre: la emisión se puede repetir sin miedo.
        </>
      ),
      advertencia:
        'Los cargos aparecen de inmediato en el estado de cuenta de cada familia, y los tutores pueden pagarlos desde su portal.',
      textoConfirmar: 'Emitir cargos',
    });
    if (!r.confirmado) return;

    setEmitiendo(true);
    const antes = cargos?.length ?? 0;
    try {
      const res = await cobranzaEscolar.emitir(tenantId, cicloParaEmitir.id);
      const nueva = await cobranzaEscolar.cargos(tenantId);
      setCargos(nueva);
      // `res.emitidos` cuenta alumnos revisados, no cargos nuevos (ver el
      // bloque P7-DINERO en `lib/api.ts`). Lo nuevo se mide contando.
      const nuevos = nueva.length - antes;
      aviso.exito(
        nuevos > 0
          ? `${numero(nuevos)} cargo${nuevos === 1 ? '' : 's'} nuevo${nuevos === 1 ? '' : 's'} de ${pesos(res.montoCentavos)} en ${cicloParaEmitir.nombre}.`
          : `No hacía falta emitir nada: los ${numero(res.emitidos)} alumnos activos ya tenían su cargo de ${cicloParaEmitir.nombre}.`,
      );
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setEmitiendo(false);
    }
  }

  /* ── Condonar ──────────────────────────────────────────────────────── */

  async function condonar(fila: FilaCargo) {
    if (!tenantId) return;
    const r = await confirmar({
      titulo: '¿Condonar este cargo?',
      descripcion: (
        <>
          Se cancelan <strong>{pesos(fila.montoCentavos)}</strong> del ciclo {fila.ciclo} a{' '}
          {fila.alumno} ({fila.familia}). El cargo deja de contar como adeudo, la familia lo verá
          como condonado en su estado de cuenta y desde aquí no se puede deshacer.
        </>
      ),
      advertencia:
        'Queda registrado en la bitácora con tu usuario, la fecha y el motivo que escribas. Es lo que se enseña dentro de un año si alguien pregunta por qué esta familia no pagó.',
      destructivo: true,
      exigeMotivo: true,
      // Ocho, que es lo que valida el servidor. Exigir más desde el navegador
      // sería inventar una regla que la API no tiene.
      minimoMotivo: MINIMO_MOTIVO_CONDONACION,
      etiquetaMotivo: 'Motivo de la condonación',
      textoConfirmar: 'Condonar el cargo',
    });
    if (!r.confirmado) return;

    setCondonando(fila.id);
    try {
      await cobranzaEscolar.condonar(tenantId, fila.id, r.motivo);
      aviso.exito(`Cargo de ${fila.alumno} condonado. El motivo quedó guardado.`);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setCondonando(null);
    }
  }

  /* ── Columnas ──────────────────────────────────────────────────────── */

  const columnas: GridColDef<FilaCargo>[] = [
    {
      field: 'alumno',
      headerName: 'Alumno',
      flex: 1.2,
      minWidth: 200,
      renderCell: (p) => (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
          <Iniciales nombre={p.row.alumno} tamano={28} />
          <Typography variant="body2" noWrap title={p.row.alumno}>
            {p.row.alumno}
          </Typography>
        </Stack>
      ),
    },
    {
      field: 'familia',
      headerName: 'Familia',
      flex: 1,
      minWidth: 170,
      renderCell: (p) => (
        <Typography variant="body2" noWrap title={p.row.familia}>
          {p.row.familia}
        </Typography>
      ),
    },
    ...(variosCiclos
      ? [{ field: 'ciclo', headerName: 'Ciclo', width: 120 } as GridColDef<FilaCargo>]
      : []),
    {
      field: 'estado',
      headerName: 'Estado',
      width: 140,
      renderCell: (p) => {
        const pinta = PINTA[p.row.estado];
        return (
          <Tooltip title={p.row.motivo ? `Motivo: ${p.row.motivo}` : pinta.explicacion}>
            <Chip size="small" color={pinta.color} variant="outlined" label={pinta.texto} />
          </Tooltip>
        );
      },
    },
    {
      field: 'quienPaga',
      headerName: 'Paga',
      width: 110,
      renderCell: (p) => (
        <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
          {QUIEN_PAGA[p.row.quienPaga]}
        </Typography>
      ),
    },
    {
      field: 'montoCentavos',
      headerName: 'Importe',
      width: 120,
      type: 'number',
      renderCell: (p) => (
        <span className="ae-cifras" style={{ color: PINTA[p.row.estado].variable, fontWeight: 600 }}>
          {pesos(p.row.montoCentavos)}
        </span>
      ),
    },
    {
      field: 'acciones',
      headerName: 'Acciones',
      width: 180,
      sortable: false,
      renderCell: (p) => {
        const fila = p.row;
        const cobrable = sePuedeCobrar(fila.estado);
        const ocupadaEstaFila = condonando === fila.id;
        return (
          <Stack direction="row" spacing={0.5}>
            {permisos.puedePagar && (cobrable || fila.estado === 'VENCIDO') && (
              <Tooltip
                title={
                  cobrable
                    ? 'Registrar el cobro de este cargo'
                    : 'La pasarela solo acepta cargos pendientes. Un vencido se resuelve en administración o se condona.'
                }
              >
                <span>
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={!cobrable || pago.ocupado}
                    onClick={() =>
                      pago.abrir({
                        id: fila.id,
                        alumno: fila.alumno,
                        ciclo: fila.ciclo,
                        montoCentavos: fila.montoCentavos,
                      })
                    }
                  >
                    Cobrar
                  </Button>
                </span>
              </Tooltip>
            )}
            {permisos.puedeCondonar && sePuedeCondonar(fila.estado) && (
              <Button
                size="small"
                color="warning"
                disabled={ocupadaEstaFila}
                onClick={() => void condonar(fila)}
              >
                {ocupadaEstaFila ? '…' : 'Condonar'}
              </Button>
            )}
          </Stack>
        );
      },
    },
  ];

  const columnasFamilia: GridColDef<FilaFamilia>[] = [
    { field: 'familia', headerName: 'Familia', flex: 1, minWidth: 200 },
    { field: 'alumnos', headerName: 'Alumnos', width: 100, type: 'number' },
    { field: 'cargos', headerName: 'Cargos', width: 100, type: 'number' },
    {
      field: 'porCobrarCentavos',
      headerName: 'Adeuda',
      width: 130,
      type: 'number',
      renderCell: (p) => (
        <span
          className="ae-cifras"
          style={{
            color: p.row.porCobrarCentavos > 0 ? 'var(--ae-aviso)' : undefined,
            fontWeight: p.row.porCobrarCentavos > 0 ? 700 : undefined,
          }}
        >
          {pesos(p.row.porCobrarCentavos)}
        </span>
      ),
    },
    {
      field: 'cobradoCentavos',
      headerName: 'Pagado',
      width: 130,
      type: 'number',
      renderCell: (p) => <span className="ae-cifras">{pesos(p.row.cobradoCentavos)}</span>,
    },
    {
      field: 'condonadoCentavos',
      headerName: 'Condonado',
      width: 130,
      type: 'number',
      renderCell: (p) => <span className="ae-cifras">{pesos(p.row.condonadoCentavos)}</span>,
    },
  ];

  /* ── Pintura ───────────────────────────────────────────────────────── */

  const sinNingunCargo = !cargando && (cargos?.length ?? 0) === 0;
  const permisoDenegado = esProhibido(error);

  return (
    <Pagina
      titulo="Cobranza"
      descripcion={
        <>
          Colegiatura de la plataforma de acceso, un cargo por alumno y ciclo. Los cobros los hace
          la pasarela del colegio; aquí no se emiten facturas (CFDI/IEDU queda fuera de alcance).
        </>
      }
      acciones={
        permisos.puedeCobrar ? (
          <Tooltip
            title={
              cicloParaEmitir
                ? `Crea el cargo de cada alumno activo en ${cicloParaEmitir.nombre}`
                : 'No hay ningún ciclo escolar marcado como vigente al que emitirle cargos'
            }
          >
            <span>
              <Button
                variant="contained"
                startIcon={<PostAddIcon />}
                disabled={!cicloParaEmitir || emitiendo}
                onClick={() => void emitir()}
              >
                {emitiendo
                  ? 'Emitiendo…'
                  : `Emitir cargos${cicloParaEmitir ? ` de ${cicloParaEmitir.nombre}` : ''}`}
              </Button>
            </span>
          </Tooltip>
        ) : undefined
      }
    >
      {/* ── Vuelta de la pasarela ───────────────────────────────────── */}
      {retorno.resultado &&
        (() => {
          const t = textoDeRetorno(retorno.resultado, cargoDelRetorno?.estado === 'PAGADO');
          return (
            <Alert severity={t.tono} onClose={retorno.descartar}>
              <AlertTitle>{t.titulo}</AlertTitle>
              {cargoDelRetorno
                ? `${cargoDelRetorno.alumno} · ${pesos(cargoDelRetorno.montoCentavos)}. `
                : ''}
              {t.cuerpo}
            </Alert>
          );
        })()}

      {pago.simulacion && (
        <AvisoSimulado
          alumno={pago.simulacion.alumno}
          proveedorPedido={pago.simulacion.proveedorPedido}
          esTutor={false}
          onCerrar={pago.olvidarSimulacion}
        />
      )}

      {error != null && (
        <EstadoError error={error} onReintentar={permisoDenegado ? undefined : () => void cargar()} />
      )}

      {sinFamilias && !cargando && (
        <Alert severity="info">
          No se pudo consultar el listado de familias, así que la columna de familia y el corte por
          familia no están disponibles. Los importes por alumno sí son correctos.
        </Alert>
      )}

      {/* ── Indicadores ─────────────────────────────────────────────── */}
      <FilaKpis>
        {cargando ? (
          <KpisEsqueleto n={4} />
        ) : (
          <>
            <Kpi
              etiqueta="Cobrado"
              valor={pesos(totales.cobradoCentavos)}
              tono="exito"
              icono={<PaidIcon />}
              ayuda={
                totales.avance === null
                  ? `${numero(totales.porEstado.PAGADO)} cargos pagados`
                  : `${numero(totales.porEstado.PAGADO)} cargos · ${porcentaje(totales.avance)} de lo cobrable`
              }
              detalle="Lo condonado no cuenta en el porcentaje: es dinero al que el colegio renunció, no cobranza fallida."
            />
            <Kpi
              etiqueta="Pendiente"
              valor={pesos(totales.pendienteCentavos)}
              tono="aviso"
              icono={<PendingIcon />}
              ayuda={`${numero(totales.porEstado.PENDIENTE)} cargos sin pagar en ${ambito}`}
            />
            <Kpi
              etiqueta="Vencido"
              valor={pesos(totales.vencidoCentavos)}
              tono={totales.vencidoCentavos > 0 ? 'peligro' : 'neutro'}
              icono={<OverdueIcon />}
              ayuda={`${numero(totales.porEstado.VENCIDO)} cargos fuera de plazo`}
              detalle="La pasarela no acepta cargos vencidos: hay que resolverlos con la familia o condonarlos."
            />
            <Kpi
              etiqueta="Condonado"
              valor={pesos(totales.condonadoCentavos)}
              tono="neutro"
              icono={<GiftIcon />}
              ayuda={`${numero(totales.porEstado.CONDONADO)} cargos exentos, con motivo registrado`}
            />
          </>
        )}
      </FilaKpis>

      {/* ── Filtros ─────────────────────────────────────────────────── */}
      <Card component="search" aria-label="Filtros de la cobranza">
        <CardContent>
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              gridTemplateColumns: {
                xs: '1fr',
                sm: 'repeat(2, minmax(0, 1fr))',
                lg: variosCiclos ? 'repeat(3, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))',
              },
            }}
          >
            <TextField
              select
              size="small"
              label="Estado"
              fullWidth
              value={filtros.estado}
              onChange={(e) => fijar({ estado: e.target.value })}
            >
              {OPCIONES_ESTADO.map((o) => (
                <MenuItem key={o.valor} value={o.valor}>
                  {o.etiqueta}
                </MenuItem>
              ))}
            </TextField>

            {/* Con un solo ciclo el desplegable sería una casilla con una sola
                opción: ruido. El parámetro `?ciclo=` sigue funcionando si
                llega en un enlace. */}
            {variosCiclos && (
              <TextField
                select
                size="small"
                label="Ciclo escolar"
                fullWidth
                SelectProps={{ displayEmpty: true }}
                InputLabelProps={{ shrink: true }}
                value={
                  ciclosConCargos.some((c) => c.id === filtros.cicloId) ? filtros.cicloId : ''
                }
                onChange={(e) => fijar({ cicloId: e.target.value })}
              >
                <MenuItem value="">Todos los ciclos</MenuItem>
                {ciclosConCargos.map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    {c.nombre}
                  </MenuItem>
                ))}
              </TextField>
            )}

            <TextField
              size="small"
              label="Buscar alumno o familia"
              fullWidth
              value={filtros.busqueda}
              onChange={(e) => fijar({ busqueda: e.target.value })}
              InputProps={{ startAdornment: <SearchIcon fontSize="small" sx={{ mr: 1 }} /> }}
              helperText="Sin acentos también encuentra: «gomez» da con Gómez."
            />
          </Box>

          {hayFiltros && (
            <Stack direction="row" spacing={1} sx={{ mt: 2, flexWrap: 'wrap', gap: 1 }}>
              <Button size="small" startIcon={<FilterAltOffIcon />} onClick={limpiar}>
                Quitar filtros
              </Button>
              <Chip
                size="small"
                variant="outlined"
                label={`${numero(filtradas.length)} de ${numero(todas.length)} cargos`}
              />
            </Stack>
          )}
        </CardContent>
      </Card>

      {/* ── La tabla ────────────────────────────────────────────────── */}
      {cargando ? (
        <Cargando etiqueta="Cargando los cargos del plantel…" alto={320} />
      ) : sinNingunCargo && !error ? (
        <EstadoVacio
          icono={<ReceiptIcon />}
          titulo="Todavía no hay cargos emitidos"
          descripcion={
            permisos.puedeCobrar
              ? 'Los cargos se crean de golpe para todos los alumnos activos de un ciclo. Hasta que se emitan, ninguna familia ve nada que pagar.'
              : 'Nadie ha emitido los cargos del ciclo. Eso lo hace la dirección del colegio.'
          }
          accion={
            permisos.puedeCobrar && cicloParaEmitir ? (
              <Button variant="contained" startIcon={<PostAddIcon />} onClick={() => void emitir()}>
                Emitir cargos de {cicloParaEmitir.nombre}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Seccion
          titulo="Cargos"
          descripcion={`${numero(filtradas.length)} de ${numero(todas.length)} · ${pesos(
            filtradas.reduce((s, f) => s + f.montoCentavos, 0),
          )} en la selección`}
        >
          <Tabla
            filas={filtradas}
            columnas={columnas}
            etiqueta="Cargos de la plataforma"
            porPagina={25}
            vacio={{
              titulo: 'Ningún cargo coincide',
              descripcion:
                'Con los filtros puestos no queda nada que enseñar. Quítalos para ver el plantel completo.',
              accion: (
                <Button startIcon={<FilterAltOffIcon />} onClick={limpiar}>
                  Quitar filtros
                </Button>
              ),
            }}
          />
        </Seccion>
      )}

      {/* ── Corte por familia ───────────────────────────────────────── */}
      {!cargando && !sinNingunCargo && !sinFamilias && (
        <Seccion
          titulo="Totales por familia"
          descripcion="Sobre la selección de arriba, ordenado por lo que falta cobrar: es el orden en el que se hacen las llamadas."
        >
          <Tabla
            filas={familiasResumen}
            columnas={columnasFamilia}
            etiqueta="Totales por familia"
            porPagina={10}
            vacio={{ titulo: 'Sin familias en la selección' }}
          />
        </Seccion>
      )}

      <DialogoPago
        cargo={pago.cargo}
        ocupado={pago.ocupado}
        onCerrar={pago.cerrar}
        onPagar={(p, motivo) => void pago.pagar(p, motivo)}
      />
    </Pagina>
  );
}
