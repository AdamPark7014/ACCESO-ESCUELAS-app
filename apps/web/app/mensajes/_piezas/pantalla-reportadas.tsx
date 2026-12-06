'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined';
import { LIMITES_REPORTE } from '@escuela/dominio';
import { EstadoError, EstadoVacio, FilasEsqueleto, Pagina, useAviso, useConfirmar, usePermisos } from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import { fechaYHora } from '../../../lib/reloj';
import {
  reportadasApi,
  type EstadoDeReporte,
  type ReporteDeConversacion,
  type RevisionDeConversacion,
} from '../../../lib/api-mensajes';
import { armarHref } from './consulta';
import { ContadorDeCaracteres, SinAcceso, textoDeError } from './comunes';
import { agruparPorDia, etiquetaDeDia, horaDeBurbuja } from './dias';
import {
  AVISO_APERTURA_REGISTRADA,
  accesoAReportadas,
  contarOcultos,
  etiquetaDeOrigen,
  marcasDeOculto,
  participantes,
  quienReporto,
  sePuedeRevisar,
  veces,
} from './reportadas';

/**
 * «Conversaciones reportadas» (dirección y rectoría): los reportes que mandaron los maestros y las familias, y las
 * alertas automáticas. La lista NO trae ningún mensaje; abrir una conversación es un acto aparte, con una
 * confirmación que lo dice claro («queda registrada con tu nombre, la hora y la conversación») y una huella en la
 * bitácora. Quien revisa ve TODOS los mensajes, también los que alguno de los lados ocultó, marcados como tales.
 *
 * La administración y el soporte de la plataforma no ven esta pantalla: el menú no se las ofrece y, si llegan por la
 * dirección, se les dice por qué no.
 */

const ESTADOS: ReadonlyArray<{ valor: EstadoDeReporte; etiqueta: string }> = [
  { valor: 'ABIERTO', etiqueta: 'Abiertos' },
  { valor: 'ATENDIDO', etiqueta: 'Atendidos' },
];

