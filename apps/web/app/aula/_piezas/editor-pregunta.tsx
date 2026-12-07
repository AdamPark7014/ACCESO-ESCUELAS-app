'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import ArrowUpIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownIcon from '@mui/icons-material/ArrowDownward';

import { useAviso } from '../../../components/ui';
import type {
  DificultadPregunta,
  PreguntaDelDocente,
  PreguntaNueva,
  TipoPreguntaCuestionario,
} from '../../../lib/api';

/**
 * Editor de una pregunta, el mismo para el cuestionario de una tarea y para
 * un banco de preguntas. El servidor vuelve a validar todo
 * (`validarPregunta`); aquí solo se evita ofrecer «Agregar» con algo que va a
 * rebotar.
 */

export const TIPOS_PREGUNTA: Array<{ valor: TipoPreguntaCuestionario; etiqueta: string }> = [
  { valor: 'OPCION_MULTIPLE', etiqueta: 'Opción múltiple' },
  { valor: 'VERDADERO_FALSO', etiqueta: 'Verdadero o falso' },
  { valor: 'RESPUESTA_CORTA', etiqueta: 'Respuesta corta' },
  { valor: 'NUMERICA', etiqueta: 'Numérica con margen' },
  { valor: 'RELACIONAR', etiqueta: 'Relacionar columnas' },
  { valor: 'ORDENAR', etiqueta: 'Ordenar' },
  { valor: 'COMPLETAR', etiqueta: 'Completar espacios' },
];
export const DIFICULTADES: Array<{ valor: DificultadPregunta; etiqueta: string }> = [
  { valor: 'FACIL', etiqueta: 'Fácil' },
  { valor: 'MEDIA', etiqueta: 'Media' },
  { valor: 'DIFICIL', etiqueta: 'Difícil' },
];
export const tipoLegible = (t: string) => TIPOS_PREGUNTA.find((x) => x.valor === t)?.etiqueta ?? t;

const ESPACIO = /_{3,}/g;
const contarEspacios = (t: string) => (t.match(ESPACIO) ?? []).length;

/** La respuesta correcta en palabras, para la lista del maestro. */
export function respuestaLegible(p: Pick<PreguntaDelDocente, 'tipo' | 'opciones' | 'correcta'>): string {
  const c = p.correcta;
  const texto = (id: string) => (p.opciones ?? []).find((o) => o.id === id)?.texto ?? id;
  if (p.tipo === 'OPCION_MULTIPLE' && Array.isArray(c)) {
    return (p.opciones ?? [])
      .filter((o) => (c as string[]).includes(o.id))
      .map((o) => o.texto)
      .join(' · ');
  }
  if (p.tipo === 'VERDADERO_FALSO') return c === true ? 'Verdadero' : 'Falso';
  if (p.tipo === 'RESPUESTA_CORTA' && Array.isArray(c)) return (c as string[]).join(' · ');
  if (p.tipo === 'NUMERICA' && c && typeof c === 'object') {
    const n = c as { valor: number; tolerancia?: number };
    return n.tolerancia ? `${n.valor} ± ${n.tolerancia}` : String(n.valor);
  }
  if (p.tipo === 'RELACIONAR' && c && typeof c === 'object' && !Array.isArray(c)) {
    return Object.entries(c as Record<string, string>)
      .map(([i, d]) => `${texto(i)} → ${texto(d)}`)
      .join(' · ');
  }
  if (p.tipo === 'ORDENAR' && Array.isArray(c)) return (c as string[]).map(texto).join(' → ');
  if (p.tipo === 'COMPLETAR' && Array.isArray(c)) {
    return (c as unknown[]).map((l, i) => `${i + 1}: ${(Array.isArray(l) ? l : [l]).join(' / ')}`).join(' · ');
  }
  return '';
}

type Renglon = { id: string; texto: string };

