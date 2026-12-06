'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Alert, Box, Button, Chip, CircularProgress, IconButton, Skeleton, Stack, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined';
import MarkEmailReadOutlinedIcon from '@mui/icons-material/MarkEmailReadOutlined';
import { EstadoError, EstadoVacio, FilasEsqueleto } from '../../../components/ui';
import { fechaCorta, fechaYHora } from '../../../lib/reloj';
import {
  comunicadosApi,
  type BandejaDeComunicados,
  type ComunicadoDetalle,
  type ComunicadoRecibido,
} from '../../../lib/api-mensajes';
import { ClipDeAdjuntos, CuerpoDeComunicado } from './comunicado-cuerpo';
import { esNoLeido, insigniaDeRecibido, textoDeEnterado, type InsigniaDeComunicado } from './comunicados';
import { armarHref, enlaceDeComunicado } from './consulta';
import { PuntoNoLeido, marcarAperturaDesdeLaLista, textoDeError, volverALaLista } from './comunes';
import { avisarCambioDeMensajes } from './sin-leer';

/**
 * La pestaña «Comunicados» de la familia y del alumno: la bandeja (tarjetas) y el comunicado abierto.
 *
 *  · Escritorio: lista a la izquierda y el comunicado a la derecha.
 *  · Teléfono: dos pantallas; al abrir uno la lista se cambia por el comunicado, con su botón de volver.
 *
 * Abrir un comunicado lo marca leído (el servidor guarda la fecha). «Enterado» es un botón aparte, solo cuando el
 * comunicado lo pidió y aún no se ha dado; después dice cuándo se dio.
 */

/** La insignia de la tarjeta: texto + ícono + color, nunca solo color. */
export function InsigniaDeComunicadoChip({ insignia }: { insignia: InsigniaDeComunicado }) {
  const exito = insignia.tono === 'exito';
  return (
    <Chip
      size="small"
      icon={exito ? <CheckCircleOutlineIcon aria-hidden /> : <MarkEmailReadOutlinedIcon aria-hidden />}
      label={insignia.etiqueta}
      sx={{
        bgcolor: exito ? 'var(--ae-exito-fondo)' : 'var(--ae-aviso-fondo)',
        border: `1px solid ${exito ? 'var(--ae-exito)' : 'var(--ae-aviso)'}`,
        color: 'var(--ae-texto)',
        fontWeight: 600,
        '& .MuiChip-icon': { color: 'inherit' },
      }}
    />
  );
}

