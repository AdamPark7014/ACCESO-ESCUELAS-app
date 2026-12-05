'use client';

import * as React from 'react';
import Link from 'next/link';
import { Alert, Button, Stack, TextField } from '@mui/material';
import MailOutlineIcon from '@mui/icons-material/MailOutline';
import { accesoPublico } from '../../lib/api';
import { EntradaPublica } from '../entrada-publica';
import { EstadoError } from '../ui/estado-error';

/**
 * `/olvide` — pedir un enlace para restablecer la contraseña.
 *
 * **Contesta siempre lo mismo**, exista o no una cuenta con ese correo: la pantalla no puede servir
 * para averiguar quién trabaja en el colegio. El servidor ya responde igual; aquí tampoco se distingue
 * nada, y el único error que se enseña es el de la red o el del freno por IP (5 por minuto), que no
 * dicen nada de ninguna cuenta.
 */
export function PantallaOlvide() {
  const [email, setEmail] = React.useState('');
  const [enviando, setEnviando] = React.useState(false);
  const [enviado, setEnviado] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const correo = email.trim();
    if (!correo.includes('@') || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      await accesoPublico.olvide(correo);
      setEnviado(true);
    } catch (err) {
      setError(err);
    } finally {
      setEnviando(false);
    }
  }

  if (enviado) {
    return (
      <EntradaPublica
        titulo="Revisa tu correo"
        pie="Si no llega en unos minutos, revisa la carpeta de spam o pídele a administración del colegio que te mande una invitación nueva."
      >
        <Stack spacing={2}>
          <Alert severity="info" icon={<MailOutlineIcon />}>
            Si ese correo tiene una cuenta, te mandamos un enlace para elegir una contraseña nueva.
            Dura 30 minutos y sirve una sola vez.
          </Alert>
          <Button component={Link} href="/" variant="contained" size="large">
            Volver a entrar
          </Button>
          <Button
            size="large"
            onClick={() => {
              setEnviado(false);
              setEmail('');
            }}
          >
            Escribir otro correo
          </Button>
        </Stack>
      </EntradaPublica>
    );
  }

  return (
    <EntradaPublica
      titulo="¿Olvidaste tu contraseña?"
      descripcion="Escribe el correo con el que entras al panel y te mandamos un enlace para elegir una nueva."
      pie="Nadie de soporte te pedirá nunca tu contraseña."
    >
      <form onSubmit={enviar} noValidate>
        <Stack spacing={2}>
          {error != null && <EstadoError error={error} />}
          <TextField
            name="email"
            label="Correo"
            type="email"
            autoComplete="username"
            required
            autoFocus
            value={email}
            onChange={(ev) => setEmail(ev.target.value)}
          />
          <Button
            type="submit"
            variant="contained"
            size="large"
            disabled={enviando || !email.includes('@')}
          >
            {enviando ? 'Enviando…' : 'Mandarme el enlace'}
          </Button>
          <Button component={Link} href="/" size="small" sx={{ alignSelf: 'flex-start' }}>
            Volver a entrar
          </Button>
        </Stack>
      </form>
    </EntradaPublica>
  );
}
