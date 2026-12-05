'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  Typography,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import SchoolIcon from '@mui/icons-material/SchoolOutlined';
import { MENSAJE_PERIODOS_SON_DE_TODO_EL_PLANTEL, puedeCambiarPeriodosDelCiclo } from '@escuela/dominio';

import {
  asignacionDeDocentes,
  boletasEscolares,
  catalogoDeMaterias,
  censoDeAsignaciones,
  listarCursosDelPlantel,
  periodosDelCiclo,
  type CatalogoDeMaterias,
  type CursoConSusDocentes,
  type CursoDeLaPuestaEnMarcha,
  type PeriodosDelCiclo,
  type VistaPreviaDeDocentes,
} from '../../lib/api';
import {
  Cargando,
  EstadoError,
  Pagina,
  usePermisos,
  useAviso,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import { Migrador, CifraDePrevia } from './_piezas/migrador';
import { PanelDocentes } from './_piezas/panel-docentes';
import { PanelMaterias } from './_piezas/panel-materias';
import { PanelPeriodos } from './_piezas/panel-periodos';
import {
  medirEspinazo,
  portadaDelEspinazo,
  type Cimiento,
  type EstadoCimiento,
} from './_piezas/diagnostico';

/* ══════════════════════════════════════════════════════════════════════════
   LA PUESTA EN MARCHA DEL COLEGIO

   Esta pantalla existe por un defecto concreto, y conviene que quede escrito
   porque es de los que no se ven hasta que alguien los mide.

   `DocenteCurso` es, desde S3-ACADEMICO, la autoridad sobre quién da un curso:
   `alcanceDe()` en `aula.controller.ts` resuelve lo que ve un maestro leyendo
   esa tabla, y **no hay respaldo al campo viejo**. En una base sembrada la
   tabla salía con CERO filas —ningún seed la poblaba— y el servidor le
   contestaba `{grupoIds: [], cursoIds: []}` a los siete maestros del plantel:
   cero grupos, cero alumnos, cero calificaciones que capturar. El aula
   apagada, y sin un solo error en ninguna consola.

   Lo mismo con `Materia` y `PeriodoEvaluacion`, cada uno con su migrador
   —simulacro, aplicar y deshacer— construido desde hacía meses y **sin un solo
   botón en ninguna parte**. Veinticinco endpoints sin puerta.

   Así que esto no es un CRUD de catálogos. Es la pantalla que le dice a un
   director qué le falta a su colegio para funcionar, en cifras y en
   consecuencias, y se lo arregla dejándole mirar antes de pulsar.
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * El color de cada estado.
 *
 * `desconocido` va en gris (`default`) y no en rojo a propósito: «no se pudo
 * consultar» no es «no hay». Pintarlo de rojo le diría a un director que su
 * colegio está sin montar cuando lo que se cayó fue la red.
 */
const TONO: Record<EstadoCimiento, 'success' | 'warning' | 'error' | 'default'> = {
  listo: 'success',
  parcial: 'warning',
  pendiente: 'error',
  bloqueado: 'warning',
  desconocido: 'default',
};

const ETIQUETA: Record<EstadoCimiento, string> = {
  listo: 'En pie',
  parcial: 'A medias',
  pendiente: 'Sin empezar',
  bloqueado: 'Falta algo antes',
  desconocido: 'No se pudo consultar',
};

/**
 * Lo que se pudo traer, distinguiendo «no se pudo» de «está vacío».
 *
 * Es el mismo patrón que usa el panel con `Traido<T>`, y por el mismo motivo:
 * un catálogo que no cargó no puede pintarse como un catálogo vacío. La
 * diferencia entre las dos cosas es la diferencia entre «móntalo» y «vuelve a
 * intentarlo», y el diagnóstico ya la sabe leer —por eso sus campos son
 * `T | null` y tiene un estado `desconocido`—.
 */
async function traer<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch {
    return null;
  }
}

