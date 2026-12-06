'use client';

import * as React from 'react';
import { Alert, AlertTitle, Button, Stack, TextField, Typography } from '@mui/material';
import KeyIcon from '@mui/icons-material/KeyOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { sesion } from '../../lib/api';
import {
  desafio,
  esCodigoRespaldoCompleto,
  formaDeCodigoRespaldo,
  mensajeDelSegundoPaso,
  verificarSegundoPaso,
} from '../../lib/dos-pasos';
import { EntradaPublica } from '../entrada-publica';
import { CampoCodigo } from './campo-codigo';

/**
 * `/verificar` — el segundo paso al entrar.
 *
 * Se llega desde el login cuando la contraseña estaba bien y la cuenta tiene la verificación en dos pasos: el servidor
 * no abrió sesión, entregó un desafío de 5 minutos (`lib/dos-pasos.ts`, `desafio`). Aquí se escribe el código de la
 * aplicación o, si se perdió el celular, un código de respaldo.
 *
 * Los intentos los frena el servidor (5 fallos bloquean la cuenta 15 minutos) y cada fallo queda en la bitácora; esta
 * pantalla solo dice lo que pasó con palabras.
 */

type Fase = 'leyendo' | 'sin-desafio' | 'codigo' | 'respaldo' | 'con-respaldo';

export function PantallaVerificar() {
  const [fase, setFase] = React.useState<Fase>('leyendo');
  const [codigo, setCodigo] = React.useState('');
  const [respaldo, setRespaldo] = React.useState('');
  const [enviando, setEnviando] = React.useState(false);
  const [mensaje, setMensaje] = React.useState<string | null>(null);
  const [quedan, setQuedan] = React.useState<number | null>(null);
  const [destino, setDestino] = React.useState('/');

  React.useEffect(() => {
    setFase(desafio.leer() ? 'codigo' : 'sin-desafio');
  }, []);

  function volverAEntrar() {
    desafio.borrar();
    window.location.assign('/');
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const dDesafio = desafio.leer();
    const conRespaldo = fase === 'respaldo';
    if (!dDesafio || enviando) return;
    if (conRespaldo ? !esCodigoRespaldoCompleto(respaldo) : codigo.length !== 6) return;
    setEnviando(true);
    setMensaje(null);
    try {
      const r = await verificarSegundoPaso(dDesafio, conRespaldo ? { respaldo: formaDeCodigoRespaldo(respaldo) } : { codigo });
      const adonde = desafio.destino();
      sesion.guardar(r.accessToken);
      desafio.borrar();
      if (conRespaldo) {
        // Entró sin su celular: lo más útil es decirle cuántos códigos le quedan antes de seguir.
        setQuedan(typeof r.respaldoRestantes === 'number' ? r.respaldoRestantes : null);
        setDestino(adonde);
        setFase('con-respaldo');
      } else {
        // Recarga completa: el guardián de la sesión arranca otra vez con el token nuevo.
        window.location.replace(adonde);
      }
    } catch (err) {
      const m = mensajeDelSegundoPaso(err, conRespaldo);
      setMensaje(m.texto);
      if (m.desafioVencido) {
        desafio.borrar();
        setFase('sin-desafio');
      }
    } finally {
      setEnviando(false);
    }
  }

  if (fase === 'leyendo') {
    return (
      <EntradaPublica titulo="Un momento…">
        <Typography role="status" variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
          Preparando la verificación…
        </Typography>
      </EntradaPublica>
    );
  }

  if (fase === 'sin-desafio') {
    return (
      <EntradaPublica
        titulo="Vuelve a escribir tu correo y tu contraseña"
        descripcion="Para verificar tu cuenta primero se escribe el correo y la contraseña. Si ya lo hiciste, pasaron más de 5 minutos."
      >
        <Stack spacing={2}>
          {mensaje ? (
            <Alert severity="warning" role="alert">
              {mensaje}
            </Alert>
          ) : null}
          <Button variant="contained" startIcon={<LockOutlinedIcon />} onClick={volverAEntrar}>
            Volver a entrar
          </Button>
        </Stack>
      </EntradaPublica>
    );
  }

  if (fase === 'con-respaldo') {
    const pocos = quedan !== null && quedan <= 3;
    return (
      <EntradaPublica titulo="Entraste con un código de respaldo">
        <Stack spacing={2}>
          <Alert severity={pocos ? 'warning' : 'info'}>
            <AlertTitle>
              {quedan === null
                ? 'Ese código ya no sirve otra vez'
                : quedan === 0
                  ? 'Ya no te quedan códigos de respaldo'
                  : `Te ${quedan === 1 ? 'queda 1 código' : `quedan ${quedan} códigos`} de respaldo`}
            </AlertTitle>
            Si cambiaste de celular, genera códigos nuevos desde <strong>Mi cuenta</strong> y vuelve a agregar tu cuenta
            en la aplicación.
          </Alert>
          <Button variant="contained" onClick={() => window.location.replace(destino)}>
            Seguir
          </Button>
        </Stack>
      </EntradaPublica>
    );
  }

  const conRespaldo = fase === 'respaldo';
  const listo = conRespaldo ? esCodigoRespaldoCompleto(respaldo) : codigo.length === 6;

  return (
    <EntradaPublica
      titulo={conRespaldo ? 'Escribe un código de respaldo' : 'Escribe el código de tu aplicación'}
      descripcion={
        conRespaldo
          ? 'Son 10 letras y números, como K7M2P-9XQ4T. Cada código sirve una sola vez.'
          : 'Abre Google Authenticator o Microsoft Authenticator en tu celular y escribe los 6 números de tu cuenta. Cambian cada 30 segundos.'
      }
      pie="Tienes 5 minutos desde que pusiste tu contraseña. Nadie del colegio ni de soporte te pedirá nunca este código."
    >
      <form onSubmit={enviar} noValidate>
        <Stack spacing={2}>
          {mensaje ? (
            <Alert severity="error" role="alert">
              {mensaje}
            </Alert>
          ) : null}
          {conRespaldo ? (
            <TextField
              id="respaldo-dos-pasos"
              name="respaldo"
              label="Código de respaldo"
              value={respaldo}
              onChange={(ev) => setRespaldo(formaDeCodigoRespaldo(ev.target.value))}
              autoFocus
              fullWidth
              inputProps={{ autoComplete: 'off', autoCapitalize: 'characters', spellCheck: false, maxLength: 16 }}
              sx={{
                '& input': {
                  fontFamily: 'var(--ae-fuente-mono)',
                  fontSize: 'var(--ae-texto-xl)',
                  fontWeight: 600,
                  letterSpacing: '0.12em',
                  textAlign: 'center',
                },
              }}
            />
          ) : (
            <CampoCodigo valor={codigo} onCambiar={setCodigo} autoFocus />
          )}
          <Button type="submit" variant="contained" startIcon={<LockOutlinedIcon />} disabled={!listo || enviando}>
            {enviando ? 'Comprobando…' : 'Entrar'}
          </Button>
          {/* A todo el ancho: en el teléfono tres botones apilados de anchos distintos se leen desordenados. */}
          <Button
            fullWidth
            startIcon={<KeyIcon />}
            onClick={() => {
              setMensaje(null);
              setFase(conRespaldo ? 'codigo' : 'respaldo');
            }}
          >
            {conRespaldo ? 'Usar el código de mi aplicación' : 'Usar un código de respaldo'}
          </Button>
          <Button fullWidth color="inherit" size="small" onClick={volverAEntrar}>
            Volver a escribir mi contraseña
          </Button>
        </Stack>
      </form>
    </EntradaPublica>
  );
}
