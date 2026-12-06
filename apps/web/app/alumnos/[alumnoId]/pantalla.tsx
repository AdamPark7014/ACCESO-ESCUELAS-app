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
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import AssignmentIcon from '@mui/icons-material/AssignmentTurnedInOutlined';
import BadgeIcon from '@mui/icons-material/BadgeOutlined';
import EventBusyIcon from '@mui/icons-material/EventBusyOutlined';
import FaceIcon from '@mui/icons-material/FaceRetouchingNaturalOutlined';
import GradeIcon from '@mui/icons-material/WorkspacePremiumOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';
import MailIcon from '@mui/icons-material/MailOutline';
import PaymentsIcon from '@mui/icons-material/PaymentsOutlined';
import PhoneIcon from '@mui/icons-material/PhoneOutlined';
import EventNoteIcon from '@mui/icons-material/EventNoteOutlined';

import {
  Cargando,
  EstadoError,
  EstadoVacio,
  FilaKpis,
  Iniciales,
  Kpi,
  KpisEsqueleto,
  Pagina,
  Seccion,
  Tabla,
  type GridColDef,
  type TonoKpi,
  usePermisos,
  Correo,
} from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import {
  ErrorApi,
  expedienteDelAlumno,
  motivoDelBloqueoEnCristiano,
  type CargoColegiaturaDelExpediente,
  type CargoDelExpediente,
  type ConsentimientoDelExpediente,
  type ExpedienteDelAlumno,
  type MateriaDelExpediente,
  type TareaDelExpediente,
} from '../../../lib/api';
import { numero, pesos } from '../../../lib/formato';
import { fechaMedia } from '../../../lib/reloj';
import { NIVEL_LEGIBLE } from '../_piezas/padron';
import { BloqueFichaMedica, ChipAlertaMedica, useFichaMedica } from '../_piezas/bloque-ficha-medica';
import { BloqueConducta } from '../../conducta/_piezas/bloque-conducta';
import { BloquePorMateria } from '../../horario/_piezas/bloque-por-materia';
import {
  ESTADO_CARGO_LEGIBLE,
  MEDIO_LEGIBLE,
  PROPOSITO_LEGIBLE,
  QUIEN_PAGA_LEGIBLE,
  agruparTareas,
  consentimientosVigentes,
  dondeVa,
  estadoDeLaTarea,
  lecturaDeAsistencia,
  lecturaDeTareas,
  lecturaDelPromedio,
  lecturaDelSaldo,
  puertaCerrada,
  situacionDelAlumno,
  type Tono,
} from '../_piezas/expediente';

/* ══════════════════════════════════════════════════════════════════════════
   EL EXPEDIENTE DE UN ALUMNO

   ── Qué contesta ──

   Todo lo que hay que saber de un niño, en una pantalla y en una dirección
   que se puede pegar en un correo:

     1. ¿Quién es y en qué grupo va?      → el encabezado
     2. ¿Está viniendo?                   → asistencia del periodo
     3. ¿Cómo va?                         → calificaciones por materia
     4. ¿Debe algo?                       → tareas y colegiatura
     5. ¿Quién responde por él?           → su familia
     6. ¿Puede entrar con la cara?        → permisos

   ── Lo que aquí NO hay ──

   **Fotografía.** Esta plataforma no guarda la cara de ningún menor
   (ADR-0005): la plantilla vive en el equipo del fabricante del torniquete y
   aquí solo consta la autorización. El círculo de iniciales, con su color
   derivado del nombre, es todo lo que hay y basta para reconocer a alguien en
   una lista.

   Tampoco la CURP ni el identificador del torniquete: el servidor no los
   manda, y esta pantalla no los pediría.

   ── Una respuesta, no ocho ──

   `GET /alumnos/:id/expediente`. Antes esto habrían sido cinco peticiones
   —calificaciones, boletas, consentimiento, promedios, cargos— cada una con
   su recorte de rol y su forma de fallar a medias.

   ── Lo que cada rol ve ──

   Dirección y administración, todo. El maestro, todo menos la colegiatura y
   las firmas de los tutores —él no las necesita para dar clase—. La familia,
   lo de sus hijos. Cuando falta un apartado, la pantalla escribe POR QUÉ
   falta: un hueco mudo se lee como una avería.
   ══════════════════════════════════════════════════════════════════════════ */

const TONO_KPI: Record<Tono, TonoKpi> = {
  neutro: 'neutro',
  exito: 'exito',
  aviso: 'aviso',
  peligro: 'peligro',
};

