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
import ArrowUpIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownIcon from '@mui/icons-material/ArrowDownward';

import type { PreguntaParaContestar, RespuestaCuestionario } from '../../../lib/api';

/** ¿Ya contestó algo en esta pregunta? (Para el avance y el aviso de vacías.) */
export function estaContestada(p: PreguntaParaContestar, v: RespuestaCuestionario | undefined): boolean {
  if (v === undefined || v === '') return false;
  if (Array.isArray(v)) {
    if (p.tipo === 'COMPLETAR') return v.some((x) => x.trim() !== '');
    return v.length > 0;
  }
  return true;
}

const ESPACIO = /_{3,}/;

/**
 * Cómo se contesta cada tipo de pregunta. Relacionar guarda «izq:der» por
 * renglón, ordenar guarda los ids en el orden elegido y completar guarda un
 * texto por espacio: así lo califica el servidor.
 */
export function CampoPregunta({
  p,
  n,
  valor,
  cambiar,
}: {
  p: PreguntaParaContestar;
  n: number;
  valor: RespuestaCuestionario | undefined;
  cambiar: (v: RespuestaCuestionario) => void;
}) {
  const titulo = (
    <Typography component="legend" variant="body2" fontWeight={600} sx={{ mb: 1 }}>
      {n + 1}. {p.tipo === 'COMPLETAR' ? 'Completa los espacios.' : p.enunciado}{' '}
      <Box component="span" sx={{ color: 'var(--ae-texto-suave)', fontWeight: 400 }}>
        ({p.puntos} {p.puntos === 1 ? 'punto' : 'puntos'})
      </Box>
    </Typography>
  );

  return (
    <Box component="fieldset" sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}>
      {titulo}
      {p.tipo === 'OPCION_MULTIPLE' && !p.variasCorrectas && (
        <RadioGroup value={(valor as string) ?? ''} onChange={(e) => cambiar(e.target.value)}>
          {p.opciones?.map((o) => <FormControlLabel key={o.id} value={o.id} control={<Radio />} label={o.texto} />)}
        </RadioGroup>
      )}
      {p.tipo === 'OPCION_MULTIPLE' && p.variasCorrectas && (
        <Stack>
          <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
            Puede haber más de una correcta.
          </Typography>
          {p.opciones?.map((o) => {
            const sel = (valor as string[] | undefined) ?? [];
            return (
              <FormControlLabel
                key={o.id}
                control={
                  <Checkbox
                    checked={sel.includes(o.id)}
                    onChange={(e) => cambiar(e.target.checked ? [...sel, o.id] : sel.filter((x) => x !== o.id))}
                  />
                }
                label={o.texto}
              />
            );
          })}
        </Stack>
      )}
      {p.tipo === 'VERDADERO_FALSO' && (
        <RadioGroup
          row
          value={valor === undefined ? '' : String(valor)}
          onChange={(e) => cambiar(e.target.value === 'true')}
        >
          <FormControlLabel value="true" control={<Radio />} label="Verdadero" />
          <FormControlLabel value="false" control={<Radio />} label="Falso" />
        </RadioGroup>
      )}
      {(p.tipo === 'RESPUESTA_CORTA' || p.tipo === 'NUMERICA') && (
        <TextField
          value={(valor as string) ?? ''}
          onChange={(e) => cambiar(e.target.value)}
          placeholder={p.tipo === 'NUMERICA' ? 'Escribe un número' : 'Tu respuesta'}
          inputProps={{
            maxLength: 500,
            inputMode: p.tipo === 'NUMERICA' ? 'decimal' : 'text',
            'aria-label': `Respuesta a la pregunta ${n + 1}`,
          }}
          sx={{ maxWidth: 420 }}
        />
      )}
      {p.tipo === 'RELACIONAR' && <Relacionar p={p} n={n} valor={valor} cambiar={cambiar} />}
      {p.tipo === 'ORDENAR' && <Ordenar p={p} valor={valor} cambiar={cambiar} />}
      {p.tipo === 'COMPLETAR' && <Completar p={p} n={n} valor={valor} cambiar={cambiar} />}
    </Box>
  );
}

