'use client';

import * as React from 'react';
import Link from 'next/link';
import { Alert, AlertTitle, Button, Stack, Typography } from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import { accesoPublico, ErrorApi } from '../../lib/api';
import { leerTokenDelEnlace } from '../../lib/rutas-publicas';
import { CampoPassword, validarPassword } from '../../app/usuarios/_piezas/campo-password';
import { EntradaPublica } from '../entrada-publica';
import { EstadoError } from '../ui/estado-error';

/**
 * `/bienvenida` (invitación) y `/restablecer` (recuperación): las dos canjean un enlace de un solo
 * uso por una contraseña elegida por la persona.
 *
 * Lo que hace, en orden:
 *  1. Lee el token del enlace (fragmento `#token=` o `?token=`) y **limpia la barra de direcciones**.
 *  2. Pregunta al servidor si todavía sirve, ANTES de pedir la contraseña: nadie teclea veinte
 *     caracteres para enterarse al final de que el enlace venció.
 *  3. Pide la contraseña con el mismo campo que el resto del panel (ver, repetir, generar) y la manda.
 *  4. Dice lo que pasó y lleva a entrar. Si el enlace deja de servir en el camino, vuelve al paso de
 *     «ya no sirve» con la salida correcta (pedir otro).
 *
 * Todo lo que no sirve (no existe, ya se usó, venció) se dice igual: no se confirma nada a quien
 * adivina enlaces.
 */

type Tipo = 'INVITACION' | 'RECUPERACION';
type Fase = 'leyendo' | 'sin-enlace' | 'comprobando' | 'invalido' | 'elegir' | 'guardado';

const TEXTOS = {
  INVITACION: {
    tituloElegir: 'Elige tu contraseña',
    tituloInvalido: 'Esta invitación ya no sirve',
    descripcionInvalido:
      'Se usó, venció (duran tres días) o el colegio mandó otra más reciente. Pídele a administración que te la reenvíe. Si ya elegiste tu contraseña, entra al panel con ella.',
    tituloSinEnlace: 'Falta el enlace de tu invitación',
    descripcionSinEnlace:
      'Abre el enlace completo del correo de bienvenida. Si no lo tienes, pídele a administración del colegio que te reenvíe la invitación.',
    tituloGuardado: 'Listo: ya tienes contraseña',
    boton: 'Guardar mi contraseña',
  },
  RECUPERACION: {
    tituloElegir: 'Restablece tu contraseña',
    tituloInvalido: 'Este enlace ya no sirve',
    descripcionInvalido:
      'Los enlaces de recuperación duran 30 minutos y sirven una sola vez. Pide otro: llega al correo con el que entras.',
    tituloSinEnlace: 'Falta el enlace de recuperación',
    descripcionSinEnlace:
      'Abre el enlace completo del correo. Si no lo tienes, pide uno nuevo con tu correo.',
    tituloGuardado: 'Contraseña cambiada',
    boton: 'Cambiar mi contraseña',
  },
} as const;

