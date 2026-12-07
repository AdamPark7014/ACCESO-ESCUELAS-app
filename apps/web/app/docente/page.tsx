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
  Checkbox,
  Chip,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import HowToRegIcon from '@mui/icons-material/HowToRegOutlined';
import RateReviewOutlinedIcon from '@mui/icons-material/RateReviewOutlined';
import EventNoteOutlinedIcon from '@mui/icons-material/EventNoteOutlined';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';

import {
  asistenciaEscolar,
  asistenciaManual,
  boletasEscolares,
  diasNoLaborablesEscolares,
  docentesEscolares,
  periodosDelCiclo,
  type AlcanceDocente,
} from '../../lib/api';
import {
  EstadoError,
  EstadoVacio,
  FilaKpis,
  Kpi,
  Pagina,
  useAviso,
  useConfirmar,
  usePermisos,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import { fechaEscolarDeHoy } from '../../lib/reloj';
import {
  ETIQUETA_ESTADO,
  ETIQUETA_TIPO_DIA,
  colaPorCalificar,
  construirPaseDocente,
  cursosDesdeBandeja,
  enlaceATarea,
  diaDelDocente,
  periodoParaCapturar,
  resumirGrupo,
  sospechaDeLector,
  tareasQueVencen,
  type AlumnoDelGrupo,
  type DiaDelDocente,
  type FilaDelPase,
  type PeriodoDelDocente,
  type ResumenDelGrupo,
  type TareaDeLaBandeja,
  type TareaQueVence,
  type VeredictoLector,
} from './_piezas/mi-jornada';
import { ALTO_LATERAL, EsqueletoDeLista, EsqueletoLateral } from './_piezas/esqueletos';

/* ══════════════════════════════════════════════════════════════════════════
   LA PORTADA DEL MAESTRO

   Hasta ahora un docente aterrizaba en el panel genérico, cuyo primer
   indicador es «Pasos de hoy» del plantel entero y cuya sección principal
   —«Requiere atención»— se le oculta entera por falta de permisos. Es decir:
   una pantalla que no contesta ninguna de sus preguntas.

   Las suyas son cuatro, y están en este orden porque es el de la mañana:
   qué día es, quién vino, qué me falta capturar antes de que cierre el
   periodo, y qué vence esta semana.

   ── El pase de lista a mano ──

   El único escritor de `AsistenciaMarcaje` en producción era la proyección de
   eventos del torniquete. Si el lector moría, un maestro no podía marcar
   presente a nadie —ni pedir la reproyección, que es de dirección—: su única
   acción posible era avisar por teléfono.

   Lo que se escribe aquí va con `origen: MANUAL`, y eso NO es un detalle de
   auditoría:

   > La asistencia (¿vino?) se cuenta con todos los orígenes; la puntualidad
   > (¿a qué hora?) solo con TORNIQUETE, y el informe dice cuántos dejó fuera.

   Un paso por el torniquete lo observó una máquina a una hora exacta. Un
   marcaje manual lo tecleó una persona a la hora que recuerda, muchas veces al
   final de la jornada. Por eso la fila de un alumno marcado a mano dice
   «marcado a mano» y no «presente», y por eso no se imprime su hora como si
   fuera una observación: `FilaDelPase.horaObservada` existe justo para eso.
   ══════════════════════════════════════════════════════════════════════════ */

/** El color de cada estado del día. El semáforo de acceso no se negocia. */
const TONO_ESTADO: Record<string, 'success' | 'warning' | 'error' | 'info' | 'default'> = {
  PRESENTE: 'success',
  RETARDO: 'warning',
  FALTA: 'error',
  MARCADO_A_MANO: 'info',
  SIN_CLASIFICAR: 'default',
  DESCARTADO: 'default',
  SIN_ENTRADA: 'default',
};

export default function DocentePage() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const tenantId = yo?.tenantId;
  const hoy = fechaEscolarDeHoy();

  const [alcance, setAlcance] = React.useState<AlcanceDocente | null>(null);
  const [pase, setPase] = React.useState<FilaDelPase[]>([]);
  const [grupos, setGrupos] = React.useState<ResumenDelGrupo[]>([]);
  const [dia, setDia] = React.useState<DiaDelDocente | null>(null);
  const [periodo, setPeriodo] = React.useState<PeriodoDelDocente | null>(null);
  const [vencen, setVencen] = React.useState<TareaQueVence[]>([]);
  /** `null` = la bandeja no cargó; la portada sigue sin ella. */
  const [bandeja, setBandeja] = React.useState<TareaDeLaBandeja[] | null>(null);

  const [cargando, setCargando] = React.useState(true);
  // «Hoy» primero (mismo patrón que la portada de familia): cada pieza tiene su propia bandera y se pinta en cuanto llega
  // la suya, en su hueco del alto final. Antes un esqueleto único esperaba a la última consulta (cursos → pase → día →
  // ciclo → periodos → bandeja, todas EN FILA) y la pantalla estaba en blanco ~2 s. Las recargas no vuelven a bajar
  // las banderas: se ve lo anterior hasta que llega lo nuevo.
  const [paseListo, setPaseListo] = React.useState(false);
  const [diaListo, setDiaListo] = React.useState(false);
  const [periodoListo, setPeriodoListo] = React.useState(false);
  const [bandejaListo, setBandejaListo] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);
  const [marcando, setMarcando] = React.useState(false);
  const [elegidos, setElegidos] = React.useState<ReadonlySet<string>>(new Set());

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setCargando(true);
    setError(null);
    try {
      // La bandeja no depende de los cursos: sale junto con ellos y no al final de la fila.
      const laBandeja = docentesEscolares.miBandeja(tenantId).catch(() => null);
      const mio = await docentesEscolares.misCursos(tenantId);
      setAlcance(mio);

      const gruposIds = [...new Set(mio.cursos.map((c) => c.grupoId))];
      const niveles = [
        ...new Set(
          mio.cursos
            .map((c) => c.grupo?.nivel)
            .filter((n): n is string => typeof n === 'string'),
        ),
      ];

      // Quién vino: una petición por grupo, no por alumno. Con seis grupos son seis.
      const jornada = (async () => {
        const porGrupo = await Promise.all(
          gruposIds.map(async (gid) => {
            const [roster, marcajes] = await Promise.all([
              asistenciaEscolar.roster(tenantId, gid),
              asistenciaEscolar.delDia(tenantId, hoy, gid),
            ]);
            const alumnos: AlumnoDelGrupo[] = roster.map((a) => ({
              id: a.id,
              nombre: a.persona?.nombre ?? 'Sin nombre',
              activo: a.activo,
              grupoId: a.grupoId,
              grupo: a.grupo?.nombre ?? 'Sin grupo',
            }));
            const filas = construirPaseDocente(alumnos, marcajes as never);
            return {
              gid,
              alumnos,
              filas,
              resumen: resumirGrupo(gid, alumnos[0]?.grupo ?? 'Sin grupo', filas),
            };
          }),
        );
        setPase(porGrupo.flatMap((g) => g.filas));
        setGrupos(porGrupo.map((g) => g.resumen));
        setPaseListo(true);
      })();

      // El día no laborable y el periodo abierto: consultas que pueden fallar sin tumbar la pantalla. Un maestro con
      // la lista delante no se queda sin pase porque el calendario no cargó.
      const elDia = (async () => {
        const dias = await diasNoLaborablesEscolares
          .dias(tenantId, { desde: hoy, hasta: hoy })
          .catch(() => []);
        setDia(diaDelDocente(hoy, dias, niveles as never));
        setDiaListo(true);
      })();

      const elPeriodo = (async () => {
        const ciclos = await boletasEscolares.ciclos(tenantId).catch(() => []);
        const ciclo = ciclos.find((c) => c.vigente) ?? ciclos[0] ?? null;
        if (ciclo) {
          const p = await periodosDelCiclo.listar(tenantId, ciclo.id).catch(() => null);
          setPeriodo(p ? periodoParaCapturar(p.periodos, hoy) : null);
        }
        setPeriodoListo(true);
      })();

      /* Aquí NO se calcula qué calificaciones faltan por capturar, y no es un
         olvido: `capturaDelCurso` necesita las calificaciones de cada alumno y
         **no hay ruta que las dé por curso** —solo `GET /alumnos/:id/
         calificaciones`, una por alumno—. Con seis grupos de treinta serían
         ciento ochenta peticiones al abrir la portada, contra un techo de 120
         por minuto: la pantalla se autolimitaría y enseñaría ceros.

         Lo dice la propia pieza en su comentario: se pide «solo cuando el
         maestro abre ese curso». Mientras no exista esa ruta, la portada dice
         qué periodo está abierto y cuándo cierra —que es la mitad que sí se
         puede afirmar barato— y la captura sigue viviendo en /boletas. */

      // `misCursos` no trae tareas, así que «vence esta semana» se alimenta
      // de la bandeja, que además dice cuántas entregas faltan por calificar.
      const laCola = (async () => {
        const b = await laBandeja;
        setBandeja(b ? b.tareas : null);
        setVencen(tareasQueVencen(b ? cursosDesdeBandeja(b.tareas) : (mio.cursos as never), hoy));
        setBandejaListo(true);
      })();

      await Promise.all([jornada, elDia, elPeriodo, laCola]);
    } catch (e) {
      setError(e);
    } finally {
      setCargando(false);
    }
  }, [tenantId, hoy]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const marcables = React.useMemo(() => pase.filter((f) => f.marcable), [pase]);
  const lector: VeredictoLector = React.useMemo(() => sospechaDeLector(grupos), [grupos]);
  const cola = React.useMemo(() => colaPorCalificar(bandeja ?? []), [bandeja]);
  const totalPorCalificar = cola.reduce((n, t) => n + t.porCalificar, 0);
  const totalPresentes = grupos.reduce((n, g) => n + g.presentes, 0);
  const totalEsperados = grupos.reduce((n, g) => n + g.esperados, 0);
  const totalGrupos = React.useMemo(
    () => new Set(alcance?.cursos.map((c) => c.grupoId) ?? []).size,
    [alcance],
  );
  // Lo de la derecha (por calificar, lo que vence, atajos) nace completo cuando llega todo lo que lo afecta, y no
  // antes: en pantalla angosta va DEBAJO del pase y una tarjeta real ahí abajo se empujaría cuando la lista crezca.
  const lateralListo = paseListo && bandejaListo && periodoListo;

  async function marcarPresentes() {
    if (!tenantId || elegidos.size === 0) return;
    const r = await confirmar({
      titulo: `Registrar la entrada ${elegidos.size === 1 ? 'de un alumno' : `de ${elegidos.size} alumnos`} a mano`,
      descripcion:
        'Queda registrado que entraron al plantel, con tu nombre y el motivo. La hora que se guarda es una convención, no una observación. No es el pase de lista de tu clase: ese va en Horario.',
      textoConfirmar: 'Registrar',
      exigeMotivo: true,
      etiquetaMotivo: 'Por qué se marca a mano',
      minimoMotivo: 3,
    });
    if (!r.confirmado) return;

    setMarcando(true);
    try {
      const res = await asistenciaManual.registrar(tenantId, {
        alumnoIds: [...elegidos],
        fecha: hoy,
        sentido: 'ENTRADA',
        motivo: r.motivo,
      });
      const yaEstaban = res.yaTenianPaso.length;
      aviso.exito(
        yaEstaban === 0
          ? `${res.creados} ${res.creados === 1 ? 'entrada registrada' : 'entradas registradas'} a mano.`
          : `${res.creados} ${res.creados === 1 ? 'entrada registrada' : 'entradas registradas'} a mano. ${yaEstaban} ya tenían paso registrado y no se duplicaron.`,
      );
      setElegidos(new Set());
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setMarcando(false);
    }
  }

  if (!permisos.puedeDarClase) {
    return (
      <Pagina titulo="Mi jornada">
        <Alert severity="info">
          Esta pantalla es la del maestro. Si das clase y ves esto, es que todavía no tienes ningún
          curso asignado: pídeselo a dirección.
        </Alert>
      </Pagina>
    );
  }

  if (error) {
    return (
      <Pagina titulo="Mi jornada">
        <EstadoError error={error} onReintentar={() => void cargar()} />
      </Pagina>
    );
  }

  return (
    <Pagina
      titulo="Mi jornada"
      descripcion={
        alcance ? (
          `${alcance.total === 1 ? '1 curso' : `${alcance.total} cursos`} · ${totalGrupos === 1 ? '1 grupo' : `${totalGrupos} grupos`}`
        ) : (
          // Reserva el renglón de la descripción: sin él el encabezado crece al llegar los cursos.
          <Skeleton variant="text" width={160} aria-hidden />
        )
      }
      acciones={
        <Button
          variant="outlined"
          startIcon={<RefreshIcon />}
          onClick={() => void cargar()}
          disabled={cargando}
        >
          Actualizar
        </Button>
      }
    >
      {alcance && alcance.total === 0 ? (
        <EstadoVacio
          titulo="Todavía no tienes cursos asignados"
          descripcion="Mientras no haya una asignación vigente a tu nombre, el sistema no puede enseñarte ni tus grupos ni tus alumnos. No es un error tuyo: lo resuelve dirección desde «Puesta en marcha»."
        />
      ) : (
        <Stack spacing={3}>
          <FilaKpis>
            <Kpi
              etiqueta="Entraron hoy"
              icono={<GroupsOutlinedIcon />}
              valor={`${totalPresentes} de ${totalEsperados}`}
              ayuda={
                totalEsperados === 0
                  ? 'Sin matrícula en tus grupos.'
                  : `${Math.round((totalPresentes / totalEsperados) * 100)} % de tus grupos.`
              }
              tono={lector.tipo !== 'TODO_NORMAL' ? 'aviso' : 'neutro'}
              cargando={!paseListo}
              href="#pase"
              etiquetaEnlace="Ver quién entró"
            />
            <Kpi
              etiqueta="Por calificar"
              icono={<RateReviewOutlinedIcon />}
              valor={bandeja === null ? '—' : totalPorCalificar}
              ayuda={
                bandeja === null
                  ? 'No se pudo consultar.'
                  : totalPorCalificar === 0
                    ? 'Todo lo entregado tiene nota.'
                    : `En ${cola.length} ${cola.length === 1 ? 'tarea' : 'tareas'}.`
              }
              tono={totalPorCalificar > 0 ? 'marca' : 'exito'}
              cargando={!bandejaListo}
              href="#por-calificar"
              etiquetaEnlace="Ver lo que falta calificar"
            />
            <Kpi
              etiqueta="Vence esta semana"
              icono={<EventNoteOutlinedIcon />}
              valor={vencen.filter((t) => !t.vencida).length}
              ayuda={
                vencen.some((t) => t.vencida)
                  ? `Y ${vencen.filter((t) => t.vencida).length} ya vencidas.`
                  : 'Tareas con fecha en los próximos 7 días.'
              }
              cargando={!bandejaListo}
              href="/calendario"
              etiquetaEnlace="Ver el calendario"
            />
            <Kpi
              etiqueta="Periodo"
              icono={<FlagOutlinedIcon />}
              valor={periodo ? periodo.periodo.nombre : '—'}
              ayuda={
                !periodo
                  ? 'Sin periodo abierto.'
                  : periodo.cerrado
                    ? 'Cerrado.'
                    : periodo.diasParaCerrar >= 0
                      ? periodo.diasParaCerrar === 0
                        ? 'Cierra hoy.'
                        : `Cierra en ${periodo.diasParaCerrar} días.`
                      : 'Su cierre ya pasó.'
              }
              tono={periodo?.urgente ? 'aviso' : 'neutro'}
              cargando={!periodoListo}
              href="/boletas"
              etiquetaEnlace="Ver las boletas"
            />
          </FilaKpis>

          <Box
            sx={{
              display: 'grid',
              gap: 3,
              alignItems: 'start',
              gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 380px' },
            }}
          >
            <PaseDeHoy
              listo={paseListo && diaListo}
              filas={pase}
              grupos={grupos}
              marcables={marcables}
              elegidos={elegidos}
              onElegir={setElegidos}
              onMarcar={() => void marcarPresentes()}
              marcando={marcando}
              dia={dia}
              lector={lector}
            />

            <Stack spacing={3} sx={{ position: { lg: 'sticky' }, top: { lg: 16 } }}>
              {!lateralListo ? (
                // Solo en pantalla ancha, donde la columna está al lado y su hueco no empuja nada; en angosta nace
                // debajo del pase cuando llega todo.
                <Stack spacing={3} sx={{ display: { xs: 'none', lg: 'flex' } }}>
                  <EsqueletoLateral alto={ALTO_LATERAL.porCalificar} etiqueta="Cargando lo que falta por calificar…" />
                  <EsqueletoLateral alto={ALTO_LATERAL.vence} etiqueta="Cargando lo que vence esta semana…" />
                  <EsqueletoLateral alto={ALTO_LATERAL.atajos} etiqueta="Cargando atajos…" />
                </Stack>
              ) : (
                <>
                  {periodo && (
                    <Alert severity={periodo.urgente ? 'warning' : 'info'}>
                      <AlertTitle>
                        {periodo.cerrado
                          ? `El periodo ${periodo.periodo.nombre} está cerrado`
                          : `Capturas en ${periodo.periodo.nombre}`}
                      </AlertTitle>
                      <Typography variant="body2">
                        {periodo.cerrado
                          ? 'No se pueden capturar más calificaciones en él. Si hace falta corregir una, dirección puede reabrirlo.'
                          : periodo.diasParaCerrar >= 0
                            ? `Cierra ${periodo.diasParaCerrar === 0 ? 'hoy' : `en ${periodo.diasParaCerrar} días`}.`
                            : 'Su fecha de cierre ya pasó, pero sigue abierto.'}
                      </Typography>
                      {!periodo.cerrado && (
                        <Box sx={{ mt: 1 }}>
                          <Button size="small" component={Link} href="/boletas">
                            Ir a capturar
                          </Button>
                        </Box>
                      )}
                    </Alert>
                  )}

                  <PorCalificar cola={cola} cargada={bandeja !== null} />

                  <Card component="section" aria-labelledby="vence-titulo">
                    <CardContent>
                      <Stack spacing={1.5}>
                        <Typography id="vence-titulo" variant="h3" component="h2">
                          Vence esta semana
                        </Typography>
                        {vencen.length === 0 ? (
                          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                            Nada vence en los próximos siete días.
                          </Typography>
                        ) : (
                          <Stack component="ul" spacing={1} sx={{ listStyle: 'none', p: 0, m: 0 }}>
                            {vencen.map((t) => {
                              const enBandeja = bandeja?.find((b) => b.id === t.id);
                              return (
                                <Box component="li" key={t.id}>
                                  <Box
                                    component={Link}
                                    href={enlaceATarea({ cursoId: t.cursoId, id: t.id })}
                                    sx={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 1,
                                      p: 1,
                                      mx: -1,
                                      borderRadius: 'var(--ae-radio-md)',
                                      color: 'inherit',
                                      textDecoration: 'none',
                                      '&:hover': { bgcolor: 'var(--ae-superficie-hundida)' },
                                      '&:focus-visible': { outline: 'var(--ae-foco-grosor) solid var(--ae-foco)' },
                                    }}
                                  >
                                    <Box sx={{ flex: 1, minWidth: 0 }}>
                                      <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
                                        {t.titulo}
                                      </Typography>
                                      <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }} className="ae-cifras">
                                        {t.curso}
                                        {t.grupo && t.grupo !== '—' ? ` · ${t.grupo}` : ''}
                                        {enBandeja && enBandeja.alumnos > 0
                                          ? ` · ${enBandeja.entregas} de ${enBandeja.alumnos} entregaron`
                                          : ''}
                                      </Typography>
                                    </Box>
                                    <Chip
                                      size="small"
                                      color={t.vencida ? 'error' : t.diasParaVencer <= 1 ? 'warning' : 'default'}
                                      label={
                                        t.vencida
                                          ? `Venció hace ${-t.diasParaVencer} ${t.diasParaVencer === -1 ? 'día' : 'días'}`
                                          : t.diasParaVencer === 0
                                            ? 'Hoy'
                                            : t.diasParaVencer === 1
                                              ? 'Mañana'
                                              : `En ${t.diasParaVencer} días`
                                      }
                                    />
                                  </Box>
                                </Box>
                              );
                            })}
                          </Stack>
                        )}
                      </Stack>
                    </CardContent>
                  </Card>

                  <Card component="nav" aria-label="Atajos de la maestra">
                    <CardContent>
                      <Typography variant="overline" component="h2" sx={{ color: 'var(--ae-texto-suave)' }}>
                        Ir a
                      </Typography>
                      {/* 8 px entre atajos: a 4 el dedo toca el de al lado (capataz). */}
                      <Stack spacing={1} sx={{ mt: 0.5 }}>
                        {[
                          { href: '/aula', texto: 'Aula: tareas, materiales y entregas' },
                          { href: '/boletas', texto: 'Capturar calificaciones del periodo' },
                          { href: '/calendario', texto: 'Calendario y días sin clases' },
                        ].map((a) => (
                          <Button
                            key={a.href}
                            component={Link}
                            href={a.href}
                            endIcon={<ChevronRightIcon />}
                            sx={{ justifyContent: 'space-between', textAlign: 'left' }}
                            fullWidth
                          >
                            {a.texto}
                          </Button>
                        ))}
                      </Stack>
                    </CardContent>
                  </Card>
                </>
              )}
            </Stack>
          </Box>
        </Stack>
      )}
    </Pagina>
  );
}

