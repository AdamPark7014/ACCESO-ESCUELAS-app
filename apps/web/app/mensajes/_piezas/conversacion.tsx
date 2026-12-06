'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Menu,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import SendIcon from '@mui/icons-material/Send';
import DoneIcon from '@mui/icons-material/Done';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import ShieldOutlinedIcon from '@mui/icons-material/ShieldOutlined';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import {
  AVISO_ESCUELA_CONSERVA_LA_CONVERSACION,
  LIMITES_MENSAJE,
  LIMITES_REPORTE,
} from '@escuela/dominio';
import { EstadoError, Iniciales, SoloLector, useAviso, useConfirmar } from '../../../components/ui';
import {
  conversacionesApi,
  type Contacto,
  type Contraparte,
  type ConversacionAbierta,
} from '../../../lib/api-mensajes';
import { agruparPorDia, etiquetaDeDia, horaDeBurbuja } from './dias';
import {
  ETIQUETA_DE_ESTADO,
  accionDeTecla,
  anteponerAnteriores,
  confirmarEnvio,
  descartarLocal,
  estadoDeMensaje,
  fusionarConServidor,
  hayEnvioEnCurso,
  hayPorLeer,
  idMasAntiguo,
  marcarEnviando,
  marcarFallido,
  marcarLeidosLocalmente,
  mensajeLocal,
  nuevoClienteId,
  quitarMensaje,
  validarMensaje,
  validarReporte,
  type MensajeEnPantalla,
} from './mensajes';
import {
  ContadorDeCaracteres,
  textoDeError,
  useAlturaVisible,
  useBloquearDesplazamiento,
} from './comunes';
import { useSondeo } from './sondeo';
import { avisarCambioDeMensajes } from './sin-leer';

/**
 * Una conversación entre un maestro y una familia, al estilo de un chat: burbujas por día, propias a la derecha,
 * compositor fijo abajo. El servidor decide (quién puede escribir, qué se ve); aquí solo se muestra.
 *
 * ── Qué hay que saber para no romperla ──
 *
 *  · **Envío optimista, sin duplicar.** Cada mensaje sale con un `clienteId`; si falla se queda «No se envió» y el
 *    reintento usa EL MISMO `clienteId` (ver `mensajes.ts`).
 *  · **Borrador.** Sin `conversacionId` (se eligió un contacto con quien no hay conversación) el primer mensaje
 *    crea la conversación (`POST conversaciones`) y de ahí en adelante es una normal; no se vuelve a montar.
 *  · **En el teléfono** es una capa a pantalla completa con el alto del `visualViewport`: el compositor queda sobre
 *    el teclado. En escritorio llena la columna derecha.
 *  · El cuerpo de un mensaje nunca se escribe en la consola ni en la URL.
 */

export interface PropsConversacion {
  tenantId: string;
  /** La conversación que se abre, o `null` para el borrador de una que aún no existe. */
  conversacionId: string | null;
  /** Con quién es el borrador (solo cuando `conversacionId` es `null`). */
  contacto: Contacto | null;
  /** La contraparte que ya se conoce por la lista, para pintar el encabezado sin esperar. */
  previa?: Contraparte | null;
  telefono: boolean;
  onVolver: () => void;
  /** Algo cambió (mandé, leí, oculté): la lista se pone al día. */
  onCambio: () => void;
  /** El borrador acaba de volverse una conversación. */
  onCreada: (conversacionId: string) => void;
  /** Ocultó la conversación: se cierra. */
  onOculta: () => void;
}

type Meta = ConversacionAbierta['conversacion'];

const SONDEO_MS = 15_000;

/* ══════════════════════════════════════════════════════════════════════════
   UNA BURBUJA
   ══════════════════════════════════════════════════════════════════════════ */

const Palomitas = React.memo(function Palomitas({ estado }: { estado: ReturnType<typeof estadoDeMensaje> }) {
  if (!estado) return null;
  const etiqueta = ETIQUETA_DE_ESTADO[estado];
  const icono =
    estado === 'VISTO' ? (
      <DoneAllIcon sx={{ fontSize: 16 }} />
    ) : estado === 'ENVIADO' ? (
      <DoneIcon sx={{ fontSize: 16 }} />
    ) : estado === 'FALLIDO' ? (
      <ErrorOutlineIcon sx={{ fontSize: 16 }} />
    ) : (
      <CircularProgress size={12} thickness={5} color="inherit" aria-hidden />
    );
  return (
    <Box component="span" title={etiqueta} sx={{ display: 'inline-flex', alignItems: 'center' }}>
      <Box component="span" aria-hidden sx={{ display: 'inline-flex' }}>
        {icono}
      </Box>
      <SoloLector>{etiqueta}</SoloLector>
    </Box>
  );
});

