'use client';

import * as React from 'react';
import {
  Alert,
  Autocomplete,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import VisibilityIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffOutlined';

import { EstadoError } from '../../../components/ui';
import { MINIMO_PASSWORD, gobiernoFamilias } from '../../../lib/api';
import { PARENTESCOS, nivelLegible, type FilaFamilia } from './censo';

/* ══════════════════════════════════════════════════════════════════════════
   LOS TRES FORMULARIOS DE FAMILIAS

   Eran tres tarjetas apiladas y siempre visibles, cada una con su propio
   desplegable de familia, y las tres compartían el MISMO estado `familiaId`:
   elegir familia en «Nuevo tutor» cambiaba también la de «Vincular», sin que
   se notara. Encima, el alta del alumno no estaba aquí sino en otra pantalla,
   y el puente entre las dos era una línea que decía «familiaId cmtn… — úsalo
   al crear alumnos (POST /tenants/:id/alumnos)».

   Ahora los tres cuelgan de una familia concreta —la de la ficha abierta—, así
   que ninguno vuelve a preguntar cuál es: ya se sabe. Y el alta del alumno es
   un botón que abre Alumnos con esa familia elegida. Nadie copia nada.
   ══════════════════════════════════════════════════════════════════════════ */

/* ── Nueva familia ───────────────────────────────────────────────────────── */

export function NuevaFamilia({
  abierto,
  tenantId,
  onCerrar,
  onCreada,
}: {
  abierto: boolean;
  tenantId: string | null;
  onCerrar: () => void;
  onCreada: (nombre: string) => void;
}) {
  const [nombre, setNombre] = React.useState('');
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

  React.useEffect(() => {
    if (!abierto) return;
    setNombre('');
    setError(null);
    setIntento(false);
  }, [abierto]);

  const corto = nombre.trim().length < 3;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setIntento(true);
    if (corto || !tenantId || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      await gobiernoFamilias.crear(tenantId, nombre.trim());
      onCreada(nombre.trim());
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
      maxWidth="xs"
      aria-labelledby="nueva-familia-titulo"
      PaperProps={{ component: 'form', onSubmit: enviar }}
    >
      <DialogTitle id="nueva-familia-titulo">Crear una familia</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {error != null && <EstadoError error={error} />}
          <DialogContentText variant="body2">
            La familia es la carpeta: dentro van los hijos que estudian aquí y los adultos que
            responden por ellos. La colegiatura se cobra a la familia, no a cada niño por separado.
          </DialogContentText>
          <TextField
            autoFocus
            required
            fullWidth
            label="Nombre de la familia"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            error={intento && corto}
            helperText={
              intento && corto
                ? 'Escribe al menos tres letras.'
                : 'Lo habitual es «Familia» y los apellidos: «Familia Rodríguez Reyes».'
            }
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar} disabled={enviando}>
          Cancelar
        </Button>
        <Button type="submit" variant="contained" disabled={enviando || !tenantId}>
          {enviando ? 'Creando…' : 'Crear familia'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/* ── Nuevo tutor ─────────────────────────────────────────────────────────── */

export function NuevoTutor({
  familia,
  tenantId,
  onCerrar,
  onCreado,
}: {
  /** `null` cierra el diálogo. Siempre cuelga de una familia concreta. */
  familia: FilaFamilia | null;
  tenantId: string | null;
  onCerrar: () => void;
  onCreado: (nombre: string) => void;
}) {
  const [nombre, setNombre] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [telefono, setTelefono] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [verPassword, setVerPassword] = React.useState(false);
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

  const familiaId = familia?.id ?? null;

  React.useEffect(() => {
    if (!familiaId) return;
    setNombre('');
    setEmail('');
    setTelefono('');
    setPassword('');
    setVerPassword(false);
    setError(null);
    setIntento(false);
  }, [familiaId]);

  const nombreCorto = nombre.trim().length < 3;
  const correoMal = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const claveCorta = password.length < MINIMO_PASSWORD;
  const invalido = nombreCorto || correoMal || claveCorta;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setIntento(true);
    if (invalido || !tenantId || !familiaId || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      await gobiernoFamilias.crearTutor(tenantId, familiaId, {
        nombre: nombre.trim(),
        email: email.trim(),
        telefono: telefono.trim() || undefined,
        password,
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
      open={familia !== null}
      onClose={enviando ? undefined : onCerrar}
      fullWidth
      maxWidth="sm"
      aria-labelledby="nuevo-tutor-titulo"
      PaperProps={{ component: 'form', onSubmit: enviar }}
    >
      <DialogTitle id="nuevo-tutor-titulo">
        Agregar un adulto a {familia?.nombre ?? 'la familia'}
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5}>
          {error != null && <EstadoError error={error} />}
          <DialogContentText variant="body2">
            Queda registrado como adulto responsable y se le abre el acceso al portal de familia en
            el mismo paso: ahí verá las entradas y salidas de sus hijos, autorizará el uso del
            rostro y pagará la colegiatura.
          </DialogContentText>

          <TextField
            autoFocus
            required
            fullWidth
            label="Nombre completo"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            error={intento && nombreCorto}
            helperText={intento && nombreCorto ? 'Escribe el nombre y los apellidos.' : ' '}
          />

          <TextField
            required
            fullWidth
            type="email"
            label="Correo"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={intento && correoMal}
            helperText={
              intento && correoMal
                ? 'Hace falta un correo válido: es con lo que entra al portal.'
                : 'Con este correo entra al portal. Debe ser suyo y no repetirse con el de otro adulto.'
            }
          />

          <TextField
            fullWidth
            label="Teléfono"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            helperText="Opcional, pero es a quien llama la caseta si pasa algo con su hijo."
          />

          <TextField
            required
            fullWidth
            type={verPassword ? 'text' : 'password'}
            label="Contraseña temporal"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={intento && claveCorta}
            autoComplete="new-password"
            InputProps={{
              endAdornment: (
                <InputAdornment position="end">
                  <IconButton
                    edge="end"
                    onClick={() => setVerPassword((v) => !v)}
                    aria-label={verPassword ? 'Ocultar la contraseña' : 'Ver la contraseña'}
                  >
                    {verPassword ? <VisibilityOffIcon /> : <VisibilityIcon />}
                  </IconButton>
                </InputAdornment>
              ),
            }}
            helperText={
              intento && claveCorta
                ? `Al menos ${MINIMO_PASSWORD} caracteres: es lo que exige el sistema.`
                : `Al menos ${MINIMO_PASSWORD} caracteres. Se la entregas en mano y él la cambia al entrar.`
            }
          />

          <Alert severity="warning">
            Esta contraseña no se puede volver a consultar después: apúntala ahora para
            entregársela. Si se pierde, hay que restablecerla desde la administración de cuentas.
          </Alert>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar} disabled={enviando}>
          Cancelar
        </Button>
        <Button type="submit" variant="contained" disabled={enviando || !tenantId}>
          {enviando ? 'Guardando…' : 'Agregar y dar acceso'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/* ── Vincular tutor con alumno ───────────────────────────────────────────── */

export function VincularTutor({
  familia,
  tenantId,
  onCerrar,
  onVinculado,
}: {
  familia: FilaFamilia | null;
  tenantId: string | null;
  onCerrar: () => void;
  onVinculado: (texto: string) => void;
}) {
  const [tutorId, setTutorId] = React.useState('');
  const [alumnoId, setAlumnoId] = React.useState('');
  const [parentesco, setParentesco] = React.useState<string>('madre');
  const [puedeConsentir, setPuedeConsentir] = React.useState(true);
  const [enviando, setEnviando] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);

  const familiaId = familia?.id ?? null;

  React.useEffect(() => {
    if (!familiaId) return;
    setTutorId('');
    setAlumnoId('');
    setParentesco('madre');
    setPuedeConsentir(true);
    setError(null);
  }, [familiaId]);

  const tutor = familia?.tutores.find((t) => t.id === tutorId) ?? null;
  const hijo = familia?.hijos.find((h) => h.id === alumnoId) ?? null;
  // Vincular dos veces al mismo par responde 409 desde el servidor. Se ve
  // venir con lo que ya está en pantalla, así que se dice antes de enviar.
  const yaVinculados = Boolean(hijo && tutor && hijo.tutores.some((r) => r.id === tutor.id));
  const invalido = !tutor || !hijo || yaVinculados;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (invalido || !tenantId || !familiaId || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      await gobiernoFamilias.vincular(tenantId, familiaId, {
        tutorId: tutor.id,
        alumnoId: hijo.id,
        parentesco: parentesco.trim() || 'tutor legal',
        puedeConsentir,
      });
      onVinculado(`${tutor.nombre} quedó como ${parentesco.trim()} de ${hijo.nombre}.`);
    } catch (err) {
      setError(err);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog
      open={familia !== null}
      onClose={enviando ? undefined : onCerrar}
      fullWidth
      maxWidth="sm"
      aria-labelledby="vincular-titulo"
      PaperProps={{ component: 'form', onSubmit: enviar }}
    >
      <DialogTitle id="vincular-titulo">Decir quién responde por un hijo</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5}>
          {error != null && <EstadoError error={error} />}

          {familia?.sinTutores || familia?.sinHijos ? (
            <Alert severity="info">
              {familia.sinTutores
                ? 'Esta familia todavía no tiene ningún adulto registrado. Agrégalo primero.'
                : 'Esta familia todavía no tiene ningún hijo dado de alta en el colegio.'}
            </Alert>
          ) : (
            <>
              <DialogContentText variant="body2">
                Estar en la misma familia no basta: hay que decir quién responde por cada niño. De
                aquí sale a quién llama la caseta y quién puede autorizar el uso de su rostro.
              </DialogContentText>

              <TextField
                select
                required
                fullWidth
                autoFocus
                label="Adulto"
                value={tutorId}
                onChange={(e) => setTutorId(e.target.value)}
              >
                {(familia?.tutores ?? []).map((t) => (
                  <MenuItem key={t.id} value={t.id}>
                    {t.nombre}
                  </MenuItem>
                ))}
              </TextField>

              <TextField
                select
                required
                fullWidth
                label="Hijo"
                value={alumnoId}
                onChange={(e) => setAlumnoId(e.target.value)}
              >
                {(familia?.hijos ?? []).map((h) => (
                  <MenuItem key={h.id} value={h.id}>
                    {h.nombre} · {h.grupo || nivelLegible(h.nivel)}
                  </MenuItem>
                ))}
              </TextField>

              {yaVinculados && (
                <Alert severity="info">
                  {tutor?.nombre} ya figura como {hijo?.tutores.find((r) => r.id === tutor?.id)?.parentesco} de{' '}
                  {hijo?.nombre}. Elige otra pareja.
                </Alert>
              )}

              <Autocomplete
                freeSolo
                options={PARENTESCOS as readonly string[]}
                value={parentesco}
                onChange={(_, v) => setParentesco(v ?? '')}
                onInputChange={(_, v) => setParentesco(v)}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    required
                    label="Parentesco"
                    helperText="Cómo se presenta en la puerta: «madre», «abuelo», «tutor legal». Si no está en la lista, escríbelo."
                  />
                )}
              />

              <div>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={puedeConsentir}
                      onChange={(e) => setPuedeConsentir(e.target.checked)}
                    />
                  }
                  label="Puede autorizar el uso del rostro de este menor"
                />
                <Typography variant="caption" sx={{ display: 'block', color: 'var(--ae-texto-suave)' }}>
                  Márcalo solo para quien ejerza la patria potestad o la tutela legal. Una abuela
                  que recoge al niño necesita estar aquí para que la caseta la reconozca, pero no
                  para firmar el uso de sus datos biométricos.
                </Typography>
              </div>
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar} disabled={enviando}>
          Cancelar
        </Button>
        <Button
          type="submit"
          variant="contained"
          disabled={enviando || invalido || !tenantId}
        >
          {enviando ? 'Guardando…' : 'Vincular'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
