'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Alert,
  AlertTitle,
  Autocomplete,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  IconButton,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import PersonOffOutlinedIcon from '@mui/icons-material/PersonOffOutlined';
import SendIcon from '@mui/icons-material/Send';
import RefreshIcon from '@mui/icons-material/Refresh';
import LockOpenOutlinedIcon from '@mui/icons-material/LockOpenOutlined';
import SaveIcon from '@mui/icons-material/Save';
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import DownloadIcon from '@mui/icons-material/FileDownloadOutlined';
import FilterAltOffIcon from '@mui/icons-material/FilterAltOff';
import SearchIcon from '@mui/icons-material/Search';
import EventNoteOutlinedIcon from '@mui/icons-material/EventNoteOutlined';
import {
  caseta,
  inasistenciaEscolar,
  type AusenteDelDia,
  type Puerta,
  type ResumenInasistencia,
} from '../../lib/api';
import {
  Cargando,
  EstadoError,
  EstadoVacio,
  Pagina,
  useAviso,
  useConfirmar,
  usePermisos,
} from '../../components/ui';
import { aCsv, descargarCsv, nombreDeArchivo } from '../alumnos/_piezas/csv';
import { useUsuario } from '../../components/sesion-guard';
import { fechaEscolarDeHoy } from '../../lib/reloj';
import { nivelLegible, numero } from '../../lib/formato';
import {
  CRITERIOS_VACIOS,
  SIN_GRUPO_FILTRO,
  aQuienLlamar,
  filaCsvAusente,
  filtrarAusentes,
  opcionesDeAusentes,
  type CriteriosAusentes,
  type FiltroLlamada,
  descartesLegibles,
  explicacionesDelServidor,
  leerCola,
  ordenarAusentes,
  situacionDe,
  sinPasosEseDia,
  titular,
} from './_piezas/ausentes';

/**
 * Dirección ve el plantel; DOCENTE solo su aula (el API recorta).
 * Encolar es solo ADMIN/DIRECTOR — el botón no se enseña al resto.
 *
 * ── T1-DIRECCION: la pantalla enseñaba conteos y el servidor mandaba nombres ──
 *
 * `GET /inasistencia/resumen` trae desde siempre un campo `detalle` con **una
 * fila por alumno ausente** —comentado en el servidor como «lista corta para
 * que dirección pueda llamar por teléfono»— y el tipo del cliente no lo
 * declaraba, así que la web lo tiraba y aquí solo se veía «12 ausencias · 7
 * avisables · 5 retenidas». Con esa pantalla nadie puede coger el teléfono.
 *
 * Los nombres viven ahora en «Quién faltó hoy» y el bloque «Por qué no se
 * avisó» se queda con lo suyo —el motivo, cuántos y las cifras del candado—
 * **sin repetir la lista**: antes imprimía hasta cincuenta nombres por motivo,
 * que era el mismo dato dos veces en la misma pantalla y con tope.
 *
 * Es una lista nominal de menores: la ruta no admite TUTOR y a un DOCENTE el
 * servidor le recorta `detalle` a sus grupos vigentes (`resumen()` en
 * `inasistencia.service.ts`). Aquí no se filtra nada por segunda vez —sería una
 * segunda opinión sobre un recorte que ya hizo quien manda—, pero tampoco se
 * ensancha.
 */
/** Cuántos nombres se pintan de golpe. Doscientas filas con botón de llamada
    hacían una pantalla de 48 000 px; se pinta por tandas y el resto a un clic. */
const POR_TANDA = 50;

const OPCIONES_LLAMADA: Array<{ valor: FiltroLlamada; etiqueta: string }> = [
  { valor: 'todos', etiqueta: 'Todos los ausentes' },
  { valor: 'por-llamar', etiqueta: 'Solo por llamar' },
  { valor: 'avisados', etiqueta: 'Avisados o en cola' },
];

