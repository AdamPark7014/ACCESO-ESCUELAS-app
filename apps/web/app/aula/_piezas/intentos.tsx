'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';

import { Cargando, EstadoError, useAviso, useConfirmar } from '../../../components/ui';
import {
  CALIFICACION_MAXIMA,
  CALIFICACION_MINIMA,
  intentosDeTarea,
  type EntregasDeTarea,
  type IntentoDeEntrega,
  type IntentosDelAlumno,
} from '../../../lib/api';
import { fechaYHora } from '../../../lib/reloj';
import { PanelAutoriaMaestro } from './autoria';

/**
 * Lo que mandó un alumno, intento por intento, y dónde el maestro lo revisa.
 *
 * La bandeja de `entregas.tsx` es la lista del grupo (quién entregó, nota
 * rápida). Esto es la entrega abierta: los archivos (se bajan con la sesión,
 * porque un enlace suelto no lleva el token), el texto, la rúbrica por niveles,
 * la nota y la retroalimentación privada, y «devolver para corregir», que le
 * reabre la tarea al alumno para que mande otro intento.
 */

const MOTIVO: Record<string, string> = {
  CERRADA: 'la tarea ya cerró',
  SIN_INTENTOS: 'ya usó todos sus intentos',
  AUN_NO_ABRE: 'la tarea todavía no abre',
};

