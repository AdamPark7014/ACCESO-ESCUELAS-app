'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import GavelIcon from '@mui/icons-material/Gavel';
import HourglassTopIcon from '@mui/icons-material/HourglassTop';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import EventBusyIcon from '@mui/icons-material/EventBusy';
import TaskAltIcon from '@mui/icons-material/TaskAlt';
import type { SolicitudArcoConReloj, TipoArco } from '@escuela/dominio';
import { TIPOS_ARCO } from '@escuela/dominio';

import {
  Cargando,
  EstadoError,
  EstadoVacio,
  IrAlInicio,
  FilaKpis,
  Kpi,
  KpisEsqueleto,
  Pagina,
  Seccion,
  useAviso,
  useConfirmar,
  usePermisos,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import {
  esActaDeBorrado,
  gobiernoPrivacidad,
  listasPaginadas,
  portalFamilia,
} from '../../lib/api';

import { ESTADO_ARCO, TIPO_ARCO, fechaLarga, hoyIso, situacionDelPlazo } from './_piezas/arco';
import { Expediente } from './_piezas/expediente';
import { SeccionAviso, traerAvisoInicial, type AvisoInicial } from './_piezas/aviso';

/**
 * Privacidad — los derechos ARCO del plantel.
 *
 * ── Lo que había ──
 *
 * Una lista de tarjetas con cinco botones cada una y **cero confirmaciones**.
 * «Negar» mandaba un motivo inventado por la propia pantalla. «Ejecutar»
 * borraba el expediente de un menor con un clic, sin decir qué se borraba ni
 * qué se conservaba. El inventario de la constancia salía como
 * `JSON.stringify` en letra pequeña, y el plazo legal como dos fechas sueltas
 * en formato ISO sin decir de qué eran.
 *
 * ── Lo que hace esta ──
 *
 * Trata cada solicitud como lo que es: un expediente con un reloj que corre.
 * Arriba, cuántos plazos están en riesgo y cuántos ya vencieron. Debajo, los
 * expedientes abiertos primero y los cerrados al final. Cada acción
 * irreversible pasa por un diálogo que dice **qué va a pasar y qué se
 * conserva**, y las dos que dejan constancia legal —conceder y negar— exigen
 * el fundamento escrito, que es lo que acaba en el acta.
 *
 * ── Lo que se le añadió: el documento ──
 *
 * Faltaba lo primero que enseñaría un colegio si preguntara el INAI: el aviso
 * de privacidad sobre el que se apoya todo esto. Cada consentimiento guarda el
 * hash del aviso vigente al firmar (ADR-0005), o sea que el módulo ARCO vivía
 * encima de un documento que desde aquí no se podía ni leer. Ahora se lee, se
 * ve cuántas firmas siguen valiendo, y se puede publicar una versión nueva
 * sabiendo a cuántas familias obliga a volver a firmar. Todo eso vive en
 * `_piezas/aviso.tsx`; aquí solo se coloca.
 *
 * ── Lo que esta pantalla NO hace ──
 *
 * Calcular plazos. Los veinte y quince días hábiles, la prórroga por un
 * periodo igual y el umbral de riesgo salen de `escuela/dominio/arco.ts` en el
 * servidor y llegan resueltos en `reloj`. Aquí solo se compara una fecha con
 * hoy para saber si ya pasó. Un plazo legal recalculado en el navegador es un
 * plazo legal que puede discrepar del que el sistema aplicó.
 */

type Vista = 'abiertas' | 'riesgo' | 'cerradas' | 'todas';

interface AlumnoElegible {
  id: string;
  nombre: string;
  detalle: string;
}

export default function PrivacidadPage() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const tenantId = yo?.tenantId ?? null;

  const [solicitudes, setSolicitudes] = React.useState<SolicitudArcoConReloj[] | null>(null);
  const [descargo, setDescargo] = React.useState<string | null>(null);
  const [elegibles, setElegibles] = React.useState<AlumnoElegible[]>([]);
  const [error, setError] = React.useState<unknown>(null);
  const [vista, setVista] = React.useState<Vista>('abiertas');
  const [enVuelo, setEnVuelo] = React.useState<string | null>(null);

  // Formulario de presentación.
  const [alumno, setAlumno] = React.useState<AlumnoElegible | null>(null);
  const [tipo, setTipo] = React.useState<TipoArco>('ACCESO');
  const [presentando, setPresentando] = React.useState(false);

  // Un solo «hoy» para toda la pantalla: si cada tarjeta lo calculara, una
  // sesión abierta a medianoche podría pintar dos días distintos a la vez.
  const hoy = React.useMemo(() => hoyIso(), []);

  // El aviso de privacidad se pide junto con los expedientes: así la sección del aviso nace ya con su forma final.
  const [avisoInicial, setAvisoInicial] = React.useState<AvisoInicial | null>(null);

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setError(null);
    try {
      const [lista, legal, inicial] = await Promise.all([
        gobiernoPrivacidad.listar(tenantId),
        gobiernoPrivacidad.aviso(tenantId).catch(() => null),
        traerAvisoInicial(tenantId, permisos.puedeResolverArco).catch(() => null),
      ]);
      setAvisoInicial(inicial);
      setSolicitudes(lista);
      setDescargo(legal?.aviso ?? lista[0]?.aviso ?? null);
    } catch (e) {
      setError(e);
      setSolicitudes([]);
    }
  }, [tenantId, permisos.puedeResolverArco]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  /**
   * De quién se puede presentar una solicitud. El tutor solo por sus hijos; la
   * ventanilla, por cualquier alumno del plantel. Se pide UNA vez al entrar y
   * los fallos se tragan a propósito: no poder rellenar el desplegable no
   * puede impedir ver los expedientes que ya existen.
   */
  React.useEffect(() => {
    if (!tenantId) return;
    let vivo = true;

    async function traer(): Promise<AlumnoElegible[]> {
      if (permisos.esTutor) {
        const hijos = await portalFamilia.hijos(tenantId!, yo?.tutorId ?? null);
        return hijos.map((h) => ({
          id: h.id,
          nombre: h.persona.nombre,
          detalle: h.grupo?.nombre ?? 'sin grupo',
        }));
      }
      // Página a página (tope 500): el desplegable ARCO no necesita el padrón
      // entero de un golpe con tutores y consentimientos.
      const elegibles: AlumnoElegible[] = [];
      let pagina = 1;
      let total = Infinity;
      while (elegibles.length < total && pagina <= 20) {
        const sobre = await listasPaginadas.alumnos(tenantId!, {
          pagina,
          porPagina: 500,
          activo: true,
        });
        total = sobre.total;
        for (const a of sobre.lista) {
          elegibles.push({
            id: a.id,
            nombre: a.persona.nombre,
            detalle: `${a.grupo?.nombre ?? 'sin grupo'} · ${a.familia.nombre}`,
          });
        }
        if (sobre.lista.length === 0) break;
        pagina += 1;
      }
      return elegibles;
    }

    traer()
      .then((l) => {
        if (vivo) setElegibles(l);
      })
      .catch(() => {
        if (vivo) setElegibles([]);
      });

    return () => {
      vivo = false;
    };
  }, [tenantId, permisos.esTutor, yo?.tutorId]);

  /* ── Recuentos ─────────────────────────────────────────────────────────── */

  const conteos = React.useMemo(() => {
    const base = { abiertas: 0, riesgo: 0, vencidas: 0, cerradas: 0 };
    for (const s of solicitudes ?? []) {
      if (!ESTADO_ARCO[s.estado].abierta) {
        base.cerradas++;
        continue;
      }
      base.abiertas++;
      const p = situacionDelPlazo({
        estado: s.estado,
        respondidaEn: s.respondidaEn,
        ejecutadaEn: s.ejecutadaEn,
        prorrogaUsada: s.prorrogaUsada,
        reloj: s.reloj,
        hoy,
      });
      if (p.gravedad === 'vencido') base.vencidas++;
      else if (p.gravedad === 'en-riesgo') base.riesgo++;
    }
    return base;
  }, [solicitudes, hoy]);

  const visibles = React.useMemo(() => {
    const lista = solicitudes ?? [];
    if (vista === 'todas') return lista;
    return lista.filter((s) => {
      const abierta = ESTADO_ARCO[s.estado].abierta;
      if (vista === 'cerradas') return !abierta;
      if (vista === 'abiertas') return abierta;
      if (!abierta) return false;
      const g = situacionDelPlazo({
        estado: s.estado,
        respondidaEn: s.respondidaEn,
        ejecutadaEn: s.ejecutadaEn,
        prorrogaUsada: s.prorrogaUsada,
        reloj: s.reloj,
        hoy,
      }).gravedad;
      return g === 'en-riesgo' || g === 'vencido';
    });
  }, [solicitudes, vista, hoy]);

  /* ── Acciones ──────────────────────────────────────────────────────────── */

  async function ejecutarAccion(id: string, fn: () => Promise<unknown>, exito: string) {
    setEnVuelo(id);
    try {
      await fn();
      aviso.exito(exito);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setEnVuelo(null);
    }
  }

  async function presentar() {
    if (!tenantId || !alumno) return;
    const t = TIPO_ARCO[tipo];
    const r = await confirmar({
      titulo: `¿Registrar una solicitud de ${t.etiqueta.toLowerCase()}?`,
      descripcion: (
        <>
          Queda registrada hoy a nombre de <strong>{alumno.nombre}</strong>. Desde este momento
          empieza a correr el plazo de veinte días hábiles para responder al tutor. Registrarla no
          es concederla: la resolución es un acto aparte.
        </>
      ),
      textoConfirmar: 'Registrar solicitud',
    });
    if (!r.confirmado) return;

    setPresentando(true);
    try {
      await gobiernoPrivacidad.presentar(tenantId, { alumnoId: alumno.id, tipo });
      aviso.exito(`Solicitud de ${t.etiqueta.toLowerCase()} registrada para ${alumno.nombre}.`);
      setAlumno(null);
      setTipo('ACCESO');
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setPresentando(false);
    }
  }

  async function tramitar(s: SolicitudArcoConReloj) {
    if (!tenantId) return;
    await ejecutarAccion(
      s.id,
      () => gobiernoPrivacidad.tramite(tenantId, s.id),
      'La solicitud quedó en trámite. El plazo de respuesta sigue corriendo igual.',
    );
  }

  async function prorrogar(s: SolicitudArcoConReloj) {
    if (!tenantId) return;
    const r = await confirmar({
      titulo: '¿Ampliar el plazo de respuesta?',
      descripcion: (
        <>
          El plazo pasa de vencer el <strong>{fechaLarga(s.reloj.venceRespuesta)}</strong> a un
          periodo igual de veinte días hábiles más. La ley permite hacerlo{' '}
          <strong>una sola vez</strong> y obliga a avisar al tutor de la ampliación y de sus
          motivos.
        </>
      ),
      advertencia:
        'Después de esto ya no cabe otra prórroga para este expediente, y la nueva fecha la calcula el sistema en días hábiles.',
      textoConfirmar: 'Ampliar el plazo',
    });
    if (!r.confirmado) return;
    await ejecutarAccion(
      s.id,
      () => gobiernoPrivacidad.prorroga(tenantId, s.id),
      'Plazo ampliado. Avisa al tutor de la ampliación y de sus motivos.',
    );
  }

  async function resolver(s: SolicitudArcoConReloj, concedida: boolean) {
    if (!tenantId) return;
    const t = TIPO_ARCO[s.tipo];
    const quien = s.alumno?.persona.nombre ?? 'el alumno';

    const r = await confirmar({
      // «la acceso» no existe: «Acceso» es masculino y los otros tres tipos
      // femeninos. Anteponer «la solicitud de» concuerda con los cuatro, y de
      // paso llama al trámite igual que la bitácora.
      titulo: concedida
        ? `¿Conceder la solicitud de ${t.etiqueta.toLowerCase()}?`
        : `¿Negar la solicitud de ${t.etiqueta.toLowerCase()}?`,
      descripcion: concedida ? (
        <>
          Se responde al tutor que procede lo que pidió para <strong>{quien}</strong>. Conceder no
          ejecuta: después queda un plazo de quince días hábiles para hacerlo efectivo, y{' '}
          {t.destructiva
            ? 'la ejecución de una cancelación borra el expediente.'
            : 'la ejecución se registra como cumplida.'}
        </>
      ) : (
        <>
          Se responde al tutor que <strong>no</strong> procede lo que pidió para{' '}
          <strong>{quien}</strong>. La negativa cierra el expediente y hay que comunicársela por
          escrito.
        </>
      ),
      advertencia: concedida
        ? 'La resolución no se puede deshacer desde el panel: una vez respondida, la solicitud ya no admite otra respuesta.'
        : 'La ley exige que la negativa esté fundada y motivada, y el tutor puede acudir al INAI. Lo que escribas aquí es ese fundamento.',
      exigeMotivo: true,
      minimoMotivo: concedida ? 10 : 20,
      etiquetaMotivo: concedida ? 'Fundamento de la resolución' : 'Motivo de la negativa',
      textoConfirmar: concedida ? 'Conceder' : 'Negar',
    });
    if (!r.confirmado) return;

    await ejecutarAccion(
      s.id,
      () => gobiernoPrivacidad.resolver(tenantId, s.id, { concedida, motivo: r.motivo }),
      concedida
        ? 'Solicitud concedida. Queda pendiente ejecutarla dentro del plazo.'
        : 'Solicitud negada. Comunica por escrito el fundamento al tutor.',
    );
  }

  async function ejecutar(s: SolicitudArcoConReloj) {
    if (!tenantId) return;
    const t = TIPO_ARCO[s.tipo];
    const quien = s.alumno?.persona.nombre ?? 'el alumno';

    /**
     * No se pide motivo aquí aunque el diálogo sepa hacerlo: el endpoint de
     * ejecución no acepta ninguno y no hay dónde guardarlo. Pedir un texto que
     * se va a tirar es peor que no pedirlo — el fundamento se recogió al
     * conceder, que es donde el servidor sí lo persiste.
     */
    const r = await confirmar({
      titulo: t.destructiva
        ? `¿Borrar el expediente de ${quien}?`
        : `¿Marcar como cumplida la solicitud de ${t.etiqueta.toLowerCase()}?`,
      descripcion: t.destructiva ? (
        <>
          Se borran de esta plataforma el expediente de <strong>{quien}</strong>, su ficha de
          persona, sus consentimientos, sus registros de asistencia, sus cargos y sus permisos de
          puerta. Se intenta además borrar su ficha en Hik-Connect.
          <Box component="span" sx={{ display: 'block', mt: 1 }}>
            <strong>Se conservan a propósito dos cosas:</strong> la bitácora del panel y una
            constancia con los conteos de lo borrado y una huella de integridad. Son la prueba de
            que la cancelación se cumplió; sin ellas no habría forma de demostrarlo.
          </Box>
        </>
      ) : (
        <>
          Se deja registrado que la solicitud de {t.etiqueta.toLowerCase()} de{' '}
          <strong>{quien}</strong> quedó atendida. No se borra ningún dato.
        </>
      ),
      advertencia: t.destructiva
        ? 'Esto no se puede deshacer. Si el alumno vuelve al plantel habrá que darlo de alta desde cero, incluido el enrolamiento del rostro.'
        : undefined,
      destructivo: t.destructiva,
      textoConfirmar: t.destructiva ? 'Sí, borrar el expediente' : 'Marcar como cumplida',
    });
    if (!r.confirmado) return;

    setEnVuelo(s.id);
    try {
      const resultado = await gobiernoPrivacidad.ejecutar(tenantId, s.id);
      if (esActaDeBorrado(resultado)) {
        aviso.exito(
          resultado.hctBorrado
            ? 'Expediente borrado aquí y en Hik-Connect. La constancia queda en el expediente.'
            : 'Expediente borrado aquí. La ficha de Hik-Connect NO se pudo borrar: hay que hacerlo a mano.',
          'Cancelación ejecutada',
        );
      } else {
        aviso.exito('Solicitud marcada como cumplida.');
      }
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setEnVuelo(null);
    }
  }

  /* ── Pintura ───────────────────────────────────────────────────────────── */

  if (!permisos.puedeVerPrivacidad) return <IrAlInicio />;

  const cargando = solicitudes === null;
  const puedePresentar = permisos.esTutor || permisos.puedeResolverArco;

  return (
    <Pagina
      titulo="Privacidad"
      descripcion={
        permisos.esTutor
          ? 'Las solicitudes que has presentado sobre los datos de tus hijos, y en qué punto va cada una.'
          : 'Derechos ARCO del plantel: acceso, rectificación, cancelación y oposición. Cada expediente corre un plazo legal en días hábiles que calcula el sistema.'
      }
    >
      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}

      {/* Los plazos y los conteos son de quien atiende los expedientes; la familia solo ve el aviso y sus solicitudes. */}
      {!permisos.esTutor && (
      <FilaKpis>
        {cargando ? (
          <KpisEsqueleto n={4} />
        ) : (
          <>
            <Kpi
              etiqueta="Expedientes abiertos"
              valor={conteos.abiertas}
              ayuda={`de ${(solicitudes ?? []).length} en total`}
              icono={<HourglassTopIcon fontSize="small" />}
              href="#expedientes"
              etiquetaEnlace="Ver los expedientes"
              detalle="Recibidas, en trámite y concedidas pendientes de ejecutar. Un expediente negado o ya ejecutado no corre plazo."
            />
            <Kpi
              etiqueta="Con el plazo apretado"
              valor={conteos.riesgo}
              ayuda="quedan 5 días hábiles o menos"
              tono={conteos.riesgo > 0 ? 'aviso' : 'neutro'}
              icono={<WarningAmberIcon fontSize="small" />}
              href="#expedientes"
              etiquetaEnlace="Ver los de plazo apretado"
              detalle="El plazo se cuenta en días hábiles. Los festivos oficiales no se descuentan, así que el aviso llega antes de tiempo, nunca después."
            />
            <Kpi
              etiqueta="Fuera de plazo"
              valor={conteos.vencidas}
              ayuda={conteos.vencidas > 0 ? 'hay que responder ya' : 'ninguno vencido'}
              tono={conteos.vencidas > 0 ? 'peligro' : 'exito'}
              icono={<EventBusyIcon fontSize="small" />}
              href="#expedientes"
              etiquetaEnlace="Ver los fuera de plazo"
              detalle="La fecha límite ya pasó. Responder tarde no cierra el incumplimiento, pero lo acota."
            />
            <Kpi
              etiqueta="Expedientes cerrados"
              valor={conteos.cerradas}
              ayuda="negados o ya ejecutados"
              icono={<TaskAltIcon fontSize="small" />}
              href="#expedientes"
              etiquetaEnlace="Ver los cerrados"
            />
          </>
        )}
      </FilaKpis>
      )}

      {/* La primera vez, UN solo bloque en lugar del resto: el descargo, el aviso de privacidad, el formulario y los
          expedientes dependen de lo que llega, y al llegar empujaban lo de debajo (CLS 0.10 a 1366). */}
      {cargando ? (
        <Cargando etiqueta="Cargando los expedientes…" alto={520} />
      ) : (
        <>
        {descargo && !permisos.esTutor && (
          <Alert severity="info" icon={<GavelIcon />}>
            <AlertTitle>Qué es y qué no es este módulo</AlertTitle>
            {descargo}
          </Alert>
        )}

        {/**
         * El aviso va aquí y no al final por orden de lectura: primero qué es
         * este módulo, después el documento del que cuelga todo, y solo entonces
         * los expedientes. Publicar lo puede hacer el mismo conjunto que resuelve
         * un ARCO —`@Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')` en
         * `privacidad.controller.ts`— y por eso se reutiliza `puedeResolverArco`
         * en vez de inventar una capacidad paralela que pueda desincronizarse.
         * Si algún día los dos conjuntos se separan en la API, esto se parte en
         * dos capacidades en `components/ui/permisos.ts`.
         */}
        {tenantId && (
          <SeccionAviso
            tenantId={tenantId}
            puedePublicar={permisos.puedeResolverArco}
            esTutor={permisos.esTutor}
            inicial={avisoInicial}
          />
        )}

        {puedePresentar && (
          <Seccion
            titulo={permisos.esTutor ? 'Hacer una solicitud' : 'Registrar una solicitud'}
            descripcion={
              permisos.esTutor
                ? 'Presenta una solicitud sobre los datos de uno de tus hijos.'
                : 'Para cuando el tutor la presenta en la ventanilla del colegio. Recibirla no es concederla.'
            }
          >
            <Card component="form" onSubmit={(e) => { e.preventDefault(); void presentar(); }}>
              <CardContent>
                <Box
                  sx={{
                    display: 'grid',
                    gap: 2,
                    gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 2fr) minmax(0, 2fr) auto' },
                    alignItems: 'start',
                  }}
                >
                  <Autocomplete
                    options={elegibles}
                    value={alumno}
                    onChange={(_, v) => setAlumno(v)}
                    getOptionLabel={(o) => o.nombre}
                    isOptionEqualToValue={(a, b) => a.id === b.id}
                    noOptionsText="Ningún alumno con ese nombre"
                    renderOption={(props, o) => (
                      <li {...props} key={o.id}>
                        <Box>
                          <Typography variant="body2">{o.nombre}</Typography>
                          <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                            {o.detalle}
                          </Typography>
                        </Box>
                      </li>
                    )}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        label={permisos.esTutor ? 'Hijo' : 'Alumno'}
                        required
                        helperText={
                          elegibles.length === 0
                            ? 'No hay alumnos disponibles para tu cuenta.'
                            : 'Escribe para buscar por nombre.'
                        }
                      />
                    )}
                  />

                  <TextField
                    select
                    label={permisos.esTutor ? 'Qué quieres pedir' : 'Qué pide el tutor'}
                    value={tipo}
                    onChange={(e) => setTipo(e.target.value as TipoArco)}
                    helperText={permisos.esTutor ? TIPO_ARCO[tipo].paraFamilia : TIPO_ARCO[tipo].resumen}
                  >
                    {TIPOS_ARCO.map((t) => (
                      <MenuItem key={t} value={t}>
                        {TIPO_ARCO[t].etiqueta}
                      </MenuItem>
                    ))}
                  </TextField>

                  <Button
                    type="submit"
                    variant="contained"
                    disabled={presentando || !alumno}
                    sx={{ mt: { md: 1 } }}
                  >
                    {permisos.esTutor ? (presentando ? 'Enviando…' : 'Enviar') : presentando ? 'Registrando…' : 'Registrar'}
                  </Button>
                </Box>
              </CardContent>
            </Card>
          </Seccion>
        )}

        <Seccion
          id="expedientes"
          titulo={permisos.esTutor ? 'Tus solicitudes' : 'Expedientes'}
          descripcion="De la más reciente a la más antigua."
          acciones={
            <ToggleButtonGroup
              size="small"
              exclusive
              value={vista}
              onChange={(_, v: Vista | null) => v && setVista(v)}
              aria-label={permisos.esTutor ? 'Qué solicitudes ver' : 'Qué expedientes ver'}
              // Los cuatro botones en fila miden 460 px y el teléfono tiene 375:
              // sin esto la página entera se desplazaba en horizontal, que es el
              // único desbordamiento que quedaba en las nueve pantallas. El
              // `Stack` de `Seccion` no envuelve, así que envuelve el grupo.
              sx={{
                flexWrap: 'wrap',
                maxWidth: '100%',
                // Al envolver, MUI deja las esquinas redondeadas solo en el
                // primero y el último del grupo; en dos filas eso pinta un
                // renglón con las cuatro esquinas rectas. Se redondean todos.
                '& .MuiToggleButtonGroup-grouped': {
                  borderRadius: 'var(--ae-radio-sm)',
                  border: '1px solid var(--ae-borde)',
                },
              }}
            >
              <ToggleButton value="abiertas">{permisos.esTutor ? 'Abiertas' : 'Abiertos'} ({conteos.abiertas})</ToggleButton>
              <ToggleButton value="riesgo">
                Urgentes ({conteos.riesgo + conteos.vencidas})
              </ToggleButton>
              <ToggleButton value="cerradas">{permisos.esTutor ? 'Cerradas' : 'Cerrados'} ({conteos.cerradas})</ToggleButton>
              <ToggleButton value="todas">{permisos.esTutor ? 'Todas' : 'Todos'}</ToggleButton>
            </ToggleButtonGroup>
          }
        >
          {cargando ? (
            <Stack spacing={2}>
              <Cargando etiqueta="Cargando expedientes…" alto={140} />
              <Cargando alto={140} />
            </Stack>
          ) : visibles.length === 0 ? (
            <EstadoVacio
              titulo={
                (solicitudes ?? []).length === 0
                  ? permisos.esTutor
                    ? 'No has hecho ninguna solicitud'
                    : 'Ninguna solicitud presentada'
                  : 'Nada en este filtro'
              }
              descripcion={
                (solicitudes ?? []).length === 0
                  ? permisos.esTutor
                    ? 'Cuando mandes una, aquí verás en qué va y para cuándo te contesta el colegio.'
                    : 'Todavía no ha llegado ninguna solicitud de acceso, rectificación, cancelación u oposición. Cuando llegue una, aquí empieza a correr su plazo.'
                  : 'Cambia el filtro para ver el resto.'
              }
              icono={<GavelIcon />}
              accion={
                (solicitudes ?? []).length > 0 ? (
                  <Button variant="outlined" onClick={() => setVista('todas')}>
                    Ver todos
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Stack spacing={2}>
              {visibles.map((s) => (
                <Expediente
                  key={s.id}
                  solicitud={s}
                  hoy={hoy}
                  puedeResolver={permisos.puedeResolverArco}
                  paraFamilia={permisos.esTutor}
                  ocupada={enVuelo === s.id}
                  onTramitar={() => void tramitar(s)}
                  onProrrogar={() => void prorrogar(s)}
                  onResolver={(concedida) => void resolver(s, concedida)}
                  onEjecutar={() => void ejecutar(s)}
                />
              ))}
            </Stack>
          )}
        </Seccion>
        </>
      )}
    </Pagina>
  );
}
