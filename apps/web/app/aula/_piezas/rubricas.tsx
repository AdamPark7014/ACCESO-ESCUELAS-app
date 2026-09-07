'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import ChecklistIcon from '@mui/icons-material/ChecklistOutlined';
import type { RubricaConCriterios } from '@escuela/dominio';

import { Cargando, EstadoVacio, useAviso } from '../../../components/ui';
import { aulaEscolar, calificarEntregas } from '../../../lib/api';

/**
 * Rúbricas: la puerta que le faltaba a algo que llevaba meses construido.
 *
 * `Rubrica` y `CriterioRubrica` están en el esquema, tienen cuatro endpoints
 * con permiso de docente y hasta un tipo escrito en el cliente. No tenían
 * **ninguna pantalla**, así que un maestro no podía crear una ni verla, y la
 * única forma de colgarle una rúbrica a una tarea era mandarle el `rubricaId`
 * al crearla — justo cuando todavía no existe, porque la rúbrica se escribe
 * después, mirando los trabajos.
 *
 * ── Lo que esta pantalla NO hace, dicho a tiempo ──
 *
 * Evaluar criterio por criterio. La rúbrica dice «Ortografía, 20 puntos» y
 * suma un máximo, pero el sistema **no guarda cuántos puntos sacó cada alumno
 * en cada criterio**: para eso haría falta una tabla que no existe. La rúbrica
 * es hoy la regla del examen —la que el alumno y su familia pueden leer para
 * saber qué se le pide—, y la nota es una sola. Se dice aquí en vez de dejar
 * una casilla que parece que va a guardar algo y no lo guarda.
 */

export interface PropsRubricas {
  tenantId: string;
  cursoId: string;
  tareaId: string;
  /** La que ya está colgada de la tarea, tal como vino en el detalle del curso. */
  rubricaDeLaTarea: RubricaConCriterios | null;
  /** Falso = solo lectura. */
  puedeEditar: boolean;
  /** Para refrescar el detalle del curso cuando algo cambia. */
  alCambiar?: () => void;
}

