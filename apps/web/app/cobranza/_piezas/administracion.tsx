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
  Pagination,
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
import ScienceIcon from '@mui/icons-material/ScienceOutlined';
import type { CicloEscolar } from '@escuela/dominio';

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
  cobranzaPaginada,
  esProhibido,
  type PaginaDeCargos,
} from '../../../lib/api';
import { useUsuario } from '../../../components/sesion-guard';

import {
  QUIEN_PAGA,
  aFilas,
  cobradoDeVerdadCentavos,
  desdeSobre,
  importeUnitario,
  normalizar,
  numero,
  pesos,
  pintaDeFila,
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

   ── De dónde salen las cifras (5-sep-2026) ──

   Los importes se sumaban aquí, en el navegador, sobre los 201 cargos que el
   endpoint mandaba enteros. Eso deja de valer en cuanto se pide una página: la
   suma pasa a ser la de la página y **miente sin avisar** —«cobrado $5,700» en
   un plantel que lleva $22,800—. Ahora los indicadores vienen de `totales`,
   que el servidor calcula sobre el alcance completo y que, a propósito, NO
   aplica el filtro por estado: filtrar la tabla por «vencidos» no cambia
   cuánto ha cobrado el colegio, así que el indicador no se mueve.

   La suma local sobrevive para un solo caso, y solo cuando es verdad: el
   filtro por ciclo, que el endpoint no acepta, y únicamente mientras el
   navegador tenga la colección entera (`paginas === 1`).

   ── Lo que el servidor filtra y lo que no ──

     estado  → SÍ. Viaja en la petición y recorta lo que llega.
     ciclo   → no. Se filtra aquí, sobre lo cargado.
     nombre  → no. Se filtra aquí, sobre lo cargado.

   Por eso se pide el tope de 500 por página: mientras el plantel quepa —201
   hoy— buscar un apellido sigue significando «en todo el plantel». Cuando no
   quepa, la pantalla lo dice en vez de dejar creer que buscó en todo.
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
  const { filtros, busquedaEnVivo, escribirBusqueda, fijar, limpiar, hayFiltros } = useFiltros();
  const retorno = useRetornoDePago();
  const tenantId = yo?.tenantId ?? null;

  const [sobre, setSobre] = React.useState<PaginaDeCargos | null>(null);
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
      setSobre(
        await cobranzaPaginada.cargos(tenantId, {
          pagina: filtros.pagina,
          // 'todos' es la ausencia de filtro, no un estado del dominio: el
          // servidor contestaría 400 si se lo mandáramos.
          estado: filtros.estado === 'todos' ? undefined : filtros.estado,
        }),
      );
    } catch (e) {
      setSobre(null);
      setError(e);
    } finally {
      setCargando(false);
    }
  }, [tenantId, filtros.pagina, filtros.estado]);

  const cargarContexto = React.useCallback(async () => {
    if (!tenantId) return;
    const peticiones: Promise<unknown>[] = [cobranzaEscolar.familias(tenantId)];
    if (permisos.puedeListarCiclos) {
      peticiones.unshift(cobranzaEscolar.ciclos(tenantId));
    }
    const resultados = await Promise.allSettled(peticiones);
    const idxCiclos = permisos.puedeListarCiclos ? 0 : -1;
    const idxFamilias = permisos.puedeListarCiclos ? 1 : 0;
    const c = idxCiclos >= 0 ? resultados[idxCiclos] : undefined;
    const f = resultados[idxFamilias];
    if (c?.status === 'fulfilled') setCiclos(c.value as CicloEscolar[]);
    if (f?.status === 'fulfilled') {
      const familiasLista = f.value as Array<{ id: string; nombre: string }>;
      setFamilias(new Map(familiasLista.map((x) => [x.id, x.nombre])));
      setSinFamilias(false);
    } else {
      // Un DOCENTE no debería llegar aquí (el menú no le ofrece Cobranza),
      // pero si llega, la tabla se queda sin la columna de familia y hay que
      // decirlo en vez de pintar «Familia sin identificar» 201 veces.
      setSinFamilias(true);
    }
  }, [tenantId, permisos.puedeListarCiclos]);

  React.useEffect(() => {
    void cargar();
    void cargarContexto();
  }, [cargar, cargarContexto]);

  /* ── Derivados ─────────────────────────────────────────────────────── */

  const cargos = sobre?.lista ?? null;
  const todas = React.useMemo(() => aFilas(cargos ?? [], familias), [cargos, familias]);

  /**
   * ¿Tenemos el plantel entero en el navegador, o solo una página?
   *
   * Es la pregunta de la que dependen las dos cosas que esta pantalla no puede
   * fingir: si puede sumar por su cuenta, y si buscar un apellido significa
   * «en todo el plantel» o solo «en lo que está a la vista».
   */
  const tenemosTodo = (sobre?.paginas ?? 1) <= 1;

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

  /**
   * Y encima de eso, la búsqueda y el corte de simulados: lo que ve la tabla.
   *
   * El ESTADO ya no se filtra aquí: viaja al servidor, que es el único de los
   * tres filtros que sabe hacerlo. Filtrarlo además en el navegador sería
   * inofensivo hoy y una trampa el día que el plantel no quepa en una página,
   * porque parecería que funciona sobre el plantel entero.
   */
  const filtradas = React.useMemo(() => {
    const texto = normalizar(filtros.busqueda);
    return delCiclo.filter(
      (f) =>
        (texto === '' || f.buscable.includes(texto)) && (!filtros.soloSimulados || f.simulado),
    );
  }, [delCiclo, filtros.busqueda, filtros.soloSimulados]);

  /**
   * Los indicadores: del SERVIDOR, no de sumar lo que hay a la vista.
   *
   * `totales` viene calculado sobre el alcance completo del que pregunta e
   * ignora a propósito el filtro por estado, que es justo lo que hace falta:
   * si siguieran al estado, filtrar por «pendientes» dejaría «Cobrado: $0.00»
   * en pantalla, que es falso y además asusta.
   *
   * La única excepción es el ciclo, que el endpoint no sabe filtrar. Ahí se
   * suma en el navegador —y **solo** si el navegador tiene la colección
   * entera—: sobre una página, esa suma sería la de la página. Cuando no
   * cabe, el ámbito vuelve a ser el plantel y el pie de los indicadores lo
   * dice, en vez de rotularlos con un ciclo que no han mirado.
   */
  const acotadoPorCiclo = Boolean(filtros.cicloId) && tenemosTodo;
  const totales = React.useMemo(() => {
    if (acotadoPorCiclo) {
      return totalizar((cargos ?? []).filter((c) => c.cicloId === filtros.cicloId));
    }
    return sobre ? desdeSobre(sobre.totales) : totalizar([]);
  }, [acotadoPorCiclo, cargos, filtros.cicloId, sobre]);

  const familiasResumen = React.useMemo(() => porFamilia(filtradas), [filtradas]);
  const variosCiclos = ciclosConCargos.length > 1 || ciclos.length > 1;
  const ambito = acotadoPorCiclo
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
    // El total del PLANTEL, no el de la página: emitir crea cargos por todo el
    // colegio y contarlos sobre lo que se ve daría un número inventado.
    const antes = sobre?.totales.cargos ?? 0;
    try {
      const res = await cobranzaEscolar.emitir(tenantId, cicloParaEmitir.id);
      const nueva = await cobranzaPaginada.cargos(tenantId, {
        pagina: filtros.pagina,
        estado: filtros.estado === 'todos' ? undefined : filtros.estado,
      });
      setSobre(nueva);
      // `res.emitidos` cuenta alumnos revisados, no cargos nuevos (ver el
      // bloque P7-DINERO en `lib/api.ts`). Lo nuevo se mide contando.
      const nuevos = nueva.totales.cargos - antes;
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
      // Más ancho que los 140 de antes: «Pagado sin cobro» no cabía y se
      // recortaba justo por donde deja de ser una advertencia y pasa a leerse
      // «Pagado». 164 y no más: a 1280 px el resto de columnas suma 780 y con
      // 172 la rejilla se pasaba un píxel, que basta para sacarle una barra de
      // desplazamiento horizontal.
      width: 164,
      renderCell: (p) => {
        const fila = p.row;
        const pinta = pintaDeFila(fila);
        /**
         * Un cargo simulado enseña QUIÉN y POR QUÉ, no solo que lo es.
         *
         * Es la misma información que ya se exige para condonar, y por el
         * mismo motivo: dentro de un año, la pregunta no va a ser «¿esto fue
         * simulado?» sino «¿quién decidió que este cargo figurara pagado?».
         * `registradoPorId` es un id porque es lo único que publica la API; el
         * nombre está en la bitácora, y a ella se remite.
         */
        const explicacion = fila.simulado
          ? [
              pinta.explicacion,
              fila.motivoPago ? `Motivo: ${fila.motivoPago}` : null,
              fila.registradoPorId
                ? 'Quién lo registró consta en la bitácora del colegio.'
                : null,
            ]
              .filter(Boolean)
              .join(' · ')
          : (fila.motivo ? `Motivo: ${fila.motivo}` : pinta.explicacion);
        return (
          <Tooltip title={explicacion}>
            <Chip
              size="small"
              color={pinta.color}
              variant={fila.simulado ? 'filled' : 'outlined'}
              icon={fila.simulado ? <ScienceIcon /> : undefined}
              label={pinta.texto}
            />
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
      // El color sale de `pintaDeFila` y no de `PINTA[estado]`: recorrer la
      // columna del dinero con la vista y ver el verde de «entró» sobre un
      // importe que nadie pagó es exactamente el error que se quiere evitar.
      renderCell: (p) => (
        <span className="ae-cifras" style={{ color: pintaDeFila(p.row).variable, fontWeight: 600 }}>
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
      // «Pagado: $600» en una familia que no pagó nada es la misma mentira que
      // en el indicador, en pequeño. Se marca en la propia celda porque esta
      // tabla es la que se lee antes de llamar por teléfono a esa familia.
      renderCell: (p) =>
        p.row.simuladoCentavos > 0 ? (
          <Tooltip
            title={`${pesos(p.row.simuladoCentavos)} de esta familia figuran pagados sin que entrara dinero. Antes de reclamar o de dar por saldado, revisa la bitácora.`}
          >
            <span className="ae-cifras" style={{ color: 'var(--ae-aviso)', fontWeight: 600 }}>
              {pesos(p.row.cobradoCentavos)} *
            </span>
          </Tooltip>
        ) : (
          <span className="ae-cifras">{pesos(p.row.cobradoCentavos)}</span>
        ),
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

  /**
   * «Todavía no hay cargos emitidos» es una afirmación sobre el PLANTEL, no
   * sobre la página. Con `cargos.length` bastaba con filtrar por «condonados»
   * en un colegio sin condonaciones para que la pantalla invitara a emitir
   * unos cargos que ya existen.
   */
  const sinNingunCargo = !cargando && (sobre?.totales.cargos ?? 0) === 0;
  const permisoDenegado = esProhibido(error);
  const hayDineroSimulado = totales.simuladoCargos > 0;
  const paginas = sobre?.paginas ?? 1;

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
          <KpisEsqueleto n={hayDineroSimulado ? 5 : 4} />
        ) : (
          <>
            {/*
              «Cobrado» sigue siendo el bruto —lo que está en estado PAGADO— y
              no se le resta lo simulado. Es deliberado: es la cifra que cuadra
              con la base y con cualquier otro informe, y una etiqueta que
              cambia de significado según los datos es peor que una cifra
              incómoda. Lo que no puede es presentarse en verde como si todo
              fuera caja, así que cuando hay simulación baja de tono y la
              ayuda dice cuánto de eso no entró. La resta hecha, con su propio
              rótulo, está en el indicador de al lado.
            */}
            <Kpi
              etiqueta="Cobrado"
              valor={pesos(totales.cobradoCentavos)}
              tono={hayDineroSimulado ? 'aviso' : 'exito'}
              icono={<PaidIcon />}
              ayuda={
                hayDineroSimulado
                  ? `${numero(totales.porEstado.PAGADO)} cargos · de esto, ${pesos(totales.simuladoCentavos)} no entraron`
                  : totales.avance === null
                    ? `${numero(totales.porEstado.PAGADO)} cargos pagados`
                    : `${numero(totales.porEstado.PAGADO)} cargos · ${porcentaje(totales.avance)} de lo cobrable`
              }
              detalle={
                hayDineroSimulado
                  ? 'Es el total de los cargos en estado «pagado», simulaciones incluidas: es la cifra que cuadra con la base. El dinero que de verdad entró está en el indicador «En caja de verdad».'
                  : 'Lo condonado no cuenta en el porcentaje: es dinero al que el colegio renunció, no cobranza fallida.'
              }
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
            {/*
              El quinto indicador aparece SOLO si hay simulaciones, y por eso
              no es ruido: en un colegio que cobra de verdad la fila se queda
              en cuatro y nadie ve una casilla de «$0.00 simulado» que no
              significa nada. Cuando aparece, contesta de una la pregunta de
              quien administra —«¿cuánto de lo cobrado es de verdad?»— con la
              resta ya hecha, en vez de dejarla para el que sepa hacerla.
            */}
            {hayDineroSimulado && (
              <Kpi
                etiqueta="En caja de verdad"
                valor={pesos(cobradoDeVerdadCentavos(totales))}
                tono="peligro"
                icono={<ScienceIcon />}
                ayuda={`${pesos(totales.simuladoCentavos)} en ${numero(totales.simuladoCargos)} cargo${
                  totales.simuladoCargos === 1 ? '' : 's'
                } figuran pagados y no cobraron nada`}
                detalle="Un cargo se puede dar por pagado sin cobrarlo: sirve para probar la plataforma, lo firma dirección con su motivo y queda en la bitácora. Mientras esto no sea cero, «cobrado» no es lo que hay en el banco."
              />
            )}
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
              value={busquedaEnVivo}
              onChange={(e) => escribirBusqueda(e.target.value)}
              InputProps={{ startAdornment: <SearchIcon fontSize="small" sx={{ mr: 1 }} /> }}
              helperText="Sin acentos también encuentra: «gomez» da con Gómez."
            />
          </Box>

          <Stack direction="row" spacing={1} sx={{ mt: 2, flexWrap: 'wrap', gap: 1 }} alignItems="center">
            {/*
              El atajo desde el indicador: contestada la pregunta «¿cuánto de
              lo cobrado es de verdad?», la siguiente es siempre «¿cuáles
              son?». Solo se ofrece cuando hay alguno, y filtra sobre lo
              cargado —`simulado` no es un filtro que el servidor acepte—.
            */}
            {hayDineroSimulado && (
              <Chip
                size="small"
                icon={<ScienceIcon />}
                color={filtros.soloSimulados ? 'warning' : 'default'}
                variant={filtros.soloSimulados ? 'filled' : 'outlined'}
                label="Solo pagados sin cobro"
                onClick={() => fijar({ soloSimulados: filtros.soloSimulados ? '' : '1' })}
              />
            )}
            {hayFiltros && (
              <>
                <Button size="small" startIcon={<FilterAltOffIcon />} onClick={limpiar}>
                  Quitar filtros
                </Button>
                {/*
                  «de N cargos» tiene que decir de qué N habla. Con el estado
                  filtrado en el servidor, `todas` es lo que llegó, no el
                  plantel: rotularlo «de 201» cuando llegaron 24 sería la misma
                  clase de mentira que se está corrigiendo arriba.
                */}
                <Chip
                  size="small"
                  variant="outlined"
                  label={`${numero(filtradas.length)} de ${numero(todas.length)} ${
                    tenemosTodo && filtros.estado === 'todos' ? 'cargos del plantel' : 'cargos a la vista'
                  }`}
                />
              </>
            )}
          </Stack>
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
          {/*
            ── La advertencia que hace honesta a esta pantalla ──

            En cuanto el plantel no cabe en una petición, el buscador deja de
            buscar en el plantel: busca en lo cargado. Callarlo sería peor que
            no tener buscador, porque «no aparece» se lee como «no existe» —y
            en una pantalla de cobranza eso es «esta familia no debe nada»—.
            Se dice aquí, pegado a la tabla, y se ofrece la salida buena: el
            estado SÍ lo filtra el servidor, así que acotar por «pendientes»
            reduce de verdad el plantel entero, no solo la vista.
          */}
          {!tenemosTodo && (
            <Alert severity="info" sx={{ mb: 2 }}>
              <AlertTitle>Estás viendo una parte del plantel</AlertTitle>
              Hay {numero(sobre?.total ?? 0)} cargos en esta selección y en pantalla caben{' '}
              {numero(todas.length)} por página. <strong>La búsqueda por nombre y el filtro por
              ciclo solo miran esta página</strong>, porque el servidor no sabe filtrar por esos
              dos. Para acotar de verdad, usa el estado —ese sí lo aplica el servidor sobre el
              plantel completo— o cambia de página. Los indicadores de arriba no se ven afectados:
              son del plantel entero, siempre.
            </Alert>
          )}

          <Tabla
            filas={filtradas}
            columnas={columnas}
            etiqueta="Cargos de la plataforma"
            porPagina={25}
            vacio={{
              titulo: 'Ningún cargo coincide',
              descripcion: tenemosTodo
                ? 'Con los filtros puestos no queda nada que enseñar. Quítalos para ver el plantel completo.'
                : 'Nada coincide en esta página. Ojo: la búsqueda por nombre solo mira la página actual, así que puede haber coincidencias en otra.',
              accion: (
                <Button startIcon={<FilterAltOffIcon />} onClick={limpiar}>
                  Quitar filtros
                </Button>
              ),
            }}
          />

          {/* El paginador solo existe si hay más de una página. Con 201 cargos
              y el tope de 500 por petición, hoy no aparece: un colegio normal
              no tiene por qué ver controles que no le hacen falta. */}
          {paginas > 1 && (
            <Stack
              direction="row"
              spacing={2}
              alignItems="center"
              justifyContent="center"
              sx={{ mt: 2, flexWrap: 'wrap', gap: 1 }}
            >
              <Pagination
                count={paginas}
                page={Math.min(filtros.pagina, paginas)}
                onChange={(_, p) => fijar({ pagina: String(p) })}
                color="primary"
                disabled={cargando}
                siblingCount={0}
                getItemAriaLabel={(tipo, pagina) =>
                  tipo === 'page' ? `Página ${pagina} de cargos` : `Página ${tipo === 'previous' ? 'anterior' : 'siguiente'}`
                }
              />
              <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                {numero(sobre?.total ?? 0)} cargos en {numero(paginas)} páginas
              </Typography>
            </Stack>
          )}
        </Seccion>
      )}

      {/* ── Corte por familia ───────────────────────────────────────── */}
      {!cargando && !sinNingunCargo && !sinFamilias && (
        <Seccion
          titulo="Totales por familia"
          descripcion={
            tenemosTodo
              ? 'Sobre la selección de arriba, ordenado por lo que falta cobrar: es el orden en el que se hacen las llamadas.'
              : // Agrupar por familia una página suelta parte a las familias en
                // dos: los Gómez saldrían debiendo $300 en esta página y $600 en
                // la siguiente, y quien llame lo hará con la cifra equivocada.
                'Ojo: solo suma los cargos de esta página, así que una familia con cargos en varias páginas aparece incompleta. Acota por estado —eso sí lo filtra el servidor— para tener el corte bueno.'
          }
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
