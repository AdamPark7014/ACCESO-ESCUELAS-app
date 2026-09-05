'use client';

import * as React from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import type { FamiliaListada, GrupoConCiclo, NivelEscolar } from '@escuela/dominio';
import { NIVELES_ESCOLARES } from '@escuela/dominio';

import { EstadoError, Iniciales } from '../../../components/ui';
import { gobiernoPadron, sugerirHctPersonId } from '../../../lib/api';
import { NIVEL_LEGIBLE, ORDEN_NIVEL } from './padron';

/* ══════════════════════════════════════════════════════════════════════════
   ALTA DE UN ALUMNO

   ── Lo que había ──

   Un formulario con cinco campos, y el segundo era «HCT personId», obligatorio
   y en blanco. Nadie que dé de alta a un niño de primero sabe qué es eso. La
   pantalla de Familias «resolvía» el problema imprimiendo el identificador
   crudo de cada familia con la instrucción de copiarlo a mano —y una ruta REST
   al lado—. Dos personas tecleando identificadores de veinticinco caracteres:
   la primera errata enrola el rostro de un niño contra la ficha de otro.

   ── Lo que hace este ──

   1. La familia se ELIGE, con un buscador sobre las 138 del plantel. Nadie
      copia nada. Si se llegó desde Familias, ya viene elegida.
   2. El grupo manda sobre el nivel: «3o Primaria B» ya sabe que es primaria,
      así que el nivel deja de ser una pregunta y pasa a ser una consecuencia.
      Solo se pregunta cuando el alumno entra sin grupo.
   3. El identificador para los torniquetes se genera solo
      (`sugerirHctPersonId`). El campo manual sigue existiendo, escondido tras
      una casilla, porque hay un caso real donde hace falta: la persona ya
      está dada de alta en el sistema de torniquetes y hay que apuntar a ella
      en vez de crear una segunda ficha con la misma cara.
   ══════════════════════════════════════════════════════════════════════════ */

export interface PropsAlta {
  abierto: boolean;
  tenantId: string | null;
  familias: readonly FamiliaListada[];
  grupos: readonly GrupoConCiclo[];
  /** Familia ya elegida cuando el alta llega desde la pantalla de Familias. */
  familiaInicial?: string | null;
  onCerrar: () => void;
  /** Se llama con el nombre del alumno ya creado, para el aviso y la recarga. */
  onCreado: (nombre: string) => void;
}

type OpcionFamilia = { id: string; nombre: string; alumnos: number };

