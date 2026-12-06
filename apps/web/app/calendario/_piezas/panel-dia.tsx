'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import EventAvailableIcon from '@mui/icons-material/EventAvailable';
import EventBusyIcon from '@mui/icons-material/EventBusy';
import BlockIcon from '@mui/icons-material/Block';
import type { CursoConTareas, EventoCalendarioConCurso, NivelEscolar } from '@escuela/dominio';

import { EstadoVacio, FilasEsqueleto, useAviso, useConfirmar } from '../../../components/ui';
import {
  calendarioEscolar,
  type DiaNoLaborable,
  type TipoDiaNoLaborable,
} from '../../../lib/api';
import { fechaEscolarDeHoy, instanteEscolar } from '../../../lib/reloj';

import { conMayuscula, fechaLarga, franja, hhmmDe } from './mes';
import { describirSinClases, ETIQUETA_NIVEL, ETIQUETA_SIN_CLASES } from './sin-clases';

/**
 * El panel del día elegido: qué hay, qué no hay y qué se puede hacer.
 *
 * Antes solo daba de alta. Un evento mal escrito se quedaba mal escrito para
 * siempre —no había forma de corregir la hora de una junta ni de quitar un
 * examen que se canceló—, y los días sin clases no aparecían, aunque son lo
 * primero que pregunta una familia al abrir el calendario.
 */
