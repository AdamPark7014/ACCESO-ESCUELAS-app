'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import FingerprintIcon from '@mui/icons-material/Fingerprint';
import HistoryEduIcon from '@mui/icons-material/HistoryEdu';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import MeetingRoomIcon from '@mui/icons-material/MeetingRoom';
import PublishIcon from '@mui/icons-material/Publish';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import NextLink from 'next/link';

import {
  Cargando,
  EstadoError,
  EstadoVacio,
  Kpi,
  Seccion,
  useAviso,
} from '../../../components/ui';
import {
  ErrorApi,
  MINIMO_CUERPO_AVISO,
  avisoDePrivacidad,
  esConflictoDeReconsentimiento,
  motivoDeRedaccionRechazada,
  publicacionDelAviso,
  siguienteVersionSugerida,
  type AvisoDePrivacidadVigente,
  type AvisoRecienPublicado,
  type ImpactoDelAviso,
} from '../../../lib/api';
import { fechaLarga } from '../../../lib/reloj';
import { numero } from '../../../lib/formato';

/**
 * El aviso de privacidad del plantel: leerlo, saber qué cuesta cambiarlo, y
 * cambiarlo.
 *
 * ── Por qué esto vive en la pantalla de Privacidad ──
 *
 * Esta pantalla gestionaba solicitudes ARCO y no enseñaba el documento sobre el
 * que se apoya todo lo demás. El consentimiento de la plataforma guarda el
 * **hash** del aviso vigente al firmar (`Consentimiento.avisoHash`, ADR-0005):
 * la firma dice «autoricé, y el documento decía exactamente esto». Un colegio
 * que no puede abrir ese documento desde el panel no puede contestar la primera
 * pregunta que haría el INAI, que es «enséñeme qué firmaron».
 *
 * ── Las tres cosas que hace, en este orden ──
 *
 * 1. **Enseña el aviso vigente** —cuerpo entero, versión, fecha y huella— a
 *    cualquiera que entre, tutor incluido.
 * 2. **Enseña el estado de las autorizaciones**: cuántas firmas valen hoy y
 *    cuántas se firmaron sobre una versión anterior. Eso no es un adorno: una
 *    autorización desactualizada es un rostro que no se puede enrolar.
 * 3. **Publica una versión nueva**, que es la acción más delicada de la
 *    plataforma después de ejecutar una cancelación, y va diseñada como tal.
 *
 * ── El cuerpo se pinta como TEXTO ──
 *
 * `white-space: pre-wrap`, nunca interpretando marcado. Lo escribe un cliente y
 * su hash es lo que se firmó: interpretarlo como HTML o markdown cambiaría lo
 * que se ve respecto de lo que se selló, y de paso dejaría que un colegio
 * inyecte formato —o algo peor— en el panel de otro rol.
 */

/* ══════════════════════════════════════════════════════════════════════════
   La sección entera
   ══════════════════════════════════════════════════════════════════════════ */

/** Lo que la pantalla ya trajo del aviso: así la sección nace con su forma final y no brinca al llegar (CLS). */
export interface AvisoInicial {
  aviso: AvisoDePrivacidadVigente | null;
  sinAviso: boolean;
  impacto: ImpactoDelAviso | null;
}

/** Trae lo mismo que `cargar` de la sección, para que la pantalla lo pida junto con sus expedientes. `null` si falla. */
export async function traerAvisoInicial(tenantId: string, puedePublicar: boolean): Promise<AvisoInicial | null> {
  let aviso: AvisoDePrivacidadVigente | null = null;
  let sinAviso = false;
  try {
    aviso = await avisoDePrivacidad.vigente(tenantId);
  } catch (e) {
    if (e instanceof ErrorApi && e.status === 404) sinAviso = true;
    else return null;
  }
  let impacto: ImpactoDelAviso | null = null;
  if (puedePublicar) {
    try {
      impacto = await publicacionDelAviso.impacto(tenantId);
    } catch {
      impacto = null;
    }
  }
  return { aviso, sinAviso, impacto };
}