export function Rubricas({
  tenantId,
  cursoId,
  tareaId,
  rubricaDeLaTarea,
  puedeEditar,
  alCambiar,
}: PropsRubricas) {
  const aviso = useAviso();
  const [disponibles, setDisponibles] = React.useState<RubricaConCriterios[] | null>(null);
  const [elegida, setElegida] = React.useState('');
  const [nombreNueva, setNombreNueva] = React.useState('');
  const [criterio, setCriterio] = React.useState({ nombre: '', maxPuntos: '' });
  const [enviando, setEnviando] = React.useState<'nueva' | 'criterio' | 'colgar' | null>(null);

  const cargar = React.useCallback(async () => {
    try {
      const todas = await aulaEscolar.rubricas(tenantId);
      // Las de esta materia y las sueltas, que son plantillas del plantel.
      setDisponibles(todas.filter((r) => r.cursoId === cursoId || r.cursoId === null));
    } catch {
      setDisponibles([]);
    }
  }, [tenantId, cursoId]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  /**
   * La rúbrica que se está mirando: la de la tarea si la hay, y si no la que
   * se acabe de elegir en el selector. Es la que recibe los criterios nuevos.
   */
  const actual =
    rubricaDeLaTarea ?? (disponibles ?? []).find((r) => r.id === elegida) ?? null;

  const puntos = (actual?.criterios ?? []).reduce((s, c) => s + c.maxPuntos, 0);

  async function crearRubrica(e: React.FormEvent) {
    e.preventDefault();
    if (!nombreNueva.trim()) return;
    setEnviando('nueva');
    try {
      const r = await calificarEntregas.crearRubrica(tenantId, nombreNueva.trim(), cursoId);
      setNombreNueva('');
      await cargar();
      setElegida(r.id);
      aviso.exito(`Se creó «${r.nombre}». Ponle criterios y cuélgala de la tarea.`);
    } catch (err) {
      aviso.desdeError(err);
    } finally {
      setEnviando(null);
    }
  }

  async function agregarCriterio(e: React.FormEvent) {
    e.preventDefault();
    if (!actual || !criterio.nombre.trim()) return;
    const max = Number(criterio.maxPuntos);
    if (!Number.isFinite(max) || max <= 0) {
      aviso.error('Los puntos de un criterio tienen que ser un número mayor que cero.');
      return;
    }
    setEnviando('criterio');
    try {
      const r = await calificarEntregas.agregarCriterio(
        tenantId,
        actual.id,
        criterio.nombre.trim(),
        Math.round(max),
      );
      setCriterio({ nombre: '', maxPuntos: '' });
      aviso.exito(`Se agregó «${criterio.nombre.trim()}». La rúbrica suma ${r.puntosMaximos} puntos.`);
      await cargar();
      alCambiar?.();
    } catch (err) {
      aviso.desdeError(err);
    } finally {
      setEnviando(null);
    }
  }

  async function colgar(rubricaId: string | null) {
    setEnviando('colgar');
    try {
      await calificarEntregas.fijarRubrica(tenantId, tareaId, rubricaId);
      aviso.exito(
        rubricaId
          ? 'La rúbrica ya está en esta tarea.'
          : 'La tarea se quedó sin rúbrica. La rúbrica sigue guardada para otras.',
      );
      alCambiar?.();
    } catch (err) {
      aviso.desdeError(err);
    } finally {
      setEnviando(null);
    }
  }

  if (disponibles === null) return <Cargando etiqueta="Cargando rúbricas…" alto={100} />;

  return (
    <Card>
      <CardContent>
        <Stack spacing={2}>
          {actual === null ? (
            <EstadoVacio
              enTarjeta={false}
              icono={<ChecklistIcon />}
              titulo="Esta tarea no tiene rúbrica"
              descripcion="Una rúbrica es la lista de lo que se va a mirar y cuánto vale cada cosa. El alumno y su familia la pueden leer antes de entregar, así que la calificación deja de ser una sorpresa."
            />
          ) : (
            <>
              <Stack
                direction="row"
                spacing={1}
                alignItems="baseline"
                sx={{ flexWrap: 'wrap', gap: 1 }}
              >
                <Typography variant="subtitle1" component="h4">
                  {actual.nombre}
                </Typography>
                <Chip size="small" variant="outlined" label={`${puntos} puntos en total`} />
                {actual.cursoId === null && (
                  <Chip size="small" variant="outlined" label="Plantilla del colegio" />
                )}
                {rubricaDeLaTarea?.id === actual.id ? (
                  <Chip size="small" color="primary" variant="outlined" label="En esta tarea" />
                ) : (
                  <Chip size="small" variant="outlined" label="Todavía no está en la tarea" />
                )}
              </Stack>

              {actual.criterios.length === 0 ? (
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                  Todavía no tiene criterios. Una rúbrica sin criterios no dice nada.
                </Typography>
              ) : (
                <Stack component="ul" spacing={0.5} sx={{ listStyle: 'none', m: 0, p: 0 }}>
                  {actual.criterios.map((c) => (
                    <Stack
                      component="li"
                      key={c.id}
                      direction="row"
                      spacing={1}
                      justifyContent="space-between"
                      sx={{ minWidth: 0 }}
                    >
                      <Typography variant="body2" sx={{ minWidth: 0, wordBreak: 'break-word' }}>
                        {c.nombre}
                      </Typography>
                      <Typography
                        variant="body2"
                        sx={{ color: 'var(--ae-texto-suave)', flexShrink: 0 }}
                      >
                        {c.maxPuntos} pts
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              )}

              <Alert severity="info">
                La rúbrica dice qué se va a mirar y cuánto vale. La calificación que se guarda
                sigue siendo una sola: el sistema no lleva la cuenta criterio por criterio.
              </Alert>

              {puedeEditar && (
                <>
                  <Divider />
                  <Box component="form" onSubmit={(e) => void agregarCriterio(e)}>
                    <Stack spacing={1}>
                      <Typography variant="subtitle2" component="h5">
                        Agregar un criterio
                      </Typography>
                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                        <TextField
                          size="small"
                          label="Qué se mira"
                          fullWidth
                          value={criterio.nombre}
                          onChange={(e) => setCriterio((s) => ({ ...s, nombre: e.target.value }))}
                          placeholder="Ortografía, argumentación, presentación…"
                        />
                        <TextField
                          size="small"
                          label="Puntos"
                          type="number"
                          value={criterio.maxPuntos}
                          onChange={(e) =>
                            setCriterio((s) => ({ ...s, maxPuntos: e.target.value }))
                          }
                          inputProps={{ min: 1 }}
                          sx={{ width: { xs: '100%', sm: 120 } }}
                        />
                        <Button
                          type="submit"
                          variant="outlined"
                          disabled={enviando === 'criterio' || !criterio.nombre.trim()}
                          sx={{ flexShrink: 0 }}
                        >
                          {enviando === 'criterio' ? 'Agregando…' : 'Agregar'}
                        </Button>
                      </Stack>
                    </Stack>
                  </Box>

                  {rubricaDeLaTarea?.id === actual.id ? (
                    <Button
                      variant="text"
                      color="inherit"
                      disabled={enviando === 'colgar'}
                      onClick={() => void colgar(null)}
                      sx={{ alignSelf: 'flex-start' }}
                    >
                      Quitarla de esta tarea
                    </Button>
                  ) : (
                    <Button
                      variant="contained"
                      disabled={enviando === 'colgar'}
                      onClick={() => void colgar(actual.id)}
                      sx={{ alignSelf: 'flex-start' }}
                    >
                      {enviando === 'colgar' ? 'Colgándola…' : 'Usar en esta tarea'}
                    </Button>
                  )}
                </>
              )}
            </>
          )}

          {puedeEditar && rubricaDeLaTarea === null && (
            <>
              <Divider />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems="flex-start">
                <TextField
                  select
                  size="small"
                  label="Usar una que ya existe"
                  fullWidth
                  value={disponibles.some((r) => r.id === elegida) ? elegida : ''}
                  onChange={(e) => setElegida(e.target.value)}
                  disabled={disponibles.length === 0}
                  helperText={
                    disponibles.length === 0
                      ? 'Todavía no hay ninguna rúbrica en esta materia.'
                      : 'Las de esta materia y las plantillas del colegio.'
                  }
                >
                  {disponibles.map((r) => (
                    <MenuItem key={r.id} value={r.id}>
                      {r.nombre}
                      {r.cursoId === null ? ' · plantilla' : ''}
                    </MenuItem>
                  ))}
                </TextField>
              </Stack>

              <Box component="form" onSubmit={(e) => void crearRubrica(e)}>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems="flex-start">
                  <TextField
                    size="small"
                    label="O crear una nueva"
                    fullWidth
                    value={nombreNueva}
                    onChange={(e) => setNombreNueva(e.target.value)}
                    placeholder="Rúbrica del ensayo"
                    helperText="Queda guardada en esta materia y se puede reutilizar en otras tareas."
                  />
                  <Button
                    type="submit"
                    variant="outlined"
                    disabled={enviando === 'nueva' || !nombreNueva.trim()}
                    sx={{ flexShrink: 0, mt: { sm: 0.25 } }}
                  >
                    {enviando === 'nueva' ? 'Creando…' : 'Crear'}
                  </Button>
                </Stack>
              </Box>
            </>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
