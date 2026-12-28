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
  GlobalStyles,
  IconButton,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { DateTimePicker } from '@mui/x-date-pickers/DateTimePicker';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs, { type Dayjs } from 'dayjs';
import 'dayjs/locale/es-mx';
import BadgeIcon from '@mui/icons-material/BadgeOutlined';
import QrIcon from '@mui/icons-material/QrCode2Outlined';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffOutlined';
import PrintIcon from '@mui/icons-material/PrintOutlined';
import CopyIcon from '@mui/icons-material/ContentCopyOutlined';
import DownloadIcon from '@mui/icons-material/FileDownloadOutlined';
import SearchIcon from '@mui/icons-material/SearchOutlined';
import ClearIcon from '@mui/icons-material/CloseOutlined';
import LogoutIcon from '@mui/icons-material/LogoutOutlined';
import ReplayIcon from '@mui/icons-material/ReplayOutlined';
import CopyAllIcon from '@mui/icons-material/PersonAddAltOutlined';
import ScheduleIcon from '@mui/icons-material/ScheduleOutlined';
import CheckCircleIcon from '@mui/icons-material/CheckCircleOutline';
import WarningIcon from '@mui/icons-material/WarningAmberOutlined';
import type { NivelAccesoLocal, Visita } from '@escuela/dominio';
import {
  EstadoError,
  EstadoVacio,
  FilaKpis,
  Kpi,
  KpisEsqueleto,
  Pagina,
  Seccion,
  Tabla,
  useAviso,
  useConfirmar,
  usePermisos,
  type GridColDef,
} from '../../components/ui';
import { pasesDeVisita, type VisitaCreada } from '../../lib/api';
import { fechaYHora } from '../../lib/reloj';
import { useUsuario } from '../../components/sesion-guard';
import {
  AYUDA_PASE,
  COLOR_PASE,
  DURACIONES,
  TEXTO_PASE,
  VISTAS_PASES,
  contarPases,
  csvDePases,
  estadoDelPase,
  filtrarPases,
  hastaPorDuracion,
  minutosRestantes,
  quedan,
  type Duracion,
  type VistaPases,
} from './_piezas/pases';

/* ══════════════════════════════════════════════════════════════════════════
   VISITAS

   El pase temporal para quien no tiene rostro enrolado: el proveedor, el papá
   que viene a una junta, el de mantenimiento. Lo dan recepción y el personal
   de acceso desde el mostrador, con la persona delante.

   ── Lo que estaba mal y por qué importaba ──

   1. **Las fechas se pedían escritas a mano en ISO con offset**, con la ayuda
      «Ej. 2026-09-03T10:00:00-06:00». Eso es pedirle a la recepcionista que
      teclee un formato de máquina con la visita esperando. Y el error no
      perdona: si se manda una «Z» a secas en vez del offset local, HCT
      devuelve un pase VACÍO y el visitante se queda fuera con un QR que no
      abre nada. Ahora hay selectores de fecha y hora de verdad, y el offset
      lo pone `dayjs.format()`, que nunca produce «Z».
   2. **El DIRECTOR veía la pantalla y recibía 403.** `VisitasController` es
      ADMIN, OPERADOR y RECEPCION; el director no está y no es un descuido.
      No se le ofrece la acción: se le explica quién la hace.
   4. **Nada marcaba un pase como vencido ni usado.** Un pase de ayer seguía
      «Puede pasar» con su botón de cancelar. Ahora el servidor lo pone
      EXPIRADA al listar, la pantalla lo recalcula con su propio reloj, y
      recepción puede marcar «Ya salió» (CONSUMIDA) o pedir otra vez el código
      de uno que se quedó sin él. Ver `_piezas/pases.ts`.
   3. **El QR se enseñaba como una miniatura de 200 px con un botón
      «Ocultar»** sin decir que ocultarlo es definitivo. El QR no se guarda en
      ninguna base nuestra —es una credencial de acceso al colegio, guardarla
      sería crear una copia de la llave— así que se ve una vez y ya. Ahora se
      dice, se enseña grande, y ocultarlo se confirma.
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * La vigencia de un pase, escrita como se dice en el mostrador.
 *
 * Sale de `lib/reloj.ts` por las dos razones del turno: aquí había un
 * `Intl.DateTimeFormat` sin `timeZone` —o sea la del navegador, y un pase que
 * vale «hasta las 14:00» leído desde otra zona dice otra hora— y estaba en
 * 24 h. Ahora va en 12 h con a.m./p.m., que es lo que la recepcionista le dice
 * al visitante: «puede pasar hasta las dos de la tarde».
 *
 * El `NaN` sigue vigilado: `desde`/`hasta` vienen de HCT y un pase con la
 * fecha corrupta tiene que enseñarse como «—», no como «Invalid Date».
 */