function ListaEditable({
  etiqueta,
  items,
  setItems,
  min,
  max,
  prefijo,
  ordenable = false,
}: {
  etiqueta: string;
  items: Renglon[];
  setItems: React.Dispatch<React.SetStateAction<Renglon[]>>;
  min: number;
  max: number;
  prefijo: string;
  ordenable?: boolean;
}) {
  const nuevoId = () => {
    for (let i = 1; i < 100; i++) if (!items.some((x) => x.id === `${prefijo}${i}`)) return `${prefijo}${i}`;
    return `${prefijo}${Date.now()}`;
  };
  const mover = (i: number, d: -1 | 1) =>
    setItems((xs) => {
      const r = [...xs];
      [r[i], r[i + d]] = [r[i + d], r[i]];
      return r;
    });
  return (
    <Stack spacing={1}>
      {items.map((o, i) => (
        <Stack key={o.id} direction="row" spacing={1} alignItems="center">
          <Typography variant="body2" className="ae-cifras" sx={{ width: 20, color: 'var(--ae-texto-suave)' }}>
            {i + 1}.
          </Typography>
          <TextField
            size="small"
            fullWidth
            placeholder={`${etiqueta} ${i + 1}`}
            value={o.texto}
            onChange={(e) => setItems((xs) => xs.map((x) => (x.id === o.id ? { ...x, texto: e.target.value } : x)))}
            inputProps={{ maxLength: 500, 'aria-label': `${etiqueta} ${i + 1}` }}
          />
          {ordenable && (
            <>
              <IconButton aria-label={`Subir ${etiqueta.toLowerCase()} ${i + 1}`} disabled={i === 0} onClick={() => mover(i, -1)}>
                <ArrowUpIcon fontSize="small" />
              </IconButton>
              <IconButton
                aria-label={`Bajar ${etiqueta.toLowerCase()} ${i + 1}`}
                disabled={i === items.length - 1}
                onClick={() => mover(i, 1)}
              >
                <ArrowDownIcon fontSize="small" />
              </IconButton>
            </>
          )}
          <IconButton
            aria-label={`Quitar ${etiqueta.toLowerCase()} ${i + 1}`}
            disabled={items.length <= min}
            onClick={() => setItems((xs) => xs.filter((x) => x.id !== o.id))}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </Stack>
      ))}
      <Box>
        <Button
          size="small"
          startIcon={<AddIcon />}
          disabled={items.length >= max}
          onClick={() => setItems((xs) => [...xs, { id: nuevoId(), texto: '' }])}
        >
          Agregar
        </Button>
      </Box>
    </Stack>
  );
}