function TarjetaDeRecibido({
  c,
  seleccionado,
  telefono,
}: {
  c: ComunicadoRecibido;
  seleccionado: boolean;
  telefono: boolean;
}) {
  const sinLeer = esNoLeido(c);
  const insignia = insigniaDeRecibido(c);
  return (
    <Box
      component={Link}
      href={enlaceDeComunicado(c.id)}
      replace={!telefono}
      scroll={false}
      aria-current={seleccionado ? 'true' : undefined}
      onClick={() => {
        if (telefono) marcarAperturaDesdeLaLista();
      }}
      sx={{
        display: 'block',
        textDecoration: 'none',
        color: 'inherit',
        p: 2,
        minHeight: 44,
        borderBottom: '1px solid var(--ae-borde)',
        bgcolor: seleccionado ? 'var(--ae-primario-fondo)' : 'transparent',
        '&:hover': { bgcolor: seleccionado ? 'var(--ae-primario-fondo)' : 'var(--ae-superficie-hundida)' },
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="flex-start">
        <Box sx={{ pt: 0.75, width: 10, flexShrink: 0 }}>{sinLeer && <PuntoNoLeido etiqueta="Sin leer" />}</Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Stack direction="row" spacing={1} justifyContent="space-between" alignItems="baseline">
            <Typography variant="subtitle2" component="h3" sx={{ fontWeight: sinLeer ? 700 : 600, overflowWrap: 'anywhere' }}>
              {c.titulo}
            </Typography>
            <Typography
              variant="caption"
              component="time"
              dateTime={c.creadoEn}
              className="ae-cifras"
              sx={{ flexShrink: 0, color: sinLeer ? 'var(--ae-primario-texto)' : 'var(--ae-texto-tenue)', fontWeight: sinLeer ? 700 : 400 }}
            >
              {fechaCorta(c.creadoEn)}
            </Typography>
          </Stack>
          <Typography
            variant="body2"
            sx={{
              mt: 0.5,
              color: 'var(--ae-texto-suave)',
              overflowWrap: 'anywhere',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {c.extracto}
          </Typography>
          <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap" sx={{ mt: 1 }}>
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)', overflowWrap: 'anywhere' }}>
              {c.autor.nombre}
              {c.autor.etiquetaRol ? ` · ${c.autor.etiquetaRol}` : ''}
            </Typography>
            <ClipDeAdjuntos cuantos={c.adjuntos} />
            {insignia && <InsigniaDeComunicadoChip insignia={insignia} />}
          </Stack>
        </Box>
      </Stack>
    </Box>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   EL COMUNICADO ABIERTO
   ══════════════════════════════════════════════════════════════════════════ */

function DetalleDeRecibido({
  tenantId,
  id,
  telefono,
  onVolver,
  onAcuse,
}: {
  tenantId: string;
  id: string;
  telefono: boolean;
  onVolver: () => void;
  /** El acuse cambió (se leyó o se dio el «Enterado»): la tarjeta de la lista se pone al día. */
  onAcuse: (id: string, acuse: { leidoEn: string | null; enteradoEn: string | null }) => void;
}) {
  const [c, setC] = React.useState<ComunicadoDetalle | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [errorLeido, setErrorLeido] = React.useState<string | null>(null);
  const [confirmando, setConfirmando] = React.useState(false);
  const [errorEnterado, setErrorEnterado] = React.useState<string | null>(null);
  const encabezadoRef = React.useRef<HTMLDivElement | null>(null);
  // `onAcuse` cambia en cada render del padre: va en una ref para que el comunicado solo se vuelva a pedir si cambia el id.
  const onAcuseRef = React.useRef(onAcuse);
  React.useEffect(() => {
    onAcuseRef.current = onAcuse;
  }, [onAcuse]);

  const cargar = React.useCallback(async () => {
    setError(null);
    setC(null);
    setErrorLeido(null);
    setErrorEnterado(null);
    try {
      const d = await comunicadosApi.ver(tenantId, id);
      setC(d);
      if (!d.leidoEn) {
        try {
          const r = await comunicadosApi.marcarLeido(tenantId, id);
          setC((actual) => (actual && actual.id === id ? { ...actual, leidoEn: r.leidoEn } : actual));
          onAcuseRef.current(id, { leidoEn: r.leidoEn, enteradoEn: d.enteradoEn });
          avisarCambioDeMensajes();
        } catch (e) {
          // Leerlo no depende de que quede el acuse: se avisa sin tapar el texto.
          setErrorLeido(textoDeError(e));
        }
      }
    } catch (e) {
      setError(e);
    }
  }, [tenantId, id]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  // Al abrir uno en el teléfono, el foco va al encabezado de la pantalla nueva (no se queda en la tarjeta).
  const idAbierto = c?.id;
  React.useEffect(() => {
    if (idAbierto && telefono) encabezadoRef.current?.focus();
  }, [idAbierto, telefono]);

  async function darEnterado() {
    setConfirmando(true);
    setErrorEnterado(null);
    try {
      const r = await comunicadosApi.enterado(tenantId, id);
      setC((actual) => (actual ? { ...actual, leidoEn: r.leidoEn, enteradoEn: r.enteradoEn } : actual));
      onAcuse(id, { leidoEn: r.leidoEn, enteradoEn: r.enteradoEn });
      avisarCambioDeMensajes();
    } catch (e) {
      setErrorEnterado(textoDeError(e));
    } finally {
      setConfirmando(false);
    }
  }

  return (
    <Box
      component="article"
      aria-label="Comunicado"
      sx={{
        border: telefono ? 'none' : '1px solid var(--ae-borde)',
        borderRadius: telefono ? 0 : 'var(--ae-radio-lg)',
        bgcolor: 'var(--ae-superficie)',
        height: telefono ? 'auto' : '100%',
        overflowY: telefono ? 'visible' : 'auto',
        minWidth: 0,
      }}
      className="ae-scroll-fino"
    >
      <Stack
        direction="row"
        alignItems="center"
        spacing={1}
        sx={{ px: { xs: 0, md: 2 }, py: 1, borderBottom: '1px solid var(--ae-borde)', minHeight: 56 }}
      >
        {telefono && (
          <IconButton onClick={onVolver} aria-label="Volver a la lista de comunicados" edge="start">
            <ArrowBackIcon />
          </IconButton>
        )}
        <Typography
          ref={encabezadoRef}
          tabIndex={-1}
          variant="subtitle1"
          component="p"
          sx={{ fontWeight: 700, outline: 'none' }}
        >
          Comunicado
        </Typography>
      </Stack>

      <Box sx={{ p: { xs: 0, md: 3 }, pt: { xs: 2.5, md: 3 } }}>
        {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}

        {c === null && error == null && (
          <Stack spacing={1.5} role="status" aria-busy aria-label="Cargando el comunicado">
            <Skeleton variant="text" width="70%" height={36} />
            <Skeleton variant="text" width="40%" />
            <Skeleton variant="rounded" height={140} />
          </Stack>
        )}

        {c && (
          <Stack spacing={3}>
            {errorLeido && (
              <Alert severity="warning">
                No pude registrar que lo leíste ({errorLeido}). Puedes seguir leyendo; se intentará de nuevo al volver a abrirlo.
              </Alert>
            )}

            <CuerpoDeComunicado tenantId={tenantId} comunicado={c} />

            {c.pideConfirmacion && (
              <Box
                component="section"
                aria-label="Enterado"
                sx={{
                  p: 2,
                  border: '1px solid',
                  borderColor: c.enteradoEn ? 'var(--ae-exito)' : 'var(--ae-aviso)',
                  borderRadius: 'var(--ae-radio-md)',
                  bgcolor: c.enteradoEn ? 'var(--ae-exito-fondo)' : 'var(--ae-aviso-fondo)',
                }}
              >
                {c.enteradoEn ? (
                  <Stack direction="row" spacing={1} alignItems="center">
                    <CheckCircleOutlineIcon aria-hidden sx={{ color: 'var(--ae-exito)' }} />
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {textoDeEnterado(c.enteradoEn)}
                    </Typography>
                  </Stack>
                ) : (
                  <Stack spacing={1.5}>
                    <Typography variant="body2">
                      El colegio pide que confirmes que leíste este comunicado. Al tocar «Enterado» queda registrada la fecha y la
                      hora.
                    </Typography>
                    {errorEnterado && (
                      <Alert severity="error" role="alert">
                        {errorEnterado}
                      </Alert>
                    )}
                    <Box>
                      <Button
                        variant="contained"
                        onClick={() => void darEnterado()}
                        disabled={confirmando}
                        startIcon={confirmando ? <CircularProgress size={18} color="inherit" /> : <CheckCircleOutlineIcon />}
                        sx={{ minHeight: 44 }}
                      >
                        {confirmando ? 'Confirmando…' : errorEnterado ? 'Reintentar: Enterado' : 'Enterado'}
                      </Button>
                    </Box>
                  </Stack>
                )}
              </Box>
            )}

            {!c.pideConfirmacion && c.leidoEn && (
              <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                Leído el {fechaYHora(c.leidoEn)}
              </Typography>
            )}
          </Stack>
        )}
      </Box>
    </Box>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   LA BANDEJA
   ══════════════════════════════════════════════════════════════════════════ */

export interface PropsComunicadosRecibidos {
  tenantId: string;
  comunicadoId: string | null;
  telefono: boolean;
}

export function ComunicadosRecibidos({ tenantId, comunicadoId, telefono }: PropsComunicadosRecibidos) {
  const router = useRouter();
  const [bandeja, setBandeja] = React.useState<BandejaDeComunicados | null>(null);
  const [items, setItems] = React.useState<ComunicadoRecibido[]>([]);
  const [sinLeer, setSinLeer] = React.useState(0);
  const [error, setError] = React.useState<unknown>(null);
  const [cargandoMas, setCargandoMas] = React.useState(false);
  const [errorMas, setErrorMas] = React.useState<unknown>(null);

  const cargar = React.useCallback(async () => {
    setError(null);
    setBandeja(null);
    try {
      const r = await comunicadosApi.bandeja(tenantId, 1);
      setBandeja(r);
      setItems(r.items);
      setSinLeer(r.sinLeer);
    } catch (e) {
      setError(e);
    }
  }, [tenantId]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const verMas = async () => {
    if (!bandeja) return;
    setCargandoMas(true);
    setErrorMas(null);
    try {
      const siguiente = bandeja.pagina + 1;
      const r = await comunicadosApi.bandeja(tenantId, siguiente);
      setBandeja(r);
      setItems((actual) => [...actual, ...r.items.filter((n) => !actual.some((a) => a.id === n.id))]);
      setSinLeer(r.sinLeer);
    } catch (e) {
      setErrorMas(e);
    } finally {
      setCargandoMas(false);
    }
  };

  /** Se leyó o se dio el «Enterado»: la tarjeta y el contador cambian sin volver a pedir la lista. */
  const itemsRef = React.useRef(items);
  itemsRef.current = items;
  const alAcusar = React.useCallback((id: string, acuse: { leidoEn: string | null; enteradoEn: string | null }) => {
    const antes = itemsRef.current.find((c) => c.id === id);
    if (antes && esNoLeido(antes) && (acuse.leidoEn || acuse.enteradoEn)) setSinLeer((n) => Math.max(0, n - 1));
    setItems((actual) =>
      actual.map((c) =>
        c.id === id ? { ...c, leidoEn: acuse.leidoEn ?? c.leidoEn, enteradoEn: acuse.enteradoEn ?? c.enteradoEn } : c,
      ),
    );
  }, []);

  const volver = () => volverALaLista(router, armarHref({ pestana: 'comunicados' }));
  const hayMas = bandeja !== null && items.length < bandeja.total;

  const lista = (
    <Box
      component="section"
      aria-label="Comunicados recibidos"
      sx={{
        border: '1px solid var(--ae-borde)',
        borderRadius: 'var(--ae-radio-lg)',
        bgcolor: 'var(--ae-superficie)',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        height: telefono ? 'auto' : '100%',
        minHeight: 0,
      }}
    >
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        sx={{ flex: 'none', px: 2, py: 1.5, borderBottom: '1px solid var(--ae-borde)' }}
      >
        <Typography variant="h5" component="h2">
          Comunicados
        </Typography>
        {sinLeer > 0 && (
          <Typography variant="caption" sx={{ fontWeight: 700, color: 'var(--ae-primario-texto)' }}>
            {sinLeer === 1 ? '1 sin leer' : `${sinLeer} sin leer`}
          </Typography>
        )}
      </Stack>

      <Box className="ae-scroll-fino" sx={{ flex: 1, minHeight: 0, overflowY: telefono ? 'visible' : 'auto' }}>
        {error != null && (
          <Box sx={{ p: 2 }}>
            <EstadoError error={error} onReintentar={() => void cargar()} />
          </Box>
        )}
        {bandeja === null && error == null && (
          <Box sx={{ p: 2 }}>
            <FilasEsqueleto n={4} alto={96} />
          </Box>
        )}
        {bandeja !== null && items.length === 0 && (
          <EstadoVacio
            enTarjeta={false}
            icono={<CampaignOutlinedIcon />}
            titulo="Aún no hay comunicados"
            descripcion="Cuando la escuela o un maestro mande un comunicado a tu familia, lo verás aquí y te llegará un aviso."
            accion={
              <Button variant="outlined" onClick={() => void cargar()}>
                Revisar de nuevo
              </Button>
            }
          />
        )}
        {items.map((c) => (
          <TarjetaDeRecibido key={c.id} c={c} seleccionado={c.id === comunicadoId} telefono={telefono} />
        ))}
        {errorMas != null && (
          <Box sx={{ px: 2, pt: 2 }}>
            <EstadoError error={errorMas} onReintentar={() => void verMas()} />
          </Box>
        )}
        {hayMas && (
          <Box sx={{ p: 2, textAlign: 'center' }}>
            <Button variant="outlined" onClick={() => void verMas()} disabled={cargandoMas}>
              {cargandoMas ? 'Cargando…' : 'Ver más comunicados'}
            </Button>
          </Box>
        )}
      </Box>
    </Box>
  );

  const detalle = comunicadoId ? (
    <DetalleDeRecibido
      key={comunicadoId}
      tenantId={tenantId}
      id={comunicadoId}
      telefono={telefono}
      onVolver={volver}
      onAcuse={alAcusar}
    />
  ) : null;

  if (telefono) return detalle ?? lista;

  return (
    <Box
      sx={{
        display: 'grid',
        gap: 2,
        gridTemplateColumns: 'minmax(300px, 420px) minmax(0, 1fr)',
        alignItems: 'stretch',
        height: 'clamp(520px, calc(100dvh - 280px), 920px)',
      }}
    >
      <Box sx={{ minHeight: 0, minWidth: 0 }}>{lista}</Box>
      <Box sx={{ minHeight: 0, minWidth: 0 }}>
        {detalle ?? (
          <Box
            sx={{
              height: '100%',
              border: '1px solid var(--ae-borde)',
              borderRadius: 'var(--ae-radio-lg)',
              bgcolor: 'var(--ae-superficie)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <EstadoVacio
              enTarjeta={false}
              icono={<CampaignOutlinedIcon />}
              titulo="Elige un comunicado"
              descripcion="Toca uno de la lista para leerlo completo. Los que piden «Enterado» llevan su botón al final."
            />
          </Box>
        )}
      </Box>
    </Box>
  );
}
