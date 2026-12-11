'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import {
  CUPO_MAXIMO,
  UNIDADES_POR_NIVEL,
  calendarioDeNivel,
  gradosDe,
  nombreDeGrupo,
  type NivelEscolar,
} from '@escuela/dominio';
import type { CicloDeEstructura, GrupoDeEstructura, ResumenDeEstructura } from '../../../lib/api';

import {
  ETIQUETA_NIVEL,
  LETRAS_DE_GRUPO,
  MAXIMO_POR_LOTE,
  cicloSugerido,
  combinaciones,
  inferirDeNombre,
  nivelesPermitidos,
  problemaDeCiclo,
  problemaDeGrupo,
  sinRepetidos,
  unidadDe,
  type GrupoPorCrear,
} from './formulario';

/**
 * Los dos diálogos de la pantalla de estructura: el ciclo y el grupo.
 *
 * Cada uno enseña lo que va a pasar antes de pulsar el botón (el nombre del grupo que sale, cuántos se crean y
 * cuáles ya existen) y dice el problema con las mismas reglas que la API, no un error rojo del servidor después.
 */

/* ── Ciclo ───────────────────────────────────────────────────────────────── */

export function DialogoCiclo({
  abierto,
  ciclo,
  ciclos,
  hoy,
  guardando,
  onCerrar,
  onGuardar,
}: {
  abierto: boolean;
  /** `null` = ciclo nuevo. */
  ciclo: CicloDeEstructura | null;
  ciclos: readonly CicloDeEstructura[];
  /** `YYYY-MM-DD` de hoy, para sugerir el ciclo que sigue. */
  hoy: string;
  guardando: boolean;
  onCerrar: () => void;
  onGuardar: (d: { nombre: string; inicia: string; termina: string }) => void;
}) {
  const [nombre, setNombre] = React.useState('');
  const [inicia, setInicia] = React.useState('');
  const [termina, setTermina] = React.useState('');
  const [tocado, setTocado] = React.useState(false);

  React.useEffect(() => {
    if (!abierto) return;
    setTocado(false);
    if (ciclo) {
      setNombre(ciclo.nombre);
      setInicia(ciclo.inicia.slice(0, 10));
      setTermina(ciclo.termina.slice(0, 10));
    } else {
      const s = cicloSugerido(ciclos, hoy);
      setNombre(s.nombre);
      setInicia(s.inicia);
      setTermina(s.termina);
    }
  }, [abierto, ciclo, ciclos, hoy]);

  const problema = problemaDeCiclo({ nombre, inicia, termina }, ciclos, ciclo?.id ?? null);
  const nuevo = ciclo === null;

  return (
    <Dialog open={abierto} onClose={onCerrar} fullWidth maxWidth="xs">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setTocado(true);
          if (problema) return;
          onGuardar({ nombre: nombre.trim(), inicia, termina });
        }}
      >
        <DialogTitle>{nuevo ? 'Nuevo ciclo escolar' : 'Editar el ciclo'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            <DialogContentText component="div">
              {nuevo
                ? 'Un ciclo es un año escolar. Los grupos, las boletas y los cargos cuelgan de él. Ya trae el que sigue; cambia lo que no te sirva.'
                : 'Cambia el nombre o las fechas mientras el ciclo siga abierto.'}
            </DialogContentText>
            <TextField
              label="Nombre del ciclo"
              required
              autoFocus
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="2026-2027"
              inputProps={{ maxLength: 40 }}
              fullWidth
            />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="Empieza"
                type="date"
                required
                value={inicia}
                onChange={(e) => setInicia(e.target.value)}
                InputLabelProps={{ shrink: true }}
                fullWidth
              />
              <TextField
                label="Termina"
                type="date"
                required
                value={termina}
                onChange={(e) => setTermina(e.target.value)}
                InputLabelProps={{ shrink: true }}
                fullWidth
              />
            </Stack>
            {tocado && problema && <Alert severity="error">{problema}</Alert>}
            {nuevo && ciclos.some((c) => c.vigente && !c.cerradoEn) && (
              <Alert severity="info">
                Ya hay un ciclo vigente. Este queda por activar: lo haces vigente cuando empiece, y entonces el
                anterior se cierra.
              </Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" variant="contained" disabled={guardando}>
            {guardando ? 'Guardando…' : nuevo ? 'Crear el ciclo' : 'Guardar los cambios'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

/* ── Grupo ───────────────────────────────────────────────────────────────── */

export interface ProgramaDeEstructura {
  id: string;
  nombre: string;
}

export interface DatosDeLote {
  nivel: NivelEscolar;
  programaId: string | null;
  cupo: number | null;
  grupos: GrupoPorCrear[];
}

export interface CambiosDeGrupo {
  nivel: NivelEscolar;
  grado: number;
  letra: string | null;
  programaId: string | null;
  cupo: number | null;
}

export function DialogoGrupo({
  abierto,
  grupo,
  ciclo,
  gruposDelCiclo,
  alcance,
  programas,
  guardando,
  onCerrar,
  onCrear,
  onEditar,
}: {
  abierto: boolean;
  /** `null` = grupos nuevos (uno o varios de golpe). */
  grupo: GrupoDeEstructura | null;
  ciclo: CicloDeEstructura | null;
  gruposDelCiclo: readonly GrupoDeEstructura[];
  alcance: ResumenDeEstructura['alcance'];
  programas: readonly ProgramaDeEstructura[];
  guardando: boolean;
  onCerrar: () => void;
  onCrear: (d: DatosDeLote) => void;
  onEditar: (d: CambiosDeGrupo) => void;
}) {
  const deLaCuenta = React.useMemo(() => nivelesPermitidos(alcance), [alcance]);
  // Un grupo vive en el ciclo de su calendario: en el de universidad solo hay universidad, y al revés.
  const niveles = React.useMemo(
    () => deLaCuenta.filter((n) => !ciclo?.calendario || calendarioDeNivel(n) === ciclo.calendario),
    [deLaCuenta, ciclo?.calendario],
  );
  const [nivel, setNivel] = React.useState<NivelEscolar>('PRIMARIA');
  const [grados, setGrados] = React.useState<number[]>([]);
  const [letras, setLetras] = React.useState<string[]>(['A']);
  const [grado, setGrado] = React.useState(1);
  const [letra, setLetra] = React.useState('A');
  const [programaId, setProgramaId] = React.useState('');
  const [cupo, setCupo] = React.useState('');
  const [tocado, setTocado] = React.useState(false);

  const editando = grupo !== null;

  React.useEffect(() => {
    if (!abierto) return;
    setTocado(false);
    if (grupo) {
      setNivel(grupo.nivel);
      // Un grupo de antes de la estructura no trae grado ni letra: se leen de su nombre para no teclearlos otra vez.
      const viejo = grupo.grado === null ? inferirDeNombre(grupo.nombre, grupo.nivel) : null;
      setGrado(grupo.grado ?? viejo?.grado ?? 1);
      setLetra(grupo.letra ?? viejo?.letra ?? '');
      setProgramaId(grupo.programaId ?? '');
      setCupo(grupo.cupo === null ? '' : String(grupo.cupo));
    } else {
      const primero = niveles.includes('PRIMARIA') ? 'PRIMARIA' : (niveles[0] ?? 'PRIMARIA');
      setNivel(primero);
      setGrados([]);
      setLetras(primero === 'UNIVERSIDAD' ? [] : ['A']);
      setProgramaId(primero === 'UNIVERSIDAD' && programas.length === 1 ? programas[0]!.id : '');
      setCupo('');
    }
  }, [abierto, grupo, niveles, programas]);

  const esUniversidad = nivel === 'UNIVERSIDAD';
  const programa = programas.find((p) => p.id === programaId) ?? null;
  const unidad = unidadDe(nivel);
  const cupoNumero = cupo.trim() === '' ? null : Number(cupo);
  const cupoMalo = cupoNumero !== null && (!Number.isInteger(cupoNumero) || cupoNumero < 1 || cupoNumero > CUPO_MAXIMO);

  /* Lo que saldría al crear: todas las combinaciones y cuáles ya están en el ciclo. */
  const lote = React.useMemo(() => {
    const todos = combinaciones({ nivel, grados, letras, programa: programa?.nombre ?? null });
    return { todos, ...sinRepetidos(todos, gruposDelCiclo) };
  }, [nivel, grados, letras, programa?.nombre, gruposDelCiclo]);

  const problemaNuevo = !ciclo
    ? 'Elige primero el ciclo.'
    : esUniversidad && !programa
      ? 'Un grupo de universidad pertenece a una carrera: elige cuál.'
      : grados.length === 0
        ? `Marca al menos un ${unidad.toLowerCase()}.`
        : lote.todos.length === 0
          ? 'Marca al menos una letra (A, B, C…).'
          : lote.nuevos.length === 0
            ? 'Todos esos grupos ya existen en este ciclo.'
            : lote.nuevos.length > MAXIMO_POR_LOTE
              ? `Son demasiados de una vez (máximo ${MAXIMO_POR_LOTE}): crea primero una parte.`
              : cupoMalo
                ? `El cupo es un número entero de 1 a ${CUPO_MAXIMO}, o se deja vacío.`
                : null;

  const problemaEditar = grupo
    ? (esUniversidad && !programa ? 'Un grupo de universidad pertenece a una carrera: elige cuál.' : null) ??
      problemaDeGrupo({ nivel, grado, letra, cupo, programa: programa?.nombre ?? null }, grupo.alumnos)
    : null;
  const problema = editando ? problemaEditar : problemaNuevo;

  const nombreEditado = editando
    ? nombreDeGrupo({ nivel, grado, letra: letra.trim().toUpperCase(), programa: programa?.nombre ?? null })
    : null;
  const bloqueaNivel = editando && (grupo.alumnos > 0 || grupo.cursos > 0);

  function alCambiarNivel(n: NivelEscolar) {
    setNivel(n);
    setGrados([]);
    setGrado(1);
    setLetras(n === 'UNIVERSIDAD' ? [] : ['A']);
    if (n !== 'UNIVERSIDAD') setProgramaId('');
    else if (programas.length === 1) setProgramaId(programas[0]!.id);
  }

  return (
    <Dialog open={abierto} onClose={onCerrar} fullWidth maxWidth="sm">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setTocado(true);
          if (problema) return;
          if (editando) {
            onEditar({
              nivel,
              grado,
              letra: letra.trim() === '' ? null : letra.trim().toUpperCase(),
              programaId: esUniversidad ? programaId : null,
              cupo: cupoNumero,
            });
          } else {
            onCrear({ nivel, programaId: esUniversidad ? programaId : null, cupo: cupoNumero, grupos: lote.nuevos });
          }
        }}
      >
        <DialogTitle>{editando ? `Editar ${grupo.nombre}` : `Nuevos grupos${ciclo ? ` · ${ciclo.nombre}` : ''}`}</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            <DialogContentText component="div">
              {editando
                ? 'El nombre del grupo se arma solo con el nivel, el grado y la letra.'
                : `Marca los ${unidad === 'Grado' ? 'grados' : `${unidad.toLowerCase()}s`} y las letras: se crea un grupo por cada combinación. El nombre se arma solo.`}
            </DialogContentText>

            <TextField
              select
              label="Nivel"
              value={nivel}
              onChange={(e) => alCambiarNivel(e.target.value as NivelEscolar)}
              disabled={bloqueaNivel}
              helperText={
                bloqueaNivel
                  ? 'Ya tiene alumnos o cursos: no se cambia de nivel.'
                  : deLaCuenta.length < 5
                    ? 'Solo ves los niveles que dirige tu cuenta.'
                    : undefined
              }
              fullWidth
            >
              {niveles.map((n) => (
                <MenuItem key={n} value={n}>
                  {ETIQUETA_NIVEL[n]}
                </MenuItem>
              ))}
            </TextField>

            {esUniversidad && (
              <TextField
                select
                label="Carrera"
                required
                value={programaId}
                onChange={(e) => setProgramaId(e.target.value)}
                error={tocado && !programa}
                helperText={
                  programas.length === 0
                    ? 'Todavía no hay carreras: créalas primero en Académico.'
                    : 'El grupo pertenece a una carrera y su nombre la lleva.'
                }
                fullWidth
              >
                {programas.map((p) => (
                  <MenuItem key={p.id} value={p.id}>
                    {p.nombre}
                  </MenuItem>
                ))}
              </TextField>
            )}

            {editando ? (
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  select
                  label={unidad}
                  value={grado}
                  onChange={(e) => setGrado(Number(e.target.value))}
                  fullWidth
                >
                  {gradosDe(nivel).map((g) => (
                    <MenuItem key={g} value={g}>
                      {g}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  label={esUniversidad ? 'Letra (opcional)' : 'Letra'}
                  value={letra}
                  onChange={(e) => setLetra(e.target.value.slice(0, 1).toUpperCase())}
                  inputProps={{ maxLength: 1, 'aria-label': 'Letra del grupo' }}
                  fullWidth
                />
              </Stack>
            ) : (
              <>
                <Stack spacing={0.75}>
                  <Typography variant="body2" component="span" id="grados-del-grupo" sx={{ fontWeight: 600 }}>
                    {unidad === 'Grado' ? 'Grados' : `${unidad}s`}
                  </Typography>
                  <ToggleButtonGroup
                    size="small"
                    color="primary"
                    value={grados}
                    onChange={(_, v: number[]) => setGrados(v)}
                    aria-labelledby="grados-del-grupo"
                    sx={{ flexWrap: 'wrap', gap: 0.5, '& .MuiToggleButton-root': { minWidth: 44, borderRadius: 1, border: '1px solid var(--ae-borde)' } }}
                  >
                    {gradosDe(nivel).map((g) => (
                      <ToggleButton key={g} value={g} aria-label={`${unidad} ${g}`}>
                        {g}º
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                  <Stack direction="row" spacing={1}>
                    <Button size="small" onClick={() => setGrados(gradosDe(nivel))}>
                      Todos
                    </Button>
                    <Button size="small" onClick={() => setGrados([])} disabled={grados.length === 0}>
                      Ninguno
                    </Button>
                    <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', alignSelf: 'center' }}>
                      {UNIDADES_POR_NIVEL[nivel].max} en total
                    </Typography>
                  </Stack>
                </Stack>

                <Stack spacing={0.75}>
                  <Typography variant="body2" component="span" id="letras-del-grupo" sx={{ fontWeight: 600 }}>
                    {esUniversidad ? 'Letras (opcional: un solo grupo por cuatrimestre)' : 'Letras: cuántos grupos por grado'}
                  </Typography>
                  <ToggleButtonGroup
                    size="small"
                    color="primary"
                    value={letras}
                    onChange={(_, v: string[]) => setLetras(v)}
                    aria-labelledby="letras-del-grupo"
                    sx={{ flexWrap: 'wrap', gap: 0.5, '& .MuiToggleButton-root': { minWidth: 44, borderRadius: 1, border: '1px solid var(--ae-borde)' } }}
                  >
                    {LETRAS_DE_GRUPO.map((l) => (
                      <ToggleButton key={l} value={l} aria-label={`Letra ${l}`}>
                        {l}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                </Stack>
              </>
            )}

            <TextField
              label="Cupo por grupo (opcional)"
              value={cupo}
              onChange={(e) => setCupo(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
              inputProps={{ inputMode: 'numeric', 'aria-label': 'Cupo por grupo' }}
              error={cupoMalo}
              helperText={
                editando && grupo.alumnos > 0
                  ? `Hay ${grupo.alumnos} ${grupo.alumnos === 1 ? 'alumno activo' : 'alumnos activos'}: el cupo no baja de ahí. Vacío = sin tope.`
                  : 'Cuántos alumnos activos caben. Con el grupo lleno no entra nadie más. Vacío = sin tope.'
              }
              fullWidth
            />

            {editando ? (
              nombreEditado && (
                <Alert severity="info" icon={false}>
                  Quedará como <strong>{nombreEditado}</strong>
                  {nombreEditado !== grupo.nombre ? ' (cambia de nombre).' : '.'}
                </Alert>
              )
            ) : (
              lote.todos.length > 0 && (
                <Box aria-live="polite">
                  <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.75 }}>
                    {lote.nuevos.length === 0
                      ? 'No se crea ninguno'
                      : lote.nuevos.length === 1
                        ? 'Se crea 1 grupo'
                        : `Se crean ${lote.nuevos.length} grupos`}
                    {lote.repetidos.length > 0 ? ` · ${lote.repetidos.length} ya existen` : ''}
                  </Typography>
                  <Stack direction="row" useFlexGap flexWrap="wrap" spacing={0.75}>
                    {lote.nuevos.map((g) => (
                      <Chip key={g.nombre} size="small" color="primary" variant="outlined" label={g.nombre} />
                    ))}
                    {lote.repetidos.map((g) => (
                      <Chip key={g.nombre} size="small" variant="outlined" label={`${g.nombre} · ya existe`} sx={{ opacity: 0.7 }} />
                    ))}
                  </Stack>
                  {lote.archivados > 0 && (
                    <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', mt: 0.75 }}>
                      {lote.archivados === 1 ? 'Uno está archivado' : `${lote.archivados} están archivados`}: restáuralo desde la lista en vez de
                      crearlo otra vez.
                    </Typography>
                  )}
                </Box>
              )
            )}

            {tocado && problema && <Alert severity="error">{problema}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" variant="contained" disabled={guardando}>
            {guardando
              ? 'Guardando…'
              : editando
                ? 'Guardar los cambios'
                : lote.nuevos.length > 1
                  ? `Crear ${lote.nuevos.length} grupos`
                  : 'Crear el grupo'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
