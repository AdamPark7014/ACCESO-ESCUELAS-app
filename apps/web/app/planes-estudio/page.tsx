'use client';

import * as React from 'react';
import {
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
  Menu,
  MenuItem,
  Paper,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AccountTreeIcon from '@mui/icons-material/AccountTreeOutlined';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/EditOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';
import MoreVertIcon from '@mui/icons-material/MoreVert';

import { Cargando, EstadoError, EstadoVacio, Pagina, Seccion, useAviso, useConfirmar, usePermisos } from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import { SinUniversidad } from '../../components/universidad/sin-universidad';
import { alcancesDeDireccion, catalogoDeMaterias, type MateriaDelCatalogo } from '../../lib/api';
import {
  planesDeEstudio,
  type DatosMateriaPlan,
  type DetallePlan,
  type MateriaEnPlan,
  type ResumenPlan,
} from '../../lib/api-universidad';

/**
 * Planes de estudio de universidad (bloque 5): qué materias lleva cada carrera, en qué semestre, con cuántos
 * créditos y qué materias pide antes. De aquí salen los créditos de cada sección, lo que un alumno puede inscribir
 * y los prerrequisitos que la inscripción revisa. Un prerrequisito solo puede ser de un semestre anterior del mismo
 * plan: así no hay ciclos.
 */
export default function PlanesEstudioPage() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const tenantId = yo?.tenantId ?? null;
  const completo = useMediaQuery(useTheme().breakpoints.down('sm'));

  const [planes, setPlanes] = React.useState<ResumenPlan[] | null>(null);
  const [planId, setPlanId] = React.useState<string | null>(null);
  const [detalle, setDetalle] = React.useState<DetallePlan | null>(null);
  const [programas, setProgramas] = React.useState<Array<{ id: string; nombre: string; clave: string; activo: boolean }>>([]);
  const [materias, setMaterias] = React.useState<MateriaDelCatalogo[]>([]);
  const [error, setError] = React.useState<unknown>(null);
  const [guardando, setGuardando] = React.useState(false);
  const [dlgPlan, setDlgPlan] = React.useState(false);
  const [dlgMateria, setDlgMateria] = React.useState<{ m: MateriaEnPlan | null } | null>(null);

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setError(null);
    try {
      const [p, pr, m] = await Promise.all([
        planesDeEstudio.listar(tenantId),
        alcancesDeDireccion.programas(tenantId),
        catalogoDeMaterias.listar(tenantId, true),
      ]);
      setPlanes(p);
      setProgramas(pr.filter((x) => x.activo));
      setMaterias(m.materias);
      setPlanId((actual) => (actual && p.some((x) => x.id === actual) ? actual : (p[0]?.id ?? null)));
    } catch (e) {
      setError(e);
      setPlanes((x) => x ?? []);
    }
  }, [tenantId]);

  const cargarDetalle = React.useCallback(async () => {
    if (!tenantId || !planId) {
      setDetalle(null);
      return;
    }
    try {
      setDetalle(await planesDeEstudio.detalle(tenantId, planId));
    } catch (e) {
      setError(e);
    }
  }, [tenantId, planId]);

  React.useEffect(() => {
    if (permisos.puedeGestionarProgramas) void cargar();
  }, [cargar, permisos.puedeGestionarProgramas]);
  React.useEffect(() => {
    void cargarDetalle();
  }, [cargarDetalle]);

  const porSemestre = React.useMemo(() => {
    const m = new Map<number, MateriaEnPlan[]>();
    for (const x of detalle?.materias ?? []) m.set(x.semestre, [...(m.get(x.semestre) ?? []), x]);
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [detalle]);

  if (yo && permisos.ofertaLibre === false) return <SinUniversidad titulo="Planes de estudio" />;

  if (yo && !permisos.puedeGestionarProgramas) {
    return (
      <Pagina titulo="Planes de estudio">
        <EstadoVacio icono={<LockIcon />} titulo="Sin acceso" descripcion="Los planes de estudio los lleva la dirección académica." />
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

  const resumen = planes?.find((p) => p.id === planId) ?? null;

  return (
    <Pagina
      titulo="Planes de estudio"
      descripcion="Materias por semestre de cada carrera, con créditos y prerrequisitos."
      acciones={
        <Button variant="outlined" startIcon={<AddIcon />} onClick={() => setDlgPlan(true)} disabled={!programas.length}>
          Nuevo plan
        </Button>
      }
    >
      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}
      {planes === null && error == null && <Cargando etiqueta="Buscando los planes…" alto={240} />}

      {planes && planes.length === 0 && (
        <EstadoVacio
          icono={<AccountTreeIcon />}
          titulo={programas.length ? 'Todavía no hay planes de estudio' : 'Primero da de alta las carreras'}
          descripcion={
            programas.length
              ? 'Un plan dice qué materias lleva una carrera por semestre. Sin plan, el alumno no tiene qué inscribir.'
              : 'Los planes cuelgan de una carrera: créalas en «Ciclos y grupos».'
          }
          accion={
            programas.length ? (
              <Button variant="contained" onClick={() => setDlgPlan(true)}>
                Crear el primer plan
              </Button>
            ) : undefined
          }
        />
      )}

      {planes && planes.length > 0 && (
        <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', sm: '248px minmax(0, 1fr)', lg: '300px minmax(0, 1fr)' }, alignItems: 'start' }}>
          <Paper variant="outlined" component="nav" aria-label="Planes" sx={{ overflow: 'hidden' }}>
            <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
              {planes.map((p, n) => {
                const activo = p.id === planId;
                return (
                  <Box component="li" key={p.id} sx={{ borderTop: n ? '1px solid var(--ae-borde)' : 'none' }}>
                    <Box
                      component="button"
                      type="button"
                      onClick={() => setPlanId(p.id)}
                      aria-current={activo ? 'true' : undefined}
                      sx={{
                        all: 'unset',
                        boxSizing: 'border-box',
                        display: 'block',
                        width: '100%',
                        cursor: 'pointer',
                        px: 2,
                        py: 1.5,
                        minHeight: 56,
                        bgcolor: activo ? 'var(--ae-primario-fondo)' : 'transparent',
                        borderLeft: '3px solid',
                        borderLeftColor: activo ? 'var(--ae-primario)' : 'transparent',
                        transition: 'background-color 120ms, box-shadow 120ms, transform 80ms',
                        '&:hover': {
                          bgcolor: activo ? 'var(--ae-primario-fondo)' : 'var(--ae-superficie-hundida)',
                          boxShadow: 'inset 0 0 0 1px var(--ae-borde)',
                        },
                        '&:active': { bgcolor: 'var(--ae-superficie-hundida)', transform: 'scale(0.99)' },
                        '@media (prefers-reduced-motion: reduce)': { transition: 'none', '&:active': { transform: 'none' } },
                        '&:focus-visible': { outline: '2px solid var(--ae-foco)', outlineOffset: -2 },
                      }}
                    >
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography variant="body1" sx={{ fontWeight: 700, flex: 1, overflowWrap: 'anywhere' }}>
                          {p.clave} · {p.programa.nombre}
                        </Typography>
                        {!p.vigente && <Chip size="small" variant="outlined" label="Histórico" />}
                      </Stack>
                      <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                        {p.materias} materias · {p.creditos} créditos · {p.alumnos} alumnos
                      </Typography>
                    </Box>
                  </Box>
                );
              })}
            </Box>
          </Paper>

          <Box sx={{ minWidth: 0 }}>
            {!detalle && <Cargando etiqueta="Abriendo el plan…" alto={200} />}
            {detalle && resumen && (
              <Seccion
                titulo={detalle.nombre}
                descripcion={`${detalle.clave} · ${resumen.semestres} semestres · ${resumen.creditos} créditos`}
                acciones={
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={detalle.vigente}
                          onChange={(e) =>
                            tenantId &&
                            correr(async () => {
                              await planesDeEstudio.editar(tenantId, detalle.id, { vigente: e.target.checked });
                              aviso.exito(e.target.checked ? 'Plan vigente: los alumnos nuevos de la carrera lo toman.' : 'Plan marcado como histórico.');
                              await Promise.all([cargar(), cargarDetalle()]);
                            })
                          }
                        />
                      }
                      label="Plan vigente"
                    />
                    <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDlgMateria({ m: null })}>
                      Agregar materia
                    </Button>
                  </Stack>
                }
              >
                {detalle.materias.length === 0 && (
                  <EstadoVacio titulo="El plan no tiene materias" descripcion="Agrégalas con su semestre y créditos." enTarjeta />
                )}
                <Stack spacing={3}>
                  {porSemestre.map(([semestre, lista]) => (
                    <Box key={semestre} component="section" aria-label={`Semestre ${semestre}`}>
                      <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ mb: 1 }}>
                        <Typography variant="overline" component="h3" sx={{ color: 'var(--ae-texto-suave)', letterSpacing: '0.06em' }}>
                          Semestre {semestre}
                        </Typography>
                        <Typography variant="body2" className="ae-cifras" sx={{ color: 'var(--ae-texto-suave)' }}>
                          {lista.reduce((s, m) => s + m.creditos, 0)} créditos
                        </Typography>
                      </Stack>
                      <Paper variant="outlined" component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
                        {lista.map((m, n) => (
                          <Box component="li" key={m.id} sx={{ px: 2, py: 1.5, borderTop: n ? '1px solid var(--ae-borde)' : 'none' }}>
                            <Stack direction="row" spacing={1.5} alignItems="center">
                              <Box sx={{ flex: 1, minWidth: 0 }}>
                                <Typography variant="body1" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
                                  {m.materia.nombre}
                                </Typography>
                                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', overflowWrap: 'anywhere' }}>
                                  {[
                                    m.materia.clave,
                                    `${m.creditos} créditos`,
                                    m.horasSemana ? `${m.horasSemana} h/semana` : null,
                                    m.obligatoria ? 'obligatoria' : 'optativa',
                                    m.prerrequisitos.length ? `requiere ${m.prerrequisitos.map((p) => p.nombre).join(', ')}` : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </Typography>
                              </Box>
                              <Tooltip title="Editar">
                                <IconButton aria-label={`Editar ${m.materia.nombre}`} onClick={() => setDlgMateria({ m })}>
                                  <EditIcon />
                                </IconButton>
                              </Tooltip>
                              <MenuDeMateria
                                nombre={m.materia.nombre}
                                alQuitar={async () => {
                                  if (!tenantId) return;
                                  const r = await confirmar({
                                    titulo: `¿Quitar ${m.materia.nombre} del plan?`,
                                    descripcion: 'Si otra materia la pide como prerrequisito, primero quita esa dependencia.',
                                    textoConfirmar: 'Quitar',
                                    destructivo: true,
                                  });
                                  if (r.confirmado)
                                    await correr(async () => {
                                      setDetalle(await planesDeEstudio.quitarMateria(tenantId, detalle.id, m.materia.id));
                                      await cargar();
                                    });
                                }}
                              />
                            </Stack>
                          </Box>
                        ))}
                      </Paper>
                    </Box>
                  ))}
                </Stack>
              </Seccion>
            )}
          </Box>
        </Box>
      )}

      <DialogoPlan
        abierto={dlgPlan}
        completo={completo}
        programas={programas}
        guardando={guardando}
        alCerrar={() => setDlgPlan(false)}
        alGuardar={(d) =>
          tenantId &&
          correr(async () => {
            const r = await planesDeEstudio.crear(tenantId, d);
            aviso.exito(`Plan ${d.clave} creado. Ahora agrégale materias.`);
            setDlgPlan(false);
            setPlanId(r.id);
            await cargar();
          })
        }
      />
      {detalle && (
        <DialogoMateria
          abierto={!!dlgMateria}
          completo={completo}
          plan={detalle}
          actual={dlgMateria?.m ?? null}
          materias={materias}
          guardando={guardando}
          alCerrar={() => setDlgMateria(null)}
          alGuardar={(d) =>
            tenantId &&
            correr(async () => {
              setDetalle(await planesDeEstudio.guardarMateria(tenantId, detalle.id, d));
              aviso.exito('Materia guardada en el plan.');
              setDlgMateria(null);
              await cargar();
            })
          }
        />
      )}
    </Pagina>
  );
}

