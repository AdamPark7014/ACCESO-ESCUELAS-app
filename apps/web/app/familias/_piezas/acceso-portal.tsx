'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AutorenewIcon from '@mui/icons-material/AutorenewOutlined';
import CopyIcon from '@mui/icons-material/ContentCopyOutlined';
import DoneIcon from '@mui/icons-material/CheckCircleOutline';
import KeyIcon from '@mui/icons-material/VpnKeyOutlined';
import VisibilityIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffOutlined';

import { EstadoError } from '../../../components/ui';
import {
  MINIMO_PASSWORD,
  accesoAlPortal,
  sugerirPasswordDictable,
  type AccesoAbierto,
} from '../../../lib/api';
import { fechaYHora } from '../../../lib/reloj';
import type { TutorDelCenso } from './censo';

/* ══════════════════════════════════════════════════════════════════════════
   ABRIR EL PORTAL A UN ADULTO QUE YA ESTÁ EN EL PADRÓN

   Esta es la pieza que convierte «tenemos portal de padres» en algo cierto.
   Hasta hoy, en este plantel, 231 de 232 adultos no podían entrar: crear al
   tutor y crearle la cuenta eran la misma operación, así que todo el que ya
   estaba registrado de antes se quedaba fuera para siempre.

   ── El problema de producto: cómo le llega la contraseña al papá ──

   El servidor **no la inventa y no la devuelve**: la teclea quien da el alta y
   viaja una sola vez, en el cuerpo del POST. Eso deja una pregunta que no es
   técnica: ¿cómo se entera el papá?

   Lo que NO se ha hecho, y es deliberado:

   - **No hay «enviar por correo».** Esta plataforma no manda correos de
     bienvenida: no hay proveedor configurado, ni cola, ni plantilla. Un botón
     así dejaría 231 cuentas abiertas cuyo dueño nunca se entera, y la
     secretaria creería que su trabajo terminó. Inventar un canal que no existe
     es peor que no tener botón.
   - **No hay enlace de WhatsApp ni `mailto:`.** Los dos meten la contraseña en
     una URL, y una URL acaba en el historial del navegador, en el registro del
     servidor de al lado y en la barra de direcciones a la vista de quien pase
     por detrás del mostrador.

   Lo que sí se hace, que es la verdad del asunto: **la entrega la hace la
   persona, no la plataforma**, y la pantalla la equipa para hacerla bien.

   1. La contraseña se sugiere **dictable por teléfono** —«Puente-Naranja-4827»,
      no `xK7#pQ2!vZ`—, porque el canal real es la voz o el mostrador. Se puede
      regenerar y se puede escribir otra.
   2. Se enseña **una sola vez**, después de crearla, en un panel de entrega con
      botón de copiar. Ese panel se tapa solo a los 90 segundos y al cerrar el
      diálogo, y no deja rastro: ni en un aviso pegado, ni en la dirección, ni
      en el historial.
   3. La pantalla dice en voz alta que el colegio no manda nada, para que quien
      la teclea sepa que el pendiente sigue siendo suyo hasta que la entregue.

   ── Reponer no es abrir, y revocar no es borrar ──

   Reponer es para quien ya tiene cuenta y perdió la contraseña: no toca nada
   más. Revocar apaga la cuenta y **surte efecto de inmediato aunque el papá
   tenga la sesión abierta** —el guard mira `usuario.activo` en cada petición—,
   así que va por `Confirmar` y en rojo. Ninguna de las dos borra al adulto ni
   su historia; eso es otra cosa y está en `correcciones.tsx`.
   ══════════════════════════════════════════════════════════════════════════ */

export type ModoDeAcceso = 'abrir' | 'reponer';

/** Cuánto se queda la contraseña en pantalla antes de taparse sola. */
const SEGUNDOS_A_LA_VISTA = 90;

interface Entrega {
  correo: string;
  password: string;
  /** Solo al abrir: lo que contestó el servidor. Al reponer va en `null`. */
  resultado: AccesoAbierto | null;
}

