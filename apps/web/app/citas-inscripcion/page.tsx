'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Paper,
  Stack,
  Switch,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import EventAvailableIcon from '@mui/icons-material/EventAvailableOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import SearchIcon from '@mui/icons-material/Search';

import { Cargando, EstadoError, EstadoVacio, Pagina, Seccion, useAviso, useConfirmar, usePermisos } from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import { SinUniversidad } from '../../components/universidad/sin-universidad';
import { VistaInscripcion } from '../../components/universidad/vista-inscripcion';
import { Etiqueta } from '../../components/universidad/etiqueta';
import {
  aEntradaLocal,
  citasDeInscripcion,
  deEntradaLocal,
  MOTIVO_BLOQUEO,
  ofertaUniversidad,
  type AlumnoConCita,
  type CitasDelPeriodo,
  type MotivoBloqueo,
  type PeriodoLectivo,
  type ProyeccionInscripcion,
  fechaYHora24,
} from '../../lib/api-universidad';

/**
 * Citas y bloqueos de inscripción (bloque 5), la mesa de control escolar.
 *
 * Las citas en lote van por avance: quien lleva más créditos acreditados entra primero, en turnos. Los bloqueos
 * detienen la inscripción: el de adeudo lo pone y lo quita el estado de cuenta (no se toca a mano); los de
 * documentos, académico u otro los pone y los libera control escolar con un motivo que el alumno lee. «Ventanilla»
 * inscribe por el alumno sin esperar su cita; cupo, choque, prerrequisitos, tope y bloqueos sí cuentan.
 */