function cuando(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : fechaYHora(d);
}

interface Formulario {
  nombre: string;
  telefono: string;
  desde: Dayjs | null;
  hasta: Dayjs | null;
  accessLevelId: string;
  aperturas: string;
}

/** Columnas que se esconden cuando la tabla no cabe en su tarjeta (la primera, primero): ver `Tabla`. */
const SECUNDARIAS = ['hasta', 'desde'] as const;

export default function VisitasPage() {
  const usuario = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const tenantId = usuario?.tenantId ?? null;

  const [lista, setLista] = React.useState<Visita[]>([]);
  const [niveles, setNiveles] = React.useState<NivelAccesoLocal[]>([]);
  const [cargando, setCargando] = React.useState(true);
  const [error, setError] = React.useState<unknown>(null);
  const [enviando, setEnviando] = React.useState(false);
  const [credencial, setCredencial] = React.useState<VisitaCreada | null>(null);
  const [vista, setVista] = React.useState<VistaPases>('abiertas');
  const [q, setQ] = React.useState('');
  /** La fila sobre la que hay una acción en vuelo, para no dispararla dos veces. */
  const [ocupada, setOcupada] = React.useState<string | null>(null);
  const [duracion, setDuracion] = React.useState<Duracion | null>('4h');
  const nombreRef = React.useRef<HTMLInputElement>(null);

  /**
   * El reloj de la pantalla. El mostrador la deja abierta toda la mañana, y un
   * pase que vencía a las 10:00 no puede seguir diciendo «Puede pasar» a las
   * 10:20 solo porque nadie recargó. Cada 30 s basta: la hora límite se
   * muestra al minuto.
   */
  const [ahora, setAhora] = React.useState(() => new Date());
  React.useEffect(() => {
    const reloj = window.setInterval(() => setAhora(new Date()), 30_000);
    return () => window.clearInterval(reloj);
  }, []);

  const [form, setForm] = React.useState<Formulario>({
    nombre: '',
    telefono: '',
    // Arrancan vacías a propósito: `dayjs()` en el estado inicial devuelve un
    // instante distinto en el servidor y en el navegador, y React protesta por
    // la hidratación con el campo ya escrito. Se rellenan en un efecto.
    desde: null,
    hasta: null,
    accessLevelId: '',
    aperturas: '4',
  });

  React.useEffect(() => {
    const ahora = dayjs().second(0).millisecond(0);
    setForm((f) =>
      f.desde || f.hasta ? f : { ...f, desde: ahora, hasta: ahora.add(4, 'hour') },
    );
  }, []);

  const cargar = React.useCallback(async () => {
    if (!tenantId || !permisos.puedeGestionarVisitas) {
      setCargando(false);
      return;
    }
    setError(null);
    try {
      const [v, n] = await Promise.all([
        pasesDeVisita.listar(tenantId),
        // Sin niveles no se puede dar un pase, pero sí se puede ver el
        // historial: el fallo de uno no debe tumbar al otro.
        pasesDeVisita.niveles(tenantId).catch(() => [] as NivelAccesoLocal[]),
      ]);
      setLista(v);
      setNiveles(n);
      setForm((f) =>
        f.accessLevelId || !n[0] ? f : { ...f, accessLevelId: n[0].hctAccessLevelId },
      );
    } catch (e) {
      setError(e);
    } finally {
      setCargando(false);
    }
  }, [tenantId, permisos.puedeGestionarVisitas]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  /* ── Sin permiso ────────────────────────────────────────────────────── */

  // El DIRECTOR entra aquí desde un enlace directo o desde un favorito y la
  // API le contesta 403. Mejor decírselo antes de que rellene el formulario.
  if (!permisos.puedeGestionarVisitas) {
    return (
      <Pagina
        titulo="Visitas"
        descripcion="Pases temporales para quien no tiene el rostro dado de alta."
      >
        <EstadoVacio
          icono={<BadgeIcon />}
          titulo="Los pases los da el mostrador"
          descripcion="Dar y cancelar pases de visitante está reservado a recepción, al personal de acceso y a administración, que son quienes tienen a la visita delante. Si hace falta un pase, pídeselo a recepción."
        />
      </Pagina>
    );
  }

  /* ── Crear ──────────────────────────────────────────────────────────── */

  const desde = form.desde;
  const hasta = form.hasta;
  const rangoAlReves = Boolean(desde && hasta && !hasta.isAfter(desde));
  // Un pase cuya hora límite ya pasó nace muerto: HCT lo emite y no abre nada.
  const hastaEnPasado = Boolean(hasta?.isValid() && !rangoAlReves && !hasta.isAfter(dayjs(ahora)));
  const aperturasN = Number(form.aperturas);
  const aperturasInvalidas =
    form.aperturas.trim() !== '' && (!Number.isInteger(aperturasN) || aperturasN < 1 || aperturasN > 200);
  const puedeEnviar =
    Boolean(form.nombre.trim()) &&
    Boolean(form.accessLevelId) &&
    Boolean(desde?.isValid() && hasta?.isValid()) &&
    !rangoAlReves &&
    !hastaEnPasado &&
    !aperturasInvalidas &&
    !enviando;

  /** Duración rápida: mueve «hasta» a partir de «desde». */
  function elegirDuracion(d: Duracion) {
    setDuracion(d);
    setForm((f) => {
      const inicio = f.desde?.isValid() ? f.desde : dayjs().second(0).millisecond(0);
      return { ...f, desde: inicio, hasta: dayjs(hastaPorDuracion(inicio.toDate(), d)) };
    });
  }

  /** «Empieza ya»: la visita está en el mostrador. */
  function empezarAhora() {
    const inicio = dayjs().second(0).millisecond(0);
    setForm((f) => ({
      ...f,
      desde: inicio,
      hasta: duracion ? dayjs(hastaPorDuracion(inicio.toDate(), duracion)) : f.hasta,
    }));
  }

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (!tenantId || !puedeEnviar || !desde || !hasta) return;

    setEnviando(true);
    setCredencial(null);
    try {
      const creada = await pasesDeVisita.crear(tenantId, {
        nombre: form.nombre.trim(),
        telefono: form.telefono.trim() || undefined,
        // `format()` sin argumentos da «2026-09-04T10:00:00-06:00»: ISO con el
        // offset de quien lo teclea. Mandar `toISOString()` daría una «Z» y
        // el pase saldría vacío de HCT.
        desde: desde.format(),
        hasta: hasta.format(),
        accessLevelIds: [form.accessLevelId],
        aperturas: Number(form.aperturas) || 4,
      });
      setCredencial(creada);
      aviso.exito(`Pase creado para ${creada.nombre}.`);
      setForm((f) => ({ ...f, nombre: '', telefono: '' }));
    } catch (err) {
      aviso.desdeError(err);
    } finally {
      setEnviando(false);
      // Aunque falle: si HCT no respondió, la visita queda registrada sin
      // pase y hay que poder verla para reintentar o cancelarla.
      await cargar();
    }
  }

  async function ocultarCredencial() {
    const r = await confirmar({
      titulo: '¿Ocultar la credencial?',
      descripcion:
        'Asegúrate de que la visita ya tiene el código en su teléfono o impreso.',
      advertencia:
        'El código no se guarda en ninguna parte y no se puede volver a enseñar. Si se pierde, hay que dar un pase nuevo.',
      textoConfirmar: 'Ya la entregué',
    });
    if (r.confirmado) setCredencial(null);
  }

  async function cancelar(visita: Visita) {
    if (!tenantId) return;
    const r = await confirmar({
      titulo: `¿Cancelar el pase de ${visita.nombre}?`,
      descripcion: `El código deja de abrir de inmediato. Vigencia actual: ${cuando(visita.desde)} a ${cuando(visita.hasta)}.`,
      destructivo: true,
      textoConfirmar: 'Cancelar el pase',
      textoCancelar: 'Dejarlo como está',
    });
    if (!r.confirmado) return;

    try {
      await pasesDeVisita.cancelar(tenantId, visita.id);
      aviso.exito(`El pase de ${visita.nombre} ya no abre.`);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    }
  }

  /**
   * «Ya salió». Cierra el pase como usado: el código deja de abrir para
   * entrar. Salir sigue siendo libre siempre (ADR-0010); esto no retiene a
   * nadie, solo evita que el mismo QR sirva para volver a entrar.
   */
  async function consumir(visita: Visita) {
    if (!tenantId) return;
    const r = await confirmar({
      titulo: `¿${visita.nombre} ya se fue?`,
      descripcion:
        'El pase queda como usado y su código deja de abrir para entrar. Queda registrado con tu usuario.',
      textoConfirmar: 'Sí, ya salió',
      textoCancelar: 'Todavía no',
    });
    if (!r.confirmado) return;
    setOcupada(visita.id);
    try {
      await pasesDeVisita.consumir(tenantId, visita.id);
      aviso.exito(`Listo: el pase de ${visita.nombre} quedó como usado.`);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupada(null);
    }
  }

  /**
   * Pedir el código otra vez a una visita que se quedó «sin código» porque
   * Hik-Connect no contestó. Los niveles no se guardan en la visita, así que
   * se usa el grupo de puertas elegido en el formulario y se dice cuál.
   */
  async function reintentar(visita: Visita) {
    if (!tenantId) return;
    const nivel = niveles.find((n) => n.hctAccessLevelId === form.accessLevelId);
    if (!nivel) {
      aviso.error('Elige primero «Por qué puertas» en el formulario de nuevo pase.');
      return;
    }
    const r = await confirmar({
      titulo: `¿Pedir el código de ${visita.nombre}?`,
      descripcion: `Se le pide a Hik-Connect un código para las puertas de «${nivel.nombre}», válido hasta ${cuando(visita.hasta)}.`,
      textoConfirmar: 'Pedir el código',
    });
    if (!r.confirmado) return;
    setOcupada(visita.id);
    try {
      const creada = await pasesDeVisita.reintentar(tenantId, visita.id, {
        accessLevelIds: [nivel.hctAccessLevelId],
        zona: dayjs().format('Z'),
      });
      setCredencial(creada);
      aviso.exito(`Ya hay código para ${creada.nombre}.`);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupada(null);
    }
  }

  /** Otro pase para la misma persona: se rellena el formulario y se enfoca. */
  function otroPase(visita: Visita) {
    setForm((f) => ({ ...f, nombre: visita.nombre, telefono: visita.telefono ?? '' }));
    empezarAhora();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(() => nombreRef.current?.focus(), 250);
  }

  async function copiarPin(pin: string) {
    try {
      await navigator.clipboard.writeText(pin);
      aviso.exito('Clave copiada.');
    } catch {
      aviso.error('No se pudo copiar; díctala o escríbela.');
    }
  }

  function exportar() {
    const csv = csvDePases(visibles, cuando, ahora);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `visitas-${dayjs(ahora).format('YYYY-MM-DD')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  /* ── Tabla ──────────────────────────────────────────────────────────── */

  const conteo = contarPases(lista, ahora);
  const visibles = filtrarPases(lista, { vista, q }, ahora);

  /** Cada cifra de arriba abre su lista: elige la situación, quita la búsqueda y baja a los pases. */
  const verLista = (laVista: VistaPases) => {
    setVista(laVista);
    setQ('');
    requestAnimationFrame(() => document.getElementById('pases-dados')?.scrollIntoView({ block: 'start' }));
  };

  const columnas: GridColDef<Visita>[] = [
    {
      field: 'nombre',
      headerName: 'Visitante',
      flex: 1,
      minWidth: 200,
      renderCell: (p) => (
        <Stack sx={{ height: '100%', justifyContent: 'center', minWidth: 0 }}>
          <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>
            {p.row.nombre}
          </Typography>
          {p.row.telefono && (
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }} noWrap>
              {p.row.telefono}
            </Typography>
          )}
        </Stack>
      ),
    },
    {
      field: 'desde',
      headerName: 'Puede pasar desde',
      // 180 y no 160: con el meridiano y el año, «4 sep 2026, 3:40 p.m.» se
      // cortaba con puntos suspensivos justo en la hora, que es el dato.
      width: 180,
      valueFormatter: (v: string) => cuando(v),
    },
    {
      field: 'hasta',
      headerName: 'Hasta',
      width: 180,
      valueFormatter: (v: string) => cuando(v),
    },
    {
      field: 'estado',
      headerName: 'Situación',
      width: 230,
      sortable: false,
      renderCell: (p) => {
        const e = estadoDelPase(p.row, ahora);
        const restan = e === 'VIGENTE' ? minutosRestantes(p.row, ahora) : null;
        // Va en la propia etiqueta y no en una segunda línea: la fila de la
        // tabla mide lo que mide y una segunda línea se corta a la mitad.
        return (
          <Stack sx={{ height: '100%', justifyContent: 'center' }}>
            <Tooltip title={AYUDA_PASE[e]}>
              <Chip
                size="small"
                label={restan !== null && restan <= 60 ? `${TEXTO_PASE[e]} · ${quedan(restan)}` : TEXTO_PASE[e]}
                color={restan !== null && restan <= 15 ? 'warning' : COLOR_PASE[e]}
                variant="outlined"
                sx={{ alignSelf: 'flex-start' }}
              />
            </Tooltip>
          </Stack>
        );
      },
    },
    {
      field: 'acciones',
      // Con la cabecera en blanco la columna no tiene nombre accesible y el
      // lector de pantalla anuncia «columna 5». Las otras pantallas la
      // llaman «Acciones»; esta también.
      headerName: 'Acciones',
      width: 300,
      sortable: false,
      renderCell: (p) => {
        const e = estadoDelPase(p.row, ahora);
        const enVuelo = ocupada === p.row.id;
        return (
          <Stack direction="row" spacing={0.5} alignItems="center" sx={{ height: '100%' }}>
            {(e === 'VIGENTE' || e === 'POR_EMPEZAR') && (
              <Button
                size="small"
                startIcon={<LogoutIcon />}
                disabled={enVuelo}
                onClick={() => void consumir(p.row)}
              >
                Ya salió
              </Button>
            )}
            {e === 'SIN_CODIGO' && (
              <Button
                size="small"
                color="warning"
                startIcon={<ReplayIcon />}
                disabled={enVuelo || niveles.length === 0}
                onClick={() => void reintentar(p.row)}
              >
                Pedir código
              </Button>
            )}
            {(e === 'VIGENTE' || e === 'POR_EMPEZAR' || e === 'SIN_CODIGO') && (
              <Button size="small" color="error" disabled={enVuelo} onClick={() => void cancelar(p.row)}>
                Cancelar
              </Button>
            )}
            {(e === 'USADA' || e === 'VENCIDA' || e === 'CANCELADA') && (
              <Tooltip title="Rellena el formulario con su nombre y teléfono">
                <Button size="small" startIcon={<CopyAllIcon />} onClick={() => otroPase(p.row)}>
                  Otro pase
                </Button>
              </Tooltip>
            )}
          </Stack>
        );
      },
    },
  ];

  /* ── Pantalla ───────────────────────────────────────────────────────── */

  return (
    <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="es-mx">
      <Pagina
        titulo="Visitas"
        descripcion="Pases temporales para quien no tiene el rostro dado de alta: proveedores, papás con cita y mantenimiento. El código abre solo las puertas del nivel que elijas y solo en el horario que le pongas."
      >
        {/* Al imprimir sale solo la credencial: el papel es para la visita,
            no el historial del mostrador. */}
        <GlobalStyles
          styles={{
            '@media print': {
              'body *': { visibility: 'hidden' },
              '.ae-credencial-imprimible, .ae-credencial-imprimible *': { visibility: 'visible' },
              '.ae-credencial-imprimible': { position: 'absolute', inset: 0, border: 'none' },
              '.ae-no-imprimir': { display: 'none !important' },
            },
          }}
        />

        {error !== null && <EstadoError error={error} onReintentar={() => void cargar()} />}

        {/* ── Indicadores del mostrador ── */}
        <FilaKpis compacta>
          {cargando ? (
            <KpisEsqueleto n={4} />
          ) : (
            <>
              <Kpi
                etiqueta="Pueden pasar ahora"
                valor={conteo.vigentes}
                ayuda="pases con código y en horario"
                tono="permitido"
                icono={<CheckCircleIcon />}
                alPulsar={() => verLista('vigentes')}
                etiquetaEnlace="Ver los pases que pueden pasar"
              />
              <Kpi
                etiqueta="Vencen en la próxima hora"
                valor={conteo.vencenPronto}
                ayuda={conteo.vencenPronto === 0 ? 'nadie con prisa' : 'avísales si siguen dentro'}
                tono={conteo.vencenPronto > 0 ? 'aviso' : 'neutro'}
                icono={<ScheduleIcon />}
                alPulsar={() => verLista('por-vencer')}
                etiquetaEnlace="Ver los pases que vencen pronto"
              />
              <Kpi
                etiqueta="Sin código"
                valor={conteo['sin-codigo']}
                ayuda={conteo['sin-codigo'] === 0 ? 'todas tienen QR' : 'el torniquete no contestó'}
                tono={conteo['sin-codigo'] > 0 ? 'peligro' : 'neutro'}
                icono={<WarningIcon />}
                detalle="Visitas guardadas que se quedaron sin su código QR. Pide el código otra vez desde la tabla o cancélalas."
                alPulsar={() => verLista('sin-codigo')}
                etiquetaEnlace="Ver los pases sin código"
              />
              <Kpi
                etiqueta="Pases en la lista"
                valor={conteo.todas}
                ayuda={`${conteo.abiertas} ${conteo.abiertas === 1 ? 'abierto' : 'abiertos'} · ${conteo.cerradas} ${conteo.cerradas === 1 ? 'cerrado' : 'cerrados'}`}
                icono={<BadgeIcon />}
                alPulsar={() => verLista('todas')}
                etiquetaEnlace="Ver todos los pases"
              />
            </>
          )}
        </FilaKpis>

        {/* La credencial manda: mientras esté en pantalla, es lo único que
            importa, porque en cuanto se cierre no vuelve. */}
        {credencial && (
          <Card
            className="ae-credencial-imprimible"
            sx={{ borderColor: 'var(--ae-primario)', borderWidth: 2 }}
          >
            <CardContent>
              <Stack spacing={2}>
                <Box>
                  <Typography variant="h4" component="h2">
                    Credencial de {credencial.nombre}
                  </Typography>
                  <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                    Enséñasela ahora para que la fotografíe, o imprímela. Vale de{' '}
                    {cuando(credencial.desde)} a {cuando(credencial.hasta)}.
                  </Typography>
                </Box>

                <Alert severity="warning" className="ae-no-imprimir">
                  <AlertTitle>Se enseña una sola vez</AlertTitle>
                  El código no se guarda en el sistema del colegio: es una llave y guardarla
                  sería dejar una copia hecha. Si se cierra esta tarjeta, hay que dar un pase
                  nuevo.
                </Alert>

                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  spacing={3}
                  alignItems={{ xs: 'stretch', sm: 'flex-start' }}
                >
                  {credencial.qrBase64 ? (
                    <Box
                      component="img"
                      alt={`Código de acceso de ${credencial.nombre}`}
                      src={
                        credencial.qrBase64.startsWith('data:')
                          ? credencial.qrBase64
                          : `data:image/png;base64,${credencial.qrBase64}`
                      }
                      sx={{
                        width: 240,
                        height: 240,
                        // Blanco literal, y es la excepción deliberada a «cero
                        // hexes» que comparte con la credencial QR de `/acceso`:
                        // un lector de códigos necesita blanco puro detrás. Con
                        // un token de superficie, el día que un colegio traiga
                        // su marca el fondo deja de ser blanco y el código deja
                        // de leerse — y el visitante se queda en la puerta.
                        bgcolor: '#ffffff',
                        p: 1.5,
                        borderRadius: 'var(--ae-radio-md)',
                        border: '1px solid var(--ae-borde)',
                        alignSelf: 'flex-start',
                      }}
                    />
                  ) : (
                    <Alert severity="info" icon={<QrIcon />} sx={{ flex: 1 }}>
                      El pase quedó registrado pero todavía no hay código. Suele significar que
                      el sistema de los torniquetes no contestó; cancélalo y vuelve a darlo dentro de un momento.
                    </Alert>
                  )}

                  <Stack spacing={2} sx={{ flex: 1, minWidth: 0 }}>
                    {credencial.respaldoPin && (
                      <Box>
                        <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
                          Clave de respaldo
                        </Typography>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Typography
                            className="ae-cifras"
                            sx={{ fontSize: 'var(--ae-texto-3xl)', fontWeight: 700, letterSpacing: '0.1em' }}
                          >
                            {credencial.respaldoPin}
                          </Typography>
                          <Tooltip title="Copiar la clave">
                            <IconButton
                              className="ae-no-imprimir"
                              aria-label="Copiar la clave de respaldo"
                              onClick={() => void copiarPin(credencial.respaldoPin as string)}
                            >
                              <CopyIcon />
                            </IconButton>
                          </Tooltip>
                        </Stack>
                        <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                          Por si en la puerta no puede enseñar el teléfono.
                        </Typography>
                      </Box>
                    )}
                    <Stack
                      direction="row"
                      spacing={1}
                      className="ae-no-imprimir"
                      sx={{ flexWrap: 'wrap', gap: 1 }}
                    >
                      {credencial.qrBase64 && (
                        <Button
                          variant="contained"
                          startIcon={<PrintIcon />}
                          onClick={() => window.print()}
                        >
                          Imprimir
                        </Button>
                      )}
                      <Button
                        variant="outlined"
                        startIcon={<VisibilityOffIcon />}
                        onClick={() => void ocultarCredencial()}
                      >
                        Ya la entregué
                      </Button>
                    </Stack>
                  </Stack>
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        )}

        {/* ── Nuevo pase ── */}
        <Seccion
          titulo="Nuevo pase"
          descripcion="Con la visita delante: nombre, cuándo puede pasar y por dónde."
        >
          <Card component="form" onSubmit={crear}>
            <CardContent>
              <Stack spacing={2.5}>
                <Box
                  sx={{
                    display: 'grid',
                    gap: 2,
                    gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
                  }}
                >
                  <TextField
                    required
                    label="Nombre de la visita"
                    inputRef={nombreRef}
                    inputProps={{ maxLength: 120 }}
                    value={form.nombre}
                    onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                    autoComplete="off"
                    helperText="Como venga en su identificación."
                  />
                  <TextField
                    label="Teléfono"
                    type="tel"
                    inputProps={{ maxLength: 30, inputMode: 'tel' }}
                    value={form.telefono}
                    onChange={(e) => setForm({ ...form, telefono: e.target.value })}
                    autoComplete="off"
                    helperText="Opcional. Sirve para avisarle si algo cambia."
                  />

                  <DateTimePicker
                    label="Puede pasar desde"
                    value={form.desde}
                    onChange={(v) => setForm((f) => ({ ...f, desde: v }))}
                    // Reloj de 24 horas: «6:00» sin más se presta a que el pase
                    // valga por la tarde y la visita venga por la mañana.
                    ampm={false}
                    format="DD/MM/YYYY HH:mm"
                    slotProps={{
                      textField: { required: true, helperText: 'Día y hora en que se le espera.' },
                    }}
                  />
                  <DateTimePicker
                    label="Y hasta"
                    value={form.hasta}
                    onChange={(v) => {
                      setDuracion(null);
                      setForm((f) => ({ ...f, hasta: v }));
                    }}
                    ampm={false}
                    format="DD/MM/YYYY HH:mm"
                    minDateTime={form.desde ?? undefined}
                    slotProps={{
                      textField: {
                        required: true,
                        error: rangoAlReves || hastaEnPasado,
                        helperText: rangoAlReves
                          ? 'Tiene que ser posterior a la hora de entrada.'
                          : hastaEnPasado
                            ? 'Esa hora ya pasó: el código nacería vencido.'
                            : 'Pasada esa hora el código deja de abrir solo.',
                      },
                    }}
                  />

                  <TextField
                    select
                    required
                    label="Por qué puertas"
                    value={form.accessLevelId}
                    onChange={(e) => setForm({ ...form, accessLevelId: e.target.value })}
                    disabled={niveles.length === 0}
                    helperText={
                      niveles.length === 0
                        ? 'No hay grupos de puertas dados de alta. Se copian desde Acceso u Onboarding.'
                        : 'El código solo abre las puertas de este grupo.'
                    }
                  >
                    {niveles.map((n) => (
                      <MenuItem key={n.id} value={n.hctAccessLevelId}>
                        {n.nombre}
                      </MenuItem>
                    ))}
                  </TextField>

                  <TextField
                    label="Veces que puede abrir"
                    type="number"
                    value={form.aperturas}
                    onChange={(e) => setForm({ ...form, aperturas: e.target.value })}
                    inputProps={{ min: 1, max: 200 }}
                    error={aperturasInvalidas}
                    helperText={
                      aperturasInvalidas
                        ? 'Un número entero entre 1 y 200.'
                        : 'Cuatro cubre entrar, salir y un imprevisto.'
                    }
                  />
                </Box>

                {/* Duraciones rápidas: con la visita delante nadie quiere
                    abrir dos calendarios para decir «dos horas». */}
                <Stack spacing={1}>
                  <Typography variant="body2" component="p" id="duracion-rapida" sx={{ color: 'var(--ae-texto-suave)' }}>
                    Duración rápida
                  </Typography>
                  <Stack
                    direction="row"
                    role="group"
                    aria-labelledby="duracion-rapida"
                    sx={{ flexWrap: 'wrap', gap: 1 }}
                  >
                    <Chip label="Empieza ahora" icon={<ScheduleIcon />} onClick={empezarAhora} variant="outlined" />
                    {DURACIONES.map((d) => (
                      <Chip
                        key={d.valor}
                        label={d.etiqueta}
                        onClick={() => elegirDuracion(d.valor)}
                        color={duracion === d.valor ? 'primary' : 'default'}
                        variant={duracion === d.valor ? 'filled' : 'outlined'}
                        aria-pressed={duracion === d.valor}
                      />
                    ))}
                  </Stack>
                </Stack>

                <Box>
                  <Button
                    type="submit"
                    variant="contained"
                    size="large"
                    startIcon={<BadgeIcon />}
                    disabled={!puedeEnviar}
                  >
                    {enviando ? 'Pidiendo el código…' : 'Dar el pase'}
                  </Button>
                </Box>
              </Stack>
            </CardContent>
          </Card>
        </Seccion>

        {/* ── Historial ── */}
        <Seccion
          id="pases-dados"
          titulo="Pases dados"
          descripcion="Los últimos 200. «Ya salió» y «Cancelar» hacen que el código deje de abrir en el momento; los vencidos dejan de abrir solos."
          acciones={
            <Button
              variant="outlined"
              startIcon={<DownloadIcon />}
              disabled={visibles.length === 0}
              onClick={exportar}
            >
              Exportar CSV
            </Button>
          }
        >
          <Card component="search" aria-label="Filtrar pases">
            <CardContent>
              <Stack spacing={2}>
                <TextField
                  size="small"
                  label="Buscar por nombre o teléfono"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  autoComplete="off"
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchIcon fontSize="small" />
                      </InputAdornment>
                    ),
                    endAdornment: q ? (
                      <InputAdornment position="end">
                        <IconButton size="small" aria-label="Borrar la búsqueda" onClick={() => setQ('')}>
                          <ClearIcon fontSize="small" />
                        </IconButton>
                      </InputAdornment>
                    ) : undefined,
                  }}
                />
                <Stack direction="row" role="group" aria-label="Situación" sx={{ flexWrap: 'wrap', gap: 1 }}>
                  {VISTAS_PASES.map((v) => (
                    <Chip
                      key={v.valor}
                      label={`${v.etiqueta} · ${conteo[v.valor]}`}
                      onClick={() => setVista(v.valor)}
                      color={vista === v.valor ? 'primary' : 'default'}
                      variant={vista === v.valor ? 'filled' : 'outlined'}
                      aria-pressed={vista === v.valor}
                    />
                  ))}
                </Stack>
              </Stack>
            </CardContent>
          </Card>
          <Typography variant="body2" role="status" aria-live="polite" sx={{ color: 'var(--ae-texto-suave)' }}>
            {visibles.length === lista.length
              ? `${visibles.length} ${lista.length === 1 ? 'pase' : 'pases'}.`
              : `${visibles.length} de ${lista.length} ${lista.length === 1 ? 'pase' : 'pases'}.`}
          </Typography>
          <Tabla
            filas={visibles}
            columnas={columnas}
            cargando={cargando}
            secundarias={SECUNDARIAS}
            etiqueta="Pases de visitante"
            vacio={
              lista.length === 0
                ? {
                    titulo: 'Todavía no se ha dado ningún pase',
                    descripcion:
                      'Cuando llegue alguien que no tiene el rostro dado de alta, dale un pase con el formulario de arriba y aparecerá aquí.',
                  }
                : {
                    titulo: 'Ningún pase con ese filtro',
                    descripcion: 'Prueba con «Todas» o busca por otro trozo del nombre.',
                    accion: (
                      <Button
                        variant="outlined"
                        onClick={() => {
                          setVista('todas');
                          setQ('');
                        }}
                      >
                        Ver todos los pases
                      </Button>
                    ),
                  }
            }
          />
        </Seccion>
      </Pagina>
    </LocalizationProvider>
  );
}