export function PanelDelDia({
  tenantId,
  clave,
  eventos,
  sinClases,
  cargando,
  cursos,
  esTutor,
  puedeCrear,
  esDireccion,
  puedeTocar,
  onCambio,
}: {
  tenantId: string;
  clave: string;
  eventos: readonly EventoCalendarioConCurso[];
  sinClases: readonly DiaNoLaborable[];
  cargando: boolean;
  cursos: readonly CursoConTareas[];
  esTutor: boolean;
  puedeCrear: boolean;
  esDireccion: boolean;
  /** ¿Puede quien mira corregir o quitar ESTE evento? */
  puedeTocar: (ev: EventoCalendarioConCurso) => boolean;
  onCambio: () => Promise<void> | void;
}) {
  const aviso = useAviso();
  const confirmar = useConfirmar();

  const [modo, setModo] = React.useState<'nada' | 'evento' | 'sin-clases'>('nada');
  const [editando, setEditando] = React.useState<string | null>(null);

  // Al cambiar de día se cierran los formularios: un formulario abierto
  // arrastrado a otra fecha es un evento agendado en el día equivocado.
  React.useEffect(() => {
    setModo('nada');
    setEditando(null);
  }, [clave]);

  async function quitarEvento(ev: EventoCalendarioConCurso) {
    const r = await confirmar({
      titulo: `¿Quitar «${ev.titulo}» del calendario?`,
      descripcion: ev.cursoId
        ? 'Deja de aparecer para el grupo y sus familias.'
        : 'Es un evento de todo el plantel: deja de aparecer para todas las familias.',
      textoConfirmar: 'Quitar evento',
      destructivo: true,
    });
    if (!r.confirmado) return;
    try {
      await calendarioEscolar.borrarEvento(tenantId, ev.id);
      aviso.exito(`Se quitó «${ev.titulo}».`);
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    }
  }

  async function quitarSinClases(d: DiaNoLaborable) {
    const r = await confirmar({
      titulo: '¿Devolver este día al calendario de clases?',
      descripcion:
        'A partir de ahora, si un alumno no llega este día, su familia puede recibir el aviso de inasistencia.',
      textoConfirmar: 'Sí, hay clases',
      destructivo: true,
    });
    if (!r.confirmado) return;
    try {
      await calendarioEscolar.borrarDiaNoLaborable(tenantId, d.id);
      aviso.exito('El día vuelve a ser de clases.');
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    }
  }

  const esPasado = clave < fechaEscolarDeHoy();

  return (
    <Box>
      <Typography variant="h5" component="h2">
        {conMayuscula(fechaLarga(clave))}
      </Typography>
      <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', mb: 2 }}>
        {eventos.length === 0
          ? 'Sin nada agendado.'
          : `${eventos.length} ${eventos.length === 1 ? 'evento' : 'eventos'}.`}
      </Typography>

      {sinClases.length > 0 && (
        <Stack spacing={1} sx={{ mb: 2 }}>
          {sinClases.map((d) => (
            <Alert
              key={d.id}
              severity="info"
              icon={<BlockIcon fontSize="inherit" />}
              action={
                esDireccion ? (
                  <Tooltip title="Devolver a día de clases">
                    <IconButton
                      size="small"
                      aria-label={`Quitar «${describirSinClases(d)}» y volver a día de clases`}
                      onClick={() => void quitarSinClases(d)}
                    >
                      <DeleteOutlineIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                ) : undefined
              }
            >
              <AlertTitle sx={{ mb: d.motivo ? 0.25 : 0 }}>
                Sin clases · {describirSinClases(d)}
              </AlertTitle>
              {d.motivo}
            </Alert>
          ))}
        </Stack>
      )}

      {cargando ? (
        <FilasEsqueleto n={3} alto={56} />
      ) : eventos.length === 0 ? (
        sinClases.length === 0 && (
          <EstadoVacio
            enTarjeta={false}
            icono={<EventBusyIcon />}
            titulo="Día libre"
            descripcion={
              puedeCrear
                ? 'No hay nada este día. Si toca junta o examen, se da de alta aquí abajo.'
                : 'No hay nada agendado este día en tu calendario.'
            }
          />
        )
      ) : (
        <Stack spacing={1.5} divider={<Divider flexItem />} component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }}>
          {eventos.map((ev) =>
            editando === ev.id ? (
              <Box component="li" key={ev.id}>
                <EditarEvento
                  tenantId={tenantId}
                  evento={ev}
                  onListo={async () => {
                    setEditando(null);
                    await onCambio();
                  }}
                  onCancelar={() => setEditando(null)}
                />
              </Box>
            ) : (
              <Box component="li" key={ev.id}>
                <Stack direction="row" spacing={1} alignItems="flex-start">
                  <Box
                    aria-hidden
                    sx={{
                      width: 4,
                      alignSelf: 'stretch',
                      borderRadius: 'var(--ae-radio-pill)',
                      bgcolor: ev.cursoId ? 'var(--ae-primario)' : 'var(--ae-aviso)',
                      flexShrink: 0,
                    }}
                  />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{ev.titulo}</Typography>
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.5, flexWrap: 'wrap', gap: 0.5 }}>
                      <Typography variant="body2" className="ae-cifras" sx={{ color: 'var(--ae-texto-suave)' }}>
                        {franja(ev)}
                      </Typography>
                      <Chip size="small" variant="outlined" label={ev.curso?.nombre ?? 'Todo el plantel'} />
                    </Stack>
                  </Box>
                  {puedeTocar(ev) && (
                    // 8 px entre Corregir y Quitar: a 4 px el dedo toca el equivocado, y Quitar borra. Cada acción en su color.
                    <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
                      <Tooltip title="Corregir">
                        <IconButton size="small" aria-label={`Corregir «${ev.titulo}»`} onClick={() => setEditando(ev.id)} sx={{ color: 'var(--ae-primario-texto)' }}>
                          <EditOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Quitar">
                        <IconButton size="small" aria-label={`Quitar «${ev.titulo}»`} onClick={() => void quitarEvento(ev)} sx={{ color: 'var(--ae-peligro)' }}>
                          <DeleteOutlineIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  )}
                </Stack>
              </Box>
            ),
          )}
        </Stack>
      )}

      {esTutor && (
        <Alert severity="info" sx={{ mt: 2 }}>
          Solo lectura. Si falta un evento, díselo a dirección o al docente de la materia.
        </Alert>
      )}

      {(puedeCrear || esDireccion) && (
        <Box sx={{ mt: 2 }}>
          {modo === 'nada' && (
            <Stack spacing={1}>
              {puedeCrear && (
                <Button fullWidth variant="outlined" startIcon={<AddIcon />} onClick={() => setModo('evento')}>
                  Agendar en este día
                </Button>
              )}
              {esDireccion && sinClases.every((d) => d.nivel !== null) && (
                <Button fullWidth color="inherit" startIcon={<BlockIcon />} onClick={() => setModo('sin-clases')}>
                  Marcar como día sin clases
                </Button>
              )}
              {esPasado && puedeCrear && (
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                  Este día ya pasó. Lo que agendes queda como registro.
                </Typography>
              )}
            </Stack>
          )}
          {modo === 'evento' && (
            <AltaEvento
              tenantId={tenantId}
              clave={clave}
              cursos={cursos}
              onListo={async () => {
                setModo('nada');
                await onCambio();
              }}
              onCancelar={() => setModo('nada')}
            />
          )}
          {modo === 'sin-clases' && (
            <AltaSinClases
              tenantId={tenantId}
              clave={clave}
              onListo={async () => {
                setModo('nada');
                await onCambio();
              }}
              onCancelar={() => setModo('nada')}
            />
          )}
        </Box>
      )}
    </Box>
  );
}

/* ── Alta de evento ─────────────────────────────────────────────────────── */

