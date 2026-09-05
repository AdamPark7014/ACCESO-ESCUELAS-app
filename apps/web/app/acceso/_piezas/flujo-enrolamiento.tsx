'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  MenuItem,
  Stack,
  Step,
  StepLabel,
  Stepper,
  TextField,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CloseIcon from '@mui/icons-material/Close';
import FaceRetouchingNaturalIcon from '@mui/icons-material/FaceRetouchingNatural';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PhotoCameraIcon from '@mui/icons-material/PhotoCamera';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';

import { Cargando, EstadoError, Iniciales, useAviso, useConfirmar } from '../../../components/ui';
import {
  enrolamientoFacial,
  motivoDelBloqueoEnCristiano,
  type MedioDelConsentimiento,
  type NivelDeAccesoConAsignados,
  type VeredictoFacial,
} from '../../../lib/api';
import { nivelLegible, tutoresQuePuedenConsentir, type FilaAlumno } from './padron';

/**
 * El flujo de enrolamiento del rostro. Cuatro pasos, uno detrás de otro.
 *
 * ── Lo que había ──
 *
 * Una tarjeta por alumno con siete controles sueltos al mismo nivel: un campo
 * de texto pidiendo «URL de foto (photoUrl)», un botón de registrar
 * consentimiento, uno de enrolar, uno de QR, un desplegable de nivel y dos
 * botones más de asignar y quitar. Nada decía en qué orden se hacen las cosas,
 * y el orden importa: sin autorización del tutor, enrolar devuelve 403 y el
 * resto de los botones son decorado.
 *
 * ── Los cuatro pasos ──
 *
 *  1. **Quién.** Buscar al alumno por nombre. Si se entró desde una fila de la
 *     tabla, este paso ya viene resuelto.
 *  2. **Permiso.** Aquí —y solo aquí— se pide el veredicto de verdad al
 *     servidor. Una petición, del alumno elegido. Si falta la autorización, se
 *     dice por qué en castellano y se ofrece firmarla en ventanilla con un
 *     tutor que SÍ pueda consentir.
 *  3. **La foto.** Un archivo del equipo o una dirección donde el colegio ya la
 *     tenga. La foto no se guarda en ningún sitio (ADR-0005) y la pantalla lo
 *     dice donde se lee, no en la letra pequeña.
 *  4. **Confirmar.** Qué va a pasar exactamente, y qué va a quedar en el
 *     colegio después: la fecha y el ciclo. Nunca la imagen.
 *
 * ── Sobre la foto y el ojo humano ──
 *
 * La vista previa está detrás de un botón y cerrada por omisión. Es una
 * decisión, no un descuido: en el panel nunca se pinta la cara de un menor
 * —para eso están las iniciales—, pero quien enrola necesita poder comprobar
 * que no se equivocó de archivo antes de mandarlo, porque enrolar la cara
 * equivocada le da a un niño la credencial de otro. El punto medio es
 * enseñarlo solo si se pide, decir que vive únicamente en esta ventana, y
 * borrarlo al cerrar.
 */

const PASOS = ['Quién', 'Permiso del tutor', 'La foto', 'Confirmar'] as const;

/** Tope de la foto. Por encima de esto casi seguro es un archivo equivocado. */
const MAXIMO_BYTES = 8 * 1024 * 1024;

const MEDIOS: Array<{ valor: MedioDelConsentimiento; etiqueta: string }> = [
  { valor: 'FIRMA_ELECTRONICA', etiqueta: 'Firma electrónica' },
  { valor: 'FIRMA_AUTOGRAFA', etiqueta: 'Firma autógrafa (papel)' },
  { valor: 'PORTAL_TUTOR', etiqueta: 'El propio portal del tutor' },
];

interface FotoElegida {
  /** Base64 sin la cabecera `data:`, que es lo que espera el proveedor. */
  base64: string;
  /** La cadena completa, solo para la vista previa de esta ventana. */
  vistaPrevia: string;
  nombreArchivo: string;
  bytes: number;
}