export function SeccionAviso({
  tenantId,
  puedePublicar,
  esTutor,
  inicial,
}: {
  tenantId: string;
  /** ADMIN, DIRECTOR y SUPER_ADMIN: los que pasan el `@Roles` de POST aviso. */
  puedePublicar: boolean;
  esTutor: boolean;
  /** Si la pantalla ya lo trajo, la sección no muestra su esqueleto ni lo vuelve a pedir al montarse. */
  inicial?: AvisoInicial | null;
}) {
  const [aviso, setAviso] = React.useState<AvisoDePrivacidadVigente | null>(inicial?.aviso ?? null);
  const [impacto, setImpacto] = React.useState<ImpactoDelAviso | null>(inicial?.impacto ?? null);
  const [sinAviso, setSinAviso] = React.useState(inicial?.sinAviso ?? false);
  const [error, setError] = React.useState<unknown>(null);
  const [cargando, setCargando] = React.useState(!inicial);
  const [publicando, setPublicando] = React.useState(false);

  const cargar = React.useCallback(async () => {
    setError(null);
    setCargando(true);
    try {
      const doc = await avisoDePrivacidad.vigente(tenantId);
      setAviso(doc);
      setSinAviso(false);
    } catch (e) {
      // 404 no es un fallo: es un plantel sin aviso publicado, que es un
      // estado real y grave —sin aviso no se puede recabar ninguna
      // autorización— y merece su propio texto, no un error rojo genérico.
      if (e instanceof ErrorApi && e.status === 404) {
        setAviso(null);
        setSinAviso(true);
      } else {
        setError(e);
      }
    }

    // El impacto se pide aparte y su fallo se traga: es información de apoyo y
    // un 403 aquí —cualquier rol que no sea dirección— no puede impedir leer el
    // documento, que es lo que casi todo el mundo viene a hacer.
    if (puedePublicar) {
      try {
        setImpacto(await publicacionDelAviso.impacto(tenantId));
      } catch {
        setImpacto(null);
      }
    }
    setCargando(false);
  }, [tenantId, puedePublicar]);

  React.useEffect(() => {
    if (inicial) return; // ya viene de la pantalla; `cargar` queda para recargar tras publicar
    void cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargar]);

  if (cargando && !aviso && !sinAviso && error == null) {
    return (
      <Seccion titulo="Aviso de privacidad del colegio">
        <Cargando etiqueta="Cargando el aviso vigente…" alto={180} />
      </Seccion>
    );
  }

  return (
    <>
      <Seccion
        titulo="Aviso de privacidad del colegio"
        descripcion={
          esTutor
            ? 'El documento que leíste antes de autorizar el uso del rostro de tus hijos. Cada autorización queda sellada con la huella de la versión que estaba en vigor al firmarla.'
            : 'El documento que el tutor lee antes de autorizar. Cada firma se sella con la huella de la versión vigente, así que publicar una versión nueva obliga a volver a recabarlas.'
        }
        acciones={
          puedePublicar && !cargando ? (
            <Button
              variant={sinAviso ? 'contained' : 'outlined'}
              startIcon={<PublishIcon />}
              onClick={() => setPublicando(true)}
            >
              {sinAviso ? 'Publicar el primer aviso' : 'Publicar versión nueva'}
            </Button>
          ) : undefined
        }
      >
        {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}

        {sinAviso && (
          <EstadoVacio
            titulo="Este plantel no tiene aviso de privacidad publicado"
            descripcion={
              puedePublicar
                ? 'Sin aviso no se puede recabar ninguna autorización, y por tanto no se puede enrolar el rostro de ningún alumno. Publicar el primero es el paso que desbloquea todo lo demás.'
                : 'Sin aviso no se puede recabar ninguna autorización. Dirección tiene que publicarlo.'
            }
            icono={<DescriptionOutlinedIcon />}
          />
        )}

        {aviso && <TarjetaDelAviso aviso={aviso} verHuella={!esTutor} />}
      </Seccion>

      {puedePublicar && aviso && impacto && (
        <EstadoDeAutorizaciones impacto={impacto} version={aviso.version} />
      )}

      {publicando && (
        <DialogoPublicar
          tenantId={tenantId}
          vigente={aviso}
          onCerrar={() => setPublicando(false)}
          onPublicado={() => void cargar()}
        />
      )}
    </>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   1. El documento
   ══════════════════════════════════════════════════════════════════════════ */

/** A partir de aquí el cuerpo se pliega. Ocho renglones largos, a ojo. */
const LARGO_QUE_SE_PLIEGA = 600;

function TarjetaDelAviso({ aviso, verHuella }: { aviso: AvisoDePrivacidadVigente; verHuella: boolean }) {
  const largo = aviso.cuerpo.length > LARGO_QUE_SE_PLIEGA;
  const [abierto, setAbierto] = React.useState(false);
  const plegado = largo && !abierto;

  return (
    <Card>
      <CardContent>
        <Stack spacing={2}>
          <Stack
            direction="row"
            spacing={1}
            alignItems="center"
            sx={{ flexWrap: 'wrap', gap: 1 }}
          >
            <VerifiedUserIcon fontSize="small" sx={{ color: 'var(--ae-exito)' }} aria-hidden />
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              Versión {aviso.version} · en vigor
            </Typography>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              {/* `new Date(...)` y no la cadena: `fechaLarga` trata un string
                  como fecha SUELTA y le pega el ancla de mediodía, y
                  `publicadoEn` es un instante completo. Con el año, que en un
                  documento legal es la mitad de la fecha. */}
              publicada el {fechaLarga(new Date(aviso.publicadoEn), { conAno: true })}
            </Typography>
          </Stack>

          <Box sx={{ position: 'relative' }}>
            <Typography
              variant="body2"
              sx={{
                whiteSpace: 'pre-wrap',
                // `anywhere`: un aviso pegado desde un PDF puede traer una URL
                // de doscientos caracteres sin un espacio, y eso desborda a 375.
                overflowWrap: 'anywhere',
                color: 'var(--ae-texto)',
                maxWidth: '78ch',
                ...(plegado ? { maxHeight: '11rem', overflow: 'hidden' } : {}),
              }}
            >
              {aviso.cuerpo}
            </Typography>
            {plegado && (
              // Degradado en vez de un corte seco, para que se vea que sigue.
              // `pointer-events: none` o se traga el clic del botón de debajo.
              <Box
                aria-hidden
                sx={{
                  position: 'absolute',
                  insetInline: 0,
                  bottom: 0,
                  height: '4rem',
                  pointerEvents: 'none',
                  background:
                    'linear-gradient(to bottom, transparent, var(--ae-superficie))',
                }}
              />
            )}
          </Box>

          {largo && (
            <Box>
              <Button
                size="small"
                onClick={() => setAbierto((v) => !v)}
                startIcon={abierto ? <ExpandLessIcon /> : <ExpandMoreIcon />}
              >
                {abierto ? 'Contraer el aviso' : 'Leer el aviso completo'}
              </Button>
            </Box>
          )}

          {verHuella && <Divider />}

          {verHuella && (
          <Box>
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)', display: 'block' }}>
              Huella del documento (SHA-256). Es lo que queda sellado en cada autorización: si el
              texto cambiara una coma, esta huella sería otra.
            </Typography>
            <Typography
              variant="caption"
              sx={{
                fontFamily: 'var(--ae-fuente-mono)',
                color: 'var(--ae-texto-tenue)',
                overflowWrap: 'anywhere',
                display: 'block',
              }}
            >
              {aviso.hash}
            </Typography>
          </Box>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   2. El estado de las autorizaciones
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * Cuántas firmas valen hoy y cuántas caducaron al cambiar el aviso.
 *
 * Es una lista de trabajo, no un adorno: cada autorización desactualizada es un
 * alumno al que no se le puede enrolar el rostro —ni volver a enrolarlo cuando
 * caduque por ciclo— hasta que su familia vuelva a firmar.
 *
 * **Lo que la API no da todavía**: la LISTA. `aviso/impacto` devuelve conteos,
 * no los `alumnoId`, y tampoco existe un veredicto de consentimiento en lote
 * (solo `GET /alumnos/:id/consentimiento-facial`, de uno en uno). Por eso aquí
 * hay cifras y un camino a donde se firma, y no una tabla de nombres.
 */
function EstadoDeAutorizaciones({
  impacto,
  version,
}: {
  impacto: ImpactoDelAviso;
  version: string;
}) {
  const { total, alDia, desactualizadas } = impacto.autorizaciones;
  const hayTrabajo = desactualizadas > 0;

  return (
    <Seccion
      titulo="Estado de las autorizaciones"
      descripcion={`Las ${numero(total)} autorizaciones para tratar el rostro que hay firmadas en el plantel, y cuántas siguen valiendo con el aviso que está en vigor.`}
    >
      <Box
        sx={{
          display: 'grid',
          gap: 2,
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' },
        }}
      >
        <Kpi
          etiqueta="Firmas al día"
          valor={numero(alDia)}
          ayuda={`de ${numero(total)} firmadas`}
          tono={alDia === total ? 'exito' : 'neutro'}
          icono={<HowToRegIcon fontSize="small" />}
          detalle={`Firmadas sobre la versión ${version}, que es la vigente. Son las únicas que sirven para enrolar un rostro hoy.`}
        />
        <Kpi
          etiqueta="Firmadas sobre un aviso anterior"
          valor={numero(desactualizadas)}
          ayuda={hayTrabajo ? 'hay que volver a recabarlas' : 'ninguna caducada'}
          tono={hayTrabajo ? 'aviso' : 'exito'}
          icono={<HistoryEduIcon fontSize="small" />}
          detalle="La firma quedó sellada con la huella de una versión que ya no está en vigor. Al intentar enrolar, la plataforma responde AVISO_DESACTUALIZADO."
        />
        <Kpi
          etiqueta="Menores por volver a autorizar"
          valor={numero(impacto.alumnosPorReconsentir)}
          ayuda={hayTrabajo ? 'ninguno deja de pasar' : 'nada pendiente'}
          tono={hayTrabajo ? 'aviso' : 'exito'}
          icono={<FingerprintIcon fontSize="small" />}
          detalle="Alumnos con al menos una autorización desactualizada. Su paso por el torniquete no cambia; lo que no se puede es enrolar o volver a enrolar su rostro."
        />
      </Box>

      {hayTrabajo && (
        <Alert severity="warning" icon={<FingerprintIcon />}>
          <AlertTitle>
            Hay {numero(impacto.alumnosPorReconsentir)} menores cuya autorización se firmó sobre
            una versión anterior
          </AlertTitle>
          <Stack spacing={1}>
            <Typography variant="body2">
              Mientras no vuelvan a firmar no se les puede enrolar el rostro, ni volver a
              enrolarlo cuando caduque por ciclo. <strong>Ninguno deja de pasar por el
              torniquete</strong>: el paso se decide con la autorización biométrica que ya tiene
              registrada la persona, y publicar un aviso no la toca.
            </Typography>
            <Box>
              <Button
                component={NextLink}
                href="/acceso"
                variant="outlined"
                size="small"
                startIcon={<HowToRegIcon />}
              >
                Ir a recabar autorizaciones
              </Button>
            </Box>
          </Stack>
        </Alert>
      )}
    </Seccion>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   3. Publicar
   ══════════════════════════════════════════════════════════════════════════ */

type Paso = 'redactar' | 'impacto' | 'publicado';

/**
 * Publicar una versión nueva, en tres pasos y sin sorpresas.
 *
 * ── Por qué el 409 del servidor es el segundo paso y no un error ──
 *
 * `POST /privacidad/aviso` sin `confirmoReconsentimiento` **no publica nada** y
 * responde 409 con las cifras del impacto dentro. Ese freno del servidor es
 * exactamente el paso de confirmación que hace falta aquí, así que se usa como
 * tal: se pide sin confirmar, se lee el impacto de la respuesta, se enseña, y
 * solo si la persona confirma se vuelve a pedir con la confirmación.
 *
 * Tiene dos ventajas sobre pintar el impacto que ya se cargó al entrar. Las
 * cifras son las del servidor **en el instante de publicar**, no una foto de
 * hace cinco minutos —en un colegio hay alguien firmando en ventanilla mientras
 * dirección redacta—; y la misma llamada valida de paso la versión repetida y
 * el cuerpo corto, antes de que nadie haya confirmado nada.
 *
 * ── Por qué el impacto se enseña en dos mitades del mismo tamaño ──
 *
 * «Esto obliga a 201 familias a volver a firmar» asusta sola, y una dirección
 * asustada o no publica nunca —y se queda con un aviso que ya no describe lo que
 * hace el colegio— o publica sin entender qué acaba de romper. La otra mitad
 * —«ningún niño se queda fuera del torniquete»— no es un consuelo: es el dato
 * que distingue una molestia administrativa de una crisis en la puerta. Van
 * juntas, del mismo tamaño y a la misma altura.
 */
function DialogoPublicar({
  tenantId,
  vigente,
  onCerrar,
  onPublicado,
}: {
  tenantId: string;
  vigente: AvisoDePrivacidadVigente | null;
  onCerrar: () => void;
  onPublicado: () => void;
}) {
  const tema = useTheme();
  const movil = useMediaQuery(tema.breakpoints.down('sm'));
  const avisos = useAviso();

  const [paso, setPaso] = React.useState<Paso>('redactar');
  const [version, setVersion] = React.useState(() =>
    siguienteVersionSugerida(vigente?.version),
  );
  const [cuerpo, setCuerpo] = React.useState('');
  const [rechazo, setRechazo] = React.useState<string | null>(null);
  const [impacto, setImpacto] = React.useState<ImpactoDelAviso | null>(null);
  const [confirmado, setConfirmado] = React.useState(false);
  const [publicado, setPublicado] = React.useState<AvisoRecienPublicado | null>(null);
  const [enVuelo, setEnVuelo] = React.useState(false);

  const faltan = MINIMO_CUERPO_AVISO - cuerpo.trim().length;
  const cortoDeMas = faltan > 0;
  const sinVersion = version.trim().length === 0;

  /** Paso 1 → 2. La petición que a propósito NO confirma nada. */
  async function pedirImpacto() {
    setRechazo(null);
    setEnVuelo(true);
    try {
      // Si esto resolviera, el servidor habría publicado sin confirmación y
      // sería un fallo grave suyo. Se trata como publicado para no mentirle a
      // quien está delante, que es lo único que se puede hacer desde aquí.
      const resultado = await publicacionDelAviso.publicar(tenantId, { version, cuerpo });
      setPublicado(resultado);
      setPaso('publicado');
      onPublicado();
    } catch (e) {
      const cifras = esConflictoDeReconsentimiento(e);
      if (cifras) {
        setImpacto(cifras);
        setPaso('impacto');
        return;
      }
      const motivo = motivoDeRedaccionRechazada(e);
      if (motivo) {
        setRechazo(motivo);
        return;
      }
      avisos.desdeError(e);
    } finally {
      setEnVuelo(false);
    }
  }

  /** Paso 2 → 3. Ahora sí. */
  async function publicarDeVerdad() {
    setEnVuelo(true);
    try {
      const resultado = await publicacionDelAviso.publicar(tenantId, {
        version,
        cuerpo,
        confirmoReconsentimiento: true,
      });
      setPublicado(resultado);
      setPaso('publicado');
      onPublicado();
    } catch (e) {
      const motivo = motivoDeRedaccionRechazada(e);
      if (motivo) {
        setRechazo(motivo);
        setPaso('redactar');
        return;
      }
      avisos.desdeError(e);
    } finally {
      setEnVuelo(false);
    }
  }

  const titulo =
    paso === 'redactar'
      ? vigente
        ? 'Publicar una versión nueva del aviso'
        : 'Publicar el primer aviso de privacidad'
      : paso === 'impacto'
        ? `Antes de publicar la versión «${version.trim()}»`
        : `Versión «${publicado?.version ?? version.trim()}» publicada`;

  return (
    <Dialog
      open
      onClose={paso === 'publicado' ? onCerrar : undefined}
      fullWidth
      maxWidth="md"
      fullScreen={movil}
      aria-labelledby="publicar-aviso-titulo"
      scroll="paper"
    >
      <DialogTitle id="publicar-aviso-titulo">{titulo}</DialogTitle>
      <DialogContent dividers>
        {paso === 'redactar' && (
          <PasoRedactar
            vigente={vigente}
            version={version}
            cuerpo={cuerpo}
            rechazo={rechazo}
            faltan={faltan}
            onVersion={setVersion}
            onCuerpo={setCuerpo}
          />
        )}
        {paso === 'impacto' && impacto && (
          <PasoImpacto
            impacto={impacto}
            versionNueva={version.trim()}
            confirmado={confirmado}
            onConfirmado={setConfirmado}
          />
        )}
        {paso === 'publicado' && publicado && <PasoPublicado publicado={publicado} />}
      </DialogContent>
      <DialogActions>
        {paso === 'redactar' && (
          <>
            <Button onClick={onCerrar}>Cancelar</Button>
            <Button
              variant="contained"
              onClick={() => void pedirImpacto()}
              disabled={enVuelo || cortoDeMas || sinVersion}
            >
              {enVuelo ? 'Comprobando…' : 'Ver a quién afecta'}
            </Button>
          </>
        )}
        {paso === 'impacto' && (
          <>
            <Button onClick={() => setPaso('redactar')} disabled={enVuelo}>
              Volver al texto
            </Button>
            <Button
              variant="contained"
              color="warning"
              onClick={() => void publicarDeVerdad()}
              disabled={enVuelo || !confirmado}
            >
              {enVuelo ? 'Publicando…' : `Publicar la versión ${version.trim()}`}
            </Button>
          </>
        )}
        {paso === 'publicado' && (
          <Button variant="contained" onClick={onCerrar}>
            Entendido
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

/* ── Paso 1: el texto ────────────────────────────────────────────────────── */

function PasoRedactar({
  vigente,
  version,
  cuerpo,
  rechazo,
  faltan,
  onVersion,
  onCuerpo,
}: {
  vigente: AvisoDePrivacidadVigente | null;
  version: string;
  cuerpo: string;
  rechazo: string | null;
  faltan: number;
  onVersion: (v: string) => void;
  onCuerpo: (v: string) => void;
}) {
  return (
    <Stack spacing={2}>
      <Alert severity="info" icon={<DescriptionOutlinedIcon />}>
        Este texto es el que va a leer cada familia y el que se sella en cada firma. Lo redacta el
        colegio: la plataforma guarda su contenido y su huella, no lo revisa ni opina sobre él.
      </Alert>

      {rechazo && (
        // El 400 del servidor es un defecto de lo que se escribió, no una
        // avería: vive junto al formulario, donde se corrige, y no en un aviso
        // flotante que se va solo a los cuatro segundos.
        <Alert severity="error">
          <AlertTitle>El servidor no aceptó esta versión</AlertTitle>
          {rechazo}
        </Alert>
      )}

      <TextField
        label="Versión"
        value={version}
        onChange={(e) => onVersion(e.target.value)}
        required
        // Nombre libre: la API solo exige que no se repita en este plantel.
        helperText={
          vigente
            ? `La vigente es la «${vigente.version}». Las versiones no se reescriben: esta tiene que ser distinta.`
            : 'Como quiera nombrarla el colegio: «1», «2026.1», «v1»…'
        }
        sx={{ maxWidth: { sm: 280 } }}
      />

      {vigente && (
        <Box>
          <Button
            size="small"
            variant="outlined"
            onClick={() => onCuerpo(vigente.cuerpo)}
            disabled={cuerpo === vigente.cuerpo}
          >
            Partir del texto de la versión {vigente.version}
          </Button>
          <Typography
            variant="caption"
            sx={{ display: 'block', mt: 0.5, color: 'var(--ae-texto-suave)' }}
          >
            Casi ningún aviso se escribe de cero: se corrige el anterior. Copia el texto vigente
            aquí y edita lo que cambie. Si se pega tal cual sin tocar nada, el hash sería idéntico
            pero la versión distinta, y todas las firmas caducarían igual sin que el documento
            hubiera cambiado.
          </Typography>
        </Box>
      )}

      <TextField
        label="Cuerpo del aviso"
        value={cuerpo}
        onChange={(e) => onCuerpo(e.target.value)}
        required
        multiline
        minRows={10}
        maxRows={20}
        placeholder="Pega aquí el aviso de privacidad completo del colegio."
        error={cuerpo.length > 0 && faltan > 0}
        helperText={
          faltan > 0
            ? `Faltan ${faltan} caracteres. El servidor rechaza cualquier cuerpo de menos de ${MINIMO_CUERPO_AVISO}: un aviso de privacidad real no cabe en dos líneas, y un texto de relleno con hash válido parece cumplimiento sin serlo.`
            : `${numero(cuerpo.trim().length)} caracteres. Se guarda tal cual, en texto plano: los saltos de línea se respetan y cualquier marcado se lee literal.`
        }
        // La fuente del sistema en un textarea largo se lee mejor que la mono,
        // pero el interlineado suelto importa: esto son párrafos legales, no
        // código, y alguien los va a releer entero antes de publicar.
        sx={{ '& textarea': { lineHeight: 'var(--ae-interlinea-suelta)' } }}
      />
    </Stack>
  );
}

/* ── Paso 2: el impacto, en dos mitades ──────────────────────────────────── */

function PasoImpacto({
  impacto,
  versionNueva,
  confirmado,
  onConfirmado,
}: {
  impacto: ImpactoDelAviso;
  versionNueva: string;
  confirmado: boolean;
  onConfirmado: (v: boolean) => void;
}) {
  const menores = impacto.alumnosSiSePublicaHoy;
  const firmas = impacto.autorizaciones.total;

  return (
    <Stack spacing={2}>
      <Box
        sx={{
          display: 'grid',
          gap: 2,
          // Las dos mitades del mismo ancho y a la misma altura. En móvil se
          // apilan, y el orden importa: primero lo que cuesta, después lo que
          // no pasa. Al revés parece que se está quitando importancia.
          gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
          alignItems: 'stretch',
        }}
      >
        <MitadDelImpacto
          tono="aviso"
          icono={<WarningAmberIcon />}
          titulo={`${numero(menores)} menores tendrán que volver a autorizar`}
          cifra={`${numero(firmas)} firmas`}
          pieDeCifra="quedan sin efecto para enrolar"
        >
          Cada autorización guarda la huella del aviso que estaba en vigor al firmarse. Al publicar
          la versión «{versionNueva}» esa huella deja de coincidir y las {numero(firmas)}{' '}
          autorizaciones vivas del plantel dejan de servir para enrolar un rostro.
        </MitadDelImpacto>

        <MitadDelImpacto
          tono="info"
          icono={<MeetingRoomIcon />}
          titulo="Ningún alumno se queda fuera del torniquete"
          cifra="0 alumnos"
          pieDeCifra="se quedan sin poder pasar"
        >
          {/* La frase del servidor, no una versión nuestra: si mañana la API
              matiza el alcance, esta pantalla lo dice sola. */}
          {impacto.nota} El paso por la puerta se decide con la autorización biométrica registrada
          en la ficha de la persona, y publicar un aviso no la toca.
        </MitadDelImpacto>
      </Box>

      <Card variant="outlined">
        <CardContent>
          <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
            Qué reemplaza
          </Typography>
          <Stack spacing={0.5} sx={{ mt: 1 }}>
            {impacto.vigente ? (
              <>
                <Typography variant="body2">
                  Sale de vigor la versión <strong>{impacto.vigente.version}</strong>, publicada el{' '}
                  {fechaLarga(new Date(impacto.vigente.publicadoEn), { conAno: true })}.
                </Typography>
                <Typography
                  variant="caption"
                  sx={{
                    fontFamily: 'var(--ae-fuente-mono)',
                    color: 'var(--ae-texto-tenue)',
                    overflowWrap: 'anywhere',
                  }}
                >
                  huella saliente {impacto.vigente.hash}
                </Typography>
              </>
            ) : (
              <Typography variant="body2">
                Es el primer aviso de este plantel: no reemplaza a ninguno.
              </Typography>
            )}
            <Typography variant="body2">
              Entra en vigor la versión <strong>{versionNueva}</strong>, con la huella que se
              calcula al guardarla.
            </Typography>
            {impacto.autorizaciones.desactualizadas > 0 && (
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                Ya había {numero(impacto.autorizaciones.desactualizadas)} firmas desactualizadas
                de un cambio anterior; estas se suman a esa cuenta, no la sustituyen.
              </Typography>
            )}
          </Stack>
        </CardContent>
      </Card>

      <FormControlLabel
        // El único freno que queda. El botón de publicar no se enciende sin
        // esto, y la casilla dice la consecuencia entera —no «acepto»—, porque
        // lo que hay que entender es el número, no la fórmula.
        control={
          <Checkbox checked={confirmado} onChange={(e) => onConfirmado(e.target.checked)} />
        }
        label={
          <Typography variant="body2">
            Entiendo que al publicar esta versión las <strong>{numero(firmas)} autorizaciones</strong>{' '}
            firmadas hasta ahora dejan de servir para enrolar rostros, y que hay que volver a
            recabarlas de <strong>{numero(menores)} menores</strong>.
          </Typography>
        }
        sx={{ alignItems: 'flex-start', m: 0, '& .MuiCheckbox-root': { pt: 0 } }}
      />
    </Stack>
  );
}

function MitadDelImpacto({
  tono,
  icono,
  titulo,
  cifra,
  pieDeCifra,
  children,
}: {
  tono: 'aviso' | 'info';
  icono: React.ReactNode;
  titulo: string;
  cifra: string;
  pieDeCifra: string;
  children: React.ReactNode;
}) {
  return (
    <Box
      sx={{
        height: '100%',
        p: 2,
        borderRadius: 'var(--ae-radio-md)',
        background: `var(--ae-${tono}-fondo)`,
        border: `1px solid var(--ae-${tono})`,
      }}
    >
      <Stack spacing={1} sx={{ height: '100%' }}>
        <Stack direction="row" spacing={1} alignItems="flex-start">
          <Box sx={{ display: 'flex', color: `var(--ae-${tono})`, mt: '2px' }} aria-hidden>
            {icono}
          </Box>
          <Typography variant="body1" sx={{ fontWeight: 600 }}>
            {titulo}
          </Typography>
        </Stack>
        <Box>
          <Typography
            variant="h3"
            component="p"
            className="ae-cifras"
            sx={{ color: `var(--ae-${tono})`, lineHeight: 'var(--ae-interlinea-apretada)' }}
          >
            {cifra}
          </Typography>
          <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
            {pieDeCifra}
          </Typography>
        </Box>
        <Typography variant="body2" sx={{ color: 'var(--ae-texto)' }}>
          {children}
        </Typography>
      </Stack>
    </Box>
  );
}

/* ── Paso 3: publicado, y lo que toca ahora ──────────────────────────────── */

function PasoPublicado({ publicado }: { publicado: AvisoRecienPublicado }) {
  return (
    <Stack spacing={2}>
      <Alert severity="success" icon={<VerifiedUserIcon />}>
        <AlertTitle>La versión {publicado.version} ya está en vigor</AlertTitle>
        Publicada el {fechaLarga(new Date(publicado.publicadoEn), { conAno: true })} por{' '}
        {publicado.publicadoPor}. Desde este momento es el documento que las familias leen y el que
        se sella en cada firma nueva.
      </Alert>

      <Box
        sx={{
          display: 'grid',
          gap: 2,
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
        }}
      >
        <Kpi
          etiqueta="Autorizaciones desactualizadas"
          valor={numero(publicado.autorizacionesQueQuedaronDesactualizadas)}
          ayuda="firmadas sobre la versión anterior"
          tono="aviso"
          icono={<HistoryEduIcon fontSize="small" />}
        />
        <Kpi
          etiqueta="Menores por volver a autorizar"
          valor={numero(publicado.alumnosPorReconsentir)}
          ayuda="ninguno deja de pasar por la puerta"
          tono="aviso"
          icono={<FingerprintIcon fontSize="small" />}
        />
      </Box>

      <Card variant="outlined">
        <CardContent>
          <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
            Lo que toca ahora
          </Typography>
          <Stack spacing={1.5} sx={{ mt: 1 }}>
            <Typography variant="body2">
              <strong>1. Volver a recabar la autorización.</strong> En ventanilla se registra desde
              Control de acceso, alumno por alumno, en el paso «Permiso del tutor». Cada familia
              puede hacerlo también sola desde su portal, donde el aviso nuevo ya aparece.
            </Typography>
            <Typography variant="body2">
              <strong>2. Mientras tanto, la puerta sigue igual.</strong> Ningún alumno pierde el
              paso por el torniquete. Lo que no se puede hasta que la familia firme es enrolar un
              rostro nuevo o volver a enrolar uno que caduque por ciclo.
            </Typography>
            <Box>
              <Button
                component={NextLink}
                href="/acceso"
                variant="contained"
                startIcon={<HowToRegIcon />}
              >
                Ir a recabar autorizaciones
              </Button>
            </Box>
          </Stack>
        </CardContent>
      </Card>

      <Box>
        <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)', display: 'block' }}>
          Huella de la versión {publicado.version}, la que se sellará en cada firma nueva:
        </Typography>
        <Typography
          variant="caption"
          sx={{
            fontFamily: 'var(--ae-fuente-mono)',
            color: 'var(--ae-texto-tenue)',
            overflowWrap: 'anywhere',
            display: 'block',
          }}
        >
          {publicado.hash}
        </Typography>
      </Box>
    </Stack>
  );
}