const Burbuja = React.memo(function Burbuja({
  m,
  quien,
  onMenu,
  onReintentar,
  onDescartar,
}: {
  m: MensajeEnPantalla;
  /** El nombre de la otra persona, para el lector de pantalla. */
  quien: string;
  onMenu: (e: React.MouseEvent<HTMLElement>, m: MensajeEnPantalla) => void;
  onReintentar: (clienteId: string) => void;
  onDescartar: (clienteId: string) => void;
}) {
  const estado = estadoDeMensaje(m);
  const fallido = m.local === 'FALLIDO';
  const botonMenu = !m.local && (
    <IconButton
      className="ae-menu-mensaje"
      size="small"
      aria-label={`Opciones del mensaje de ${m.mio ? 'ti' : quien}`}
      aria-haspopup="menu"
      onClick={(e) => onMenu(e, m)}
      sx={{
        alignSelf: 'center',
        color: 'var(--ae-texto-tenue)',
        // Con ratón aparece al pasar o al enfocar; al tacto siempre se ve (no hay hover en un teléfono).
        '@media (hover: hover) and (pointer: fine)': { opacity: 0 },
        '&:focus-visible, &[aria-expanded="true"]': { opacity: 1 },
      }}
    >
      <MoreVertIcon fontSize="small" />
    </IconButton>
  );

  return (
    <Box>
      <Box
        sx={{
          display: 'flex',
          justifyContent: m.mio ? 'flex-end' : 'flex-start',
          alignItems: 'stretch',
          gap: 0.5,
          '&:hover .ae-menu-mensaje, &:focus-within .ae-menu-mensaje': { opacity: 1 },
        }}
      >
        {m.mio && botonMenu}
        <Box
          sx={{
            maxWidth: { xs: '86%', md: '78%' },
            minWidth: 0,
            px: 1.5,
            py: 1,
            borderRadius: 'var(--ae-radio-lg)',
            // La esquina de «cola»: hacia donde está quien escribió.
            ...(m.mio ? { borderBottomRightRadius: 'var(--ae-radio-sm)' } : { borderBottomLeftRadius: 'var(--ae-radio-sm)' }),
            bgcolor: m.mio ? 'var(--ae-primario)' : 'var(--ae-superficie)',
            color: m.mio ? 'var(--ae-primario-contraste)' : 'var(--ae-texto)',
            border: '1px solid',
            borderColor: m.mio ? 'transparent' : 'var(--ae-borde)',
            opacity: m.local === 'ENVIANDO' ? 0.75 : 1,
          }}
        >
          <SoloLector>{m.mio ? 'Tú: ' : `${quien}: `}</SoloLector>
          <Typography
            variant="body2"
            component="p"
            sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'break-word', color: 'inherit' }}
          >
            {m.cuerpo}
          </Typography>
          <Stack
            direction="row"
            spacing={0.5}
            alignItems="center"
            justifyContent="flex-end"
            sx={{ mt: 0.25, opacity: 0.85 }}
          >
            <Typography
              component="time"
              dateTime={m.creadoEn}
              variant="caption"
              className="ae-cifras"
              sx={{ color: 'inherit' }}
            >
              {horaDeBurbuja(m.creadoEn)}
            </Typography>
            {m.mio && <Palomitas estado={estado} />}
          </Stack>
        </Box>
        {!m.mio && botonMenu}
      </Box>
      {fallido && m.clienteId && (
        <Stack
          direction="row"
          spacing={1}
          alignItems="center"
          justifyContent="flex-end"
          flexWrap="wrap"
          sx={{ mt: 0.5, columnGap: 1, rowGap: 0.5 }}
        >
          <Typography variant="caption" role="alert" sx={{ color: 'var(--ae-peligro)', overflowWrap: 'anywhere' }}>
            No se envió: {m.errorDeEnvio ?? 'revisa tu conexión.'}
          </Typography>
          <Button size="small" variant="outlined" onClick={() => onReintentar(m.clienteId!)}>
            Reintentar
          </Button>
          <Button size="small" variant="text" onClick={() => onDescartar(m.clienteId!)}>
            Descartar
          </Button>
        </Stack>
      )}
    </Box>
  );
});

