'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import FilterAltOffIcon from '@mui/icons-material/FilterAltOff';
import GroupsIcon from '@mui/icons-material/Groups2Outlined';
import LockIcon from '@mui/icons-material/LockOutlined';
import PersonAddIcon from '@mui/icons-material/PersonAddAlt1Outlined';
import PeopleIcon from '@mui/icons-material/PeopleAltOutlined';
import SchoolIcon from '@mui/icons-material/SchoolOutlined';
import SearchIcon from '@mui/icons-material/Search';
import FaceIcon from '@mui/icons-material/FaceRetouchingNaturalOutlined';
import PersonOffIcon from '@mui/icons-material/PersonOffOutlined';
import type { AlumnoListado, FamiliaListada, GrupoConCiclo } from '@escuela/dominio';
import { NIVELES_ESCOLARES } from '@escuela/dominio';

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
  useAviso,
  usePermisos,
  type GridColDef,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import { esProhibido, gobiernoPadron } from '../../lib/api';

import { AltaDeAlumno } from './_piezas/alta';
import { FichaDeAlumno } from './_piezas/ficha';
import { useFiltros } from './_piezas/filtros';
import {
  NIVEL_LEGIBLE,
  aFilas,
  contar,
  filtrar,
  gruposDelPadron,
  numero,
  type FilaAlumno,
} from './_piezas/padron';

/* ══════════════════════════════════════════════════════════════════════════
   EL PADRÓN DE ALUMNOS

   ── Lo que había ──

   Doscientas dos tarjetas apiladas. Sin buscador, sin orden, sin paginación y
   sin un solo total: para saber cuántos alumnos hay en 3o Primaria B había
   que contarlos con el dedo en la pantalla. Cada tarjeta imprimía además
   «HCT sd-hct-199» —el identificador de la persona en el sistema de
   torniquetes— en la cara de quien atiende ventanilla.

   Y al cargar disparaba 202 peticiones de veredicto facial, una por alumno,
   contra un techo de 120 por minuto.

   ── Lo que contesta esta ──

   Las cuatro preguntas de dirección, en este orden:

     1. ¿Cuántos son y cuántos vienen mañana?  → los indicadores
     2. ¿Quién es este niño y en qué grupo va? → el buscador y la tabla
     3. ¿Por quién no responde nadie?          → la columna de tutores y su filtro
     4. ¿A quién le falta la autorización?     → el filtro de pendientes

   El buscador es instantáneo porque el corte se hace en memoria: `/alumnos`
   no pagina y devuelve el plantel entero de una vez.
   ══════════════════════════════════════════════════════════════════════════ */

const OPCIONES_SITUACION = [
  { valor: 'activos', etiqueta: 'Solo inscritos' },
  { valor: 'todos', etiqueta: 'Inscritos y bajas' },
  { valor: 'bajas', etiqueta: 'Solo bajas' },
] as const;

/* Las etiquetas son cortas a propósito: el desplegable mide un cuarto de la
   tarjeta de filtros y «Sin autorización del rostro» se cortaba a «Sin
   autorización del …». Un filtro que no deja leer en qué está puesto obliga a
   abrirlo para saberlo. */
const OPCIONES_PENDIENTE = [
  { valor: 'todos', etiqueta: 'Todo el padrón' },
  { valor: 'sin-tutor', etiqueta: 'Sin nadie que responda' },
  { valor: 'sin-autorizacion', etiqueta: 'Sin autorizar el rostro' },
  { valor: 'sin-grupo', etiqueta: 'Sin grupo asignado' },
] as const;

