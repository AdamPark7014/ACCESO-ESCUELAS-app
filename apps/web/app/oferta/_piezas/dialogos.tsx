'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutline';

import {
  aEntradaLocal,
  deEntradaLocal,
  DIAS_CORTOS,
  type BloqueHorario,
  type DatosPeriodo,
  type DatosSeccion,
  type PeriodoLectivo,
  type SeccionDeOferta,
} from '../../../lib/api-universidad';

/** Diálogo a pantalla completa en el teléfono: un formulario largo no cabe en una ventanita. */
function useCompleto() {
  const tema = useTheme();
  return useMediaQuery(tema.breakpoints.down('sm'));
}

const entero = (v: string): number | null => (v.trim() === '' ? null : Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : null);

/* ── Periodo ───────────────────────────────────────────────────────────── */

export function DialogoPeriodo({
  abierto,
  periodo,
  guardando,
  alCerrar,
  alGuardar,
}: {
  abierto: boolean;
  periodo: PeriodoLectivo | null;
  guardando: boolean;
  alCerrar: () => void;
  alGuardar: (d: DatosPeriodo) => void;
}) {
  const completo = useCompleto();
  const [f, setF] = React.useState<Record<keyof DatosPeriodo, string>>(() => vacioPeriodo());
  React.useEffect(() => {
    if (!abierto) return;
    setF(
      periodo
        ? {
            nombre: periodo.nombre,
            clave: periodo.clave,
            inicia: aEntradaLocal(periodo.inicia),
            termina: aEntradaLocal(periodo.termina),
            inscripcionAbre: aEntradaLocal(periodo.inscripcionAbre),
            inscripcionCierra: aEntradaLocal(periodo.inscripcionCierra),
            altasBajasCierra: aEntradaLocal(periodo.altasBajasCierra),
            creditosMax: String(periodo.creditosMax),
          }
        : vacioPeriodo(),
    );
  }, [abierto, periodo]);
  const campo = (k: keyof DatosPeriodo) => ({
    value: f[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value })),
  });
  const fechas: Array<[keyof DatosPeriodo, string]> = [
    ['inicia', 'Inicio de clases'],
    ['termina', 'Fin de clases'],
    ['inscripcionAbre', 'Abre la inscripción'],
    ['inscripcionCierra', 'Cierra la inscripción'],
    ['altasBajasCierra', 'Cierran altas y bajas'],
  ];
  const listo = f.nombre.trim().length >= 3 && /^[A-Za-z0-9-]{3,12}$/.test(f.clave.trim()) && fechas.every(([k]) => f[k]);

  return (
    <Dialog open={abierto} onClose={alCerrar} fullScreen={completo} fullWidth maxWidth="sm">
      <DialogTitle>{periodo ? `Editar ${periodo.nombre}` : 'Nuevo periodo lectivo'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField size="small" label="Nombre" placeholder="Primavera 2027" fullWidth autoFocus {...campo('nombre')} />
            <TextField size="small"
              label="Clave"
              placeholder="2027-1"
              helperText="3 a 12 letras, números o guiones"
              sx={{ minWidth: { sm: 180 } }}
              {...campo('clave')}
            />
          </Stack>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            {fechas.map(([k, etiqueta]) => (
              <TextField size="small" key={k} type="datetime-local" label={etiqueta} InputLabelProps={{ shrink: true }} {...campo(k)} />
            ))}
            <TextField size="small"
              type="number"
              label="Tope de créditos por alumno"
              inputProps={{ min: 1, max: 120, inputMode: 'numeric' }}
              {...campo('creditosMax')}
            />
          </Box>
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            Horas de la Ciudad de México. Las citas de cada alumno caen dentro de la ventana de inscripción; las bajas se
            permiten hasta el cierre de altas y bajas, y ahí se congela la póliza.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={alCerrar}>Cancelar</Button>
        <Button
          variant="contained"
          disabled={!listo || guardando}
          onClick={() =>
            alGuardar({
              nombre: f.nombre.trim(),
              clave: f.clave.trim().toUpperCase(),
              inicia: deEntradaLocal(f.inicia),
              termina: deEntradaLocal(f.termina),
              inscripcionAbre: deEntradaLocal(f.inscripcionAbre),
              inscripcionCierra: deEntradaLocal(f.inscripcionCierra),
              altasBajasCierra: deEntradaLocal(f.altasBajasCierra),
              creditosMax: entero(f.creditosMax) ?? 48,
            })
          }
        >
          {guardando ? 'Guardando…' : periodo ? 'Guardar cambios' : 'Crear periodo'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function vacioPeriodo(): Record<keyof DatosPeriodo, string> {
  return {
    nombre: '',
    clave: '',
    inicia: '',
    termina: '',
    inscripcionAbre: '',
    inscripcionCierra: '',
    altasBajasCierra: '',
    creditosMax: '48',
  };
}

/* ── Sección ───────────────────────────────────────────────────────────── */

interface Opcion {
  id: string;
  nombre: string;
  clave?: string | null;
}

export function DialogoSeccion({
  abierto,
  seccion,
  materias,
  docentes,
  guardando,
  alCerrar,
  alGuardar,
}: {
  abierto: boolean;
  seccion: SeccionDeOferta | null;
  materias: Opcion[];
  docentes: Opcion[];
  guardando: boolean;
  alCerrar: () => void;
  alGuardar: (d: DatosSeccion) => void;
}) {
  const completo = useCompleto();
  const [materiaId, setMateriaId] = React.useState('');
  const [nrc, setNrc] = React.useState('');
  const [docente, setDocente] = React.useState('');
  const [cupoMin, setCupoMin] = React.useState('');
  const [cupoMax, setCupoMax] = React.useState('');
  const [creditos, setCreditos] = React.useState('');
  const [horario, setHorario] = React.useState<BloqueHorario[]>([]);

  React.useEffect(() => {
    if (!abierto) return;
    setMateriaId(seccion?.materiaId ?? '');
    setNrc(seccion?.nrc ?? '');
    setDocente(seccion?.docente?.id ?? '');
    setCupoMin(seccion?.cupoMin != null ? String(seccion.cupoMin) : '');
    setCupoMax(seccion?.cupoMax != null ? String(seccion.cupoMax) : '');
    setCreditos(seccion?.creditos != null ? String(seccion.creditos) : '');
    setHorario(seccion?.horario.length ? seccion.horario.map((b) => ({ ...b })) : [{ dia: 1, inicio: '08:00', fin: '09:30', aula: '' }]);
  }, [abierto, seccion]);

  const publicada = seccion?.estado === 'PUBLICADA';
  const conInscritos = (seccion?.inscritos ?? 0) > 0;
  const cambiar = (i: number, cambio: Partial<BloqueHorario>) =>
    setHorario((h) => h.map((b, n) => (n === i ? { ...b, ...cambio } : b)));

  return (
    <Dialog open={abierto} onClose={alCerrar} fullScreen={completo} fullWidth maxWidth="md">
      <DialogTitle>{seccion ? `Editar sección ${seccion.nrc ?? seccion.nombre}` : 'Nueva sección'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField size="small"
            select
            label="Materia"
            value={materiaId}
            onChange={(e) => setMateriaId(e.target.value)}
            disabled={publicada}
            helperText={publicada ? 'Una sección publicada no cambia de materia.' : 'Los créditos salen del plan si los dejas vacíos.'}
            fullWidth
          >
            {materias.map((m) => (
              <MenuItem key={m.id} value={m.id}>
                {m.clave ? `${m.clave} · ${m.nombre}` : m.nombre}
              </MenuItem>
            ))}
          </TextField>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(4, 1fr)' } }}>
            <TextField size="small" label="NRC" value={nrc} onChange={(e) => setNrc(e.target.value)} inputProps={{ inputMode: 'numeric' }} />
            <TextField size="small"
              label="Créditos"
              type="number"
              value={creditos}
              onChange={(e) => setCreditos(e.target.value)}
              disabled={conInscritos}
              inputProps={{ min: 0, max: 40, inputMode: 'numeric' }}
            />
            <TextField size="small" label="Cupo mínimo" type="number" value={cupoMin} onChange={(e) => setCupoMin(e.target.value)} inputProps={{ min: 0, inputMode: 'numeric' }} />
            <TextField size="small"
              label="Cupo máximo"
              type="number"
              value={cupoMax}
              onChange={(e) => setCupoMax(e.target.value)}
              helperText={conInscritos ? `No menos de ${seccion?.inscritos}` : undefined}
              inputProps={{ min: 1, inputMode: 'numeric' }}
            />
          </Box>
          <TextField size="small" select label="Maestro" value={docente} onChange={(e) => setDocente(e.target.value)} fullWidth>
            <MenuItem value="">Por asignar</MenuItem>
            {docentes.map((d) => (
              <MenuItem key={d.id} value={d.id}>
                {d.nombre}
              </MenuItem>
            ))}
          </TextField>

          <Box>
            <Typography variant="subtitle2" component="h3" sx={{ mb: 1 }}>
              Horario
            </Typography>
            <Stack spacing={1.5}>
              {horario.map((b, i) => (
                <Box
                  key={i}
                  sx={{
                    display: 'grid',
                    gap: 1.5,
                    alignItems: 'center',
                    gridTemplateColumns: { xs: '1fr 1fr 44px', sm: '120px 1fr 1fr 1fr 44px' },
                  }}
                >
                  <TextField size="small" select label="Día" value={b.dia} onChange={(e) => cambiar(i, { dia: Number(e.target.value) })}>
                    {[1, 2, 3, 4, 5, 6].map((d) => (
                      <MenuItem key={d} value={d}>
                        {DIAS_CORTOS[d]}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField size="small"
                    label="Aula"
                    value={b.aula ?? ''}
                    onChange={(e) => cambiar(i, { aula: e.target.value })}
                    sx={{ gridColumn: { xs: '2 / 3', sm: 'auto' } }}
                  />
                  <IconButton
                    aria-label={`Quitar el bloque ${i + 1}`}
                    onClick={() => setHorario((h) => h.filter((_, n) => n !== i))}
                    sx={{ gridColumn: { xs: '3', sm: '5' }, gridRow: { xs: '1', sm: 'auto' } }}
                  >
                    <DeleteIcon />
                  </IconButton>
                  <TextField size="small"
                    type="time"
                    label="Inicia"
                    value={b.inicio}
                    onChange={(e) => cambiar(i, { inicio: e.target.value })}
                    InputLabelProps={{ shrink: true }}
                    sx={{ gridColumn: { xs: '1 / 2', sm: '3' }, gridRow: { xs: '2', sm: '1' } }}
                  />
                  <TextField size="small"
                    type="time"
                    label="Termina"
                    value={b.fin}
                    onChange={(e) => cambiar(i, { fin: e.target.value })}
                    InputLabelProps={{ shrink: true }}
                    sx={{ gridColumn: { xs: '2 / 3', sm: '4' }, gridRow: { xs: '2', sm: '1' } }}
                  />
                </Box>
              ))}
              <Button
                startIcon={<AddIcon />}
                onClick={() => setHorario((h) => [...h, { dia: (h.at(-1)?.dia ?? 0) + 1 > 6 ? 1 : (h.at(-1)?.dia ?? 0) + 1, inicio: h.at(-1)?.inicio ?? '08:00', fin: h.at(-1)?.fin ?? '09:30', aula: h.at(-1)?.aula ?? '' }])}
                sx={{ alignSelf: 'flex-start' }}
              >
                Agregar día
              </Button>
            </Stack>
          </Box>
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
              nrc: nrc.trim() || null,
              docenteUsuarioId: docente || null,
              cupoMin: entero(cupoMin),
              cupoMax: entero(cupoMax),
              creditos: entero(creditos),
              horario: horario.map((b) => ({ dia: b.dia, inicio: b.inicio, fin: b.fin, ...(b.aula ? { aula: b.aula } : {}) })),
            })
          }
        >
          {guardando ? 'Guardando…' : seccion ? 'Guardar cambios' : 'Crear sección'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/* ── Copiar del periodo anterior ───────────────────────────────────────── */

export function DialogoCopiar({
  abierto,
  destino,
  periodos,
  alCerrar,
  alVistaPrevia,
  alCopiar,
}: {
  abierto: boolean;
  destino: PeriodoLectivo | null;
  periodos: PeriodoLectivo[];
  alCerrar: () => void;
  alVistaPrevia: (desdeId: string) => Promise<{ secciones: number; repetidas: number }>;
  alCopiar: (desdeId: string) => void;
}) {
  const completo = useCompleto();
  const otros = periodos.filter((p) => p.id !== destino?.id);
  const [desde, setDesde] = React.useState('');
  const [vista, setVista] = React.useState<{ secciones: number; repetidas: number } | null>(null);
  // Las funciones del padre cambian en cada render: se leen de una referencia para que la vista previa solo se
  // pida al abrir o al cambiar de periodo, no en cada render.
  const ultimo = React.useRef({ otros, alVistaPrevia });
  ultimo.current = { otros, alVistaPrevia };
  React.useEffect(() => {
    if (abierto) {
      setDesde(ultimo.current.otros[0]?.id ?? '');
      setVista(null);
    }
  }, [abierto]);
  React.useEffect(() => {
    let vivo = true;
    setVista(null);
    if (desde)
      void ultimo.current
        .alVistaPrevia(desde)
        .then((v) => vivo && setVista(v))
        .catch(() => vivo && setVista(null));
    return () => {
      vivo = false;
    };
  }, [desde]);

  return (
    <Dialog open={abierto} onClose={alCerrar} fullScreen={completo} fullWidth maxWidth="sm">
      <DialogTitle>Copiar secciones a {destino?.nombre}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {otros.length === 0 ? (
            <Alert severity="info">No hay otro periodo del cual copiar.</Alert>
          ) : (
            <TextField size="small" select label="Copiar desde" value={desde} onChange={(e) => setDesde(e.target.value)} fullWidth>
              {otros.map((p) => (
                <MenuItem key={p.id} value={p.id}>
                  {p.nombre} ({p.clave}) · {p.secciones ?? 0} secciones
                </MenuItem>
              ))}
            </TextField>
          )}
          {vista && (
            <Alert severity={vista.secciones ? 'info' : 'warning'}>
              {vista.secciones
                ? `Entran ${vista.secciones} ${vista.secciones === 1 ? 'sección' : 'secciones'} como propuestas, con su materia, NRC, maestro, cupos, créditos y horario.`
                : 'No hay secciones nuevas que copiar.'}
              {vista.repetidas > 0 && ` ${vista.repetidas} se saltan porque su NRC ya está en este periodo.`}
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={alCerrar}>Cancelar</Button>
        <Button variant="contained" disabled={!vista?.secciones} onClick={() => alCopiar(desde)}>
          Copiar {vista?.secciones ? vista.secciones : ''}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
