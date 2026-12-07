'use client';

/**
 * Calendario del curso (Tanda 2): las tareas por fecha de entrega. Arrastra una tarea a otro día (o usa «Cambiar
 * fecha…») y, antes de guardar, se ve a cuántos alumnos afecta, cuántos ya entregaron y cuántos tienen prórroga
 * propia. Al confirmar se avisa a alumnos y familias, salvo que el maestro lo apague.
 */
import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import EventIcon from '@mui/icons-material/EventOutlined';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';

import { useAviso } from '../../../components/ui';
import { unidadesCurso, type ElementoDeUnidad, type PreviaCambioDeFecha } from '../../../lib/api-unidades';
import { fechaMedia, fechaYHora } from '../../../lib/reloj';
import { diaEnZona, moverAlDia, rejillaDelMes } from './logica';

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

interface Pendiente {
  tarea: ElementoDeUnidad;
  nueva: Date;
  previa: PreviaCambioDeFecha | null;
}

export function CalendarioDelCurso({
  tenantId,
  tareas,
  zona,
  onCambio,
}: {
  tenantId: string;
  tareas: ElementoDeUnidad[];
  zona: string;
  onCambio: () => Promise<void>;
}) {
  const aviso = useAviso();
  const telefono = useMediaQuery(useTheme().breakpoints.down('sm'));
  const hoy = diaEnZona(new Date(), zona);
  const [ancla, setAncla] = React.useState(() => {
    const proxima = tareas.filter((t) => t.venceEn && diaEnZona(t.venceEn, zona) >= hoy).sort((a, b) => a.venceEn!.localeCompare(b.venceEn!))[0];
    return `${(proxima?.venceEn ? diaEnZona(proxima.venceEn, zona) : hoy).slice(0, 7)}-01`;
  });
  const [arrastrando, setArrastrando] = React.useState<ElementoDeUnidad | null>(null);
  const [pendiente, setPendiente] = React.useState<Pendiente | null>(null);
  const [avisar, setAvisar] = React.useState(true);
  const [guardando, setGuardando] = React.useState(false);
  const [eligiendo, setEligiendo] = React.useState<ElementoDeUnidad | null>(null);

  const porDia = React.useMemo(() => {
    const m = new Map<string, ElementoDeUnidad[]>();
    for (const t of tareas) {
      if (!t.venceEn) continue;
      const k = diaEnZona(t.venceEn, zona);
      m.set(k, [...(m.get(k) ?? []), t]);
    }
    return m;
  }, [tareas, zona]);
  const sinFecha = tareas.filter((t) => !t.venceEn);

  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  const proponer = async (tarea: ElementoDeUnidad, dia: string) => {
    if (!tarea.venceEn || diaEnZona(tarea.venceEn, zona) === dia) return;
    const nueva = moverAlDia(tarea.venceEn, dia, zona);
    setAvisar(true);
    setPendiente({ tarea, nueva, previa: null });
    try {
      const previa = await unidadesCurso.previaDeFecha(tenantId, tarea.id);
      setPendiente((p) => (p && p.tarea.id === tarea.id ? { ...p, previa } : p));
    } catch (e) {
      setPendiente(null);
      aviso.desdeError(e);
    }
  };

  const alSoltar = (ev: DragEndEvent) => {
    const t = arrastrando;
    setArrastrando(null);
    if (!t || !ev.over) return;
    void proponer(t, String(ev.over.id));
  };

  const confirmar = async () => {
    if (!pendiente) return;
    setGuardando(true);
    try {
      const r = await unidadesCurso.cambiarFecha(tenantId, pendiente.tarea.id, pendiente.nueva.toISOString(), avisar);
      aviso.exito(
        `«${r.titulo}» ahora se entrega el ${fechaMedia(r.venceEn ?? pendiente.nueva)}${avisar ? (r.avisados ? `; ${r.avisados} avisos en camino` : '') : '; sin aviso'}.`,
      );
      setPendiente(null);
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  };

  const [a, m] = ancla.split('-').map(Number);
  const correrMes = (paso: number) => {
    const d = new Date(Date.UTC(a, m - 1 + paso, 1));
    setAncla(d.toISOString().slice(0, 10));
  };

  return (
    <Stack spacing={1.5}>
      <Stack direction="row" alignItems="center" spacing={1}>
        <IconButton onClick={() => correrMes(-1)} aria-label="Mes anterior">
          <ChevronLeftIcon />
        </IconButton>
        <Typography variant="h6" component="h2" sx={{ minWidth: 170, textAlign: 'center' }}>
          {MESES[m - 1].charAt(0).toUpperCase() + MESES[m - 1].slice(1)} {a}
        </Typography>
        <IconButton onClick={() => correrMes(1)} aria-label="Mes siguiente">
          <ChevronRightIcon />
        </IconButton>
        <Typography variant="body2" color="text.secondary" sx={{ display: { xs: 'none', md: 'block' } }}>
          Arrastra una tarea a otro día para cambiar su fecha de entrega.
        </Typography>
      </Stack>

      <DndContext
        sensors={sensores}
        onDragStart={(ev) => setArrastrando(tareas.find((t) => t.id === String(ev.active.id)) ?? null)}
        onDragEnd={alSoltar}
        onDragCancel={() => setArrastrando(null)}
        accessibility={{
          screenReaderInstructions: {
            draggable: 'Para cambiar la fecha, presiona espacio, muévete con las flechas al día nuevo y presiona espacio otra vez.',
          },
        }}
      >
        <Box role="grid" aria-label="Tareas del mes" sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 0.5 }}>
          {DIAS.map((d) => (
            <Typography key={d} role="columnheader" variant="caption" color="text.secondary" sx={{ textAlign: 'center', fontWeight: 600 }}>
              {d}
            </Typography>
          ))}
          {rejillaDelMes(ancla)
            .flat()
            .map((dia) => (
              <Dia
                key={dia}
                dia={dia}
                delMes={Number(dia.slice(5, 7)) === m}
                esHoy={dia === hoy}
                tareas={porDia.get(dia) ?? []}
                compacto={telefono}
                onElegir={setEligiendo}
              />
            ))}
        </Box>
        <DragOverlay dropAnimation={null}>{arrastrando && <Pildora tarea={arrastrando} levantada />}</DragOverlay>
      </DndContext>

      {sinFecha.length > 0 && (
        <Typography variant="body2" color="text.secondary">
          Sin fecha de entrega: {sinFecha.map((t) => t.titulo).join(', ')}. Pónsela en «Reglas» de cada tarea.
        </Typography>
      )}

      <DialogoElegirDia
        tarea={eligiendo}
        zona={zona}
        onCerrar={() => setEligiendo(null)}
        onElegir={(dia) => {
          const t = eligiendo;
          setEligiendo(null);
          if (t) void proponer(t, dia);
        }}
      />

      <Dialog open={!!pendiente} onClose={guardando ? undefined : () => setPendiente(null)} fullWidth maxWidth="xs">
        <DialogTitle>¿Cambiar la fecha de entrega?</DialogTitle>
        <DialogContent>
          {pendiente && (
            <Stack spacing={1.5}>
              <Typography variant="body2">
                «{pendiente.tarea.titulo}»: del <strong>{fechaYHora(pendiente.tarea.venceEn!)}</strong> al{' '}
                <strong>{fechaYHora(pendiente.nueva)}</strong>
              </Typography>
              {pendiente.previa ? (
                <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                  <Typography component="li" variant="body2">
                    Afecta a {pendiente.previa.alumnos} alumnos del grupo.
                  </Typography>
                  <Typography component="li" variant="body2">
                    {pendiente.previa.entregaron === 0
                      ? 'Nadie ha entregado todavía.'
                      : `${pendiente.previa.entregaron} ya entregaron; su entrega no cambia.`}
                  </Typography>
                  {pendiente.previa.prorrogas > 0 && (
                    <Typography component="li" variant="body2">
                      {pendiente.previa.prorrogas} tienen prórroga propia; esa fecha no se mueve.
                    </Typography>
                  )}
                </Box>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  Revisando a quién afecta…
                </Typography>
              )}
              {pendiente.nueva.getTime() < Date.now() && (
                <Alert severity="warning">La nueva fecha ya pasó: quien no haya entregado quedará como atrasado.</Alert>
              )}
              <FormControlLabel
                control={<Checkbox checked={avisar} onChange={(e) => setAvisar(e.target.checked)} />}
                label="Avisar a alumnos y familias"
              />
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPendiente(null)} disabled={guardando}>
            Cancelar
          </Button>
          <Button variant="contained" onClick={() => void confirmar()} disabled={guardando || !pendiente?.previa}>
            {guardando ? 'Guardando…' : 'Cambiar fecha'}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}

function Dia({
  dia,
  delMes,
  esHoy,
  tareas,
  compacto,
  onElegir,
}: {
  dia: string;
  delMes: boolean;
  esHoy: boolean;
  tareas: ElementoDeUnidad[];
  compacto: boolean;
  onElegir: (t: ElementoDeUnidad) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: dia });
  return (
    <Box
      ref={setNodeRef}
      role="gridcell"
      aria-label={`${Number(dia.slice(8))} ${MESES[Number(dia.slice(5, 7)) - 1]}${tareas.length ? `, ${tareas.length} tareas` : ''}`}
      sx={{
        minHeight: compacto ? 56 : 96,
        p: 0.5,
        borderRadius: 1,
        border: 1,
        borderColor: isOver ? 'primary.main' : 'divider',
        bgcolor: isOver ? 'action.selected' : delMes ? 'background.paper' : 'transparent',
        opacity: delMes ? 1 : 0.55,
        overflow: 'hidden',
      }}
    >
      <Typography
        variant="caption"
        sx={{
          fontWeight: esHoy ? 700 : 400,
          color: esHoy ? 'primary.main' : 'text.secondary',
          display: 'block',
          mb: 0.25,
        }}
      >
        {Number(dia.slice(8))}
      </Typography>
      <Stack spacing={0.25}>
        {tareas.map((t) => (
          <TareaArrastrable key={t.id} tarea={t} compacto={compacto} onElegir={onElegir} />
        ))}
      </Stack>
    </Box>
  );
}

