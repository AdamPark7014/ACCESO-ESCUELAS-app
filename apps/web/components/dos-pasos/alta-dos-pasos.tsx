'use client';

import * as React from 'react';
import Link from 'next/link';
import { Alert, AlertTitle, Box, Button, Chip, Skeleton, Stack, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBackOutlined';
import ArrowForwardIcon from '@mui/icons-material/ArrowForwardOutlined';
import CheckCircleIcon from '@mui/icons-material/CheckCircleOutline';
import ContentCopyIcon from '@mui/icons-material/ContentCopyOutlined';
import LogoutIcon from '@mui/icons-material/LogoutOutlined';
import PhoneLockIcon from '@mui/icons-material/PhonelinkLockOutlined';
import { sesion } from '../../lib/api';
import {
  agruparClave,
  dosPasos,
  mensajeDelCodigoDeLaApp,
  type EstadoDosPasos,
  type InicioDosPasos,
} from '../../lib/dos-pasos';
import { matrizQr } from '../../lib/qr';
import { useUsuario } from '../sesion-guard';
import { EntradaPublica } from '../entrada-publica';
import { EstadoError } from '../ui/estado-error';
import { useAviso } from '../ui';
import { CampoCodigo } from './campo-codigo';
import { CodigoQr } from './codigo-qr';
import { CodigosDeRespaldo } from './codigos-de-respaldo';

/**
 * `/cuenta/dos-pasos` — la verificación en dos pasos, guiada.
 *
 * Pensada para una directora de 60 años que no sabe qué es un «TOTP» y no tiene por qué saberlo: tres pasos, uno por
 * pantalla, con el nombre de la aplicación, qué tocar en ella y qué escribir aquí. Sin siglas. Al terminar, los 10
 * códigos de respaldo (por si pierde el teléfono) y una confirmación en palabras.
 *
 *   1. Instalar una aplicación (Google Authenticator o Microsoft Authenticator).
 *   2. Escanear el cuadro (QR) o, si no se puede, escribir la clave a mano.
 *   3. Escribir los 6 números que muestra la aplicación.
 *   4. Guardar los códigos de respaldo (se enseñan una sola vez).
 *   5. Confirmación.
 *
 * Si la cuenta ya la tiene, la pantalla es otra: estado y «códigos de respaldo nuevos» (pide un código de la
 * aplicación, que es lo que prueba que quien pide los códigos tiene el teléfono).
 *
 * Cuando el colegio la exige (`obligatorio`), no se ofrece «ahora no»: la API tampoco deja entrar a otra cosa.
 */

type Fase =
  | 'cargando'
  | 'error'
  | 'no-disponible'
  | 'paso1'
  | 'paso2'
  | 'paso3'
  | 'respaldo'
  | 'listo'
  | 'activa'
  | 'regenerar';

const APPS = [
  { nombre: 'Google Authenticator', donde: 'App Store (iPhone) o Play Store (Android)' },
  { nombre: 'Microsoft Authenticator', donde: 'App Store (iPhone) o Play Store (Android)' },
];

function IndicadorDePasos({ actual }: { actual: 1 | 2 | 3 }) {
  return (
    <Box>
      <Typography variant="body1" component="p" sx={{ fontWeight: 700 }}>
        Paso {actual} de 3
      </Typography>
      <Box aria-hidden sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 0.5, mt: 1 }}>
        {[1, 2, 3].map((n) => (
          <Box key={n} sx={{ height: 4, borderRadius: 1, bgcolor: n <= actual ? 'var(--ae-primario)' : 'var(--ae-borde)' }} />
        ))}
      </Box>
    </Box>
  );
}

function ErrorDelCodigo({ error }: { error: unknown }) {
  const texto = mensajeDelCodigoDeLaApp(error);
  return texto ? (
    <Alert severity="error" role="alert">
      {texto}
    </Alert>
  ) : (
    <EstadoError error={error} />
  );
}