export function PantallaAlumnos() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const { criterios, fijar, limpiar, hayFiltros, familiaDelAlta, cerrarAlta } = useFiltros();
  const tenantId = yo?.tenantId ?? null;

  const [alumnos, setAlumnos] = React.useState<AlumnoListado[] | null>(null);
  const [grupos, setGrupos] = React.useState<GrupoConCiclo[]>([]);
  const [familias, setFamilias] = React.useState<FamiliaListada[]>([]);
  const [sinContexto, setSinContexto] = React.useState(false);
  const [cargando, setCargando] = React.useState(true);
  const [error, setError] = React.useState<unknown>(null);
  const [alta, setAlta] = React.useState(false);
  const [ficha, setFicha] = React.useState<FilaAlumno | null>(null);

  /* ── Carga ─────────────────────────────────────────────────────────────
     Dos fases. El padrón es la pantalla: si falla, no hay nada que enseñar.
     Los grupos y las familias son contexto del alta —y `/grupos` cuelga de
     AulaController, que responde 403 al OPERADOR—, así que su fallo no puede
     dejar en blanco una lista de alumnos que sí tenemos. */

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setCargando(true);
    setError(null);
    try {
      setAlumnos(await gobiernoPadron.alumnos(tenantId));
    } catch (e) {
      setAlumnos(null);
      setError(e);
    } finally {
      setCargando(false);
    }
  }, [tenantId]);

  const cargarContexto = React.useCallback(async () => {
    if (!tenantId) return;
    const [g, f] = await Promise.allSettled([
      gobiernoPadron.grupos(tenantId),
      gobiernoPadron.familias(tenantId),
    ]);
    if (g.status === 'fulfilled') setGrupos(g.value);
    if (f.status === 'fulfilled') setFamilias(f.value);
    setSinContexto(g.status === 'rejected' || f.status === 'rejected');
  }, [tenantId]);

  React.useEffect(() => {
    void cargar();
    void cargarContexto();
  }, [cargar, cargarContexto]);

  /* El alta puede llegar pedida desde Familias, con la familia ya elegida. */
  React.useEffect(() => {
    if (familiaDelAlta) setAlta(true);
  }, [familiaDelAlta]);

  /* ── Derivados ─────────────────────────────────────────────────────── */

  const todas = React.useMemo(() => aFilas(alumnos ?? []), [alumnos]);
  const recuento = React.useMemo(() => contar(todas), [todas]);
  const gruposConAlumnos = React.useMemo(() => gruposDelPadron(todas), [todas]);
  const filtradas = React.useMemo(() => filtrar(todas, criterios), [todas, criterios]);

  const nivelesPresentes = React.useMemo(
    () => NIVELES_ESCOLARES.filter((n) => todas.some((f) => f.nivel === n)),
    [todas],
  );

  /* ── Alta ──────────────────────────────────────────────────────────── */

  function cerrarFormularioDeAlta() {
    setAlta(false);
    if (familiaDelAlta) cerrarAlta();
  }

  async function tras(nombre: string) {
    cerrarFormularioDeAlta();
    aviso.exito(
      `${nombre} ya está en el padrón. Falta que su tutor autorice el rostro para poder enrolarlo.`,
    );
    await Promise.all([cargar(), cargarContexto()]);
  }

  /* ── Columnas ──────────────────────────────────────────────────────── */

  const columnas: GridColDef<FilaAlumno>[] = [
    {
      field: 'nombre',
      headerName: 'Alumno',
      flex: 1.4,
      minWidth: 220,
      display: 'flex',
      renderCell: (p) => (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
          <Iniciales nombre={p.row.nombre} tamano={28} />
          <Typography
            variant="body2"
            noWrap
            title={p.row.nombre}
            sx={{ color: p.row.activo ? undefined : 'var(--ae-texto-tenue)' }}
          >
            {p.row.nombre}
          </Typography>
        </Stack>
      ),
    },
    {
      field: 'grupo',
      headerName: 'Grupo',
      width: 150,
      display: 'flex',
      renderCell: (p) =>
        p.row.grupo ? (
          <Typography variant="body2" noWrap>
            {p.row.grupo}
          </Typography>
        ) : (
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
            Sin grupo
          </Typography>
        ),
    },
    {
      field: 'nivelTexto',
      headerName: 'Nivel',
      width: 120,
      // Orden pedagógico y no alfabético: preescolar antes que primaria, o la
      // lista ordenada por nivel pone preparatoria la primera y no significa
      // nada.
      sortComparator: (_a, _b, ca, cb) => {
        const fa = ca.api.getRow(ca.id) as FilaAlumno;
        const fb = cb.api.getRow(cb.id) as FilaAlumno;
        return fa.ordenNivel - fb.ordenNivel;
      },
    },
    {
      field: 'familia',
      headerName: 'Familia',
      flex: 1,
      minWidth: 180,
      display: 'flex',
      renderCell: (p) => (
        <Typography variant="body2" noWrap title={p.row.familia}>
          {p.row.familia}
        </Typography>
      ),
    },
    {
      field: 'tutores',
      headerName: 'Quién responde',
      width: 200,
      display: 'flex',
      valueGetter: (_v, row) => row.tutores.length,
      renderCell: (p) => {
        if (p.row.sinTutor) {
          return (
            <Tooltip title="No hay a quién avisar ni quién autorice su rostro. Se vincula un tutor desde Familias.">
              <Chip size="small" color="error" label="Sin tutor" />
            </Tooltip>
          );
        }
        const primero = p.row.tutores[0]!;
        const resto = p.row.tutores.length - 1;
        return (
          <Tooltip
            title={p.row.tutores
              .map((t) => `${t.nombre} (${t.parentesco})`)
              .join(' · ')}
          >
            <Stack direction="row" spacing={0.5} alignItems="center" sx={{ minWidth: 0 }}>
              <Typography variant="body2" noWrap>
                {primero.nombre}
                {resto > 0 ? ` +${resto}` : ''}
              </Typography>
              {p.row.sinQuienAutorice && (
                <Chip size="small" color="warning" variant="outlined" label="sin facultad" />
              )}
            </Stack>
          </Tooltip>
        );
      },
    },
    {
      field: 'autorizoRostro',
      headerName: 'Rostro',
      width: 130,
      display: 'flex',
      renderCell: (p) => (
        <Tooltip
          title={
            p.row.autorizoRostro
              ? 'Según el registro del colegio hay autorización. Abre la ficha para la comprobación completa.'
              : 'Sin autorización del tutor no se puede tomar el rostro. Entra con credencial mientras tanto.'
          }
        >
          <Chip
            size="small"
            variant="outlined"
            color={p.row.autorizoRostro ? 'success' : 'default'}
            label={p.row.autorizoRostro ? 'Autorizado' : 'Sin autorizar'}
          />
        </Tooltip>
      ),
    },
    {
      field: 'activo',
      headerName: 'Situación',
      width: 110,
      display: 'flex',
      renderCell: (p) =>
        p.row.activo ? (
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            Inscrito
          </Typography>
        ) : (
          <Chip size="small" variant="outlined" label="Baja" />
        ),
    },
    {
      field: 'ficha',
      headerName: 'Ficha',
      width: 100,
      sortable: false,
      display: 'flex',
      // Un botón de verdad y no solo el clic en la fila: la rejilla no activa
      // filas con el teclado, y sin esto la ficha sería inalcanzable sin ratón.
      renderCell: (p) => (
        <Button size="small" onClick={() => setFicha(p.row)}>
          Ver
        </Button>
      ),
    },
  ];

  /* ── Puertas cerradas ──────────────────────────────────────────────── */

  if (!permisos.puedeVerAlumnos) {
    return (
      <Pagina titulo="Alumnos">
        <EstadoVacio
          icono={<LockIcon />}
          titulo="Tu cuenta no ve el padrón"
          descripcion={
            permisos.esTutor
              ? 'El padrón del colegio es para el personal del plantel. Lo tuyo está en Familia: ahí ves a tus hijos, sus autorizaciones y sus pagos.'
              : 'El padrón lo llevan dirección y las secretarías. Si necesitas comprobar un dato de un alumno, pídeselo a quien lleve control escolar.'
          }
          accion={
            permisos.esTutor ? (
              <Button component={Link} href="/familia" variant="contained">
                Ir a Familia
              </Button>
            ) : undefined
          }
        />
      </Pagina>
    );
  }

  const padronVacio = !cargando && (alumnos?.length ?? 0) === 0;
  const permisoDenegado = esProhibido(error);

  return (
    <Pagina
      titulo="Alumnos"
      descripcion="El padrón del plantel: quién está inscrito, en qué grupo va y quién responde por él. No hay fotografías de menores en esta plataforma; el rostro vive en los torniquetes y aquí solo consta la autorización."
      acciones={
        permisos.puedeGestionarAlumnos ? (
          <Button
            variant="contained"
            startIcon={<PersonAddIcon />}
            onClick={() => setAlta(true)}
            disabled={cargando}
          >
            Dar de alta a un alumno
          </Button>
        ) : undefined
      }
    >
      {error != null && (
        <EstadoError error={error} onReintentar={permisoDenegado ? undefined : () => void cargar()} />
      )}

      {sinContexto && !cargando && (
        <Alert severity="info">
          No se pudo consultar la lista de grupos o la de familias, así que el alta de alumnos no
          está disponible desde tu cuenta. La consulta del padrón sí es correcta.
        </Alert>
      )}

      {/* ── Indicadores ─────────────────────────────────────────────── */}
      <FilaKpis>
        {cargando ? (
          <KpisEsqueleto n={4} />
        ) : (
          <>
            <Kpi
              etiqueta="Alumnos inscritos"
              valor={numero(recuento.activos)}
              tono="marca"
              icono={<PeopleIcon />}
              ayuda={
                recuento.bajas > 0
                  ? `${numero(recuento.total)} en el padrón · ${numero(recuento.bajas)} dados de baja`
                  : `${numero(recuento.total)} en el padrón, ninguna baja`
              }
              detalle="Una baja conserva su expediente y su historial de accesos, pero ya no pasa por el torniquete ni genera colegiatura."
            />
            <Kpi
              etiqueta="Grupos con alumnos"
              valor={numero(recuento.grupos)}
              icono={<GroupsIcon />}
              ayuda={
                recuento.sinGrupo > 0
                  ? `${numero(recuento.sinGrupo)} alumnos todavía sin grupo`
                  : 'todos los inscritos tienen grupo asignado'
              }
            />
            <Kpi
              etiqueta="Sin quien responda"
              valor={numero(recuento.sinTutor + recuento.sinQuienAutorice)}
              tono={recuento.sinTutor + recuento.sinQuienAutorice > 0 ? 'peligro' : 'exito'}
              icono={<PersonOffIcon />}
              ayuda={
                recuento.sinTutor + recuento.sinQuienAutorice === 0
                  ? 'todos tienen un tutor con facultad para autorizar'
                  : `${numero(recuento.sinTutor)} sin ningún tutor · ${numero(recuento.sinQuienAutorice)} con tutores que no pueden autorizar`
              }
              detalle="Sin un tutor con facultad no hay a quién avisar en una urgencia y nadie puede autorizar el uso del rostro del menor."
            />
            <Kpi
              etiqueta="Rostro sin autorizar"
              valor={numero(recuento.sinAutorizacion)}
              tono={recuento.sinAutorizacion > 0 ? 'aviso' : 'exito'}
              icono={<FaceIcon />}
              ayuda={`de ${numero(recuento.activos)} inscritos · entran con credencial mientras tanto`}
              detalle="Es el registro que el colegio guarda del consentimiento. La comprobación completa —avisos caducados, firmas que no valen para biométricos— está en la ficha de cada alumno."
            />
          </>
        )}
      </FilaKpis>

      {/* ── Filtros ─────────────────────────────────────────────────── */}
      <Card component="search" aria-label="Buscador del padrón">
        <CardContent>
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              // Cuatro columnas, y el buscador ocupa dos. Se probó meter los
              // cinco controles en una sola fila de seis columnas y el valor
              // elegido de cada desplegable se cortaba a «Todos lo…»: un
              // filtro que no deja leer en qué está puesto no es un filtro.
              gridTemplateColumns: {
                xs: '1fr',
                sm: 'repeat(2, minmax(0, 1fr))',
                lg: 'repeat(4, minmax(0, 1fr))',
              },
            }}
          >
            <TextField
              size="small"
              label="Buscar alumno, familia o tutor"
              fullWidth
              sx={{ gridColumn: { sm: 'span 2' } }}
              value={criterios.busqueda}
              onChange={(e) => fijar({ busqueda: e.target.value })}
              InputProps={{ startAdornment: <SearchIcon fontSize="small" sx={{ mr: 1 }} /> }}
              helperText="Sin acentos también encuentra: «gomez» da con Gómez."
            />

            <TextField
              select
              size="small"
              label="Grupo"
              fullWidth
              SelectProps={{ displayEmpty: true }}
              InputLabelProps={{ shrink: true }}
              value={gruposConAlumnos.some((g) => g.id === criterios.grupoId) ? criterios.grupoId : ''}
              onChange={(e) => fijar({ grupoId: e.target.value })}
            >
              <MenuItem value="">Todos los grupos</MenuItem>
              {gruposConAlumnos.map((g) => (
                <MenuItem key={g.id} value={g.id}>
                  {g.nombre} ({numero(g.alumnos)})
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
              value={criterios.nivel}
              onChange={(e) => fijar({ nivel: e.target.value })}
            >
              <MenuItem value="">Todos los niveles</MenuItem>
              {nivelesPresentes.map((n) => (
                <MenuItem key={n} value={n}>
                  {NIVEL_LEGIBLE[n]}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              select
              size="small"
              label="Qué falta"
              fullWidth
              value={criterios.pendiente}
              onChange={(e) => fijar({ pendiente: e.target.value })}
              helperText="Las tres listas de trabajo del padrón."
            >
              {OPCIONES_PENDIENTE.map((o) => (
                <MenuItem key={o.valor} value={o.valor}>
                  {o.etiqueta}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              select
              size="small"
              label="Situación"
              fullWidth
              value={criterios.situacion}
              onChange={(e) => fijar({ situacion: e.target.value })}
            >
              {OPCIONES_SITUACION.map((o) => (
                <MenuItem key={o.valor} value={o.valor}>
                  {o.etiqueta}
                </MenuItem>
              ))}
            </TextField>
          </Box>

          {hayFiltros && (
            <Stack direction="row" spacing={1} sx={{ mt: 2, flexWrap: 'wrap', gap: 1 }}>
              <Button size="small" startIcon={<FilterAltOffIcon />} onClick={limpiar}>
                Quitar filtros
              </Button>
              <Chip
                size="small"
                variant="outlined"
                label={`${numero(filtradas.length)} de ${numero(todas.length)} alumnos`}
              />
            </Stack>
          )}
        </CardContent>
      </Card>

      {/* ── La tabla ────────────────────────────────────────────────── */}
      {cargando ? (
        <Cargando etiqueta="Cargando el padrón del plantel…" alto={320} />
      ) : padronVacio && !error ? (
        <EstadoVacio
          icono={<SchoolIcon />}
          titulo="Todavía no hay ningún alumno en el padrón"
          descripcion={
            permisos.puedeGestionarAlumnos
              ? 'El padrón se construye familia por familia: primero se crea la familia con su tutor, y después se da de alta a cada hijo dentro de ella. Hasta que haya alumnos, ni los torniquetes ni la cobranza tienen a quién aplicarse.'
              : 'Nadie ha dado de alta a ningún alumno todavía. Eso lo hace dirección o control escolar.'
          }
          accion={
            permisos.puedeGestionarAlumnos ? (
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                <Button component={Link} href="/familias" variant="contained">
                  Empezar por las familias
                </Button>
                {familias.length > 0 && (
                  <Button startIcon={<PersonAddIcon />} onClick={() => setAlta(true)}>
                    Dar de alta a un alumno
                  </Button>
                )}
              </Stack>
            ) : undefined
          }
        />
      ) : (
        <Seccion
          titulo="Padrón"
          descripcion={`${numero(filtradas.length)} de ${numero(todas.length)} alumnos${
            criterios.situacion === 'activos' ? ' · las bajas quedan fuera' : ''
          }`}
        >
          <Tabla
            filas={filtradas}
            columnas={columnas}
            etiqueta="Padrón de alumnos del plantel"
            porPagina={25}
            onClicFila={(f) => setFicha(f)}
            vacio={{
              titulo: 'Ningún alumno coincide',
              descripcion:
                'Con estos filtros no queda nadie que enseñar. Quítalos para ver el padrón completo.',
              accion: (
                <Button startIcon={<FilterAltOffIcon />} onClick={limpiar}>
                  Quitar filtros
                </Button>
              ),
            }}
          />
        </Seccion>
      )}

      <AltaDeAlumno
        abierto={alta}
        tenantId={tenantId}
        familias={familias}
        grupos={grupos}
        familiaInicial={familiaDelAlta}
        onCerrar={cerrarFormularioDeAlta}
        onCreado={(n) => void tras(n)}
      />

      <FichaDeAlumno fila={ficha} tenantId={tenantId} onCerrar={() => setFicha(null)} />
    </Pagina>
  );
}