function TareaArrastrable({ tarea, compacto, onElegir }: { tarea: ElementoDeUnidad; compacto: boolean; onElegir: (t: ElementoDeUnidad) => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: tarea.id });
  return (
    <Box ref={setNodeRef} sx={{ opacity: isDragging ? 0.3 : 1, touchAction: 'none' }} {...attributes} {...listeners}>
      <Pildora tarea={tarea} compacto={compacto} onClick={() => onElegir(tarea)} />
    </Box>
  );
}

function Pildora({
  tarea,
  compacto = false,
  levantada = false,
  onClick,
}: {
  tarea: ElementoDeUnidad;
  compacto?: boolean;
  levantada?: boolean;
  onClick?: () => void;
}) {
  return (
    <Box
      onClick={onClick}
      title={`${tarea.titulo} · toca para cambiar la fecha`}
      sx={{
        px: 0.75,
        py: 0.25,
        borderRadius: 0.75,
        bgcolor: 'primary.main',
        color: 'primary.contrastText',
        fontSize: compacto ? 11 : 12,
        lineHeight: 1.35,
        cursor: levantada ? 'grabbing' : 'grab',
        boxShadow: levantada ? 6 : 0,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        maxWidth: levantada ? 220 : undefined,
      }}
    >
      {tarea.titulo}
    </Box>
  );
}

