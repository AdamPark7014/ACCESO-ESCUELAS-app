'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import EditNoteIcon from '@mui/icons-material/EditNoteOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';
import AssignmentTurnedInOutlinedIcon from '@mui/icons-material/AssignmentTurnedInOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import FolderOpenOutlinedIcon from '@mui/icons-material/FolderOpenOutlined';

import { Cargando, EstadoError, EstadoVacio, Iniciales, useAviso, usePermisos } from '../../../components/ui';
import {
  CALIFICACION_MAXIMA,
  CALIFICACION_MINIMA,
  calificarEntregas,
  guardarEntregas,
  type EntregasDeTarea,
  type FilaDeEntrega,
  type ResultadoEntrega,
} from '../../../lib/api';
import { aulaEscolar } from '../../../lib/api';
import { numero } from '../../../lib/formato';
import { csvDeEntregas } from './entregas-csv';
import { DialogoIntentos } from './intentos';
import { HiloPrivado } from './hilo-privado';
import { fechaYHora } from '../../../lib/reloj';

/**
 * Las entregas de una tarea, una por alumno, con su nota y su
 * retroalimentación.
 *
 * ── Qué había aquí antes ──
 *
 * Dos números. «12 entregas» y «11 con calificación», y un aviso que le
 * confesaba al maestro que desde el panel no se podía escribir ninguna. Con
 * eso no se puede dar clase: no dice **quién** entregó, no dice **quién no**,
 * y no deja escribirle nada a nadie.
 *
 * ── Las tres decisiones de esta pantalla ──
 *
 * 1. **La lista es la matrícula del grupo, no las entregas.** La pregunta de
 *    un maestro el lunes por la mañana no es «¿cuántas tengo?», es «¿a quién
 *    le falta?». Por eso los que no entregaron salen también, con su nombre.
 *
 * 2. **La retroalimentación no es el comentario de la tarea.** El comentario
 *    lo leen el docente y **todas** las familias del grupo; esto lo lee ese
 *    alumno y su familia. Se dice en la etiqueta, en el texto de ayuda y con
 *    el candado, porque confundirlos es publicarle a treinta familias lo que
 *    se le dijo a un niño.
 *
 * 3. **Se guarda todo de una vez, y se dice fila por fila cómo fue.** Treinta
 *    alumnos son treinta peticiones contra un API que guarda de una en una
 *    (`guardarEntregas` las manda en tandas de seis). El fallo normal es
 *    parcial: veintiocho guardadas y dos rechazadas. Si eso se enseñara como
 *    «no se pudo guardar», el maestro repetiría el trabajo de las
 *    veintiocho.
 *
 * Sin fotografía de menores: círculo de iniciales (ADR-0005).
 */

export interface PropsEntregas {
  tenantId: string;
  tareaId: string;
  /**
   * Falso = ni siquiera se pide la lista.
   *
   * No es solo que no pueda escribir: el servidor le va a contestar 403, y
   * pedirla para enseñar un error rojo sería peor que no ofrecerla. El
   * permiso de leer esta lista y el de escribir en ella son el mismo
   * (`puedeConCurso()`), y por eso hay un solo interruptor.
   */
  puedeCalificar: boolean;
  /** Para que los contadores de la tarjeta de la tarea se refresquen. */
  alGuardar?: () => void;
}

type Filtro = 'todos' | 'porCalificar' | 'sinEntregar';

/** Lo que el maestro ha tecleado y todavía no ha guardado, por alumno. */
interface Borrador {
  calificacion?: string;
  observacion?: string;
}

/** El número tal como se enseña: sin decimales de más y sin notación rara. */
function notaComoTexto(valor: number | null): string {
  return valor === null ? '' : String(valor);
}

function estadoDeFila(f: FilaDeEntrega): { texto: string; color: 'default' | 'success' | 'warning' } {
  if (!f.entrego) return { texto: 'Sin entregar', color: 'warning' };
  if (f.fueraDePlazo) return { texto: 'Entregó tarde', color: 'warning' };
  return { texto: 'Entregó', color: 'success' };
}

