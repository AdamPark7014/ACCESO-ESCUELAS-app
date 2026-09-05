'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Autocomplete,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from '@mui/material';

import { EstadoError } from '../../../components/ui';
import { correccionesDelExpediente } from '../../../lib/api';
import { PARENTESCOS, type FilaFamilia, type HijoDelCenso, type TutorDelCenso } from './censo';

/* ══════════════════════════════════════════════════════════════════════════
   CORREGIR SIN MIEDO

   Hasta hoy un alta equivocada solo se arreglaba con una **solicitud ARCO**,
   que es el procedimiento legal por el que un padre exige la rectificación de
   sus datos: plazos hábiles, resolución motivada y acta. Usar eso como botón de
   deshacer porque la secretaria escribió «Rodrígez» es absurdo, y el efecto
   real era que nadie corregía nada: el padrón acumulaba erratas.

   La API publica los PATCH desde hace un día. Esto los pone en pantalla.

   ── La trampa del correo ──

   `PATCH .../tutores/:id` con un correo nuevo, en un tutor **con cuenta**, le
   cambia también el inicio de sesión. El servidor lo dice en la respuesta
   (`correoDeAccesoCambio` y `correoAnterior`) precisamente para que se le pueda
   avisar. Si no se le avisa, el papá intenta entrar con el de siempre, no
   puede, y nadie en el colegio sabe por qué. Por eso el diálogo lo advierte
   antes de guardar y lo repite con los dos correos después.
   ══════════════════════════════════════════════════════════════════════════ */

/* ── Renombrar la familia ────────────────────────────────────────────────── */