export function PantallaEnlace({ tipo }: { tipo: Tipo }) {
  const [token, setToken] = React.useState<string | null>(null);
  const [leido, setLeido] = React.useState(false);
  const [fase, setFase] = React.useState<Fase>('leyendo');
  const [tipoReal, setTipoReal] = React.useState<Tipo>(tipo);
  const [quien, setQuien] = React.useState<{ nombre: string; correo: string } | null>(null);
  const [password, setPassword] = React.useState('');
  const [repetida, setRepetida] = React.useState('');
  const [enviando, setEnviando] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);
  const [cuentaActiva, setCuentaActiva] = React.useState(true);

  // 1. Leer el token una vez y limpiar la barra de direcciones. En desarrollo React monta dos
  // veces: la segunda ya no encuentra nada y no debe borrar lo que la primera leyó.
  React.useEffect(() => {
    const t = leerTokenDelEnlace(window.location);
    if (t) window.history.replaceState(null, '', window.location.pathname);
    setToken((previo) => previo ?? t);
    setLeido(true);
  }, []);

  // 2. Preguntar si todavía sirve.
  React.useEffect(() => {
    if (!leido) return;
    if (!token) {
      setFase('sin-enlace');
      return;
    }
    let vigente = true;
    setFase('comprobando');
    accesoPublico
      .comprobarEnlace(token)
      .then((r) => {
        if (!vigente) return;
        if (!r.valido) {
          setFase('invalido');
          return;
        }
        setTipoReal(r.tipo);
        setQuien({ nombre: r.nombre, correo: r.correo });
        setFase('elegir');
      })
      .catch((e: unknown) => {
        if (!vigente) return;
        setError(e);
        setFase('invalido');
      });
    return () => {
      vigente = false;
    };
  }, [leido, token]);

  const t = TEXTOS[tipoReal];
  const v = validarPassword(password, repetida);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !v.valida || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      const r = await accesoPublico.fijarPassword(token, password);
      setCuentaActiva(r.cuentaActiva);
      setPassword('');
      setRepetida('');
      setToken(null);
      setFase('guardado');
    } catch (err) {
      // El enlace dejó de servir en el camino (lo usó otra pestaña, venció): se dice, no se reintenta.
      if (err instanceof ErrorApi && err.status === 400 && /enlace/i.test(err.message)) {
        setError(null);
        setFase('invalido');
      } else {
        setError(err);
      }
    } finally {
      setEnviando(false);
    }
  }

  if (fase === 'leyendo' || fase === 'comprobando') {
    return (
      <EntradaPublica titulo="Un momento…" descripcion="Comprobando tu enlace.">
        <Typography role="status" variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
          Comprobando que el enlace sigue siendo válido…
        </Typography>
      </EntradaPublica>
    );
  }

  if (fase === 'sin-enlace' || fase === 'invalido') {
    const sinEnlace = fase === 'sin-enlace';
    return (
      <EntradaPublica
        titulo={sinEnlace ? t.tituloSinEnlace : t.tituloInvalido}
        descripcion={sinEnlace ? t.descripcionSinEnlace : t.descripcionInvalido}
      >
        {error != null && <EstadoError error={error} />}
        <Stack spacing={1.5}>
          <Button component={Link} href="/olvide" variant="contained" size="large">
            Pedir un enlace nuevo
          </Button>
          <Button component={Link} href="/" size="large">
            Entrar al panel
          </Button>
        </Stack>
      </EntradaPublica>
    );
  }

  if (fase === 'guardado') {
    return (
      <EntradaPublica titulo={t.tituloGuardado}>
        <Stack spacing={2}>
          <Alert severity="success" icon={<CheckCircleOutlineIcon />}>
            {tipoReal === 'INVITACION'
              ? 'Tu contraseña quedó guardada.'
              : 'Tu contraseña quedó cambiada y se cerraron las sesiones que tenías abiertas.'}
          </Alert>
          {!cuentaActiva && (
            <Alert severity="info">
              <AlertTitle>Tu cuenta todavía no está activa</AlertTitle>
              El colegio la enciende cuando esté todo listo. Hasta entonces no podrás entrar.
            </Alert>
          )}
          <Button component={Link} href="/" variant="contained" size="large">
            Entrar al panel
          </Button>
        </Stack>
      </EntradaPublica>
    );
  }

  return (
    <EntradaPublica
      titulo={t.tituloElegir}
      descripcion={
        quien ? (
          <>
            {tipoReal === 'INVITACION' ? `Hola, ${quien.nombre}. ` : ''}
            Será la contraseña de la cuenta <strong>{quien.correo}</strong>.
            {tipoReal === 'RECUPERACION' ? ' Al guardar se cierran las sesiones abiertas.' : ''}
          </>
        ) : undefined
      }
      pie="El enlace sirve una sola vez. Nadie del colegio ni de soporte te pedirá nunca tu contraseña."
    >
      <form onSubmit={guardar} noValidate>
        <Stack spacing={2}>
          {error != null && <EstadoError error={error} />}
          <CampoPassword
            valor={password}
            repetida={repetida}
            etiqueta="Contraseña nueva"
            autoFocus
            onCambiar={(p, r) => {
              setPassword(p);
              setRepetida(r);
            }}
          />
          <Button type="submit" variant="contained" size="large" disabled={!v.valida || enviando}>
            {enviando ? 'Guardando…' : t.boton}
          </Button>
        </Stack>
      </form>
    </EntradaPublica>
  );
}
