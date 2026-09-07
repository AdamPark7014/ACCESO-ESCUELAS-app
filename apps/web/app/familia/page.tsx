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
import { boletasEscolares, portalFamilia } from '../../lib/api';
import type { AcumuladoDelHijo } from '../../lib/api';
import {
  EstadoError,
  EstadoVacio,
  Pagina,
  Seccion,
  usePermisos,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import { TarjetaHijo, TarjetaHijoEsqueleto } from './_piezas/tarjeta-hijo';
import { Consentimientos } from './_piezas/consentimientos';
import { estadoDelDia, marcajesPorAlumno } from './_piezas/dia-escolar';
import { tareasProximas } from './_piezas/tareas';
import { fechaEscolarDeHoy, fechaLarga } from '../../lib/reloj';
import { useJornada } from '../../lib/jornada';
import { cuandoVence, haceCuanto, pesos } from '../../lib/formato';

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
   ══════════════════════════════════════════════════════════════════════════ */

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

  // Fase 2 — el resto. Cada uno puede quedarse en null sin romper nada.
  const [avisos, setAvisos] = React.useState<Notificacion[] | null>(null);
  const [cargos, setCargos] = React.useState<CargoConAlumno[] | null>(null);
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
  /** Promedio 0–100 por hijo; `null` en el mapa = aún sin calificaciones. */
  const [promedios, setPromedios] = React.useState<Map<string, number | null> | null>(null);

  const cargarHoy = React.useCallback(async () => {
    if (!tenantId || !tieneExpediente) return;
    setError(null);
    try {
      const [h, a] = await Promise.all([
        portalFamilia.hijos(tenantId),
        // El día se calcula en la zona del colegio, no en la del teléfono:
        // un papá de viaje pediría el día equivocado. Ver `lib/reloj`.
        portalFamilia.asistenciaDelDia(tenantId, fechaEscolarDeHoy()),
      ]);
      setHijos(h);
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
    const [av, ca, cu, ac] = await Promise.allSettled([
      portalFamilia.avisos(tenantId),
      portalFamilia.cargos(tenantId),
      portalFamilia.cursos(tenantId),
      portalFamilia.acumulado(tenantId),
    ]);
    if (av.status === 'fulfilled') setAvisos(av.value);
    if (ca.status === 'fulfilled') setCargos(ca.value);
    if (cu.status === 'fulfilled') setCursos(cu.value);
    if (ac.status === 'fulfilled') setAcumulado(ac.value);
    await cargarConsentimientos();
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
    if (!tenantId || !hijos?.length) return;
    let vivo = true;
    void Promise.all(
      hijos.map(async (h) => {
        try {
          const califs = await boletasEscolares.calificaciones(tenantId, h.id);
          const clave = acumuladoPorAlumno.get(h.id)?.periodo.clave ?? null;
          const delTramo = clave ? califs.filter((c) => c.periodo === clave) : califs;
          if (delTramo.length === 0) return [h.id, null] as const;
          const suma = delTramo.reduce((s, c) => s + c.valor, 0);
          return [h.id, suma / delTramo.length] as const;
        } catch {
          return [h.id, null] as const;
        }
      }),
    ).then((pares) => {
      if (!vivo) return;
      setPromedios(new Map(pares));
    });
    return () => {
      vivo = false;
    };
  }, [tenantId, hijos, acumuladoPorAlumno]);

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
  const { porNivel } = useJornada(tieneExpediente ? (tenantId ?? null) : null);
  const sinLeer = React.useMemo(() => (avisos ?? []).filter((n) => !n.leidaEn), [avisos]);
  const porCobrar = React.useMemo(
    () => (cargos ?? []).filter((c) => c.estado === 'PENDIENTE' || c.estado === 'VENCIDO'),
    [cargos],
  );
  const totalPorCobrar = porCobrar.reduce((suma, c) => suma + c.montoCentavos, 0);
  // El desglose se recorta: una familia normal tiene dos o tres cargos, pero
  // el total sí es el total y la lista no debe empujar lo demás fuera de la
  // pantalla si algún día hay doce.
  const DESGLOSE_VISIBLE = 4;
  const proximas = React.useMemo(
    () => (cursos && hijos ? tareasProximas(cursos, hijos) : []),
    [cursos, hijos],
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
      titulo={yo?.nombre ? `Hola, ${yo.nombre.split(' ')[0]}` : 'Mi familia'}
      descripcion={`${fechaLarga()} · así va el día de tus hijos.`}
    >
      {/* ══ 1. HOY ═══════════════════════════════════════════════════════ */}
      <Seccion titulo="Hoy">
        {error != null && <EstadoError error={error} onReintentar={() => void cargarHoy()} />}

        {hijos === null && error == null && (
          <Stack spacing={2}>
            <TarjetaHijoEsqueleto />
          </Stack>
        )}

        {hijos !== null && hijos.length === 0 && (
          <EstadoVacio
            titulo="Todavía no hay alumnos en tu expediente"
            descripcion="La escuela es quien vincula a tus hijos con tu cuenta. Si ya te dieron de alta y sigues viendo esto, dilo en la dirección del colegio."
          />
        )}

        {hijos !== null && hijos.length > 0 && (
          <Stack spacing={2}>
            <Box
              sx={{
                display: 'grid',
                gap: 2,
                // 375 px primero: dos columnas solo en pantallas anchas de verdad.
                gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' },
              }}
            >
              {hijos.map((hijo) => (
                <TarjetaHijo
                  key={hijo.id}
                  hijo={hijo}
                  estado={estadoDelDia(
                    porAlumno.get(hijo.id) ?? [],
                    porNivel.get(hijo.nivel) ?? null,
                  )}
                  acumulado={acumuladoPorAlumno.get(hijo.id) ?? null}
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

      {/* ══ 2. AVISOS ════════════════════════════════════════════════════ */}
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
          <Card>
            <CardContent>
              <Typography
                variant="body2"
                role="status"
                aria-busy
                sx={{ color: 'var(--ae-texto-suave)' }}
              >
                Cargando tus avisos…
              </Typography>
            </CardContent>
          </Card>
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
                  variant="contained"
                  fullWidth
                  sx={{
                    alignSelf: 'stretch',
                    minHeight: 'var(--ae-tactil-min, 48px)',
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

      {/* ══ 3. PAGOS ═════════════════════════════════════════════════════ */}
      <Seccion titulo="Pagos">
        {cargos === null ? (
          <Card>
            <CardContent>
              <Typography
                variant="body2"
                role="status"
                aria-busy
                sx={{ color: 'var(--ae-texto-suave)' }}
              >
                Consultando tus cargos…
              </Typography>
            </CardContent>
          </Card>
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

                <Stack spacing={0.75}>
                  {porCobrar.slice(0, DESGLOSE_VISIBLE).map((c) => (
                    <Stack
                      key={c.id}
                      direction="row"
                      spacing={1}
                      justifyContent="space-between"
                      alignItems="baseline"
                    >
                      <Typography variant="body2" sx={{ minWidth: 0 }}>
                        {c.alumno?.persona?.nombre ?? 'Alumno'}
                        <Typography
                          component="span"
                          variant="caption"
                          sx={{ color: 'var(--ae-texto-tenue)', display: 'block' }}
                        >
                          Ciclo {c.ciclo?.nombre ?? '—'}
                          {c.estado === 'VENCIDO' && ' · vencido'}
                        </Typography>
                      </Typography>
                      <Typography variant="body2" className="ae-cifras" sx={{ fontWeight: 700 }}>
                        {pesos(c.montoCentavos)}
                      </Typography>
                    </Stack>
                  ))}
                  {porCobrar.length > DESGLOSE_VISIBLE && (
                    <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                      y {porCobrar.length - DESGLOSE_VISIBLE} cargo
                      {porCobrar.length - DESGLOSE_VISIBLE === 1 ? '' : 's'} más.
                    </Typography>
                  )}
                </Stack>

                <Button
                  component={Link}
                  href="/cobranza"
                  variant="contained"
                  startIcon={<PaymentsOutlinedIcon />}
                  fullWidth
                  sx={{
                    alignSelf: 'stretch',
                    minHeight: 'var(--ae-tactil-min, 48px)',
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

      {/* ══ 4. TAREAS ════════════════════════════════════════════════════ */}
      <Seccion titulo="Próximas entregas">
        <Card>
          <CardContent>
            {cursos === null ? (
              <Typography
                variant="body2"
                role="status"
                aria-busy
                sx={{ color: 'var(--ae-texto-suave)' }}
              >
                Buscando lo que tienen que entregar…
              </Typography>
            ) : proximas.length === 0 ? (
              <Stack direction="row" spacing={1.5} alignItems="center">
                <AssignmentOutlinedIcon sx={{ color: 'var(--ae-texto-tenue)' }} aria-hidden />
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                  No hay entregas en las próximas tres semanas.
                </Typography>
              </Stack>
            ) : (
              <Stack spacing={1.25} divider={<Divider flexItem />}>
                {proximas.map((t) => (
                  <Stack
                    key={t.id}
                    direction={{ xs: 'column', sm: 'row' }}
                    spacing={{ xs: 0.25, sm: 2 }}
                    justifyContent="space-between"
                    alignItems={{ sm: 'baseline' }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {t.titulo}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                        {t.curso} · {t.hijo}
                      </Typography>
                    </Box>
                    <Typography
                      variant="caption"
                      sx={{ color: 'var(--ae-texto-suave)', flexShrink: 0, fontWeight: 700 }}
                    >
                      {cuandoVence(t.venceEn)}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            )}
          </CardContent>
        </Card>
      </Seccion>

      {/* ══ 4b. CALIFICACIONES ══════════════════════════════════════════ */}
      {hijos !== null && hijos.length > 0 && (
        <Seccion titulo="Calificaciones">
          <Card>
            <CardContent>
              {promedios === null ? (
                <Typography
                  variant="body2"
                  role="status"
                  aria-busy
                  sx={{ color: 'var(--ae-texto-suave)' }}
                >
                  Consultando calificaciones…
                </Typography>
              ) : (
                <Stack spacing={1.25} divider={<Divider flexItem />}>
                  {hijos.map((h) => {
                    const p = promedios.get(h.id);
                    return (
                      <Stack
                        key={h.id}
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
                            color:
                              p === null || p === undefined
                                ? 'var(--ae-texto-tenue)'
                                : 'var(--ae-texto)',
                          }}
                        >
                          {p === null || p === undefined
                            ? 'Sin notas aún'
                            : `Promedio ${Math.round(p)}`}
                        </Typography>
                      </Stack>
                    );
                  })}
                </Stack>
              )}
            </CardContent>
          </Card>
        </Seccion>
      )}

      {/* ══ 5. PERMISOS ══════════════════════════════════════════════════ */}
      <Seccion
        titulo="Lo que le autorizaste al colegio"
        descripcion="Se firma una vez y se puede retirar cuando quieras."
      >
        {hijos === null || consentimientos === null ? (
          <Card>
            <CardContent>
              <Typography
                variant="body2"
                role="status"
                aria-busy
                sx={{ color: 'var(--ae-texto-suave)' }}
              >
                Cargando tus permisos…
              </Typography>
            </CardContent>
          </Card>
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
    </Pagina>
  );
}
