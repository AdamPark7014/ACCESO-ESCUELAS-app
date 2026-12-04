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
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  MenuItem,
  Stack,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddIcon from '@mui/icons-material/AddOutlined';
import DeleteIcon from '@mui/icons-material/DeleteOutlineOutlined';
import EventNoteIcon from '@mui/icons-material/EventNoteOutlined';

import { Cargando, EstadoError, EstadoVacio, Pagina, useAviso, useConfirmar, usePermisos } from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import { ErrorApi, horario, type BloqueDelHorario, type EstadoClase, type PaseDeClase } from '../../lib/api';
import { TACTIL } from '../conducta/_piezas/tactil';
import { DIAS, delDia, diasVisibles, ESTADO_CLASE_LEGIBLE, hoyDelColegio, rango } from './_piezas/semana';

/**
 * El horario de la semana. Dirección elige el grupo y lo arma; el maestro ve
 * su semana y pasa lista desde la clase; la familia y el alumno ven el de su
 * grupo. En el teléfono, un día a la vez (hoy primero); en escritorio, la
 * semana en columnas.
 */
export function PantallaHorario() {
  const usuario = useUsuario();
  const permisos = usePermisos();
  const tema = useTheme();
  const ancho = useMediaQuery(tema.breakpoints.up('md'));
  const tenantId = usuario?.tenantId ?? '';
  const esDocente = usuario?.rol === 'DOCENTE';
  const hoy = React.useMemo(() => hoyDelColegio(), []);
  const [grupos, setGrupos] = React.useState<Array<{ id: string; nombre: string }>>([]);
  const [grupoId, setGrupoId] = React.useState<string>('');
  const [mio, setMio] = React.useState(esDocente);
  const [bloques, setBloques] = React.useState<BloqueDelHorario[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [intento, setIntento] = React.useState(0);
  const [dia, setDia] = React.useState(hoy.dia <= 5 ? hoy.dia : 1);
  const [agregando, setAgregando] = React.useState(false);
  const [pase, setPase] = React.useState<BloqueDelHorario | null>(null);
  const aviso = useAviso();
  const confirmar = useConfirmar();

  React.useEffect(() => {
    if (!tenantId) return;
    horario.grupos(tenantId).then(
      (gs) => {
        const orden = [...gs].sort((a, b) => a.nombre.localeCompare(b.nombre));
        setGrupos(orden);
        setGrupoId((g) => g || orden[0]?.id || '');
      },
      () => setGrupos([]),
    );
  }, [tenantId]);

  React.useEffect(() => {
    if (!tenantId) return;
    if (!mio && !grupoId && permisos.puedeEditarHorario) return;
    let vivo = true;
    setError(null);
    setBloques(null);
    horario.listar(tenantId, mio ? { mio: true } : { grupoId: grupoId || undefined }).then(
      (bs) => vivo && setBloques(bs),
      (e) => vivo && setError(e),
    );
    return () => {
      vivo = false;
    };
  }, [tenantId, grupoId, mio, intento, permisos.puedeEditarHorario]);

  async function borrar(b: BloqueDelHorario) {
    const r = await confirmar({
      titulo: `¿Quitar ${b.curso.nombre} del ${DIAS[b.dia - 1].toLowerCase()}?`,
      descripcion: `${rango(b)} · ${b.grupo.nombre}. Los pases de lista ya tomados se conservan.`,
      textoConfirmar: 'Quitar',
      destructivo: true,
    });
    if (!r.confirmado) return;
    try {
      await horario.borrar(tenantId, b.id);
      setBloques((xs) => (xs ? xs.filter((x) => x.id !== b.id) : xs));
      aviso.exito('Clase quitada del horario.');
    } catch (e) {
      aviso.desdeError(e);
    }
  }

  const dias = diasVisibles(bloques ?? []);
  const grupoNombre = grupos.find((g) => g.id === grupoId)?.nombre;

  return (
    <Pagina
      titulo="Horario"
      descripcion={mio ? 'Tus clases de la semana.' : grupoNombre ? `Grupo ${grupoNombre}.` : 'La semana de clases.'}
      acciones={
        permisos.puedeEditarHorario && !mio && grupoId ? (
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setAgregando(true)} sx={TACTIL}>
            Agregar clase
          </Button>
        ) : undefined
      }
    >
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
        {esDocente && (
          <ToggleButtonGroup
            exclusive
            size="small"
            value={mio ? 'mio' : 'grupo'}
            onChange={(_, v) => v && setMio(v === 'mio')}
            aria-label="Qué horario ver"
            sx={{ '& .MuiToggleButton-root': { ...TACTIL, px: 2, py: 0.5, textTransform: 'none' } }}
          >
            <ToggleButton value="mio">Mi semana</ToggleButton>
            <ToggleButton value="grupo">Por grupo</ToggleButton>
          </ToggleButtonGroup>
        )}
        {!mio && grupos.length > 1 && (
          <TextField select size="small" label="Grupo" value={grupoId} onChange={(e) => setGrupoId(e.target.value)} sx={{ minWidth: 200, maxWidth: { sm: 280 }, '& .MuiSelect-select.MuiSelect-select': { py: 1, minHeight: { xs: 44, lg: 32 }, boxSizing: 'border-box', display: 'flex', alignItems: 'center' } }}>
            {grupos.map((g) => (
              <MenuItem key={g.id} value={g.id}>
                {g.nombre}
              </MenuItem>
            ))}
          </TextField>
        )}
      </Stack>

      {error ? (
        <EstadoError error={error} onReintentar={() => setIntento((n) => n + 1)} />
      ) : bloques === null ? (
        <Cargando etiqueta="Cargando el horario…" alto={320} />
      ) : bloques.length === 0 ? (
        <EstadoVacio
          icono={<EventNoteIcon />}
          titulo={mio ? 'No tienes clases en el horario' : 'Este grupo todavía no tiene horario'}
          descripcion={
            permisos.puedeEditarHorario
              ? 'Agrega cada clase con su día y hora. El sistema no deja encimar dos clases del mismo grupo ni del mismo maestro.'
              : `Cuando la dirección lo arme, aparecerá aquí.${
                  !mio && grupos.length > 1 ? ' Con el selector de grupo puedes ver el horario de los otros.' : ''
                }`
          }
          accion={
            permisos.puedeEditarHorario && !mio && grupoId ? (
              <Button variant="outlined" onClick={() => setAgregando(true)} sx={TACTIL}>
                Agregar la primera clase
              </Button>
            ) : undefined
          }
        />
      ) : ancho ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(${dias.length}, minmax(0, 1fr))`, gap: 1.5 }}>
          {dias.map((d) => (
            <Stack key={d} spacing={1}>
              <Typography variant="subtitle2" component="h2" sx={{ fontWeight: 700, color: d === hoy.dia ? 'var(--ae-primario-texto)' : undefined }}>
                {DIAS[d - 1]}
                {d === hoy.dia ? ' · hoy' : ''}
              </Typography>
              {delDia(bloques, d).map((b) => (
                <TarjetaBloque key={b.id} b={b} esHoy={d === hoy.dia} mostrarGrupo={mio} puedeBorrar={permisos.puedeEditarHorario && !mio} puedePasar={permisos.puedePasarListaClase} onBorrar={() => void borrar(b)} onPase={() => setPase(b)} />
              ))}
              {delDia(bloques, d).length === 0 && (
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                  Sin clases
                </Typography>
              )}
            </Stack>
          ))}
        </Box>
      ) : (
        <Stack spacing={1.5}>
          <Tabs value={dia} onChange={(_, v: number) => setDia(v)} variant="scrollable" allowScrollButtonsMobile data-scroll-x aria-label="Día de la semana">
            {dias.map((d) => (
              <Tab key={d} value={d} label={d === hoy.dia ? `${DIAS[d - 1].slice(0, 3)} · hoy` : DIAS[d - 1].slice(0, 3)} sx={{ minHeight: 44, textTransform: 'none' }} />
            ))}
          </Tabs>
          {delDia(bloques, dia).length === 0 ? (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              Sin clases este día.
            </Typography>
          ) : (
            delDia(bloques, dia).map((b) => (
              <TarjetaBloque key={b.id} b={b} esHoy={dia === hoy.dia} mostrarGrupo={mio} puedeBorrar={permisos.puedeEditarHorario && !mio} puedePasar={permisos.puedePasarListaClase} onBorrar={() => void borrar(b)} onPase={() => setPase(b)} />
            ))
          )}
        </Stack>
      )}

      {agregando && grupoId && (
        <DialogoAgregar
          tenantId={tenantId}
          grupoId={grupoId}
          grupoNombre={grupoNombre ?? ''}
          diaInicial={ancho ? 1 : dia}
          onCerrar={() => setAgregando(false)}
          onCreado={(b) => {
            setAgregando(false);
            setBloques((xs) => [...(xs ?? []), b]);
          }}
        />
      )}
      {pase && <DialogoPase tenantId={tenantId} bloque={pase} fecha={hoy.fecha} onCerrar={() => setPase(null)} />}
    </Pagina>
  );
}

function TarjetaBloque({
  b,
  esHoy,
  mostrarGrupo,
  puedeBorrar,
  puedePasar,
  onBorrar,
  onPase,
}: {
  b: BloqueDelHorario;
  esHoy: boolean;
  mostrarGrupo: boolean;
  puedeBorrar: boolean;
  puedePasar: boolean;
  onBorrar: () => void;
  onPase: () => void;
}) {
  return (
    <Card>
      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Stack direction="row" spacing={1} alignItems="flex-start">
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)', fontVariantNumeric: 'tabular-nums' }}>
              {rango(b)}
              {b.aula ? ` · ${b.aula}` : ''}
            </Typography>
            <Typography variant="body2" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
              {b.curso.nombre}
            </Typography>
            <Typography variant="caption" sx={{ display: 'block', color: 'var(--ae-texto-suave)', overflowWrap: 'anywhere' }}>
              {mostrarGrupo ? b.grupo.nombre : b.docentes.join(', ') || 'Sin maestro asignado'}
            </Typography>
          </Box>
          {puedeBorrar && (
            <IconButton aria-label={`Quitar ${b.curso.nombre} de las ${b.inicio}`} onClick={onBorrar} size="small" sx={{ width: 36, height: 36, '@media (pointer: coarse)': { width: 44, height: 44 } }}>
              <DeleteIcon fontSize="small" />
            </IconButton>
          )}
        </Stack>
        {esHoy && puedePasar && (
          <Button size="small" variant="outlined" onClick={onPase} sx={{ ...TACTIL, mt: 1 }}>
            Pasar lista
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function DialogoAgregar({
  tenantId,
  grupoId,
  grupoNombre,
  diaInicial,
  onCerrar,
  onCreado,
}: {
  tenantId: string;
  grupoId: string;
  grupoNombre: string;
  diaInicial: number;
  onCerrar: () => void;
  onCreado: (b: BloqueDelHorario) => void;
}) {
  const aviso = useAviso();
  const [cursos, setCursos] = React.useState<Array<{ id: string; nombre: string }> | null>(null);
  const [cursoId, setCursoId] = React.useState('');
  const [dia, setDia] = React.useState(diaInicial);
  const [inicio, setInicio] = React.useState('08:00');
  const [fin, setFin] = React.useState('08:50');
  const [aula, setAula] = React.useState('');
  const [errores, setErrores] = React.useState<string[]>([]);
  const [guardando, setGuardando] = React.useState(false);

  React.useEffect(() => {
    horario.cursos(tenantId).then(
      (cs) => setCursos(cs.filter((c) => c.grupoId === grupoId).sort((a, b) => a.nombre.localeCompare(b.nombre))),
      () => setCursos([]),
    );
  }, [tenantId, grupoId]);

  async function guardar() {
    setGuardando(true);
    setErrores([]);
    try {
      const b = await horario.crear(tenantId, { cursoId, dia, inicio, fin, aula });
      aviso.exito(`${b.curso.nombre} quedó el ${DIAS[b.dia - 1].toLowerCase()} de ${rango(b)}.`);
      onCreado(b);
    } catch (e) {
      if (e instanceof ErrorApi && (e.status === 400 || e.status === 409)) {
        const lista = (e.cuerpo as { errores?: unknown } | undefined)?.errores;
        setErrores(Array.isArray(lista) ? lista.map(String) : [e.message]);
      } else aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialog open onClose={guardando ? undefined : onCerrar} fullWidth maxWidth="xs">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void guardar();
        }}
      >
        <DialogTitle>Agregar clase a {grupoNombre}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            {errores.length > 0 && (
              <Alert severity="error">
                <AlertTitle>No se puede en ese horario</AlertTitle>
                <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                  {errores.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </Box>
              </Alert>
            )}
            {cursos !== null && cursos.length === 0 ? (
              <Alert severity="info">Este grupo no tiene materias. Ábrelas primero en Aula.</Alert>
            ) : (
              <TextField select label="Materia" value={cursoId} onChange={(e) => setCursoId(e.target.value)} disabled={cursos === null}>
                {(cursos ?? []).map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    {c.nombre}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <TextField select label="Día" value={dia} onChange={(e) => setDia(Number(e.target.value))}>
              {DIAS.map((d, i) => (
                <MenuItem key={d} value={i + 1}>
                  {d}
                </MenuItem>
              ))}
            </TextField>
            <Stack direction="row" spacing={1}>
              <TextField label="Empieza" type="time" value={inicio} onChange={(e) => setInicio(e.target.value)} InputLabelProps={{ shrink: true }} sx={{ flex: 1 }} />
              <TextField label="Termina" type="time" value={fin} onChange={(e) => setFin(e.target.value)} InputLabelProps={{ shrink: true }} sx={{ flex: 1 }} />
            </Stack>
            <TextField label="Aula (opcional)" value={aula} onChange={(e) => setAula(e.target.value)} inputProps={{ maxLength: 40 }} />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={onCerrar} disabled={guardando} sx={TACTIL}>
            Cancelar
          </Button>
          <Button type="submit" variant="contained" disabled={guardando || !cursoId} sx={TACTIL}>
            {guardando ? 'Guardando…' : 'Agregar'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

const ORDEN: EstadoClase[] = ['PRESENTE', 'RETARDO', 'FALTA', 'JUSTIFICADA'];

/** «2 faltas · 1 retardo». */
function cuenta(estados: EstadoClase[]): string {
  const f = estados.filter((e) => e === 'FALTA').length;
  const r = estados.filter((e) => e === 'RETARDO').length;
  return `${f} ${f === 1 ? 'falta' : 'faltas'} · ${r} ${r === 1 ? 'retardo' : 'retardos'}`;
}

/** Pase de lista de una clase de hoy. Todos arrancan presentes; se marca lo distinto. */
function DialogoPase({ tenantId, bloque, fecha, onCerrar }: { tenantId: string; bloque: BloqueDelHorario; fecha: string; onCerrar: () => void }) {
  const tema = useTheme();
  const telefono = useMediaQuery(tema.breakpoints.down('sm'));
  const aviso = useAviso();
  const [pase, setPase] = React.useState<PaseDeClase | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [marcas, setMarcas] = React.useState<Record<string, EstadoClase>>({});
  const [guardando, setGuardando] = React.useState(false);

  React.useEffect(() => {
    horario.pase(tenantId, bloque.curso.id, fecha).then(
      (p) => {
        setPase(p);
        setMarcas(Object.fromEntries(p.alumnos.map((a) => [a.id, a.estado ?? 'PRESENTE'])));
      },
      setError,
    );
  }, [tenantId, bloque.curso.id, fecha]);

  async function guardar() {
    if (!pase) return;
    setGuardando(true);
    try {
      const r = await horario.guardarPase(
        tenantId,
        bloque.curso.id,
        fecha,
        pase.alumnos.map((a) => ({ alumnoId: a.id, estado: marcas[a.id] ?? 'PRESENTE' })),
      );
      const faltas = r.alumnos.filter((a) => a.estado === 'FALTA').length;
      aviso.exito(faltas ? `Pase guardado: ${faltas} ${faltas === 1 ? 'falta' : 'faltas'}.` : 'Pase guardado: todos presentes.');
      onCerrar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialog open onClose={guardando ? undefined : onCerrar} fullWidth maxWidth="sm" fullScreen={telefono}>
      <DialogTitle>
        {bloque.curso.nombre} · {bloque.grupo.nombre}
        <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
          Hoy, {rango(bloque)}
        </Typography>
      </DialogTitle>
      <DialogContent dividers>
        {error ? (
          <EstadoError error={error} compacto />
        ) : !pase ? (
          <Cargando etiqueta="Cargando la lista…" />
        ) : (
          <Stack spacing={1} divider={<Divider flexItem />}>
            {pase.tomado && <Alert severity="info">Este pase ya se había tomado; al guardar lo corriges.</Alert>}
            {pase.alumnos.map((a) => (
              <Stack key={a.id} direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }} justifyContent="space-between">
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {a.nombre}
                </Typography>
                <ToggleButtonGroup
                  exclusive
                  size="small"
                  value={marcas[a.id] ?? 'PRESENTE'}
                  onChange={(_, v: EstadoClase | null) => v && setMarcas((m) => ({ ...m, [a.id]: v }))}
                  aria-label={`Asistencia de ${a.nombre}`}
                  sx={{ '& .MuiToggleButton-root': { ...TACTIL, px: 1.25, py: 0.5, textTransform: 'none' } }}
                >
                  {ORDEN.map((e) => (
                    <ToggleButton key={e} value={e} color={e === 'FALTA' ? 'error' : e === 'RETARDO' ? 'warning' : 'standard'}>
                      {ESTADO_CLASE_LEGIBLE[e]}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              </Stack>
            ))}
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        {pase && (
          <Chip
            size="small"
            variant="outlined"
            label={cuenta(Object.values(marcas))}
            sx={{ mr: 'auto' }}
          />
        )}
        <Button onClick={onCerrar} disabled={guardando} sx={TACTIL}>
          Cancelar
        </Button>
        <Button variant="contained" onClick={() => void guardar()} disabled={!pase || guardando} sx={{ ...TACTIL, whiteSpace: 'nowrap' }}>
          {guardando ? 'Guardando…' : 'Guardar pase'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