function Relacionar({
  p,
  n,
  valor,
  cambiar,
}: {
  p: PreguntaParaContestar;
  n: number;
  valor: RespuestaCuestionario | undefined;
  cambiar: (v: RespuestaCuestionario) => void;
}) {
  const pares = new Map(
    (Array.isArray(valor) ? valor : []).map((x) => x.split(':') as [string, string]),
  );
  const poner = (izq: string, der: string) => {
    const m = new Map(pares);
    if (der) m.set(izq, der);
    else m.delete(izq);
    cambiar([...m].map(([i, d]) => `${i}:${d}`));
  };
  return (
    <Stack spacing={1}>
      <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
        Elige la pareja de cada uno. Cada pareja bien vale su parte.
      </Typography>
      {(p.izquierda ?? []).map((iz, i) => (
        <Stack key={iz.id} direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
          <Paper variant="outlined" sx={{ px: 1.5, py: 1, flex: 1, minWidth: 0 }}>
            <Typography variant="body2">{iz.texto}</Typography>
          </Paper>
          <TextField
            select
            size="small"
            value={pares.get(iz.id) ?? ''}
            onChange={(e) => poner(iz.id, e.target.value)}
            sx={{ flex: 1, minWidth: 0 }}
            inputProps={{ 'aria-label': `Pareja de «${iz.texto}» (pregunta ${n + 1}, renglón ${i + 1})` }}
          >
            <MenuItem value="">
              <em>Sin elegir</em>
            </MenuItem>
            {(p.derecha ?? []).map((d) => (
              <MenuItem key={d.id} value={d.id}>
                {d.texto}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      ))}
    </Stack>
  );
}

function Ordenar({
  p,
  valor,
  cambiar,
}: {
  p: PreguntaParaContestar;
  valor: RespuestaCuestionario | undefined;
  cambiar: (v: RespuestaCuestionario) => void;
}) {
  const base = (p.opciones ?? []).map((o) => o.id);
  const orden = Array.isArray(valor) && valor.length === base.length ? valor : base;
  const texto = (id: string) => p.opciones?.find((o) => o.id === id)?.texto ?? id;
  const mover = (i: number, d: -1 | 1) => {
    const r = [...orden];
    [r[i], r[i + d]] = [r[i + d], r[i]];
    cambiar(r);
  };
  return (
    <Stack spacing={1}>
      <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
        Ponlos en orden con las flechas. Cada posición bien vale su parte.
      </Typography>
      <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 0.75 }}>
        {orden.map((id, i) => (
          <li key={id}>
            <Paper variant="outlined" sx={{ display: 'flex', alignItems: 'center', pl: 1.5 }}>
              <Typography variant="body2" className="ae-cifras" sx={{ width: 24, color: 'var(--ae-texto-suave)' }}>
                {i + 1}.
              </Typography>
              <Typography variant="body2" sx={{ flex: 1, py: 1 }}>
                {texto(id)}
              </Typography>
              <IconButton aria-label={`Subir «${texto(id)}»`} disabled={i === 0} onClick={() => mover(i, -1)}>
                <ArrowUpIcon fontSize="small" />
              </IconButton>
              <IconButton aria-label={`Bajar «${texto(id)}»`} disabled={i === orden.length - 1} onClick={() => mover(i, 1)}>
                <ArrowDownIcon fontSize="small" />
              </IconButton>
            </Paper>
          </li>
        ))}
      </Box>
      {!Array.isArray(valor) && (
        <Box>
          <Button size="small" onClick={() => cambiar(orden)}>
            Así está bien
          </Button>
        </Box>
      )}
    </Stack>
  );
}

function Completar({
  p,
  n,
  valor,
  cambiar,
}: {
  p: PreguntaParaContestar;
  n: number;
  valor: RespuestaCuestionario | undefined;
  cambiar: (v: RespuestaCuestionario) => void;
}) {
  const partes = p.enunciado.split(ESPACIO);
  const espacios = Math.max(0, partes.length - 1);
  const xs = Array.isArray(valor) ? valor : [];
  const poner = (i: number, t: string) => {
    const r = Array.from({ length: espacios }, (_, j) => xs[j] ?? '');
    r[i] = t;
    cambiar(r);
  };
  return (
    <Typography component="div" variant="body1" sx={{ lineHeight: 2.6 }}>
      {partes.map((t, i) => (
        <React.Fragment key={i}>
          {t}
          {i < espacios && (
            <TextField
              size="small"
              value={xs[i] ?? ''}
              onChange={(e) => poner(i, e.target.value)}
              inputProps={{ maxLength: 100, 'aria-label': `Espacio ${i + 1} de la pregunta ${n + 1}` }}
              sx={{ width: 140, mx: 0.5, verticalAlign: 'middle' }}
            />
          )}
        </React.Fragment>
      ))}
    </Typography>
  );
}
