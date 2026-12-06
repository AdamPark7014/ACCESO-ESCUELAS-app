'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import Link from 'next/link';
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import EventBusyOutlinedIcon from '@mui/icons-material/EventBusyOutlined';
import type {
  CargoConAlumno,
  ConsentimientoDelPortal,
  CursoConTareas,
  HijoPortalFamilia,
  MarcajeAsistencia,
  Notificacion,
} from '@escuela/dominio';
import { boletasEscolares, calendarioEscolar, colegiaturas, portalDelHijo, portalFamilia } from '../../lib/api';
import type { AcumuladoDelHijo, DiaSinClases } from '../../lib/api';
import {
  EstadoError,
  EstadoVacio,
  Pagina,
  Seccion,
  usePermisos,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import { TarjetaHijo, TarjetaHijoEsqueleto } from './_piezas/tarjeta-hijo';
import {
  ALTO_AVISOS,
  ALTO_ENTREGAS_POR_HIJO,
  ALTO_NOTAS_POR_HIJO,
  ALTO_PAGOS,
  ALTO_PERMISOS_POR_HIJO,
  EsqueletoDeSeccion,
  porHijos,
} from './_piezas/esqueletos';
import { Consentimientos, IDS_PROPOSITOS } from './_piezas/consentimientos';
import { estadoDelDia, marcajesPorAlumno } from './_piezas/dia-escolar';
import { tareasPorHijo, tareasProximas } from './_piezas/tareas';
import { pendientesDeLaFamilia } from './_piezas/pendientes';
import { ResumenPendientes } from './_piezas/resumen-pendientes';
import { EntregasPorHijo } from './_piezas/entregas-por-hijo';
import { materiasDelTramo, promedioDelTramo, type MateriaDelHijo } from './_piezas/academico';
import { ordenarHijos } from './_piezas/orden-hijos';
import { cargosDeColegiaturas, deudaPorHijo, type CargoDeuda } from './_piezas/cargos';
import {
  cuandoEnPalabras,
  diasSinClasesProximos,
  eventosProximos,
} from './_piezas/calendario';

/** Lo que devuelve `GET /calendario`, ya recortado a los grupos de sus hijos. */
type EventoDelCalendarioPortal = Awaited<
  ReturnType<typeof calendarioEscolar.eventos>
>[number];

/**
 * «YYYY-MM-DD» más N días, anclado a mediodía UTC.
 *
 * A mediodía y no a medianoche a propósito: es la única hora del día que
 * sobrevive a cualquier huso sin cambiar de fecha, y este cálculo alimenta una
 * consulta al servidor. Pedir un día de más o de menos aquí es enseñarle al
 * papá un calendario corrido.
 */
function sumarDiasIso(iso: string, dias: number): string {
  return new Date(Date.parse(`${iso}T12:00:00.000Z`) + dias * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/** Una entrada del mapa de calificaciones: el hijo y lo suyo del tramo. */
type NotaDeHijo = [string, { materias: MateriaDelHijo[]; promedio: number | null }];
import { ZONA_ESCOLAR, fechaEscolarDeHoy, fechaLarga, zonaUsable } from '../../lib/reloj';
import { useJornada } from '../../lib/jornada';
import { cuandoVence, haceCuanto, pesos } from '../../lib/formato';
import { nombreDePila } from '../../lib/nombre';

/* ══════════════════════════════════════════════════════════════════════════
   EL PORTAL DEL QUE PAGA

   Una familia paga trescientos pesos al año por esto y hasta hoy la pantalla
   no le decía si su hijo había llegado a la escuela. Le decía que la
   plataforma no almacena `photoData` y le ofrecía tres botones para
   «Autorizar Rostro / biométricos». El producto entero —saber que el niño
   cruzó el torniquete a las 7:43— no estaba.

   El orden de esta pantalla es el orden de las preguntas de un papá a las
   siete y media de la mañana, de pie, con una mano, en treinta segundos:

     1. ¿Llegó? ¿A qué hora?      ← arriba del todo, sin desplazar
     2. ¿Me mandaron algo?
     3. ¿Debo dinero?
     4. ¿Qué tiene que entregar?
     5. ¿Qué le autoricé al colegio?   ← lo que se firma una vez al año

   ── Carga en dos fases, a propósito ──

   Los hijos y la asistencia van en un `Promise.all` que bloquea: es la
   respuesta a la pregunta y sin ella la pantalla no sirve. Todo lo demás va
   en un `allSettled` que puede fallar entero sin tumbar nada. Si cobranza
   está caída, el papá tiene que seguir viendo que su hija entró a las 7:43.

   ── Nada brinca al llegar (CLS ≈ 0) y «Hoy» sale primero ──

   Cada tanda pinta en un hueco que ya mide lo que medirá su contenido
   (`_piezas/esqueletos.tsx`), y el orden es el de las preguntas:

     · La tira de pendientes y el hueco de «Hoy» están desde el primer cuadro.
     · «Hoy» entra en su hueco cuando llegan hijos, asistencia y jornada (tres
       peticiones rápidas y en paralelo). Debajo de «Hoy» todavía no hay nada,
       así que ahí no hay nada que empujar.
     · En ese mismo cuadro nacen los esqueletos de las demás secciones y, dentro
       de cada tarjeta, el del acumulado; no se mueven nodos que ya estaban.
     · Cuando llega el resto, cada sección toma su hueco.

   Esto sustituye al esqueleto único de la rebanada 3, que dejaba la pantalla
   en blanco hasta que llegaba todo, también la respuesta a «¿llegó?».
   ══════════════════════════════════════════════════════════════════════════ */

/** Columnas de las tarjetas de «Hoy» en pantalla ancha: las que llenan el último renglón. */
function columnasDeHoy(hijos: number): number {
  return hijos % 3 === 0 ? 3 : 2;
}

export default function PortalFamiliaPage() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const tenantId = yo?.tenantId;

  /**
   * Quién tiene expediente de familia. Importa más de lo que parece: sin este
   * corte, un ADMIN que abre `/familia` recibe de `GET /cobranza/cargos` los
   * cargos del COLEGIO ENTERO —el endpoint solo recorta a los hijos cuando el
   * rol es TUTOR— y la pantalla del papá le enseñaba «Por pagar $30,300.00»
   * con ciento y pico de alumnos ajenos listados debajo. La ruta de hijos ya
   * le responde 403; lo demás hay que no pedirlo.
   */
  const tieneExpediente = permisos.esTutor || Boolean(yo?.tutorId);

  // Fase 1 — lo que contesta la pregunta.
  const [hijos, setHijos] = React.useState<HijoPortalFamilia[] | null>(null);
  const [marcajes, setMarcajes] = React.useState<MarcajeAsistencia[]>([]);
  const [error, setError] = React.useState<unknown>(null);
  // La fase 2 ya respondió (con datos o con fallos): avisos, dinero, tareas, calendario y permisos.
  const [restoListo, setRestoListo] = React.useState(false);

  // Fase 2 — el resto. Cada uno puede quedarse en null sin romper nada.
  const [avisos, setAvisos] = React.useState<Notificacion[] | null>(null);
  const [cargos, setCargos] = React.useState<CargoDeuda[] | null>(null);
  const [cursos, setCursos] = React.useState<CursoConTareas[] | null>(null);
  const [consentimientos, setConsentimientos] = React.useState<ConsentimientoDelPortal[] | null>(
    null,
  );
  /* El acumulado de faltas del periodo. Va en la fase 2 a propósito: la
     pregunta que trae al papá —«¿llegó?»— se contesta con la fase 1, y esta
     consulta cruza a los compañeros de grupo para sacar la referencia, así que
     es la más cara de la pantalla. Si falla, la tarjeta simplemente no enseña
     el renglón; no se avisa de nada, porque no es lo que vino a ver. */
  const [acumulado, setAcumulado] = React.useState<AcumuladoDelHijo[] | null>(null);
  /* Lo que viene: eventos del calendario y días en que el colegio no abre.
     Los dos estaban servidos por la API y abiertos al TUTOR desde hace meses,
     y el portal no enseñaba ninguno: un papá no tenía forma de saber desde
     aquí si mañana hay clases. Van en la fase 2 y su fallo no se avisa. */
  const [eventos, setEventos] = React.useState<EventoDelCalendarioPortal[] | null>(null);
  const [sinClases, setSinClases] = React.useState<DiaSinClases[] | null>(null);
  /** Por hijo: sus materias del tramo y el promedio de ese mismo tramo. */
  const [promedios, setPromedios] = React.useState<Map<
    string,
    { materias: MateriaDelHijo[]; promedio: number | null }
  > | null>(null);

  /* De qué día son los marcajes que hay en pantalla. La primera petición sale
     antes de saber la zona del plantel (va en paralelo con `GET /jornada`) y
     pide el día de `ZONA_ESCOLAR`; si la zona del plantel resulta estar ya en
     otro día, se vuelven a pedir (efecto de abajo). Mientras tanto se evalúan
     con la zona del día que se pidió: juzgar los marcajes del miércoles con el
     reloj del martes por la noche daba «no llegó» a quien sí entró. */
  const [fechaDeMarcajes, setFechaDeMarcajes] = React.useState<string | null>(null);

  const cargarHoy = React.useCallback(async (zona: string = ZONA_ESCOLAR) => {
    if (!tenantId || !tieneExpediente) return;
    setError(null);
    // El día se calcula en la zona del colegio, no en la del teléfono:
    // un papá de viaje pediría el día equivocado. Ver `lib/reloj`.
    const fecha = fechaEscolarDeHoy(new Date(), zona);
    try {
      const [h, a] = await Promise.all([
        portalFamilia.hijos(tenantId),
        portalFamilia.asistenciaDelDia(tenantId, fecha),
      ]);
      setFechaDeMarcajes(fecha);
      /* Orden estable, y no el que venga.
         El servidor los devuelve por `creadoEn desc` —fecha de alta—, que para
         un papá es orden arbitrario: no significa nada y **cambia** si
         administración rehace un expediente. Con un hijo daba igual; con tres,
         las tarjetas se le reordenan solas de un día para otro. */
      setHijos(ordenarHijos(h));
      setMarcajes(a);
    } catch (e) {
      setError(e);
    }
  }, [tenantId, tieneExpediente]);

  const cargarConsentimientos = React.useCallback(async () => {
    if (!tenantId || !tieneExpediente) return;
    try {
      setConsentimientos(await portalFamilia.consentimientos(tenantId));
    } catch {
      // Se queda en null y la sección lo dice. No es motivo para tapar el
      // resto de la pantalla.
    }
  }, [tenantId, tieneExpediente]);

  const cargarResto = React.useCallback(async () => {
    if (!tenantId || !tieneExpediente) return;
    const hoy = fechaEscolarDeHoy();
    const [av, ca, cu, ac, ev, sc] = await Promise.allSettled([
      portalFamilia.avisos(tenantId),
      colegiaturas.estadoDeCuenta(tenantId).then(cargosDeColegiaturas),
      portalFamilia.cursos(tenantId),
      portalFamilia.acumulado(tenantId),
      // El servidor recorta el calendario a los grupos de sus hijos.
      calendarioEscolar.eventos(tenantId, hoy, sumarDiasIso(hoy, 30)),
      portalDelHijo.diasSinClases(tenantId, hoy, sumarDiasIso(hoy, 30)),
    ]);
    if (av.status === 'fulfilled') setAvisos(av.value);
    if (ca.status === 'fulfilled') setCargos(ca.value);
    if (cu.status === 'fulfilled') setCursos(cu.value);
    if (ac.status === 'fulfilled') setAcumulado(ac.value);
    if (ev.status === 'fulfilled') setEventos(ev.value);
    if (sc.status === 'fulfilled') setSinClases(sc.value);
    await cargarConsentimientos();
    setRestoListo(true);
  }, [tenantId, tieneExpediente, cargarConsentimientos]);

  React.useEffect(() => {
    void cargarHoy();
    void cargarResto();
  }, [cargarHoy, cargarResto]);

  const acumuladoPorAlumno = React.useMemo(() => {
    const mapa = new Map<string, AcumuladoDelHijo>();
    for (const a of acumulado ?? []) mapa.set(a.alumnoId, a);
    return mapa;
  }, [acumulado]);

  /* Calificaciones: una petición por hijo (AuthZ por alumno). Va aparte para
     no alargar la fase 2 si el colegio aún no captura notas.

     ── El promedio se acota al periodo, y hay que hacerlo aquí ──

     `GET /alumnos/:id/calificaciones` devuelve **todas** las del alumno, de
     todos los periodos y de todos los ciclos —así está hecho, y para la
     pantalla de boletas es lo correcto—. Promediarlas enteras deja al portal
     diciendo «3 faltas este bimestre» al lado de «promedio 82» calculado sobre
     su vida escolar completa: dos ventanas distintas pegadas, y el papá no
     tiene cómo notarlo. El mismo error estaba en el digest semanal y se
     corrigió allí en el servidor.

     `periodo.clave` viene del acumulado y es la cadena con la que se guardan
     las calificaciones. Cuando el plantel no tiene catálogo de periodos llega
     `null`; entonces se promedia lo que hay, que es lo único honesto que se
     puede hacer sin inventar un tramo. */
  React.useEffect(() => {
    if (!tenantId || !hijos?.length || !restoListo) return;
    let vivo = true;
    void Promise.all(
      hijos.map(async (h) => {
        try {
          const califs = await boletasEscolares.calificaciones(tenantId, h.id);
          const clave = acumuladoPorAlumno.get(h.id)?.periodo.clave ?? null;
          /* La aritmética ya no se hace aquí a mano: `materiasDelTramo` y
             `promedioDelTramo` son las mismas dos líneas, pero probadas, y
             sobre todo devuelven **el desglose**. Un «Promedio 82» no le dice
             a una madre qué hacer; «Matemáticas 55, el resto por encima de 80»
             sí. Cuando no hay catálogo de periodos, `clave` llega `null` y
             estas funciones devuelven vacío en vez de promediar la vida
             escolar entera —que es lo que hay que evitar al ponerlo al lado
             de las faltas del bimestre—. */
          const materias = materiasDelTramo(califs, clave);
          return [h.id, { materias, promedio: promedioDelTramo(califs, clave) }] as NotaDeHijo;
        } catch {
          return [h.id, { materias: [], promedio: null }] as NotaDeHijo;
        }
      }),
    ).then((pares) => {
      if (!vivo) return;
      setPromedios(new Map(pares));
    });
    return () => {
      vivo = false;
    };
  }, [tenantId, hijos, acumuladoPorAlumno, restoListo]);

  /* Lo que viene, ya recortado por las piezas: los eventos que aún no han
     pasado y los días sin clases que le tocan a ESTA familia. Un consejo
     técnico de secundaria no se le enseña a la madre de un niño de preescolar:
     no le sirve y la hace dudar de si mañana lleva al suyo. */
  const proximos = React.useMemo(() => eventosProximos(eventos ?? []), [eventos]);
  const cierres = React.useMemo(
    () =>
      diasSinClasesProximos(sinClases ?? [], [...new Set((hijos ?? []).map((h) => h.nivel))], {
        hoy: fechaEscolarDeHoy(),
      }),
    [sinClases, hijos],
  );

  const porAlumno = React.useMemo(() => marcajesPorAlumno(marcajes), [marcajes]);
  // La jornada por nivel: a qué hora cierra la entrada de CADA hijo. Va aparte
  // del `Promise.all` de arriba y su fallo no se enseña, a propósito: la
  // pregunta de esta pantalla —«¿llegó mi hijo, y a qué hora?»— se contesta
  // entera con los marcajes, porque el retardo viene ya sellado por el motor.
  // Lo único que se pierde sin jornada es poder escribir a qué hora cerraba, y
  // la tarjeta sabe callarse esa frase. Un TUTOR puede pedir esta ruta.
  // Sin expediente de familia la pantalla no enseña nada, así que tampoco pide
  // la jornada: es el mismo criterio con el que se guardan las otras seis
  // peticiones de arriba.
  const { jornada, porNivel, cargando: jornadaCargando } = useJornada(
    tieneExpediente ? (tenantId ?? null) : null,
  );
  /* «Hoy» se pinta cuando ya sabe todo lo que cambia su alto: los hijos, los
     marcajes (juntos en la fase 1) y la jornada, que decide si la tarjeta del
     que aún no llega nombra la hora de cierre o no. Con un error de la fase 1
     también se pinta, para enseñarlo. */
  /* La zona del plantel, solo si es el mismo día que los marcajes pedidos. */
  const zonaDelPlantel = zonaUsable(jornada?.zona);
  const fechaDelPlantel = fechaEscolarDeHoy(new Date(), zonaDelPlantel);
  const zonaDeHoy = fechaDeMarcajes === fechaDelPlantel ? zonaDelPlantel : ZONA_ESCOLAR;
  React.useEffect(() => {
    if (fechaDeMarcajes !== null && fechaDeMarcajes !== fechaDelPlantel) {
      void cargarHoy(zonaDelPlantel);
    }
  }, [fechaDeMarcajes, fechaDelPlantel, zonaDelPlantel, cargarHoy]);
  const hoyListo =
    error != null ||
    (hijos !== null && !jornadaCargando && fechaDeMarcajes === fechaDelPlantel);
  const nHijos = hijos?.length ?? 1;
  const sinLeer = React.useMemo(() => (avisos ?? []).filter((n) => !n.leidaEn), [avisos]);
  const porCobrar = React.useMemo(
    () => (cargos ?? []).filter((c) => c.estado === 'PENDIENTE' || c.estado === 'VENCIDO'),
    [cargos],
  );
  const totalPorCobrar = porCobrar.reduce((suma, c) => suma + c.montoCentavos, 0);
  /* El desglose va POR HIJO, no como lista plana de cargos.
     Antes se recortaba a los cuatro primeros cargos del montón: con tres hijos
     y dos ciclos, la lista se truncaba antes de nombrar al tercero y su madre
     no tenía forma de saber cuánto debía por cada uno. El recorte ahora es de
     tres cargos **dentro de cada hijo**, así que ningún hijo desaparece por
     culpa de los cargos de sus hermanos. El total sigue siendo el total. */
  const deuda = React.useMemo(
    () => deudaPorHijo(porCobrar, hijos ?? []),
    [porCobrar, hijos],
  );
  const proximas = React.useMemo(
    () => (cursos && hijos ? tareasProximas(cursos, hijos) : []),
    [cursos, hijos],
  );
  /* Las entregas, por hijo y no en un montón. `tareasPorHijo` ya existía y
     probada (es la que espejan las apps): recorta DENTRO de cada hijo, así
     que el tercero nunca desaparece por las tareas de sus hermanos. La lista
     plana de antes medía dos pantallas con dos hijos. */
  const entregasPorHijo = React.useMemo(
    () => (cursos && hijos ? tareasPorHijo(cursos, hijos, { limite: 4 }) : []),
    [cursos, hijos],
  );
  /* Lo pendiente en una tira: avisos, dinero, entregas de la semana y
     permisos. `null` en cualquier fuente se pinta como «consultando», nunca
     como «al día». Ver `_piezas/pendientes.ts`. */
  const pendientes = React.useMemo(
    () =>
      pendientesDeLaFamilia({
        avisos,
        cargos,
        tareas: cursos && hijos ? proximas : null,
        hijos,
        consentimientos,
        propositos: IDS_PROPOSITOS,
        pesos,
      }),
    [avisos, cargos, cursos, hijos, proximas, consentimientos],
  );

  // Sin expediente de familia esta pantalla no tiene nada que enseñar, y
  // pedir los datos igualmente sería peor que inútil: enseñaría el dinero de
  // todo el colegio en el sitio donde debería ir el de un hijo.
  if (!tieneExpediente) {
    return (
      <Pagina
        titulo="Mi familia"
        descripcion="El portal que ve un papá o una mamá desde el teléfono."
      >
        <Alert severity="info">
          Tu cuenta no está vinculada a una familia, así que aquí no hay hijos que enseñar.
          Para revisar el expediente de una familia concreta, entra por la pantalla de
          Familias.
        </Alert>
      </Pagina>
    );
  }

  return (
    <Pagina
      titulo={nombreDePila(yo?.nombre) ? `Hola, ${nombreDePila(yo?.nombre)}` : 'Mi familia'}
      descripcion={`${fechaLarga()} · así va el día de tus hijos.`}
    >
      {/* La tira ocupa su sitio desde el primer cuadro (sus casillas dicen «Consultando» y miden lo mismo
          que ya llenas); sin hijos o con un error no tiene qué resumir. */}
      {error == null && (hijos === null || hijos.length > 0) && (
        <ResumenPendientes pendientes={pendientes} />
      )}

        {/* ══ 1. HOY ═══════════════════════════════════════════════════════ */}
        <Seccion titulo="Hoy">
          {error != null && <EstadoError error={error} onReintentar={() => void cargarHoy(zonaDelPlantel)} />}

          {!hoyListo && (
            <Stack spacing={2}>
              <TarjetaHijoEsqueleto />
            </Stack>
          )}

          {hoyListo && hijos !== null && hijos.length === 0 && (
            <EstadoVacio
              titulo="Todavía no hay alumnos en tu expediente"
              descripcion="La escuela es quien vincula a tus hijos con tu cuenta. Si ya te dieron de alta y sigues viendo esto, dilo en la dirección del colegio."
            />
          )}

          {hoyListo && hijos !== null && hijos.length > 0 && (
            <Stack spacing={2}>
              <Box
                sx={{
                  display: 'grid',
                  gap: 2,
                  // 375 px primero: columnas solo en pantallas anchas de verdad, y las que dejan el último renglón
                  // lleno (3 hijos en dos columnas dejaban al tercero solo con un hueco al lado).
                  gridTemplateColumns: {
                    xs: '1fr',
                    lg: `repeat(${columnasDeHoy(hijos.length)}, minmax(0, 1fr))`,
                  },
                }}
              >
                {hijos.map((hijo) => (
                  <TarjetaHijo
                    key={hijo.id}
                    hijo={hijo}
                    estado={estadoDelDia(
                      porAlumno.get(hijo.id) ?? [],
                      porNivel.get(hijo.nivel) ?? null,
                      undefined,
                      zonaDeHoy,
                    )}
                    acumulado={acumuladoPorAlumno.get(hijo.id) ?? null}
                    acumuladoPendiente={!restoListo}
                  />
                ))}
              </Box>
              <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                Ves sus iniciales y no su foto porque el colegio no guarda fotografías de
                menores. Es a propósito.
              </Typography>
            </Stack>
          )}
        </Seccion>

        {/* Debajo de «Hoy» no hay nada hasta que «Hoy» tiene su alto final: nada que empujar. */}
        {hoyListo && (
        <>
        {/* ══ 1b. AVISAR AUSENCIA ═══════════════════════════════════════════ */}
        {hijos !== null && hijos.length > 0 ? (
          <Seccion
            titulo="Ausencia"
            acciones={
              <Button
                component={Link}
                href="/familia/justificantes"
                size="small"
                endIcon={<ChevronRightIcon />}
              >
                Avisar que no vendrá
              </Button>
            }
          >
            <Card>
              <CardContent>
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <EventBusyOutlinedIcon sx={{ color: 'var(--ae-texto-tenue)' }} aria-hidden />
                  <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                    Si hoy no va tu hijo, avísalo aquí para que no recibas avisos de inasistencia
                    esos días.
                  </Typography>
                </Stack>
              </CardContent>
            </Card>
          </Seccion>
        ) : null}

        {/* Avisos y pagos, lado a lado en escritorio; uno sobre otro en el
            teléfono, en el mismo orden de siempre. */}
        <Box
          sx={{
            display: 'grid',
            gap: 3,
            gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' },
            alignItems: 'start',
          }}
        >
        {/* ══ 2. AVISOS ════════════════════════════════════════════════════ */}
        <Ancla id="avisos">
        <Seccion
          titulo="Avisos"
          acciones={
            avisos !== null && avisos.length > 0 ? (
              <Button
                component={Link}
                href="/familia/avisos"
                size="small"
                endIcon={<ChevronRightIcon />}
              >
                Ver todos
              </Button>
            ) : undefined
          }
        >
          {avisos === null ? (
            <EsqueletoDeSeccion alto={ALTO_AVISOS} etiqueta="Cargando tus avisos…" />
          ) : sinLeer.length === 0 ? (
            <Card>
              <CardContent>
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <NotificationsNoneIcon sx={{ color: 'var(--ae-texto-tenue)' }} aria-hidden />
                  <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                    Estás al día. No tienes avisos sin leer.
                  </Typography>
                </Stack>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent>
                <Stack spacing={1.5}>
                  <Chip
                    color="error"
                    size="small"
                    label={
                      sinLeer.length === 1 ? '1 aviso sin leer' : `${sinLeer.length} avisos sin leer`
                    }
                    sx={{ alignSelf: 'flex-start' }}
                  />
                  <Stack spacing={1.25} divider={<Divider flexItem />}>
                    {sinLeer.slice(0, 3).map((n) => (
                      <Box key={n.id}>
                        <Typography variant="subtitle2" component="h3">
                          {n.titulo}
                        </Typography>
                        <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                          {n.cuerpo}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                          {haceCuanto(n.creadoEn)}
                        </Typography>
                      </Box>
                    ))}
                  </Stack>
                  <Button
                    component={Link}
                    href="/familia/avisos"
                    // Secundario: la acción primaria de la portada es «Pagar»; con dos rellenos a la vista el capataz
                    // tacha «2 botones primarios en la primera pantalla» (2560 y 3440 px).
                    variant="outlined"
                    fullWidth
                    sx={{
                      alignSelf: 'stretch',
                      maxWidth: { sm: 320 },
                    }}
                  >
                    {sinLeer.length > 3
                      ? `Leer los ${sinLeer.length} avisos`
                      : 'Leer y marcar como leídos'}
                  </Button>
                </Stack>
              </CardContent>
            </Card>
          )}
        </Seccion>

        </Ancla>

        {/* ══ 3. PAGOS ═════════════════════════════════════════════════════ */}
        <Ancla id="pagos">
        <Seccion titulo="Pagos">
          {cargos === null ? (
            <EsqueletoDeSeccion alto={ALTO_PAGOS} etiqueta="Consultando tus cargos…" />
          ) : porCobrar.length === 0 ? (
            <Card>
              <CardContent>
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <PaymentsOutlinedIcon sx={{ color: 'var(--ae-exito)' }} aria-hidden />
                  <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                    No debes nada. Estás al corriente con el colegio.
                  </Typography>
                </Stack>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent>
                <Stack spacing={2}>
                  <Box>
                    <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
                      Por pagar
                    </Typography>
                    <Typography
                      variant="h3"
                      component="p"
                      className="ae-cifras"
                      sx={{ color: 'var(--ae-aviso)', lineHeight: 1.1 }}
                    >
                      {pesos(totalPorCobrar)}
                    </Typography>
                  </Box>

                  <Stack spacing={1.25} divider={<Divider flexItem />}>
                    {deuda.porHijo.map((d) => (
                      <Stack key={d.hijoId ?? 'sin-hijo'} spacing={0.4}>
                        <Stack
                          direction="row"
                          spacing={1}
                          justifyContent="space-between"
                          alignItems="baseline"
                        >
                          <Typography variant="body2" sx={{ fontWeight: 600, minWidth: 0 }}>
                            {d.hijo}
                          </Typography>
                          <Typography
                            variant="body2"
                            className="ae-cifras"
                            sx={{
                              fontWeight: 700,
                              // Ámbar solo cuando de verdad hay algo vencido. Un
                              // cargo al corriente no se pinta como un problema.
                              color: d.hayVencido ? 'var(--ae-aviso)' : 'var(--ae-texto)',
                            }}
                          >
                            {pesos(d.totalCentavos)}
                          </Typography>
                        </Stack>
                        {d.visibles.map((c) => (
                          <Stack
                            key={c.id}
                            direction="row"
                            spacing={1}
                            justifyContent="space-between"
                            alignItems="baseline"
                          >
                            <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                              {c.ciclo ?? 'Colegiatura'}
                              {c.vencido && ' · vencida'}
                            </Typography>
                            <Typography variant="caption" className="ae-cifras">
                              {pesos(c.montoCentavos)}
                            </Typography>
                          </Stack>
                        ))}
                        {d.ocultos > 0 && (
                          <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                            y {d.ocultos} cargo{d.ocultos === 1 ? '' : 's'} más suyo
                            {d.ocultos === 1 ? '' : 's'}.
                          </Typography>
                        )}
                      </Stack>
                    ))}
                  </Stack>

                  <Button
                    component={Link}
                    href="/colegiaturas"
                    variant="contained"
                    startIcon={<PaymentsOutlinedIcon />}
                    fullWidth
                    sx={{
                      alignSelf: 'stretch',
                      maxWidth: { sm: 280 },
                    }}
                  >
                    Pagar
                  </Button>
                  <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                    El cobro lo hace la pasarela de pago del colegio. Esta plataforma no
                    guarda los datos de tu tarjeta.
                  </Typography>
                </Stack>
              </CardContent>
            </Card>
          )}
        </Seccion>

        </Ancla>
        </Box>

        {/* ══ 4. TAREAS ════════════════════════════════════════════════════ */}
        <Ancla id="entregas">
        <Seccion
          titulo="Próximas entregas"
          descripcion="Lo que vence en las próximas tres semanas, por hijo."
        >
          {cursos === null ? (
            <EsqueletoDeSeccion
              alto={porHijos(ALTO_ENTREGAS_POR_HIJO, nHijos)}
              etiqueta="Buscando lo que tienen que entregar…"
            />
          ) : (
            <Card>
              <CardContent>
                {proximas.length === 0 ? (
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <AssignmentOutlinedIcon sx={{ color: 'var(--ae-texto-tenue)' }} aria-hidden />
                    <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                      No hay entregas en las próximas tres semanas.
                    </Typography>
                  </Stack>
                ) : (
                  <EntregasPorHijo grupos={entregasPorHijo} todas={proximas} />
                )}
              </CardContent>
            </Card>
          )}
        </Seccion>
        </Ancla>

        {/* ══ 4b. CALIFICACIONES ══════════════════════════════════════════ */}
        {hijos !== null && hijos.length > 0 && (
          <Seccion titulo="Calificaciones">
            {promedios === null ? (
              <EsqueletoDeSeccion
                alto={porHijos(ALTO_NOTAS_POR_HIJO, hijos.length)}
                etiqueta="Consultando calificaciones…"
              />
            ) : (
            <Card>
              <CardContent>
                <Stack spacing={1.75} divider={<Divider flexItem />}>
                  {hijos.map((h) => {
                    const notas = promedios.get(h.id);
                    const p = notas?.promedio ?? null;
                    return (
                      <Stack key={h.id} spacing={0.75}>
                        <Stack
                          direction="row"
                          spacing={2}
                          justifyContent="space-between"
                          alignItems="baseline"
                        >
                          <Typography variant="body2" sx={{ fontWeight: 600, minWidth: 0 }}>
                            {h.persona.nombre.split(/\s+/)[0]}
                          </Typography>
                          <Typography
                            variant="body2"
                            className="ae-cifras"
                            sx={{
                              fontWeight: 700,
                              color: p === null ? 'var(--ae-texto-tenue)' : 'var(--ae-texto)',
                            }}
                          >
                            {p === null ? 'Sin notas todavía' : `Promedio ${Math.round(p)}`}
                          </Typography>
                        </Stack>

                        {/* El desglose por materia. Es lo que convierte un
                            número en algo sobre lo que se puede hacer algo.
                            Las que van por debajo de la mínima se marcan, pero
                            **sin color de semáforo de acceso**: verde, ámbar y
                            rojo están reservados a permitido / retardo /
                            denegado y no se prestan para otra cosa. */}
                        {notas && notas.materias.length > 0 && (
                          <Stack
                            direction="row"
                            spacing={0.75}
                            flexWrap="wrap"
                            useFlexGap
                            component="ul"
                            sx={{ listStyle: 'none', p: 0, m: 0 }}
                          >
                            {notas.materias.map((m) => (
                              <Typography
                                key={m.cursoId}
                                component="li"
                                variant="caption"
                                sx={{
                                  color: m.aprobada
                                    ? 'var(--ae-texto-suave)'
                                    : 'var(--ae-texto)',
                                  fontWeight: m.aprobada ? 400 : 700,
                                }}
                              >
                                {m.materia} <span className="ae-cifras">{Math.round(m.valor)}</span>
                              </Typography>
                            ))}
                          </Stack>
                        )}
                      </Stack>
                    );
                  })}
                </Stack>
              </CardContent>
            </Card>
            )}
          </Seccion>
        )}

        {/* ══ 4c. LO QUE VIENE ═════════════════════════════════════════════ */}
        {hijos !== null && hijos.length > 0 && (proximos.length > 0 || cierres.length > 0) && (
          <Seccion titulo="Lo que viene">
            <Card>
              <CardContent>
                <Stack spacing={1.5}>
                  {/* Los días sin clases van ARRIBA de los eventos, y no al
                      revés: «mañana no hay clases» cambia lo que un padre hace
                      esta noche; «excursión el día 20» no. */}
                  {cierres.map((d) => (
                    <Stack key={d.id} spacing={0.25}>
                      <Typography variant="body2" sx={{ fontWeight: 700 }}>
                        {cuandoEnPalabras(d.enDias) === null
                          ? `El ${fechaLarga(d.fecha, { conAno: false })} no hay clases`
                          : `${cuandoEnPalabras(d.enDias) === 'hoy' ? 'Hoy' : 'Mañana'} no hay clases`}
                        {d.nivel && ` en ${d.nivel.toLowerCase()}`}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                        {d.motivo}
                      </Typography>
                    </Stack>
                  ))}

                  {cierres.length > 0 && proximos.length > 0 && <Divider flexItem />}

                  {proximos.map((e) => (
                    <Stack
                      key={e.id}
                      direction="row"
                      spacing={2}
                      justifyContent="space-between"
                      alignItems="baseline"
                    >
                      <Typography variant="body2" sx={{ minWidth: 0 }}>
                        {e.titulo}
                        {e.curso && (
                          <Typography
                            component="span"
                            variant="caption"
                            sx={{ color: 'var(--ae-texto-suave)' }}
                          >
                            {' · '}
                            {e.curso}
                          </Typography>
                        )}
                      </Typography>
                      <Typography
                        variant="caption"
                        className="ae-cifras"
                        sx={{ color: 'var(--ae-texto-suave)', whiteSpace: 'nowrap' }}
                      >
                        {fechaLarga(e.inicia.slice(0, 10), { conAno: false })}
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              </CardContent>
            </Card>
          </Seccion>
        )}

        {/* ══ 5. PERMISOS ══════════════════════════════════════════════════ */}
        <Ancla id="permisos">
        <Seccion
          titulo="Lo que le autorizaste al colegio"
          descripcion="Se firma una vez y se puede retirar cuando quieras."
        >
          {hijos === null || consentimientos === null ? (
            <EsqueletoDeSeccion
              alto={porHijos(ALTO_PERMISOS_POR_HIJO, nHijos)}
              etiqueta="Cargando tus permisos…"
            />
          ) : hijos.length === 0 ? (
            <Card>
              <CardContent>
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                  No hay nada que autorizar hasta que la escuela vincule a tus hijos con tu
                  cuenta.
                </Typography>
              </CardContent>
            </Card>
          ) : (
            tenantId && (
              <Consentimientos
                tenantId={tenantId}
                hijos={hijos}
                consentimientos={consentimientos}
                onCambio={cargarConsentimientos}
              />
            )
          )}
        </Seccion>
        </Ancla>
        </>
        )}
    </Pagina>
  );
}

/**
 * Destino de los enlaces de la tira de pendientes. `tabIndex={-1}` para que
 * reciba el foco al saltar (y el teclado siga desde ahí), y margen de
 * desplazamiento para que la cabecera fija no tape el título.
 */
function Ancla({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <Box
      id={id}
      tabIndex={-1}
      sx={{
        scrollMarginTop: 'calc(var(--ae-barra-alto, 64px) + 16px)',
        outline: 'none',
        minWidth: 0,
      }}
    >
      {children}
    </Box>
  );
}