export function PantallaExpediente({ alumnoId }: { alumnoId: string }) {
  const yo = useUsuario();
  const tenantId = yo?.tenantId ?? null;

  const [expediente, setExpediente] = React.useState<ExpedienteDelAlumno | null>(null);
  const [cargando, setCargando] = React.useState(true);
  const [error, setError] = React.useState<unknown>(null);

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setCargando(true);
    setError(null);
    try {
      setExpediente(await expedienteDelAlumno.leer(tenantId, alumnoId));
    } catch (e) {
      setExpediente(null);
      setError(e);
    } finally {
      setCargando(false);
    }
  }, [tenantId, alumnoId]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  /* La familia vuelve a su portal; el personal, al padrón. Mandar a un tutor
     a `/alumnos` sería mandarlo a otra puerta cerrada. */
  const esTutor = yo?.rol === 'TUTOR';
  const migas = (
    <Link href={esTutor ? '/familia' : '/alumnos'} style={{ color: 'var(--ae-enlace)' }}>
      {esTutor ? 'Mi familia' : 'Alumnos'}
    </Link>
  );

  /* ── Puertas cerradas ──────────────────────────────────────────────────
   *
   * Un 403 aquí no es un fallo del sistema: es el sistema funcionando. Se
   * cuenta con la frase que le toca a cada quien, y con una salida. El
   * `EstadoError` rojo genérico queda para lo que de verdad es un fallo. */
  const cerrada = puertaCerrada(
    error instanceof ErrorApi ? error.status : undefined,
    yo?.rol,
    error instanceof ErrorApi ? error.message : undefined,
  );

  if (cerrada) {
    return (
      <Pagina titulo="Expediente" migas={migas}>
        <EstadoVacio
          icono={<LockIcon />}
          titulo={cerrada.titulo}
          descripcion={cerrada.descripcion}
          accion={
            cerrada.volverA ? (
              <Button component={Link} href={cerrada.volverA} variant="contained">
                {cerrada.volverA === '/familia' ? 'Volver a Mi familia' : 'Volver al padrón'}
              </Button>
            ) : undefined
          }
        />
      </Pagina>
    );
  }

  if (cargando || (!expediente && !error)) {
    return (
      <Pagina titulo="Expediente" migas={migas}>
        <FilaKpis>
          <KpisEsqueleto n={4} />
        </FilaKpis>
        <Cargando etiqueta="Cargando el expediente del alumno…" alto={320} />
      </Pagina>
    );
  }

  if (!expediente) {
    return (
      <Pagina titulo="Expediente" migas={migas}>
        <EstadoError error={error} onReintentar={() => void cargar()} />
      </Pagina>
    );
  }

  return (
    <ExpedienteCargado expediente={expediente} migas={migas} onRecargar={() => void cargar()} />
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   El expediente ya en la mano. Separado del cargador para que los `useMemo`
   de las tablas no tengan que vivir bajo un `if (!expediente) return`.
   ══════════════════════════════════════════════════════════════════════════ */

function ExpedienteCargado({
  expediente: exp,
  migas,
  onRecargar,
}: {
  expediente: ExpedienteDelAlumno;
  migas: React.ReactNode;
  onRecargar: () => void;
}) {
  const { alumno, periodo } = exp;
  const situacion = situacionDelAlumno(alumno);
  const asistencia = lecturaDeAsistencia(exp.asistencia);
  const promedio = lecturaDelPromedio(exp.academico, periodo);
  const tareas = lecturaDeTareas(exp.tareas);
  const saldo = lecturaDelSaldo(exp.dinero);
  const grupos = React.useMemo(() => agruparTareas(exp.tareas.lista), [exp.tareas.lista]);
  const ficha = useFichaMedica(alumno.id);
  const nombrePila = alumno.nombre.split(' ')[0] ?? alumno.nombre;

  return (
    <Pagina
      titulo={alumno.nombre}
      migas={migas}
      descripcion={`${dondeVa(alumno, NIVEL_LEGIBLE[alumno.nivel])} · ciclo ${alumno.ciclo?.nombre ?? 'sin asignar'}`}
    >
      {/* ── Quién es ─────────────────────────────────────────────────── */}
      <Card>
        <CardContent>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={2}
            alignItems={{ xs: 'flex-start', sm: 'center' }}
          >
            <Iniciales nombre={alumno.nombre} tamano={64} />
            <Box sx={{ minWidth: 0 }}>
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                <Chip
                  size="small"
                  variant="outlined"
                  color={situacion.tono === 'exito' ? 'success' : 'warning'}
                  label={situacion.texto}
                />
                <Chip
                  size="small"
                  variant="outlined"
                  icon={<BadgeIcon />}
                  label={
                    alumno.credencialAlterna
                      ? 'Entra con rostro o credencial'
                      : 'Entra solo con el rostro'
                  }
                />
                <Chip size="small" variant="outlined" label={exp.familia.nombre} />
                <ChipAlertaMedica ficha={ficha} />
              </Stack>
              <Typography variant="caption" sx={{ display: 'block', mt: 1, color: 'var(--ae-texto-suave)' }}>
                En el padrón desde el {fechaMedia(alumno.inscritoEn)}. Esta plataforma no guarda
                fotografías de menores: el rostro vive en los torniquetes y aquí solo consta la
                autorización.
              </Typography>
            </Box>
          </Stack>
        </CardContent>
      </Card>

      {/* ── Los cuatro números ───────────────────────────────────────── */}
      <FilaKpis>
        <Kpi
          etiqueta="Días sin registro de entrada"
          valor={numero(asistencia.faltas)}
          tono={TONO_KPI[asistencia.tono]}
          icono={<EventBusyIcon />}
          ayuda={
            asistencia.comparacion
              ? `${asistencia.denominador} · ${asistencia.comparacion}`
              : asistencia.denominador
          }
          detalle="Días de clase sin registro de entrada al plantel (torniquete o caseta). Entrar después del cierre no cuenta aquí y los días justificados van aparte. La asistencia a clase la pasa cada maestro: está en «Asistencia por materia». El periodo es el mismo del promedio."
          href="#esta-viniendo"
          etiquetaEnlace="Ver sus entradas"
        />
        <Kpi
          etiqueta={`Promedio de ${periodo.nombre}`}
          valor={promedio.valor === null ? '—' : promedio.valor.toFixed(1)}
          tono={TONO_KPI[promedio.tono]}
          icono={<GradeIcon />}
          ayuda={promedio.ayuda}
          detalle="Sale de las calificaciones capturadas en este tramo, no de un número tecleado. Es el mismo tramo que las entradas."
          href="#como-va"
          etiquetaEnlace="Ver las calificaciones por materia"
        />
        <Kpi
          etiqueta="Tareas que se le pasaron"
          valor={numero(tareas.valor)}
          tono={TONO_KPI[tareas.tono]}
          icono={<AssignmentIcon />}
          ayuda={tareas.ayuda}
          href="#que-debe-entregar"
          etiquetaEnlace="Ver lo que debe entregar"
        />
        <Kpi
          etiqueta="Colegiatura pendiente"
          valor={saldo.centavos === null ? '—' : pesos(saldo.centavos)}
          tono={TONO_KPI[saldo.tono]}
          icono={<PaymentsIcon />}
          ayuda={saldo.centavos === null ? exp.quienPregunta.omitido.dinero ?? '' : saldo.ayuda}
          href="#su-colegiatura"
          etiquetaEnlace="Ver su colegiatura"
        />
      </FilaKpis>

      <BloqueAsistencia exp={exp} lectura={asistencia} />
      <BloquePorMateria alumnoId={alumno.id} />
      <BloqueCalificaciones exp={exp} />
      <BloqueTareas exp={exp} grupos={grupos} />
      <BloqueFamilia exp={exp} />
      {/* Junto a la familia: comparten «a quién llamar». La alerta grave ya va junto al nombre. */}
      <Box id="salud" sx={{ scrollMarginTop: 80 }}>
        <BloqueFichaMedica ficha={ficha} nombrePila={nombrePila} />
      </Box>
      <BloqueConducta alumnoId={alumno.id} nombre={alumno.nombre} grupo={alumno.grupo?.nombre ?? null} />
      <BloqueDinero exp={exp} />
      <BloquePermisos exp={exp} onRecargar={onRecargar} />
    </Pagina>
  );
}

/* ── Asistencia ─────────────────────────────────────────────────────────── */

function BloqueAsistencia({
  exp,
  lectura,
}: {
  exp: ExpedienteDelAlumno;
  lectura: ReturnType<typeof lecturaDeAsistencia>;
}) {
  const { asistencia, periodo } = exp;
  const permisos = usePermisos();
  return (
    <Seccion
      id="esta-viniendo"
      titulo="Entradas al plantel"
      descripcion={`${periodo.nombre} · del ${fechaMedia(periodo.desde)} al ${fechaMedia(periodo.hasta)}`}
      acciones={
        /* La mamá llama: «hoy no va». Desde el expediente, el justificante se
           abre con el alumno ya elegido. Solo para quien puede registrarlos. */
        permisos.puedeVerJustificantes ? (
          <Button
            size="small"
            variant="outlined"
            startIcon={<EventNoteIcon />}
            component={Link}
            href={`/justificantes?alumno=${encodeURIComponent(exp.alumno.id)}`}
          >
            Registrar justificante
          </Button>
        ) : undefined
      }
    >
      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Typography variant="body1">
              <strong>
                {asistencia.faltas === 0
                  ? asistencia.faltasJustificadas > 0
                    ? 'Todos sus días con entrada o justificados'
                    : 'Entró todos los días'
                  : `${numero(asistencia.faltas)} ${asistencia.faltas === 1 ? 'día sin registro de entrada' : 'días sin registro de entrada'}`}
              </strong>{' '}
              <Typography component="span" variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                {lectura.denominador}
                {lectura.comparacion ? ` · ${lectura.comparacion}` : ''}
              </Typography>
            </Typography>

            {lectura.matices.length > 0 && (
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                {lectura.matices.map((m) => (
                  <Chip key={m} size="small" variant="outlined" label={m} />
                ))}
              </Stack>
            )}

            {/* Nunca se descartan en silencio los días puestos a mano. */}
            {lectura.notaDeMarcajeManual && (
              <Alert severity="info">{lectura.notaDeMarcajeManual}</Alert>
            )}

            {asistencia.justificantes.length > 0 && (
              <Box>
                <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
                  Ausencias avisadas por la familia
                </Typography>
                <Stack spacing={0.5} sx={{ mt: 0.5 }}>
                  {asistencia.justificantes.map((j) => (
                    <Typography key={j.id} variant="body2">
                      {j.desde === j.hasta
                        ? fechaMedia(j.desde)
                        : `Del ${fechaMedia(j.desde)} al ${fechaMedia(j.hasta)}`}
                      {j.motivo ? (
                        <>
                          {' — '}
                          <Typography component="span" variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                            {j.motivo}
                          </Typography>
                        </>
                      ) : null}
                    </Typography>
                  ))}
                </Stack>
              </Box>
            )}
          </Stack>
        </CardContent>
      </Card>
    </Seccion>
  );
}

/* ── Calificaciones ─────────────────────────────────────────────────────── */

const VACIO_MATERIAS = {
  titulo: 'Todavía no hay calificaciones de este periodo',
  descripcion:
    'Los maestros capturan por materia desde el aula. Hasta que lo hagan, no hay promedio que enseñar.',
};

function BloqueCalificaciones({ exp }: { exp: ExpedienteDelAlumno }) {
  const { academico, periodo } = exp;

  const columnas: GridColDef<MateriaDelExpediente & { id: string }>[] = React.useMemo(
    () => [
      {
        field: 'materia',
        headerName: 'Materia',
        flex: 1.4,
        minWidth: 180,
        display: 'flex',
        renderCell: (p) => (
          <Typography variant="body2" noWrap title={p.row.materia ?? p.row.curso}>
            {p.row.materia ?? p.row.curso}
          </Typography>
        ),
      },
      {
        field: 'valor',
        headerName: 'Calificación',
        width: 130,
        display: 'flex',
        renderCell: (p) => (
          <Typography
            variant="body2"
            className="ae-cifras"
            sx={{
              fontWeight: 700,
              color: p.row.aprobatoria ? 'var(--ae-exito)' : 'var(--ae-peligro)',
            }}
          >
            {p.row.valor}
          </Typography>
        ),
      },
      {
        field: 'comentario',
        headerName: 'Lo que dijo el maestro',
        flex: 1.6,
        minWidth: 200,
        display: 'flex',
        renderCell: (p) =>
          p.row.comentario ? (
            <Typography variant="body2" noWrap title={p.row.comentario}>
              {p.row.comentario}
            </Typography>
          ) : (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
              Sin comentario
            </Typography>
          ),
      },
    ],
    [],
  );

  const filas = React.useMemo(
    () => academico.materias.map((m) => ({ ...m, id: m.cursoId })),
    [academico.materias],
  );

  return (
    <Seccion id="como-va" titulo="Cómo va" descripcion={`Por materia, en ${periodo.nombre}.`}>
      <Tabla
        filas={filas}
        columnas={columnas}
        etiqueta={`Calificaciones de ${periodo.nombre}`}
        vacio={VACIO_MATERIAS}
        porPagina={25}
      />

      {academico.porPeriodo.length > 1 && (
        <Card>
          <CardContent>
            <Typography variant="subtitle2" component="h3">
              Cómo ha ido en cada tramo del ciclo
            </Typography>
            <Stack
              direction="row"
              spacing={1}
              sx={{ mt: 1, flexWrap: 'wrap', gap: 1 }}
              divider={<Divider orientation="vertical" flexItem />}
            >
              {academico.porPeriodo.map((p) => (
                <Box key={p.periodo} sx={{ minWidth: 96 }}>
                  <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                    {p.periodo}
                  </Typography>
                  <Typography variant="h5" component="p" className="ae-cifras">
                    {p.promedio === null ? '—' : p.promedio.toFixed(1)}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                    {p.materias} {p.materias === 1 ? 'materia' : 'materias'}
                  </Typography>
                </Box>
              ))}
            </Stack>
          </CardContent>
        </Card>
      )}

      {academico.boletas.length > 0 && (
        <Card>
          <CardContent>
            <Typography variant="subtitle2" component="h3">
              Sus boletas
            </Typography>
            <Stack spacing={1} sx={{ mt: 0.5 }} divider={<Divider flexItem />}>
              {academico.boletas.map((b) => (
                <Stack
                  key={b.id}
                  direction="row"
                  spacing={1}
                  alignItems="center"
                  sx={{ flexWrap: 'wrap', gap: 1 }}
                >
                  <Typography variant="body2" sx={{ fontWeight: 600, minWidth: 96 }}>
                    {b.periodo}
                  </Typography>
                  <Typography variant="body2" className="ae-cifras">
                    {b.promedio === null ? 'sin promedio' : b.promedio.toFixed(1)}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                    {b.materias} {b.materias === 1 ? 'materia' : 'materias'}
                  </Typography>
                  {b.publicada ? (
                    <Chip
                      size="small"
                      variant="outlined"
                      color="success"
                      label={
                        b.publicadaEn
                          ? `Entregada a la familia el ${fechaMedia(b.publicadaEn)}`
                          : 'Entregada a la familia'
                      }
                    />
                  ) : (
                    <Chip size="small" variant="outlined" label="Borrador, la familia no la ve" />
                  )}
                </Stack>
              ))}
            </Stack>
          </CardContent>
        </Card>
      )}
    </Seccion>
  );
}

/* ── Tareas ─────────────────────────────────────────────────────────────── */

const VACIO_TAREAS = {
  titulo: 'No hay tareas en sus cursos',
  descripcion:
    'Cuando un maestro deje una tarea en alguno de los cursos de su grupo, aparecerá aquí con lo que entregó y lo que le falta.',
};

/** Título y materia son dos renglones: con la fila de alto fijo se encimaban con la de abajo. */
const FILAS_DE_DOS_RENGLONES = { getRowHeight: () => 'auto' as const };

function BloqueTareas({
  exp,
  grupos,
}: {
  exp: ExpedienteDelAlumno;
  grupos: ReturnType<typeof agruparTareas>;
}) {
  const columnas: GridColDef<TareaDelExpediente>[] = React.useMemo(
    () => [
      {
        field: 'titulo',
        headerName: 'Tarea',
        flex: 1.6,
        minWidth: 200,
        display: 'flex',
        renderCell: (p) => (
          <Box sx={{ minWidth: 0, py: 1 }}>
            <Typography variant="body2" noWrap title={p.row.titulo}>
              {p.row.titulo}
            </Typography>
            <Typography variant="caption" component="p" sx={{ color: 'var(--ae-texto-suave)' }}>
              {p.row.materia ?? p.row.curso}
            </Typography>
          </Box>
        ),
      },
      {
        field: 'venceEn',
        headerName: 'Se entrega',
        width: 200,
        display: 'flex',
        renderCell: (p) =>
          p.row.venceEn ? (
            <Typography variant="body2">{fechaMedia(p.row.venceEn)}</Typography>
          ) : (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
              Sin fecha
            </Typography>
          ),
      },
      {
        field: 'entregada',
        headerName: 'Cómo va',
        width: 210,
        display: 'flex',
        renderCell: (p) => (
          <Chip
            size="small"
            variant="outlined"
            color={
              p.row.vencidaSinEntregar
                ? 'error'
                : p.row.calificacion !== null
                  ? 'success'
                  : 'default'
            }
            label={estadoDeLaTarea(p.row)}
          />
        ),
      },
      {
        field: 'observacion',
        headerName: 'Lo que le respondieron',
        flex: 1.4,
        minWidth: 180,
        display: 'flex',
        renderCell: (p) =>
          p.row.observacion ? (
            <Typography variant="body2" noWrap title={p.row.observacion}>
              {p.row.observacion}
            </Typography>
          ) : (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
              —
            </Typography>
          ),
      },
    ],
    [],
  );

  const descripcion =
    exp.tareas.total === 0
      ? 'Sus cursos todavía no tienen tareas.'
      : `${grupos.atrasadas.length} se le ${grupos.atrasadas.length === 1 ? 'pasó' : 'pasaron'} · ${grupos.porEntregar.length} por entregar · ${grupos.entregadas.length} ${grupos.entregadas.length === 1 ? 'entregada' : 'entregadas'}` +
        (exp.tareas.listadas < exp.tareas.total
          ? ` · se enseñan las ${exp.tareas.listadas} más recientes de ${exp.tareas.total}`
          : '');

  return (
    <Seccion id="que-debe-entregar" titulo="Qué debe entregar" descripcion={descripcion}>
      <Tabla
        filas={exp.tareas.lista}
        columnas={columnas}
        etiqueta="Tareas del alumno"
        // Si no cabe en la tarjeta (tableta), lo primero que se esconde es lo que le respondieron.
        secundarias={['observacion', 'venceEn']}
        vacio={VACIO_TAREAS}
        porPagina={10}
        extra={FILAS_DE_DOS_RENGLONES}
      />
    </Seccion>
  );
}

/* ── Familia ────────────────────────────────────────────────────────────── */

function BloqueFamilia({ exp }: { exp: ExpedienteDelAlumno }) {
  const { familia, alumno } = exp;
  const nombrePila = alumno.nombre.split(' ')[0] ?? alumno.nombre;

  return (
    <Seccion titulo={`Quién responde por ${nombrePila}`} descripcion={familia.nombre}>
      {familia.tutores.length === 0 && !familia.sinTutor ? (
        <Alert severity="info">
          Es mayor de edad (universidad): decide él mismo quién más ve sus datos y no necesita tutor.
        </Alert>
      ) : familia.sinTutor ? (
        <Alert severity="error">
          <AlertTitle>Nadie responde por este alumno</AlertTitle>
          No tiene ningún adulto vinculado: no hay a quién avisar si pasa algo, nadie puede
          autorizar el uso de su rostro y su colegiatura no tiene destinatario. Se resuelve en
          Familias, vinculando un tutor de {familia.nombre}.
        </Alert>
      ) : (
        <Card>
          <CardContent>
            <Stack spacing={1.5} divider={<Divider flexItem />}>
              {familia.tutores.map((t) => (
                <Box key={t.id}>
                  <Stack
                    direction="row"
                    spacing={1}
                    alignItems="center"
                    sx={{ flexWrap: 'wrap', gap: 0.5 }}
                  >
                    <Iniciales nombre={t.nombre} tamano={32} />
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {t.nombre}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                      {t.parentesco}
                    </Typography>
                    {t.puedeConsentir ? (
                      <Chip
                        size="small"
                        variant="outlined"
                        color="success"
                        label="Puede autorizar por él"
                      />
                    ) : (
                      <Chip size="small" variant="outlined" label="No puede autorizar" />
                    )}
                  </Stack>
                  {/* Objetivos de 44 px: en un teléfono esto se toca para
                      llamar, y una madre no acierta a un enlace de 12 px. */}
                  <Stack
                    direction="row"
                    spacing={1}
                    sx={{ mt: 0.5, flexWrap: 'wrap', gap: 1, pl: { xs: 0, sm: 5 } }}
                  >
                    {t.email && (
                      <Button
                        size="small"
                        startIcon={<MailIcon />}
                        href={`mailto:${t.email}`}
                        // Un correo largo no cabe en 290 px de teléfono: se parte en vez de salirse.
                        sx={{ minHeight: 44, justifyContent: 'flex-start', maxWidth: '100%', textAlign: 'left' }}
                      >
                        <span>
                          <Correo correo={t.email} />
                        </span>
                      </Button>
                    )}
                    {t.telefono && (
                      <Button
                        size="small"
                        startIcon={<PhoneIcon />}
                        href={`tel:${t.telefono}`}
                        sx={{ minHeight: 44 }}
                      >
                        {t.telefono}
                      </Button>
                    )}
                  </Stack>
                </Box>
              ))}
            </Stack>

            {familia.sinQuienAutorice && (
              <Alert severity="warning" sx={{ mt: 2 }}>
                Ninguno de sus adultos tiene facultad para autorizar el uso de su rostro. Debe
                firmarlo quien ejerza la patria potestad o la tutela legal; mientras tanto, este
                alumno solo puede entrar con credencial.
              </Alert>
            )}
          </CardContent>
        </Card>
      )}
    </Seccion>
  );
}

/* ── Colegiatura ────────────────────────────────────────────────────────── */

const VACIO_CARGOS = {
  titulo: 'No tiene ninguna cuota emitida',
  descripcion:
    'Las cuotas se emiten por ciclo desde Cobranza. Hasta que se emitan, este alumno no debe nada.',
};

const VACIO_COLEGIATURAS = {
  titulo: 'Sin colegiaturas emitidas',
  descripcion: 'Se generan en Colegiaturas, por concepto y periodo. Cuando existan, aquí se ve cuáles están pagadas y cuáles vencidas.',
};

const ESTADO_COLEGIATURA: Record<CargoColegiaturaDelExpediente['estado'], { texto: string; color: 'success' | 'error' | 'warning' | 'info' }> = {
  PAGADO: { texto: 'Pagada', color: 'success' },
  VENCIDO: { texto: 'Vencida', color: 'error' },
  PENDIENTE: { texto: 'Por vencer', color: 'warning' },
  CONDONADO: { texto: 'Condonada', color: 'info' },
};

const columnasColegiatura: GridColDef<CargoColegiaturaDelExpediente>[] = [
  { field: 'descripcion', headerName: 'Concepto', flex: 1, minWidth: 200 },
  {
    field: 'venceEn',
    headerName: 'Vence',
    // «10 de septiembre de 2026» a 14 px mide ~170 px: con 150 la fecha salía cortada («…de 20»).
    width: 200,
    display: 'flex',
    renderCell: (p) => <Typography variant="body2">{fechaMedia(p.row.venceEn)}</Typography>,
  },
  {
    field: 'montoCentavos',
    headerName: 'Importe',
    width: 130,
    display: 'flex',
    renderCell: (p) => (
      <Typography variant="body2" className="ae-cifras">
        {pesos(p.row.montoCentavos)}
      </Typography>
    ),
  },
  {
    field: 'estado',
    headerName: 'Cómo está',
    width: 150,
    display: 'flex',
    renderCell: (p) => (
      <Chip size="small" variant="outlined" color={ESTADO_COLEGIATURA[p.row.estado].color} label={ESTADO_COLEGIATURA[p.row.estado].texto} />
    ),
  },
];

function BloqueDinero({ exp }: { exp: ExpedienteDelAlumno }) {
  const columnas: GridColDef<CargoDelExpediente>[] = React.useMemo(
    () => [
      { field: 'ciclo', headerName: 'Ciclo', width: 130 },
      {
        field: 'montoCentavos',
        headerName: 'Importe',
        width: 130,
        display: 'flex',
        renderCell: (p) => (
          <Typography variant="body2" className="ae-cifras">
            {pesos(p.row.montoCentavos)}
          </Typography>
        ),
      },
      {
        field: 'estado',
        headerName: 'Cómo está',
        width: 160,
        display: 'flex',
        renderCell: (p) => (
          <Chip
            size="small"
            variant="outlined"
            color={
              p.row.estado === 'PAGADO'
                ? 'success'
                : p.row.estado === 'VENCIDO'
                  ? 'error'
                  : p.row.estado === 'CONDONADO'
                    ? 'info'
                    : 'warning'
            }
            label={ESTADO_CARGO_LEGIBLE[p.row.estado]}
          />
        ),
      },
      {
        field: 'quienPaga',
        headerName: 'Quién la paga',
        width: 170,
        display: 'flex',
        renderCell: (p) => (
          <Typography variant="body2">{QUIEN_PAGA_LEGIBLE[p.row.quienPaga]}</Typography>
        ),
      },
      {
        field: 'motivoCondonacion',
        headerName: 'Nota',
        flex: 1,
        minWidth: 180,
        display: 'flex',
        renderCell: (p) => {
          // Un pago simulado es un hecho contable: $300 que nadie pagó. No se
          // esconde detrás de la etiqueta «Pagada».
          const nota = p.row.pagoSimulado
            ? 'Se dio por pagada sin que entrara dinero'
            : p.row.motivoCondonacion;
          return nota ? (
            <Typography variant="body2" noWrap title={nota}>
              {nota}
            </Typography>
          ) : (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
              —
            </Typography>
          );
        },
      },
    ],
    [],
  );

  if (exp.dinero === null) {
    return (
      <Seccion id="su-colegiatura" titulo="Su colegiatura">
        <EstadoVacio
          icono={<PaymentsIcon />}
          titulo="Este apartado no es de tu cuenta"
          descripcion={
            exp.quienPregunta.omitido.dinero ??
            'La colegiatura la lleva administración; no hace falta para dar clase.'
          }
        />
      </Seccion>
    );
  }

  // «Su colegiatura» son las colegiaturas que cobra el colegio; la cuota anual de la plataforma va
  // aparte, abajo. Antes la sección leía solo la cuota (auditoría 04-12-2026).
  const col = exp.dinero.colegiaturas;
  return (
    <Seccion
      id="su-colegiatura"
      titulo="Su colegiatura"
      descripcion={
        col.cargos.length === 0
          ? 'Sin colegiaturas emitidas.'
          : col.vencidoCentavos === 0
            ? `Al corriente${col.porVencerCentavos > 0 ? ` · ${pesos(col.porVencerCentavos)} por vencer` : ''}.`
            : `Debe ${pesos(col.vencidoCentavos)} vencidos (${col.vencidos} ${col.vencidos === 1 ? 'colegiatura' : 'colegiaturas'}), sin recargos.`
      }
    >
      <Tabla
        filas={col.cargos}
        columnas={columnasColegiatura}
        etiqueta="Colegiaturas del alumno"
        vacio={VACIO_COLEGIATURAS}
        porPagina={10}
      />
      {exp.dinero.cargos.length > 0 && (
        <>
          <Typography variant="subtitle2" component="h3" sx={{ mt: 1 }}>
            Cuota anual de la plataforma
          </Typography>
          <Tabla
            filas={exp.dinero.cargos}
            columnas={columnas}
            etiqueta="Cuota de la plataforma"
            vacio={VACIO_CARGOS}
            porPagina={5}
          />
        </>
      )}
    </Seccion>
  );
}

/* ── Permisos y rostro ──────────────────────────────────────────────────── */

function BloquePermisos({
  exp,
  onRecargar,
}: {
  exp: ExpedienteDelAlumno;
  onRecargar: () => void;
}) {
  if (exp.privacidad === null) {
    return (
      <Seccion titulo="Sus permisos">
        <EstadoVacio
          icono={<LockIcon />}
          titulo="Este apartado no es de tu cuenta"
          descripcion={
            exp.quienPregunta.omitido.privacidad ??
            'Las firmas de los tutores las revisan dirección y control escolar.'
          }
        />
      </Seccion>
    );
  }

  const { veredictoFacial, consentimientos, soloLosTuyos } = exp.privacidad;
  const bloqueo = veredictoFacial.permitido
    ? null
    : motivoDelBloqueoEnCristiano(veredictoFacial.motivo);
  const vigentes = consentimientosVigentes(consentimientos);

  return (
    <Seccion
      titulo="Sus permisos"
      descripcion={
        soloLosTuyos
          ? 'Aquí solo constan las autorizaciones que firmaste tú. Si el otro tutor firmó alguna, no aparece en esta lista.'
          : 'Lo que los tutores han autorizado, y qué versión del aviso de privacidad firmaron.'
      }
      acciones={
        <Button size="small" onClick={onRecargar}>
          Volver a comprobar
        </Button>
      }
    >
      {veredictoFacial.permitido ? (
        <Alert severity="success" icon={<FaceIcon />}>
          <AlertTitle>Puede entrar con la cara</AlertTitle>
          La autorización está firmada, vigente y la dio quien tiene facultad para darla.
        </Alert>
      ) : (
        <Alert severity="warning" icon={<FaceIcon />}>
          <AlertTitle>{bloqueo?.titulo ?? 'Todavía no puede entrar con la cara'}</AlertTitle>
          {bloqueo?.queHacer}
          {exp.alumno.credencialAlterna
            ? ' Mientras tanto entra con su credencial.'
            : ' Mientras tanto hay que darle una credencial para que pueda entrar.'}
        </Alert>
      )}

      <Card>
        <CardContent>
          {consentimientos.length === 0 ? (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              {soloLosTuyos
                ? 'Todavía no has autorizado nada. Se hace desde Mi familia, en Permisos.'
                : 'Ningún tutor ha firmado todavía ninguna autorización para este alumno.'}
            </Typography>
          ) : (
            <Stack spacing={1.25} divider={<Divider flexItem />}>
              {consentimientos.map((c) => (
                <FilaDeConsentimiento key={c.id} c={c} />
              ))}
            </Stack>
          )}
          {consentimientos.length > 0 && (
            <Typography
              variant="caption"
              sx={{ display: 'block', mt: 1.5, color: 'var(--ae-texto-suave)' }}
            >
              {vigentes.length} de {consentimientos.length}{' '}
              {consentimientos.length === 1 ? 'autorización sigue viva' : 'autorizaciones siguen vivas'}.
              Una autorización retirada deja de valer desde el día en que se retiró; el registro se
              conserva porque hay que poder demostrar qué se autorizó y cuándo.
            </Typography>
          )}
        </CardContent>
      </Card>
    </Seccion>
  );
}

function FilaDeConsentimiento({ c }: { c: ConsentimientoDelExpediente }) {
  const vivo = c.estado === 'OTORGADO';
  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 0.5 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {PROPOSITO_LEGIBLE[c.proposito] ?? c.proposito}
        </Typography>
        <Chip
          size="small"
          variant="outlined"
          color={vivo ? 'success' : 'default'}
          label={vivo ? 'Autorizado' : 'Retirado'}
        />
      </Stack>
      <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
        {vivo
          ? `Lo autorizó ${c.tutor.nombre} el ${fechaMedia(c.otorgadoEn)} ${MEDIO_LEGIBLE[c.medio] ?? ''}`
          : `Lo autorizó ${c.tutor.nombre} el ${fechaMedia(c.otorgadoEn)} y lo retiró el ${
              c.revocadoEn ? fechaMedia(c.revocadoEn) : 'después'
            }`}
        {' · aviso de privacidad '}
        {c.avisoVersion}
      </Typography>
    </Box>
  );
}