export default function AcademicoPage() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const tenantId = yo?.tenantId;

  const puedeGestionar = permisos.rol === 'ADMIN' || permisos.rol === 'DIRECTOR';
  // Un periodo no tiene nivel: cambiarlo mueve las boletas de todos. Una dirección con nivel o carrera lo consulta
  // y la API le niega cada escritura (decisión a, 05-12-2026): sin botones que luego contesten 403.
  const puedeCambiarPeriodos = puedeCambiarPeriodosDelCiclo(permisos.rol, yo?.direccionAlcance);

  const [catalogo, setCatalogo] = React.useState<CatalogoDeMaterias | null>(null);
  const [cursos, setCursos] = React.useState<CursoDeLaPuestaEnMarcha[] | null>(null);
  const [ciclos, setCiclos] = React.useState<Array<{ id: string; nombre: string; vigente: boolean }>>([]);
  const [cicloId, setCicloId] = React.useState<string | null>(null);
  const [periodos, setPeriodos] = React.useState<PeriodosDelCiclo | null>(null);
  const [previaDocentes, setPreviaDocentes] = React.useState<VistaPreviaDeDocentes | null>(null);
  const [censo, setCenso] = React.useState<readonly CursoConSusDocentes[] | null>(null);
  const [censando, setCensando] = React.useState<{ hechos: number; total: number } | null>(null);

  const [cargando, setCargando] = React.useState(true);
  const [error, setError] = React.useState<unknown>(null);

  /**
   * La carga base. Cinco peticiones, ni una por curso.
   *
   * El censo exacto —quién da cada curso— NO entra aquí: es una petición por
   * curso y con 39 cursos son 39, contra un techo de 120 por minuto. Se pide
   * aparte y a mano; mientras tanto el diagnóstico trabaja con la vista previa
   * de la migración, que es una sola consulta y alcanza para saber si hay que
   * montar algo o no.
   */
  const cargar = React.useCallback(
    async (ciclo?: string | null) => {
      if (!tenantId) return;
      setCargando(true);
      setError(null);
      try {
        const [cat, cur, cic, prev] = await Promise.all([
          traer(catalogoDeMaterias.listar(tenantId)),
          traer(listarCursosDelPlantel(tenantId)),
          traer(boletasEscolares.ciclos(tenantId)),
          traer(asignacionDeDocentes.vistaPreviaMigracion(tenantId)),
        ]);

        setCatalogo(cat);
        setCursos(cur);
        setPreviaDocentes(prev);

        const lista = (cic ?? []).map((c) => ({
          id: c.id,
          nombre: c.nombre,
          vigente: Boolean(c.vigente),
        }));
        setCiclos(lista);

        const elegido = ciclo ?? cicloId ?? lista.find((c) => c.vigente)?.id ?? lista[0]?.id ?? null;
        setCicloId(elegido);
        setPeriodos(elegido ? await traer(periodosDelCiclo.listar(tenantId, elegido)) : null);
      } catch (e) {
        setError(e);
      } finally {
        setCargando(false);
      }
    },
    // `cicloId` se lee dentro pero no va en las dependencias a propósito: si
    // fuera, cada cambio de ciclo recrearía la función y el efecto de abajo
    // volvería a cargarlo todo. El cambio de ciclo tiene su propio camino.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tenantId],
  );

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  async function elegirCiclo(nuevo: string) {
    if (!tenantId) return;
    setCicloId(nuevo);
    setPeriodos(await traer(periodosDelCiclo.listar(tenantId, nuevo)));
  }

  /**
   * El censo exacto, a petición.
   *
   * La vista previa dice cuántos cursos tienen maestro en el campo viejo; el
   * censo dice cuántos lo tienen **donde el servidor lo lee**. No son lo mismo
   * y la diferencia es justo el defecto: puede haber 39 cursos con titular
   * anotado y cero asignaciones vivas.
   */
  async function contarDeVerdad() {
    if (!tenantId || !cursos) return;
    setCensando({ hechos: 0, total: cursos.length });
    try {
      const filas = await censoDeAsignaciones(
        tenantId,
        cursos.map((c) => c.id),
        (hechos, total) => setCensando({ hechos, total }),
      );
      setCenso(filas);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setCensando(null);
    }
  }

  /**
   * Una fila del censo recién preguntada, después de asignar o terminar.
   *
   * Se reemplaza solo esa y no se rehace el censo entero: son 39 peticiones
   * contra un techo de 120 por minuto, y aquí solo cambió un curso. El efecto
   * secundario es el que importa: el diagnóstico de arriba lee `censo`, así que
   * asignar a un maestro mueve el cimiento a la vista, sin recargar nada.
   */
  const actualizarCursoDelCenso = React.useCallback((fresca: CursoConSusDocentes) => {
    setCenso((previo) => {
      if (previo === null) return [fresca];
      return previo.some((c) => c.cursoId === fresca.cursoId)
        ? previo.map((c) => (c.cursoId === fresca.cursoId ? fresca : c))
        : [...previo, fresca];
    });
  }, []);

  const cimientos: Cimiento[] = React.useMemo(
    () =>
      medirEspinazo({
        catalogo,
        cursosDelPlantel: cursos?.length ?? null,
        hayCiclo: ciclos.length > 0,
        periodos,
        previaDocentes,
        censo,
      }),
    [catalogo, cursos, ciclos.length, periodos, previaDocentes, censo],
  );
  const portada = React.useMemo(() => portadaDelEspinazo(cimientos), [cimientos]);

  const nombresDePeriodo = React.useMemo(
    () => (periodos?.periodos ?? []).map((p) => p.nombre),
    [periodos],
  );

  if (!permisos.puedeVerCatalogoMaterias) {
    return (
      <Pagina titulo="Puesta en marcha">
        <Alert severity="info">
          Esta pantalla es de dirección y administración. Si necesitas dar de alta una materia o un
          periodo, pídeselo a quien administra el colegio.
        </Alert>
      </Pagina>
    );
  }

  if (error) {
    return (
      <Pagina titulo="Puesta en marcha">
        <EstadoError error={error} onReintentar={() => void cargar()} />
      </Pagina>
    );
  }

  return (
    <Pagina
      titulo="Puesta en marcha"
      descripcion="Lo que el colegio necesita tener montado para que el aula funcione: las materias, los periodos con sus pesos y quién da cada curso."
      acciones={
        <Button
          variant="outlined"
          startIcon={<RefreshIcon />}
          onClick={() => void cargar()}
          disabled={cargando}
        >
          Volver a medir
        </Button>
      }
    >
      {cargando && !catalogo && !cursos ? (
        <Cargando />
      ) : (
        <Stack spacing={3}>
          <PortadaDelDiagnostico
            portada={portada}
            cimientos={cimientos}
            censando={censando}
            puedeCensar={Boolean(cursos?.length) && censo === null && censando === null}
            onCensar={() => void contarDeVerdad()}
          />

          {puedeGestionar && (
            <Card component="section">
              <CardContent>
                <Stack spacing={3}>
                  <Box>
                    <Typography variant="h3" component="h2">
                      Quién da cada curso
                    </Typography>
                    <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                      Es el cimiento que enciende el aula. Sin una fila aquí, un maestro entra y no
                      ve ni sus grupos ni sus alumnos.
                    </Typography>
                  </Box>

                  <PanelDocentes
                    tenantId={tenantId!}
                    cursos={cursos}
                    censo={censo}
                    censando={censando}
                    puedeGestionar={puedeGestionar}
                    onCensar={() => void contarDeVerdad()}
                    onCursoActualizado={actualizarCursoDelCenso}
                  />

                  <Migrador<VistaPreviaDeDocentes>
                    titulo="Pasar los titulares a la tabla que el servidor lee"
                    queHace={
                      <>
                        Toma el maestro anotado en cada curso —el campo antiguo, que solo admite uno
                        y no caduca— y crea con él una asignación de <strong>titular</strong> en la
                        tabla que de verdad decide qué ve cada quien.
                      </>
                    }
                    reversible="Deshacer borra solo las asignaciones de titular que salieron de aquí. Las que hayas creado a mano, con su papel y su vigencia, no se tocan."
                    cargarPrevia={() => asignacionDeDocentes.vistaPreviaMigracion(tenantId!)}
                    pintarPrevia={(p) => (
                      <Stack spacing={0.5}>
                        <CifraDePrevia etiqueta="Cursos del plantel" valor={p.cursosTotales} />
                        <CifraDePrevia etiqueta="Con maestro anotado" valor={p.cursosConDocente} />
                        <CifraDePrevia etiqueta="Sin maestro anotado" valor={p.cursosSinDocente} />
                        <CifraDePrevia etiqueta="Ya migrados" valor={p.yaMigrados} />
                        <CifraDePrevia etiqueta="Se crearían ahora" valor={p.seCrearian} />
                        {p.docenteInexistente.length > 0 && (
                          <Alert severity="warning" sx={{ mt: 1 }}>
                            {p.docenteInexistente.length === 1
                              ? 'Un curso apunta a una cuenta que ya no existe y se va a omitir.'
                              : `${p.docenteInexistente.length} cursos apuntan a cuentas que ya no existen y se van a omitir.`}
                          </Alert>
                        )}
                      </Stack>
                    )}
                    confirmacionAplicar={(p) => ({
                      titulo: 'Crear las asignaciones',
                      descripcion:
                        p.seCrearian === 0
                          ? 'No hay nada nuevo que crear: todos los cursos con maestro anotado ya tienen su asignación.'
                          : `Se van a crear ${p.seCrearian} asignaciones de titular. A partir de ese momento esos maestros verán sus grupos y sus alumnos.`,
                      textoConfirmar: 'Crear',
                    })}
                    aplicar={async () => {
                      const r = await asignacionDeDocentes.migrar(tenantId!);
                      return r.asignacionesCreadas === 0
                        ? 'No hizo falta crear ninguna: ya estaban todas.'
                        : `${r.asignacionesCreadas} asignaciones creadas. El plantel queda con ${r.asignacionesTotales}.`;
                    }}
                    confirmacionDeshacer={{
                      titulo: 'Deshacer la migración',
                      descripcion:
                        'Se borran las asignaciones de titular que creó este migrador. Los maestros que dependan solo de ellas dejarán de ver su aula hasta que se vuelva a correr.',
                      textoConfirmar: 'Deshacer',
                      destructivo: true,
                    }}
                    deshacer={async () => {
                      const r = await asignacionDeDocentes.deshacerMigracion(tenantId!);
                      return `${r.asignacionesBorradas} borradas. Quedan ${r.asignacionesQueQuedan}.`;
                    }}
                    onCambio={() => {
                      // El censo que hubiera queda viejo en cuanto esto escribe.
                      setCenso(null);
                      return cargar();
                    }}
                  />
                </Stack>
              </CardContent>
            </Card>
          )}

          <PanelMaterias
            tenantId={tenantId!}
            catalogo={catalogo}
            cursos={cursos}
            periodos={nombresDePeriodo}
            cargando={cargando}
            puedeGestionar={puedeGestionar}
            onCambio={() => cargar()}
          />

          {puedeGestionar && !puedeCambiarPeriodos && (
            <Alert severity="info" variant="outlined">
              {MENSAJE_PERIODOS_SON_DE_TODO_EL_PLANTEL}
            </Alert>
          )}

          <PanelPeriodos
            tenantId={tenantId!}
            cicloId={cicloId}
            ciclos={ciclos}
            periodos={periodos}
            cargando={cargando}
            puedeGestionar={puedeCambiarPeriodos}
            onElegirCiclo={(id) => void elegirCiclo(id)}
            onCambio={() => cargar()}
          />
        </Stack>
      )}
    </Pagina>
  );
}

