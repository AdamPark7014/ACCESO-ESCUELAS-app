'use client';

/**
 * Diálogos del constructor de curso: editar o crear una unidad, programar su publicación y aplicar o guardar
 * una plantilla de la coordinación.
 */
import * as React from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import type { CamposUnidad, PlantillaCurso, UnidadDelCurso } from '../../../lib/api-unidades';
import { ZONA_ESCOLAR } from '../../../lib/reloj';

/** `YYYY-MM-DD` del día escolar de un ISO (para los campos de fecha). */
export function diaDe(iso: string | null): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_ESCOLAR, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(iso),
  );
}

/** Mediodía UTC de un día: el servidor solo usa el día, y así ningún desfase lo mueve a otro. */
const isoDeDia = (dia: string) => (dia ? `${dia}T12:00:00.000Z` : null);

export function DialogoUnidad({
  abierto,
  unidad,
  onCerrar,
  onGuardar,
}: {
  abierto: boolean;
  /** `null` para una unidad nueva. */
  unidad: UnidadDelCurso | null;
  onCerrar: () => void;
  onGuardar: (campos: CamposUnidad) => Promise<void>;
}) {
  const [titulo, setTitulo] = React.useState('');
  const [inicia, setInicia] = React.useState('');
  const [termina, setTermina] = React.useState('');
  const [peso, setPeso] = React.useState('');
  const [guardando, setGuardando] = React.useState(false);

  React.useEffect(() => {
    if (!abierto) return;
    setTitulo(unidad?.titulo ?? '');
    setInicia(diaDe(unidad?.iniciaEn ?? null));
    setTermina(diaDe(unidad?.terminaEn ?? null));
    setPeso(unidad?.pesoPct != null ? String(unidad.pesoPct) : '');
  }, [abierto, unidad]);

  const pesoNum = peso.trim() === '' ? null : Number(peso);
  const errorPeso = pesoNum !== null && (Number.isNaN(pesoNum) || pesoNum < 0 || pesoNum > 100);
  const errorFechas = !!inicia && !!termina && termina < inicia;
  const valido = titulo.trim().length > 0 && !errorPeso && !errorFechas;

  const guardar = async () => {
    if (!valido) return;
    setGuardando(true);
    try {
      await onGuardar({
        titulo: titulo.trim(),
        iniciaEn: isoDeDia(inicia),
        terminaEn: isoDeDia(termina),
        pesoPct: pesoNum,
      });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog open={abierto} onClose={onCerrar} fullWidth maxWidth="xs">
      <DialogTitle>{unidad ? 'Editar unidad' : 'Nueva unidad'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField
            label="Nombre"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            autoFocus
            required
            inputProps={{ maxLength: 120 }}
            placeholder="Unidad 2 · Fracciones"
          />
          <Stack direction="row" spacing={2}>
            <TextField
              label="Empieza"
              type="date"
              value={inicia}
              onChange={(e) => setInicia(e.target.value)}
              InputLabelProps={{ shrink: true }}
              fullWidth
            />
            <TextField
              label="Termina"
              type="date"
              value={termina}
              onChange={(e) => setTermina(e.target.value)}
              InputLabelProps={{ shrink: true }}
              error={errorFechas}
              helperText={errorFechas ? 'Termina antes de empezar' : ' '}
              fullWidth
            />
          </Stack>
          <TextField
            label="Peso en la calificación (%)"
            value={peso}
            onChange={(e) => setPeso(e.target.value)}
            inputProps={{ inputMode: 'decimal' }}
            error={errorPeso}
            helperText={errorPeso ? 'Entre 0 y 100' : 'Opcional. Las tareas que caigan fuera de las fechas se ajustan al último día.'}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar}>Cancelar</Button>
        <Button variant="contained" onClick={guardar} disabled={!valido || guardando}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function DialogoProgramar({
  unidad,
  onCerrar,
  onProgramar,
}: {
  unidad: UnidadDelCurso | null;
  onCerrar: () => void;
  onProgramar: (cuandoIso: string) => Promise<void>;
}) {
  const [dia, setDia] = React.useState('');
  const [hora, setHora] = React.useState('07:00');
  const [guardando, setGuardando] = React.useState(false);
  React.useEffect(() => {
    if (unidad) setDia(diaDe(unidad.publicaEn ?? unidad.iniciaEn ?? null));
  }, [unidad]);

  // Día y hora en la zona de la escuela → instante. Se busca el desfase de la zona ese día.
  const instante = React.useMemo(() => {
    if (!dia || !/^\d{2}:\d{2}$/.test(hora)) return null;
    const [a, m, d] = dia.split('-').map(Number);
    const [h, mi] = hora.split(':').map(Number);
    const comoUtc = Date.UTC(a, m - 1, d, h, mi);
    const local = new Date(new Date(comoUtc).toLocaleString('en-US', { timeZone: ZONA_ESCOLAR }));
    const desfase = comoUtc - Date.UTC(local.getFullYear(), local.getMonth(), local.getDate(), local.getHours(), local.getMinutes());
    return new Date(comoUtc + desfase);
  }, [dia, hora]);
  const pasado = !!instante && instante.getTime() <= Date.now();

  return (
    <Dialog open={!!unidad} onClose={onCerrar} fullWidth maxWidth="xs">
      <DialogTitle>Programar publicación</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            «{unidad?.titulo}» queda oculta para alumnos y familias hasta ese momento. Al publicarse les llega el aviso de sus
            tareas, una sola vez.
          </Typography>
          <Stack direction="row" spacing={2}>
            <TextField label="Día" type="date" value={dia} onChange={(e) => setDia(e.target.value)} InputLabelProps={{ shrink: true }} fullWidth />
            <TextField label="Hora" type="time" value={hora} onChange={(e) => setHora(e.target.value)} InputLabelProps={{ shrink: true }} fullWidth />
          </Stack>
          {pasado && <Alert severity="info">Esa hora ya pasó: se publicará en cuanto guardes.</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar}>Cancelar</Button>
        <Button
          variant="contained"
          disabled={!instante || guardando}
          onClick={async () => {
            if (!instante) return;
            setGuardando(true);
            try {
              await onProgramar(instante.toISOString());
            } finally {
              setGuardando(false);
            }
          }}
        >
          {pasado ? 'Publicar ahora' : 'Programar'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function DialogoPlantilla({
  abierto,
  plantillas,
  puedeGuardar,
  nombreSugerido,
  onCerrar,
  onAplicar,
  onGuardar,
}: {
  abierto: boolean;
  plantillas: PlantillaCurso[] | null;
  /** Solo dirección guarda plantillas para toda la escuela. */
  puedeGuardar: boolean;
  nombreSugerido: string;
  onCerrar: () => void;
  onAplicar: (p: PlantillaCurso) => Promise<void>;
  onGuardar: (nombre: string) => Promise<void>;
}) {
  const [nombre, setNombre] = React.useState('');
  const [ocupado, setOcupado] = React.useState(false);
  React.useEffect(() => {
    if (abierto) setNombre(nombreSugerido);
  }, [abierto, nombreSugerido]);
  const correr = async (f: () => Promise<void>) => {
    setOcupado(true);
    try {
      await f();
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Dialog open={abierto} onClose={onCerrar} fullWidth maxWidth="sm">
      <DialogTitle>Plantillas de la coordinación</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            Una plantilla trae los nombres y pesos de las unidades. Se empata por posición: renombra las que ya tienes, crea las
            que faltan y nunca borra unidades ni tareas tuyas.
          </Typography>
          {plantillas === null ? (
            <Typography variant="body2">Cargando…</Typography>
          ) : plantillas.length === 0 ? (
            <Alert severity="info">
              Todavía no hay plantillas. {puedeGuardar ? 'Arma un curso y guárdalo aquí abajo.' : 'Las crea dirección o la coordinación.'}
            </Alert>
          ) : (
            <List dense disablePadding>
              {plantillas.map((p) => (
                <ListItemButton key={p.id} disabled={ocupado} onClick={() => correr(() => onAplicar(p))}>
                  <ListItemText
                    primary={p.nombre}
                    secondary={`${p.unidades.length} unidades${p.materia ? ` · ${p.materia.nombre}` : ''}${
                      p._count ? ` · la usan ${p._count.cursos} cursos` : ''
                    }`}
                  />
                  <Typography variant="button" color="primary">
                    Aplicar
                  </Typography>
                </ListItemButton>
              ))}
            </List>
          )}
          {puedeGuardar && (
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
              <TextField
                label="Guardar este curso como plantilla"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                size="small"
                fullWidth
                inputProps={{ maxLength: 120 }}
              />
              <Button variant="outlined" disabled={!nombre.trim() || ocupado} onClick={() => correr(() => onGuardar(nombre.trim()))}>
                Guardar
              </Button>
            </Stack>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar}>Cerrar</Button>
      </DialogActions>
    </Dialog>
  );
}