/**
 * La rúbrica, delante de la caja de calificar.
 *
 * `GET /tareas/:id/entregas` la manda desde siempre en `datos.rubrica` y esta
 * pantalla la tiraba: el maestro ponía la nota sin la rúbrica delante, que es
 * exactamente para lo que sirve una rúbrica. Va **arriba de la lista**, que es
 * donde están las cajas: en un teléfono «al lado» es «antes».
 *
 * Se dice en voz alta lo que NO hace, igual que en `rubricas.tsx`: el sistema
 * no guarda cuántos puntos sacó cada alumno en cada criterio —no hay tabla—.
 * La rúbrica es la regla del examen y la nota es una sola. Callarlo dejaría al
 * maestro buscando una casilla por criterio que no existe.
 */
function RubricaDelante({ rubrica }: { rubrica: NonNullable<EntregasDeTarea['rubrica']> }) {
  const [abierta, setAbierta] = React.useState(true);
  const criterios = rubrica.criterios ?? [];
  const puntos = criterios.reduce((s, c) => s + c.maxPuntos, 0);

  return (
    <Box
      sx={{
        border: '1px solid var(--ae-borde)',
        borderRadius: 'var(--ae-radio)',
        bgcolor: 'var(--ae-superficie-hundida)',
        p: 1.5,
      }}
    >
      <Stack
        direction="row"
        spacing={1}
        alignItems="center"
        justifyContent="space-between"
        sx={{ flexWrap: 'wrap', gap: 1 }}
      >
        <Typography variant="body2" sx={{ fontWeight: 700, minWidth: 0 }}>
          {rubrica.nombre}
        </Typography>
        <Stack direction="row" spacing={1} alignItems="center">
          {criterios.length > 0 && (
            <Chip size="small" variant="outlined" label={`${puntos} puntos en total`} />
          )}
          <Button size="small" variant="text" onClick={() => setAbierta((v) => !v)}>
            {abierta ? 'Ocultar la rúbrica' : 'Ver la rúbrica'}
          </Button>
        </Stack>
      </Stack>

      <Collapse in={abierta}>
        {criterios.length === 0 ? (
          <Typography variant="caption" sx={{ display: 'block', mt: 1, color: 'var(--ae-texto-suave)' }}>
            Esta rúbrica todavía no tiene criterios escritos, así que no dice nada que se pueda
            usar para calificar. Se le añaden abajo, en Rúbricas.
          </Typography>
        ) : (
          <Stack component="ul" spacing={0.5} sx={{ listStyle: 'none', m: 0, mt: 1, p: 0 }}>
            {criterios.map((c) => (
              <Stack
                component="li"
                key={c.id}
                direction="row"
                spacing={1}
                justifyContent="space-between"
                alignItems="baseline"
                sx={{ minWidth: 0 }}
              >
                <Typography variant="body2" sx={{ minWidth: 0 }}>
                  {c.nombre}
                </Typography>
                <Typography variant="body2" className="ae-cifras" sx={{ whiteSpace: 'nowrap' }}>
                  {c.maxPuntos} pts
                </Typography>
              </Stack>
            ))}
          </Stack>
        )}
        <Typography variant="caption" sx={{ display: 'block', mt: 1, color: 'var(--ae-texto-tenue)' }}>
          La rúbrica es la regla del trabajo: se lee para poner la nota, pero el sistema no guarda
          los puntos criterio por criterio. La calificación que se escribe abajo es una sola, sobre{' '}
          {CALIFICACION_MAXIMA}.
        </Typography>
      </Collapse>
    </Box>
  );
}