export function EditarFamilia({
  familia,
  tenantId,
  onCerrar,
  onGuardada,
}: {
  familia: FilaFamilia | null;
  tenantId: string | null;
  onCerrar: () => void;
  onGuardada: (texto: string) => void;
}) {
  const [nombre, setNombre] = React.useState('');
  const [enviando, setEnviando] = React.useState(false);
  const [intento, setIntento] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);

  const familiaId = familia?.id ?? null;

  React.useEffect(() => {
    if (!familia) return;
    setNombre(familia.nombre);
    setIntento(false);
    setError(null);
    // Solo al cambiar de familia: reescribir el campo en cada repintado borraría
    // lo que la persona está tecleando.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [familiaId]);

  const corto = nombre.trim().length < 3;
  const sinCambio = nombre.trim() === (familia?.nombre ?? '');

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setIntento(true);
    if (corto || sinCambio || !tenantId || !familiaId || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      await correccionesDelExpediente.renombrarFamilia(tenantId, familiaId, nombre.trim());
      onGuardada(`La familia ahora se llama ${nombre.trim()}.`);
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
      maxWidth="xs"
      aria-labelledby="editar-familia-titulo"
      PaperProps={{ component: 'form', onSubmit: enviar }}
    >
      <DialogTitle id="editar-familia-titulo">Corregir el nombre de la familia</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {error != null && <EstadoError error={error} />}
          <DialogContentText variant="body2">
            Solo cambia cómo se lee en las listas. Los hijos, los adultos y el historial se quedan
            donde están.
          </DialogContentText>
          <TextField
            autoFocus
            required
            fullWidth
            label="Nombre de la familia"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            error={intento && corto}
            helperText={intento && corto ? 'Escribe al menos tres letras.' : ' '}
          />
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

/* ── Corregir un adulto ──────────────────────────────────────────────────── */

export function EditarTutor({
  tutor,
  tenantId,
  onCerrar,
  onGuardado,
}: {
  tutor: TutorDelCenso | null;
  tenantId: string | null;
  onCerrar: () => void;
  onGuardado: (texto: string) => void;
}) {
  const [nombre, setNombre] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [telefono, setTelefono] = React.useState('');
  const [enviando, setEnviando] = React.useState(false);
  const [intento, setIntento] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);

  const tutorId = tutor?.id ?? null;

  React.useEffect(() => {
    if (!tutor) return;
    setNombre(tutor.nombre);
    setEmail(tutor.email);
    setTelefono(tutor.telefono ?? '');
    setIntento(false);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tutorId]);

  const nombreCorto = nombre.trim().length < 3;
  const correoMal = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const invalido = nombreCorto || correoMal;

  const tieneCuenta = Boolean(tutor && (tutor.conPortal || tutor.portalDesactivado));
  const cambiaElCorreo = tutor !== null && email.trim() !== tutor.email;
  const sinCambio =
    tutor !== null &&
    nombre.trim() === tutor.nombre &&
    email.trim() === tutor.email &&
    telefono.trim() === (tutor.telefono ?? '');

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setIntento(true);
    if (invalido || sinCambio || !tenantId || !tutor || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      const r = await correccionesDelExpediente.corregirTutor(
        tenantId,
        tutor.familiaId,
        tutor.id,
        {
          nombre: nombre.trim(),
          email: email.trim(),
          // Cadena vacía borra el teléfono, que es lo que el servidor documenta.
          telefono: telefono.trim() === '' ? null : telefono.trim(),
        },
      );
      onGuardado(
        r.correoDeAccesoCambio && r.correoAnterior
          ? `${r.tutor.nombre} entra ahora con ${r.tutor.email}. Antes entraba con ${r.correoAnterior}: avísale o no va a poder entrar.`
          : `${r.tutor.nombre} quedó corregido.`,
      );
    } catch (err) {
      setError(err);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog
      open={tutor !== null}
      onClose={enviando ? undefined : onCerrar}
      fullWidth
      maxWidth="sm"
      aria-labelledby="editar-tutor-titulo"
      PaperProps={{ component: 'form', onSubmit: enviar }}
    >
      <DialogTitle id="editar-tutor-titulo" sx={{ pb: 1 }}>
        Corregir los datos del adulto
        {tutor && (
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            {tutor.nombre} · {tutor.familiaNombre}
          </Typography>
        )}
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5}>
          {error != null && <EstadoError error={error} />}

          <DialogContentText variant="body2">
            Para arreglar una errata del alta. No borra nada y no afecta a sus hijos.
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
                ? 'Hace falta un correo válido.'
                : tieneCuenta
                  ? 'Es también el correo con el que entra al portal.'
                  : 'Será el correo con el que entre al portal si algún día se le da acceso.'
            }
          />

          <TextField
            fullWidth
            label="Teléfono"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            helperText="Es a quien llama la caseta. Déjalo vacío para borrarlo."
          />

          {tieneCuenta && cambiaElCorreo && (
            <Alert severity="warning">
              <AlertTitle>Le cambias también el inicio de sesión</AlertTitle>
              {tutor?.nombre} tiene cuenta de portal. A partir de que guardes, entra con{' '}
              <strong>{email.trim() || '—'}</strong> y ya no con{' '}
              <strong>{tutor?.email}</strong>. La contraseña no cambia. Avísale, o la próxima vez
              que lo intente no va a poder entrar.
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

/* ── Corregir un vínculo tutor–alumno ────────────────────────────────────── */

export interface VinculoAEditar {
  tutor: TutorDelCenso;
  hijo: HijoDelCenso;
  parentesco: string;
  puedeConsentir: boolean;
}

export function EditarVinculo({
  vinculo,
  tenantId,
  onCerrar,
  onGuardado,
}: {
  vinculo: VinculoAEditar | null;
  tenantId: string | null;
  onCerrar: () => void;
  onGuardado: (texto: string) => void;
}) {
  const [parentesco, setParentesco] = React.useState('');
  const [puedeConsentir, setPuedeConsentir] = React.useState(true);
  const [enviando, setEnviando] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);

  const clave = vinculo ? `${vinculo.tutor.id}|${vinculo.hijo.id}` : null;

  React.useEffect(() => {
    if (!vinculo) return;
    setParentesco(vinculo.parentesco);
    setPuedeConsentir(vinculo.puedeConsentir);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);

  /* Quitarle la facultad al ÚLTIMO que la tenía deja al menor sin nadie que
     pueda autorizar su rostro. El servidor lo acepta —es una decisión del
     colegio, no un error— pero la consecuencia hay que verla antes. */
  const eraElUnicoQuePuede =
    vinculo !== null &&
    vinculo.puedeConsentir &&
    !puedeConsentir &&
    vinculo.hijo.tutores.filter((r) => r.puedeConsentir).length === 1;

  const sinCambio =
    vinculo !== null &&
    parentesco.trim() === vinculo.parentesco &&
    puedeConsentir === vinculo.puedeConsentir;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (sinCambio || !tenantId || !vinculo || enviando || parentesco.trim() === '') return;
    setEnviando(true);
    setError(null);
    try {
      await correccionesDelExpediente.corregirRelacion(
        tenantId,
        vinculo.tutor.familiaId,
        vinculo.tutor.id,
        vinculo.hijo.id,
        { parentesco: parentesco.trim(), puedeConsentir },
      );
      onGuardado(
        `${vinculo.tutor.nombre} queda como ${parentesco.trim()} de ${vinculo.hijo.nombre}.`,
      );
    } catch (err) {
      setError(err);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog
      open={vinculo !== null}
      onClose={enviando ? undefined : onCerrar}
      fullWidth
      maxWidth="sm"
      aria-labelledby="editar-vinculo-titulo"
      PaperProps={{ component: 'form', onSubmit: enviar }}
    >
      <DialogTitle id="editar-vinculo-titulo" sx={{ pb: 1 }}>
        Corregir el vínculo
        {vinculo && (
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            {vinculo.tutor.nombre} y {vinculo.hijo.nombre}
          </Typography>
        )}
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5}>
          {error != null && <EstadoError error={error} />}

          <DialogContentText variant="body2">
            Cambia cómo se presenta en la puerta y si puede firmar por el menor. No rompe el
            vínculo: para eso está «Desvincular».
          </DialogContentText>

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
                helperText="Cómo se presenta en la puerta: «madre», «abuelo», «tutor legal»."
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
              Márcalo solo para quien ejerza la patria potestad o la tutela legal.
            </Typography>
          </div>

          {eraElUnicoQuePuede && (
            <Alert severity="warning">
              <AlertTitle>{vinculo?.hijo.nombre} se queda sin nadie que pueda autorizar</AlertTitle>
              Es el único de sus adultos con esa facultad. Si se la quitas, nadie podrá firmar el
              uso de su rostro y el menor tendrá que entrar con credencial hasta que otro adulto la
              tenga.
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