/** La frase de arriba y las tres tarjetas del diagnóstico. */
function PortadaDelDiagnostico({
  portada,
  cimientos,
  censando,
  puedeCensar,
  onCensar,
}: {
  portada: ReturnType<typeof portadaDelEspinazo>;
  cimientos: readonly Cimiento[];
  censando: { hechos: number; total: number } | null;
  puedeCensar: boolean;
  onCensar: () => void;
}) {
  const todoEnPie = portada.listos === portada.total && !portada.incompleto;

  return (
    <Card component="section">
      <CardContent>
        <Stack spacing={2}>
          <Alert severity={todoEnPie ? 'success' : portada.loGrave ? 'error' : 'warning'}>
            <AlertTitle>
              {todoEnPie
                ? 'El colegio está montado'
                : `${portada.listos} de ${portada.total} cimientos en pie`}
            </AlertTitle>
            <Typography variant="body2">{portada.frase}</Typography>
            {portada.loGrave && (
              <Typography variant="body2" sx={{ mt: 1, fontWeight: 700 }}>
                {portada.loGrave}
              </Typography>
            )}
          </Alert>

          <Box
            sx={{
              display: 'grid',
              gap: 2,
              gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' },
            }}
          >
            {cimientos.map((c) => (
              <TarjetaCimiento key={c.id} cimiento={c} />
            ))}
          </Box>

          {censando ? (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              Preguntando curso por curso… {censando.hechos} de {censando.total}.
            </Typography>
          ) : (
            puedeCensar && (
              <Box>
                <Button size="small" variant="outlined" startIcon={<SchoolIcon />} onClick={onCensar}>
                  Contar las asignaciones de verdad
                </Button>
                <Typography
                  variant="caption"
                  component="p"
                  sx={{ mt: 0.5, color: 'var(--ae-texto-tenue)' }}
                >
                  Es una consulta por curso, así que tarda un poco. Lo de arriba sale de una
                  estimación de una sola consulta; esto es el dato exacto.
                </Typography>
              </Box>
            )
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

function TarjetaCimiento({ cimiento }: { cimiento: Cimiento }) {
  return (
    <Card variant="outlined" component="article" sx={{ height: '100%' }}>
      <CardContent>
        <Stack spacing={1}>
          <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
            <Typography variant="h4" component="h2" sx={{ minWidth: 0 }}>
              {cimiento.titulo}
            </Typography>
            <Chip size="small" color={TONO[cimiento.estado]} label={ETIQUETA[cimiento.estado]} />
          </Stack>
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            {cimiento.porQue}
          </Typography>
          <Typography variant="body2" className="ae-cifras">
            {cimiento.detalle}
          </Typography>
          {cimiento.consecuencia && (
            <Typography variant="body2" sx={{ color: 'var(--ae-peligro)', fontWeight: 600 }}>
              {cimiento.consecuencia}
            </Typography>
          )}
          {cimiento.siguiente && (
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
              {cimiento.siguiente}
            </Typography>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