export function DialogoDeAccesoAlPortal({
  tutor,
  modo,
  tenantId,
  onCerrar,
  onHecho,
}: {
  /** `null` cierra el diálogo. */
  tutor: TutorDelCenso | null;
  modo: ModoDeAcceso;
  tenantId: string | null;
  onCerrar: () => void;
  /** Se llama al terminar, para que la pantalla recargue el censo. */
  onHecho: (texto: string) => void;
}) {
  const [password, setPassword] = React.useState('');
  const [verPassword, setVerPassword] = React.useState(false);
  const [intento, setIntento] = React.useState(false);
  const [enviando, setEnviando] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);
  const [entrega, setEntrega] = React.useState<Entrega | null>(null);
  const [copiado, setCopiado] = React.useState(false);
  const [restan, setRestan] = React.useState(SEGUNDOS_A_LA_VISTA);
  const [tapada, setTapada] = React.useState(false);

  const tutorId = tutor?.id ?? null;

  /* Cada vez que se abre para OTRO adulto se reinicia entero, contraseña
     incluida. Sin esto, la sugerencia del anterior se quedaría escrita y la
     secretaria acabaría dándole a dos papás la misma clave. */
  React.useEffect(() => {
    if (!tutorId) return;
    setPassword(sugerirPasswordDictable());
    setVerPassword(false);
    setIntento(false);
    setError(null);
    setEntrega(null);
    setCopiado(false);
    setRestan(SEGUNDOS_A_LA_VISTA);
    setTapada(false);
  }, [tutorId, modo]);

  /* La cuenta atrás del panel de entrega. Un dato así no puede quedarse
     encendido en un monitor de recepción hasta que alguien se acuerde. */
  React.useEffect(() => {
    if (!entrega || tapada) return;
    if (restan <= 0) {
      setTapada(true);
      return;
    }
    const t = window.setTimeout(() => setRestan((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
  }, [entrega, restan, tapada]);

  const claveCorta = password.length < MINIMO_PASSWORD;
  const abriendo = modo === 'abrir';
  const reactiva = abriendo && Boolean(tutor?.portalDesactivado);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setIntento(true);
    if (claveCorta || !tenantId || !tutor || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      if (abriendo) {
        const r = await accesoAlPortal.abrir(tenantId, tutor.familiaId, tutor.id, password);
        setEntrega({ correo: r.usuario.email, password, resultado: r });
      } else {
        await accesoAlPortal.reponer(tenantId, tutor.familiaId, tutor.id, password);
        setEntrega({ correo: tutor.email, password, resultado: null });
      }
    } catch (err) {
      setError(err);
    } finally {
      setEnviando(false);
    }
  }

  async function copiar() {
    if (!entrega) return;
    const texto = `Portal de familias\nCorreo: ${entrega.correo}\nContraseña: ${entrega.password}`;
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2500);
    } catch {
      // Sin permiso de portapapeles no se puede copiar; queda leerla y dictarla,
      // que es el canal de todos modos. Se destapa por si estaba oculta.
      setTapada(false);
      setRestan(SEGUNDOS_A_LA_VISTA);
    }
  }

  function terminar() {
    const r = entrega?.resultado;
    const nombre = tutor?.nombre ?? 'El adulto';
    onHecho(
      !abriendo
        ? `Contraseña repuesta a ${nombre}. Entrégasela: no se puede volver a consultar.`
        : r?.estado === 'REACTIVADA'
          ? `${nombre} vuelve a entrar al portal con su cuenta de siempre.`
          : `${nombre} ya puede entrar al portal.`,
    );
  }

  const titulo = abriendo
    ? reactiva
      ? 'Volver a encender el acceso al portal'
      : 'Dar acceso al portal'
    : 'Reponer la contraseña del portal';

  return (
    <Dialog
      open={tutor !== null}
      onClose={enviando ? undefined : entrega ? terminar : onCerrar}
      fullWidth
      maxWidth="sm"
      aria-labelledby="acceso-portal-titulo"
      PaperProps={entrega ? undefined : { component: 'form', onSubmit: enviar }}
    >
      <DialogTitle id="acceso-portal-titulo" sx={{ pb: 1 }}>
        {titulo}
        {tutor && (
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            {tutor.nombre} · {tutor.familiaNombre}
          </Typography>
        )}
      </DialogTitle>

      <DialogContent dividers>
        {entrega ? (
          <PanelDeEntrega
            entrega={entrega}
            tapada={tapada}
            restan={restan}
            copiado={copiado}
            onCopiar={() => void copiar()}
            onTapar={() => setTapada(true)}
            onDestapar={() => {
              setTapada(false);
              setRestan(SEGUNDOS_A_LA_VISTA);
            }}
          />
        ) : (
          <Stack spacing={2.5}>
            {error != null && <EstadoError error={error} />}

            {abriendo ? (
              <DialogContentText variant="body2">
                {tutor?.nombre} ya está en el padrón como adulto responsable. Esto le abre la cuenta
                con la que entra al portal: ahí ve las entradas y salidas de sus hijos, autoriza el
                uso de su rostro y paga la colegiatura.
              </DialogContentText>
            ) : (
              <DialogContentText variant="body2">
                Se le pone una contraseña nueva. La anterior deja de servir en cuanto guardes, así
                que solo hazlo si vas a poder entregarle esta.
              </DialogContentText>
            )}

            {reactiva && (
              <Alert severity="info">
                Esta cuenta ya existía y estaba apagada. Se enciende la misma —conserva su
                historial—, con la contraseña nueva que escribas aquí.
              </Alert>
            )}

            {abriendo && tutor?.hijosVinculados === 0 && (
              <Alert severity="warning">
                <AlertTitle>Va a entrar y no va a ver a nadie</AlertTitle>
                {tutor.nombre} no está vinculado a ningún hijo. La cuenta se abre igual y el portal
                le sale vacío. Vincúlalo primero desde la ficha de {tutor.familiaNombre} si lo que
                quieres es que vea a sus hijos.
              </Alert>
            )}

            <Box>
              <TextField
                required
                fullWidth
                autoFocus
                type={verPassword ? 'text' : 'password'}
                label="Contraseña temporal"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={intento && claveCorta}
                autoComplete="new-password"
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <Tooltip title="Sugerir otra">
                        <IconButton
                          onClick={() => {
                            setPassword(sugerirPasswordDictable());
                            setVerPassword(true);
                          }}
                          aria-label="Sugerir otra contraseña"
                        >
                          <AutorenewIcon />
                        </IconButton>
                      </Tooltip>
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
                    : 'La sugerida se dicta por teléfono sin deletrear. Puedes escribir otra; mínimo ' +
                      `${MINIMO_PASSWORD} caracteres.`
                }
              />
            </Box>

            <Alert severity="info" icon={<KeyIcon fontSize="inherit" />}>
              <AlertTitle>El colegio no le manda ningún correo</AlertTitle>
              {abriendo
                ? 'Esta plataforma no envía avisos de bienvenida. La contraseña se la entregas tú —en el mostrador o por teléfono— y él la cambia al entrar.'
                : 'Esta plataforma no avisa de los cambios de contraseña. Si guardas y no se la entregas, el papá se queda fuera sin saber por qué.'}{' '}
              Al guardar la verás una sola vez.
            </Alert>
          </Stack>
        )}
      </DialogContent>

      <DialogActions>
        {entrega ? (
          <Button onClick={terminar} variant="contained" startIcon={<DoneIcon />}>
            Listo, ya la entregué
          </Button>
        ) : (
          <>
            <Button onClick={onCerrar} disabled={enviando}>
              Cancelar
            </Button>
            <Button type="submit" variant="contained" disabled={enviando || !tenantId}>
              {enviando
                ? 'Guardando…'
                : abriendo
                  ? reactiva
                    ? 'Encender el acceso'
                    : 'Dar acceso'
                  : 'Reponer la contraseña'}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}

/* ── El panel de entrega ─────────────────────────────────────────────────── */

function PanelDeEntrega({
  entrega,
  tapada,
  restan,
  copiado,
  onCopiar,
  onTapar,
  onDestapar,
}: {
  entrega: Entrega;
  tapada: boolean;
  restan: number;
  copiado: boolean;
  onCopiar: () => void;
  onTapar: () => void;
  onDestapar: () => void;
}) {
  const r = entrega.resultado;
  return (
    <Stack spacing={2.5}>
      <Alert severity="success">
        <AlertTitle>
          {r === null
            ? 'Contraseña repuesta'
            : r.estado === 'REACTIVADA'
              ? 'Cuenta encendida otra vez'
              : 'Cuenta creada'}
        </AlertTitle>
        {r !== null && r.estado === 'REACTIVADA' ? (
          <>
            Es la misma cuenta de antes.{' '}
            {r.usuario.ultimoAcceso
              ? `La última vez que entró fue el ${fechaYHora(r.usuario.ultimoAcceso)}.`
              : 'Nunca había llegado a entrar.'}
          </>
        ) : (
          'Ya puede entrar con estos datos.'
        )}
      </Alert>

      {r?.advertencia && (
        <Alert severity="warning">
          <AlertTitle>Va a entrar y no va a ver a nadie</AlertTitle>
          {r.advertencia}
        </Alert>
      )}

      {/* ── Los datos, tapables ──────────────────────────────────────────── */}
      <Box
        sx={{
          border: '1px solid var(--ae-borde)',
          borderRadius: 'var(--ae-radio-m, 8px)',
          p: 2,
          backgroundColor: 'var(--ae-superficie-hundida)',
        }}
      >
        <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
          Datos de acceso
        </Typography>

        {tapada ? (
          <Stack spacing={1} sx={{ mt: 1 }}>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              Se ocultaron para que no se queden a la vista en el mostrador.
            </Typography>
            <Box>
              <Button size="small" variant="outlined" onClick={onDestapar}>
                Volver a mostrarlos
              </Button>
            </Box>
          </Stack>
        ) : (
          <Stack spacing={1.25} sx={{ mt: 1 }}>
            <Box>
              <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                Correo con el que entra
              </Typography>
              <Typography variant="body1" sx={{ fontWeight: 600, wordBreak: 'break-all' }}>
                {entrega.correo}
              </Typography>
            </Box>
            <Box>
              <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                Contraseña temporal
              </Typography>
              <Typography
                variant="h6"
                component="p"
                sx={{ fontFamily: 'var(--ae-fuente-mono, monospace)', wordBreak: 'break-all' }}
              >
                {entrega.password}
              </Typography>
            </Box>

            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1, pt: 0.5 }}>
              <Button
                size="small"
                variant="contained"
                startIcon={<CopyIcon />}
                onClick={onCopiar}
              >
                {copiado ? 'Copiado' : 'Copiar los dos datos'}
              </Button>
              <Button size="small" onClick={onTapar}>
                Ocultar ya
              </Button>
              <Chip
                size="small"
                variant="outlined"
                label={`Se ocultan solos en ${restan} s`}
                aria-live="off"
              />
            </Stack>
          </Stack>
        )}
      </Box>

      <Alert severity="warning">
        <AlertTitle>Esto no se puede volver a consultar</AlertTitle>
        El servidor guarda la contraseña cifrada y no la devuelve nunca, ni a dirección. Si se
        pierde, la única salida es reponerla, que le vuelve a cambiar la clave al papá. Y recuerda
        que el colegio no le manda ningún correo: si no se la das tú, no se entera.
      </Alert>
    </Stack>
  );
}
