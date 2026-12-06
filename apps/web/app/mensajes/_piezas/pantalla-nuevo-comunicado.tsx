'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Alert,
  AlertTitle,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  FormControlLabel,
  FormHelperText,
  IconButton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import CloseIcon from '@mui/icons-material/Close';
import SendIcon from '@mui/icons-material/Send';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import { LIMITES_COMUNICADO } from '@escuela/dominio';
import { EstadoError, EstadoVacio, FilasEsqueleto, Pagina, usePermisos, useConfirmar } from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import { tamanoLegible } from '../../../lib/formato';
import { comunicadosApi, type DestinosDisponibles, type ResumenDeEnvio } from '../../../lib/api-mensajes';
import {
  ACEPTA_ADJUNTOS,
  agregarArchivos,
  destinosParaEnviar,
  hayDondeElegir,
  normalizarSeleccion,
  opcionesDeDestinos,
  tieneContenido,
  validarComunicado,
  type OpcionDeDestino,
} from './formulario-comunicado';
import { armarHref, enlaceDeAcuses } from './consulta';
import { ContadorDeCaracteres, SinAcceso, textoDeError } from './comunes';

/**
 * «Nuevo comunicado»: título, texto, a quién va, si pide «Enterado» y hasta 5 adjuntos (PDF o imagen, 25 MB cada
 * uno). El servidor valida todo otra vez; aquí se dice antes de subir. Antes de mandar se pide confirmar, porque un
 * comunicado enviado no se edita ni se retira.
 *
 * Después de mandar, la pantalla enseña a cuántas familias y alumnos llegó y si algún aviso no salió.
 */

const ID_ERRORES = 'errores-del-comunicado';

function ResumenEnviado({ r, onOtro }: { r: ResumenDeEnvio; onOtro: () => void }) {
  const { familias, alumnos, total } = r.destinatarios;
  return (
    <Stack spacing={3} component="section" aria-label="Comunicado enviado">
      <Alert severity="success" role="status">
        <AlertTitle>Comunicado enviado</AlertTitle>
        «{r.titulo}» llegó a {total} {total === 1 ? 'destinatario' : 'destinatarios'}: {familias}{' '}
        {familias === 1 ? 'familia' : 'familias'} y {alumnos} {alumnos === 1 ? 'alumno' : 'alumnos'}.
        {r.adjuntos > 0 && ` Lleva ${r.adjuntos} ${r.adjuntos === 1 ? 'archivo adjunto' : 'archivos adjuntos'}.`}
        {r.pideConfirmacion && ' Se les pidió confirmar «Enterado».'}
      </Alert>
      {r.avisos.fallo && (
        <Alert severity="warning">
          El comunicado ya está en la bandeja de todos, pero los avisos al celular no pudieron salir. Si urge, avísales por otro medio.
        </Alert>
      )}
      {total === 0 && (
        <Alert severity="warning">
          Los destinos elegidos no tenían familias ni alumnos con cuenta, así que nadie recibió el comunicado.
        </Alert>
      )}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
        <Button component={Link} href={enlaceDeAcuses(r.id)} variant="contained">
          Ver quién lo leyó
        </Button>
        <Button variant="outlined" onClick={onOtro}>
          Mandar otro comunicado
        </Button>
        <Button component={Link} href={armarHref({ pestana: 'comunicados' })} variant="text">
          Volver a los enviados
        </Button>
      </Stack>
    </Stack>
  );
}