export default function InasistenciaPage() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const tenantId = yo?.tenantId;
  const puedeEncolar = permisos.puedeVerColaAvisos; // ADMIN/DIRECTOR

  const [fecha, setFecha] = React.useState(fechaEscolarDeHoy);
  const [resumen, setResumen] = React.useState<ResumenInasistencia | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [ocupado, setOcupado] = React.useState(false);
  const [puertasIgnoradas, setPuertasIgnoradas] = React.useState<string[]>([]);
  const [inventario, setInventario] = React.useState<Puerta[]>([]);
  const [puertaNueva, setPuertaNueva] = React.useState<Puerta | null>(null);
  const [candadosSucios, setCandadosSucios] = React.useState(false);
  const [criterios, setCriterios] = React.useState<CriteriosAusentes>(CRITERIOS_VACIOS);
  const [visibles, setVisibles] = React.useState(POR_TANDA);

  /* Otro día es otra lista: los filtros se conservan (la maestra sigue
     queriendo ver su grupo), pero la tanda vuelve a empezar. */
  React.useEffect(() => setVisibles(POR_TANDA), [fecha, criterios]);

  const cargarCandados = React.useCallback(async () => {
    if (!tenantId || !puedeEncolar) return;
    try {
      const [candados, sitios] = await Promise.all([
        inasistenciaEscolar.candados(tenantId),
        caseta.sitios(),
      ]);
      setPuertasIgnoradas(candados.puertasIgnoradas);
      setInventario(sitios.flatMap((s) => s.puertas));
      setCandadosSucios(false);
    } catch (e) {
      aviso.desdeError(e);
    }
  }, [tenantId, puedeEncolar, aviso]);

  const cargar = React.useCallback(async () => {
    if (!tenantId || !permisos.puedeVerInasistencia) return;
    setError(null);
    try {
      setResumen(await inasistenciaEscolar.resumen(tenantId, fecha));
    } catch (e) {
      setError(e);
    }
  }, [tenantId, fecha, permisos.puedeVerInasistencia]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  React.useEffect(() => {
    void cargarCandados();
  }, [cargarCandados]);

  /* ── La lista nominal, derivada ───────────────────────────────────────
     Todo esto sale de `_piezas/ausentes.ts`, que es donde está probado. Aquí
     solo se memoriza para no reordenar doscientas filas en cada tecleo del
     selector de fecha. */

  const ausentes = React.useMemo(
    () => ordenarAusentes(resumen?.detalle ?? []),
    [resumen?.detalle],
  );
  const cuentas = React.useMemo(() => titular(resumen?.detalle ?? []), [resumen?.detalle]);
  const opciones = React.useMemo(() => opcionesDeAusentes(ausentes), [ausentes]);
  const filtrados = React.useMemo(
    () => filtrarAusentes(ausentes, criterios),
    [ausentes, criterios],
  );
  const hayFiltros =
    criterios.busqueda.trim() !== '' ||
    criterios.nivel !== '' ||
    criterios.grupo !== '' ||
    criterios.llamada !== 'todos';
  const fijar = (parcial: Partial<CriteriosAusentes>) =>
    setCriterios((c) => ({ ...c, ...parcial }));

  function moverDia(dias: number) {
    const t = Date.parse(`${fecha}T12:00:00Z`);
    if (Number.isNaN(t)) return;
    setFecha(new Date(t + dias * 86_400_000).toISOString().slice(0, 10));
  }

  /* Lo que se exporta es lo que se está viendo (filtros incluidos), no la
     tanda visible: quien filtra «por llamar» quiere la lista entera de
     llamadas, no las primeras cincuenta. */
  function exportar() {
    const texto = aCsv(
      [
        { titulo: 'Alumno', valor: (f: ReturnType<typeof filaCsvAusente>) => f.alumno },
        { titulo: 'Grupo', valor: (f) => f.grupo },
        { titulo: 'Nivel', valor: (f) => nivelLegible(f.nivel) },
        { titulo: 'Sin entrada a las', valor: (f) => f.corte },
        { titulo: 'Situación del aviso', valor: (f) => f.situacion },
        { titulo: 'Hay que llamar', valor: (f) => f.hayQueLlamar },
        { titulo: 'Tutor', valor: (f) => f.tutor },
        { titulo: 'Teléfono', valor: (f) => f.telefono },
      ],
      filtrados.map(filaCsvAusente),
    );
    descargarCsv(
      nombreDeArchivo(
        'inasistencia',
        resumen?.fecha ?? fecha,
        criterios.grupo && criterios.grupo !== SIN_GRUPO_FILTRO ? criterios.grupo : null,
        criterios.llamada === 'por-llamar' ? 'por-llamar' : null,
      ),
      texto,
    );
    aviso.exito(
      `Se descargó la lista con ${numero(filtrados.length)} ${filtrados.length === 1 ? 'alumno' : 'alumnos'}.`,
    );
  }
  const cola = React.useMemo(() => leerCola(resumen?.cola), [resumen?.cola]);
  const porQue = React.useMemo(
    () => explicacionesDelServidor(resumen?.noAvisadas ?? []),
    [resumen?.noAvisadas],
  );
  const descartes = React.useMemo(
    () => descartesLegibles(resumen?.descartes),
    [resumen?.descartes],
  );

  const nombrePuerta = React.useCallback(
    (id: string) => inventario.find((p) => p.id === id)?.nombre ?? id,
    [inventario],
  );

  const puertasDisponibles = inventario.filter((p) => !puertasIgnoradas.includes(p.id));

  function agregarPuertaIgnorada() {
    if (!puertaNueva) return;
    setPuertasIgnoradas((prev) => [...prev, puertaNueva.id]);
    setPuertaNueva(null);
    setCandadosSucios(true);
  }

  function quitarPuertaIgnorada(id: string) {
    setPuertasIgnoradas((prev) => prev.filter((x) => x !== id));
    setCandadosSucios(true);
  }

  async function guardarCandados() {
    if (!tenantId || !puedeEncolar) return;
    setOcupado(true);
    try {
      const out = await inasistenciaEscolar.guardarCandados(tenantId, puertasIgnoradas);
      setPuertasIgnoradas(out.puertasIgnoradas);
      setCandadosSucios(false);
      aviso.exito('Candados guardados. Se tienen en cuenta en la próxima revisión de quién faltó.');
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  }

  async function encolar() {
    if (!tenantId || !puedeEncolar || !resumen) return;
    /* Escribe avisos a familias: una vez encolados, el despachador los manda.
       Se pregunta antes, con la cifra delante, como en cualquier envío masivo. */
    const r = await confirmar({
      titulo: `¿Encolar ${numero(resumen.avisadas)} ${resumen.avisadas === 1 ? 'aviso' : 'avisos'} de inasistencia?`,
      descripcion: `Cada familia de la lista «Por avisar» del ${resumen.fecha} recibirá un aviso de que su hijo no tiene registro de entrada. Los ya avisados no se repiten.`,
      textoConfirmar: 'Encolar avisos',
      advertencia:
        'Revisa antes la lista: un aviso que ya salió no se puede retirar del teléfono de la familia.',
    });
    if (!r.confirmado) return;
    setOcupado(true);
    try {
      const out = await inasistenciaEscolar.ejecutar(tenantId, { fecha });
      aviso.exito(
        `Encolados ${out.encolados}` +
          (out.duplicadosEvitados > 0 ? ` (${out.duplicadosEvitados} ya estaban)` : ''),
      );
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  }

  if (!permisos.puedeVerInasistencia || permisos.esTutor) {
    return (
      <Pagina titulo="Inasistencia">
        <EstadoVacio
          titulo="Sin acceso"
          descripcion="Esta pantalla es del plantel, no del portal de familia."
        />
      </Pagina>
    );
  }

  return (
    <Pagina
      titulo="Inasistencia"
      descripcion="Quién no tiene registro de entrada, a quién se avisó y por qué se retuvo el resto. Previsualiza antes de encolar."
      acciones={
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
          {/* 8 px entre las flechas y el campo: a 4 px el dedo toca la equivocada (capataz). El campo sin `size="small"`:
              con él el <input> medía 33 px y no 44 al tacto. */}
          <Stack direction="row" alignItems="center" spacing={1}>
            <IconButton aria-label="Día anterior" onClick={() => moverDia(-1)}>
              <ChevronLeftIcon />
            </IconButton>
            <TextField
              type="date"
              label="Día"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              InputLabelProps={{ shrink: true }}
              inputProps={{ 'aria-label': 'Fecha escolar' }}
            />
            <IconButton aria-label="Día siguiente" onClick={() => moverDia(1)}>
              <ChevronRightIcon />
            </IconButton>
          </Stack>
          <Button
            startIcon={<RefreshIcon />}
            onClick={() => void cargar()}
            disabled={ocupado}
          >
            Actualizar
          </Button>
          {puedeEncolar ? (
            <Button
              variant="contained"
              color="warning"
              startIcon={<SendIcon />}
              disabled={ocupado || !resumen || resumen.avisadas === 0}
              onClick={() => void encolar()}
            >
              Encolar avisos
            </Button>
          ) : null}
        </Stack>
      }
    >
      {error ? <EstadoError error={error} onReintentar={cargar} /> : null}
      {/* B-41 — antes hablaba del servidor («cron», variables de entorno). Quien lee esto es un prefecto o
          dirección: qué pasa con los avisos y qué hace ella. */}
      <Alert severity="info">
        {puedeEncolar
          ? 'Revisa la lista y pulsa «Encolar avisos» para avisar a las familias. Si tu colegio tiene el envío automático encendido, los avisos también salen solos; desde aquí no se puede saber. Lo que ya salió aparece justo debajo, en la cola del día.'
          : 'Aquí ves quién no tiene registro de entrada y a quién ya se le avisó. Los avisos a las familias los manda dirección. A quien aparezca sin aviso hay que llamarlo: su teléfono está en la lista. Con «Solo por llamar» ves únicamente a esas familias.'}
      </Alert>

      {/* Debajo del aviso fijo y no encima: al llegar el resumen el esqueleto se quita y el aviso no sube (CLS 0.1 a 390). */}
      {!resumen && !error ? <Cargando alto={320} /> : null}

      {resumen ? (
        <Stack spacing={2}>
          {/* B-20 — la misma regla que Asistencia: sin ni un paso registrado no hay con qué afirmar una falta. */}
          {sinPasosEseDia(resumen) ? (
            <Alert severity="warning">
              <AlertTitle>Hoy no hay ni un solo paso registrado</AlertTitle>
              Con {numero(resumen.alumnos.evaluables)} alumnos activos y cero pasos, lo más probable es que los
              lectores no estén reportando, no que haya faltado todo el colegio. Revisa que funcionen antes de
              llamar a las familias de la lista.
            </Alert>
          ) : null}
          {/* El titular se cuenta sobre la lista nominal y no sobre
              `avisadas`/`retenidas`: el servidor mete «ya avisado» y «candado
              que retuvo» en el mismo saco de retenidas, y esa es justo la
              distinción que decide si alguien tiene que coger el teléfono. */}
          <Alert
            severity={cuentas.porLlamar > 0 ? 'warning' : 'info'}
            icon={<PersonOffOutlinedIcon />}
          >
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {resumen.fecha}: {numero(cuentas.ausencias)}{' '}
              {cuentas.ausencias === 1 ? 'ausencia' : 'ausencias'}
              {cuentas.porLlamar > 0
                ? ` · ${numero(cuentas.porLlamar)} sin que nadie avise a la familia`
                : ' · a todas se les avisa'}
            </Typography>
            <Typography variant="body2" sx={{ mt: 0.5 }}>
              {numero(cuentas.yaAvisados)} ya con su aviso · {numero(cuentas.porAvisar)} por
              avisar
              {resumen.alumnos
                ? ` · ${numero(resumen.alumnos.conMarcaje)} de ${numero(
                    resumen.alumnos.evaluables,
                  )} con entrada registrada`
                : ''}
            </Typography>
            {descartes.length > 0 ? (
              <Typography variant="body2" sx={{ mt: 0.5, color: 'var(--ae-texto-tenue)' }}>
                No cuentan como falta: {descartes.map((d) => `${d.cuantos} ${d.texto}`).join(' · ')}.
              </Typography>
            ) : null}
          </Alert>

          {/* Lo que SALIÓ de verdad. «Avisables» es una previsión: mientras el
              cron esté apagado y nadie pulse «Encolar avisos», no ha salido
              nada. La cola es el único dato que lo dice. */}
          {cola.total > 0 ? (
            <Alert
              severity={cola.conProblema > 0 ? 'warning' : 'success'}
              icon={<CampaignOutlinedIcon />}
              action={
                puedeEncolar ? (
                  <Button size="small" component={Link} href="/avisos">
                    Ver la cola
                  </Button>
                ) : undefined
              }
            >
              En la cola de este día hay {numero(cola.total)}{' '}
              {cola.total === 1 ? 'aviso' : 'avisos'}: {cola.texto}.
              {cola.conProblema > 0
                ? ' Los fallidos y los descartados no llegaron a la familia.'
                : ''}
            </Alert>
          ) : null}

          {puedeEncolar ? (
            <Alert severity="warning">
              «Encolar avisos» deja los avisos listos para salir. Los que ya llegaron a una familia
              no se vuelven a mandar.
            </Alert>
          ) : null}

          {/* ══ QUIÉN FALTÓ HOY ═══════════════════════════════════════════
              La pregunta de las 8:30, con nombres. Una fila por alumno, en el
              orden en que se hacen las llamadas: primero los que se quedan sin
              aviso, luego por grupo y por nombre.

              Una sola tarjeta con separadores y no una tarjeta por alumno: a
              375 px, doscientas tarjetas con su sombra son doscientos saltos
              de scroll para leer una lista. */}
          <Typography variant="h6" component="h2">
            Quién faltó hoy
          </Typography>
          {ausentes.length === 0 ? (
            <EstadoVacio
              titulo="Nadie figura ausente"
              descripcion="O llegaron todos, o el día no es laborable, o todavía no vence la tolerancia de ningún nivel. El desglose está arriba."
              icono={<PersonOffOutlinedIcon />}
            />
          ) : (
            <Card component="section" aria-label="Lista de ausentes">
              <CardContent>
                <BarraDeFiltros
                  criterios={criterios}
                  fijar={fijar}
                  opciones={opciones}
                  hayFiltros={hayFiltros}
                  limpiar={() => setCriterios(CRITERIOS_VACIOS)}
                  exportar={exportar}
                  total={ausentes.length}
                  mostrando={filtrados.length}
                />
                {filtrados.length === 0 ? (
                  <EstadoVacio
                    titulo="Nadie coincide con estos filtros"
                    descripcion="Hay ausentes este día, pero ninguno con esta búsqueda, nivel, grupo o situación."
                    accion={
                      <Button startIcon={<FilterAltOffIcon />} onClick={() => setCriterios(CRITERIOS_VACIOS)}>
                        Quitar filtros
                      </Button>
                    }
                  />
                ) : null}
                <Stack spacing={1.5} divider={<Divider flexItem />}>
                  {filtrados.slice(0, visibles).map((a) => {
                    const s = situacionDe(a);
                    return (
                      <Stack key={a.alumnoId} spacing={0.5}>
                        <Stack
                          direction="row"
                          spacing={1}
                          useFlexGap
                          alignItems="center"
                          sx={{ flexWrap: 'wrap', gap: 0.75 }}
                        >
                          {/* A2-EXPEDIENTE — el nombre lleva al expediente.
                              Esta pantalla tiene el `alumnoId` en la mano desde
                              siempre y no lo usaba: quien mira una ausencia
                              quiere saber si es la primera del mes o la sexta,
                              y eso está a un clic.

                              Gateado, y no por adorno: `/inasistencia` la abren
                              ADMIN, DIRECTOR, DOCENTE y RECEPCION, pero el
                              expediente NO admite RECEPCION —ni OPERADOR—, así
                              que un enlace suelto mandaría a la recepcionista
                              contra un 403. `puedeVerAlumnos` deja fuera
                              justamente a RECEPCION, y el OPERADOR que también
                              incluye no llega nunca a esta pantalla. */}
                          {permisos.puedeVerAlumnos ? (
                            <Typography
                              component={Link}
                              href={`/alumnos/${a.alumnoId}`}
                              title={`Abrir el expediente de ${a.nombre}`}
                              sx={{
                                fontWeight: 700,
                                color: 'var(--ae-enlace)',
                                textDecoration: 'none',
                                '&:hover': { textDecoration: 'underline' },
                              }}
                            >
                              {a.nombre}
                            </Typography>
                          ) : (
                            <Typography sx={{ fontWeight: 700 }}>{a.nombre}</Typography>
                          )}
                          {/* Desde 600 px la situación va en una columna a la derecha, como «Justificar»: pegada al nombre,
                              su sitio dependía de lo largo de cada nombre y el capataz tachaba chips a 2 px unos de otros
                              (`desalineado`: 220 y 222 px). */}
                          <Chip
                            size="small"
                            color={s.color}
                            variant={s.hayQueLlamar ? 'filled' : 'outlined'}
                            label={s.texto}
                            title={s.explicacion}
                            sx={{ ml: { sm: 'auto' } }}
                          />
                        </Stack>
                        <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
                          {a.grupo ?? 'Sin grupo asignado'} · {nivelLegible(a.nivel)} · sin
                          entrada a las {a.horaCorte}
                        </Typography>
                        {/* 8 px entre renglones y no 4: al bajar «Justificar» bajo el teléfono, el dedo tocaba el de al lado
                            (capataz `objetivos-pegados`, 4 px). */}
                        <Stack direction="row" flexWrap="wrap" useFlexGap gap={1} alignItems="center">
                          <AQuienLlamar ausente={a} hayQueLlamar={s.hayQueLlamar} />
                          {/* Si al llamar la familia explica la falta, se deja
                              escrito sin buscar al alumno otra vez. */}
                          {permisos.puedeVerJustificantes ? (
                            <Button
                              size="small"
                              component={Link}
                              href={`/justificantes?alumno=${encodeURIComponent(a.alumnoId)}`}
                              startIcon={<EventNoteOutlinedIcon />}
                              // Pegado al borde derecho desde 600 px: junto al teléfono, su sitio dependía de lo largo
                              // del nombre de cada renglón (de 590 a 595 px: capataz `desalineado`).
                              sx={{ minHeight: 44, ml: { sm: 'auto' } }}
                            >
                              Justificar
                            </Button>
                          ) : null}
                        </Stack>
                      </Stack>
                    );
                  })}
                </Stack>
                {filtrados.length > visibles ? (
                  <Stack alignItems="center" sx={{ mt: 2 }}>
                    <Button variant="outlined" onClick={() => setVisibles((v) => v + POR_TANDA)}>
                      Mostrar {numero(Math.min(POR_TANDA, filtrados.length - visibles))} más · quedan{' '}
                      {numero(filtrados.length - visibles)}
                    </Button>
                  </Stack>
                ) : null}
              </CardContent>
            </Card>
          )}

          {/* ══ POR QUÉ NO SE AVISÓ ═══════════════════════════════════════
              El bloque de siempre, sin los nombres: ahora están arriba, sin
              tope y con su hora de corte al lado. Aquí se queda lo que este
              bloque sabe y la lista no: qué clase de candado saltó, a cuántos
              alcanzó y con qué cifras lo decidió el servidor. */}
          <Typography variant="h6" component="h2">
            Por qué no se avisó
          </Typography>
          {resumen.noAvisadas.length === 0 ? (
            <EstadoVacio
              titulo="Nada retenido"
              descripcion="Todas las ausencias avisables pasan los candados, o no hubo ausencias."
            />
          ) : (
            <Stack spacing={1.25}>
              {resumen.noAvisadas.map((b) => {
                // El mismo vocabulario que los chips de la lista de arriba: si
                // aquí se imprimiera la constante del dominio y allí el nombre
                // en castellano, nadie ataría un bloque con el otro.
                const s = situacionDe({ avisado: false, motivoRetencion: b.motivo });
                return (
                  <Card key={b.motivo} component="article">
                    <CardContent>
                      <Stack
                        direction="row"
                        spacing={1}
                        alignItems="center"
                        sx={{ flexWrap: 'wrap', gap: 0.75 }}
                      >
                        <Chip size="small" color={s.color} label={s.texto} />
                        <Typography sx={{ fontWeight: 700 }}>
                          {numero(b.cuantos)} {b.cuantos === 1 ? 'alumno' : 'alumnos'}
                        </Typography>
                      </Stack>
                      <Typography variant="body2" sx={{ mt: 0.75 }}>
                        {s.explicacion}
                      </Typography>
                      {/* La frase del servidor lleva las cifras del candado
                          concreto —qué puerta, qué porcentaje, qué umbral—.
                          Se enseña tal cual, no se reescribe. */}
                      <Typography
                        variant="body2"
                        sx={{ color: 'var(--ae-texto-tenue)', mt: 0.5 }}
                      >
                        {porQue.get(b.motivo) ?? b.detalle}
                      </Typography>
                    </CardContent>
                  </Card>
                );
              })}
            </Stack>
          )}

          {/* Los candados son configuración, no la tarea de las 8:30: van al
              final, debajo de la lista de llamadas. */}
          {puedeEncolar ? (
            <Card component="section">
              <CardContent>
                <Stack spacing={2}>
                  <Typography variant="h6" component="h2">
                    <LockOpenOutlinedIcon sx={{ mr: 1, verticalAlign: 'text-bottom' }} />
                    Candados de puertas
                  </Typography>
                  <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
                    Lectores que ya sabes que no funcionan. Se guardan para todo el colegio y se tienen
                    en cuenta cada vez que se revisa quién faltó: así, un lector descompuesto que ya
                    conoces no frena los avisos a las familias.
                  </Typography>
                  {puertasIgnoradas.length === 0 ? (
                    <Typography variant="body2">Ninguna puerta ignorada.</Typography>
                  ) : (
                    <Stack direction="row" flexWrap="wrap" gap={1}>
                      {puertasIgnoradas.map((id) => (
                        <Chip
                          key={id}
                          label={nombrePuerta(id)}
                          onDelete={() => quitarPuertaIgnorada(id)}
                          size="small"
                        />
                      ))}
                    </Stack>
                  )}
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ xs: 'stretch', sm: 'flex-start' }}>
                    <Autocomplete
                      sx={{ flex: 1, minWidth: { sm: 240 } }}
                      options={puertasDisponibles}
                      getOptionLabel={(p) => `${p.nombre} (${p.id.slice(0, 8)}…)`}
                      value={puertaNueva}
                      onChange={(_, v) => setPuertaNueva(v)}
                      renderInput={(params) => (
                        <TextField {...params} label="Agregar puerta" size="small" />
                      )}
                    />
                    <Button onClick={agregarPuertaIgnorada} disabled={!puertaNueva || ocupado} sx={{ width: { xs: '100%', sm: 'auto' } }}>
                      Agregar
                    </Button>
                    <Button
                      variant="contained"
                      startIcon={<SaveIcon />}
                      onClick={() => void guardarCandados()}
                      disabled={ocupado || !candadosSucios}
                      sx={{ width: { xs: '100%', sm: 'auto' } }}
                    >
                      Guardar candados
                    </Button>
                  </Stack>
                </Stack>
              </CardContent>
            </Card>
          ) : null}
        </Stack>
      ) : null}
    </Pagina>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   A QUIÉN LLAMAR

   El renglón que le faltaba a la lista de llamadas. La decisión —qué decir,
   cuándo callarse, qué número es marcable— vive en `_piezas/ausentes.ts` y se
   prueba sola; aquí solo se pinta.

   El objetivo táctil es de 44 px por lo mismo que en el expediente: esto se
   toca desde un teléfono, a las 8:30, con prisa.
   ══════════════════════════════════════════════════════════════════════════ */
function AQuienLlamar({
  ausente,
  hayQueLlamar,
}: {
  ausente: AusenteDelDia;
  hayQueLlamar: boolean;
}) {
  const llamada = aQuienLlamar(ausente);
  if (llamada.clase === null) return null;

  if (llamada.clase === 'NUMERO') {
    return (
      <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
        <Button
          size="small"
          startIcon={<PhoneOutlinedIcon />}
          href={`tel:${llamada.marcar}`}
          /* Relleno solo cuando de verdad hay que llamar. Con el chip «Ya
             avisado» al lado, un botón llamativo invita a telefonear a una
             familia que ya está enterada. */
          variant={hayQueLlamar ? 'outlined' : 'text'}
          sx={{ minHeight: 44, justifyContent: 'flex-start' }}
        >
          {/* Cifras tabulares: con dígitos de ancho propio, el nombre de cada renglón arrancaba en un sitio distinto
              (154 a 162 px: capataz `desalineado`). */}
          <span className="ae-cifras">{llamada.telefono}</span>
          <Typography component="span" variant="caption" sx={{ ml: 1, color: 'var(--ae-texto-suave)' }}>
            {llamada.nombre}
          </Typography>
        </Button>
      </Stack>
    );
  }

  return (
    <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
      {llamada.clase === 'SIN_TUTOR'
        ? 'Sin nadie a quien llamar: su expediente no tiene ningún adulto vinculado.'
        : `${llamada.nombre}${llamada.telefono ? ` · «${llamada.telefono}» no es un número marcable` : ' · sin teléfono capturado'}. Se arregla en su expediente.`}
    </Typography>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   BARRA DE FILTROS DE LA LISTA

   Buscar, nivel, grupo y «solo por llamar», más la descarga. En el teléfono
   se apilan: la directora filtra «por llamar» desde el pasillo.
   ══════════════════════════════════════════════════════════════════════════ */
function BarraDeFiltros({
  criterios,
  fijar,
  opciones,
  hayFiltros,
  limpiar,
  exportar,
  total,
  mostrando,
}: {
  criterios: CriteriosAusentes;
  fijar: (p: Partial<CriteriosAusentes>) => void;
  opciones: { niveles: string[]; grupos: string[]; haySinGrupo: boolean };
  hayFiltros: boolean;
  limpiar: () => void;
  exportar: () => void;
  total: number;
  mostrando: number;
}) {
  return (
    <Stack spacing={1.5} sx={{ mb: 2 }}>
      {/* En pantalla media los filtros bajan de renglón en vez de apretarse: con 184 px cada uno cabe su valor
          («Todos los ausentes») y el buscador no se queda en 14 px. */}
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} useFlexGap sx={{ flexWrap: { md: 'wrap' } }}>
        <TextField
          size="small"
          label="Buscar alumno, grupo o tutor"
          value={criterios.busqueda}
          onChange={(e) => fijar({ busqueda: e.target.value })}
          sx={{ flex: { md: '2 1 280px' }, minWidth: 0 }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
          }}
          inputProps={{ 'aria-label': 'Buscar en la lista de ausentes' }}
        />
        <TextField
          select
          size="small"
          label="Mostrar"
          value={criterios.llamada}
          onChange={(e) => fijar({ llamada: e.target.value as FiltroLlamada })}
          sx={{ flex: { md: '1 1 184px' }, minWidth: { md: 184 } }}
        >
          {OPCIONES_LLAMADA.map((o) => (
            <MenuItem key={o.valor} value={o.valor}>
              {o.etiqueta}
            </MenuItem>
          ))}
        </TextField>
        {opciones.niveles.length > 1 ? (
          <TextField
            select
            size="small"
            label="Nivel"
            SelectProps={{ displayEmpty: true }}
            InputLabelProps={{ shrink: true }}
            value={criterios.nivel}
            onChange={(e) => fijar({ nivel: e.target.value })}
            sx={{ flex: { md: '1 1 184px' }, minWidth: { md: 184 } }}
          >
            <MenuItem value="">Todos los niveles</MenuItem>
            {opciones.niveles.map((n) => (
              <MenuItem key={n} value={n}>
                {nivelLegible(n)}
              </MenuItem>
            ))}
          </TextField>
        ) : null}
        {opciones.grupos.length + (opciones.haySinGrupo ? 1 : 0) > 1 ? (
          <TextField
            select
            size="small"
            label="Grupo"
            SelectProps={{ displayEmpty: true }}
            InputLabelProps={{ shrink: true }}
            value={criterios.grupo}
            onChange={(e) => fijar({ grupo: e.target.value })}
            sx={{ flex: { md: '1 1 184px' }, minWidth: { md: 184 } }}
          >
            <MenuItem value="">Todos los grupos</MenuItem>
            {opciones.grupos.map((g) => (
              <MenuItem key={g} value={g}>
                {g}
              </MenuItem>
            ))}
            {opciones.haySinGrupo ? (
              <MenuItem value={SIN_GRUPO_FILTRO}>Sin grupo asignado</MenuItem>
            ) : null}
          </TextField>
        ) : null}
      </Stack>
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        flexWrap="wrap"
        useFlexGap
        spacing={1}
      >
        <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }} aria-live="polite">
          {hayFiltros
            ? `${numero(mostrando)} de ${numero(total)} ausentes con estos filtros`
            : `${numero(total)} ${total === 1 ? 'ausente' : 'ausentes'} · primero los que hay que llamar`}
        </Typography>
        <Stack direction="row" spacing={1}>
          {hayFiltros ? (
            <Button size="small" startIcon={<FilterAltOffIcon />} onClick={limpiar}>
              Quitar filtros
            </Button>
          ) : null}
          <Button
            size="small"
            variant="outlined"
            startIcon={<DownloadIcon />}
            onClick={exportar}
            disabled={mostrando === 0}
          >
            Descargar CSV
          </Button>
        </Stack>
      </Stack>
    </Stack>
  );
}