export function AltaDeAlumno({
  abierto,
  tenantId,
  familias,
  grupos,
  familiaInicial,
  onCerrar,
  onCreado,
}: PropsAlta) {
  const [nombre, setNombre] = React.useState('');
  const [familia, setFamilia] = React.useState<OpcionFamilia | null>(null);
  const [grupoId, setGrupoId] = React.useState('');
  const [nivelSuelto, setNivelSuelto] = React.useState<NivelEscolar>('PRIMARIA');
  const [credencialAlterna, setCredencialAlterna] = React.useState(false);
  const [tocoCredencial, setTocoCredencial] = React.useState(false);
  const [yaEnTorniquetes, setYaEnTorniquetes] = React.useState(false);
  const [claveManual, setClaveManual] = React.useState('');
  const [enviando, setEnviando] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);
  /* Los errores solo se enseñan tras intentar guardar.

     La versión anterior los marcaba en `onBlur`, y el resultado era que el
     formulario se abría YA en rojo: el trampolín de foco del diálogo de MUI
     mueve el foco una vez al montarse, el campo con `autoFocus` recibe un
     blur que el usuario no provocó, y «Escribe el nombre y los apellidos»
     aparecía antes de que nadie hubiera escrito nada. Regañar por adelantado
     enseña a ignorar el rojo. */
  const [intento, setIntento] = React.useState(false);

  const opciones = React.useMemo<OpcionFamilia[]>(
    () =>
      [...familias]
        .map((f) => ({ id: f.id, nombre: f.nombre, alumnos: f.alumnos.length }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    [familias],
  );

  const gruposOrdenados = React.useMemo(
    () =>
      [...grupos].sort(
        (a, b) =>
          (ORDEN_NIVEL[a.nivel] ?? 9) - (ORDEN_NIVEL[b.nivel] ?? 9) ||
          a.nombre.localeCompare(b.nombre, 'es'),
      ),
    [grupos],
  );

  const grupoElegido = gruposOrdenados.find((g) => g.id === grupoId) ?? null;
  // El grupo manda: «3o Primaria B» ya dice de qué nivel es. Preguntar el
  // nivel aparte solo sirve para que las dos respuestas se contradigan.
  const nivel: NivelEscolar = grupoElegido?.nivel ?? nivelSuelto;

  /* Al abrir se reinicia todo. Sin esto, el segundo alumno hereda el grupo
     del primero y se le da de alta en la clase equivocada. */
  React.useEffect(() => {
    if (!abierto) return;
    setNombre('');
    setGrupoId('');
    setNivelSuelto('PRIMARIA');
    setCredencialAlterna(false);
    setTocoCredencial(false);
    setYaEnTorniquetes(false);
    setClaveManual('');
    setError(null);
    setIntento(false);
    setFamilia(familiaInicial ? (opciones.find((o) => o.id === familiaInicial) ?? null) : null);
  }, [abierto, familiaInicial, opciones]);

  /* En preescolar la credencial alterna viene marcada: la terminal facial
     está a 1.40 m y un niño de tres años no le llega. Se puede desmarcar,
     pero entonces se avisa de lo que significa. */
  React.useEffect(() => {
    if (!tocoCredencial) setCredencialAlterna(nivel === 'PREESCOLAR');
  }, [nivel, tocoCredencial]);

  const nombreCorto = nombre.trim().length < 3;
  const sinFamilia = familia === null;
  const claveVacia = yaEnTorniquetes && claveManual.trim() === '';
  const invalido = nombreCorto || sinFamilia || claveVacia;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setIntento(true);
    if (invalido || !tenantId || enviando) return;

    setEnviando(true);
    setError(null);
    try {
      await gobiernoPadron.crearAlumno(tenantId, {
        nombre: nombre.trim(),
        hctPersonId: yaEnTorniquetes ? claveManual.trim() : sugerirHctPersonId(),
        familiaId: familia.id,
        grupoId: grupoId || undefined,
        nivel,
        credencialAlterna,
      });
      onCreado(nombre.trim());
    } catch (err) {
      setError(err);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog
      open={abierto}
      onClose={enviando ? undefined : onCerrar}
      fullWidth
      maxWidth="sm"
      aria-labelledby="alta-alumno-titulo"
      PaperProps={{ component: 'form', onSubmit: enviar }}
    >
      <DialogTitle id="alta-alumno-titulo">Dar de alta a un alumno</DialogTitle>

      <DialogContent dividers>
        <Stack spacing={2.5}>
          {error != null && <EstadoError error={error} />}

          <TextField
            autoFocus
            required
            fullWidth
            label="Nombre completo"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            error={intento && nombreCorto}
            helperText={
              intento && nombreCorto
                ? 'Escribe el nombre y los apellidos como aparecen en el acta.'
                : 'Como aparece en el acta de nacimiento. Es lo que verá su familia.'
            }
          />

          <Autocomplete<OpcionFamilia, false, false, false>
            options={opciones}
            value={familia}
            onChange={(_, v) => setFamilia(v)}
            getOptionLabel={(o) => o.nombre}
            isOptionEqualToValue={(o, v) => o.id === v.id}
            noOptionsText="Ninguna familia se llama así. Créala primero en Familias."
            renderOption={(props, o) => {
              const { key, ...resto } = props as React.HTMLAttributes<HTMLLIElement> & {
                key: string;
              };
              return (
                <Box component="li" key={key} {...resto}>
                  <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
                    <Iniciales nombre={o.nombre} tamano={28} />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" noWrap>
                        {o.nombre}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                        {o.alumnos === 0
                          ? 'todavía sin hijos en el colegio'
                          : `${o.alumnos} ${o.alumnos === 1 ? 'hijo' : 'hijos'} en el colegio`}
                      </Typography>
                    </Box>
                  </Stack>
                </Box>
              );
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                required
                label="Familia"
                error={intento && sinFamilia}
                helperText={
                  intento && sinFamilia
                    ? 'Elige a qué familia pertenece: es quien recibe los avisos y paga la colegiatura.'
                    : 'Escribe para buscar entre las familias del plantel.'
                }
              />
            )}
          />

          <TextField
            select
            fullWidth
            label="Grupo"
            value={grupoId}
            onChange={(e) => setGrupoId(e.target.value)}
            helperText={
              grupoElegido
                ? `Queda en ${NIVEL_LEGIBLE[grupoElegido.nivel]}, ciclo ${grupoElegido.ciclo.nombre}.`
                : 'Se puede dejar sin grupo y asignarlo más adelante.'
            }
          >
            <MenuItem value="">Todavía sin grupo</MenuItem>
            {gruposOrdenados.map((g) => (
              <MenuItem key={g.id} value={g.id}>
                {g.nombre}
              </MenuItem>
            ))}
          </TextField>

          {/* El nivel solo se pregunta cuando no hay grupo que lo diga. */}
          <Collapse in={grupoElegido === null} unmountOnExit>
            <TextField
              select
              fullWidth
              label="Nivel"
              value={nivelSuelto}
              onChange={(e) => setNivelSuelto(e.target.value as NivelEscolar)}
              helperText="En cuanto se le asigne un grupo, el nivel lo marcará el grupo."
            >
              {NIVELES_ESCOLARES.map((n) => (
                <MenuItem key={n} value={n}>
                  {NIVEL_LEGIBLE[n]}
                </MenuItem>
              ))}
            </TextField>
          </Collapse>

          <Box>
            <FormControlLabel
              control={
                <Checkbox
                  checked={credencialAlterna}
                  onChange={(e) => {
                    setTocoCredencial(true);
                    setCredencialAlterna(e.target.checked);
                  }}
                />
              }
              label="Entra con credencial (código QR o tarjeta), además del rostro"
            />
            <Typography variant="caption" sx={{ display: 'block', color: 'var(--ae-texto-suave)' }}>
              {nivel === 'PREESCOLAR' && !credencialAlterna
                ? 'En preescolar hace falta: la cámara del torniquete está a la altura de un adulto y un niño pequeño no le llega.'
                : 'La credencial es el plan B cuando el rostro no se puede usar: sin autorización del tutor, o el día que falla la cámara.'}
            </Typography>
          </Box>

          {/* ── El caso raro, escondido ────────────────────────────────── */}
          <Box>
            <FormControlLabel
              control={
                <Checkbox
                  checked={yaEnTorniquetes}
                  onChange={(e) => setYaEnTorniquetes(e.target.checked)}
                />
              }
              label="Esta persona ya está registrada en los torniquetes"
            />
            <Typography variant="caption" sx={{ display: 'block', color: 'var(--ae-texto-suave)' }}>
              Casi nunca. Solo si el colegio ya lo había dado de alta en el sistema de torniquetes
              antes de usar esta plataforma; si no, se registra solo.
            </Typography>
            <Collapse in={yaEnTorniquetes} unmountOnExit>
              <TextField
                fullWidth
                size="small"
                sx={{ mt: 1.5 }}
                label="Clave de la persona en los torniquetes"
                value={claveManual}
                onChange={(e) => setClaveManual(e.target.value)}
                error={intento && claveVacia}
                helperText={
                  intento && claveVacia
                    ? 'Sin la clave no se puede apuntar a la persona que ya existe. Desmarca la casilla para que se registre una nueva.'
                    : 'La copia quien administra los torniquetes. Si no la tienes a mano, desmarca la casilla.'
                }
              />
            </Collapse>
          </Box>

          {/* ── Qué va a pasar ─────────────────────────────────────────── */}
          <Alert severity="info" icon={false}>
            <Typography variant="body2">
              {/* «a» + «el alumno» daría «a el alumno»: la contracción se
                  resuelve aquí y no con una plantilla, que es de donde salen
                  esas frases mal escritas en la cara del usuario. */}
              {nombre.trim() ? (
                <>
                  Se dará de alta a <strong>{nombre.trim()}</strong>
                </>
              ) : (
                <>Se dará de alta al alumno</>
              )}
              {grupoElegido ? (
                <>
                  {' '}
                  en <strong>{grupoElegido.nombre}</strong>
                </>
              ) : (
                <> en {NIVEL_LEGIBLE[nivel].toLowerCase()}, sin grupo</>
              )}
              {familia ? (
                <>
                  , dentro de <strong>{familia.nombre}</strong>
                </>
              ) : null}
              .
            </Typography>
            <Typography variant="body2" sx={{ mt: 0.5, color: 'var(--ae-texto-suave)' }}>
              Todavía no podrá pasar por el torniquete con la cara: hace falta que un tutor con
              facultad autorice el uso del rostro, y después tomárselo desde Acceso.
            </Typography>
          </Alert>
        </Stack>
      </DialogContent>

      <DialogActions>
        <Button onClick={onCerrar} disabled={enviando}>
          Cancelar
        </Button>
        <Button type="submit" variant="contained" disabled={enviando || !tenantId}>
          {enviando ? 'Dando de alta…' : 'Dar de alta'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