function DialogoElegirDia({
  tarea,
  zona,
  onCerrar,
  onElegir,
}: {
  tarea: ElementoDeUnidad | null;
  zona: string;
  onCerrar: () => void;
  onElegir: (dia: string) => void;
}) {
  const [dia, setDia] = React.useState('');
  React.useEffect(() => {
    if (tarea?.venceEn) setDia(diaEnZona(tarea.venceEn, zona));
  }, [tarea, zona]);
  return (
    <Dialog open={!!tarea} onClose={onCerrar} fullWidth maxWidth="xs">
      <DialogTitle>Cambiar fecha de «{tarea?.titulo}»</DialogTitle>
      <DialogContent>
        <TextField
          label="Nuevo día de entrega"
          type="date"
          value={dia}
          onChange={(e) => setDia(e.target.value)}
          InputLabelProps={{ shrink: true }}
          fullWidth
          sx={{ mt: 1 }}
          helperText="Se conserva la hora de entrega."
          InputProps={{ startAdornment: <EventIcon fontSize="small" sx={{ mr: 1, color: 'text.secondary' }} /> }}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar}>Cancelar</Button>
        <Button variant="contained" disabled={!dia} onClick={() => onElegir(dia)}>
          Seguir
        </Button>
      </DialogActions>
    </Dialog>
  );
}