function tamano(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function estadoLegible(i: IntentoDeEntrega): string {
  if (i.estado === 'DEVUELTO') return 'Devuelto para corregir';
  if (i.estado === 'CALIFICADO') return `Calificado: ${i.calificacion}`;
  return 'Sin calificar';
}

type Rubrica = EntregasDeTarea['rubrica'];

export function DialogoIntentos({
  tenantId,
  tareaId,
  alumno,
  rubrica,
  onCerrar,
}: {
  tenantId: string;
  tareaId: string;
  alumno: { id: string; nombre: string };
  rubrica: Rubrica;
  onCerrar: (cambio: boolean) => void;
}) {
  const tema = useTheme();
  const telefono = useMediaQuery(tema.breakpoints.down('sm'));
  const [datos, setDatos] = React.useState<IntentosDelAlumno | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [elegido, setElegido] = React.useState(0);
  const [cambio, setCambio] = React.useState(false);
  const primera = React.useRef(true);
  const confirmar = useConfirmar();
  /** Lo que el maestro tecleó y no ha guardado: no se tira sin preguntar. */
  const sucio = React.useRef(false);
  const siguePerdiendo = async () =>
    !sucio.current ||
    (
      await confirmar({
        titulo: '¿Salir sin guardar?',
        descripcion: 'Tienes cambios en la revisión que todavía no se guardaron.',
        textoConfirmar: 'Salir sin guardar',
        destructivo: true,
      })
    ).confirmado;
  const cerrar = async () => {
    if (await siguePerdiendo()) onCerrar(cambio);
  };

  const cargar = React.useCallback(async () => {
    setError(null);
    try {
      const d = await intentosDeTarea.lista(tenantId, tareaId, alumno.id);
      setDatos(d);
      // Al abrir, el último intento (el que normalmente se revisa); al recargar
      // tras guardar, el mismo que el maestro tenía delante.
      // (Se decide aquí y no dentro del actualizador: React lo corre después,
      // cuando la bandera ya cambió.)
      const ultimo = Math.max(0, d.intentos.length - 1);
      if (primera.current) {
        primera.current = false;
        setElegido(ultimo);
      } else setElegido((e) => Math.min(e, ultimo));
    } catch (e) {
      setError(e);
    }
  }, [tenantId, tareaId, alumno.id]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const intento = datos?.intentos[elegido] ?? null;
  const primerNombre = alumno.nombre.split(/\s+/)[0];

  return (
    <Dialog
      open
      onClose={() => void cerrar()}
      fullScreen={telefono}
      maxWidth="md"
      fullWidth
      aria-labelledby="titulo-intentos"
    >
      <DialogTitle id="titulo-intentos" sx={{ pb: 0.5 }}>
        {alumno.nombre}
      </DialogTitle>
      <DialogContent sx={{ pt: 0 }}>
        {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}
        {!datos && error == null && <Cargando etiqueta="Abriendo la entrega…" alto={200} />}
        {datos && (
          <Stack spacing={2}>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              {resumenDePermiso(datos)}
            </Typography>
            {datos.intentos.length === 0 ? (
              <Alert severity="info">
                {primerNombre} no ha mandado nada por la plataforma. Si te la dio en papel,
                regístralo desde la lista y ponle nota ahí.
              </Alert>
            ) : (
              <>
                {datos.intentos.length > 1 && (
                  <Tabs
                    value={elegido}
                    onChange={async (_e, v: number) => {
                      if (await siguePerdiendo()) {
                        sucio.current = false;
                        setElegido(v);
                      }
                    }}
                    variant="scrollable"
                    allowScrollButtonsMobile
                    aria-label="Intentos"
                  >
                    {datos.intentos.map((i, n) => (
                      <Tab key={i.id} value={n} label={`Intento ${i.numero}`} />
                    ))}
                  </Tabs>
                )}
                {intento && (
                  <RevisarIntento
                    // Con la nota, el estado y la fecha en la llave: tras guardar se
                    // vuelve a montar con lo que dejó el servidor y la caja no queda
                    // con un valor viejo que la siguiente guardada pisaría.
                    key={`${intento.id}:${intento.calificacion}:${intento.estado}:${intento.calificadoEn}`}
                    alCambiar={(v) => {
                      sucio.current = v;
                    }}
                    puede={datos.puede}
                    tenantId={tenantId}
                    intento={intento}
                    rubrica={rubrica}
                    primerNombre={primerNombre}
                    alGuardar={async () => {
                      sucio.current = false;
                      setCambio(true);
                      await cargar();
                    }}
                  />
                )}
                {/* Tanda 3: cómo se escribió, declaración de IA y defensa oral. Sin porcentajes. */}
                <PanelAutoriaMaestro tenantId={tenantId} tareaId={tareaId} alumno={alumno} />
              </>
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => void cerrar()}>Cerrar</Button>
      </DialogActions>
    </Dialog>
  );
}

function resumenDePermiso(d: IntentosDelAlumno): string {
  const partes: string[] = [];
  const n = d.intentos.length;
  partes.push(n === 0 ? 'Sin intentos' : `${n} ${n === 1 ? 'intento' : 'intentos'}`);
  if (d.puede === null) partes.push('se entrega en papel');
  else if (d.puede.permitido) {
    partes.push(
      d.puede.restantes === null
        ? 'puede mandar otro'
        : d.puede.restantes === 0
          ? 'puede mandar uno más'
          : `puede mandar ${d.puede.restantes + 1} más`,
    );
  } else partes.push(`ya no puede mandar otro: ${MOTIVO[d.puede.motivo] ?? d.puede.motivo}`);
  if (d.excepcion) {
    const extra: string[] = [];
    if (d.excepcion.venceEn) extra.push(`prórroga al ${fechaYHora(d.excepcion.venceEn)}`);
    if (d.excepcion.intentosExtra > 0) extra.push(`+${d.excepcion.intentosExtra} intentos`);
    if (extra.length) partes.push(extra.join(', '));
  }
  return partes.join(' · ');
}

function RevisarIntento({
  tenantId,
  intento,
  rubrica,
  primerNombre,
  alGuardar,
  alCambiar,
  puede,
}: {
  tenantId: string;
  intento: IntentoDeEntrega;
  rubrica: Rubrica;
  primerNombre: string;
  alGuardar: () => Promise<void>;
  alCambiar: (hayCambios: boolean) => void;
  puede: IntentosDelAlumno['puede'];
}) {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  /** Criterios que no se pueden elegir: se avisa, no se esconden. */
  const sinNiveles = (rubrica?.criterios ?? []).filter((c) => (c.niveles ?? []).length === 0);
  const criterios = (rubrica?.criterios ?? []).filter((c) => (c.niveles ?? []).length > 0);
  const conRubrica = criterios.length > 0;
  const inicialNiveles = React.useMemo(
    () =>
      Object.fromEntries(
        intento.evaluaciones
          .filter((e) => e.nivelId)
          .map((e) => [e.criterioId, e.nivelId as string]),
      ),
    [intento.evaluaciones],
  );
  const [niveles, setNiveles] = React.useState<Record<string, string>>(inicialNiveles);
  const [nota, setNota] = React.useState(
    intento.calificacion === null ? '' : String(intento.calificacion),
  );
  const [texto, setTexto] = React.useState(intento.observacion ?? '');
  /** Solo se manda la nota si el maestro la tecleó (no por diferir del servidor). */
  const [notaTecleada, setNotaTecleada] = React.useState(false);
  const [ocupado, setOcupado] = React.useState<null | 'guardar' | 'devolver'>(null);
  const [bajando, setBajando] = React.useState<string | null>(null);

  const nivelesCambiados = criterios.filter(
    (c) => niveles[c.id] && niveles[c.id] !== inicialNiveles[c.id],
  );
  const redondo = (n: number) => Math.round(n * 100) / 100;
  const puntosRubrica = redondo(
    criterios.reduce((s, c) => {
      const n = (c.niveles ?? []).find((x) => x.id === niveles[c.id]);
      return s + (n?.puntos ?? 0);
    }, 0),
  );
  const maxRubrica = redondo(criterios.reduce((s, c) => s + c.maxPuntos, 0));
  const faltanCriterios = criterios.filter((c) => !niveles[c.id]).length;

  const notaLimpia = nota.trim().replace(',', '.');
  const notaNum = notaLimpia === '' ? null : Number(notaLimpia);
  const notaMal =
    notaNum !== null &&
    (!Number.isFinite(notaNum) || notaNum < CALIFICACION_MINIMA || notaNum > CALIFICACION_MAXIMA);
  const notaCambio = notaTecleada && notaNum !== intento.calificacion;
  const textoCambio = (texto.trim() || null) !== (intento.observacion ?? null);
  const hayCambios = nivelesCambiados.length > 0 || notaCambio || textoCambio;
  React.useEffect(() => alCambiar(hayCambios), [hayCambios, alCambiar]);
  const yaCalificado = intento.calificacion !== null;

  async function guardar(devolver: boolean) {
    if (devolver && yaCalificado) {
      const c = await confirmar({
        titulo: `¿Devolver a ${primerNombre} para que corrija?`,
        descripcion: `La nota de ${intento.calificacion} deja de contar en su promedio mientras corrige, y vuelve a contar con la nueva entrega.`,
        textoConfirmar: 'Devolver',
      });
      if (!c.confirmado) return;
    }
    setOcupado(devolver ? 'devolver' : 'guardar');
    try {
      // La rúbrica completa pone la nota en el servidor; entonces la caja de
      // nota no la pisa. Incompleta, la nota escrita a mano sí cuenta.
      let notaDeRubrica = false;
      if (nivelesCambiados.length > 0) {
        const r = await intentosDeTarea.rubrica(
          tenantId,
          intento.id,
          nivelesCambiados.map((c) => ({
            criterioId: c.id,
            nivelId: niveles[c.id],
          })),
        );
        notaDeRubrica = r.calificacion !== null;
      }
      const datos: {
        calificacion?: number | null;
        observacion?: string | null;
        devolver?: boolean;
      } = {};
      if (notaCambio && !notaDeRubrica) datos.calificacion = notaNum;
      const notaDescartada = notaCambio && notaDeRubrica;
      if (textoCambio) datos.observacion = texto.trim() || null;
      if (devolver) datos.devolver = true;
      if (Object.keys(datos).length > 0)
        await intentosDeTarea.calificar(tenantId, intento.id, datos);
      // Devolver no basta si la tarea ya cerró: hace falta una prórroga.
      const cerrada = puede !== null && !puede.permitido && puede.motivo === 'CERRADA';
      if (devolver && cerrada) {
        aviso.aviso(
          `Se la devolviste a ${primerNombre}, pero la tarea ya cerró: dale una prórroga para que pueda mandar la corrección.`,
        );
      } else if (devolver) {
        aviso.exito(`Se la devolviste a ${primerNombre}: ya puede mandar otro intento.`);
      } else if (notaDescartada) {
        aviso.aviso(
          'Revisión guardada. La nota salió de la rúbrica completa, no de la que escribiste.',
        );
      } else {
        aviso.exito('Revisión guardada.');
      }
      await alGuardar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  async function quitarDevolucion() {
    setOcupado('guardar');
    try {
      await intentosDeTarea.calificar(tenantId, intento.id, { devolver: false });
      aviso.exito(
        `Listo: ese intento vuelve a contar y ${primerNombre} ya no tiene que corregirlo.`,
      );
      await alGuardar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  async function bajar(a: { id: string; nombre: string }) {
    setBajando(a.id);
    try {
      await intentosDeTarea.descargar(tenantId, a);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setBajando(null);
    }
  }

  return (
    <Stack spacing={2.5}>
      <Typography
        variant="caption"
        component="p"
        sx={{
          color: intento.tarde ? 'var(--ae-aviso)' : 'var(--ae-texto-suave)',
        }}
      >
        Enviado {fechaYHora(intento.enviadoEn)}
        {intento.tarde ? ' · tarde' : ''} · {estadoLegible(intento)} · recibo{' '}
        <Box component="span" className="ae-cifras">
          {intento.recibo}
        </Box>
      </Typography>

      {intento.texto && (
        <Box>
          <Typography variant="subtitle2" component="h3" sx={{ mb: 0.75 }}>
            Su respuesta
          </Typography>
          <Paper
            variant="outlined"
            sx={{
              p: 2,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              maxHeight: 320,
              overflow: 'auto',
            }}
          >
            <Typography variant="body2">{intento.texto}</Typography>
          </Paper>
        </Box>
      )}

      {intento.archivos.length > 0 && (
        <Box>
          <Typography variant="subtitle2" component="h3" sx={{ mb: 0.75 }}>
            Archivos
          </Typography>
          <Paper variant="outlined" component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {intento.archivos.map((a, n) => (
              <li key={a.id}>
                {n > 0 && <Divider component="div" />}
                <Stack direction="row" spacing={1.5} alignItems="center" sx={{ px: 2, py: 1 }}>
                  <InsertDriveFileOutlinedIcon
                    fontSize="small"
                    aria-hidden
                    sx={{ color: 'var(--ae-texto-tenue)' }}
                  />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" noWrap title={a.nombre}>
                      {a.nombre}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                      {tamano(a.bytes)}
                      {a.revision === 'SIN_REVISAR' ? ' · sin revisión de antivirus' : ''}
                    </Typography>
                  </Box>
                  <Button
                    size="small"
                    startIcon={<FileDownloadOutlinedIcon />}
                    disabled={bajando !== null}
                    onClick={() => void bajar(a)}
                    aria-label={`Descargar ${a.nombre}`}
                  >
                    {bajando === a.id ? 'Bajando…' : 'Descargar'}
                  </Button>
                </Stack>
              </li>
            ))}
          </Paper>
        </Box>
      )}

      {sinNiveles.length > 0 && (
        <Alert severity="warning">
          {sinNiveles.length === 1
            ? `El criterio «${sinNiveles[0].nombre}» no tiene niveles y no se puede calificar con la rúbrica.`
            : `${sinNiveles.length} criterios no tienen niveles y no se pueden calificar con la rúbrica.`}{' '}
          Agrégaselos en la rúbrica de la tarea, o pon la nota a mano.
        </Alert>
      )}

      {conRubrica && (
        <Box>
          <Stack direction="row" alignItems="baseline" spacing={1} sx={{ mb: 0.75 }}>
            <Typography variant="subtitle2" component="h3" sx={{ flex: 1 }}>
              Rúbrica
            </Typography>
            <Typography
              variant="caption"
              className="ae-cifras"
              sx={{ color: 'var(--ae-texto-suave)' }}
            >
              {puntosRubrica} de {maxRubrica} puntos
              {faltanCriterios > 0 ? ` · faltan ${faltanCriterios}` : ''}
            </Typography>
          </Stack>
          <Stack spacing={1.5}>
            {criterios.map((c) => (
              <Box key={c.id}>
                <Typography variant="body2" fontWeight={600} sx={{ mb: 0.5 }}>
                  {c.nombre}{' '}
                  <Box component="span" sx={{ fontWeight: 400, color: 'var(--ae-texto-suave)' }}>
                    · hasta {c.maxPuntos}
                  </Box>
                </Typography>
                <ToggleButtonGroup
                  exclusive
                  value={niveles[c.id] ?? null}
                  onChange={(_e, v: string | null) => {
                    if (v) setNiveles((s) => ({ ...s, [c.id]: v }));
                  }}
                  aria-label={`Nivel en ${c.nombre}`}
                  sx={{
                    flexWrap: 'wrap',
                    gap: 0.75,
                    '& .MuiToggleButtonGroup-grouped': {
                      border: '1px solid var(--ae-borde) !important',
                      borderRadius: 'var(--ae-radio-sm) !important',
                      m: 0,
                    },
                    // El nivel elegido tiene que leerse de un vistazo: relleno de
                    // marca, no el gris casi invisible de MUI.
                    '& .MuiToggleButtonGroup-grouped.Mui-selected': {
                      bgcolor: 'var(--ae-primario)',
                      color: 'var(--ae-primario-contraste)',
                      borderColor: 'var(--ae-primario) !important',
                      fontWeight: 700,
                      '&:hover': { bgcolor: 'var(--ae-primario-oscuro)' },
                    },
                  }}
                >
                  {(c.niveles ?? []).map((n) => (
                    <ToggleButton
                      key={n.id}
                      value={n.id}
                      sx={{ textTransform: 'none', px: 1.5, py: 0.75, minHeight: 44 }}
                    >
                      {n.nombre} · {n.puntos}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
                {(() => {
                  // La descripción del nivel elegido es el contenido de la
                  // rúbrica: se lee siempre, no solo al pasar el ratón.
                  const n = (c.niveles ?? []).find((x) => x.id === niveles[c.id]);
                  return n?.descripcion ? (
                    <Typography
                      variant="caption"
                      component="p"
                      sx={{ mt: 0.5, color: 'var(--ae-texto-suave)' }}
                    >
                      {n.descripcion}
                    </Typography>
                  ) : null;
                })()}
              </Box>
            ))}
          </Stack>
        </Box>
      )}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'flex-start' }}>
        <TextField
          size="small"
          label="Calificación"
          type="number"
          value={nota}
          onChange={(e) => {
            setNota(e.target.value);
            setNotaTecleada(true);
          }}
          disabled={ocupado !== null}
          error={notaMal}
          inputProps={{ min: CALIFICACION_MINIMA, max: CALIFICACION_MAXIMA }}
          helperText={
            notaMal
              ? `De ${CALIFICACION_MINIMA} a ${CALIFICACION_MAXIMA}`
              : conRubrica
                ? 'Con la rúbrica completa sale sola'
                : `Sobre ${CALIFICACION_MAXIMA}`
          }
          sx={{ width: { xs: '100%', sm: 180 }, flexShrink: 0 }}
        />
        <TextField
          size="small"
          fullWidth
          multiline
          minRows={3}
          label={`Para ${primerNombre}`}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          disabled={ocupado !== null}
          inputProps={{ maxLength: 1000 }}
          helperText="Solo lo ven el alumno y su familia. Para devolverla, dile qué corregir."
          InputProps={{
            startAdornment: (
              <LockIcon
                fontSize="small"
                aria-hidden
                sx={{
                  mr: 1,
                  alignSelf: 'flex-start',
                  mt: 0.25,
                  color: 'var(--ae-texto-tenue)',
                }}
              />
            ),
          }}
        />
      </Stack>

      <Stack direction={{ xs: 'column-reverse', sm: 'row' }} spacing={1} justifyContent="flex-end">
        {intento.estado === 'DEVUELTO' ? (
          <Button
            variant="text"
            disabled={ocupado !== null || hayCambios}
            onClick={() => void quitarDevolucion()}
          >
            Quitar la devolución
          </Button>
        ) : (
          <Button
            variant="outlined"
            // El texto automático de un cuestionario cerrado por tiempo no es
            // una instrucción para corregir.
            disabled={
              ocupado !== null ||
              notaMal ||
              texto.trim() === '' ||
              texto.trim().startsWith('Se cerró solo')
            }
            onClick={() => void guardar(true)}
          >
            {ocupado === 'devolver' ? 'Devolviendo…' : 'Devolver para corregir'}
          </Button>
        )}
        <Button
          variant="contained"
          disabled={ocupado !== null || notaMal || !hayCambios}
          onClick={() => void guardar(false)}
        >
          {ocupado === 'guardar' ? 'Guardando…' : 'Guardar revisión'}
        </Button>
      </Stack>
    </Stack>
  );
}
