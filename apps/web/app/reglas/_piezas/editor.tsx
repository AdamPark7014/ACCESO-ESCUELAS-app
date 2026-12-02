'use client';

/**
 * El formulario de una regla, en cuatro preguntas y en el orden en que las
 * piensa un director: ¿qué hace?, ¿a quién?, ¿por dónde?, ¿cuándo?
 *
 * Abajo, siempre a la vista, la regla dicha en una frase y un botón para
 * probarla contra un paso de ejemplo sin guardarla (el simulador del
 * servidor con la regla como borrador). Una regla mal puesta se ve aquí, no
 * en la caseta a las 7:30.
 */
import * as React from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import ScienceIcon from '@mui/icons-material/ScienceOutlined';
import type { CamposRegla, EfectoRegla, NivelRegla, ResultadoSimulacion, TipoPersonaRegla } from '../../../lib/api';
import { mensajeDeError, reglasDeAcceso } from '../../../lib/api';
import type { Catalogos } from './datos';
import { hoyPlantel } from './datos';
import {
  DIAS_CORTOS,
  EFECTOS,
  ORDEN_EFECTOS,
  SEVERIDADES,
  efectoSentido,
  fraseDeRegla,
  problemasDeRegla,
} from './describir';
import { IconoEfecto, TONO } from './visual';
import { ResultadoDictamen } from './resultado';

const NIVELES: Array<{ v: NivelRegla; t: string }> = [
  { v: 'PREESCOLAR', t: 'Preescolar' },
  { v: 'PRIMARIA', t: 'Primaria' },
  { v: 'SECUNDARIA', t: 'Secundaria' },
  { v: 'PREPARATORIA', t: 'Preparatoria' },
  { v: 'UNIVERSIDAD', t: 'Universidad' },
];
const TIPOS: Array<{ v: TipoPersonaRegla; t: string }> = [
  { v: 'ALUMNO', t: 'Alumnos' },
  { v: 'DOCENTE', t: 'Docentes' },
  { v: 'STAFF', t: 'Personal' },
];

export interface PropsEditor {
  abierto: boolean;
  inicial: CamposRegla;
  /** Si edita una existente; null = alta. */
  id: string | null;
  tenantId: string;
  catalogos: Catalogos;
  onCerrar: () => void;
  onGuardar: (r: CamposRegla) => Promise<void>;
}

