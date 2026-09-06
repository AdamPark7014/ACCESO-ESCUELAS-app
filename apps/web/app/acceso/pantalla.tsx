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
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined';
import FaceRetouchingNaturalIcon from '@mui/icons-material/FaceRetouchingNatural';
import FilterAltOffIcon from '@mui/icons-material/FilterAltOff';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import MeetingRoomOutlinedIcon from '@mui/icons-material/MeetingRoomOutlined';
import QrCode2Icon from '@mui/icons-material/QrCode2';
import SearchIcon from '@mui/icons-material/Search';
import SensorsOffIcon from '@mui/icons-material/SensorsOff';
import SyncIcon from '@mui/icons-material/Sync';
import type { SaludPuerta, SentidoPaso, SitioConPuertas } from '@escuela/dominio';

import {
  Cargando,
  EstadoError,
  EstadoVacio,
  EtiquetaAcceso,
  FilaKpis,
  Iniciales,
  Kpi,
  KpisEsqueleto,
  Pagina,
  Seccion,
  Tabla,
  useAviso,
  usePermisos,
  type EstadoAcceso,
  type GridColDef,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import {
  enrolamientoFacial,
  esProhibido,
  type NivelDeAccesoConAsignados,
  type VeredictoFacial,
} from '../../lib/api';
import { numero } from '../../lib/formato';

import { VentanaPuertas, VentanaQr } from './_piezas/credenciales';
import { NIVELES_FILTRO, VISTAS, filtrar, useFiltros } from './_piezas/filtros';
import { FlujoDeEnrolamiento } from './_piezas/flujo-enrolamiento';
import {
  construirPadron,
  contar,
  gruposDelPadron,
  nivelLegible,
  TEXTO_ESTADO,
  type EstadoRostro,
  type FilaAlumno,
} from './_piezas/padron';
import { InventarioDePuertas, LectoresEnSilencio } from './_piezas/puertas';

/**
 * Acceso y enrolamiento — quién puede cruzar el torniquete y con qué.
 *
 * ── Los dos males de la pantalla anterior ──
 *
 * **1. Una tarjeta gigante por alumno, sin buscar ni paginar.** Con los 202
 * alumnos sembrados eran 202 tarjetas apiladas y siete controles en cada una.
 * Encontrar a alguien concreto era desplazarse hasta verlo pasar.
 *
 * **2. Una petición de consentimiento por alumno, al entrar.** Un
 * `Promise.all` sobre la lista entera: 202 peticiones contra un techo de 120
 * por minuto. La pantalla se autolimitaba sola —la API cortaba en la 120— y
 * los alumnos rechazados por el limitador aparecían como «bloqueados» sin
 * estarlo, que es peor que no enseñar nada.
 *
 * ── Cómo quedó ──
 *
 * Cinco peticiones fijas al entrar, no una por alumno: padrón, pendientes del
 * ciclo, niveles, inventario y salud de lectores. El estado del rostro de los
 * 202 se deriva de lo que ya vino en el padrón (ver `_piezas/padron.ts`), y el
 * veredicto de verdad se pide **una vez, del alumno elegido**, dentro del
 * flujo de enrolamiento.
 *
 * La lista es una tabla con buscador, filtro de grupo y de nivel, y paginador.
 * Las puertas siguen siendo tarjetas a propósito: ahí cada fila es una ficha
 * con su propio control, que es el caso donde el primitivo `Tabla` dice
 * expresamente que no se use.
 *
 * ── Lo que esta pantalla nunca hará ──
 *
 * Guardar una foto. La del enrolamiento viaja al proveedor y se descarta
 * (ADR-0005); en el colegio queda la fecha y el ciclo. Y en las listas se
 * pintan iniciales, nunca la cara de un menor.
 */

/** El estado del rostro traducido al semáforo de acceso del sistema de diseño. */
const PINTA: Record<EstadoRostro, EstadoAcceso> = {
  AL_DIA: 'permitido',
  PENDIENTE: 'retardo',
  SIN_AUTORIZACION: 'denegado',
  BAJA: 'silencioso',
};

export function PantallaAcceso() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const { filtros, busquedaEnVivo, escribirBusqueda, fijar, limpiar, hayFiltros } = useFiltros();
  const tenantId = yo?.tenantId ?? null;

  /**
   * Enrolar, firmar en ventanilla, espejar niveles y sincronizar el inventario
   * son todos `@Roles('ADMIN', 'DIRECTOR')` en `escuela.controller.ts` y
   * `plataforma.controller.ts`. `usePermisos` no tiene una capacidad para
   * «enrolar» y `components/ui/permisos.ts` es de F1-SISTEMA, así que se deriva
   * aquí de la que sí existe y significa lo mismo: quien gestiona alumnos.
   */
  const puedeEnrolar = permisos.puedeGestionarAlumnos;

  // ── Lo que se pide, y solo se pide, al entrar ────────────────────────────
  const [alumnos, setAlumnos] = React.useState<import('../../lib/api').AlumnoParaEnrolar[]>([]);
  const [pendientes, setPendientes] = React.useState<Set<string>>(new Set());
  const [cicloVigenteId, setCicloVigenteId] = React.useState<string | null>(null);
  const [cicloNombre, setCicloNombre] = React.useState<string | null>(null);
  const [niveles, setNiveles] = React.useState<NivelDeAccesoConAsignados[]>([]);
  const [sitios, setSitios] = React.useState<SitioConPuertas[]>([]);
  const [salud, setSalud] = React.useState<SaludPuerta[]>([]);

  const [cargando, setCargando] = React.useState(true);
  const [errorPadron, setErrorPadron] = React.useState<unknown>(null);

  /**
   * Los veredictos que el flujo ya consultó, de uno en uno. Sirven para que la
   * tabla suba de «según el registro del colegio» a «confirmado con el
   * servidor» en las filas por las que alguien ya pasó. Nunca se rellena en
   * bloque: ese era exactamente el fallo de la pantalla anterior.
   */
  const [confirmados, setConfirmados] = React.useState<Map<string, VeredictoFacial>>(new Map());

  // ── Acciones, cada una con su propio estado ──────────────────────────────
  // Un solo booleano de carga deshabilitaba TODOS los botones de la página a
  // la vez: pedir un QR dejaba muerto el desplegable de sentido de una puerta
  // que no tenía nada que ver.
  const [sincronizando, setSincronizando] = React.useState(false);
  const [espejando, setEspejando] = React.useState(false);

  // ── Ventanas ─────────────────────────────────────────────────────────────
  const [flujoAbierto, setFlujoAbierto] = React.useState(false);
  const [paraEnrolar, setParaEnrolar] = React.useState<FilaAlumno | null>(null);
  const [paraQr, setParaQr] = React.useState<FilaAlumno | null>(null);
  const [paraPuertas, setParaPuertas] = React.useState<FilaAlumno | null>(null);

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setCargando(true);
    setErrorPadron(null);

    // Cinco peticiones. Cinco, con doscientos alumnos o con dos mil.
    const [padron, pendientesDelCiclo, nivelesLocales, inventario, lectores] =
      await Promise.allSettled([
        enrolamientoFacial.padron(tenantId),
        enrolamientoFacial.pendientesDelCiclo(tenantId),
        enrolamientoFacial.niveles(tenantId),
        enrolamientoFacial.inventario(),
        enrolamientoFacial.saludDeLectores(),
      ]);

    // El padrón es lo único sin lo que la pantalla no tiene nada que enseñar.
    if (padron.status === 'fulfilled') setAlumnos(padron.value);
    else setErrorPadron(padron.reason);

    // El resto degrada: un 403 aquí recorta la pantalla, no la tumba. A
    // RECEPCION le falta el padrón; a DOCENTE, los pendientes del ciclo.
    if (pendientesDelCiclo.status === 'fulfilled') {
      setPendientes(new Set(pendientesDelCiclo.value.alumnos.map((a) => a.id)));
      setCicloVigenteId(pendientesDelCiclo.value.ciclo?.id ?? null);
      setCicloNombre(pendientesDelCiclo.value.ciclo?.nombre ?? null);
    } else {
      setPendientes(new Set());
      setCicloVigenteId(null);
      setCicloNombre(null);
    }
    setNiveles(nivelesLocales.status === 'fulfilled' ? nivelesLocales.value : []);
    setSitios(inventario.status === 'fulfilled' ? inventario.value : []);
    setSalud(lectores.status === 'fulfilled' ? lectores.value : []);

    setCargando(false);
  }, [tenantId]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  // ── Derivados ────────────────────────────────────────────────────────────
  const filas = React.useMemo(
    () => construirPadron({ alumnos, pendientes, cicloVigenteId, niveles }),
    [alumnos, pendientes, cicloVigenteId, niveles],
  );
  const grupos = React.useMemo(() => gruposDelPadron(filas), [filas]);
  const totales = React.useMemo(() => contar(filas), [filas]);
  const visibles = React.useMemo(() => filtrar(filas, filtros), [filas, filtros]);
  // El buscador del flujo ofrece solo activos: enrolar a alguien dado de baja
  // no tiene sentido y la API lo dejaría pasar igual.
  const enrolables = React.useMemo(() => filas.filter((f) => f.activo), [filas]);
  const lectoresMudos = salud.filter((p) => p.estado !== 'ACTIVA').length;

  const recordarVeredicto = React.useCallback((alumnoId: string, v: VeredictoFacial) => {
    setConfirmados((prev) => new Map(prev).set(alumnoId, v));
  }, []);

  // ── Acciones de cabecera ─────────────────────────────────────────────────
  async function sincronizarInventario() {
    if (!tenantId) return;
    setSincronizando(true);
    try {
      await enrolamientoFacial.sincronizarInventario(tenantId);
      aviso.exito('Sitios y puertas copiados desde Hik-Connect.');
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setSincronizando(false);
    }
  }

  async function espejarNiveles() {
    if (!tenantId) return;
    setEspejando(true);
    try {
      const out = await enrolamientoFacial.espejarNiveles(tenantId);
      setNiveles(out.locales);
      aviso.exito(
        out.upserts === 1
          ? 'Se copió 1 nivel de acceso desde Hik-Connect.'
          : `Se copiaron ${numero(out.upserts)} niveles de acceso desde Hik-Connect.`,
      );
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setEspejando(false);
    }
  }

  function cambiarSentido(puertaId: string, sentido: SentidoPaso) {
    setSitios((prev) =>
      prev.map((s) => ({
        ...s,
        puertas: s.puertas.map((p) => (p.id === puertaId ? { ...p, sentido } : p)),
      })),
    );
  }

  // ── Columnas ─────────────────────────────────────────────────────────────
  const columnas: GridColDef<FilaAlumno>[] = [
    {
      field: 'nombre',
      headerName: 'Alumno',
      flex: 1,
      minWidth: 210,
      renderCell: (p) => (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
          {/* Iniciales, nunca una fotografía: aquí no hay caras de menores. */}
          <Iniciales nombre={p.row.nombre} tamano={28} />
          <Typography variant="body2" noWrap>
            {p.row.nombre}
          </Typography>
        </Stack>
      ),
    },
    { field: 'grupo', headerName: 'Grupo', width: 150 },
    {
      field: 'nivel',
      headerName: 'Nivel',
      width: 130,
      renderCell: (p) => nivelLegible(p.row.nivel),
    },
    {
      field: 'gravedad',
      headerName: 'Rostro',
      width: 190,
      align: 'left',
      headerAlign: 'left',
      // Se ordena por gravedad, no por alfabeto: al pulsar la cabecera sube lo
      // que hay que atender, que es a lo que se viene.
      renderCell: (p) => {
        const confirmado = confirmados.get(p.row.id);
        return (
          <Tooltip
            title={
              confirmado
                ? confirmado.permitido
                  ? 'Comprobado en esta sesión: la autorización está vigente.'
                  : `Comprobado en esta sesión: ${p.row.detalle}`
                : p.row.detalle
            }
          >
            <span>
              <EtiquetaAcceso
                estado={PINTA[p.row.estado]}
                texto={TEXTO_ESTADO[p.row.estado]}
              />
            </span>
          </Tooltip>
        );
      },
    },
    {
      field: 'credencialAlterna',
      headerName: 'Credencial alterna',
      width: 170,
      renderCell: (p) =>
        p.row.sinAlternativaEnPreescolar ? (
          <Tooltip title="La terminal facial no alcanza a un niño de 1.15 m. Sin QR ni tarjeta, este alumno no puede entrar solo.">
            <Chip size="small" color="warning" label="Preescolar sin QR" />
          </Tooltip>
        ) : p.row.credencialAlterna ? (
          <Chip size="small" variant="outlined" label="QR o tarjeta" />
        ) : (
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
            —
          </Typography>
        ),
    },
    {
      field: 'conNivelDeAcceso',
      headerName: 'Puertas',
      width: 120,
      renderCell: (p) =>
        p.row.conNivelDeAcceso ? (
          <Chip size="small" variant="outlined" label="Asignadas" />
        ) : (
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
            Sin asignar
          </Typography>
        ),
    },
    {
      field: 'id',
      headerName: 'Acciones',
      width: 140,
      sortable: false,
      renderCell: (p) => (
        <Stack direction="row" spacing={0.25}>
          <Tooltip title={p.row.activo ? 'Enrolar el rostro' : 'Está dado de baja'}>
            <span>
              <IconButton
                size="small"
                aria-label={`Enrolar el rostro de ${p.row.nombre}`}
                disabled={!puedeEnrolar || !p.row.activo}
                onClick={() => {
                  setParaEnrolar(p.row);
                  setFlujoAbierto(true);
                }}
              >
                <FaceRetouchingNaturalIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Credencial QR (se emite una vez)">
            <span>
              <IconButton
                size="small"
                aria-label={`Credencial QR de ${p.row.nombre}`}
                disabled={!puedeEnrolar}
                onClick={() => setParaQr(p.row)}
              >
                <QrCode2Icon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Qué puertas puede abrir">
            <span>
              <IconButton
                size="small"
                aria-label={`Puertas de ${p.row.nombre}`}
                onClick={() => setParaPuertas(p.row)}
              >
                <MeetingRoomOutlinedIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
        </Stack>
      ),
    },
  ];

  // ── Pintura ──────────────────────────────────────────────────────────────
  if (!tenantId) {
    return (
      <Pagina titulo="Acceso y enrolamiento">
        <Alert severity="warning">
          <AlertTitle>Tu sesión no está ligada a ningún plantel</AlertTitle>
          Esta pantalla trabaja siempre sobre un colegio concreto. Entra con un usuario de
          escuela.
        </Alert>
      </Pagina>
    );
  }

  return (
    <Pagina
      titulo="Acceso y enrolamiento"
      descripcion={
        <>
          Quién puede cruzar el torniquete y con qué credencial. El navegador nunca habla con
          Hikvision: todo pasa por nuestra API. La foto del enrolamiento se descarta después de
          enviarla y en el colegio no queda ninguna imagen de ningún menor.
        </>
      }
      acciones={
        <>
          {permisos.puedeConfigurarPuertas && (
            <Tooltip title="Copia los niveles de acceso definidos en Hik-Connect. Sin ellos no se le pueden asignar puertas a nadie.">
              <span>
                <Button
                  variant="outlined"
                  startIcon={<BadgeOutlinedIcon />}
                  disabled={espejando}
                  onClick={() => void espejarNiveles()}
                >
                  {espejando ? 'Copiando niveles…' : 'Copiar niveles de acceso'}
                </Button>
              </span>
            </Tooltip>
          )}
          {permisos.puedeConfigurarPuertas && (
            <Tooltip title="Vuelve a leer sitios y puertas desde Hik-Connect.">
              <span>
                <Button
                  variant="outlined"
                  startIcon={<SyncIcon />}
                  disabled={sincronizando}
                  onClick={() => void sincronizarInventario()}
                >
                  {sincronizando ? 'Sincronizando…' : 'Sincronizar puertas'}
                </Button>
              </span>
            </Tooltip>
          )}
          {puedeEnrolar && (
            <Button
              variant="contained"
              startIcon={<FaceRetouchingNaturalIcon />}
              disabled={cargando || alumnos.length === 0}
              onClick={() => {
                setParaEnrolar(null);
                setFlujoAbierto(true);
              }}
            >
              Enrolar un rostro
            </Button>
          )}
        </>
      }
    >
      {errorPadron != null && (
        <EstadoError
          error={errorPadron}
          onReintentar={esProhibido(errorPadron) ? undefined : () => void cargar()}
        />
      )}

      <LectoresEnSilencio salud={salud} />

      {/* ── Indicadores ─────────────────────────────────────────────────── */}
      <FilaKpis>
        {cargando ? (
          <KpisEsqueleto n={4} />
        ) : (
          <>
            <Kpi
              etiqueta="Rostro al día"
              valor={numero(totales.alDia)}
              ayuda={`de ${numero(totales.activos)} alumnos activos`}
              tono="permitido"
              icono={<FaceRetouchingNaturalIcon />}
              detalle="Autorizados por su tutor y con el rostro tomado en el ciclo vigente. Es el estado en el que el torniquete les abre solo con la cara."
            />
            <Kpi
              etiqueta="Sin autorización del tutor"
              valor={numero(totales.sinAutorizacion)}
              ayuda="no se les puede tomar el rostro"
              tono="denegado"
              icono={<LockOutlinedIcon />}
              detalle="El rostro de un menor es dato biométrico: sin autorización escrita del tutor, la API rechaza el enrolamiento y hace bien. Entran con credencial alterna."
            />
            <Kpi
              etiqueta="Rostro pendiente"
              valor={numero(totales.pendientes)}
              ayuda={cicloNombre ? `de renovar en ${cicloNombre}` : 'de tomar en este ciclo'}
              tono="retardo"
              icono={<BadgeOutlinedIcon />}
              detalle="Tienen la autorización, pero el rostro no está tomado en el ciclo vigente. No es una alarma: mientras tanto pasan con su QR o su tarjeta."
            />
            <Kpi
              etiqueta="Lectores en silencio"
              valor={numero(lectoresMudos)}
              ayuda={
                lectoresMudos === 0
                  ? 'todos los torniquetes reportan'
                  : 'revísalos antes de fiarte de la asistencia'
              }
              tono={lectoresMudos === 0 ? 'exito' : 'peligro'}
              icono={<SensorsOffIcon />}
              detalle="Un lector muerto y un día sin faltas se ven igual en el reporte. Solo se marcan cuando el resto del plantel sí está registrando pasos."
            />
          </>
        )}
      </FilaKpis>

      {/* ── Aviso de re-enrolamiento por ciclo ──────────────────────────── */}
      {totales.pendientes > 0 && cicloNombre && (
        <Alert severity="warning">
          <AlertTitle>
            {totales.pendientes === 1
              ? 'Un alumno tiene el rostro pendiente de este ciclo'
              : `${numero(totales.pendientes)} alumnos tienen el rostro pendiente de este ciclo`}
          </AlertTitle>
          <Typography variant="body2">
            El rostro de un menor cambia y el reconocimiento se degrada solo, así que caduca al
            cambiar de ciclo escolar (ahora, {cicloNombre}). Mientras no se vuelva a tomar,
            entran con su credencial alterna.
          </Typography>
          <Button
            size="small"
            sx={{ mt: 1 }}
            onClick={() => fijar({ vista: 'pendientes' })}
          >
            Ver solo esos alumnos
          </Button>
        </Alert>
      )}

      {totales.sinAlternativaEnPreescolar > 0 && (
        <Alert severity="warning">
          <AlertTitle>
            {totales.sinAlternativaEnPreescolar === 1
              ? 'Un alumno de preescolar no tiene QR ni tarjeta'
              : `${numero(totales.sinAlternativaEnPreescolar)} alumnos de preescolar no tienen QR ni tarjeta`}
          </AlertTitle>
          <Typography variant="body2">
            La terminal facial no cubre el metro quince de un niño de preescolar. Enrolar el
            rostro no basta: sin credencial alterna, ese alumno no puede entrar solo.
          </Typography>
        </Alert>
      )}

      {/* ── Alumnos ─────────────────────────────────────────────────────── */}
      <Seccion
        titulo="Alumnos"
        descripcion={
          <>
            {numero(visibles.length)} de {numero(filas.length)} alumnos. El estado del rostro
            sale del registro del colegio; la autorización de verdad se vuelve a comprobar
            al empezar a enrolar a alguien.
          </>
        }
      >
        <Card component="search" aria-label="Filtros del padrón">
          <CardContent>
            <Box
              sx={{
                display: 'grid',
                gap: 2,
                gridTemplateColumns: {
                  xs: '1fr',
                  sm: 'repeat(2, minmax(0, 1fr))',
                  lg: 'repeat(4, minmax(0, 1fr))',
                },
              }}
            >
              <TextField
                size="small"
                label="Buscar alumno"
                fullWidth
                value={busquedaEnVivo}
                onChange={(e) => escribirBusqueda(e.target.value)}
                InputProps={{ startAdornment: <SearchIcon fontSize="small" sx={{ mr: 1 }} /> }}
                helperText="Sin acentos también encuentra"
              />

              <TextField
                select
                size="small"
                label="Grupo"
                fullWidth
                // Sin `displayEmpty` MUI pinta el campo en blanco cuando el
                // valor es `''`, y un filtro en blanco parece un filtro roto.
                SelectProps={{ displayEmpty: true }}
                InputLabelProps={{ shrink: true }}
                value={grupos.some((g) => g.id === filtros.grupoId) ? filtros.grupoId : ''}
                onChange={(e) => fijar({ grupoId: e.target.value })}
              >
                <MenuItem value="">Todos los grupos</MenuItem>
                {grupos.map((g) => (
                  <MenuItem key={g.id} value={g.id}>
                    {g.nombre}
                  </MenuItem>
                ))}
              </TextField>

              <TextField
                select
                size="small"
                label="Nivel"
                fullWidth
                SelectProps={{ displayEmpty: true }}
                InputLabelProps={{ shrink: true }}
                value={filtros.nivel}
                onChange={(e) => fijar({ nivel: e.target.value })}
              >
                <MenuItem value="">Todos los niveles</MenuItem>
                {NIVELES_FILTRO.map((n) => (
                  <MenuItem key={n.valor} value={n.valor}>
                    {n.etiqueta}
                  </MenuItem>
                ))}
              </TextField>

              <TextField
                select
                size="small"
                label="Mostrar"
                fullWidth
                value={filtros.vista}
                onChange={(e) => fijar({ vista: e.target.value })}
              >
                {VISTAS.map((v) => (
                  <MenuItem key={v.valor} value={v.valor}>
                    {v.etiqueta}
                  </MenuItem>
                ))}
              </TextField>
            </Box>

            {hayFiltros && (
              <Button
                size="small"
                startIcon={<FilterAltOffIcon />}
                sx={{ mt: 2 }}
                onClick={limpiar}
              >
                Quitar los filtros
              </Button>
            )}
          </CardContent>
        </Card>

        <Tabla
          filas={visibles}
          columnas={columnas}
          cargando={cargando}
          etiqueta="Alumnos y estado de su rostro"
          porPagina={25}
          vacio={{
            titulo: hayFiltros ? 'Ningún alumno con esos filtros' : 'Sin alumnos en el plantel',
            descripcion: hayFiltros
              ? 'Prueba con menos filtros o busca por otro trozo del nombre.'
              : 'Todavía no hay nadie dado de alta. Los alumnos se crean en la pantalla de Alumnos.',
            accion: hayFiltros ? (
              <Button variant="outlined" startIcon={<FilterAltOffIcon />} onClick={limpiar}>
                Quitar los filtros
              </Button>
            ) : undefined,
          }}
        />
      </Seccion>

      {/* ── Puertas ─────────────────────────────────────────────────────── */}
      <Seccion
        titulo="Puertas y lectores"
        descripcion="El sentido de cada torniquete se decide aquí: Hik-Connect no lo reporta, y de él depende que la asistencia distinga una entrada de una salida."
      >
        {cargando ? (
          <Cargando etiqueta="Cargando el inventario de puertas…" />
        ) : (
          <InventarioDePuertas
            sitios={sitios}
            salud={salud}
            puedeConfigurar={permisos.puedeConfigurarPuertas}
            onCambio={cambiarSentido}
            accionSincronizar={
              permisos.puedeConfigurarPuertas ? (
                <Button
                  variant="contained"
                  startIcon={<SyncIcon />}
                  disabled={sincronizando}
                  onClick={() => void sincronizarInventario()}
                >
                  {sincronizando ? 'Sincronizando…' : 'Sincronizar puertas'}
                </Button>
              ) : undefined
            }
          />
        )}
      </Seccion>

      {/* ── Niveles de acceso ───────────────────────────────────────────── */}
      <Seccion
        titulo="Niveles de acceso"
        descripcion="Los conjuntos de puertas que Hik-Connect tiene definidos. Un alumno enrolado sin nivel asignado no abre nada."
      >
        {niveles.length === 0 ? (
          <EstadoVacio
            icono={<BadgeOutlinedIcon />}
            titulo="Sin niveles copiados"
            descripcion="Los niveles se definen en Hik-Connect y aquí solo se copian. Hasta que se copien, no se le pueden asignar puertas a nadie."
            accion={
              permisos.puedeConfigurarPuertas ? (
                <Button
                  variant="contained"
                  startIcon={<BadgeOutlinedIcon />}
                  disabled={espejando}
                  onClick={() => void espejarNiveles()}
                >
                  {espejando ? 'Copiando…' : 'Copiar niveles de acceso'}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Card>
            <CardContent>
              <Stack spacing={1}>
                {niveles.map((n) => (
                  <Stack
                    key={n.id}
                    direction="row"
                    spacing={1}
                    alignItems="center"
                    justifyContent="space-between"
                    sx={{ flexWrap: 'wrap', gap: 1 }}
                  >
                    <Typography variant="body2">{n.nombre}</Typography>
                    <Chip
                      size="small"
                      variant="outlined"
                      label={
                        n.asignaciones.length === 1
                          ? '1 alumno'
                          : `${numero(n.asignaciones.length)} alumnos`
                      }
                    />
                  </Stack>
                ))}
              </Stack>
            </CardContent>
          </Card>
        )}
      </Seccion>

      {/* ── Ventanas ────────────────────────────────────────────────────── */}
      <FlujoDeEnrolamiento
        abierto={flujoAbierto}
        onCerrar={() => setFlujoAbierto(false)}
        candidatos={enrolables}
        preseleccion={paraEnrolar}
        tenantId={tenantId}
        niveles={niveles}
        puedeEnrolar={puedeEnrolar}
        onEnrolado={() => void cargar()}
        onVeredicto={recordarVeredicto}
      />

      <VentanaQr alumno={paraQr} tenantId={tenantId} onCerrar={() => setParaQr(null)} />

      <VentanaPuertas
        alumno={paraPuertas}
        tenantId={tenantId}
        niveles={niveles}
        puedeConfigurar={permisos.puedeConfigurarPuertas}
        onCerrar={() => setParaPuertas(null)}
        onCambio={() => void cargar()}
      />
    </Pagina>
  );
}