export function Entregas({ tenantId, tareaId, puedeCalificar, alGuardar }: PropsEntregas) {
  const permisos = usePermisos();
  const [datos, setDatos] = React.useState<EntregasDeTarea | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [borradores, setBorradores] = React.useState<Record<string, Borrador>>({});
  const [abiertas, setAbiertas] = React.useState<Record<string, boolean>>({});
  const [filtro, setFiltro] = React.useState<Filtro>('todos');
  const [guardando, setGuardando] = React.useState(false);
  const [avance, setAvance] = React.useState({ hechas: 0, total: 0 });
  const [resultados, setResultados] = React.useState<ResultadoEntrega[] | null>(null);
  /** Alumno cuya entrega en papel se está registrando. */
  const [registrando, setRegistrando] = React.useState<string | null>(null);
  /** Alumno cuya entrega (archivos, intentos, rúbrica) está abierta. */
  const [revisando, setRevisando] = React.useState<{ id: string; nombre: string } | null>(null);
  const [privado, setPrivado] = React.useState<{ id: string; nombre: string } | null>(null);
  const aviso = useAviso();

  /**
   * «Me la entregó en papel.» En primaria casi toda la tarea llega en el
   * cuaderno, y sin esto la lista decía «sin entregar» de un niño que la
   * entregó, y no se le podía poner nota. Usa la misma ruta que el portal
   * (`POST /tareas/:id/entregas`), que anota quién la registró.
   */
  async function registrarEntrega(alumnoId: string, nombre: string) {
    setRegistrando(alumnoId);
    try {
      await aulaEscolar.entregar(tenantId, tareaId, alumnoId);
      aviso.exito(`Entrega de ${nombre} registrada. Ya le puedes poner nota.`);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setRegistrando(null);
    }
  }

  function descargarCsv() {
    if (!datos) return;
    const texto = csvDeEntregas(datos.filas);
    const url = URL.createObjectURL(new Blob(['\ufeff' + texto], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `entregas-${(datos.titulo || 'tarea').toLowerCase().replace(/[^a-z0-9áéíóúñü]+/gi, '-').slice(0, 40)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Enter en una calificación salta a la del siguiente alumno, como en una hoja. */
  function alTeclearNota(e: React.KeyboardEvent, indice: number) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const siguiente = document.querySelector<HTMLInputElement>(`[data-nota-fila="${indice + 1}"]`);
    siguiente?.focus();
    siguiente?.select();
  }

  const cargar = React.useCallback(async () => {
    if (!puedeCalificar) return;
    setError(null);
    try {
      setDatos(await calificarEntregas.lista(tenantId, tareaId));
    } catch (e) {
      setDatos(null);
      setError(e);
    }
  }, [tenantId, tareaId, puedeCalificar]);

  React.useEffect(() => {
    setDatos(null);
    setBorradores({});
    setAbiertas({});
    setResultados(null);
    void cargar();
  }, [cargar]);

  const filas = datos?.filas ?? [];

  const visibles = React.useMemo(() => {
    if (filtro === 'porCalificar') return filas.filter((f) => f.entrego && f.calificacion === null);
    if (filtro === 'sinEntregar') return filas.filter((f) => f.enElGrupo && !f.entrego);
    return filas;
  }, [filas, filtro]);

  /** Qué ha cambiado de verdad: lo tecleado que no coincide con lo guardado. */
  const cambios = React.useMemo(() => {
    return filas.flatMap((f) => {
      const b = borradores[f.alumnoId];
      if (!b) return [];
      const nota = b.calificacion;
      const texto = b.observacion;
      const cambiaNota = nota !== undefined && nota.trim() !== notaComoTexto(f.calificacion ?? f.calificacionBorrador ?? null);
      const cambiaTexto = texto !== undefined && texto.trim() !== (f.observacion ?? '');
      if (!cambiaNota && !cambiaTexto) return [];
      return [
        {
          alumnoId: f.alumnoId,
          nombre: f.nombre,
          entregaId: f.entregaId,
          ...(cambiaNota
            ? { calificacion: nota!.trim() === '' ? null : Number(nota!.trim().replace(',', '.')) }
            : {}),
          ...(cambiaTexto ? { observacion: texto!.trim() === '' ? null : texto! } : {}),
        },
      ];
    });
  }, [filas, borradores]);

  /** Una nota fuera de la escala del colegio no sale de aquí. */
  const fueraDeEscala = cambios.filter(
    (c) =>
      c.calificacion !== undefined &&
      c.calificacion !== null &&
      (!Number.isFinite(c.calificacion) ||
        c.calificacion < CALIFICACION_MINIMA ||
        c.calificacion > CALIFICACION_MAXIMA),
  );

  const nuevasEntregas = cambios.filter((c) => c.entregaId === null).length;

  function escribir(alumnoId: string, campo: keyof Borrador, valor: string) {
    setBorradores((s) => ({ ...s, [alumnoId]: { ...s[alumnoId], [campo]: valor } }));
  }

  async function guardar() {
    if (cambios.length === 0 || fueraDeEscala.length > 0) return;
    setGuardando(true);
    setResultados(null);
    setAvance({ hechas: 0, total: cambios.length });
    try {
      const salida = await guardarEntregas(
        tenantId,
        tareaId,
        cambios.map(({ nombre: _nombre, ...resto }) => resto),
        (hechas, total) => setAvance({ hechas, total }),
      );
      setResultados(salida);
      // Lo que se guardó deja de ser borrador; lo que falló se queda escrito
      // para que se pueda reintentar sin volver a teclearlo.
      const guardados = new Set(salida.filter((r) => r.ok).map((r) => r.alumnoId));
      setBorradores((s) => {
        const siguiente = { ...s };
        for (const id of guardados) delete siguiente[id];
        return siguiente;
      });
      await cargar();
      alGuardar?.();
    } finally {
      setGuardando(false);
    }
  }

  if (!puedeCalificar) {
    return (
      <Card>
        <CardContent>
          <EstadoVacio
            enTarjeta={false}
            icono={<LockIcon />}
            titulo="Las entregas de esta materia no son tuyas"
            descripcion="Quién entregó y con qué nota lo ve quien da la materia ahora mismo, y dirección. Si deberías darla —una suplencia que empieza hoy, un grupo que te acaban de pasar—, dirección te asigna al curso y esta lista aparece."
          />
        </CardContent>
      </Card>
    );
  }

  if (error != null) return <EstadoError error={error} onReintentar={() => void cargar()} />;
  if (datos === null) return <Cargando etiqueta="Cargando las entregas…" alto={160} />;

  const r = datos.resumen;
  const fallidos = resultados?.filter((x) => !x.ok) ?? [];
  const nombreDe = (id: string) => filas.find((f) => f.alumnoId === id)?.nombre ?? id;

  return (
    <Card>
      <CardContent>
        <Stack spacing={2}>
          {/* ── El pulso de la tarea, en palabras ─────────────────────────── */}
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
            <Chip
              size="small"
              variant="outlined"
              label={`${numero(r.entregadas)} de ${numero(r.matriculados)} entregaron`}
            />
            <Chip
              size="small"
              variant="outlined"
              color={r.porCalificar > 0 ? 'primary' : 'default'}
              label={
                r.porCalificar > 0
                  ? `${numero(r.porCalificar)} por calificar`
                  : 'Nada pendiente de calificar'
              }
            />
            {r.sinEntregar > 0 && (
              <Chip
                size="small"
                variant="outlined"
                color="warning"
                label={`${numero(r.sinEntregar)} sin entregar`}
              />
            )}
            {r.fueraDePlazo > 0 && (
              <Chip
                size="small"
                variant="outlined"
                label={`${numero(r.fueraDePlazo)} llegaron tarde`}
              />
            )}
            {r.promedio !== null && (
              <Chip size="small" variant="outlined" label={`Promedio ${r.promedio}`} />
            )}
            <Box sx={{ flex: 1 }} />
            <Button size="small" startIcon={<FileDownloadOutlinedIcon />} onClick={descargarCsv}>
              CSV
            </Button>
          </Stack>

          {datos.rubrica && <RubricaDelante rubrica={datos.rubrica} />}

          {filas.length > 8 && (
            <TextField
              select
              size="small"
              label="Mostrar"
              fullWidth
              value={filtro}
              onChange={(e) => setFiltro(e.target.value as Filtro)}
            >
              <MenuItem value="todos">Todo el grupo ({filas.length})</MenuItem>
              <MenuItem value="porCalificar">Por calificar ({r.porCalificar})</MenuItem>
              <MenuItem value="sinEntregar">Sin entregar ({r.sinEntregar})</MenuItem>
            </TextField>
          )}

          {visibles.length === 0 ? (
            <EstadoVacio
              enTarjeta={false}
              titulo={
                filtro === 'porCalificar'
                  ? 'No queda nada por calificar'
                  : filtro === 'sinEntregar'
                    ? 'Todo el grupo entregó'
                    : 'Este grupo no tiene alumnos'
              }
              descripcion={
                filtro === 'todos'
                  ? 'Sin alumnos en el grupo no hay a quién pedirle la tarea. La matrícula la lleva la administración.'
                  : 'Cambia el filtro para ver al resto del grupo.'
              }
            />
          ) : (
            <Stack component="ul" spacing={0} sx={{ listStyle: 'none', m: 0, p: 0 }}>
              {visibles.map((f, i) => {
                const b = borradores[f.alumnoId] ?? {};
                const nota = b.calificacion ?? notaComoTexto(f.calificacion ?? f.calificacionBorrador ?? null);
                const sinPublicar = f.calificacion === null && f.calificacionBorrador != null;
                const texto = b.observacion ?? f.observacion ?? '';
                const estado = estadoDeFila(f);
                const falloAqui = resultados?.find((x) => x.alumnoId === f.alumnoId && !x.ok);
                const notaMal =
                  nota.trim() !== '' &&
                  (!Number.isFinite(Number(nota.trim().replace(',', '.'))) ||
                    Number(nota.trim().replace(',', '.')) < CALIFICACION_MINIMA ||
                    Number(nota.trim().replace(',', '.')) > CALIFICACION_MAXIMA);

                return (
                  <Box component="li" key={f.alumnoId}>
                    {i > 0 && <Divider />}
                    <Stack spacing={1} sx={{ py: 1.5 }}>
                      <Stack direction="row" spacing={1.5} sx={{ minWidth: 0 }}>
                        <Iniciales nombre={f.nombre} tamano={32} sx={{ mt: 0.25 }} />
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          {/* Aquí se tiene el `alumnoId` en la mano y no
                              llevaba a ninguna parte. «Entregó tarde otra vez»
                              es media pregunta: la otra mitad —cómo va en el
                              resto, si está viniendo— vive en el expediente, y
                              hasta ahora había que ir a buscarlo al padrón por
                              su nombre.

                              `puedeVerExpediente`, no `puedeVerAlumnos`: el
                              expediente admite TUTOR y deja fuera a OPERADOR,
                              y son dos listas distintas. */}
                          {permisos.puedeVerExpediente ? (
                            <Typography
                              component={Link}
                              href={`/alumnos/${f.alumnoId}`}
                              variant="body2"
                              title={`Abrir el expediente de ${f.nombre}`}
                              sx={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                fontWeight: 700,
                                color: 'var(--ae-enlace)',
                                textDecoration: 'none',
                                '&:hover': { textDecoration: 'underline' },
                                // Al tacto, el nombre se toca para abrir el expediente: 44 px de alto.
                                '@media (pointer: coarse)': { minHeight: 44 },
                              }}
                            >
                              {f.nombre}
                            </Typography>
                          ) : (
                            <Typography variant="body2" sx={{ fontWeight: 700 }}>
                              {f.nombre}
                            </Typography>
                          )}
                          <Stack
                            direction="row"
                            spacing={0.75}
                            alignItems="center"
                            sx={{ flexWrap: 'wrap', gap: 0.5 }}
                          >
                            <Chip
                              size="small"
                              variant="outlined"
                              color={estado.color}
                              label={estado.texto}
                            />
                            {!f.enElGrupo && (
                              <Chip
                                size="small"
                                variant="outlined"
                                label="Ya no está en el grupo"
                              />
                            )}
                            {f.enviadaEn && (
                              <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                                {fechaYHora(f.enviadaEn)}
                              </Typography>
                            )}
                          </Stack>
                        </Box>
                      </Stack>

                      <Stack
                        direction={{ xs: 'column', sm: 'row' }}
                        spacing={1}
                        useFlexGap
                        alignItems={{ sm: 'center' }}
                        sx={{ pl: { sm: 5.5 }, flexWrap: 'wrap' }}
                      >
                        {/* Lo que llegó por la plataforma se califica en el intento: el
                            servidor rechaza la nota del resumen (auditoría 02-12). */}
                        {f.conIntentos ? (
                          <Typography
                            variant="body2"
                            className="ae-cifras"
                            sx={{
                              width: { sm: 150 },
                              color: f.devuelta ? 'var(--ae-aviso)' : undefined,
                            }}
                          >
                            {f.devuelta
                              ? 'Devuelta: espera la corrección'
                              : f.calificacion !== null
                                ? `Calificación: ${f.calificacion}`
                                : 'Por calificar'}
                          </Typography>
                        ) : (
                        <TextField
                          size="small"
                          label="Calificación"
                          type="number"
                          value={nota}
                          disabled={guardando}
                          onChange={(e) => escribir(f.alumnoId, 'calificacion', e.target.value)}
                          onKeyDown={(e) => alTeclearNota(e, i)}
                          inputProps={{
                            'data-nota-fila': i,
                            enterKeyHint: 'next',
                            min: CALIFICACION_MINIMA,
                            max: CALIFICACION_MAXIMA,
                            'aria-label': `Calificación de ${f.nombre}`,
                          }}
                          error={notaMal}
                          helperText={
                            notaMal
                              ? `De ${CALIFICACION_MINIMA} a ${CALIFICACION_MAXIMA}`
                              : sinPublicar
                                ? 'En borrador: aún no la ve'
                                : `Sobre ${CALIFICACION_MAXIMA}`
                          }
                          // Sin encogerse: en la tablet la fila lo apretaba a 94 px y «Calificación» salía cortada.
                          sx={{ width: { xs: '100%', sm: 150 }, flexShrink: 0 }}
                        />
                        )}
                        {f.entrego && (
                          <Button
                            size="small"
                            variant={f.conIntentos && !f.devuelta && f.calificacion === null ? 'outlined' : 'text'}
                            startIcon={<FolderOpenOutlinedIcon />}
                            onClick={() => setRevisando({ id: f.alumnoId, nombre: f.nombre })}
                            sx={{ alignSelf: { xs: 'stretch', sm: 'center' }, justifyContent: { xs: 'flex-start', sm: 'center' } }}
                            aria-label={`Abrir la entrega de ${f.nombre}`}
                          >
                            Abrir la entrega
                          </Button>
                        )}
                        <Button
                          size="small"
                          variant="text"
                          startIcon={<LockIcon />}
                          onClick={() => setPrivado({ id: f.alumnoId, nombre: f.nombre })}
                          sx={{ alignSelf: { xs: 'stretch', sm: 'center' }, justifyContent: { xs: 'flex-start', sm: 'center' } }}
                          aria-label={`Mensaje privado con ${f.nombre}`}
                        >
                          Mensaje privado
                        </Button>
                        {!f.conIntentos && (
                        <Button
                          size="small"
                          variant="text"
                          startIcon={<EditNoteIcon />}
                          onClick={() =>
                            setAbiertas((s) => ({ ...s, [f.alumnoId]: !s[f.alumnoId] }))
                          }
                          sx={{ alignSelf: { xs: 'stretch', sm: 'center' }, justifyContent: { xs: 'flex-start', sm: 'center' } }}
                        >
                          {abiertas[f.alumnoId]
                            ? 'Ocultar la nota escrita'
                            : texto
                              ? 'Ver la nota escrita'
                              : 'Escribirle algo'}
                        </Button>
                        )}
                        {!f.entrego && f.enElGrupo && (
                          <Button
                            size="small"
                            variant="text"
                            startIcon={<AssignmentTurnedInOutlinedIcon />}
                            disabled={guardando || registrando !== null}
                            onClick={() => void registrarEntrega(f.alumnoId, f.nombre)}
                            sx={{ alignSelf: { xs: 'stretch', sm: 'center' }, justifyContent: { xs: 'flex-start', sm: 'center' } }}
                            aria-label={`Registrar que ${f.nombre} entregó en papel`}
                          >
                            {registrando === f.alumnoId ? 'Registrando…' : 'Entregó en papel'}
                          </Button>
                        )}
                      </Stack>

                      <Collapse in={Boolean(abiertas[f.alumnoId]) || Boolean(falloAqui)}>
                        <Box sx={{ pl: { sm: 5.5 } }}>
                          <TextField
                            size="small"
                            fullWidth
                            multiline
                            minRows={2}
                            label={`Para ${f.nombre.split(/\s+/)[0]}`}
                            value={texto}
                            disabled={guardando}
                            onChange={(e) => escribir(f.alumnoId, 'observacion', e.target.value)}
                            InputProps={{
                              startAdornment: (
                                <LockIcon
                                  fontSize="small"
                                  aria-hidden
                                  sx={{ mr: 1, mt: 0.25, color: 'var(--ae-texto-tenue)' }}
                                />
                              ),
                            }}
                            helperText="Esto solo lo leen el alumno y su familia. Lo que sea para todo el grupo va en la conversación de la tarea."
                          />
                        </Box>
                      </Collapse>

                      <Box sx={{ pl: { sm: 5.5 } }}>
                        {falloAqui ? (
                          <Typography variant="caption" sx={{ color: 'var(--ae-peligro)' }}>
                            No se guardó: {falloAqui.error}
                          </Typography>
                        ) : f.calificadaEn ? (
                          <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                            Revisada el {fechaYHora(f.calificadaEn)}
                            {f.calificadaPor?.nombre ? ` por ${f.calificadaPor.nombre}` : ''}
                          </Typography>
                        ) : f.entrego ? (
                          <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                            Todavía sin revisar
                          </Typography>
                        ) : null}
                      </Box>
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
          )}

          {/* ── Guardar ───────────────────────────────────────────────────── */}
          <Divider />
              {fueraDeEscala.length > 0 && (
                <Alert severity="warning">
                  Hay {fueraDeEscala.length}{' '}
                  {fueraDeEscala.length === 1 ? 'calificación' : 'calificaciones'} fuera de la
                  escala del colegio, que va de {CALIFICACION_MINIMA} a {CALIFICACION_MAXIMA}.
                  Corrígelas y vuelve a intentarlo.
                </Alert>
              )}
              {nuevasEntregas > 0 && (
                <Alert severity="info">
                  {nuevasEntregas === 1
                    ? 'Uno de los alumnos que estás calificando no figuraba como que había entregado. Al guardar, la entrega queda registrada a tu nombre.'
                    : `${nuevasEntregas} de los alumnos que estás calificando no figuraban como que habían entregado. Al guardar, sus entregas quedan registradas a tu nombre.`}
                </Alert>
              )}
              {guardando && (
                <Box>
                  <LinearProgress
                    variant="determinate"
                    value={avance.total ? (avance.hechas / avance.total) * 100 : 0}
                  />
                  <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                    Guardando {avance.hechas} de {avance.total}…
                  </Typography>
                </Box>
              )}
              {resultados && (
                <Alert severity={fallidos.length === 0 ? 'success' : 'warning'}>
                  <AlertTitle>
                    {fallidos.length === 0
                      ? `Se guardaron ${resultados.length} ${resultados.length === 1 ? 'calificación' : 'calificaciones'}`
                      : `Se guardaron ${resultados.length - fallidos.length} de ${resultados.length}`}
                  </AlertTitle>
                  {fallidos.length > 0 && (
                    <>
                      Estas no entraron y siguen escritas para que puedas reintentarlas:
                      <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.5 }}>
                        {fallidos.map((x) => (
                          <li key={x.alumnoId}>
                            <Typography variant="body2" component="span">
                              {nombreDe(x.alumnoId)} — {x.error}
                            </Typography>
                          </li>
                        ))}
                      </Box>
                    </>
                  )}
                </Alert>
              )}
              <Stack
                direction="row"
                spacing={1}
                alignItems="center"
                justifyContent="flex-end"
                sx={{ flexWrap: 'wrap', gap: 1 }}
              >
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                  {cambios.length === 0
                    ? 'Nada por guardar todavía.'
                    : `${cambios.length} ${cambios.length === 1 ? 'alumno' : 'alumnos'} por guardar.`}
                </Typography>
                <Button
                  variant="contained"
                  onClick={() => void guardar()}
                  disabled={guardando || cambios.length === 0 || fueraDeEscala.length > 0}
                >
                  {guardando ? 'Guardando…' : 'Guardar calificaciones'}
                </Button>
              </Stack>
        </Stack>
        {privado && (
          <Dialog open onClose={() => setPrivado(null)} fullWidth maxWidth="sm">
            <DialogTitle>Mensajes privados con {privado.nombre}</DialogTitle>
            <DialogContent dividers>
              <HiloPrivado tenantId={tenantId} tareaId={tareaId} alumnoId={privado.id} conQuien={`tú, ${privado.nombre.split(' ')[0]} y su familia`} />
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setPrivado(null)}>Cerrar</Button>
            </DialogActions>
          </Dialog>
        )}
        {revisando && datos && (
          <DialogoIntentos
            tenantId={tenantId}
            tareaId={tareaId}
            alumno={revisando}
            rubrica={datos.rubrica}
            onCerrar={(cambio) => {
              setRevisando(null);
              if (cambio) {
                void cargar();
                alGuardar?.();
              }
            }}
          />
        )}
      </CardContent>
    </Card>
  );
}