export default function CitasInscripcionPage() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const tenantId = yo?.tenantId ?? null;
  const completo = useMediaQuery(useTheme().breakpoints.down('sm'));

  const [periodos, setPeriodos] = React.useState<PeriodoLectivo[] | null>(null);
  const [periodoId, setPeriodoId] = React.useState<string | null>(null);
  const [datos, setDatos] = React.useState<CitasDelPeriodo | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [guardando, setGuardando] = React.useState(false);
  const [buscar, setBuscar] = React.useState('');
  const [vista, setVista] = React.useState<'TODOS' | 'SIN_CITA' | 'BLOQUEADOS'>('TODOS');
  const [dlgLote, setDlgLote] = React.useState(false);
  const [dlgCita, setDlgCita] = React.useState<AlumnoConCita | null>(null);
  const [dlgBloqueo, setDlgBloqueo] = React.useState<AlumnoConCita | null>(null);
  const [ventanilla, setVentanilla] = React.useState<AlumnoConCita | null>(null);

  const cargarPeriodos = React.useCallback(async () => {
    if (!tenantId) return;
    setError(null);
    try {
      const p = await ofertaUniversidad.periodos(tenantId);
      setPeriodos(p);
      setPeriodoId((a) => (a && p.some((x) => x.id === a) ? a : (p[0]?.id ?? null)));
    } catch (e) {
      setError(e);
      setPeriodos((x) => x ?? []);
    }
  }, [tenantId]);

  const cargar = React.useCallback(async () => {
    if (!tenantId || !periodoId) return;
    try {
      setDatos(await citasDeInscripcion.listar(tenantId, periodoId));
    } catch (e) {
      setError(e);
    }
  }, [tenantId, periodoId]);

  const puede = permisos.puedeGestionarCitas || permisos.puedeGestionarBloqueos;
  React.useEffect(() => {
    if (puede) void cargarPeriodos();
  }, [cargarPeriodos, puede]);
  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const visibles = React.useMemo(() => {
    const q = buscar.trim().toLocaleLowerCase('es-MX');
    const carrera = (a: AlumnoConCita) => `${a.carrera?.clave ?? ''} ${a.carrera?.nombre ?? ''}`.toLocaleLowerCase('es-MX');
    return (datos?.alumnos ?? [])
      .filter(
        (a) =>
          (vista !== 'BLOQUEADOS' || a.bloqueos.length > 0) &&
          (vista !== 'SIN_CITA' || !a.cita) &&
          (!q || a.nombre.toLocaleLowerCase('es-MX').includes(q) || carrera(a).includes(q)),
      )
      // Lo que pide acción va arriba: quien no tiene cita; después, en el orden de su cita (el de la API).
      .map((a, i) => ({ a, i }))
      .sort((x, y) => Number(!!x.a.cita) - Number(!!y.a.cita) || x.i - y.i)
      .map((x) => x.a);
  }, [datos, buscar, vista]);

  if (yo && permisos.ofertaLibre === false) return <SinUniversidad titulo="Citas y bloqueos" />;

  if (yo && !puede) {
    return (
      <Pagina titulo="Citas y bloqueos">
        <EstadoVacio icono={<LockIcon />} titulo="Sin acceso" descripcion="Las citas y los bloqueos los lleva control escolar." />
      </Pagina>
    );
  }

  async function correr(accion: () => Promise<void>) {
    setGuardando(true);
    try {
      await accion();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  const periodo = periodos?.find((p) => p.id === periodoId) ?? null;

  return (
    <Pagina
      titulo="Citas y bloqueos"
      descripcion="Cuándo se inscribe cada alumno, quién está bloqueado y la ventanilla."
      acciones={
        periodo && (
          <>
            {permisos.puedeGestionarBloqueos && (
              <Button
                variant="outlined"
                disabled={guardando}
                onClick={() =>
                  tenantId &&
                  correr(async () => {
                    const r = await citasDeInscripcion.sincronizarAdeudos(tenantId);
                    aviso.exito(`Revisé ${r.revisados} estados de cuenta: ${r.bloqueados} con adeudo vencido.`);
                    await cargar();
                  })
                }
              >
                Revisar adeudos
              </Button>
            )}
            {permisos.puedeGestionarCitas && (
              <Button variant="contained" startIcon={<EventAvailableIcon />} onClick={() => setDlgLote(true)}>
                Dar citas en lote
              </Button>
            )}
          </>
        )
      }
    >
      {error != null && <EstadoError error={error} onReintentar={() => void cargarPeriodos()} />}
      {periodos === null && error == null && <Cargando etiqueta="Buscando los periodos…" alto={240} />}
      {periodos && periodos.length === 0 && (
        <EstadoVacio
          icono={<EventAvailableIcon />}
          titulo="Todavía no hay periodos lectivos"
          descripcion="Las citas son de un periodo: créalo en «Oferta académica»."
        />
      )}

      {periodo && (
        <>
          <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 } }}>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }}>
              <TextField size="small" select label="Periodo" value={periodo.id} onChange={(e) => setPeriodoId(e.target.value)} sx={{ width: { xs: '100%', md: 280 }, flexShrink: 0 }}>
                {periodos!.map((p) => (
                  <MenuItem key={p.id} value={p.id}>
                    {p.nombre} ({p.clave})
                  </MenuItem>
                ))}
              </TextField>
              {datos && (
                <Box sx={{ display: 'flex', gap: { xs: 2, sm: 4 }, flexWrap: 'wrap', flex: 1 }}>
                  <Cifra valor={datos.resumen.alumnos} texto="alumnos" />
                  <Cifra valor={datos.resumen.conCita} texto="con cita" />
                  <Cifra valor={datos.resumen.alumnos - datos.resumen.conCita} texto="sin cita" alerta={datos.resumen.alumnos - datos.resumen.conCita > 0} />
                  <Cifra valor={datos.resumen.bloqueados} texto="bloqueados" alerta={datos.resumen.bloqueados > 0} />
                </Box>
              )}
            </Stack>
          </Paper>

          <Seccion titulo="Alumnos" descripcion="Primero quienes no tienen cita; después, en el orden de su cita.">
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
              <TextField size="small"
                value={buscar}
                onChange={(e) => setBuscar(e.target.value)}
                placeholder="Buscar por nombre o carrera"
                type="search"
                autoComplete="off"
                inputProps={{ 'aria-label': 'Buscar alumno' }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon />
                    </InputAdornment>
                  ),
                }}
                sx={{ flex: 1, maxWidth: { sm: 420 } }}
              />
              {datos && (
                <Box role="group" aria-label="Mostrar" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                  {(
                    [
                      ['TODOS', 'Todos', datos.resumen.alumnos],
                      ['SIN_CITA', 'Sin cita', datos.resumen.alumnos - datos.resumen.conCita],
                      ['BLOQUEADOS', 'Bloqueados', datos.resumen.bloqueados],
                    ] as const
                  )
                    .filter(([v, , n]) => v === 'TODOS' || v === vista || n > 0)
                    .map(([v, texto, n]) => (
                      <Chip
                        key={v}
                        clickable
                        color={vista === v ? 'primary' : 'default'}
                        variant={vista === v ? 'filled' : 'outlined'}
                        onClick={() => setVista(v)}
                        label={`${texto} · ${n}`}
                      />
                    ))}
                </Box>
              )}
            </Stack>
            {!datos && <Cargando etiqueta="Buscando a los alumnos…" alto={160} />}
            {datos && datos.alumnos.length === 0 && (
              <EstadoVacio titulo="No hay alumnos de universidad activos" descripcion="Cuando los haya, aparecen aquí con su cita." enTarjeta />
            )}
            {datos && datos.alumnos.length > 0 && visibles.length === 0 && (
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                {buscar.trim() ? 'Nadie coincide con la búsqueda.' : 'Nadie en esta vista.'}
              </Typography>
            )}
            <Paper variant="outlined" component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: visibles.length ? 'block' : 'none' }}>
              <Box
                component="li"
                aria-hidden
                sx={{
                  display: { xs: 'none', md: 'grid' },
                  gridTemplateColumns: COLUMNAS_ALUMNO,
                  gap: 2,
                  px: 2,
                  py: 1,
                  pr: 8,
                  borderBottom: '1px solid var(--ae-borde)',
                  color: 'var(--ae-texto-suave)',
                  fontSize: 'var(--ae-texto-sm)',
                  fontWeight: 600,
                }}
              >
                <span>Alumno</span>
                <span>Créditos acreditados</span>
                <span>Cita de inscripción</span>
              </Box>
              {visibles.map((a, n) => (
                <FilaAlumno
                  key={a.id}
                  a={a}
                  primero={n === 0}
                  puedeCitas={permisos.puedeGestionarCitas}
                  puedeBloqueos={permisos.puedeGestionarBloqueos}
                  alCita={() => setDlgCita(a)}
                  alBloquear={() => setDlgBloqueo(a)}
                  alVentanilla={() => setVentanilla(a)}
                  alLiberar={async (b) => {
                    if (!tenantId) return;
                    const r = await confirmar({
                      titulo: `¿Liberar el bloqueo de ${a.nombre}?`,
                      descripcion: `«${b.descripcion}». Podrá inscribirse en cuanto su cita abra.`,
                      textoConfirmar: 'Liberar',
                    });
                    if (r.confirmado)
                      await correr(async () => {
                        await citasDeInscripcion.liberar(tenantId, b.id);
                        aviso.exito('Bloqueo liberado.');
                        await cargar();
                      });
                  }}
                />
              ))}
            </Paper>
          </Seccion>
        </>
      )}

      {periodo && (
        <DialogoLote
          abierto={dlgLote}
          completo={completo}
          periodo={periodo}
          alCerrar={() => setDlgLote(false)}
          alVistaPrevia={(d) => (tenantId ? citasDeInscripcion.enLote(tenantId, periodo.id, { ...d, confirmar: false }) : Promise.reject())}
          alConfirmar={(d) =>
            tenantId &&
            correr(async () => {
              const r = await citasDeInscripcion.enLote(tenantId, periodo.id, { ...d, confirmar: true });
              aviso.exito(`${r.alumnos} citas asignadas.`);
              setDlgLote(false);
              await cargar();
            })
          }
        />
      )}

      <DialogoCita
        alumno={dlgCita}
        completo={completo}
        guardando={guardando}
        alCerrar={() => setDlgCita(null)}
        alGuardar={(abre) =>
          tenantId &&
          periodo &&
          dlgCita &&
          correr(async () => {
            await citasDeInscripcion.poner(tenantId, periodo.id, dlgCita.id, abre);
            aviso.exito(abre ? `Cita de ${dlgCita.nombre}: ${fechaYHora24(abre)}.` : `Se quitó la cita de ${dlgCita.nombre}.`);
            setDlgCita(null);
            await cargar();
          })
        }
      />

      <DialogoBloqueo
        alumno={dlgBloqueo}
        completo={completo}
        guardando={guardando}
        alCerrar={() => setDlgBloqueo(null)}
        alGuardar={(motivo, descripcion) =>
          tenantId &&
          dlgBloqueo &&
          correr(async () => {
            await citasDeInscripcion.bloquear(tenantId, dlgBloqueo.id, { motivo, descripcion });
            aviso.exito(`${dlgBloqueo.nombre} quedó bloqueado para inscribirse.`);
            setDlgBloqueo(null);
            await cargar();
          })
        }
      />

      {tenantId && periodo && (
        <Ventanilla
          tenantId={tenantId}
          periodoId={periodo.id}
          alumno={ventanilla}
          completo={completo}
          alCerrar={() => {
            setVentanilla(null);
            void cargar();
          }}
        />
      )}
    </Pagina>
  );
}