/* ══════════════════════════════════════════════════════════════════════════
   EL DIÁLOGO DE «REPORTAR»
   ══════════════════════════════════════════════════════════════════════════ */

function DialogoDeReporte({
  abierto,
  enviando,
  error,
  onCancelar,
  onEnviar,
}: {
  abierto: boolean;
  enviando: boolean;
  error: string | null;
  onCancelar: () => void;
  onEnviar: (descripcion: string) => void;
}) {
  const [texto, setTexto] = React.useState('');
  const [tocado, setTocado] = React.useState(false);
  React.useEffect(() => {
    if (abierto) {
      setTexto('');
      setTocado(false);
    }
  }, [abierto]);
  const v = validarReporte(texto, LIMITES_REPORTE.descripcion);
  const mostrarError = (tocado || texto.length > 0) && !v.valido;

  return (
    <Dialog
      open={abierto}
      onClose={enviando ? undefined : onCancelar}
      fullWidth
      maxWidth="sm"
      aria-labelledby="reporte-titulo"
      aria-describedby="reporte-descripcion"
      PaperProps={{
        component: 'form',
        onSubmit: (e: React.FormEvent) => {
          e.preventDefault();
          setTocado(true);
          if (v.valido && !enviando) onEnviar(texto.trim());
        },
      }}
    >
      <DialogTitle id="reporte-titulo">Reportar esta conversación</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <DialogContentText id="reporte-descripcion" component="div">
            <Typography variant="body2" sx={{ color: 'var(--ae-texto)' }}>
              La dirección del colegio podrá leer esta conversación completa, también los mensajes que ocultaste.
              Cada vez que la abra quedará registrado quién la leyó, cuándo y cuál conversación.
            </Typography>
            <Typography variant="body2" sx={{ mt: 1, color: 'var(--ae-texto-suave)' }}>
              Úsalo solo si algo no se siente bien. Cuéntale a la dirección qué pasó.
            </Typography>
          </DialogContentText>
          <TextField
            autoFocus
            multiline
            minRows={3}
            maxRows={8}
            label="¿Qué pasó?"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onBlur={() => setTocado(true)}
            error={mostrarError}
            helperText={mostrarError ? v.motivo : 'Obligatorio. Máximo 1000 caracteres.'}
            inputProps={{ 'aria-describedby': 'reporte-contador' }}
          />
          <Stack direction="row" justifyContent="flex-end">
            <ContadorDeCaracteres id="reporte-contador" largo={texto.length} maximo={LIMITES_REPORTE.descripcion} />
          </Stack>
          {error && (
            <Alert severity="error" role="alert">
              {error}
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancelar} disabled={enviando}>
          Cancelar
        </Button>
        <Button type="submit" variant="contained" color="error" disabled={enviando}>
          {enviando ? 'Enviando…' : 'Enviar reporte'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   LA CONVERSACIÓN
   ══════════════════════════════════════════════════════════════════════════ */

export function Conversacion({
  tenantId,
  conversacionId,
  contacto,
  previa,
  telefono,
  onVolver,
  onCambio,
  onCreada,
  onOculta,
}: PropsConversacion) {
  const aviso = useAviso();
  const confirmar = useConfirmar();

  const [convId, setConvId] = React.useState<string | null>(conversacionId);
  const [meta, setMeta] = React.useState<Meta | null>(null);
  const [mensajes, setMensajes] = React.useState<MensajeEnPantalla[]>([]);
  const [hayMas, setHayMas] = React.useState(false);
  const [cargando, setCargando] = React.useState(Boolean(conversacionId));
  const [error, setError] = React.useState<unknown>(null);
  const [cargandoAntes, setCargandoAntes] = React.useState(false);
  const [errorAntes, setErrorAntes] = React.useState<string | null>(null);
  const [texto, setTexto] = React.useState('');
  const [menuMensaje, setMenuMensaje] = React.useState<{ ancla: HTMLElement; mensaje: MensajeEnPantalla } | null>(null);
  const [menuEncabezado, setMenuEncabezado] = React.useState<HTMLElement | null>(null);
  const [reportando, setReportando] = React.useState(false);
  const [enviandoReporte, setEnviandoReporte] = React.useState(false);
  const [errorReporte, setErrorReporte] = React.useState<string | null>(null);

  // Lo que los callbacks asíncronos necesitan leer «ahora», no «cuando se crearon».
  const mensajesRef = React.useRef(mensajes);
  mensajesRef.current = mensajes;
  const hayMasRef = React.useRef(hayMas);
  hayMasRef.current = hayMas;
  const metaRef = React.useRef(meta);
  metaRef.current = meta;
  const convIdRef = React.useRef(convId);
  convIdRef.current = convId;
  const marcandoLeido = React.useRef(false);
  const registro = React.useRef<HTMLDivElement | null>(null);
  const anclaDeScroll = React.useRef<{ altura: number; arriba: number } | null>(null);
  const ultimoVisto = React.useRef<string | null>(null);
  const primeraPintada = React.useRef(true);

  const contraparte: Contraparte | null =
    meta?.contraparte ??
    previa ??
    (contacto ? { id: contacto.id, nombre: contacto.nombre, detalle: contacto.detalle } : null);
  const nombre = contraparte?.nombre ?? 'esta persona';

  const alturaVisible = useAlturaVisible(telefono);
  useBloquearDesplazamiento(telefono);

  /* ── Cargar y mantener al día ─────────────────────────────────────── */

  const cargar = React.useCallback(
    async (silencioso: boolean) => {
      const id = convIdRef.current;
      if (!id) return;
      try {
        const r = await conversacionesApi.abrir(tenantId, id);
        const f = fusionarConServidor(mensajesRef.current, r.mensajes, hayMasRef.current, r.hayMas);
        setMeta(r.conversacion);
        setMensajes(f.mensajes);
        setHayMas(f.hayMas);
        setError(null);
      } catch (e) {
        // Un sondeo que falla no tumba lo que ya se ve: la próxima vez se pone al día. Solo la primera carga muestra error.
        if (!silencioso) setError(e);
      } finally {
        setCargando(false);
      }
    },
    [tenantId],
  );

  React.useEffect(() => {
    if (!convId) return;
    // Si ya hay datos de esta conversación (el borrador acaba de crearla) se refresca sin esqueleto.
    const yaLaTengo = metaRef.current?.id === convId || mensajesRef.current.length > 0;
    if (!yaLaTengo) setCargando(true);
    void cargar(yaLaTengo);
  }, [convId, cargar]);

  useSondeo(
    () => {
      if (!hayEnvioEnCurso(mensajesRef.current)) void cargar(true);
    },
    SONDEO_MS,
    Boolean(convId),
  );

  /* ── Marcar como leído al abrir, y lo que llegue mientras está abierta ── */

  React.useEffect(() => {
    const id = convIdRef.current;
    if (!id || marcandoLeido.current || !hayPorLeer(mensajes)) return;
    if (document.visibilityState !== 'visible') return;
    marcandoLeido.current = true;
    conversacionesApi
      .marcarLeido(tenantId, id)
      .then(() => {
        setMensajes((prev) => marcarLeidosLocalmente(prev));
        onCambio();
        avisarCambioDeMensajes();
      })
      .catch((e: unknown) => {
        // No es algo que la persona pueda arreglar; el siguiente sondeo lo vuelve a intentar.
        console.warn('No se pudo marcar la conversación como leída:', textoDeError(e));
      })
      .finally(() => {
        marcandoLeido.current = false;
      });
  }, [mensajes, tenantId, onCambio]);

  /* ── El desplazamiento: abajo al abrir y al mandar, intacto al cargar anteriores ── */

  React.useLayoutEffect(() => {
    const el = registro.current;
    if (!el) return;
    if (anclaDeScroll.current) {
      el.scrollTop = el.scrollHeight - anclaDeScroll.current.altura + anclaDeScroll.current.arriba;
      anclaDeScroll.current = null;
      return;
    }
    const ultimo = mensajes[mensajes.length - 1];
    const id = ultimo?.id ?? null;
    if (id === ultimoVisto.current) return;
    const cerca = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    if (primeraPintada.current || cerca || ultimo?.mio) {
      el.scrollTop = el.scrollHeight;
    }
    ultimoVisto.current = id;
    if (mensajes.length > 0) primeraPintada.current = false;
  }, [mensajes]);

  async function cargarAnteriores() {
    const id = convIdRef.current;
    const ancla = idMasAntiguo(mensajesRef.current);
    if (!id || !ancla || cargandoAntes) return;
    const el = registro.current;
    anclaDeScroll.current = el ? { altura: el.scrollHeight, arriba: el.scrollTop } : null;
    setCargandoAntes(true);
    setErrorAntes(null);
    try {
      const r = await conversacionesApi.abrir(tenantId, id, ancla);
      setMensajes((prev) => anteponerAnteriores(prev, r.mensajes));
      setHayMas(r.hayMas);
    } catch (e) {
      anclaDeScroll.current = null;
      setErrorAntes(textoDeError(e));
    } finally {
      setCargandoAntes(false);
    }
  }

  /* ── Mandar ───────────────────────────────────────────────────────── */

  const validacion = validarMensaje(texto, LIMITES_MENSAJE.cuerpo);
  const puedeEscribir = meta ? meta.puedeEscribir : true;

  /** El envío de verdad. `clienteId` viene de un reintento: el servidor reconoce el mismo mensaje y no lo repite. */
  async function mandar(cuerpo: string, clienteId: string) {
    try {
      const id = convIdRef.current;
      if (id) {
        const enviado = await conversacionesApi.enviar(tenantId, id, { cuerpo, clienteId });
        setMensajes((prev) => confirmarEnvio(prev, clienteId, enviado));
      } else if (contacto) {
        const r = await conversacionesApi.iniciar(tenantId, { contraparteId: contacto.id, cuerpo, clienteId });
        setMensajes((prev) => confirmarEnvio(prev, clienteId, r.mensaje));
        setMeta({
          id: r.conversacionId,
          contraparte: { id: contacto.id, nombre: contacto.nombre, detalle: contacto.detalle },
          puedeEscribir: true,
          motivoBloqueo: null,
          avisoEscuela: AVISO_ESCUELA_CONSERVA_LA_CONVERSACION,
        });
        setConvId(r.conversacionId);
        onCreada(r.conversacionId);
      } else {
        throw new Error('No sé con quién es esta conversación.');
      }
      onCambio();
    } catch (e) {
      const motivo = textoDeError(e);
      setMensajes((prev) => marcarFallido(prev, clienteId, motivo));
      // Un 403 es que el vínculo terminó: ya no se puede escribir, y el motivo es del servidor.
      if ((e as { status?: number })?.status === 403) {
        setMeta((m) => (m ? { ...m, puedeEscribir: false, motivoBloqueo: motivo } : m));
      }
    }
  }

  function enviar() {
    if (!validacion.valido || !puedeEscribir) return;
    const cuerpo = texto.trim();
    const clienteId = nuevoClienteId();
    setMensajes((prev) => [...prev, mensajeLocal(cuerpo, clienteId)]);
    setTexto('');
    void mandar(cuerpo, clienteId);
  }

  function reintentar(clienteId: string) {
    const m = mensajesRef.current.find((x) => x.clienteId === clienteId);
    if (!m) return;
    setMensajes((prev) => marcarEnviando(prev, clienteId));
    void mandar(m.cuerpo, clienteId);
  }

  function descartar(clienteId: string) {
    setMensajes((prev) => descartarLocal(prev, clienteId));
  }

  /* ── Ocultar y reportar ───────────────────────────────────────────── */

  async function ocultarMensaje(m: MensajeEnPantalla) {
    const id = convIdRef.current;
    if (!id) return;
    try {
      await conversacionesApi.ocultarMensaje(tenantId, id, m.id);
      setMensajes((prev) => quitarMensaje(prev, m.id));
      aviso.exito('Ocultaste el mensaje. Solo tú dejas de verlo.');
      onCambio();
    } catch (e) {
      aviso.desdeError(e);
    }
  }

  async function ocultarConversacion() {
    const id = convIdRef.current;
    if (!id) return;
    const r = await confirmar({
      titulo: '¿Ocultar esta conversación?',
      descripcion: `Solo la ocultas tú: ${nombre} la sigue viendo y la escuela la conserva. Si vuelve a escribirte, verás únicamente los mensajes nuevos.`,
      textoConfirmar: 'Ocultar conversación',
    });
    if (!r.confirmado) return;
    try {
      await conversacionesApi.ocultar(tenantId, id);
      aviso.exito('Ocultaste la conversación.');
      onOculta();
    } catch (e) {
      aviso.desdeError(e);
    }
  }

  async function reportar(descripcion: string) {
    const id = convIdRef.current;
    if (!id) return;
    setEnviandoReporte(true);
    setErrorReporte(null);
    try {
      const r = await conversacionesApi.reportar(tenantId, id, descripcion);
      setReportando(false);
      aviso.exito(
        r.yaReportada
          ? 'Esta conversación ya tenía un reporte abierto: la dirección ya puede revisarla.'
          : 'Reporte enviado. La dirección podrá revisar esta conversación.',
      );
    } catch (e) {
      setErrorReporte(textoDeError(e));
    } finally {
      setEnviandoReporte(false);
    }
  }

  /* ── Lo que se pinta ──────────────────────────────────────────────── */

  const grupos = React.useMemo(() => agruparPorDia(mensajes), [mensajes]);
  const abrirMenu = React.useCallback((e: React.MouseEvent<HTMLElement>, m: MensajeEnPantalla) => {
    setMenuMensaje({ ancla: e.currentTarget, mensaje: m });
  }, []);
  // Las burbujas están memorizadas: reciben funciones estables que siempre llaman a la versión más reciente.
  const reintentarRef = React.useRef(reintentar);
  reintentarRef.current = reintentar;
  const descartarRef = React.useRef(descartar);
  descartarRef.current = descartar;
  const reintentarEstable = React.useCallback((id: string) => reintentarRef.current(id), []);
  const descartarEstable = React.useCallback((id: string) => descartarRef.current(id), []);

  const marco = telefono
    ? {
        position: 'fixed' as const,
        left: 0,
        right: 0,
        top: alturaVisible?.arriba ?? 0,
        height: alturaVisible ? `${alturaVisible.alto}px` : '100dvh',
        zIndex: 'var(--ae-capa-menu)',
        bgcolor: 'var(--ae-superficie)',
      }
    : {
        height: '100%',
        border: '1px solid var(--ae-borde)',
        borderRadius: 'var(--ae-radio-lg)',
        bgcolor: 'var(--ae-superficie)',
        overflow: 'hidden',
      };

  return (
    <Box
      component="section"
      aria-label={`Conversación con ${nombre}`}
      sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0, ...marco }}
    >
      {/* ── Encabezado ── */}
      <Stack
        direction="row"
        alignItems="center"
        spacing={1}
        sx={{ flex: 'none', px: { xs: 1, md: 2 }, py: 1, borderBottom: '1px solid var(--ae-borde)', minHeight: 64 }}
      >
        {telefono && (
          <IconButton onClick={onVolver} aria-label="Volver a la lista de conversaciones">
            <ArrowBackIcon />
          </IconButton>
        )}
        {contraparte ? <Iniciales nombre={contraparte.nombre} tamano={40} /> : <Skeleton variant="circular" width={40} height={40} />}
        <Box sx={{ minWidth: 0, flex: 1 }}>
          {contraparte ? (
            <>
              <Typography variant="subtitle1" component="h2" noWrap title={contraparte.nombre} sx={{ fontWeight: 700 }}>
                {contraparte.nombre}
              </Typography>
              {contraparte.detalle && (
                <Typography
                  variant="caption"
                  noWrap
                  title={contraparte.detalle}
                  sx={{ display: 'block', color: 'var(--ae-texto-suave)' }}
                >
                  {contraparte.detalle}
                </Typography>
              )}
            </>
          ) : (
            <Skeleton variant="text" width="50%" />
          )}
        </Box>
        {convId && (
          <>
            <IconButton
              aria-label="Opciones de la conversación"
              aria-haspopup="menu"
              aria-expanded={Boolean(menuEncabezado)}
              onClick={(e) => setMenuEncabezado(e.currentTarget)}
            >
              <MoreVertIcon />
            </IconButton>
            <Menu anchorEl={menuEncabezado} open={Boolean(menuEncabezado)} onClose={() => setMenuEncabezado(null)}>
              <MenuItem
                onClick={() => {
                  setMenuEncabezado(null);
                  setErrorReporte(null);
                  setReportando(true);
                }}
              >
                Reportar conversación
              </MenuItem>
              <MenuItem
                onClick={() => {
                  setMenuEncabezado(null);
                  void ocultarConversacion();
                }}
              >
                Ocultar conversación
              </MenuItem>
            </Menu>
          </>
        )}
      </Stack>

      {/* ── El aviso fijo: la escuela conserva la conversación ── */}
      <Stack
        direction="row"
        spacing={1}
        alignItems="flex-start"
        sx={{
          flex: 'none',
          px: { xs: 1.5, md: 2 },
          py: 1,
          bgcolor: 'var(--ae-superficie-hundida)',
          borderBottom: '1px solid var(--ae-borde)',
          color: 'var(--ae-texto-suave)',
        }}
      >
        <ShieldOutlinedIcon aria-hidden sx={{ fontSize: 18, mt: '2px', flexShrink: 0 }} />
        <Typography variant="caption" sx={{ color: 'inherit', overflowWrap: 'anywhere' }}>
          {meta?.avisoEscuela ?? AVISO_ESCUELA_CONSERVA_LA_CONVERSACION}
        </Typography>
      </Stack>

      {/* ── Los mensajes ── */}
      <Box
        ref={registro}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label={`Mensajes con ${nombre}`}
        tabIndex={0}
        className="ae-scroll-fino"
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          bgcolor: 'var(--ae-superficie-hundida)',
          px: { xs: 1.5, md: 2 },
          py: 2,
        }}
      >
        {cargando && !error && (
          <Stack spacing={1.5} role="status" aria-busy aria-label="Cargando mensajes">
            <Skeleton variant="rounded" width="62%" height={52} />
            <Skeleton variant="rounded" width="48%" height={40} sx={{ alignSelf: 'flex-end' }} />
            <Skeleton variant="rounded" width="70%" height={64} />
          </Stack>
        )}

        {error != null && (
          <Stack spacing={1.5} alignItems="flex-start">
            <EstadoError error={error} onReintentar={() => void cargar(false)} />
            <Button variant="outlined" onClick={onVolver}>
              Volver a mis conversaciones
            </Button>
          </Stack>
        )}

        {!cargando && error == null && (
          <Stack spacing={1.25}>
            {hayMas && (
              <Stack alignItems="center" spacing={0.5}>
                <Button size="small" variant="outlined" onClick={() => void cargarAnteriores()} disabled={cargandoAntes}>
                  {cargandoAntes ? 'Cargando…' : 'Cargar mensajes anteriores'}
                </Button>
                {errorAntes && (
                  <Typography variant="caption" role="alert" sx={{ color: 'var(--ae-peligro)' }}>
                    {errorAntes}
                  </Typography>
                )}
              </Stack>
            )}

            {mensajes.length === 0 && (
              <Stack spacing={1} alignItems="center" sx={{ textAlign: 'center', py: 6, px: 2, color: 'var(--ae-texto-suave)' }}>
                <ChatBubbleOutlineIcon aria-hidden sx={{ fontSize: 32, color: 'var(--ae-texto-tenue)' }} />
                <Typography variant="body2" sx={{ maxWidth: '40ch', color: 'inherit' }}>
                  {convId
                    ? 'No hay mensajes que mostrar en esta conversación.'
                    : `Todavía no le has escrito a ${nombre}. Tu primer mensaje abre la conversación.`}
                </Typography>
              </Stack>
            )}

            {grupos.map((g) => (
              <Stack key={g.clave} spacing={1}>
                <Box sx={{ display: 'flex', justifyContent: 'center', position: 'sticky', top: 0, zIndex: 1 }}>
                  <Typography
                    variant="caption"
                    sx={{
                      px: 1.5,
                      py: 0.5,
                      borderRadius: 'var(--ae-radio-pill)',
                      bgcolor: 'var(--ae-superficie)',
                      border: '1px solid var(--ae-borde)',
                      color: 'var(--ae-texto-suave)',
                      fontWeight: 600,
                    }}
                  >
                    {etiquetaDeDia(g.clave)}
                  </Typography>
                </Box>
                {g.mensajes.map((m) => (
                  <Burbuja
                    key={m.id}
                    m={m}
                    quien={nombre}
                    onMenu={abrirMenu}
                    onReintentar={reintentarEstable}
                    onDescartar={descartarEstable}
                  />
                ))}
              </Stack>
            ))}
          </Stack>
        )}
      </Box>

      {/* ── El compositor, fijo abajo ── */}
      {puedeEscribir ? (
        <Box
          component="form"
          onSubmit={(e: React.FormEvent) => {
            e.preventDefault();
            enviar();
          }}
          sx={{
            flex: 'none',
            px: { xs: 1.5, md: 2 },
            pt: 1.5,
            pb: 'calc(12px + env(safe-area-inset-bottom))',
            borderTop: '1px solid var(--ae-borde)',
            bgcolor: 'var(--ae-superficie)',
          }}
        >
          <Stack direction="row" spacing={1} alignItems="flex-end">
            <TextField
              multiline
              maxRows={5}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (accionDeTecla({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing }) === 'ENVIAR') {
                  e.preventDefault();
                  enviar();
                }
              }}
              placeholder="Escribe un mensaje"
              error={validacion.restantes < 0}
              inputProps={{ 'aria-label': `Mensaje para ${nombre}`, 'aria-describedby': 'mensaje-ayuda' }}
              // 16 px: con menos, el iPhone hace zoom al enfocar el campo.
              sx={{ '& .MuiInputBase-input': { fontSize: '1rem' }, '& .MuiOutlinedInput-root': { borderRadius: 'var(--ae-radio-lg)' } }}
            />
            <Tooltip title={validacion.valido ? 'Enviar mensaje' : (validacion.motivo ?? '')} placement="top">
              <span>
                <IconButton
                  type="submit"
                  color="primary"
                  aria-label="Enviar mensaje"
                  disabled={!validacion.valido}
                  sx={{
                    flexShrink: 0,
                    width: 44,
                    height: 44,
                    bgcolor: validacion.valido ? 'var(--ae-primario)' : 'var(--ae-superficie-hundida)',
                    color: validacion.valido ? 'var(--ae-primario-contraste)' : 'var(--ae-texto-tenue)',
                    '&:hover': { bgcolor: validacion.valido ? 'var(--ae-primario-oscuro)' : 'var(--ae-superficie-hundida)' },
                  }}
                >
                  <SendIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1} sx={{ mt: 0.5 }}>
            <Typography
              id="mensaje-ayuda"
              variant="caption"
              role={validacion.restantes < 0 ? 'alert' : undefined}
              sx={{
                color: validacion.restantes < 0 ? 'var(--ae-peligro)' : 'var(--ae-texto-tenue)',
                overflowWrap: 'anywhere',
              }}
            >
              {validacion.restantes < 0
                ? validacion.motivo
                : telefono
                  ? 'Toca enviar o Enter para mandarlo.'
                  : 'Enter envía · Shift+Enter baja de renglón'}
            </Typography>
            <ContadorDeCaracteres largo={texto.length} maximo={LIMITES_MENSAJE.cuerpo} />
          </Stack>
        </Box>
      ) : (
        <Box
          sx={{
            flex: 'none',
            px: { xs: 1.5, md: 2 },
            pt: 1.5,
            pb: 'calc(12px + env(safe-area-inset-bottom))',
            borderTop: '1px solid var(--ae-borde)',
          }}
        >
          <Alert severity="info" icon={<ShieldOutlinedIcon />}>
            {meta?.motivoBloqueo ?? 'Ya no puedes escribir en esta conversación. Puedes leer el historial.'}
          </Alert>
        </Box>
      )}

      {/* ── Menús y diálogos ── */}
      <Menu anchorEl={menuMensaje?.ancla} open={Boolean(menuMensaje)} onClose={() => setMenuMensaje(null)}>
        <MenuItem
          onClick={() => {
            const m = menuMensaje?.mensaje;
            setMenuMensaje(null);
            if (m) void ocultarMensaje(m);
          }}
        >
          Ocultar para mí
        </MenuItem>
        <MenuItem
          onClick={() => {
            setMenuMensaje(null);
            setErrorReporte(null);
            setReportando(true);
          }}
        >
          Reportar
        </MenuItem>
      </Menu>
      <DialogoDeReporte
        abierto={reportando}
        enviando={enviandoReporte}
        error={errorReporte}
        onCancelar={() => setReportando(false)}
        onEnviar={(d) => void reportar(d)}
      />
    </Box>
  );
}