export interface PropsFlujo {
  abierto: boolean;
  onCerrar: () => void;
  /** El padrón completo, para el buscador del primer paso. */
  candidatos: FilaAlumno[];
  /** Alumno ya elegido cuando se entra desde una fila. */
  preseleccion: FilaAlumno | null;
  tenantId: string;
  niveles: NivelDeAccesoConAsignados[];
  /** ADMIN y DIRECTOR: los únicos que pueden firmar en ventanilla y enrolar. */
  puedeEnrolar: boolean;
  /** Se llama al terminar bien, para que la pantalla recargue el padrón. */
  onEnrolado: () => void;
  /** Veredicto ya conocido de un alumno, para no volver a pedirlo. */
  onVeredicto: (alumnoId: string, veredicto: VeredictoFacial) => void;
}

export function FlujoDeEnrolamiento({
  abierto,
  onCerrar,
  candidatos,
  preseleccion,
  tenantId,
  niveles,
  puedeEnrolar,
  onEnrolado,
  onVeredicto,
}: PropsFlujo) {
  const aviso = useAviso();
  const confirmar = useConfirmar();

  const [paso, setPaso] = React.useState(0);
  const [alumno, setAlumno] = React.useState<FilaAlumno | null>(null);

  // ── Paso 2: el permiso ──────────────────────────────────────────────────
  const [veredicto, setVeredicto] = React.useState<VeredictoFacial | null>(null);
  const [consultando, setConsultando] = React.useState(false);
  const [errorPermiso, setErrorPermiso] = React.useState<unknown>(null);
  const [tutorId, setTutorId] = React.useState('');
  const [medio, setMedio] = React.useState<MedioDelConsentimiento>('FIRMA_ELECTRONICA');
  const [firmando, setFirmando] = React.useState(false);

  // ── Paso 3: la foto ─────────────────────────────────────────────────────
  const [origen, setOrigen] = React.useState<'archivo' | 'direccion'>('archivo');
  const [direccion, setDireccion] = React.useState('');
  const [foto, setFoto] = React.useState<FotoElegida | null>(null);
  const [errorFoto, setErrorFoto] = React.useState<string | null>(null);
  const [verFoto, setVerFoto] = React.useState(false);

  // ── Paso 4: enviar ──────────────────────────────────────────────────────
  const [nivelElegido, setNivelElegido] = React.useState('');
  const [enviando, setEnviando] = React.useState(false);

  /**
   * Al abrir se empieza de cero. Sin esto, la foto del alumno anterior sigue
   * en memoria cuando se abre el flujo del siguiente, que es la peor forma
   * posible de equivocarse en esta pantalla.
   */
  React.useEffect(() => {
    if (!abierto) return;
    setPaso(preseleccion ? 1 : 0);
    setAlumno(preseleccion);
    setVeredicto(null);
    setErrorPermiso(null);
    setTutorId('');
    setMedio('FIRMA_ELECTRONICA');
    setOrigen('archivo');
    setDireccion('');
    setFoto(null);
    setErrorFoto(null);
    setVerFoto(false);
    setNivelElegido(niveles.length === 1 ? (niveles[0]?.hctAccessLevelId ?? '') : '');
    setEnviando(false);
  }, [abierto, preseleccion, niveles]);

  /**
   * **La única petición por alumno de toda la pantalla.** Se dispara al entrar
   * en el paso del permiso, no al cargar la lista. Ver el punto 1 de la
   * cabecera del bloque P3-ACCESO en `lib/api.ts`.
   */
  const consultarPermiso = React.useCallback(
    async (id: string) => {
      setConsultando(true);
      setErrorPermiso(null);
      try {
        const v = await enrolamientoFacial.veredicto(tenantId, id);
        setVeredicto(v);
        onVeredicto(id, v);
      } catch (e) {
        setErrorPermiso(e);
        setVeredicto(null);
      } finally {
        setConsultando(false);
      }
    },
    [tenantId, onVeredicto],
  );

  React.useEffect(() => {
    if (!abierto || paso !== 1 || !alumno) return;
    if (veredicto !== null || consultando || errorPermiso !== null) return;
    void consultarPermiso(alumno.id);
  }, [abierto, paso, alumno, veredicto, consultando, errorPermiso, consultarPermiso]);

  const tutores = React.useMemo(
    () => (alumno ? tutoresQuePuedenConsentir(alumno.alumno) : []),
    [alumno],
  );

  /**
   * Firmar el consentimiento en ventanilla.
   *
   * Pasa por confirmación aunque el bloque ya avise por escrito, porque lo que
   * este botón escribe es el consentimiento para tratar un dato biométrico de
   * un menor: queda atribuido a QUIEN LO PULSA, con la versión del aviso de
   * privacidad vigente, y es la pieza que el colegio enseña si el INAI
   * pregunta. Un clic de más en la fila equivocada fabrica una autorización
   * que nadie dio. El resto del flujo ya confirmaba antes de enrolar; esto
   * era el hueco.
   */
  async function firmarEnVentanilla() {
    if (!alumno || !tutorId) return;

    const quienFirma = tutores.find((t) => t.tutorId === tutorId);
    const comoFirmo = MEDIOS.find((m) => m.valor === medio)?.etiqueta.toLowerCase() ?? '';

    const r = await confirmar({
      titulo: `¿Registrar la autorización de ${quienFirma?.nombre ?? 'el tutor'}?`,
      descripcion: (
        <>
          Queda registrado que <strong>{quienFirma?.nombre ?? 'el tutor'}</strong>
          {quienFirma?.parentesco ? ` (${quienFirma.parentesco})` : ''} autoriza al colegio a usar
          el rostro de <strong>{alumno.nombre}</strong> para abrir el torniquete, y que lo hizo
          por {comoFirmo}.
        </>
      ),
      advertencia:
        'Solo si el tutor está delante y ha firmado. La autorización se guarda a tu nombre, con la fecha y con la versión del aviso de privacidad vigente: es lo que el colegio enseña si alguien pregunta quién autorizó tratar el rostro de este menor.',
      textoConfirmar: 'Registrar la autorización',
    });
    if (!r.confirmado) return;

    setFirmando(true);
    try {
      await enrolamientoFacial.autorizarEnVentanilla(tenantId, alumno.id, { tutorId, medio });
      aviso.exito(`Autorización registrada para ${alumno.nombre}.`);
      // Se vuelve a preguntar en vez de dar por hecho que ya está: el servidor
      // sigue teniendo la última palabra y puede rechazarla por el aviso.
      setVeredicto(null);
      await consultarPermiso(alumno.id);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setFirmando(false);
    }
  }

  function tomarArchivo(archivo: File | null) {
    setErrorFoto(null);
    setVerFoto(false);
    if (!archivo) {
      setFoto(null);
      return;
    }
    if (!archivo.type.startsWith('image/')) {
      setErrorFoto('Eso no es una imagen. Hace falta una fotografía del rostro.');
      setFoto(null);
      return;
    }
    if (archivo.size > MAXIMO_BYTES) {
      setErrorFoto(
        `La imagen pesa ${pesoLegible(archivo.size)}. Por encima de ${pesoLegible(MAXIMO_BYTES)} casi siempre es el archivo equivocado; usa la foto del expediente.`,
      );
      setFoto(null);
      return;
    }
    const lector = new FileReader();
    lector.onerror = () => setErrorFoto('No se pudo leer el archivo. Prueba con otro.');
    lector.onload = () => {
      const completo = String(lector.result ?? '');
      // El proveedor espera el Base64 pelado; la cabecera `data:...;base64,`
      // es cosa del navegador y solo sirve para la vista previa de aquí.
      const coma = completo.indexOf(',');
      setFoto({
        base64: coma >= 0 ? completo.slice(coma + 1) : completo,
        vistaPrevia: completo,
        nombreArchivo: archivo.name,
        bytes: archivo.size,
      });
    };
    lector.readAsDataURL(archivo);
  }

  const hayFoto = origen === 'archivo' ? foto !== null : direccion.trim().length > 0;
  const permitido = veredicto?.permitido === true;

  async function enviar() {
    if (!alumno || !hayFoto) return;
    setEnviando(true);
    try {
      await enrolamientoFacial.enrolar(
        tenantId,
        alumno.id,
        alumno.nombre,
        origen === 'archivo'
          ? { imagen: foto?.base64 }
          : { direccion: direccion.trim() },
      );

      // La foto se suelta en cuanto sale. No hay ninguna razón para que siga
      // en memoria mientras la ventana se cierra (ADR-0005).
      setFoto(null);
      setDireccion('');

      if (nivelElegido) {
        try {
          await enrolamientoFacial.asignarNivel(tenantId, alumno.id, nivelElegido);
        } catch (e) {
          // El rostro SÍ quedó enrolado. Decirlo así evita que alguien repita
          // el enrolamiento entero por un fallo que es de otra cosa.
          aviso.aviso(
            `${alumno.nombre} quedó enrolado, pero no se le pudieron asignar las puertas. Inténtalo desde la fila del alumno.`,
          );
          setEnviando(false);
          onEnrolado();
          onCerrar();
          return;
        }
      }

      aviso.exito(
        `${alumno.nombre} ya tiene el rostro enrolado en este ciclo. La foto no se guardó.`,
      );
      onEnrolado();
      onCerrar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setEnviando(false);
    }
  }

  const puedeAvanzar =
    paso === 0 ? alumno !== null : paso === 1 ? permitido : paso === 2 ? hayFoto : false;

  return (
    <Dialog
      open={abierto}
      onClose={onCerrar}
      fullWidth
      maxWidth="sm"
      aria-labelledby="titulo-enrolamiento"
      // En 375 px una ventana con márgenes deja el contenido en 300 px y los
      // campos se estrujan. A pantalla completa se lee.
      sx={{ '& .MuiDialog-paper': { m: { xs: 1, sm: 4 }, width: '100%' } }}
    >
      <DialogTitle id="titulo-enrolamiento" sx={{ pb: 1 }}>
        Enrolar el rostro
      </DialogTitle>

      <DialogContent dividers>
        <Stepper activeStep={paso} sx={{ mb: 3 }} alternativeLabel>
          {PASOS.map((p) => (
            <Step key={p}>
              <StepLabel>{p}</StepLabel>
            </Step>
          ))}
        </Stepper>

        {/* ── 1. Quién ───────────────────────────────────────────────────── */}
        {paso === 0 && (
          <Stack spacing={2}>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              Busca al alumno por su nombre. También puedes entrar desde la fila de la lista,
              y este paso se salta solo.
            </Typography>
            <Autocomplete
              options={candidatos}
              value={alumno}
              onChange={(_, v) => setAlumno(v)}
              getOptionLabel={(o) => o.nombre}
              isOptionEqualToValue={(a, b) => a.id === b.id}
              noOptionsText="Ningún alumno con ese nombre"
              // Con 202 alumnos, pintarlos todos al abrir es una lista que no
              // se puede recorrer. Se enseñan a partir de dos letras.
              filterOptions={(opciones, estado) => {
                const q = estado.inputValue.trim().toLowerCase();
                if (q.length < 2) return [];
                return opciones.filter((o) => o.nombre.toLowerCase().includes(q)).slice(0, 40);
              }}
              renderOption={(props, o) => (
                <Box component="li" {...props} key={o.id}>
                  <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
                    <Iniciales nombre={o.nombre} tamano={32} />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" noWrap>
                        {o.nombre}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                        {o.grupo} · {nivelLegible(o.nivel)}
                      </Typography>
                    </Box>
                  </Stack>
                </Box>
              )}
              renderInput={(p) => (
                <TextField
                  {...p}
                  label="Alumno"
                  autoFocus
                  helperText="Escribe al menos dos letras del nombre"
                />
              )}
            />
          </Stack>
        )}

        {/* ── 2. Permiso del tutor ───────────────────────────────────────── */}
        {paso === 1 && alumno && (
          <Stack spacing={2}>
            <FichaAlumno alumno={alumno} />

            {/* Con `CircularProgress` suelto la espera no se anunciaba: quien
                usa lector de pantalla se quedaba en silencio sin saber que el
                paso estaba trabajando. `Cargando` trae el `role="status"`. */}
            {consultando && (
              <Cargando etiqueta="Comprobando la autorización del tutor…" alto={48} />
            )}

            {errorPermiso != null && (
              <EstadoError
                error={errorPermiso}
                onReintentar={() => {
                  setErrorPermiso(null);
                  void consultarPermiso(alumno.id);
                }}
              />
            )}

            {!consultando && veredicto?.permitido && (
              <Alert severity="success" icon={<HowToRegIcon />}>
                <AlertTitle>El tutor autorizó el uso del rostro</AlertTitle>
                Se puede continuar. La autorización se vuelve a comprobar antes de enviar la foto.
              </Alert>
            )}

            {!consultando && veredicto && !veredicto.permitido && (
              <>
                <Alert severity="warning" icon={<LockOutlinedIcon />}>
                  <AlertTitle>{motivoDelBloqueoEnCristiano(veredicto.motivo).titulo}</AlertTitle>
                  {motivoDelBloqueoEnCristiano(veredicto.motivo).queHacer}
                </Alert>

                {puedeEnrolar && tutores.length > 0 && (
                  <Box>
                    <Typography variant="subtitle2" sx={{ mb: 1 }}>
                      Firmar la autorización en ventanilla
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{ color: 'var(--ae-texto-suave)', mb: 1.5 }}
                    >
                      Solo si el tutor está delante y firma. Queda registrado con tu usuario y
                      con la versión del aviso de privacidad vigente.
                    </Typography>
                    <Stack spacing={1.5}>
                      <TextField
                        select
                        size="small"
                        label="Quién firma"
                        fullWidth
                        value={tutorId}
                        onChange={(e) => setTutorId(e.target.value)}
                      >
                        {tutores.map((t) => (
                          <MenuItem key={t.tutorId} value={t.tutorId}>
                            {t.nombre} — {t.parentesco}
                          </MenuItem>
                        ))}
                      </TextField>
                      <TextField
                        select
                        size="small"
                        label="Cómo firmó"
                        fullWidth
                        value={medio}
                        onChange={(e) => setMedio(e.target.value as MedioDelConsentimiento)}
                      >
                        {MEDIOS.map((m) => (
                          <MenuItem key={m.valor} value={m.valor}>
                            {m.etiqueta}
                          </MenuItem>
                        ))}
                      </TextField>
                      <Button
                        variant="contained"
                        startIcon={<HowToRegIcon />}
                        disabled={!tutorId || firmando}
                        onClick={() => void firmarEnVentanilla()}
                      >
                        {firmando ? 'Registrando…' : 'Registrar la autorización'}
                      </Button>
                    </Stack>
                  </Box>
                )}

                {tutores.length === 0 && (
                  <Alert severity="info">
                    Este alumno no tiene ningún tutor con facultad para autorizar. Hay que
                    marcarlo en la ficha de la familia antes de poder seguir.
                  </Alert>
                )}
              </>
            )}
          </Stack>
        )}

        {/* ── 3. La foto ─────────────────────────────────────────────────── */}
        {paso === 2 && alumno && (
          <Stack spacing={2}>
            <FichaAlumno alumno={alumno} />

            <Alert severity="info" icon={<LockOutlinedIcon />}>
              <AlertTitle>La foto no se guarda en ninguna parte</AlertTitle>
              Viaja una vez a Hik-Connect para que genere la plantilla y se descarta. En el
              colegio queda la fecha del enrolamiento y el ciclo escolar; ni la imagen, ni la
              plantilla, ni una copia. Es una decisión del producto (ADR-0005), no una
              limitación.
            </Alert>

            <Stack direction="row" spacing={1}>
              <Button
                size="small"
                variant={origen === 'archivo' ? 'contained' : 'outlined'}
                onClick={() => setOrigen('archivo')}
              >
                Desde este equipo
              </Button>
              <Button
                size="small"
                variant={origen === 'direccion' ? 'contained' : 'outlined'}
                onClick={() => setOrigen('direccion')}
              >
                Desde una dirección
              </Button>
            </Stack>

            {origen === 'archivo' ? (
              <Stack spacing={1.5}>
                <Button
                  component="label"
                  variant="outlined"
                  startIcon={<PhotoCameraIcon />}
                  sx={{ alignSelf: 'flex-start' }}
                >
                  {foto ? 'Elegir otra foto' : 'Elegir la foto'}
                  <input
                    hidden
                    type="file"
                    accept="image/*"
                    // `capture` hace que en un teléfono o una tableta se abra
                    // directamente la cámara, que es como se toma la foto en
                    // la ventanilla el día de la inscripción.
                    capture="user"
                    onChange={(e) => tomarArchivo(e.target.files?.[0] ?? null)}
                  />
                </Button>

                {errorFoto && <Alert severity="error">{errorFoto}</Alert>}

                {foto && (
                  <Box
                    sx={{
                      border: '1px solid var(--ae-borde)',
                      borderRadius: 'var(--ae-radio-md)',
                      p: 2,
                    }}
                  >
                    <Stack
                      direction="row"
                      spacing={1}
                      alignItems="center"
                      justifyContent="space-between"
                      sx={{ flexWrap: 'wrap', gap: 1 }}
                    >
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" noWrap>
                          {foto.nombreArchivo}
                        </Typography>
                        <Typography
                          variant="caption"
                          className="ae-cifras"
                          sx={{ color: 'var(--ae-texto-suave)' }}
                        >
                          {pesoLegible(foto.bytes)}
                        </Typography>
                      </Box>
                      <Button
                        size="small"
                        startIcon={verFoto ? <VisibilityOffIcon /> : <VisibilityIcon />}
                        onClick={() => setVerFoto((v) => !v)}
                      >
                        {verFoto ? 'Ocultar' : 'Comprobar que es la correcta'}
                      </Button>
                    </Stack>

                    {verFoto && (
                      <Box sx={{ mt: 1.5 }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          alt={`Foto elegida para ${alumno.nombre}`}
                          src={foto.vistaPrevia}
                          style={{
                            maxWidth: 180,
                            borderRadius: 'var(--ae-radio-md)',
                            display: 'block',
                          }}
                        />
                        <Typography
                          variant="caption"
                          sx={{ color: 'var(--ae-texto-suave)', display: 'block', mt: 0.5 }}
                        >
                          Solo vive en esta ventana. Al cerrarla desaparece.
                        </Typography>
                      </Box>
                    )}
                  </Box>
                )}
              </Stack>
            ) : (
              <TextField
                label="Dirección de la foto"
                fullWidth
                value={direccion}
                onChange={(e) => setDireccion(e.target.value)}
                placeholder="https://…"
                helperText="Preferible cuando el colegio ya tiene las fotos publicadas: así la imagen ni siquiera pasa por este equipo."
              />
            )}
          </Stack>
        )}

        {/* ── 4. Confirmar ───────────────────────────────────────────────── */}
        {paso === 3 && alumno && (
          <Stack spacing={2}>
            <FichaAlumno alumno={alumno} />

            <Box>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                Qué va a pasar
              </Typography>
              <Stack spacing={0.5} component="ul" sx={{ pl: 2.5, m: 0 }}>
                <Typography component="li" variant="body2">
                  La foto viaja a Hik-Connect, que genera la plantilla del rostro.
                </Typography>
                <Typography component="li" variant="body2">
                  En el colegio queda <strong>la fecha y el ciclo</strong> del enrolamiento.
                  La imagen se descarta y no hay forma de recuperarla.
                </Typography>
                <Typography component="li" variant="body2">
                  El rostro caduca al cambiar de ciclo escolar y habrá que repetirlo.
                </Typography>
                {alumno.sinAlternativaEnPreescolar && (
                  <Typography component="li" variant="body2">
                    Es de preescolar y no tiene QR ni tarjeta: la terminal facial no alcanza a
                    un niño de 1.15 m, así que el rostro solo no le va a servir para entrar.
                  </Typography>
                )}
              </Stack>
            </Box>

            <Divider />

            <TextField
              select
              label="Qué puertas podrá abrir"
              fullWidth
              size="small"
              SelectProps={{ displayEmpty: true }}
              InputLabelProps={{ shrink: true }}
              value={nivelElegido}
              onChange={(e) => setNivelElegido(e.target.value)}
              disabled={niveles.length === 0}
              helperText={
                niveles.length === 0
                  ? 'Todavía no hay ningún grupo de puertas copiado desde Hik-Connect.'
                  : 'Se puede dejar sin asignar y hacerlo después desde la fila del alumno.'
              }
            >
              <MenuItem value="">Sin asignar por ahora</MenuItem>
              {niveles.map((n) => (
                <MenuItem key={n.id} value={n.hctAccessLevelId}>
                  {n.nombre}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2, flexWrap: 'wrap', gap: 1 }}>
        <Button startIcon={<CloseIcon />} onClick={onCerrar} disabled={enviando}>
          Cancelar
        </Button>
        <Box sx={{ flex: 1 }} />
        {paso > (preseleccion ? 1 : 0) && (
          <Button
            startIcon={<ArrowBackIcon />}
            onClick={() => setPaso((p) => p - 1)}
            disabled={enviando}
          >
            Atrás
          </Button>
        )}
        {paso < 3 ? (
          <Button variant="contained" disabled={!puedeAvanzar} onClick={() => setPaso((p) => p + 1)}>
            Continuar
          </Button>
        ) : (
          <Button
            variant="contained"
            startIcon={<FaceRetouchingNaturalIcon />}
            disabled={!puedeEnrolar || enviando || !hayFoto}
            onClick={() => void enviar()}
          >
            {enviando ? 'Enviando la foto…' : 'Enrolar el rostro'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

/** La cabecera de quién es, repetida en los tres pasos que hablan de alguien. */
function FichaAlumno({ alumno }: { alumno: FilaAlumno }) {
  return (
    <Stack
      direction="row"
      spacing={1.5}
      alignItems="center"
      sx={{
        bgcolor: 'var(--ae-superficie-hundida)',
        borderRadius: 'var(--ae-radio-md)',
        p: 1.5,
      }}
    >
      <Iniciales nombre={alumno.nombre} tamano={40} />
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="subtitle1" noWrap>
          {alumno.nombre}
        </Typography>
        <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap', gap: 0.5, mt: 0.25 }}>
          <Chip size="small" label={alumno.grupo} />
          <Chip size="small" variant="outlined" label={nivelLegible(alumno.nivel)} />
          {alumno.credencialAlterna && (
            <Chip size="small" variant="outlined" label="Con QR o tarjeta" />
          )}
        </Stack>
      </Box>
    </Stack>
  );
}

function pesoLegible(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