export function EditorPregunta({
  conBanco = false,
  alCancelar,
  alEnviar,
}: {
  /** En un banco se pide además tema y dificultad. */
  conBanco?: boolean;
  alCancelar: () => void;
  alEnviar: (p: PreguntaNueva & { tema?: string | null; dificultad?: DificultadPregunta }) => Promise<void>;
}) {
  const aviso = useAviso();
  const [tipo, setTipo] = React.useState<TipoPreguntaCuestionario>('OPCION_MULTIPLE');
  const [enunciado, setEnunciado] = React.useState('');
  const [puntos, setPuntos] = React.useState('1');
  const [opciones, setOpciones] = React.useState<Renglon[]>([
    { id: 'a', texto: '' },
    { id: 'b', texto: '' },
  ]);
  const [correctas, setCorrectas] = React.useState<string[]>([]);
  const [vf, setVf] = React.useState<'true' | 'false' | ''>('');
  const [aceptadas, setAceptadas] = React.useState('');
  const [valor, setValor] = React.useState('');
  const [tolerancia, setTolerancia] = React.useState('0');
  // Relacionar: cada renglón es una pareja; la columna derecha puede traer distractores.
  const [parejas, setParejas] = React.useState<Array<{ izq: string; der: string }>>([
    { izq: '', der: '' },
    { izq: '', der: '' },
  ]);
  const [distractores, setDistractores] = React.useState('');
  const [pasos, setPasos] = React.useState<Renglon[]>([
    { id: 'p1', texto: '' },
    { id: 'p2', texto: '' },
    { id: 'p3', texto: '' },
  ]);
  const [espacios, setEspacios] = React.useState<string[]>([]);
  const [tema, setTema] = React.useState('');
  const [dificultad, setDificultad] = React.useState<DificultadPregunta>('MEDIA');
  const [guardando, setGuardando] = React.useState(false);

  const puntosNum = Number(puntos.replace(',', '.'));
  const puntosMal = !(puntosNum > 0 && puntosNum <= 100);
  const numero = (t: string) => Number(t.trim().replace(',', '.'));
  const lineas = (t: string) =>
    t
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean);
  const nEspacios = contarEspacios(enunciado);
  // Un renglón de respuestas por espacio: se ajusta solo al escribir ___ en el enunciado.
  React.useEffect(() => {
    setEspacios((xs) => Array.from({ length: Math.min(nEspacios, 10) }, (_, i) => xs[i] ?? ''));
  }, [nEspacios]);

  const completa =
    enunciado.trim() !== '' &&
    !puntosMal &&
    (tipo === 'OPCION_MULTIPLE'
      ? opciones.length >= 2 && opciones.every((o) => o.texto.trim()) && correctas.length > 0
      : tipo === 'VERDADERO_FALSO'
        ? vf !== ''
        : tipo === 'RESPUESTA_CORTA'
          ? lineas(aceptadas).length > 0
          : tipo === 'NUMERICA'
            ? valor.trim() !== '' && Number.isFinite(numero(valor)) && numero(tolerancia || '0') >= 0
            : tipo === 'RELACIONAR'
              ? parejas.length >= 2 && parejas.every((p) => p.izq.trim() && p.der.trim())
              : tipo === 'ORDENAR'
                ? pasos.length >= 3 && pasos.every((p) => p.texto.trim())
                : nEspacios >= 1 && nEspacios <= 10 && espacios.every((e) => lineas(e.replace(/\//g, '\n')).length > 0));

  function siguienteId(): string {
    for (let i = 0; i < 26; i++) {
      const id = String.fromCharCode(97 + i);
      if (!opciones.some((o) => o.id === id)) return id;
    }
    return `o${opciones.length}`;
  }

  function armar(): PreguntaNueva {
    const base = { tipo, enunciado: enunciado.trim(), puntos: puntosNum };
    switch (tipo) {
      case 'OPCION_MULTIPLE':
        return { ...base, opciones: opciones.map((o) => ({ id: o.id, texto: o.texto.trim() })), correcta: correctas };
      case 'VERDADERO_FALSO':
        return { ...base, correcta: vf === 'true' };
      case 'RESPUESTA_CORTA':
        return { ...base, correcta: lineas(aceptadas) };
      case 'NUMERICA':
        return { ...base, correcta: { valor: numero(valor), tolerancia: numero(tolerancia || '0') } };
      case 'RELACIONAR': {
        const izq = parejas.map((p, i) => ({ id: `i${i + 1}`, texto: p.izq.trim(), lado: 'izq' as const }));
        const der = [
          ...parejas.map((p, i) => ({ id: `d${i + 1}`, texto: p.der.trim(), lado: 'der' as const })),
          ...lineas(distractores)
            .slice(0, 12 - parejas.length)
            .map((t, i) => ({ id: `x${i + 1}`, texto: t, lado: 'der' as const })),
        ];
        return {
          ...base,
          opciones: [...izq, ...der],
          correcta: Object.fromEntries(parejas.map((_, i) => [`i${i + 1}`, `d${i + 1}`])),
        };
      }
      case 'ORDENAR':
        return {
          ...base,
          opciones: pasos.map((p) => ({ id: p.id, texto: p.texto.trim() })),
          correcta: pasos.map((p) => p.id),
        };
      case 'COMPLETAR':
        return { ...base, correcta: espacios.map((e) => lineas(e.replace(/\//g, '\n'))) };
    }
  }

  async function guardar() {
    setGuardando(true);
    try {
      await alEnviar({
        ...armar(),
        ...(conBanco ? { tema: tema.trim() || null, dificultad } : {}),
      });
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  const ayuda = (t: string) => (
    <Typography variant="caption" component="p" sx={{ mb: 0.5, color: 'var(--ae-texto-suave)' }}>
      {t}
    </Typography>
  );

  return (
    <Paper variant="outlined" sx={{ p: 2, mt: 1.5 }}>
      <Stack spacing={2}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          <TextField
            select
            size="small"
            label="Tipo"
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoPreguntaCuestionario)}
            sx={{ width: { xs: '100%', sm: 220 } }}
          >
            {TIPOS_PREGUNTA.map((t) => (
              <MenuItem key={t.valor} value={t.valor}>
                {t.etiqueta}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            size="small"
            label="Puntos"
            value={puntos}
            onChange={(e) => setPuntos(e.target.value)}
            inputProps={{ inputMode: 'decimal' }}
            error={puntos.trim() !== '' && puntosMal}
            helperText={puntos.trim() !== '' && puntosMal ? 'De 1 a 100' : ' '}
            sx={{ width: { xs: '100%', sm: 120 } }}
          />
          {conBanco && (
            <>
              <TextField
                select
                size="small"
                label="Dificultad"
                value={dificultad}
                onChange={(e) => setDificultad(e.target.value as DificultadPregunta)}
                sx={{ width: { xs: '100%', sm: 140 } }}
              >
                {DIFICULTADES.map((d) => (
                  <MenuItem key={d.valor} value={d.valor}>
                    {d.etiqueta}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                size="small"
                label="Tema (opcional)"
                value={tema}
                onChange={(e) => setTema(e.target.value)}
                inputProps={{ maxLength: 80 }}
                sx={{ flex: 1 }}
              />
            </>
          )}
        </Stack>
        <TextField
          size="small"
          label="Pregunta"
          multiline
          minRows={2}
          value={enunciado}
          onChange={(e) => setEnunciado(e.target.value)}
          inputProps={{ maxLength: 2000 }}
          helperText={tipo === 'COMPLETAR' ? 'Marca cada espacio con tres guiones bajos: «El agua hierve a ___ °C».' : ' '}
          autoFocus
        />

        {tipo === 'OPCION_MULTIPLE' && (
          <Box>
            {ayuda('Marca la correcta. Si marcas varias, el alumno tiene que elegirlas todas.')}
            <Stack spacing={1}>
              {opciones.map((o, i) => (
                <Stack key={o.id} direction="row" spacing={1} alignItems="center">
                  <Checkbox
                    checked={correctas.includes(o.id)}
                    onChange={(e) =>
                      setCorrectas((c) => (e.target.checked ? [...c, o.id] : c.filter((x) => x !== o.id)))
                    }
                    inputProps={{ 'aria-label': `Opción ${i + 1} es correcta` }}
                  />
                  <TextField
                    size="small"
                    fullWidth
                    placeholder={`Opción ${i + 1}`}
                    value={o.texto}
                    onChange={(e) =>
                      setOpciones((xs) => xs.map((x) => (x.id === o.id ? { ...x, texto: e.target.value } : x)))
                    }
                    inputProps={{ maxLength: 500, 'aria-label': `Texto de la opción ${i + 1}` }}
                  />
                  <IconButton
                    aria-label={`Quitar la opción ${i + 1}`}
                    disabled={opciones.length <= 2}
                    onClick={() => {
                      setOpciones((xs) => xs.filter((x) => x.id !== o.id));
                      setCorrectas((c) => c.filter((x) => x !== o.id));
                    }}
                  >
                    <CloseIcon fontSize="small" />
                  </IconButton>
                </Stack>
              ))}
            </Stack>
            <Button
              size="small"
              startIcon={<AddIcon />}
              disabled={opciones.length >= 8}
              onClick={() => setOpciones((xs) => [...xs, { id: siguienteId(), texto: '' }])}
              sx={{ mt: 0.5 }}
            >
              Otra opción
            </Button>
          </Box>
        )}

        {tipo === 'VERDADERO_FALSO' && (
          <RadioGroup row value={vf} onChange={(e) => setVf(e.target.value as 'true' | 'false')}>
            <FormControlLabel value="true" control={<Radio />} label="Es verdadero" />
            <FormControlLabel value="false" control={<Radio />} label="Es falso" />
          </RadioGroup>
        )}

        {tipo === 'RESPUESTA_CORTA' && (
          <TextField
            size="small"
            label="Respuestas aceptadas"
            multiline
            minRows={2}
            value={aceptadas}
            onChange={(e) => setAceptadas(e.target.value)}
            helperText="Una por renglón. No importan mayúsculas ni acentos."
          />
        )}

        {tipo === 'NUMERICA' && (
          <Stack direction="row" spacing={2}>
            <TextField
              size="small"
              label="Valor correcto"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              inputProps={{ inputMode: 'decimal' }}
              sx={{ flex: 1 }}
            />
            <TextField
              size="small"
              label="Margen (±)"
              value={tolerancia}
              onChange={(e) => setTolerancia(e.target.value)}
              inputProps={{ inputMode: 'decimal' }}
              sx={{ flex: 1 }}
            />
          </Stack>
        )}

        {tipo === 'RELACIONAR' && (
          <Box>
            {ayuda('Escribe cada pareja como debe quedar. Al alumno le llega la columna derecha revuelta. Cada pareja bien vale su parte.')}
            <Stack spacing={1}>
              {parejas.map((p, i) => (
                <Stack key={i} direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
                  <TextField
                    size="small"
                    fullWidth
                    placeholder={`Izquierda ${i + 1}`}
                    value={p.izq}
                    onChange={(e) => setParejas((xs) => xs.map((x, j) => (j === i ? { ...x, izq: e.target.value } : x)))}
                    inputProps={{ maxLength: 500, 'aria-label': `Izquierda ${i + 1}` }}
                  />
                  <Typography aria-hidden sx={{ color: 'var(--ae-texto-suave)', display: { xs: 'none', sm: 'block' } }}>
                    →
                  </Typography>
                  <TextField
                    size="small"
                    fullWidth
                    placeholder={`Su pareja ${i + 1}`}
                    value={p.der}
                    onChange={(e) => setParejas((xs) => xs.map((x, j) => (j === i ? { ...x, der: e.target.value } : x)))}
                    inputProps={{ maxLength: 500, 'aria-label': `Pareja de la izquierda ${i + 1}` }}
                  />
                  <IconButton
                    aria-label={`Quitar la pareja ${i + 1}`}
                    disabled={parejas.length <= 2}
                    onClick={() => setParejas((xs) => xs.filter((_, j) => j !== i))}
                  >
                    <CloseIcon fontSize="small" />
                  </IconButton>
                </Stack>
              ))}
            </Stack>
            <Button
              size="small"
              startIcon={<AddIcon />}
              disabled={parejas.length >= 10}
              onClick={() => setParejas((xs) => [...xs, { izq: '', der: '' }])}
              sx={{ mt: 0.5 }}
            >
              Otra pareja
            </Button>
            <TextField
              size="small"
              fullWidth
              label="Opciones de más en la derecha (opcional)"
              multiline
              minRows={1}
              value={distractores}
              onChange={(e) => setDistractores(e.target.value)}
              helperText="Una por renglón. Sobran y no son pareja de nada: así no se resuelve por descarte."
              sx={{ mt: 1.5 }}
            />
          </Box>
        )}

        {tipo === 'ORDENAR' && (
          <Box>
            {ayuda('Escríbelos en el orden correcto. Al alumno le llegan revueltos. Cada posición bien vale su parte.')}
            <ListaEditable etiqueta="Paso" items={pasos} setItems={setPasos} min={3} max={10} prefijo="p" ordenable />
          </Box>
        )}

        {tipo === 'COMPLETAR' && (
          <Box>
            {nEspacios === 0
              ? ayuda('Escribe ___ en la pregunta donde va cada respuesta.')
              : ayuda('Por cada espacio, las respuestas que valen, separadas con «/». No importan mayúsculas ni acentos.')}
            <Stack spacing={1}>
              {espacios.map((e, i) => (
                <TextField
                  key={i}
                  size="small"
                  label={`Espacio ${i + 1}`}
                  value={e}
                  onChange={(ev) => setEspacios((xs) => xs.map((x, j) => (j === i ? ev.target.value : x)))}
                  placeholder="100 / cien"
                  inputProps={{ maxLength: 500 }}
                />
              ))}
            </Stack>
            {nEspacios > 10 && ayuda('Hasta 10 espacios por pregunta.')}
          </Box>
        )}

        <Stack direction="row" spacing={1} justifyContent="flex-end">
          <Button onClick={alCancelar} disabled={guardando}>
            Cancelar
          </Button>
          <Button variant="contained" disabled={!completa || guardando} onClick={() => void guardar()}>
            {guardando ? 'Guardando…' : 'Agregar'}
          </Button>
        </Stack>
      </Stack>
    </Paper>
  );
}