function TarjetaDeReporte({
  r,
  abriendo,
  onRevisar,
}: {
  r: ReporteDeConversacion;
  abriendo: boolean;
  onRevisar: (r: ReporteDeConversacion) => void;
}) {
  return (
    <Box
      component="article"
      sx={{
        p: 2,
        border: '1px solid var(--ae-borde)',
        borderRadius: 'var(--ae-radio-lg)',
        bgcolor: 'var(--ae-superficie)',
      }}
    >
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} justifyContent="space-between" alignItems={{ sm: 'flex-start' }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
            {participantes(r)}
          </Typography>
          <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)', display: 'block' }}>
            {etiquetaDeOrigen(r.origen)} · {quienReporto(r)} ·{' '}
            <time dateTime={r.creadoEn}>{fechaYHora(r.creadoEn)}</time>
          </Typography>
        </Box>
        <Chip
          size="small"
          label={r.estado === 'ABIERTO' ? 'Abierto' : 'Atendido'}
          variant="outlined"
          sx={{
            flexShrink: 0,
            borderColor: r.estado === 'ABIERTO' ? 'var(--ae-aviso)' : 'var(--ae-exito)',
            bgcolor: r.estado === 'ABIERTO' ? 'var(--ae-aviso-fondo)' : 'var(--ae-exito-fondo)',
            color: 'var(--ae-texto)',
            fontWeight: 600,
          }}
        />
      </Stack>
      <Typography
        variant="body2"
        sx={{ mt: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
        aria-label="Motivo del reporte"
      >
        {r.descripcion}
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} justifyContent="space-between" sx={{ mt: 2 }}>
        <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
          {veces(r.revisiones)}
          {!sePuedeRevisar(r) && ' · El reporte está cerrado y la conversación ya no se abre.'}
        </Typography>
        {sePuedeRevisar(r) && (
          <Button
            variant="contained"
            onClick={() => onRevisar(r)}
            disabled={abriendo}
            startIcon={abriendo ? <CircularProgress size={18} color="inherit" /> : <VerifiedUserOutlinedIcon />}
            sx={{ minHeight: 44 }}
          >
            {abriendo ? 'Abriendo…' : 'Revisar conversación'}
          </Button>
        )}
      </Stack>
    </Box>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   LA REVISIÓN DE UNA CONVERSACIÓN
   ══════════════════════════════════════════════════════════════════════════ */

function DialogoDeCierre({
  abierto,
  cerrando,
  error,
  onCancelar,
  onConfirmar,
}: {
  abierto: boolean;
  cerrando: boolean;
  error: string | null;
  onCancelar: () => void;
  onConfirmar: (nota: string) => void;
}) {
  const [nota, setNota] = React.useState('');
  React.useEffect(() => {
    if (abierto) setNota('');
  }, [abierto]);
  const excedido = nota.trim().length > LIMITES_REPORTE.descripcion;
  return (
    <Dialog open={abierto} onClose={cerrando ? undefined : onCancelar} fullWidth maxWidth="sm" aria-labelledby="cerrar-reporte-titulo">
      <DialogTitle id="cerrar-reporte-titulo">Cerrar el reporte</DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ mb: 2 }}>
          Al cerrarlo marcas el reporte como atendido y la conversación deja de poder abrirse. Si quieres, deja una nota de lo que se
          hizo; queda en la bitácora.
        </DialogContentText>
        <TextField
          label="Nota (opcional)"
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          multiline
          minRows={3}
          fullWidth
          autoFocus
          error={excedido}
          helperText={excedido ? `La nota admite hasta ${LIMITES_REPORTE.descripcion} caracteres.` : undefined}
          sx={{ '& .MuiInputBase-input': { fontSize: '1rem' } }}
        />
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 0.5 }}>
          <ContadorDeCaracteres largo={nota.length} maximo={LIMITES_REPORTE.descripcion} />
        </Box>
        {error && (
          <Alert severity="error" role="alert" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onCancelar} disabled={cerrando}>
          Todavía no
        </Button>
        <Button
          variant="contained"
          onClick={() => onConfirmar(nota.trim())}
          disabled={cerrando || excedido}
          startIcon={cerrando ? <CircularProgress size={18} color="inherit" /> : undefined}
        >
          {cerrando ? 'Cerrando…' : 'Cerrar reporte'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function RevisionDeConversacionVista({
  tenantId,
  datos,
  onVolver,
  onCerrado,
}: {
  tenantId: string;
  datos: RevisionDeConversacion;
  onVolver: () => void;
  onCerrado: () => void;
}) {
  const aviso = useAviso();
  const [dialogo, setDialogo] = React.useState(false);
  const [cerrando, setCerrando] = React.useState(false);
  const [errorCierre, setErrorCierre] = React.useState<string | null>(null);
  const grupos = React.useMemo(() => agruparPorDia(datos.mensajes), [datos.mensajes]);
  const ocultos = contarOcultos(datos.mensajes);
  const { docente, familia } = datos.conversacion;
  const abierto = datos.reporte.estado === 'ABIERTO';

  async function cerrar(nota: string) {
    setCerrando(true);
    setErrorCierre(null);
    try {
      await reportadasApi.cerrar(tenantId, datos.reporte.id, nota || undefined);
      setDialogo(false);
      aviso.exito('Reporte cerrado. La conversación ya no se puede abrir.');
      onCerrado();
    } catch (e) {
      setErrorCierre(textoDeError(e));
    } finally {
      setCerrando(false);
    }
  }

  return (
    <Stack spacing={3}>
      <Alert severity="info" icon={<VerifiedUserOutlinedIcon />}>
        Abriste esta conversación el {fechaYHora(datos.revision.creadoEn)}. {AVISO_APERTURA_REGISTRADA}
      </Alert>

      <Box
        component="section"
        aria-label="Motivo del reporte"
        sx={{ p: 2, border: '1px solid var(--ae-borde)', borderRadius: 'var(--ae-radio-lg)', bgcolor: 'var(--ae-superficie)' }}
      >
        <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
          {etiquetaDeOrigen(datos.reporte.origen)} · {fechaYHora(datos.reporte.creadoEn)}
        </Typography>
        <Typography variant="body1" sx={{ mt: 0.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {datos.reporte.descripcion}
        </Typography>
      </Box>

      {datos.truncado && (
        <Alert severity="warning">
          La conversación tiene más mensajes de los que se muestran aquí. Lo que ves es lo más reciente que cabe en una revisión.
        </Alert>
      )}
      {ocultos > 0 && (
        <Alert severity="info" icon={<VisibilityOffOutlinedIcon />}>
          {ocultos === 1
            ? '1 mensaje fue ocultado por alguna de las dos partes. Aquí aparece marcado.'
            : `${ocultos} mensajes fueron ocultados por alguna de las dos partes. Aquí aparecen marcados.`}
        </Alert>
      )}

      <Box component="section" aria-label={`Mensajes entre ${docente.nombre} y ${familia.nombre}`}>
        {datos.mensajes.length === 0 ? (
          <EstadoVacio icono={<FlagOutlinedIcon />} titulo="La conversación no tiene mensajes" descripcion="Se abrió, pero todavía no se había escrito nada." />
        ) : (
          <Stack spacing={2.5} component="ol" sx={{ m: 0, p: 0, listStyle: 'none' }}>
            {grupos.map((g) => (
              <Box component="li" key={g.clave}>
                <Typography
                  variant="caption"
                  component="h3"
                  sx={{ display: 'block', textAlign: 'center', color: 'var(--ae-texto-suave)', fontWeight: 700, mb: 1.5 }}
                >
                  {etiquetaDeDia(g.clave)}
                </Typography>
                <Stack spacing={1} component="ul" sx={{ m: 0, p: 0, listStyle: 'none' }}>
                  {g.mensajes.map((m) => {
                    const delDocente = m.lado === 'DOCENTE';
                    const marcas = marcasDeOculto(m);
                    return (
                      <Box
                        component="li"
                        key={m.id}
                        sx={{
                          alignSelf: delDocente ? 'flex-start' : 'flex-end',
                          maxWidth: { xs: '92%', sm: '78%' },
                          ml: delDocente ? 0 : 'auto',
                          mr: delDocente ? 'auto' : 0,
                          p: 1.25,
                          borderRadius: 'var(--ae-radio-lg)',
                          border: marcas.length ? '1px dashed var(--ae-texto-tenue)' : '1px solid var(--ae-borde)',
                          bgcolor: delDocente ? 'var(--ae-superficie)' : 'var(--ae-primario-fondo)',
                        }}
                      >
                        <Typography variant="caption" sx={{ display: 'block', fontWeight: 700, color: 'var(--ae-texto-suave)' }}>
                          {delDocente ? docente.nombre : familia.nombre}
                        </Typography>
                        <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                          {m.cuerpo}
                        </Typography>
                        <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap" sx={{ mt: 0.5 }}>
                          <Typography variant="caption" className="ae-cifras" sx={{ color: 'var(--ae-texto-tenue)' }}>
                            {horaDeBurbuja(m.creadoEn)}
                          </Typography>
                          {marcas.map((t) => (
                            <Chip
                              key={t}
                              size="small"
                              icon={<VisibilityOffOutlinedIcon aria-hidden />}
                              label={t}
                              variant="outlined"
                              sx={{ color: 'var(--ae-texto)', borderColor: 'var(--ae-texto-tenue)' }}
                            />
                          ))}
                        </Stack>
                      </Box>
                    );
                  })}
                </Stack>
              </Box>
            ))}
          </Stack>
        )}
      </Box>

      <Stack direction={{ xs: 'column-reverse', sm: 'row' }} spacing={1.5} justifyContent="flex-end">
        <Button variant="text" onClick={onVolver} startIcon={<ArrowBackIcon />}>
          Volver a los reportes
        </Button>
        {abierto && (
          <Button variant="contained" onClick={() => setDialogo(true)} sx={{ minHeight: 44 }}>
            Cerrar reporte
          </Button>
        )}
      </Stack>

      <DialogoDeCierre
        abierto={dialogo}
        cerrando={cerrando}
        error={errorCierre}
        onCancelar={() => setDialogo(false)}
        onConfirmar={(n) => void cerrar(n)}
      />
    </Stack>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   LA PANTALLA
   ══════════════════════════════════════════════════════════════════════════ */

export function PantallaReportadas() {
  const usuario = useUsuario();
  const permisos = usePermisos();
  const confirmar = useConfirmar();
  const tenantId = usuario?.tenantId ?? null;
  const acceso = accesoAReportadas(permisos.puedeRevisarConversacionReportada, usuario?.direccionAlcance);

  const [estado, setEstado] = React.useState<EstadoDeReporte>('ABIERTO');
  const [items, setItems] = React.useState<ReporteDeConversacion[]>([]);
  const [meta, setMeta] = React.useState<{ total: number; pagina: number; recortado: boolean } | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [cargando, setCargando] = React.useState(true);
  const [cargandoMas, setCargandoMas] = React.useState(false);
  const [errorMas, setErrorMas] = React.useState<unknown>(null);
  const [abriendoId, setAbriendoId] = React.useState<string | null>(null);
  const [errorApertura, setErrorApertura] = React.useState<string | null>(null);
  const [revision, setRevision] = React.useState<RevisionDeConversacion | null>(null);
  const encabezadoRef = React.useRef<HTMLDivElement | null>(null);

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setCargando(true);
    setError(null);
    try {
      const r = await reportadasApi.lista(tenantId, estado, 1);
      setItems(r.items);
      setMeta({ total: r.total, pagina: r.pagina, recortado: r.recortado });
    } catch (e) {
      setError(e);
    } finally {
      setCargando(false);
    }
  }, [tenantId, estado]);

  React.useEffect(() => {
    if (acceso === 'SI') void cargar();
  }, [acceso, cargar]);

  const verMas = async () => {
    if (!tenantId || !meta) return;
    setCargandoMas(true);
    setErrorMas(null);
    try {
      const r = await reportadasApi.lista(tenantId, estado, meta.pagina + 1);
      setItems((actual) => [...actual, ...r.items.filter((n) => !actual.some((a) => a.id === n.id))]);
      setMeta({ total: r.total, pagina: r.pagina, recortado: r.recortado });
    } catch (e) {
      setErrorMas(e);
    } finally {
      setCargandoMas(false);
    }
  };

  async function revisar(r: ReporteDeConversacion) {
    if (!tenantId) return;
    setErrorApertura(null);
    const ok = await confirmar({
      titulo: 'Abrir la conversación',
      descripcion: (
        <>
          Vas a leer la conversación entre <strong>{participantes(r)}</strong>. {AVISO_APERTURA_REGISTRADA}
        </>
      ),
      textoConfirmar: 'Abrir y registrar',
      textoCancelar: 'Todavía no',
    });
    if (!ok.confirmado) return;
    setAbriendoId(r.id);
    try {
      setRevision(await reportadasApi.revisar(tenantId, r.id));
      // El conteo de aperturas del reporte sube: la lista se pone al día al volver.
      requestAnimationFrame(() => encabezadoRef.current?.focus());
    } catch (e) {
      setErrorApertura(textoDeError(e));
    } finally {
      setAbriendoId(null);
    }
  }

  const migas = (
    <Link href={armarHref()} style={{ color: 'var(--ae-enlace)' }}>
      Mensajes
    </Link>
  );

  if (!usuario) return null;
  if (acceso === 'NO' || !tenantId) {
    return (
      <Pagina titulo="Conversaciones reportadas" migas={migas}>
        <SinAcceso
          descripcion="Revisar una conversación reportada es de la dirección y la rectoría. La administración y el soporte de la plataforma no la ven."
        />
      </Pagina>
    );
  }
  if (acceso === 'SIN_ASIGNAR') {
    return (
      <Pagina titulo="Conversaciones reportadas" migas={migas}>
        <SinAcceso
          titulo="Tu dirección aún no tiene nivel ni carrera asignados"
          descripcion="Sin asignación no hay conversaciones que puedas revisar. Pídele a la administración que te asigne tu nivel o tu carrera."
        />
      </Pagina>
    );
  }

  if (revision) {
    return (
      <Pagina
        titulo="Revisión de la conversación"
        descripcion={`${revision.conversacion.docente.nombre} y ${revision.conversacion.familia.nombre}`}
        migas={migas}
      >
        <Box ref={encabezadoRef} tabIndex={-1} sx={{ outline: 'none' }} />
        <RevisionDeConversacionVista
          tenantId={tenantId}
          datos={revision}
          onVolver={() => {
            setRevision(null);
            void cargar();
          }}
          onCerrado={() => {
            setRevision(null);
            setEstado('ATENDIDO');
          }}
        />
      </Pagina>
    );
  }

  const hayMas = meta !== null && items.length < meta.total;

  return (
    <Pagina
      titulo="Conversaciones reportadas"
      descripcion="Reportes de maestros y familias y alertas automáticas. La lista no muestra mensajes: abrir una conversación queda registrado con tu nombre."
      migas={migas}
    >
      <ToggleButtonGroup
        exclusive
        value={estado}
        onChange={(_, v: EstadoDeReporte | null) => v && setEstado(v)}
        aria-label="Estado de los reportes"
        sx={{ alignSelf: 'flex-start', '& .MuiToggleButton-root': { minHeight: 44, px: 2.5, textTransform: 'none' } }}
      >
        {ESTADOS.map((e) => (
          <ToggleButton key={e.valor} value={e.valor}>
            {e.etiqueta}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>

      {errorApertura && (
        <Alert severity="error" role="alert" onClose={() => setErrorApertura(null)}>
          <AlertTitle>No se pudo abrir la conversación</AlertTitle>
          {errorApertura}
        </Alert>
      )}
      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}
      {cargando && error == null && <FilasEsqueleto n={3} alto={140} />}

      {!cargando && error == null && items.length === 0 && (
        <EstadoVacio
          icono={<FlagOutlinedIcon />}
          titulo={estado === 'ABIERTO' ? 'No hay reportes abiertos' : 'Aún no hay reportes atendidos'}
          descripcion={
            estado === 'ABIERTO'
              ? 'Cuando un maestro o una familia reporte una conversación, o salte una alerta automática, aparecerá aquí.'
              : 'Los reportes que cierres quedarán aquí como historial.'
          }
          accion={
            estado === 'ABIERTO' ? (
              <Button variant="outlined" onClick={() => setEstado('ATENDIDO')}>
                Ver los atendidos
              </Button>
            ) : (
              <Button variant="outlined" onClick={() => setEstado('ABIERTO')}>
                Ver los abiertos
              </Button>
            )
          }
        />
      )}

      {!cargando && meta?.recortado && (
        <Alert severity="info">Hay más reportes antiguos de los que se pueden mostrar. Atiende estos para ver los siguientes.</Alert>
      )}

      {!cargando && items.length > 0 && (
        <Stack spacing={1.5}>
          {items.map((r) => (
            <TarjetaDeReporte key={r.id} r={r} abriendo={abriendoId === r.id} onRevisar={(x) => void revisar(x)} />
          ))}
        </Stack>
      )}

      {errorMas != null && <EstadoError error={errorMas} onReintentar={() => void verMas()} />}
      {hayMas && !cargando && (
        <Box sx={{ textAlign: 'center' }}>
          <Button variant="outlined" onClick={() => void verMas()} disabled={cargandoMas}>
            {cargandoMas ? 'Cargando…' : 'Ver más reportes'}
          </Button>
        </Box>
      )}
    </Pagina>
  );
}