/** El pase del día, agrupado, con la casilla de marcar a mano. */
function PaseDeHoy({
  listo,
  filas,
  grupos,
  marcables,
  elegidos,
  onElegir,
  onMarcar,
  marcando,
  dia,
  lector,
}: {
  /** `false` mientras llegan los grupos y el día: el título y la explicación ya están, la lista es un hueco. */
  listo: boolean;
  filas: readonly FilaDelPase[];
  grupos: readonly ResumenDelGrupo[];
  marcables: readonly FilaDelPase[];
  elegidos: ReadonlySet<string>;
  onElegir: (s: ReadonlySet<string>) => void;
  onMarcar: () => void;
  marcando: boolean;
  dia: DiaDelDocente | null;
  lector: VeredictoLector;
}) {
  const noLaborable = Boolean(dia?.noLaborable) || Boolean(dia?.finDeSemana);

  function alternar(alumnoId: string) {
    const copia = new Set(elegidos);
    if (copia.has(alumnoId)) copia.delete(alumnoId);
    else copia.add(alumnoId);
    onElegir(copia);
  }

  return (
    <Card component="section" id="pase" sx={{ scrollMarginTop: 'calc(var(--ae-barra-alto, 64px) + 16px)' }}>
      <CardContent>
        <Stack spacing={2}>
          <Box>
            <Typography variant="h3" component="h2">
              Quién entró hoy
            </Typography>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              Entradas al plantel por el torniquete. La asistencia a tu clase se pasa aparte, en
              Horario, con «Pasar lista».
            </Typography>
          </Box>

          {!listo ? (
            <EsqueletoDeLista etiqueta="Cargando quién entró hoy…" />
          ) : (
            <>
              {dia?.noLaborable && (
                <Alert severity="info">
                  <AlertTitle>Hoy no hay clases</AlertTitle>
                  {ETIQUETA_TIPO_DIA[dia.noLaborable.tipo] ?? dia.noLaborable.tipo}
                  {dia.noLaborable.motivo ? ` · ${dia.noLaborable.motivo}` : ''}
                  {dia.noLaborable.nivel ? ` (solo ${dia.noLaborable.nivel.toLowerCase()})` : ''}
                </Alert>
              )}

              {lector.tipo !== 'TODO_NORMAL' && (
                <Alert severity="warning">
                  <AlertTitle>
                    {lector.tipo === 'SIN_SEÑAL'
                      ? 'Ningún grupo tuyo tiene pasos hoy'
                      : 'Un grupo tuyo está sin pasos y el resto sí'}
                  </AlertTitle>
                  {/* El `p` de un Alert queda fuera del tope de renglón de `globals.css`: en pantalla ancha daba 88 letras. */}
                  <Typography variant="body2" sx={{ maxWidth: '36em' }}>
                    Antes de pensar que alguien no vino, comprueba el lector de esa puerta. Si el
                    torniquete no está leyendo, la lista de abajo dice «sin registro» de alumnos que
                    están sentados en el aula.
                  </Typography>
                </Alert>
              )}

              {grupos.map((g) => (
                <Stack key={g.grupoId} direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>
                    {g.grupo}
                  </Typography>
                  <Typography variant="body2" className="ae-cifras">
                    {g.presentes} de {g.esperados}
                  </Typography>
                  {g.descartados > 0 && (
                    <Chip size="small" label={`${g.descartados} con paso descartado`} />
                  )}
                </Stack>
              ))}

              {filas.length === 0 ? (
                <EstadoVacio
                  titulo="No hay matrícula que mostrar"
                  descripcion="Tus grupos no devolvieron alumnos. Si acabas de recibir el curso, puede que la asignación sea de hoy."
                />
              ) : (
                <Stack spacing={0.5}>
                  {[...filas]
                    .sort((a, b) => a.ordenEstado - b.ordenEstado || a.alumno.localeCompare(b.alumno))
                    .map((f) => (
                      <Stack
                        key={f.alumnoId}
                        direction="row"
                        // 10 y no 8: así el nombre arranca en el mismo borde que el texto del aviso de arriba (icono del
                        // aviso + su margen). Con 8 quedaban a 84 y 86 px (capataz: «desalineado»).
                        spacing={1.25}
                        alignItems="center"
                        sx={{ minWidth: 0 }}
                      >
                        <Checkbox
                          size="small"
                          checked={elegidos.has(f.alumnoId)}
                          disabled={!f.marcable || marcando}
                          onChange={() => alternar(f.alumnoId)}
                          inputProps={{ 'aria-label': `Elegir a ${f.alumno} para registrar su entrada` }}
                        />
                        {/* El nombre y debajo su grupo, en la misma columna: en 360 px, nombre, grupo, hora y estado en un
                            solo renglón se pisaban (capataz: «elementos encimados»). */}
                        <Box
                          sx={{
                            flex: 1,
                            minWidth: 0,
                            display: 'grid',
                            // Dos columnas parejas en pantalla ancha: el grupo de todos los alumnos arranca en el mismo borde
                            // (a la zaga del nombre, cada renglón lo empezaba 1–3 px en otro sitio: «desalineado»).
                            gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 1fr) minmax(0, 1fr)' },
                            columnGap: 1.5,
                          }}
                        >
                          <Typography variant="body2">{f.alumno}</Typography>
                          {/* En 14 y no en el «caption» de 12: se repite en cada alumno y es el texto más abundante de la
                              pantalla; en 12 era el «cuerpo» y el canon de un ERP de escritorio pide 13–14 (capataz). En
                              pantalla ancha va al lado del nombre; en el teléfono, debajo. */}
                          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                            {f.grupo}
                          </Typography>
                        </Box>
                        {/* La hora solo se imprime cuando alguien la observó de
                            verdad. En un marcaje manual es la hora en que se
                            tecleó, y enseñarla sería afirmar algo que nadie vio. */}
                        {f.entradaIso && f.horaObservada && (
                          <Typography variant="caption" className="ae-cifras">
                            {new Date(f.entradaIso).toLocaleTimeString('es-MX', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </Typography>
                        )}
                        <Chip
                          size="small"
                          color={TONO_ESTADO[f.estado] ?? 'default'}
                          label={ETIQUETA_ESTADO[f.estado]}
                        />
                      </Stack>
                    ))}
                </Stack>
              )}

              {marcables.length > 0 && (
                <Stack spacing={1}>
                  {noLaborable && (
                    <Alert severity="info">
                      Hoy no es día de clases. Registrar entradas en un día no laborable casi nunca es lo
                      que se quiere.
                    </Alert>
                  )}
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems="center">
                    <Button
                      variant="contained"
                      startIcon={<HowToRegIcon />}
                      disabled={elegidos.size === 0 || marcando}
                      onClick={onMarcar}
                      fullWidth={false}
                    >
                      {elegidos.size === 0
                        ? 'Registrar entrada'
                        : `Registrar entrada de ${elegidos.size}`}
                    </Button>
                    {/* Del mismo tamaño que «Marcar presentes»: dos botones en un renglón con altos distintos (36 y 32). */}
                    <Button
                      disabled={marcando}
                      onClick={() => onElegir(new Set(marcables.map((f) => f.alumnoId)))}
                    >
                      Elegir a los {marcables.length} sin paso
                    </Button>
                  </Stack>
                </Stack>
              )}
            </>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

/** La cola de calificar: lo que entregaron y sigue sin nota, con enlace directo. */
function PorCalificar({ cola, cargada }: { cola: readonly TareaDeLaBandeja[]; cargada: boolean }) {
  const visibles = cola.slice(0, 6);
  return (
    <Card
      component="section"
      id="por-calificar"
      aria-labelledby="por-calificar-titulo"
      sx={{ scrollMarginTop: 'calc(var(--ae-barra-alto, 64px) + 16px)' }}
    >
      <CardContent>
        <Stack spacing={1.5}>
          <Box>
            <Typography id="por-calificar-titulo" variant="h3" component="h2">
              Por calificar
            </Typography>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              Entregaron y siguen sin nota. Lo más atrasado va primero.
            </Typography>
          </Box>
          {!cargada ? (
            <Alert severity="warning" variant="outlined">
              No se pudo saber qué hay por calificar. Revísalo en el aula.
            </Alert>
          ) : visibles.length === 0 ? (
            <EstadoVacio
              enTarjeta={false}
              titulo="Nada pendiente"
              descripcion="Todo lo que te entregaron ya tiene calificación."
            />
          ) : (
            <Stack component="ul" spacing={1} sx={{ listStyle: 'none', p: 0, m: 0 }}>
              {visibles.map((t) => (
                <Box component="li" key={t.id}>
                  <Box
                    component={Link}
                    href={enlaceATarea(t)}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.5,
                      p: 1,
                      mx: -1,
                      borderRadius: 'var(--ae-radio-md)',
                      color: 'inherit',
                      textDecoration: 'none',
                      '&:hover': { bgcolor: 'var(--ae-superficie-hundida)' },
                      '&:focus-visible': { outline: 'var(--ae-foco-grosor) solid var(--ae-foco)' },
                    }}
                  >
                    <Box
                      className="ae-cifras"
                      sx={{
                        minWidth: 36,
                        height: 36,
                        borderRadius: 'var(--ae-radio-md)',
                        display: 'grid',
                        placeItems: 'center',
                        fontWeight: 700,
                        bgcolor: 'var(--ae-primario-fondo)',
                        color: 'var(--ae-primario-texto)',
                      }}
                    >
                      {t.porCalificar}
                    </Box>
                    {/* Sin `aria-label`: el nombre sale del texto visible (cifra, tarea y avance) y así lo contiene
                        (axe «label-content-name-mismatch»). Un espacio entre bloques para que no se peguen al leerlos. */}
                    {' '}
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
                        {t.titulo}
                      </Typography>
                      <Typography variant="caption" className="ae-cifras" sx={{ color: 'var(--ae-texto-suave)' }}>
                        {t.curso}
                        {t.grupo ? ` · ${t.grupo}` : ''} · {t.entregas} de {t.alumnos} entregaron
                      </Typography>
                    </Box>
                    <ChevronRightIcon sx={{ color: 'var(--ae-texto-tenue)' }} />
                  </Box>
                </Box>
              ))}
              {cola.length > visibles.length && (
                <Typography component="li" variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                  Y {cola.length - visibles.length} tareas más en el aula.
                </Typography>
              )}
            </Stack>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