function DialogoPlan({
  abierto,
  completo,
  programas,
  guardando,
  alCerrar,
  alGuardar,
}: {
  abierto: boolean;
  completo: boolean;
  programas: Array<{ id: string; nombre: string; clave: string }>;
  guardando: boolean;
  alCerrar: () => void;
  alGuardar: (d: { programaId: string; clave: string; nombre: string }) => void;
}) {
  const [programaId, setProgramaId] = React.useState('');
  const [clave, setClave] = React.useState('');
  const [nombre, setNombre] = React.useState('');
  React.useEffect(() => {
    if (abierto) {
      setProgramaId(programas[0]?.id ?? '');
      setClave('');
      setNombre('');
    }
  }, [abierto, programas]);
  return (
    <Dialog open={abierto} onClose={alCerrar} fullScreen={completo} fullWidth maxWidth="sm">
      <DialogTitle>Nuevo plan de estudios</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField size="small" select label="Carrera" value={programaId} onChange={(e) => setProgramaId(e.target.value)} fullWidth>
            {programas.map((p) => (
              <MenuItem key={p.id} value={p.id}>
                {p.clave} · {p.nombre}
              </MenuItem>
            ))}
          </TextField>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField size="small" label="Clave" placeholder="ISC-2027" value={clave} onChange={(e) => setClave(e.target.value)} sx={{ minWidth: { sm: 180 } }} />
            <TextField size="small" label="Nombre" placeholder="Ingeniería en Sistemas, plan 2027" value={nombre} onChange={(e) => setNombre(e.target.value)} fullWidth />
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={alCerrar}>Cancelar</Button>
        <Button
          variant="contained"
          disabled={!programaId || clave.trim().length < 2 || nombre.trim().length < 3 || guardando}
          onClick={() => alGuardar({ programaId, clave: clave.trim().toUpperCase(), nombre: nombre.trim() })}
        >
          Crear plan
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function DialogoMateria({
  abierto,
  completo,
  plan,
  actual,
  materias,
  guardando,
  alCerrar,
  alGuardar,
}: {
  abierto: boolean;
  completo: boolean;
  plan: DetallePlan;
  actual: MateriaEnPlan | null;
  materias: MateriaDelCatalogo[];
  guardando: boolean;
  alCerrar: () => void;
  alGuardar: (d: DatosMateriaPlan) => void;
}) {
  const [materiaId, setMateriaId] = React.useState('');
  const [semestre, setSemestre] = React.useState('1');
  const [creditos, setCreditos] = React.useState('8');
  const [horas, setHoras] = React.useState('');
  const [obligatoria, setObligatoria] = React.useState(true);
  const [prerrequisitos, setPrerrequisitos] = React.useState<string[]>([]);
  React.useEffect(() => {
    if (!abierto) return;
    setMateriaId(actual?.materia.id ?? '');
    setSemestre(String(actual?.semestre ?? 1));
    setCreditos(String(actual?.creditos ?? 8));
    setHoras(actual?.horasSemana != null ? String(actual.horasSemana) : '');
    setObligatoria(actual?.obligatoria ?? true);
    setPrerrequisitos(actual?.prerrequisitos.map((p) => p.id) ?? []);
  }, [abierto, actual]);

  const enPlan = new Set(plan.materias.map((m) => m.materia.id));
  const elegibles = materias.filter((m) => m.id === actual?.materia.id || !enPlan.has(m.id));
  const sem = Number(semestre) || 1;
  const anteriores = plan.materias.filter((m) => m.semestre < sem && m.materia.id !== materiaId);
  const nombreDe = new Map(plan.materias.map((m) => [m.materia.id, `${m.materia.nombre} (sem. ${m.semestre})`]));

  return (
    <Dialog open={abierto} onClose={alCerrar} fullScreen={completo} fullWidth maxWidth="sm">
      <DialogTitle>{actual ? `Editar ${actual.materia.nombre}` : 'Agregar materia al plan'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField size="small" select label="Materia" value={materiaId} onChange={(e) => setMateriaId(e.target.value)} disabled={!!actual} fullWidth>
            {elegibles.map((m) => (
              <MenuItem key={m.id} value={m.id}>
                {m.clave ? `${m.clave} · ${m.nombre}` : m.nombre}
              </MenuItem>
            ))}
          </TextField>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(3, 1fr)' } }}>
            <TextField size="small" label="Semestre" type="number" value={semestre} onChange={(e) => setSemestre(e.target.value)} inputProps={{ min: 1, max: 14, inputMode: 'numeric' }} />
            <TextField size="small" label="Créditos" type="number" value={creditos} onChange={(e) => setCreditos(e.target.value)} inputProps={{ min: 0, max: 40, inputMode: 'numeric' }} />
            <TextField size="small" label="Horas por semana" type="number" value={horas} onChange={(e) => setHoras(e.target.value)} inputProps={{ min: 0, max: 40, inputMode: 'numeric' }} />
          </Box>
          <FormControlLabel control={<Switch checked={obligatoria} onChange={(e) => setObligatoria(e.target.checked)} />} label="Obligatoria" />
          <Autocomplete
            multiple
            options={anteriores.map((m) => m.materia.id)}
            value={prerrequisitos.filter((id) => anteriores.some((m) => m.materia.id === id))}
            onChange={(_, v) => setPrerrequisitos(v)}
            getOptionLabel={(id) => nombreDe.get(id) ?? id}
            noOptionsText="No hay materias de semestres anteriores"
            renderInput={(p) => <TextField {...p} size="small" label="Pide antes (prerrequisitos)" helperText="Solo materias de semestres anteriores de este plan." />}
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={alCerrar}>Cancelar</Button>
        <Button
          variant="contained"
          disabled={!materiaId || guardando}
          onClick={() =>
            alGuardar({
              materiaId,
              semestre: sem,
              creditos: Math.trunc(Number(creditos) || 0),
              horasSemana: horas.trim() ? Math.trunc(Number(horas)) : null,
              obligatoria,
              prerrequisitos: prerrequisitos.filter((id) => anteriores.some((m) => m.materia.id === id)),
            })
          }
        >
          Guardar
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** Quitar va aparte del lápiz, en su menú: un toque de más evita borrar una materia por error. */
function MenuDeMateria({ nombre, alQuitar }: { nombre: string; alQuitar: () => void }) {
  const [ancla, setAncla] = React.useState<HTMLElement | null>(null);
  return (
    <>
      <IconButton aria-label={`Más acciones de ${nombre}`} onClick={(e) => setAncla(e.currentTarget)}>
        <MoreVertIcon />
      </IconButton>
      <Menu anchorEl={ancla} open={!!ancla} onClose={() => setAncla(null)}>
        <MenuItem
          onClick={() => {
            setAncla(null);
            alQuitar();
          }}
          sx={{ color: 'var(--ae-peligro)' }}
        >
          <DeleteIcon fontSize="small" sx={{ mr: 1 }} />
          Quitar del plan
        </MenuItem>
      </Menu>
    </>
  );
}