export function EditorRegla({ abierto, inicial, id, tenantId, catalogos, onCerrar, onGuardar }: PropsEditor) {
  const theme = useTheme();
  const movil = useMediaQuery(theme.breakpoints.down('sm'));
  const [r, setR] = React.useState<CamposRegla>(inicial);
  const [tocado, setTocado] = React.useState(false);
  const [guardando, setGuardando] = React.useState(false);
  const [errorServidor, setErrorServidor] = React.useState<string | null>(null);
  const [prueba, setPrueba] = React.useState<{ hora: string; sentido: 'ENTRADA' | 'SALIDA'; fecha: string }>({
    hora: '10:30',
    sentido: 'SALIDA',
    fecha: hoyPlantel(),
  });
  const [resultado, setResultado] = React.useState<ResultadoSimulacion | null>(null);
  const [probando, setProbando] = React.useState(false);

  React.useEffect(() => {
    if (abierto) {
      setR(inicial);
      setTocado(false);
      setErrorServidor(null);
      setResultado(null);
      setPrueba((p) => ({ ...p, sentido: inicial.sentido === 'ENTRADA' ? 'ENTRADA' : 'SALIDA', hora: inicial.horaDesde ?? p.hora }));
    }
  }, [abierto, inicial]);

  const problemas = problemasDeRegla(r);
  const hayProblemas = Object.keys(problemas).length > 0;
  const set = <K extends keyof CamposRegla>(k: K, v: CamposRegla[K]) => {
    setR((x) => ({ ...x, [k]: v }));
    setResultado(null);
  };
  const err = (k: keyof CamposRegla) => (tocado ? problemas[k] : undefined);

  const cambiarEfecto = (e: EfectoRegla) => {
    setR((x) => ({
      ...x,
      efecto: e,
      sentido: efectoSentido(e),
      toleranciaMin: e === 'TOLERANCIA_ENTRADA' ? (x.toleranciaMin ?? 10) : null,
      severidad: e === 'ALERTA_SALIDA' ? 'URGENTE' : x.severidad,
    }));
    setResultado(null);
  };

  const guardar = async () => {
    setTocado(true);
    if (hayProblemas) return;
    setGuardando(true);
    setErrorServidor(null);
    try {
      await onGuardar(r);
    } catch (e) {
      setErrorServidor(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  };

  const probar = async () => {
    setProbando(true);
    setErrorServidor(null);
    try {
      const persona = r.personaIds[0] ? catalogos.personas.find((p) => p.id === r.personaIds[0]) : undefined;
      const nivel = (r.niveles[0] ?? (persona?.nivel as NivelRegla | undefined) ?? 'PRIMARIA') as NivelRegla;
      const tipo = r.tiposPersona[0] ?? 'ALUMNO';
      setResultado(
        await reglasDeAcceso.simular(tenantId, {
          tipoPersona: tipo,
          personaId: persona?.id,
          nivel: tipo === 'ALUMNO' && !persona ? nivel : undefined,
          grupoId: r.grupoIds[0],
          puertaId: r.puertaIds[0],
          sentido: prueba.sentido,
          fecha: prueba.fecha,
          hora: prueba.hora,
          // Solo el borrador: se prueba la regla, no el conjunto.
          borrador: { ...r, nombre: r.nombre.trim() || 'Regla sin guardar' },
        }),
      );
    } catch (e) {
      setErrorServidor(mensajeDeError(e));
    } finally {
      setProbando(false);
    }
  };

  const tono = TONO[EFECTOS[r.efecto].tono];
  const soloAlumnos = r.tiposPersona.length === 1 && r.tiposPersona[0] === 'ALUMNO';

  return (
    <Dialog open={abierto} onClose={guardando ? undefined : onCerrar} fullWidth maxWidth="md" fullScreen={movil}>
      <DialogTitle sx={{ pr: 6 }}>
        {id ? 'Editar regla' : 'Nueva regla de acceso'}
        <IconButton aria-label="Cerrar" onClick={onCerrar} sx={{ position: 'absolute', right: 12, top: 12 }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={3}>
          <TextField
            label="Nombre"
            value={r.nombre}
            onChange={(e) => set('nombre', e.target.value)}
            error={!!err('nombre')}
            helperText={err('nombre') ?? 'Es lo que leerá la caseta en cada alerta. Ej. «Salida en horario de clase».'}
            inputProps={{ maxLength: 80 }}
            autoFocus={!id}
            required
          />

          {/* 1. Qué hace */}
          <Bloque numero={1} titulo="¿Qué hace?">
            <Box
              role="radiogroup"
              aria-label="Efecto de la regla"
              sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: '1fr 1fr 1fr' } }}
            >
              {ORDEN_EFECTOS.map((e) => {
                const info = EFECTOS[e];
                const t = TONO[info.tono];
                const sel = r.efecto === e;
                return (
                  <Box
                    key={e}
                    component="button"
                    type="button"
                    role="radio"
                    aria-checked={sel}
                    onClick={() => cambiarEfecto(e)}
                    sx={{
                      textAlign: 'left',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'flex-start',
                      cursor: 'pointer',
                      font: 'inherit',
                      color: 'inherit',
                      p: 1.5,
                      borderRadius: 'var(--ae-radio-md)',
                      border: '2px solid',
                      borderColor: sel ? t.color : 'var(--ae-borde)',
                      bgcolor: sel ? t.fondo : 'var(--ae-superficie)',
                      transition: 'border-color .15s, background-color .15s',
                      '&:hover': { borderColor: t.color },
                      '&:focus-visible': { outline: '3px solid var(--ae-primario)', outlineOffset: 2 },
                    }}
                  >
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
                      <IconoEfecto efecto={e} sx={{ color: t.color }} />
                      <Typography sx={{ fontWeight: 700, fontSize: 'var(--ae-texto-sm)' }}>{info.titulo}</Typography>
                    </Stack>
                    <Typography sx={{ fontSize: 'var(--ae-texto-xs)', color: 'var(--ae-texto-suave)' }}>
                      {info.corto}
                    </Typography>
                  </Box>
                );
              })}
            </Box>
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)', display: 'block', mt: 1 }}>
              Úsala para: {EFECTOS[r.efecto].cuando}
            </Typography>

            {r.efecto === 'TOLERANCIA_ENTRADA' && (
              <TextField
                sx={{ mt: 2, maxWidth: 240 }}
                label="Minutos de tolerancia"
                type="number"
                value={r.toleranciaMin ?? ''}
                onChange={(e) => set('toleranciaMin', e.target.value === '' ? null : Number(e.target.value))}
                error={!!err('toleranciaMin')}
                helperText={err('toleranciaMin') ?? 'Después de la hora límite de su nivel.'}
                inputProps={{ min: 1, max: 240 }}
                InputProps={{ endAdornment: <InputAdornment position="end">min</InputAdornment> }}
              />
            )}
            {(r.efecto === 'ALERTA_SALIDA' || r.efecto === 'ALERTA_PASO') && (
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mt: 2 }}>
                <TextField
                  select
                  label="Severidad"
                  value={r.severidad}
                  onChange={(e) => set('severidad', e.target.value as CamposRegla['severidad'])}
                  sx={{ minWidth: 200 }}
                >
                  {(['URGENTE', 'ATENCION', 'INFO'] as const).map((s) => (
                    <MenuItem key={s} value={s}>
                      {SEVERIDADES[s].titulo} — {SEVERIDADES[s].corto}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  fullWidth
                  label="Mensaje de la alerta (opcional)"
                  value={r.mensaje ?? ''}
                  onChange={(e) => set('mensaje', e.target.value || null)}
                  error={!!err('mensaje')}
                  helperText={err('mensaje') ?? 'Si lo dejas vacío, se arma con la hora y el nombre de la regla.'}
                  inputProps={{ maxLength: 240 }}
                />
              </Stack>
            )}
            {r.efecto === 'ALERTA_SALIDA' && (
              <Alert severity="info" variant="outlined" sx={{ mt: 2 }}>
                La alerta no detiene a nadie: la salida queda libre siempre. Avisa a caseta y dirección para que un
                adulto mire.
              </Alert>
            )}
          </Bloque>

          {/* 2. A quién */}
          <Bloque numero={2} titulo="¿A quién?">
            <Stack spacing={2}>
              <Selector
                etiqueta="Tipo de persona"
                vacio="Todos"
                opciones={TIPOS}
                valor={r.tiposPersona}
                onCambio={(v) => set('tiposPersona', v as TipoPersonaRegla[])}
              />
              {(r.tiposPersona.length === 0 || r.tiposPersona.includes('ALUMNO')) && (
                <>
                  <Selector
                    etiqueta="Nivel"
                    vacio="Todos los niveles"
                    opciones={NIVELES}
                    valor={r.niveles}
                    onCambio={(v) => set('niveles', v as NivelRegla[])}
                  />
                  <Autocomplete
                    multiple
                    options={catalogos.grupos.map((g) => g.id)}
                    getOptionLabel={(id) => catalogos.nombres.grupos[id] ?? 'Grupo'}
                    value={r.grupoIds}
                    onChange={(_, v) => set('grupoIds', v)}
                    noOptionsText="No hay grupos con alumnos activos."
                    renderInput={(p) => (
                      <TextField {...p} label="Grupos" placeholder={r.grupoIds.length ? '' : 'Todos los grupos'} />
                    )}
                  />
                </>
              )}
              <Autocomplete
                multiple
                options={catalogos.personas.map((p) => p.id)}
                getOptionLabel={(id) => {
                  const p = catalogos.personas.find((x) => x.id === id);
                  return p ? `${p.nombre}${p.grupo ? ` · ${p.grupo}` : ''}` : 'Persona';
                }}
                value={r.personaIds}
                onChange={(_, v) => set('personaIds', v)}
                filterSelectedOptions
                noOptionsText="Sin coincidencias en la matrícula."
                renderInput={(p) => (
                  <TextField
                    {...p}
                    label="Alumnos concretos (permisos individuales)"
                    placeholder={r.personaIds.length ? '' : 'Escribe un nombre…'}
                    error={!!err('personaIds')}
                    helperText={
                      err('personaIds') ??
                      (r.personaIds.length
                        ? 'La regla aplica solo a estas personas.'
                        : 'Déjalo vacío para que aplique a todos los de arriba.')
                    }
                  />
                )}
              />
            </Stack>
          </Bloque>

          {/* 3. Por dónde */}
          <Bloque numero={3} titulo="¿Por dónde?">
            <Stack spacing={2}>
              <ToggleButtonGroup
                exclusive
                size="small"
                value={r.sentido}
                onChange={(_, v) => v && set('sentido', v)}
                aria-label="Sentido del paso"
              >
                <ToggleButton value="ENTRADA" disabled={r.efecto === 'ALERTA_SALIDA' || r.efecto === 'AUTORIZAR_SALIDA'}>
                  Entradas
                </ToggleButton>
                <ToggleButton value="SALIDA" disabled={r.efecto === 'TOLERANCIA_ENTRADA' || r.efecto === 'EXIMIR_RETARDO'}>
                  Salidas
                </ToggleButton>
                <ToggleButton
                  value="CUALQUIERA"
                  disabled={['TOLERANCIA_ENTRADA', 'EXIMIR_RETARDO', 'ALERTA_SALIDA', 'AUTORIZAR_SALIDA'].includes(r.efecto)}
                >
                  Ambas
                </ToggleButton>
              </ToggleButtonGroup>
              <Autocomplete
                multiple
                options={catalogos.puertas.map((p) => p.id)}
                getOptionLabel={(id) => {
                  const p = catalogos.puertas.find((x) => x.id === id);
                  return p ? `${p.nombre} · ${p.sitio}` : 'Puerta';
                }}
                value={r.puertaIds}
                onChange={(_, v) => set('puertaIds', v)}
                noOptionsText="No hay puertas sincronizadas todavía."
                renderInput={(p) => (
                  <TextField {...p} label="Puertas" placeholder={r.puertaIds.length ? '' : 'Cualquier puerta'} />
                )}
              />
            </Stack>
          </Bloque>

          {/* 4. Cuándo */}
          <Bloque numero={4} titulo="¿Cuándo?">
            <Stack spacing={2}>
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.75 }}>
                  Días
                </Typography>
                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                  {[1, 2, 3, 4, 5, 6, 7].map((d) => {
                    const on = r.diasSemana.includes(d);
                    return (
                      <Chip
                        key={d}
                        label={DIAS_CORTOS[d]}
                        color={on ? 'primary' : 'default'}
                        variant={on ? 'filled' : 'outlined'}
                        onClick={() =>
                          set('diasSemana', on ? r.diasSemana.filter((x) => x !== d) : [...r.diasSemana, d].sort())
                        }
                        aria-pressed={on}
                        sx={{ minWidth: 48, fontWeight: 600 }}
                      />
                    );
                  })}
                  <Button size="small" onClick={() => set('diasSemana', [1, 2, 3, 4, 5])}>
                    Lun a vie
                  </Button>
                  <Button size="small" onClick={() => set('diasSemana', [])}>
                    Todos
                  </Button>
                </Stack>
              </Box>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  label="Desde"
                  type="time"
                  value={r.horaDesde ?? ''}
                  onChange={(e) => set('horaDesde', e.target.value || null)}
                  InputLabelProps={{ shrink: true }}
                  helperText="Vacío = desde las 00:00"
                />
                <TextField
                  label="Hasta"
                  type="time"
                  value={r.horaHasta ?? ''}
                  onChange={(e) => set('horaHasta', e.target.value || null)}
                  InputLabelProps={{ shrink: true }}
                  helperText={
                    r.horaDesde && r.horaHasta && r.horaDesde > r.horaHasta
                      ? 'Cruza la medianoche.'
                      : 'Vacío = hasta las 23:59'
                  }
                />
                <TextField
                  select
                  label="Calendario"
                  value={r.calendario}
                  onChange={(e) => set('calendario', e.target.value as CamposRegla['calendario'])}
                  sx={{ minWidth: 220 }}
                >
                  <MenuItem value="SIEMPRE">Cualquier día</MenuItem>
                  <MenuItem value="SOLO_LABORABLES">Solo días de clase</MenuItem>
                  <MenuItem value="SOLO_NO_LABORABLES">Solo días sin clases</MenuItem>
                </TextField>
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  label="Vigente desde"
                  type="date"
                  value={r.vigenteDesde ?? ''}
                  onChange={(e) => set('vigenteDesde', e.target.value || null)}
                  InputLabelProps={{ shrink: true }}
                  helperText="Opcional"
                />
                <TextField
                  label="Vigente hasta"
                  type="date"
                  value={r.vigenteHasta ?? ''}
                  onChange={(e) => set('vigenteHasta', e.target.value || null)}
                  InputLabelProps={{ shrink: true }}
                  error={!!err('vigenteHasta')}
                  helperText={err('vigenteHasta') ?? 'Inclusive. Pon fin a los permisos temporales.'}
                />
                <TextField
                  label="Prioridad"
                  type="number"
                  value={r.prioridad}
                  onChange={(e) => set('prioridad', Math.max(-100, Math.min(100, Number(e.target.value) || 0)))}
                  helperText="Mayor primero en la traza."
                  sx={{ maxWidth: 160 }}
                />
              </Stack>
            </Stack>
          </Bloque>

          <FormControlLabel
            control={<Switch checked={r.activa} onChange={(e) => set('activa', e.target.checked)} />}
            label={r.activa ? 'Prendida: rige desde que la guardes' : 'Apagada: se guarda, pero no rige'}
          />

          <Divider />

          {/* Vista previa + prueba */}
          <Box sx={{ p: 2, borderRadius: 'var(--ae-radio-md)', bgcolor: tono.fondo, border: `1px solid ${tono.color}` }}>
            <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
              Así se lee
            </Typography>
            <Typography sx={{ fontWeight: 600 }}>{fraseDeRegla(r, catalogos.nombres)}</Typography>
            {!soloAlumnos && r.efecto === 'SILENCIAR_AVISO_TUTOR' && (
              <Typography variant="caption" sx={{ display: 'block', mt: 0.5, color: 'var(--ae-texto-suave)' }}>
                Solo los alumnos tienen familia a quien avisar; para docentes y personal no cambia nada.
              </Typography>
            )}
          </Box>

          <Box>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
              <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                Probar con un paso:
              </Typography>
              <ToggleButtonGroup
                exclusive
                size="small"
                value={prueba.sentido}
                onChange={(_, v) => v && (setPrueba((p) => ({ ...p, sentido: v })), setResultado(null))}
              >
                <ToggleButton value="ENTRADA">Entrada</ToggleButton>
                <ToggleButton value="SALIDA">Salida</ToggleButton>
              </ToggleButtonGroup>
              <TextField
                size="small"
                type="date"
                value={prueba.fecha}
                onChange={(e) => (setPrueba((p) => ({ ...p, fecha: e.target.value })), setResultado(null))}
                inputProps={{ 'aria-label': 'Fecha del paso de prueba' }}
              />
              <TextField
                size="small"
                type="time"
                value={prueba.hora}
                onChange={(e) => (setPrueba((p) => ({ ...p, hora: e.target.value })), setResultado(null))}
                inputProps={{ 'aria-label': 'Hora del paso de prueba' }}
              />
              <Button
                variant="outlined"
                startIcon={<ScienceIcon />}
                onClick={probar}
                disabled={probando || !prueba.hora || !prueba.fecha}
              >
                {probando ? 'Probando…' : 'Probar'}
              </Button>
            </Stack>
            {resultado && (
              <Box sx={{ mt: 2 }}>
                <ResultadoDictamen resultado={resultado} compacto />
              </Box>
            )}
          </Box>

          {errorServidor && <Alert severity="error">{errorServidor}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        {tocado && hayProblemas && (
          <Typography variant="caption" sx={{ color: 'var(--ae-peligro)', mr: 'auto' }}>
            Revisa los campos marcados.
          </Typography>
        )}
        <Button onClick={onCerrar} disabled={guardando}>
          Cancelar
        </Button>
        <Button variant="contained" onClick={guardar} disabled={guardando}>
          {guardando ? 'Guardando…' : id ? 'Guardar cambios' : 'Crear regla'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function Bloque({ numero, titulo, children }: { numero: number; titulo: string; children: React.ReactNode }) {
  return (
    <Box component="fieldset" sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}>
      <Stack direction="row" spacing={1} alignItems="center" component="legend" sx={{ mb: 1.5, p: 0 }}>
        <Box
          aria-hidden
          sx={{
            width: 24,
            height: 24,
            borderRadius: 'var(--ae-radio-pill)',
            bgcolor: 'var(--ae-primario)',
            color: 'var(--ae-primario-contraste)',
            display: 'grid',
            placeItems: 'center',
            fontSize: 'var(--ae-texto-xs)',
            fontWeight: 700,
          }}
        >
          {numero}
        </Box>
        <Typography variant="subtitle1" component="span" sx={{ fontWeight: 700 }}>
          {titulo}
        </Typography>
      </Stack>
      {children}
    </Box>
  );
}

function Selector<T extends string>({
  etiqueta,
  vacio,
  opciones,
  valor,
  onCambio,
}: {
  etiqueta: string;
  vacio: string;
  opciones: Array<{ v: T; t: string }>;
  valor: T[];
  onCambio: (v: T[]) => void;
}) {
  return (
    <Box>
      <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.75 }}>
        {etiqueta}
      </Typography>
      <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
        <Chip
          label={vacio}
          color={valor.length === 0 ? 'primary' : 'default'}
          variant={valor.length === 0 ? 'filled' : 'outlined'}
          onClick={() => onCambio([])}
          aria-pressed={valor.length === 0}
        />
        {opciones.map((o) => {
          const on = valor.includes(o.v);
          return (
            <Chip
              key={o.v}
              label={o.t}
              color={on ? 'primary' : 'default'}
              variant={on ? 'filled' : 'outlined'}
              onClick={() => onCambio(on ? valor.filter((x) => x !== o.v) : [...valor, o.v])}
              aria-pressed={on}
            />
          );
        })}
      </Stack>
    </Box>
  );
}