function AltaEvento({
  tenantId,
  clave,
  cursos,
  onListo,
  onCancelar,
}: {
  tenantId: string;
  clave: string;
  cursos: readonly CursoConTareas[];
  onListo: () => Promise<void>;
  onCancelar: () => void;
}) {
  const aviso = useAviso();
  const [titulo, setTitulo] = React.useState('');
  const [desdeHora, setDesdeHora] = React.useState('09:00');
  const [hastaHora, setHastaHora] = React.useState('10:00');
  const [cursoNuevo, setCursoNuevo] = React.useState('');
  const [creando, setCreando] = React.useState(false);

  const alReves = hastaHora <= desdeHora;

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (!titulo.trim()) return;
    // Las nueve que teclea quien da de alta la junta son las nueve DEL
    // COLEGIO, no las del navegador. Ver `instanteEscolar`.
    const inicia = instanteEscolar(clave, desdeHora);
    const termina = instanteEscolar(clave, hastaHora);
    if (!(new Date(termina) > new Date(inicia))) {
      aviso.aviso('La hora de fin tiene que ser posterior a la de inicio.');
      return;
    }
    setCreando(true);
    try {
      await calendarioEscolar.crearEvento(tenantId, {
        titulo: titulo.trim(),
        inicia,
        termina,
        cursoId: cursoNuevo || undefined,
      });
      aviso.exito(`«${titulo.trim()}» quedó el ${fechaLarga(clave)}`);
      await onListo();
    } catch (err) {
      aviso.desdeError(err);
    } finally {
      setCreando(false);
    }
  }

  return (
    <Box component="form" onSubmit={(e) => void crear(e)}>
      <Stack spacing={1.5}>
        <Typography variant="subtitle2" component="h3">
          Nuevo evento el {fechaLarga(clave)}
        </Typography>
        <TextField
          size="small"
          label="Título"
          required
          autoFocus
          fullWidth
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          inputProps={{ maxLength: 140 }}
          helperText="Lo que va a leer una familia en su teléfono."
        />
        <Stack direction="row" spacing={1}>
          <TextField
            size="small"
            type="time"
            label="Empieza"
            required
            fullWidth
            InputLabelProps={{ shrink: true }}
            value={desdeHora}
            onChange={(e) => setDesdeHora(e.target.value)}
          />
          <TextField
            size="small"
            type="time"
            label="Termina"
            required
            fullWidth
            InputLabelProps={{ shrink: true }}
            value={hastaHora}
            onChange={(e) => setHastaHora(e.target.value)}
            error={alReves}
            helperText={alReves ? 'Debe ser después del inicio' : ' '}
          />
        </Stack>
        <TextField
          select
          size="small"
          label="Materia"
          fullWidth
          SelectProps={{ displayEmpty: true }}
          InputLabelProps={{ shrink: true }}
          value={cursoNuevo}
          onChange={(e) => setCursoNuevo(e.target.value)}
          helperText="Sin materia lo ve todo el plantel, incluidas todas las familias."
        >
          <MenuItem value="">Todo el plantel</MenuItem>
          {cursos.map((c) => (
            <MenuItem key={c.id} value={c.id}>
              {c.nombre} · {c.grupo.nombre}
            </MenuItem>
          ))}
        </TextField>
        <Stack direction="row" spacing={1} justifyContent="flex-end">
          <Button onClick={onCancelar} disabled={creando}>
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="contained"
            startIcon={<EventAvailableIcon />}
            disabled={creando || !titulo.trim() || alReves}
          >
            {creando ? 'Agendando…' : 'Agendar'}
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}

/* ── Corregir evento ────────────────────────────────────────────────────── */