export function AltaDosPasos() {
  const usuario = useUsuario();
  const aviso = useAviso();
  const correo = usuario?.email ?? '';

  const [fase, setFase] = React.useState<Fase>('cargando');
  const [estado, setEstado] = React.useState<EstadoDosPasos | null>(null);
  const [inicio, setInicio] = React.useState<InicioDosPasos | null>(null);
  const [codigo, setCodigo] = React.useState('');
  const [codigos, setCodigos] = React.useState<string[]>([]);
  const [guardados, setGuardados] = React.useState(false);
  const [origen, setOrigen] = React.useState<'alta' | 'regenerar'>('alta');
  const [enviando, setEnviando] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);

  const cargarEstado = React.useCallback(async () => {
    try {
      const e = await dosPasos.estado();
      setEstado(e);
      setFase(e.activo ? 'activa' : e.disponible ? 'paso1' : 'no-disponible');
    } catch (err) {
      setError(err);
      setFase('error');
    }
  }, []);

  React.useEffect(() => {
    void cargarEstado();
  }, [cargarEstado]);

  // Los códigos de respaldo no se vuelven a poder leer: si cierran la pestaña sin guardarlos, se avisa.
  React.useEffect(() => {
    if (fase !== 'respaldo' || guardados) return;
    const avisar = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [fase, guardados]);

  const matriz = React.useMemo(() => {
    if (!inicio) return null;
    try {
      return matrizQr(inicio.otpauth);
    } catch {
      // Una dirección demasiado larga para el generador: queda la clave para escribirla a mano.
      return null;
    }
  }, [inicio]);

  const obligatorio = estado?.obligatorio ?? false;
  const destinoFinal = obligatorio ? '/' : '/cuenta';

  async function empezarPaso2() {
    setError(null);
    if (inicio) {
      setFase('paso2');
      return;
    }
    setEnviando(true);
    try {
      setInicio(await dosPasos.iniciar());
      setFase('paso2');
    } catch (err) {
      setError(err);
    } finally {
      setEnviando(false);
    }
  }

  async function activar(e: React.FormEvent) {
    e.preventDefault();
    if (codigo.length !== 6 || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      const r = await dosPasos.confirmar(codigo);
      setCodigos(r.codigosRespaldo);
      setOrigen('alta');
      setGuardados(false);
      setCodigo('');
      setFase('respaldo');
    } catch (err) {
      setError(err);
    } finally {
      setEnviando(false);
    }
  }

  async function regenerar(e: React.FormEvent) {
    e.preventDefault();
    if (codigo.length !== 6 || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      const r = await dosPasos.regenerar(codigo);
      setCodigos(r.codigosRespaldo);
      setOrigen('regenerar');
      setGuardados(false);
      setCodigo('');
      setFase('respaldo');
    } catch (err) {
      setError(err);
    } finally {
      setEnviando(false);
    }
  }

  async function copiarClave() {
    if (!inicio) return;
    try {
      await navigator.clipboard.writeText(inicio.secreto);
      aviso.exito('Clave copiada.');
    } catch {
      aviso.aviso('Tu navegador no dejó copiar. Escríbela a mano.');
    }
  }

  function cerrarSesion() {
    sesion.cerrar();
    window.location.href = '/';
  }

  function terminarRespaldo() {
    if (origen === 'alta') {
      setFase('listo');
    } else {
      setFase('cargando');
      void cargarEstado();
    }
  }

  const pieDeSalida = obligatorio ? (
    <Button startIcon={<LogoutIcon />} color="inherit" onClick={cerrarSesion} sx={{ alignSelf: 'flex-start' }}>
      Cerrar sesión
    </Button>
  ) : (
    <Button component={Link} href="/cuenta" color="inherit" sx={{ alignSelf: 'flex-start' }}>
      Ahora no, volver a Mi cuenta
    </Button>
  );

  const avisoObligatorio = obligatorio ? (
    <Alert severity="info">Tu colegio pide este paso para tu cuenta. Son 3 pasos y toman unos 3 minutos.</Alert>
  ) : null;

  /* ── Cargando / error / no disponible ─────────────────────────────────── */

  if (fase === 'cargando') {
    return (
      <EntradaPublica titulo="Un momento…" ancho={600}>
        {/* La tarjeta va centrada en vertical: si la carga mide poco, el paso 1 la estira y la página brinca
            (capataz `salto-de-diseno`, CLS 0.116). Los esqueletos reservan un alto parecido al del paso 1. */}
        <Stack spacing={2.5} sx={{ minHeight: { sm: 480 } }}>
          <Typography role="status" variant="body1" sx={{ color: 'var(--ae-texto-suave)' }}>
            Comprobando tu cuenta…
          </Typography>
          <Skeleton variant="rounded" height={4} />
          <Skeleton variant="rounded" height={48} />
          <Skeleton variant="rounded" height={82} />
          <Skeleton variant="rounded" height={82} />
          <Skeleton variant="rounded" height={44} width={220} />
        </Stack>
      </EntradaPublica>
    );
  }

  if (fase === 'error') {
    return (
      <EntradaPublica titulo="No pudimos abrir esta pantalla" ancho={600}>
        <Stack spacing={2}>
          <EstadoError error={error} onReintentar={() => void cargarEstado()} />
          <Button component={Link} href="/cuenta" color="inherit" sx={{ alignSelf: 'flex-start' }}>
            Volver a Mi cuenta
          </Button>
        </Stack>
      </EntradaPublica>
    );
  }

  if (fase === 'no-disponible') {
    return (
      <EntradaPublica
        titulo="Esta cuenta no usa la verificación en dos pasos"
        descripcion="Se pide solo a administración, dirección y personal de oficina."
        ancho={600}
      >
        <Button component={Link} href="/cuenta" variant="contained" sx={{ alignSelf: 'flex-start' }}>
          Volver a Mi cuenta
        </Button>
      </EntradaPublica>
    );
  }

  /* ── La cuenta ya la tiene ────────────────────────────────────────────── */

  if (fase === 'activa' && estado) {
    const quedan = estado.respaldoRestantes;
    const pocos = quedan <= 3;
    return (
      <EntradaPublica titulo="Tu cuenta está protegida" descripcion="Al entrar escribes tu contraseña y los 6 números de tu aplicación." ancho={600}>
        <Stack spacing={2.5}>
          <Stack direction="row" spacing={1} alignItems="center">
            <Chip color="success" icon={<CheckCircleIcon />} label="Verificación en dos pasos activada" />
          </Stack>
          <Alert severity={pocos ? 'warning' : 'info'}>
            <AlertTitle>
              {quedan === 0
                ? 'No te quedan códigos de respaldo'
                : `Te ${quedan === 1 ? 'queda 1 código' : `quedan ${quedan} códigos`} de respaldo`}
            </AlertTitle>
            {pocos
              ? 'Genera códigos nuevos ahora: si pierdes el celular sin ellos, administración tendrá que restablecer tu cuenta.'
              : 'Sirven si pierdes o cambias de celular. Cada uno funciona una sola vez.'}
          </Alert>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <Button
              variant="contained"
              onClick={() => {
                setError(null);
                setCodigo('');
                setFase('regenerar');
              }}
            >
              Generar códigos de respaldo nuevos
            </Button>
            <Button component={Link} href="/cuenta" color="inherit">
              Volver a Mi cuenta
            </Button>
          </Stack>
        </Stack>
      </EntradaPublica>
    );
  }

  if (fase === 'regenerar') {
    return (
      <EntradaPublica
        titulo="Escribe los 6 números de tu aplicación"
        descripcion="Es la prueba de que el celular está contigo. Los códigos de respaldo anteriores dejan de servir."
        ancho={600}
      >
        <form onSubmit={regenerar} noValidate>
          <Stack spacing={2.5}>
            {error != null && <ErrorDelCodigo error={error} />}
            <CampoCodigo valor={codigo} onCambiar={setCodigo} autoFocus ayuda="Abre tu aplicación y escribe el número que se ve ahora." />
            <Stack direction={{ xs: 'column-reverse', sm: 'row' }} spacing={1.5}>
              <Button color="inherit" startIcon={<ArrowBackIcon />} onClick={() => setFase('activa')}>
                Atrás
              </Button>
              <Button type="submit" variant="contained" disabled={codigo.length !== 6 || enviando}>
                {enviando ? 'Generando…' : 'Generar códigos nuevos'}
              </Button>
            </Stack>
          </Stack>
        </form>
      </EntradaPublica>
    );
  }

  /* ── Alta ─────────────────────────────────────────────────────────────── */

  if (fase === 'paso1') {
    return (
      <EntradaPublica titulo="Instala una aplicación en tu celular" ancho={600}>
        <Stack spacing={2.5}>
          <IndicadorDePasos actual={1} />
          {avisoObligatorio}
          <Typography variant="body1">
            La aplicación te da un número nuevo cada 30 segundos. Ese número, junto con tu contraseña, protege tu cuenta
            aunque alguien se entere de tu contraseña.
          </Typography>
          <Typography variant="body1" sx={{ fontWeight: 700 }}>
            Instala una de estas dos. Son gratis:
          </Typography>
          <Stack component="ul" spacing={1.5} sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {APPS.map((a) => (
              <Stack
                component="li"
                key={a.nombre}
                direction="row"
                spacing={2}
                alignItems="center"
                sx={{ p: 2, border: '1px solid var(--ae-borde)', borderRadius: 2, bgcolor: 'var(--ae-superficie)' }}
              >
                <Box
                  aria-hidden
                  sx={{
                    width: 48,
                    height: 48,
                    flex: 'none',
                    display: 'grid',
                    placeItems: 'center',
                    borderRadius: 2,
                    bgcolor: 'var(--ae-primario-fondo)',
                    color: 'var(--ae-primario-texto)',
                  }}
                >
                  <PhoneLockIcon />
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="body1" component="p" sx={{ fontWeight: 700 }}>
                    {a.nombre}
                  </Typography>
                  <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                    Búscala en {a.donde}
                  </Typography>
                </Box>
              </Stack>
            ))}
          </Stack>
          {error != null && <ErrorDelCodigo error={error} />}
          <Button
            variant="contained"
            endIcon={<ArrowForwardIcon />}
            disabled={enviando}
            onClick={() => void empezarPaso2()}
            sx={{ alignSelf: 'flex-start' }}
          >
            {enviando ? 'Un momento…' : 'Ya la instalé, seguir'}
          </Button>
          {pieDeSalida}
        </Stack>
      </EntradaPublica>
    );
  }

  if (fase === 'paso2' && inicio) {
    return (
      <EntradaPublica titulo="Escanea este cuadro con la aplicación" ancho={600}>
        <Stack spacing={2.5}>
          <IndicadorDePasos actual={2} />
          <Box component="ol" sx={{ m: 0, pl: 3, display: 'grid', gap: 1 }}>
            <Typography component="li" variant="body1">
              Abre la aplicación en tu celular.
            </Typography>
            <Typography component="li" variant="body1">
              Toca el signo <strong>+</strong> (o «Agregar cuenta»).
            </Typography>
            <Typography component="li" variant="body1">
              Elige <strong>«Escanear código QR»</strong> y apunta la cámara a este cuadro.
            </Typography>
          </Box>

          {matriz ? (
            <Box sx={{ display: 'grid', justifyItems: 'center' }}>
              <CodigoQr matriz={matriz} tamano={232} descripcion="Código QR para agregar tu cuenta en la aplicación" />
            </Box>
          ) : (
            <Alert severity="info">No pudimos dibujar el cuadro. Usa la clave de abajo.</Alert>
          )}

          <Box sx={{ p: 2, bgcolor: 'var(--ae-superficie-hundida)', border: '1px solid var(--ae-borde)', borderRadius: 2 }}>
            <Typography variant="body1" sx={{ fontWeight: 700 }}>
              ¿No puedes escanear?
            </Typography>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', mt: 0.5 }}>
              En la aplicación elige «Introducir clave de configuración» y escribe esta clave. Es secreta: no se la des a
              nadie.
            </Typography>
            <Typography
              component="p"
              aria-label={`Clave: ${inicio.secreto.split('').join(' ')}`}
              sx={{
                mt: 1.5,
                fontFamily: 'var(--ae-fuente-mono)',
                fontSize: 'var(--ae-texto-base)',
                fontWeight: 700,
                letterSpacing: '0.08em',
                wordBreak: 'break-word',
                userSelect: 'all',
              }}
            >
              {agruparClave(inicio.secreto)}
            </Typography>
            <Button size="small" startIcon={<ContentCopyIcon />} onClick={() => void copiarClave()} sx={{ mt: 1 }}>
              Copiar la clave
            </Button>
          </Box>

          <Stack direction={{ xs: 'column-reverse', sm: 'row' }} spacing={1.5}>
            <Button color="inherit" startIcon={<ArrowBackIcon />} onClick={() => setFase('paso1')}>
              Atrás
            </Button>
            <Button variant="contained" endIcon={<ArrowForwardIcon />} onClick={() => setFase('paso3')}>
              Ya la agregué, seguir
            </Button>
          </Stack>
        </Stack>
      </EntradaPublica>
    );
  }

  if (fase === 'paso3') {
    return (
      <EntradaPublica titulo="Escribe los 6 números de la aplicación" ancho={600}>
        <form onSubmit={activar} noValidate>
          <Stack spacing={2.5}>
            <IndicadorDePasos actual={3} />
            <Typography variant="body1">
              En la aplicación verás tu cuenta con 6 números grandes. Escríbelos aquí. Cambian cada 30 segundos: si están
              por cambiar, espera a los nuevos.
            </Typography>
            {error != null && <ErrorDelCodigo error={error} />}
            <CampoCodigo valor={codigo} onCambiar={setCodigo} autoFocus />
            <Stack direction={{ xs: 'column-reverse', sm: 'row' }} spacing={1.5}>
              <Button color="inherit" startIcon={<ArrowBackIcon />} onClick={() => setFase('paso2')}>
                Atrás
              </Button>
              <Button type="submit" variant="contained" disabled={codigo.length !== 6 || enviando}>
                {enviando ? 'Activando…' : 'Activar la verificación'}
              </Button>
            </Stack>
          </Stack>
        </form>
      </EntradaPublica>
    );
  }

  if (fase === 'respaldo') {
    return (
      <EntradaPublica
        titulo="Guarda tus códigos de respaldo"
        descripcion={
          origen === 'alta'
            ? 'Tu verificación ya está activa. Estos códigos te dejan entrar si pierdes o cambias de celular. Cada uno sirve una sola vez.'
            : 'Los anteriores ya no sirven. Cada código nuevo funciona una sola vez.'
        }
        ancho={600}
      >
        <Stack spacing={2.5}>
          <CodigosDeRespaldo codigos={codigos} correo={correo} guardados={guardados} onGuardados={setGuardados} />
          <Button variant="contained" disabled={!guardados} onClick={terminarRespaldo} sx={{ alignSelf: 'flex-start' }}>
            Terminar
          </Button>
        </Stack>
      </EntradaPublica>
    );
  }

  // 'listo'
  return (
    <EntradaPublica titulo="Listo: tu cuenta quedó protegida" ancho={600}>
      <Stack spacing={2.5}>
        <Alert severity="success" icon={<CheckCircleIcon />}>
          <AlertTitle>La verificación en dos pasos está activa</AlertTitle>
          Desde ahora, al entrar escribirás tu correo y tu contraseña, y después los 6 números de la aplicación.
        </Alert>
        <Typography variant="body1">
          Las demás sesiones que tenías abiertas se cerraron. Esta sigue abierta. Si pierdes el celular, entra con un
          código de respaldo y genera códigos nuevos desde Mi cuenta.
        </Typography>
        <Button variant="contained" onClick={() => window.location.assign(destinoFinal)} sx={{ alignSelf: 'flex-start' }}>
          {obligatorio ? 'Entrar al panel' : 'Volver a Mi cuenta'}
        </Button>
      </Stack>
    </EntradaPublica>
  );
}
