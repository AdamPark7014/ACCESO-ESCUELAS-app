'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  IconButton,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import type { NivelEscolar } from '@escuela/dominio';

import { Cargando, EstadoVacio, useAviso } from '../../../components/ui';
import { asistente, type MateriaDelPlan, type PlanDeMaterias } from '../../../lib/api-asistente';
import { NOMBRE_NIVEL, etiquetaDeGrado, sinNivel } from './_piezas/asistente';

type GradoEditable = { grado: number; propuesto: boolean; materias: MateriaDelPlan[] };

/** Paso 2: el plan de materias de cada grado, precargado con el de la SEP. */
export function PasoMaterias({
  tenantId,
  alCambiar,
  alSeguir,
}: {
  tenantId: string;
  alCambiar: () => void;
  alSeguir: () => void;
}) {
  const aviso = useAviso();
  const [plan, setPlan] = React.useState<PlanDeMaterias | null>(null);
  const [nivel, setNivel] = React.useState<NivelEscolar | null>(null);
  const [grados, setGrados] = React.useState<GradoEditable[]>([]);
  const [nuevas, setNuevas] = React.useState<Record<number, string>>({});
  const [ocupado, setOcupado] = React.useState(false);
  const [sucio, setSucio] = React.useState(false);
  /** De qué nivel son los `grados` en pantalla: hasta que coinciden con el elegido no se pinta (nada brinca). */
  const [deNivel, setDeNivel] = React.useState<NivelEscolar | null>(null);

  const cargar = React.useCallback(async () => {
    try {
      const p = await asistente.materias(tenantId);
      setPlan(p);
      setNivel((n) => (n && p.niveles.some((x) => x.nivel === n) ? n : (p.niveles[0]?.nivel ?? null)));
    } catch (e) {
      aviso.desdeError(e);
      setPlan({ niveles: [] });
    }
  }, [tenantId, aviso]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  React.useEffect(() => {
    const n = plan?.niveles.find((x) => x.nivel === nivel);
    setGrados(n ? n.grados.map((g) => ({ ...g, materias: g.materias.map((m) => ({ ...m })) })) : []);
    setSucio(false);
    setDeNivel(nivel);
  }, [plan, nivel]);

  if (!plan || (plan.niveles.length > 0 && deNivel !== nivel))
    return <Cargando etiqueta="Leyendo el plan de materias…" alto={240} />;
  if (!plan.niveles.length || !nivel) {
    return (
      <EstadoVacio
        titulo="Primero la estructura"
        descripcion="El plan de materias es por grado: crea los niveles y sus grupos en el paso anterior."
      />
    );
  }

  const cambiarMateria = (grado: number, i: number, cambio: Partial<MateriaDelPlan>) => {
    setGrados((gs) =>
      gs.map((g) =>
        g.grado === grado ? { ...g, materias: g.materias.map((m, j) => (j === i ? { ...m, ...cambio } : m)) } : g,
      ),
    );
    setSucio(true);
  };

  const agregar = (grado: number) => {
    const nombre = (nuevas[grado] ?? '').trim().replace(/\s+/g, ' ');
    if (nombre.length < 2) return;
    const g = grados.find((x) => x.grado === grado);
    if (g?.materias.some((m) => m.nombre.toLowerCase() === nombre.toLowerCase())) {
      aviso.aviso(`«${nombre}» ya está en ${etiquetaDeGrado(nivel, grado)}.`);
      return;
    }
    setGrados((gs) =>
      gs.map((x) =>
        x.grado === grado
          ? { ...x, materias: [...x.materias, { materiaId: null, nombre, horasSemana: null, activa: true }] }
          : x,
      ),
    );
    setNuevas((n) => ({ ...n, [grado]: '' }));
    setSucio(true);
  };

  const guardar = async () => {
    setOcupado(true);
    try {
      const r = await asistente.guardarMaterias(
        tenantId,
        nivel,
        grados.map((g) => ({
          grado: g.grado,
          materias: g.materias.map((m) => ({ nombre: m.nombre, horasSemana: m.horasSemana, activa: m.activa })),
        })),
      );
      aviso.exito(
        `Plan de ${NOMBRE_NIVEL[nivel].toLowerCase()} guardado: ${r.guardadas} materias por grado${r.materiasNuevas ? `, ${r.materiasNuevas} nuevas` : ''}.`,
      );
      alCambiar();
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  };

  const propuesto = grados.some((g) => g.propuesto);

  return (
    <Stack spacing={2}>
      {plan.niveles.length > 1 && (
        <ToggleButtonGroup
          exclusive
          size="small"
          value={nivel}
          onChange={(_e, v: NivelEscolar | null) => v && setNivel(v)}
          aria-label="Nivel"
          sx={{ flexWrap: 'wrap' }}
        >
          {plan.niveles.map((n) => (
            <ToggleButton
              key={n.nivel}
              value={n.nivel}
              sx={{ minHeight: { xs: 44, md: 36 }, px: 2, '@media (pointer: coarse)': { minHeight: 44 } }}
            >
              {NOMBRE_NIVEL[n.nivel]}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      )}
      <Typography variant="body2" color="text.secondary">
        {propuesto
          ? 'Viene el plan de la SEP. Apaga lo que tu colegio no da, agrega tus materias propias y pon las horas por semana: con ellas se calcula la carga de cada maestro.'
          : 'Este es el plan guardado. Lo que apagues deja de pedirse en la carga académica; sus clases y calificaciones se quedan.'}
      </Typography>

      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          gridTemplateColumns: { xs: '1fr', md: '1fr 1fr', xl: 'repeat(3, minmax(0, 1fr))' },
          // A dos columnas, un grado suelto al final ocupa el renglón entero (preescolar y secundaria tienen 3).
          '& > :last-child:nth-of-type(odd)': { gridColumn: { md: '1 / -1', xl: 'auto' } },
        }}
      >
        {grados.map((g) => (
          <Card key={g.grado} variant="outlined">
            <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
              <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
                <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 600, flex: 1 }}>
                  {etiquetaDeGrado(nivel, g.grado)} de {NOMBRE_NIVEL[nivel].toLowerCase()}
                </Typography>
                {g.propuesto && <Chip size="small" label="Propuesta SEP" variant="outlined" />}
              </Stack>
              <Stack
                spacing={1}
                component="ul"
                divider={<Box component="li" aria-hidden sx={{ borderTop: 1, borderColor: 'divider' }} />}
                sx={{ listStyle: 'none', m: 0, p: 0 }}
              >
                {g.materias.map((m, i) => (
                  <Stack
                    key={`${m.nombre}-${i}`}
                    component="li"
                    direction="row"
                    alignItems="center"
                    spacing={1}
                    sx={{ minHeight: 44, opacity: m.activa ? 1 : 0.6 }}
                  >
                    <Switch
                      size="small"
                      checked={m.activa}
                      onChange={(e) => cambiarMateria(g.grado, i, { activa: e.target.checked })}
                      inputProps={{ 'aria-label': `${m.activa ? 'Apagar' : 'Encender'} ${m.nombre}` }}
                    />
                    <Typography variant="body2" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                      {sinNivel(m.nombre)}
                    </Typography>
                    <TextField
                      size="small"
                      type="number"
                      autoComplete="off"
                      placeholder="h/sem"
                      value={m.horasSemana ?? ''}
                      onChange={(e) =>
                        cambiarMateria(g.grado, i, {
                          horasSemana: e.target.value === '' ? null : Math.max(0, Math.min(40, Number(e.target.value))),
                        })
                      }
                      inputProps={{ min: 0, max: 40, 'aria-label': `Horas por semana de ${m.nombre}` }}
                      sx={{ width: 88, flex: 'none' }}
                    />
                  </Stack>
                ))}
              </Stack>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1 }}>
                <TextField
                  size="small"
                  fullWidth
                  autoComplete="off"
                  placeholder="Materia propia (p. ej. Inglés)"
                  value={nuevas[g.grado] ?? ''}
                  onChange={(e) => setNuevas((n) => ({ ...n, [g.grado]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      agregar(g.grado);
                    }
                  }}
                  inputProps={{ maxLength: 80, 'aria-label': `Agregar materia a ${etiquetaDeGrado(nivel, g.grado)}` }}
                />
                <IconButton
                  aria-label={`Agregar a ${etiquetaDeGrado(nivel, g.grado)}`}
                  onClick={() => agregar(g.grado)}
                  sx={{
                    width: 44,
                    height: 44,
                    flex: 'none',
                    border: 1,
                    borderColor: 'divider',
                    color: 'primary.main',
                    borderRadius: 'var(--ae-radio-md, 8px)',
                  }}
                >
                  <AddIcon />
                </IconButton>
              </Stack>
            </CardContent>
          </Card>
        ))}
      </Box>

      <Stack direction={{ xs: 'column-reverse', sm: 'row' }} spacing={1} justifyContent="flex-end">
        <Button onClick={alSeguir}>Seguir con el personal</Button>
        <Button variant="contained" onClick={guardar} disabled={ocupado || (!sucio && !propuesto)}>
          Guardar el plan de {NOMBRE_NIVEL[nivel].toLowerCase()}
        </Button>
      </Stack>
    </Stack>
  );
}