const COLUMNAS_ALUMNO = 'minmax(0, 1fr) 150px 240px';

function Cifra({ valor, texto, alerta }: { valor: number; texto: string; alerta?: boolean }) {
  return (
    <Box>
      <Typography component="p" className="ae-cifras" sx={{ fontSize: 'var(--ae-texto-2xl)', lineHeight: 1.2, fontWeight: 700, color: alerta ? 'var(--ae-aviso)' : undefined }}>
        {valor}
      </Typography>
      <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
        {texto}
      </Typography>
    </Box>
  );
}

function FilaAlumno({
  a,
  primero,
  puedeCitas,
  puedeBloqueos,
  alCita,
  alBloquear,
  alVentanilla,
  alLiberar,
}: {
  a: AlumnoConCita;
  primero: boolean;
  puedeCitas: boolean;
  puedeBloqueos: boolean;
  alCita: () => void;
  alBloquear: () => void;
  alVentanilla: () => void;
  alLiberar: (b: AlumnoConCita['bloqueos'][number]) => void;
}) {
  const [menu, setMenu] = React.useState<HTMLElement | null>(null);
  return (
    <Box component="li" sx={{ px: 2, py: 1.5, borderTop: primero ? 'none' : '1px solid var(--ae-borde)' }}>
      <Stack direction="row" spacing={1.5} alignItems="flex-start">
        <Box
          sx={{
            flex: 1,
            minWidth: 0,
            display: 'grid',
            gap: { xs: 0.5, md: 2 },
            gridTemplateColumns: { xs: '1fr', md: COLUMNAS_ALUMNO },
            alignItems: { md: 'center' },
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body1" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
              {a.nombre}
            </Typography>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', overflowWrap: 'anywhere' }}>
              {a.carrera?.nombre ?? 'Sin carrera'}
              <Box component="span" sx={{ display: { md: 'none' } }}>
                {` · ${a.creditosAcreditados} créditos`}
              </Box>
            </Typography>
          </Box>
          <Typography variant="body1" className="ae-cifras" sx={{ display: { xs: 'none', md: 'block' }, fontWeight: 600 }}>
            {a.creditosAcreditados}
          </Typography>
          <Box sx={{ minWidth: 0 }}>
            {a.cita ? (
              <Typography variant="body2">
                <Box component="span" sx={{ color: 'var(--ae-texto-suave)', display: { md: 'none' } }}>
                  Cita{' '}
                </Box>
                <strong>{fechaYHora24(a.cita.abre)}</strong>
              </Typography>
            ) : (
              <Stack direction="row" spacing={1} alignItems="center">
                <Etiqueta tono="aviso">Sin cita</Etiqueta>
                {puedeCitas && (
                  <Button size="small" variant="outlined" onClick={alCita}>
                    Dar cita
                  </Button>
                )}
              </Stack>
            )}
          </Box>
          {a.bloqueos.length > 0 && (
            <Stack spacing={0.5} sx={{ mt: { xs: 0.5, md: 0 }, gridColumn: { md: '1 / -1' } }}>
              {a.bloqueos.map((b) => (
                <Stack key={b.id} direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
                  <Etiqueta tono="peligro">
                    <LockIcon aria-hidden sx={{ fontSize: 14, mr: 0.5 }} />
                    {MOTIVO_BLOQUEO[b.motivo]}
                  </Etiqueta>
                  <Typography variant="body2" sx={{ overflowWrap: 'anywhere', flex: 1, minWidth: 0 }}>
                    {b.descripcion}
                  </Typography>
                  {puedeBloqueos && !b.automatico && (
                    <Button size="small" onClick={() => alLiberar(b)}>
                      Liberar
                    </Button>
                  )}
                </Stack>
              ))}
            </Stack>
          )}
        </Box>
        <IconButton aria-label={`Acciones de ${a.nombre}`} onClick={(e) => setMenu(e.currentTarget)}>
          <MoreVertIcon />
        </IconButton>
        <Menu anchorEl={menu} open={!!menu} onClose={() => setMenu(null)}>
          {puedeCitas && (
            <MenuItem
              onClick={() => {
                setMenu(null);
                alVentanilla();
              }}
            >
              Inscribir por ventanilla
            </MenuItem>
          )}
          {puedeCitas && (
            <MenuItem
              onClick={() => {
                setMenu(null);
                alCita();
              }}
            >
              {a.cita ? 'Cambiar cita' : 'Dar cita'}
            </MenuItem>
          )}
          {puedeBloqueos && (
            <MenuItem
              onClick={() => {
                setMenu(null);
                alBloquear();
              }}
            >
              Bloquear inscripción
            </MenuItem>
          )}
        </Menu>
      </Stack>
    </Box>
  );
}

function DialogoLote({
  abierto,
  completo,
  periodo,
  alCerrar,
  alVistaPrevia,
  alConfirmar,
}: {
  abierto: boolean;
  completo: boolean;
  periodo: PeriodoLectivo;
  alCerrar: () => void;
  alVistaPrevia: (d: { desde: string; minutosPorTurno: number; alumnosPorTurno: number; reemplazar: boolean }) => Promise<{
    alumnos: number;
    primera: string | null;
    ultima: string | null;
    omitidos: number;
  }>;
  alConfirmar: (d: { desde: string; minutosPorTurno: number; alumnosPorTurno: number; reemplazar: boolean }) => void;
}) {
  const [desde, setDesde] = React.useState('');
  const [minutos, setMinutos] = React.useState('30');
  const [porTurno, setPorTurno] = React.useState('25');
  const [reemplazar, setReemplazar] = React.useState(false);
  const [vista, setVista] = React.useState<{ alumnos: number; primera: string | null; ultima: string | null; omitidos: number } | null>(null);
  const [problema, setProblema] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (abierto) {
      setDesde(aEntradaLocal(periodo.inscripcionAbre));
      setVista(null);
      setProblema(null);
    }
  }, [abierto, periodo]);

  const d = desde ? { desde: deEntradaLocal(desde), minutosPorTurno: Number(minutos), alumnosPorTurno: Number(porTurno), reemplazar } : null;
  const clave = d ? JSON.stringify(d) : '';
  // La función del padre cambia en cada render: se lee de una referencia y la vista previa se pide solo cuando
  // cambian los datos (`clave`).
  const vistaPrevia = React.useRef(alVistaPrevia);
  vistaPrevia.current = alVistaPrevia;
  React.useEffect(() => {
    if (!abierto || !clave) return;
    const datos = JSON.parse(clave) as { desde: string; minutosPorTurno: number; alumnosPorTurno: number; reemplazar: boolean };
    let vivo = true;
    const t = setTimeout(() => {
      vistaPrevia.current(datos)
        .then((v) => {
          if (!vivo) return;
          setVista(v);
          setProblema(null);
        })
        .catch((e: unknown) => {
          if (!vivo) return;
          setVista(null);
          setProblema(e instanceof Error ? e.message : 'No se pudo calcular.');
        });
    }, 300);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [abierto, clave]);

  return (
    <Dialog open={abierto} onClose={alCerrar} fullScreen={completo} fullWidth maxWidth="sm">
      <DialogTitle>Citas en lote · {periodo.nombre}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            Entra primero quien lleva más créditos acreditados. Cada turno abre a su hora y la cita sigue abierta hasta el
            cierre de la inscripción.
          </Typography>
          <TextField size="small" type="datetime-local" label="Primer turno" value={desde} onChange={(e) => setDesde(e.target.value)} InputLabelProps={{ shrink: true }} />
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr' }}>
            <TextField size="small" label="Minutos por turno" type="number" value={minutos} onChange={(e) => setMinutos(e.target.value)} inputProps={{ min: 5, max: 1440, inputMode: 'numeric' }} />
            <TextField size="small" label="Alumnos por turno" type="number" value={porTurno} onChange={(e) => setPorTurno(e.target.value)} inputProps={{ min: 1, max: 500, inputMode: 'numeric' }} />
          </Box>
          <FormControlLabel control={<Switch checked={reemplazar} onChange={(e) => setReemplazar(e.target.checked)} />} label="Reemplazar las citas que ya tenían" />
          {problema && <Alert severity="warning">{problema}</Alert>}
          {vista && (
            <Alert severity={vista.alumnos ? 'info' : 'warning'}>
              {vista.alumnos
                ? `${vista.alumnos} citas: la primera ${vista.primera ? fechaYHora24(vista.primera) : ''} y la última ${vista.ultima ? fechaYHora24(vista.ultima) : ''}.`
                : 'No hay alumnos sin cita.'}
              {vista.omitidos > 0 && ` ${vista.omitidos} ya tenían cita y se respetan.`}
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={alCerrar}>Cancelar</Button>
        <Button variant="contained" disabled={!vista?.alumnos || !d} onClick={() => d && alConfirmar(d)}>
          Asignar {vista?.alumnos ? `${vista.alumnos} citas` : 'citas'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function DialogoCita({
  alumno,
  completo,
  guardando,
  alCerrar,
  alGuardar,
}: {
  alumno: AlumnoConCita | null;
  completo: boolean;
  guardando: boolean;
  alCerrar: () => void;
  alGuardar: (abre: string | null) => void;
}) {
  const [abre, setAbre] = React.useState('');
  React.useEffect(() => {
    if (alumno) setAbre(aEntradaLocal(alumno.cita?.abre ?? null));
  }, [alumno]);
  return (
    <Dialog open={!!alumno} onClose={alCerrar} fullScreen={completo} fullWidth maxWidth="xs">
      <DialogTitle>Cita de {alumno?.nombre}</DialogTitle>
      <DialogContent>
        <TextField size="small"
          type="datetime-local"
          label="Abre"
          value={abre}
          onChange={(e) => setAbre(e.target.value)}
          InputLabelProps={{ shrink: true }}
          fullWidth
          sx={{ mt: 1 }}
        />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        {alumno?.cita && (
          <Button color="error" onClick={() => alGuardar(null)} disabled={guardando} sx={{ mr: 'auto' }}>
            Quitar cita
          </Button>
        )}
        <Button onClick={alCerrar}>Cancelar</Button>
        <Button variant="contained" disabled={!abre || guardando} onClick={() => alGuardar(deEntradaLocal(abre))}>
          Guardar
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function DialogoBloqueo({
  alumno,
  completo,
  guardando,
  alCerrar,
  alGuardar,
}: {
  alumno: AlumnoConCita | null;
  completo: boolean;
  guardando: boolean;
  alCerrar: () => void;
  alGuardar: (motivo: MotivoBloqueo, descripcion: string) => void;
}) {
  const [motivo, setMotivo] = React.useState<MotivoBloqueo>('DOCUMENTOS');
  const [descripcion, setDescripcion] = React.useState('');
  React.useEffect(() => {
    if (alumno) {
      setMotivo('DOCUMENTOS');
      setDescripcion('');
    }
  }, [alumno]);
  const largo = descripcion.trim().length;
  return (
    <Dialog open={!!alumno} onClose={alCerrar} fullScreen={completo} fullWidth maxWidth="sm">
      <DialogTitle>Bloquear la inscripción de {alumno?.nombre}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField size="small" select label="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value as MotivoBloqueo)}>
            {(['DOCUMENTOS', 'ACADEMICO', 'OTRO'] as MotivoBloqueo[]).map((m) => (
              <MenuItem key={m} value={m}>
                {MOTIVO_BLOQUEO[m]}
              </MenuItem>
            ))}
          </TextField>
          <TextField size="small"
            label="Qué tiene que hacer el alumno"
            placeholder="Entrega tu certificado de bachillerato en control escolar."
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            multiline
            minRows={3}
            error={largo > 0 && (largo < 8 || largo > 240)}
            helperText={`${largo}/240 · el alumno lee este texto tal cual`}
          />
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            El bloqueo por adeudo no se pone aquí: lo pone y lo quita el estado de cuenta.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={alCerrar}>Cancelar</Button>
        <Button variant="contained" color="error" disabled={largo < 8 || largo > 240 || guardando} onClick={() => alGuardar(motivo, descripcion.trim())}>
          Bloquear
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function Ventanilla({
  tenantId,
  periodoId,
  alumno,
  completo,
  alCerrar,
}: {
  tenantId: string;
  periodoId: string;
  alumno: AlumnoConCita | null;
  completo: boolean;
  alCerrar: () => void;
}) {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [datos, setDatos] = React.useState<ProyeccionInscripcion | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [ocupado, setOcupado] = React.useState<string | null>(null);

  const cargar = React.useCallback(async () => {
    if (!alumno) return;
    setError(null);
    try {
      setDatos(await citasDeInscripcion.proyeccionDe(tenantId, alumno.id, periodoId));
    } catch (e) {
      setError(e);
    }
  }, [tenantId, periodoId, alumno]);

  React.useEffect(() => {
    setDatos(null);
    void cargar();
  }, [cargar]);

  async function mover(id: string, accion: () => Promise<unknown>, exito: string) {
    setOcupado(id);
    try {
      await accion();
      aviso.exito(exito);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
      await cargar();
    }
  }

  return (
    <Dialog open={!!alumno} onClose={alCerrar} fullScreen={completo} fullWidth maxWidth="md">
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1, pr: 1 }}>
        <Box sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>Ventanilla · {alumno?.nombre}</Box>
        <IconButton aria-label="Cerrar la ventanilla" onClick={alCerrar}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}
        {!datos && error == null && <Cargando etiqueta="Abriendo su inscripción…" alto={200} />}
        {datos && !datos.periodo && <Alert severity="info">{datos.mensaje}</Alert>}
        {datos && datos.periodo && alumno && (
          <VistaInscripcion
            datos={datos}
            ocupado={ocupado}
            ventanilla
            alInscribir={(s, m) =>
              void mover(s.id, () => citasDeInscripcion.inscribirPor(tenantId, alumno.id, s.id), `${alumno.nombre} quedó en ${m.nombre}${s.nrc ? ` (NRC ${s.nrc})` : ''}.`)
            }
            alDarDeBaja={async (cursoId, nombre) => {
              const r = await confirmar({ titulo: `¿Dar de baja ${nombre}?`, textoConfirmar: 'Dar de baja', destructivo: true });
              if (r.confirmado) void mover(cursoId, () => citasDeInscripcion.bajaPor(tenantId, alumno.id, cursoId), `Baja de ${nombre}.`);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
