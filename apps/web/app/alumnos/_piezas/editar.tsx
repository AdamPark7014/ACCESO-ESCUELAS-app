'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Checkbox,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import type { GrupoConCiclo, NivelEscolar } from '@escuela/dominio';
import { NIVELES_ESCOLARES } from '@escuela/dominio';

import { EstadoError } from '../../../components/ui';
import { correccionesDelExpediente } from '../../../lib/api';
import { NIVEL_LEGIBLE, ORDEN_NIVEL, type FilaAlumno } from './padron';

/* ══════════════════════════════════════════════════════════════════════════
   CORREGIR EL EXPEDIENTE DE UN ALUMNO

   Un nombre mal escrito o un niño puesto en el grupo equivocado no eran, hasta
   hoy, cosas que se pudieran arreglar: la única vía era una **solicitud ARCO**,
   el procedimiento legal por el que un padre exige la rectificación de sus
   datos. Usar eso para arreglar «Rodrígez» es absurdo, y el resultado real era
   que nadie lo arreglaba.

   Lo que este formulario NO hace, a propósito:

   - **No cambia de familia.** `PATCH /alumnos/:id` acepta `familiaId`, pero el
     servidor exige que no queden tutores de la vieja, y mover a un niño de
     familia arrastra su cobranza y sus consentimientos. Eso no es una errata:
     es una mudanza, y se hace con la gente delante, no con un desplegable
     escondido en un diálogo de correcciones.
   - **No da de baja.** La baja tiene su propia confirmación en la ficha,
     porque dice cosas que un formulario de erratas no dice.
   ══════════════════════════════════════════════════════════════════════════ */

export function EditarAlumno({
  alumno,
  grupos,
  tenantId,
  onCerrar,
  onGuardado,
}: {
  /** `null` cierra el diálogo. */
  alumno: FilaAlumno | null;
  grupos: readonly GrupoConCiclo[];
  tenantId: string | null;
  onCerrar: () => void;
  onGuardado: (texto: string) => void;
}) {
  const [nombre, setNombre] = React.useState('');
  const [grupoId, setGrupoId] = React.useState('');
  const [nivelSuelto, setNivelSuelto] = React.useState<NivelEscolar>('PRIMARIA');
  const [credencialAlterna, setCredencialAlterna] = React.useState(false);
  const [enviando, setEnviando] = React.useState(false);
  const [intento, setIntento] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);

  const alumnoId = alumno?.id ?? null;

  const gruposOrdenados = React.useMemo(
    () =>
      [...grupos].sort(
        (a, b) =>
          (ORDEN_NIVEL[a.nivel] ?? 9) - (ORDEN_NIVEL[b.nivel] ?? 9) ||
          a.nombre.localeCompare(b.nombre, 'es'),
      ),
    [grupos],
  );

  React.useEffect(() => {
    if (!alumno) return;
    setNombre(alumno.nombre);
    setGrupoId(alumno.grupoId);
    setNivelSuelto(alumno.nivel);
    setCredencialAlterna(alumno.credencialAlterna);
    setIntento(false);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alumnoId]);

  const grupoElegido = gruposOrdenados.find((g) => g.id === grupoId) ?? null;
  // El grupo manda sobre el nivel, igual que en el alta: «3o Primaria B» ya
  // dice de qué nivel es, y preguntarlo aparte solo sirve para que las dos
  // respuestas se contradigan.
  const nivel: NivelEscolar = grupoElegido?.nivel ?? nivelSuelto;

  const nombreCorto = nombre.trim().length < 3;
  const sinCambio =
    alumno !== null &&
    nombre.trim() === alumno.nombre &&
    grupoId === alumno.grupoId &&
    nivel === alumno.nivel &&
    credencialAlterna === alumno.credencialAlterna;

  /* Sacarle la credencial a un niño de preescolar lo deja dependiendo solo de
     la cámara, que está a la altura de un adulto. Es la trampa que el alta ya
     evitaba y que corregir podía deshacer sin avisar. */
  const preescolarSinCredencial = nivel === 'PREESCOLAR' && !credencialAlterna;

  const sinGrupoNuevo = alumno !== null && alumno.grupoId !== '' && grupoId === '';

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setIntento(true);
    if (nombreCorto || sinCambio || !tenantId || !alumno || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      await correccionesDelExpediente.corregirAlumno(tenantId, alumno.id, {
        nombre: nombre.trim(),
        // `null` es lo que el servidor entiende por «déjalo sin grupo».
        grupoId: grupoId === '' ? null : grupoId,
        nivel,
        credencialAlterna,
      });
      onGuardado(`${nombre.trim()} quedó corregido.`);
    } catch (err) {
      setError(err);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog
      open={alumno !== null}
      onClose={enviando ? undefined : onCerrar}
      fullWidth
      maxWidth="sm"
      aria-labelledby="editar-alumno-titulo"
      PaperProps={{ component: 'form', onSubmit: enviar }}
    >
      <DialogTitle id="editar-alumno-titulo" sx={{ pb: 1 }}>
        Corregir el expediente
        {alumno && (
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            {alumno.nombre} · {alumno.familia}
          </Typography>
        )}
      </DialogTitle>

      <DialogContent dividers>
        <Stack spacing={2.5}>
          {error != null && <EstadoError error={error} />}

          <DialogContentText variant="body2">
            Para arreglar una errata o mover a un alumno de grupo. No toca su asistencia, sus
            calificaciones ni su cobranza, y no cambia quién responde por él.
          </DialogContentText>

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
                : 'Como aparece en el acta de nacimiento. Es lo que ve su familia.'
            }
          />

          <TextField
            select
            fullWidth
            label="Grupo"
            value={gruposOrdenados.some((g) => g.id === grupoId) ? grupoId : ''}
            onChange={(e) => setGrupoId(e.target.value)}
            helperText={
              grupoElegido
                ? `Queda en ${NIVEL_LEGIBLE[grupoElegido.nivel]}, ciclo ${grupoElegido.ciclo.nombre}.`
                : 'Sin grupo no aparece en las listas de clase ni en el pase de lista.'
            }
          >
            <MenuItem value="">Sin grupo</MenuItem>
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

          {sinGrupoNuevo && (
            <Alert severity="warning">
              Lo estás dejando sin grupo. Deja de salir en las listas de clase y en el pase de lista
              hasta que se le asigne otro.
            </Alert>
          )}

          <Box>
            <FormControlLabel
              control={
                <Checkbox
                  checked={credencialAlterna}
                  onChange={(e) => setCredencialAlterna(e.target.checked)}
                />
              }
              label="Entra con credencial (código QR o tarjeta), además del rostro"
            />
            <Typography variant="caption" sx={{ display: 'block', color: 'var(--ae-texto-suave)' }}>
              La credencial es el plan B cuando el rostro no se puede usar: sin autorización del
              tutor, o el día que falla la cámara.
            </Typography>
          </Box>

          {preescolarSinCredencial && (
            <Alert severity="warning">
              <AlertTitle>En preescolar la credencial hace falta</AlertTitle>
              La cámara del torniquete está a la altura de un adulto y un niño pequeño no le llega.
              Sin credencial puede quedarse en la puerta.
            </Alert>
          )}
        </Stack>
      </DialogContent>

      <DialogActions>
        <Button onClick={onCerrar} disabled={enviando}>
          Cancelar
        </Button>
        <Button type="submit" variant="contained" disabled={enviando || sinCambio || !tenantId}>
          {enviando ? 'Guardando…' : 'Guardar'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
