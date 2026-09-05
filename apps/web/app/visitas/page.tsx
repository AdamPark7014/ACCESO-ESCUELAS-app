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
import type { EstadoVisita, NivelAccesoLocal, Visita } from '@escuela/dominio';
import {
  EstadoError,
  EstadoVacio,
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
   3. **El QR se enseñaba como una miniatura de 200 px con un botón
      «Ocultar»** sin decir que ocultarlo es definitivo. El QR no se guarda en
      ninguna base nuestra —es una credencial de acceso al colegio, guardarla
      sería crear una copia de la llave— así que se ve una vez y ya. Ahora se
      dice, se enseña grande, y ocultarlo se confirma.
   ══════════════════════════════════════════════════════════════════════════ */

/** Estados de la fila, en castellano de mostrador. */
const ESTADO: Record<EstadoVisita, { texto: string; color: 'default' | 'success' | 'warning' | 'error' }> = {
  PROGRAMADA: { texto: 'Programada', color: 'default' },
  ACTIVA: { texto: 'Puede pasar', color: 'success' },
  CONSUMIDA: { texto: 'Ya se usó', color: 'default' },
  CANCELADA: { texto: 'Cancelada', color: 'error' },
  EXPIRADA: { texto: 'Se le pasó la hora', color: 'warning' },
};

/** Un pase que ya no sirve para nada: no tiene sentido ofrecer cancelarlo. */
const CERRADAS: EstadoVisita[] = ['CANCELADA', 'CONSUMIDA', 'EXPIRADA'];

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
  const puedeEnviar =
    Boolean(form.nombre.trim()) &&
    Boolean(form.accessLevelId) &&
    Boolean(desde?.isValid() && hasta?.isValid()) &&
    !rangoAlReves &&
    !enviando;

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

  /* ── Tabla ──────────────────────────────────────────────────────────── */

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
      width: 190,
      renderCell: (p) => {
        const e = ESTADO[p.row.estado] ?? { texto: p.row.estado, color: 'default' as const };
        // Una visita programada sin pase en HCT es la huella de que Hikvision
        // no respondió al crearla. Decirlo evita que alguien la dé por buena.
        // Va en la propia etiqueta y no en una segunda línea: la fila de la
        // tabla mide lo que mide y una segunda línea se corta a la mitad.
        const sinPase = p.row.estado === 'PROGRAMADA' && !p.row.hctTempAuthId;
        return (
          <Stack sx={{ height: '100%', justifyContent: 'center' }}>
            <Chip
              size="small"
              label={sinPase ? 'Programada, sin código' : e.texto}
              color={sinPase ? 'warning' : e.color}
              variant="outlined"
            />
          </Stack>
        );
      },
    },
    {
      field: 'acciones',
      // Con la cabecera en blanco la columna no tiene nombre accesible y el
      // lector de pantalla anuncia «columna 5». Las otras ocho pantallas la
      // llaman «Acciones»; esta también.
      headerName: 'Acciones',
      width: 130,
      sortable: false,
      renderCell: (p) =>
        CERRADAS.includes(p.row.estado) ? null : (
          <Button size="small" color="error" onClick={() => cancelar(p.row)}>
            Cancelar
          </Button>
        ),
    },
  ];

  /* ── Pantalla ───────────────────────────────────────────────────────── */

  return (
    <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="es-mx">
      <Pagina
        titulo="Visitas"
        descripcion="Pases temporales para quien no tiene el rostro dado de alta: proveedores, papás con cita y mantenimiento. El código abre solo las puertas del nivel que elijas y solo en el horario que le pongas."
      >
        {error !== null && <EstadoError error={error} onReintentar={() => void cargar()} />}

        {/* La credencial manda: mientras esté en pantalla, es lo único que
            importa, porque en cuanto se cierre no vuelve. */}
        {credencial && (
          <Card sx={{ borderColor: 'var(--ae-primario)', borderWidth: 2 }}>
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

                <Alert severity="warning">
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
                      Hik-Connect no contestó; cancélalo y vuelve a darlo dentro de un momento.
                    </Alert>
                  )}

                  <Stack spacing={2} sx={{ flex: 1, minWidth: 0 }}>
                    {credencial.respaldoPin && (
                      <Box>
                        <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
                          Clave de respaldo
                        </Typography>
                        <Typography
                          className="ae-cifras"
                          sx={{ fontSize: 'var(--ae-texto-3xl)', fontWeight: 700, letterSpacing: '0.1em' }}
                        >
                          {credencial.respaldoPin}
                        </Typography>
                        <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                          Por si en la puerta no puede enseñar el teléfono.
                        </Typography>
                      </Box>
                    )}
                    <Box>
                      <Button
                        variant="outlined"
                        startIcon={<VisibilityOffIcon />}
                        onClick={() => void ocultarCredencial()}
                      >
                        Ya la entregué
                      </Button>
                    </Box>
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
                    value={form.nombre}
                    onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                    autoComplete="off"
                    helperText="Como venga en su identificación."
                  />
                  <TextField
                    label="Teléfono"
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
                    onChange={(v) => setForm((f) => ({ ...f, hasta: v }))}
                    ampm={false}
                    format="DD/MM/YYYY HH:mm"
                    minDateTime={form.desde ?? undefined}
                    slotProps={{
                      textField: {
                        required: true,
                        error: rangoAlReves,
                        helperText: rangoAlReves
                          ? 'Tiene que ser posterior a la hora de entrada.'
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
                    helperText="Cuatro cubre entrar, salir y un imprevisto."
                  />
                </Box>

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
          titulo="Pases dados"
          descripcion="Los últimos 200. Cancelar uno hace que su código deje de abrir en el momento."
        >
          <Tabla
            filas={lista}
            columnas={columnas}
            cargando={cargando}
            etiqueta="Pases de visitante"
            vacio={{
              titulo: 'Todavía no se ha dado ningún pase',
              descripcion:
                'Cuando llegue alguien que no tiene el rostro dado de alta, dale un pase con el formulario de arriba y aparecerá aquí.',
            }}
          />
        </Seccion>
      </Pagina>
    </LocalizationProvider>
  );
}