function EditarEvento({
  tenantId,
  evento,
  onListo,
  onCancelar,
}: {
  tenantId: string;
  evento: EventoCalendarioConCurso;
  onListo: () => Promise<void>;
  onCancelar: () => void;
}) {
  const aviso = useAviso();
  const diaInicio = fechaEscolarDeHoy(new Date(evento.inicia));
  const diaFin = fechaEscolarDeHoy(new Date(evento.termina));
  // Un evento de varios días (semana de exámenes) se corrige de título aquí;
  // moverle las fechas con dos campos de hora sería engañoso.
  const deUnDia = diaInicio === diaFin;

  const [titulo, setTitulo] = React.useState(evento.titulo);
  const [desde, setDesde] = React.useState(hhmmDe(evento.inicia));
  const [hasta, setHasta] = React.useState(hhmmDe(evento.termina));
  const [guardando, setGuardando] = React.useState(false);
  const alReves = deUnDia && hasta <= desde;

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    try {
      await calendarioEscolar.actualizarEvento(tenantId, evento.id, {
        titulo: titulo.trim(),
        ...(deUnDia
          ? { inicia: instanteEscolar(diaInicio, desde), termina: instanteEscolar(diaInicio, hasta) }
          : {}),
      });
      aviso.exito('Evento corregido.');
      await onListo();
    } catch (err) {
      aviso.desdeError(err);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Box component="form" onSubmit={(e) => void guardar(e)}>
      <Stack spacing={1.5}>
        <Typography variant="subtitle2" component="h3">
          Corregir evento
        </Typography>
        <TextField
          size="small"
          label="Título"
          required
          autoFocus
          fullWidth
          value={titulo}
          inputProps={{ maxLength: 140 }}
          onChange={(e) => setTitulo(e.target.value)}
        />
        {deUnDia ? (
          <Stack direction="row" spacing={1}>
            <TextField
              size="small"
              type="time"
              label="Empieza"
              fullWidth
              InputLabelProps={{ shrink: true }}
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
            />
            <TextField
              size="small"
              type="time"
              label="Termina"
              fullWidth
              InputLabelProps={{ shrink: true }}
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
              error={alReves}
              helperText={alReves ? 'Debe ser después del inicio' : ' '}
            />
          </Stack>
        ) : (
          <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
            Este evento abarca varios días; aquí solo se corrige el título.
          </Typography>
        )}
        <Stack direction="row" spacing={1} justifyContent="flex-end">
          <Button onClick={onCancelar} disabled={guardando}>
            Cancelar
          </Button>
          <Button type="submit" variant="contained" disabled={guardando || !titulo.trim() || alReves}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}

/* ── Día sin clases ─────────────────────────────────────────────────────── */

const TIPOS: TipoDiaNoLaborable[] = [
  'CONSEJO_TECNICO',
  'FESTIVO_OFICIAL',
  'VACACIONES',
  'SUSPENSION',
  'ASUETO_DEL_PLANTEL',
];

function AltaSinClases({
  tenantId,
  clave,
  onListo,
  onCancelar,
}: {
  tenantId: string;
  clave: string;
  onListo: () => Promise<void>;
  onCancelar: () => void;
}) {
  const aviso = useAviso();
  const [tipo, setTipo] = React.useState<TipoDiaNoLaborable>('CONSEJO_TECNICO');
  const [motivo, setMotivo] = React.useState('');
  const [nivel, setNivel] = React.useState<'' | NivelEscolar>('');
  const [guardando, setGuardando] = React.useState(false);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    try {
      await calendarioEscolar.crearDiaNoLaborable(tenantId, {
        fecha: clave,
        tipo,
        motivo: motivo.trim() || undefined,
        nivel: nivel || null,
      });
      aviso.exito(`${conMayuscula(fechaLarga(clave))} quedó sin clases.`);
      await onListo();
    } catch (err) {
      aviso.desdeError(err);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Box component="form" onSubmit={(e) => void guardar(e)}>
      <Stack spacing={1.5}>
        <Typography variant="subtitle2" component="h3">
          Sin clases el {fechaLarga(clave)}
        </Typography>
        <TextField select size="small" label="Por qué" fullWidth value={tipo} onChange={(e) => setTipo(e.target.value as TipoDiaNoLaborable)}>
          {TIPOS.map((t) => (
            <MenuItem key={t} value={t}>
              {ETIQUETA_SIN_CLASES[t]}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          size="small"
          label="Para quién"
          fullWidth
          SelectProps={{ displayEmpty: true }}
          InputLabelProps={{ shrink: true }}
          value={nivel}
          onChange={(e) => setNivel(e.target.value as '' | NivelEscolar)}
        >
          <MenuItem value="">Todo el plantel</MenuItem>
          {Object.entries(ETIQUETA_NIVEL).map(([v, l]) => (
            <MenuItem key={v} value={v}>
              Solo {l.toLowerCase()}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          size="small"
          label="Nota para las familias (opcional)"
          fullWidth
          value={motivo}
          inputProps={{ maxLength: 160 }}
          onChange={(e) => setMotivo(e.target.value)}
        />
        <Alert severity="warning" variant="outlined">
          Ese día no se manda el aviso de «sin registro de entrada». Revisa la fecha antes de guardar.
        </Alert>
        <Stack direction="row" spacing={1} justifyContent="flex-end">
          <Button onClick={onCancelar} disabled={guardando}>
            Cancelar
          </Button>
          <Button type="submit" variant="contained" startIcon={<BlockIcon />} disabled={guardando}>
            {guardando ? 'Guardando…' : 'Marcar sin clases'}
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}