export function PantallaNuevoComunicado() {
  const usuario = useUsuario();
  const permisos = usePermisos();
  const confirmar = useConfirmar();
  const router = useRouter();
  const tenantId = usuario?.tenantId ?? null;

  const [destinos, setDestinos] = React.useState<DestinosDisponibles | null>(null);
  const [errorDestinos, setErrorDestinos] = React.useState<unknown>(null);

  const [titulo, setTitulo] = React.useState('');
  const [cuerpo, setCuerpo] = React.useState('');
  const [claves, setClaves] = React.useState<string[]>([]);
  const [pide, setPide] = React.useState(false);
  const [archivos, setArchivos] = React.useState<File[]>([]);
  const [rechazados, setRechazados] = React.useState<Array<{ nombre: string; motivo: string }>>([]);
  const [intentado, setIntentado] = React.useState(false);
  const [enviando, setEnviando] = React.useState(false);
  const [errorEnvio, setErrorEnvio] = React.useState<string | null>(null);
  const [enviado, setEnviado] = React.useState<ResumenDeEnvio | null>(null);
  const inputArchivos = React.useRef<HTMLInputElement | null>(null);
  const tituloRef = React.useRef<HTMLInputElement | null>(null);
  const cuerpoRef = React.useRef<HTMLTextAreaElement | null>(null);
  const destinosRef = React.useRef<HTMLInputElement | null>(null);

  const cargarDestinos = React.useCallback(async () => {
    if (!tenantId) return;
    setErrorDestinos(null);
    setDestinos(null);
    try {
      setDestinos(await comunicadosApi.destinos(tenantId));
    } catch (e) {
      setErrorDestinos(e);
    }
  }, [tenantId]);

  React.useEffect(() => {
    if (permisos.puedeEnviarComunicados) void cargarDestinos();
  }, [permisos.puedeEnviarComunicados, cargarDestinos]);

  const opciones = React.useMemo<OpcionDeDestino[]>(() => (destinos ? opcionesDeDestinos(destinos) : []), [destinos]);
  const seleccion = React.useMemo(
    () => claves.flatMap((c) => opciones.filter((o) => o.clave === c)),
    [claves, opciones],
  );

  const borrador = { titulo, cuerpo, destinos: claves, archivos };
  const validacion = validarComunicado(borrador);
  const errores = intentado ? validacion.errores : {};
  const sucio = tieneContenido(borrador) && !enviado;

  // Salir con el comunicado a medias pierde lo escrito (y los archivos): se avisa antes de cerrar o recargar.
  React.useEffect(() => {
    if (!sucio) return;
    const antes = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', antes);
    return () => window.removeEventListener('beforeunload', antes);
  }, [sucio]);

  const migas = (
    <Link href={armarHref({ pestana: 'comunicados' })} style={{ color: 'var(--ae-enlace)' }}>
      Comunicados
    </Link>
  );

  if (!usuario) return null;
  if (!permisos.puedeEnviarComunicados || !tenantId) {
    return (
      <Pagina titulo="Nuevo comunicado" migas={migas}>
        <SinAcceso
          descripcion="Mandar comunicados es de la dirección, la rectoría y los maestros. Tu cuenta no tiene ese permiso."
          volver={{ href: armarHref(), etiqueta: 'Ir a Mensajes' }}
        />
      </Pagina>
    );
  }

  const limpiar = () => {
    setTitulo('');
    setCuerpo('');
    setClaves([]);
    setPide(false);
    setArchivos([]);
    setRechazados([]);
    setIntentado(false);
    setErrorEnvio(null);
    setEnviado(null);
  };

  async function cancelar() {
    if (sucio) {
      const r = await confirmar({
        titulo: '¿Descartar el comunicado?',
        descripcion: 'Lo que escribiste y los archivos que elegiste se perderán.',
        destructivo: true,
        textoConfirmar: 'Descartar',
        textoCancelar: 'Seguir editando',
      });
      if (!r.confirmado) return;
    }
    router.push(armarHref({ pestana: 'comunicados' }));
  }

  function alElegirArchivos(e: React.ChangeEvent<HTMLInputElement>) {
    const nuevos = Array.from(e.target.files ?? []);
    // Se vacía el input para poder volver a elegir el mismo archivo si se quitó.
    e.target.value = '';
    if (nuevos.length === 0) return;
    const r = agregarArchivos(archivos, nuevos);
    setArchivos(r.lista);
    setRechazados(r.rechazados);
  }

  async function enviar() {
    setIntentado(true);
    setErrorEnvio(null);
    const v = validarComunicado(borrador);
    if (!v.valido || !tenantId) {
      // El foco va al primer campo con problema: quien usa teclado o lector de pantalla no tiene que buscarlo.
      if (v.errores.titulo) tituloRef.current?.focus();
      else if (v.errores.cuerpo) cuerpoRef.current?.focus();
      else if (v.errores.destinos) destinosRef.current?.focus();
      return;
    }
    const para = seleccion.map((o) => o.etiqueta).join(', ');
    const ok = await confirmar({
      titulo: '¿Mandar el comunicado?',
      descripcion: (
        <>
          Les llegará a: <strong>{para}</strong>. Cada familia o alumno recibirá un aviso en su celular
          {pide ? ' y se les pedirá confirmar «Enterado»' : ''}. Un comunicado enviado no se puede editar ni retirar.
        </>
      ),
      textoConfirmar: 'Mandar comunicado',
      textoCancelar: 'Seguir editando',
    });
    if (!ok.confirmado) return;
    setEnviando(true);
    try {
      const r = await comunicadosApi.mandar(tenantId, {
        titulo: titulo.trim(),
        cuerpo: cuerpo.trim(),
        pideConfirmacion: pide,
        destinos: destinosParaEnviar(claves, opciones),
        archivos,
      });
      setEnviado(r);
    } catch (e) {
      setErrorEnvio(textoDeError(e));
    } finally {
      setEnviando(false);
    }
  }

  const listaDeErrores = Object.values(errores).filter(Boolean) as string[];

  return (
    <Pagina
      titulo="Nuevo comunicado"
      descripcion="Se lo manda a las familias y a los alumnos que elijas, con aviso en su celular."
      migas={migas}
    >
      <Box sx={{ maxWidth: 760 }}>
        {enviado ? (
          <ResumenEnviado r={enviado} onOtro={limpiar} />
        ) : errorDestinos != null ? (
          <EstadoError error={errorDestinos} onReintentar={() => void cargarDestinos()} />
        ) : destinos === null ? (
          <FilasEsqueleto n={4} alto={72} />
        ) : !hayDondeElegir(destinos) ? (
          <EstadoVacio
            icono={<GroupsOutlinedIcon />}
            titulo="No tienes a quién mandarle comunicados"
            descripcion="No hay niveles, grupos ni cursos asignados a tu cuenta. Pídele a la dirección que te asigne tus grupos y vuelve a intentar."
            accion={
              <Button component={Link} href={armarHref({ pestana: 'comunicados' })} variant="outlined">
                Volver a los enviados
              </Button>
            }
          />
        ) : (
          <Stack
            component="form"
            spacing={3}
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void enviar();
            }}
          >
            {intentado && listaDeErrores.length > 0 && (
              <Alert severity="error" role="alert" id={ID_ERRORES}>
                <AlertTitle>Falta corregir {listaDeErrores.length === 1 ? 'un dato' : `${listaDeErrores.length} datos`}</AlertTitle>
                <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                  {listaDeErrores.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </Box>
              </Alert>
            )}

            <TextField
              label="Título"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              inputRef={tituloRef}
              required
              fullWidth
              error={Boolean(errores.titulo)}
              helperText={errores.titulo ?? 'Lo primero que lee la familia en el aviso.'}
              InputProps={{
                endAdornment: <ContadorDeCaracteres largo={titulo.length} maximo={LIMITES_COMUNICADO.titulo} />,
              }}
              sx={{ '& .MuiInputBase-input': { fontSize: '1rem' } }}
            />

            <TextField
              label="Comunicado"
              value={cuerpo}
              onChange={(e) => setCuerpo(e.target.value)}
              inputRef={cuerpoRef}
              required
              fullWidth
              multiline
              minRows={8}
              error={Boolean(errores.cuerpo)}
              helperText={errores.cuerpo ?? 'Escribe como le hablarías a la familia. Los saltos de línea se respetan.'}
              sx={{ '& .MuiInputBase-input': { fontSize: '1rem' } }}
            />
            <Box sx={{ mt: -2.5, display: 'flex', justifyContent: 'flex-end' }}>
              <ContadorDeCaracteres largo={cuerpo.length} maximo={LIMITES_COMUNICADO.cuerpo} />
            </Box>

            <Box>
              <Autocomplete<OpcionDeDestino, true>
                multiple
                disableCloseOnSelect
                options={opciones}
                value={seleccion}
                groupBy={(o) => o.seccion}
                getOptionLabel={(o) => o.etiqueta}
                isOptionEqualToValue={(a, b) => a.clave === b.clave}
                onChange={(_, nuevos, razon, detalle) =>
                  setClaves(normalizarSeleccion(nuevos.map((o) => o.clave), razon === 'selectOption' ? detalle?.option.clave : undefined))
                }
                noOptionsText="No hay un destino con ese nombre"
                clearText="Quitar todos los destinos"
                openText="Abrir la lista de destinos"
                closeText="Cerrar la lista de destinos"
                renderTags={(valor, props) =>
                  valor.map((o, i) => {
                    const { key, ...resto } = props({ index: i });
                    return <Chip key={key} label={o.etiqueta} size="small" {...resto} />;
                  })
                }
                renderInput={(p) => (
                  <TextField
                    {...p}
                    label="Para quién"
                    required
                    inputRef={destinosRef}
                    error={Boolean(errores.destinos)}
                    helperText={errores.destinos ?? 'Elige uno o varios. «Todo el colegio» incluye a todos los demás.'}
                    sx={{ '& .MuiInputBase-input': { fontSize: '1rem' } }}
                  />
                )}
              />
              {destinos.recortado && (
                <Alert severity="info" sx={{ mt: 1 }}>
                  La lista de destinos es muy larga y se muestra recortada. Escribe en el campo para buscar el que necesitas.
                </Alert>
              )}
            </Box>

            <Box>
              <FormControlLabel
                control={<Checkbox checked={pide} onChange={(e) => setPide(e.target.checked)} />}
                label="Pedir que confirmen «Enterado»"
                sx={{ minHeight: 44 }}
              />
              <FormHelperText sx={{ mt: -0.5, ml: 4 }}>
                Cada familia verá un botón «Enterado» y tú podrás ver quién ya confirmó y quién no.
              </FormHelperText>
            </Box>

            <Box component="section" aria-label="Archivos adjuntos">
              <Typography variant="subtitle2" component="h2" sx={{ mb: 1 }}>
                Archivos adjuntos (opcional)
              </Typography>
              <input
                ref={inputArchivos}
                type="file"
                hidden
                multiple
                accept={ACEPTA_ADJUNTOS}
                onChange={alElegirArchivos}
                aria-label="Elegir archivos para adjuntar"
              />
              <Stack spacing={1}>
                {archivos.map((f, i) => (
                  <Stack
                    key={`${f.name}-${f.size}`}
                    direction="row"
                    spacing={1}
                    alignItems="center"
                    sx={{ p: 1, pl: 1.5, border: '1px solid var(--ae-borde)', borderRadius: 'var(--ae-radio-md)' }}
                  >
                    <AttachFileIcon fontSize="small" aria-hidden sx={{ color: 'var(--ae-texto-suave)' }} />
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="body2" sx={{ overflowWrap: 'anywhere', fontWeight: 600 }}>
                        {f.name}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                        {tamanoLegible(f.size)}
                      </Typography>
                    </Box>
                    <IconButton
                      aria-label={`Quitar ${f.name}`}
                      onClick={() => setArchivos((a) => a.filter((_, j) => j !== i))}
                      sx={{ minWidth: 44, minHeight: 44 }}
                    >
                      <CloseIcon />
                    </IconButton>
                  </Stack>
                ))}
                <Box>
                  <Button
                    variant="outlined"
                    startIcon={<AttachFileIcon />}
                    onClick={() => inputArchivos.current?.click()}
                    disabled={archivos.length >= LIMITES_COMUNICADO.adjuntos}
                  >
                    Agregar PDF o imagen
                  </Button>
                  <FormHelperText error={Boolean(errores.archivos)}>
                    {errores.archivos ??
                      (archivos.length >= LIMITES_COMUNICADO.adjuntos
                        ? `Ya llegaste al máximo de ${LIMITES_COMUNICADO.adjuntos} archivos.`
                        : `Hasta ${LIMITES_COMUNICADO.adjuntos} archivos de 25 MB cada uno. ${archivos.length} de ${LIMITES_COMUNICADO.adjuntos}.`)}
                  </FormHelperText>
                </Box>
                {rechazados.length > 0 && (
                  <Alert severity="warning" onClose={() => setRechazados([])}>
                    <AlertTitle>No se agregaron {rechazados.length === 1 ? 'un archivo' : `${rechazados.length} archivos`}</AlertTitle>
                    <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                      {rechazados.map((r) => (
                        <li key={r.nombre + r.motivo}>{r.motivo}</li>
                      ))}
                    </Box>
                  </Alert>
                )}
              </Stack>
            </Box>

            {errorEnvio && (
              <Alert severity="error" role="alert">
                <AlertTitle>No se pudo mandar el comunicado</AlertTitle>
                {errorEnvio} Lo que escribiste sigue aquí: corrige y vuelve a intentar.
              </Alert>
            )}

            <Stack direction={{ xs: 'column-reverse', sm: 'row' }} spacing={1.5} justifyContent="flex-end">
              <Button variant="text" onClick={() => void cancelar()} disabled={enviando}>
                Cancelar
              </Button>
              <Button
                type="submit"
                variant="contained"
                disabled={enviando}
                startIcon={enviando ? <CircularProgress size={18} color="inherit" /> : <SendIcon />}
                sx={{ minHeight: 44 }}
              >
                {enviando ? 'Mandando…' : 'Mandar comunicado'}
              </Button>
            </Stack>
          </Stack>
        )}
      </Box>
    </Pagina>
  );
}
