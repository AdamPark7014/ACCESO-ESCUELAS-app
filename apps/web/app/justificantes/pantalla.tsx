'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import HighlightOffIcon from '@mui/icons-material/HighlightOff';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import RefreshIcon from '@mui/icons-material/Refresh';
import EventBusyOutlinedIcon from '@mui/icons-material/EventBusyOutlined';
import EventAvailableOutlinedIcon from '@mui/icons-material/EventAvailableOutlined';
import UpcomingOutlinedIcon from '@mui/icons-material/UpcomingOutlined';
import PeopleIcon from '@mui/icons-material/PeopleAltOutlined';
import DownloadIcon from '@mui/icons-material/FileDownloadOutlined';
import FilterAltOffIcon from '@mui/icons-material/FilterAltOff';
import SearchIcon from '@mui/icons-material/Search';
import type { AlumnoListado, CategoriaJustificante } from '@escuela/dominio';
import {
  asistenciaEscolar,
  justificantesEscolares,
  type Justificante,
} from '../../lib/api';
import {
  Cargando,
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
import { numero } from '../../lib/formato';
import { aCsv, descargarCsv, nombreDeArchivo } from '../alumnos/_piezas/csv';
import {
  CRITERIOS_VACIOS,
  ESTADO_LEGIBLE,
  MOTIVO_MAX,
  atajosDeRango,
  cuentasDe,
  diasInclusive,
  estadoDe,
  faltaEnFormulario,
  fechaCorta,
  filtrarJustificantes,
  justificaLaFalta,
  leeElMotivoDelJustificante,
  ordenarJustificantes,
  plano,
  puedeDescargarElComprobante,
  REVISION_LEGIBLE,
  rangoLegible,
  resumenParaConfirmar,
  sumarDias,
  type CriteriosJustificantes,
  type DatosAlumno,
} from './_piezas/justificantes';
import { SelectorDeMotivo } from './_piezas/selector-motivo';

/* ══════════════════════════════════════════════════════════════════════════
   JUSTIFICANTES

   La ventanilla contesta el teléfono: «Soy la mamá de Ana, hoy no va porque
   tiene fiebre». Tiene que dejarlo escrito en diez segundos, con el nombre
   de quién avisó, para que a las 10:15 no le salga a esa misma mamá un aviso
   de «su hija no llegó». Y la directora quiere ver de un vistazo quién está
   justificado hoy.

   Lo que había: fechas en ISO, ninguna búsqueda, ningún total por estado, un
   «Quitar» que borraba sin preguntar y que devolvía al alumno a la lista de
   avisos sin que nadie se diera cuenta, y un formulario que aceptaba un
   rango al revés hasta que el servidor lo rechazaba.
   ══════════════════════════════════════════════════════════════════════════ */

const OPCIONES_ESTADO: Array<{ valor: CriteriosJustificantes['estado']; etiqueta: string }> = [
  { valor: '', etiqueta: 'Todos' },
  { valor: 'POR_REVISAR', etiqueta: 'Por revisar' },
  { valor: 'VIGENTE', etiqueta: 'Cubren hoy' },
  { valor: 'PROXIMO', etiqueta: 'Próximos' },
  { valor: 'PASADO', etiqueta: 'Ya pasaron' },
  { valor: 'RECHAZADO', etiqueta: 'Rechazados' },
];

export function PantallaJustificantes() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const router = useRouter();
  const parametros = useSearchParams();
  const tenantId = yo?.tenantId;

  const hoy = fechaEscolarDeHoy();
  const [desde, setDesde] = React.useState(() => sumarDias(hoy, -30));
  const [hasta, setHasta] = React.useState(() => sumarDias(hoy, 30));
  const [lista, setLista] = React.useState<Justificante[] | null>(null);
  const [alumnos, setAlumnos] = React.useState<AlumnoListado[]>([]);
  const [error, setError] = React.useState<unknown>(null);
  const [cargando, setCargando] = React.useState(false);
  const [ocupado, setOcupado] = React.useState(false);
  const [mostrarAlta, setMostrarAlta] = React.useState(false);
  const [criterios, setCriterios] = React.useState<CriteriosJustificantes>(CRITERIOS_VACIOS);

  const [alumno, setAlumno] = React.useState<AlumnoListado | null>(null);
  const [tutorId, setTutorId] = React.useState('');
  const [nuevoDesde, setNuevoDesde] = React.useState(hoy);
  const [nuevoHasta, setNuevoHasta] = React.useState(hoy);
  const [categoria, setCategoria] = React.useState<CategoriaJustificante | null>(null);
  const [nota, setNota] = React.useState('');
  const [intentoGuardar, setIntentoGuardar] = React.useState(false);
  /** Comprobante opcional del alta (nota del médico, receta). */
  const [archivo, setArchivo] = React.useState<File | null>(null);
  /** El justificante que se está rechazando y el motivo que se le escribe a la familia. */
  const [rechazando, setRechazando] = React.useState<Justificante | null>(null);
  const [motivoRechazo, setMotivoRechazo] = React.useState('');

  const rangoInvertido = hasta < desde;

  const cargar = React.useCallback(async () => {
    if (!tenantId || !permisos.puedeVerJustificantes) return;
    if (hasta < desde) return; // el aviso de rango invertido ya está en pantalla
    setError(null);
    setCargando(true);
    try {
      setLista(await justificantesEscolares.listar(tenantId, { desde, hasta }));
    } catch (e) {
      setError(e);
    } finally {
      setCargando(false);
    }
  }, [tenantId, desde, hasta, permisos.puedeVerJustificantes]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  React.useEffect(() => {
    // Recepción registra justificantes pero no consulta el padrón: no se le pide (era un 403).
    if (!tenantId || !permisos.puedeVerJustificantes || !permisos.puedeVerAlumnos) return;
    void asistenciaEscolar.alumnos(tenantId).then(setAlumnos).catch(() => setAlumnos([]));
  }, [tenantId, permisos.puedeVerJustificantes, permisos.puedeVerAlumnos]);

  /* Recepción busca en el servidor: nombre y grupo, sin abrir el padrón
     (decisión de Adam, 04-12-2026). Desde 2 letras, con una pausa corta. */
  const buscaEnServidor = !permisos.puedeVerAlumnos;
  const [consulta, setConsulta] = React.useState('');
  const [buscando, setBuscando] = React.useState(false);
  React.useEffect(() => {
    if (!tenantId || !buscaEnServidor) return;
    const texto = consulta.trim();
    if (texto.length < 2) {
      setAlumnos([]);
      return;
    }
    let vigente = true;
    const t = setTimeout(() => {
      setBuscando(true);
      justificantesEscolares
        .buscarAlumnos(tenantId, texto)
        .then((r) => vigente && setAlumnos(r as unknown as AlumnoListado[]))
        .catch(() => vigente && setAlumnos([]))
        .finally(() => vigente && setBuscando(false));
    }, 250);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [tenantId, buscaEnServidor, consulta]);

  /* `?alumno=<id>` abre el alta con el alumno elegido. Se consume una vez y
     se quita de la dirección: recargar la página no debe volver a abrirla. */
  const alumnoPedido = parametros.get('alumno');
  React.useEffect(() => {
    if (!alumnoPedido || alumnos.length === 0) return;
    const a = alumnos.find((x) => x.id === alumnoPedido);
    if (a) {
      setAlumno(a);
      setMostrarAlta(true);
    }
    router.replace('/justificantes', { scroll: false });
  }, [alumnoPedido, alumnos, router]);

  /* ── Derivados ─────────────────────────────────────────────────────── */

  const porId = React.useMemo(() => {
    const m = new Map<string, DatosAlumno & { activo: boolean }>();
    for (const a of alumnos) {
      m.set(a.id, { grupoId: a.grupoId ?? null, grupo: a.grupo?.nombre ?? null, activo: a.activo });
    }
    return m;
  }, [alumnos]);
  const alumnoDe = React.useCallback((id: string) => porId.get(id), [porId]);

  const grupos = React.useMemo(() => {
    const m = new Map<string, string>();
    for (const a of alumnos) if (a.grupo) m.set(a.grupo.id, a.grupo.nombre);
    return [...m.entries()].sort((x, y) => x[1].localeCompare(y[1], 'es-MX', { numeric: true }));
  }, [alumnos]);

  const ordenados = React.useMemo(() => ordenarJustificantes(lista ?? [], hoy), [lista, hoy]);
  const filtrados = React.useMemo(
    () => filtrarJustificantes(ordenados, criterios, hoy, alumnoDe),
    [ordenados, criterios, hoy, alumnoDe],
  );
  const cuentas = React.useMemo(() => cuentasDe(lista ?? [], hoy), [lista, hoy]);
  const hayFiltros =
    criterios.busqueda.trim() !== '' || criterios.grupoId !== '' || criterios.estado !== '';
  const fijar = (p: Partial<CriteriosJustificantes>) => setCriterios((c) => ({ ...c, ...p }));
  /** Cada cifra de arriba abre su lista: fija el estado y baja a ella (en el teléfono queda tras los filtros). */
  const verLista = (estado: CriteriosJustificantes['estado']) => {
    fijar({ estado });
    requestAnimationFrame(() => document.getElementById('lista-de-justificantes')?.scrollIntoView({ block: 'start' }));
  };
  const atajos = React.useMemo(() => atajosDeRango(hoy), [hoy]);

  const inscritos = React.useMemo(() => alumnos.filter((a) => a.activo !== false), [alumnos]);
  const falta = faltaEnFormulario({
    alumnoId: alumno?.id ?? null,
    desde: nuevoDesde,
    hasta: nuevoHasta,
    categoria,
    nota,
  });
  const diasNuevos =
    /^\d{4}-\d{2}-\d{2}$/.test(nuevoDesde) && /^\d{4}-\d{2}-\d{2}$/.test(nuevoHasta) && nuevoHasta >= nuevoDesde
      ? diasInclusive(nuevoDesde, nuevoHasta)
      : 0;

  /* ── Acciones ──────────────────────────────────────────────────────── */

  function limpiarFormulario() {
    setAlumno(null);
    setTutorId('');
    setCategoria(null);
    setNota('');
    setNuevoDesde(hoy);
    setNuevoHasta(hoy);
    setArchivo(null);
    setIntentoGuardar(false);
  }

  async function registrar() {
    setIntentoGuardar(true);
    if (!tenantId || !alumno || falta) return;
    setOcupado(true);
    try {
      const creado = await justificantesEscolares.registrar(tenantId, {
        alumnoId: alumno.id,
        desde: nuevoDesde,
        hasta: nuevoHasta,
        categoria: categoria!,
        ...(nota.trim() ? { notaReservada: nota.trim() } : {}),
        ...(tutorId ? { tutorId } : {}),
      });
      if (archivo) {
        // El comprobante es opcional; si falla la subida el justificante ya existe y se dice.
        try {
          await justificantesEscolares.subirComprobante(tenantId, creado.id, archivo);
        } catch (e) {
          aviso.desdeError(e);
        }
      }
      aviso.exito(
        `Justificante de ${alumno.persona?.nombre ?? 'el alumno'} registrado: queda por revisar. Vale cuando prefectura o control escolar lo aprueba; hasta entonces el aviso de inasistencia puede salir.`,
      );
      setMostrarAlta(false);
      limpiarFormulario();
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  }

  async function quitar(j: Justificante) {
    if (!tenantId) return;
    const r = await confirmar({
      titulo: `¿Quitar el justificante de ${j.alumno ?? 'este alumno'}?`,
      descripcion: resumenParaConfirmar(j),
      advertencia:
        estadoDe(j, hoy) === 'PASADO'
          ? 'Esos días vuelven a contar como faltas sin justificar en su expediente.'
          : 'Esos días vuelven a ser avisables: si no registra entrada, a la familia le llegará un aviso de inasistencia.',
      textoConfirmar: 'Quitar justificante',
      destructivo: true,
    });
    if (!r.confirmado) return;
    setOcupado(true);
    try {
      await justificantesEscolares.quitar(tenantId, j.id);
      aviso.exito('Justificante quitado. Esos días vuelven a ser avisables.');
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  }

  async function aprobar(j: Justificante) {
    if (!tenantId) return;
    const r = await confirmar({
      titulo: `¿Aprobar el justificante de ${j.alumno ?? 'este alumno'}?`,
      descripcion: resumenParaConfirmar(j),
      advertencia:
        'Al aprobarlo vale: esos días dejan de contar como faltas y los avisos de inasistencia que todavía no salieron se descartan. Los que ya salieron no se pueden recoger.',
      textoConfirmar: 'Aprobar justificante',
    });
    if (!r.confirmado) return;
    setOcupado(true);
    try {
      await justificantesEscolares.aprobar(tenantId, j.id, j);
      aviso.exito('Justificante aprobado. Ya justifica esos días.');
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  }

  async function rechazar() {
    if (!tenantId || !rechazando || !motivoRechazo.trim()) return;
    setOcupado(true);
    try {
      await justificantesEscolares.rechazar(tenantId, rechazando.id, motivoRechazo.trim());
      aviso.exito('Justificante rechazado. La familia lo ve con el motivo.');
      setRechazando(null);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  }

  async function verComprobante(j: Justificante) {
    if (!tenantId) return;
    try {
      await justificantesEscolares.descargarComprobante(tenantId, j);
    } catch (e) {
      aviso.desdeError(e);
    }
  }

  function exportar() {
    const texto = aCsv(
      [
        { titulo: 'Alumno', valor: (j: Justificante) => j.alumno ?? '' },
        { titulo: 'Grupo', valor: (j) => porId.get(j.alumnoId)?.grupo ?? '' },
        { titulo: 'Desde', valor: (j) => j.desde },
        { titulo: 'Hasta', valor: (j) => j.hasta },
        { titulo: 'Días', valor: (j) => j.dias },
        { titulo: 'Revisión', valor: (j) => REVISION_LEGIBLE[j.estado].texto },
        { titulo: 'Estado', valor: (j) => (justificaLaFalta(j) ? ESTADO_LEGIBLE[estadoDe(j, hoy)].texto : '') },
        // Quien no lee el motivo (la API lo manda en `null`) no recibe una columna vacía.
        ...(filtrados.some((j) => j.motivo)
          ? [{ titulo: 'Motivo', valor: (j: Justificante) => j.motivo ?? '' }]
          : []),
        { titulo: 'Avisó', valor: (j) => j.tutor ?? '' },
        { titulo: 'Registrado', valor: (j) => j.creadoEn.slice(0, 10) },
      ],
      filtrados,
    );
    descargarCsv(nombreDeArchivo('justificantes', desde, hasta), texto);
    aviso.exito(`Se descargaron ${numero(filtrados.length)} justificantes.`);
  }

  if (!permisos.puedeVerJustificantes) {
    return (
      <Pagina titulo="Justificantes">
        <EstadoVacio
          titulo="Sin acceso"
          descripcion="Solo ventanilla, dirección, prefectura y control escolar atienden ausencias avisadas."
        />
      </Pagina>
    );
  }

  return (
    <Pagina
      titulo="Justificantes"
      descripcion={`Ausencias que la familia o el colegio ya avisaron. Valen cuando prefectura o control escolar las aprueba; solo entonces apagan los avisos de inasistencia.${
        leeElMotivoDelJustificante(yo?.rol)
          ? ''
          : ' El motivo es dato de salud del alumno: solo lo leen prefectura, control escolar, administración y la familia.'
      }`}
      // Los botones van sueltos (sin un Stack propio): `Pagina` los apila a todo lo ancho en el teléfono.
      acciones={
        <>
          <Button startIcon={<RefreshIcon />} onClick={() => void cargar()} disabled={ocupado || cargando}>
            Actualizar
          </Button>
          <Button
            // Con el formulario abierto, el primario es «Guardar»: uno solo por pantalla.
            variant={mostrarAlta ? 'outlined' : 'contained'}
            startIcon={<AddIcon />}
            onClick={() => setMostrarAlta((v) => !v)}
            aria-expanded={mostrarAlta}
          >
            Registrar justificante
          </Button>
        </>
      }
    >
      {/* ══ ALTA ══════════════════════════════════════════════════════════
          Arriba de todo cuando está abierta: es lo que se viene a hacer con
          el teléfono en el hombro. */}
      {mostrarAlta ? (
        <Card component="section" aria-label="Nuevo justificante">
          <CardContent>
            <Stack spacing={2}>
              <Typography variant="h6" component="h2">
                Nuevo justificante
              </Typography>
              <Autocomplete
                options={inscritos}
                getOptionLabel={(a) => a.persona?.nombre ?? a.id}
                loading={buscando}
                onInputChange={(_, v) => setConsulta(v)}
                filterOptions={(opciones, estado) => {
                  if (buscaEnServidor) return opciones;
                  const palabras = plano(estado.inputValue).split(/\s+/).filter(Boolean);
                  if (palabras.length === 0) return opciones.slice(0, 50);
                  return opciones
                    .filter((a) => {
                      const pajar = plano(
                        `${a.persona?.nombre ?? ''} ${a.grupo?.nombre ?? ''} ${a.tutores.map((t) => t.tutor.nombre).join(' ')}`,
                      );
                      return palabras.every((p) => pajar.includes(p));
                    })
                    .slice(0, 50);
                }}
                renderOption={(props, a) => {
                  const { key, ...resto } = props as React.HTMLAttributes<HTMLLIElement> & { key: string };
                  return (
                    <li key={key} {...resto}>
                      <Box>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                          {a.persona?.nombre ?? a.id}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                          {a.grupo?.nombre ?? 'Sin grupo asignado'}
                          {a.tutores[0] ? ` · ${a.tutores[0].tutor.nombre}` : ''}
                        </Typography>
                      </Box>
                    </li>
                  );
                }}
                isOptionEqualToValue={(x, y) => x.id === y.id}
                value={alumno}
                onChange={(_, v) => {
                  setAlumno(v);
                  setTutorId('');
                }}
                noOptionsText={
                  buscaEnServidor && consulta.trim().length < 2
                    ? 'Escribe al menos 2 letras'
                    : 'Ningún alumno inscrito coincide'
                }
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Alumno"
                    size="small"
                    required
                    autoFocus
                    helperText={
                      buscaEnServidor
                        ? 'Busca por nombre o grupo. Sin acentos también encuentra.'
                        : 'Busca por nombre, grupo o tutor. Sin acentos también encuentra.'
                    }
                    error={intentoGuardar && !alumno}
                  />
                )}
              />
              {alumno && alumno.tutores.length > 0 ? (
                <TextField
                  select
                  size="small"
                  label="Quién avisó (opcional)"
                  value={tutorId}
                  onChange={(e) => setTutorId(e.target.value)}
                  SelectProps={{ displayEmpty: true }}
                  InputLabelProps={{ shrink: true }}
                  helperText="Queda escrito en el justificante. Si avisó el propio colegio, déjalo así."
                >
                  <MenuItem value="">Nadie en particular / el colegio</MenuItem>
                  {alumno.tutores.map((t) => (
                    <MenuItem key={t.tutorId} value={t.tutorId}>
                      {t.tutor.nombre} · {t.parentesco}
                    </MenuItem>
                  ))}
                </TextField>
              ) : null}
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                <TextField
                  type="date"
                  size="small"
                  label="Primer día"
                  value={nuevoDesde}
                  onChange={(e) => {
                    const v = e.target.value;
                    setNuevoDesde(v);
                    // Lo más común es un solo día: si el último quedaba atrás, se arrastra.
                    if (v && nuevoHasta < v) setNuevoHasta(v);
                  }}
                  InputLabelProps={{ shrink: true }}
                  fullWidth
                />
                <TextField
                  type="date"
                  size="small"
                  label="Último día (inclusive)"
                  value={nuevoHasta}
                  onChange={(e) => setNuevoHasta(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ min: nuevoDesde }}
                  error={nuevoHasta < nuevoDesde}
                  helperText={
                    nuevoHasta < nuevoDesde
                      ? 'No puede ser anterior al primer día.'
                      : diasNuevos > 0
                        ? `${diasNuevos} ${diasNuevos === 1 ? 'día cubierto' : 'días cubiertos'}`
                        : ' '
                  }
                  fullWidth
                />
              </Stack>
              <SelectorDeMotivo
                idBase="justificante-nuevo"
                categoria={categoria}
                nota={nota}
                onCategoria={setCategoria}
                onNota={setNota}
                intentoGuardar={intentoGuardar}
              />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
                <Button
                  component="label"
                  // Un <label> no puede llevar role="button" (axe aria-allowed-role): el control es el <input>, que
                  // queda visible para el teclado y el lector de pantalla, solo que sin pintarse.
                  role={undefined}
                  tabIndex={-1}
                  variant="outlined"
                  size="small"
                  startIcon={<AttachFileIcon />}
                  sx={{
                    minHeight: 44,
                    '&:has(input:focus-visible)': {
                      outline: 'var(--ae-foco-grosor) solid var(--ae-foco)',
                      outlineOffset: 'var(--ae-foco-separacion)',
                    },
                  }}
                >
                  {archivo ? 'Cambiar el comprobante' : 'Adjuntar comprobante (opcional)'}
                  <input
                    type="file"
                    accept="application/pdf,image/png,image/jpeg"
                    style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', opacity: 0 }}
                    onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
                  />
                </Button>
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)', overflowWrap: 'anywhere' }}>
                  {archivo ? archivo.name : 'La nota del médico o la receta, en PDF o foto. Solo la descargan prefectura, control escolar, administración y la familia.'}
                </Typography>
              </Stack>
              {intentoGuardar && falta ? (
                <Alert severity="warning" role="alert">
                  {falta}
                </Alert>
              ) : null}
              <Stack direction="row" spacing={1}>
                <Button variant="contained" disabled={ocupado} onClick={() => void registrar()}>
                  {ocupado ? 'Guardando…' : 'Guardar justificante'}
                </Button>
                <Button
                  onClick={() => {
                    setMostrarAlta(false);
                    limpiarFormulario();
                  }}
                  disabled={ocupado}
                >
                  Cancelar
                </Button>
              </Stack>
            </Stack>
          </CardContent>
        </Card>
      ) : null}

      {/* ══ INDICADORES ══════════════════════════════════════════════════ */}
      <FilaKpis>
        <Kpi
          etiqueta="Por revisar"
          valor={lista ? numero(cuentas.porRevisar) : null}
          cargando={!lista && !error}
          ayuda={cuentas.porRevisar === 1 ? 'justificante espera aprobación' : 'justificantes esperan aprobación'}
          tono={cuentas.porRevisar > 0 ? 'aviso' : 'neutro'}
          icono={<HourglassEmptyIcon fontSize="small" />}
          detalle="Un justificante vale cuando prefectura o control escolar lo aprueba. Hasta entonces no justifica el día ni apaga el aviso de inasistencia."
          alPulsar={() => verLista('POR_REVISAR')}
          etiquetaEnlace="Ver los que esperan revisión"
        />
        <Kpi
          etiqueta="Cubren hoy"
          valor={lista ? numero(cuentas.vigentes) : null}
          cargando={!lista && !error}
          ayuda={`${cuentas.vigentes === 1 ? 'alumno justificado' : 'alumnos justificados'} el ${fechaCorta(hoy)}`}
          tono={cuentas.vigentes > 0 ? 'exito' : 'neutro'}
          icono={<EventAvailableOutlinedIcon fontSize="small" />}
          detalle="Un justificante aprobado apaga el aviso de inasistencia de ese alumno para ese día."
          alPulsar={() => verLista('VIGENTE')}
          etiquetaEnlace="Ver los que cubren hoy"
        />
        <Kpi
          etiqueta="Próximos"
          valor={lista ? numero(cuentas.proximos) : null}
          cargando={!lista && !error}
          ayuda="ausencias ya avisadas para días que vienen"
          icono={<UpcomingOutlinedIcon fontSize="small" />}
          alPulsar={() => verLista('PROXIMO')}
          etiquetaEnlace="Ver los próximos"
        />
        <Kpi
          etiqueta="En el rango"
          valor={lista ? numero(cuentas.total) : null}
          cargando={!lista && !error}
          ayuda={`${numero(cuentas.alumnos)} ${cuentas.alumnos === 1 ? 'alumno' : 'alumnos'} · ${fechaCorta(desde)} → ${fechaCorta(hasta)}`}
          icono={<PeopleIcon fontSize="small" />}
          alPulsar={() => verLista('')}
          etiquetaEnlace="Ver todos los del rango"
        />
      </FilaKpis>

      {/* ══ FILTROS ══════════════════════════════════════════════════════ */}
      <Card component="section" aria-label="Filtros">
        <CardContent>
          <Stack spacing={1.5}>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} useFlexGap>
              <TextField
                type="date"
                size="small"
                label="Cubre desde"
                value={desde}
                onChange={(e) => setDesde(e.target.value)}
                InputLabelProps={{ shrink: true }}
                sx={{ flex: 1, minWidth: 0 }}
                error={rangoInvertido}
              />
              <TextField
                type="date"
                size="small"
                label="Cubre hasta"
                value={hasta}
                onChange={(e) => setHasta(e.target.value)}
                InputLabelProps={{ shrink: true }}
                sx={{ flex: 1, minWidth: 0 }}
                error={rangoInvertido}
              />
              <TextField
                size="small"
                label={leeElMotivoDelJustificante(yo?.rol) ? 'Buscar alumno, motivo o tutor' : 'Buscar alumno o tutor'}
                value={criterios.busqueda}
                onChange={(e) => fijar({ busqueda: e.target.value })}
                sx={{ flex: 2, minWidth: 0 }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon fontSize="small" />
                    </InputAdornment>
                  ),
                }}
              />
            </Stack>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} useFlexGap alignItems={{ md: 'center' }}>
              <TextField
                select
                size="small"
                label="Grupo"
                value={criterios.grupoId}
                onChange={(e) => fijar({ grupoId: e.target.value })}
                SelectProps={{ displayEmpty: true }}
                InputLabelProps={{ shrink: true }}
                sx={{ flex: 1, minWidth: 0 }}
              >
                <MenuItem value="">Todos los grupos</MenuItem>
                {grupos.map(([id, nombre]) => (
                  <MenuItem key={id} value={id}>
                    {nombre}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                size="small"
                label="Estado"
                value={criterios.estado}
                onChange={(e) => fijar({ estado: e.target.value as CriteriosJustificantes['estado'] })}
                SelectProps={{ displayEmpty: true }}
                InputLabelProps={{ shrink: true }}
                sx={{ flex: 1, minWidth: 0 }}
              >
                {OPCIONES_ESTADO.map((o) => (
                  <MenuItem key={o.valor} value={o.valor}>
                    {o.etiqueta}
                  </MenuItem>
                ))}
              </TextField>
              <Stack direction="row" flexWrap="wrap" useFlexGap gap={1} sx={{ flex: 2 }} aria-label="Rangos rápidos">
                {atajos.map((a) => {
                  const activo = a.desde === desde && a.hasta === hasta;
                  return (
                    <Chip
                      key={a.clave}
                      label={a.texto}
                      size="small"
                      variant={activo ? 'filled' : 'outlined'}
                      color={activo ? 'primary' : 'default'}
                      onClick={() => {
                        setDesde(a.desde);
                        setHasta(a.hasta);
                      }}
                    />
                  );
                })}
              </Stack>
            </Stack>
            {rangoInvertido ? (
              <Alert severity="warning">«Cubre hasta» es anterior a «Cubre desde». Corrige el rango para ver la lista.</Alert>
            ) : null}
          </Stack>
        </CardContent>
      </Card>

      <Alert severity="info" icon={<EventBusyOutlinedIcon />}>
        El filtro es por días cubiertos, no por fecha de registro. Quitar un justificante
        hace que el alumno vuelva a ser avisable esos días.
      </Alert>

      {error ? <EstadoError error={error} onReintentar={cargar} /> : null}
      {lista === null && !error && !rangoInvertido ? <Cargando /> : null}

      {lista && lista.length === 0 && !error ? (
        <EstadoVacio
          titulo="Nada en este rango"
          descripcion="No hay justificantes que cubran esas fechas. Amplía el rango o registra uno nuevo."
          icono={<EventBusyOutlinedIcon />}
          accion={
            <Button variant="outlined" startIcon={<AddIcon />} onClick={() => setMostrarAlta(true)}>
              Registrar justificante
            </Button>
          }
        />
      ) : null}

      {lista && lista.length > 0 ? (
        <Card
          component="section"
          id="lista-de-justificantes"
          aria-label="Lista de justificantes"
          sx={{ scrollMarginTop: 'calc(var(--ae-barra-alto, 64px) + 16px)' }}
        >
          <CardContent>
            <Stack
              direction="row"
              alignItems="center"
              justifyContent="space-between"
              flexWrap="wrap"
              useFlexGap
              spacing={1}
              sx={{ mb: 1.5 }}
            >
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }} aria-live="polite">
                {hayFiltros
                  ? `${numero(filtrados.length)} de ${numero(lista.length)} justificantes con estos filtros`
                  : `${numero(lista.length)} ${lista.length === 1 ? 'justificante' : 'justificantes'} · primero los que cubren hoy`}
              </Typography>
              <Stack direction="row" spacing={1}>
                {hayFiltros ? (
                  <Button size="small" startIcon={<FilterAltOffIcon />} onClick={() => setCriterios(CRITERIOS_VACIOS)}>
                    Quitar filtros
                  </Button>
                ) : null}
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<DownloadIcon />}
                  onClick={exportar}
                  disabled={filtrados.length === 0}
                >
                  Descargar CSV
                </Button>
              </Stack>
            </Stack>
            {filtrados.length === 0 ? (
              <EstadoVacio
                titulo="Ningún justificante coincide"
                descripcion="Hay justificantes en el rango, pero ninguno con esta búsqueda, grupo o estado."
                accion={
                  <Button startIcon={<FilterAltOffIcon />} onClick={() => setCriterios(CRITERIOS_VACIOS)}>
                    Quitar filtros
                  </Button>
                }
              />
            ) : (
              <Stack divider={<Divider flexItem />} spacing={1.5}>
                {filtrados.map((j) => (
                  <FilaJustificante
                    key={j.id}
                    j={j}
                    hoy={hoy}
                    grupo={porId.get(j.alumnoId)?.grupo ?? null}
                    enlazar={permisos.puedeVerAlumnos}
                    ocupado={ocupado}
                    onQuitar={() => void quitar(j)}
                    puedeAprobar={permisos.puedeAprobarJustificantes}
                    puedeBajarComprobante={puedeDescargarElComprobante(yo?.rol)}
                    onAprobar={() => void aprobar(j)}
                    onRechazar={() => {
                      setMotivoRechazo('');
                      setRechazando(j);
                    }}
                    onComprobante={() => void verComprobante(j)}
                  />
                ))}
              </Stack>
            )}
          </CardContent>
        </Card>
      ) : null}

      <Dialog open={rechazando !== null} onClose={() => !ocupado && setRechazando(null)} fullWidth maxWidth="sm">
        <DialogTitle>¿Rechazar el justificante de {rechazando?.alumno ?? 'este alumno'}?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', mb: 2 }}>
            No vale: el día sigue contando sin registro de entrada. La familia lo ve con el motivo que escribas aquí.
          </Typography>
          <TextField
            label="Motivo del rechazo"
            value={motivoRechazo}
            onChange={(e) => setMotivoRechazo(e.target.value)}
            multiline
            minRows={2}
            inputProps={{ maxLength: MOTIVO_MAX }}
            helperText={`${motivoRechazo.length}/${MOTIVO_MAX}`}
            autoFocus
            required
            fullWidth
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setRechazando(null)} disabled={ocupado} sx={{ minHeight: 44 }}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={ocupado || !motivoRechazo.trim()}
            onClick={() => void rechazar()}
            sx={{ minHeight: 44 }}
          >
            Rechazar justificante
          </Button>
        </DialogActions>
      </Dialog>
    </Pagina>
  );
}

function FilaJustificante({
  j,
  hoy,
  grupo,
  enlazar,
  ocupado,
  onQuitar,
  puedeAprobar,
  puedeBajarComprobante,
  onAprobar,
  onRechazar,
  onComprobante,
}: {
  j: Justificante;
  hoy: string;
  grupo: string | null;
  enlazar: boolean;
  ocupado: boolean;
  onQuitar: () => void;
  /** Solo prefectura y control escolar aprueban o rechazan. */
  puedeAprobar: boolean;
  /** Solo quien también lee el motivo: para los demás el botón rebotaría con un 403 y el panel no lo ofrece. */
  puedeBajarComprobante: boolean;
  onAprobar: () => void;
  onRechazar: () => void;
  onComprobante: () => void;
}) {
  // Uno por revisar o rechazado no «cubre hoy» aunque sus fechas lo digan: el chip es el de la revisión.
  const estado = justificaLaFalta(j)
    ? ESTADO_LEGIBLE[estadoDe(j, hoy)]
    : { texto: REVISION_LEGIBLE[j.estado].texto, color: REVISION_LEGIBLE[j.estado].color };
  const nombre = j.alumno ?? 'Alumno sin nombre';
  return (
    <Stack
      component="article"
      direction={{ xs: 'column', sm: 'row' }}
      spacing={1}
      justifyContent="space-between"
      alignItems={{ sm: 'flex-start' }}
    >
      <Box sx={{ minWidth: 0, flex: 1 }}>
        {/* gap de 8 px: el nombre (enlace) y «Comprobante» son dos blancos táctiles juntos; a 6 px el capataz los tachaba. */}
        <Stack direction="row" alignItems="center" flexWrap="wrap" useFlexGap gap={1}>
          {/* El expediente no admite RECEPCION: sin permiso, el nombre no es enlace. */}
          {enlazar ? (
            <Typography
              component={Link}
              href={`/alumnos/${j.alumnoId}`}
              title={`Abrir el expediente de ${nombre}`}
              sx={{
                fontWeight: 700,
                color: 'var(--ae-enlace)',
                textDecoration: 'none',
                '&:hover': { textDecoration: 'underline' },
                overflowWrap: 'anywhere',
              }}
            >
              {nombre}
            </Typography>
          ) : (
            <Typography sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{nombre}</Typography>
          )}
          <Chip size="small" label={estado.texto} color={estado.color} variant={estado.color === 'default' ? 'outlined' : 'filled'} />
          {j.comprobante ? (
            puedeBajarComprobante ? (
              <Button
                size="small"
                startIcon={<AttachFileIcon fontSize="small" />}
                onClick={onComprobante}
                aria-label={`Ver el comprobante de ${nombre}`}
                sx={{ minHeight: { xs: 44, lg: 36 } }}
              >
                Comprobante
              </Button>
            ) : (
              // Sin botón y sin el nombre del archivo: la API solo le dice que lo hay.
              <Chip size="small" variant="outlined" icon={<AttachFileIcon />} label="Con comprobante" />
            )
          ) : null}
        </Stack>
        <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
          {grupo ? `${grupo} · ` : ''}
          {rangoLegible(j)}
        </Typography>
        {j.motivo ? (
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', mt: 0.5, overflowWrap: 'anywhere' }}>
            {j.motivo}
          </Typography>
        ) : null}
        {j.notaReservada ? (
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)', overflowWrap: 'anywhere' }}>
            Nota: {j.notaReservada}
          </Typography>
        ) : null}
        <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
          {j.tutor ? `Avisó ${j.tutor} · ` : ''}
          Registrado {new Date(j.creadoEn).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}
        </Typography>
        {/* Cuerpo y no «caption»: es lo que explica por qué la falta sigue contando; en 12 px la tarjeta (sobre todo sin
            el motivo, que algunos roles no reciben) quedaba con el texto dominante por debajo del canon. */}
        {j.estado === 'PENDIENTE' ? (
          <Typography variant="body2" sx={{ display: 'block', color: 'var(--ae-texto-suave)', mt: 0.5 }}>
            {REVISION_LEGIBLE.PENDIENTE.ayuda}
          </Typography>
        ) : null}
        {j.estado === 'RECHAZADO' ? (
          <Typography variant="body2" sx={{ display: 'block', color: 'var(--ae-texto-suave)', overflowWrap: 'anywhere', mt: 0.5 }}>
            Rechazado{j.revisadoPor ? ` por ${j.revisadoPor}` : ''}
            {j.motivoRechazo ? `: ${j.motivoRechazo}` : '.'}
          </Typography>
        ) : null}
        {j.estado === 'APROBADO' && j.revisadoPor ? (
          <Typography variant="caption" sx={{ display: 'block', color: 'var(--ae-texto-tenue)' }}>
            Aprobado por {j.revisadoPor}
          </Typography>
        ) : null}
      </Box>
      <Stack direction="row" flexWrap="wrap" useFlexGap gap={1} alignItems="flex-start">
        {puedeAprobar && j.estado === 'PENDIENTE' ? (
          <>
            <Button
              size="small"
              // Contorno y no relleno: con una cola de pendientes, un «Aprobar» relleno por tarjeta dejaba varios
              // primarios en la primera pantalla; el único relleno es «Registrar justificante».
              variant="outlined"
              startIcon={<CheckCircleOutlineIcon />}
              disabled={ocupado}
              onClick={onAprobar}
              aria-label={`Aprobar el justificante de ${nombre}`}
              sx={{ minHeight: { xs: 44, lg: 36 } }}
            >
              Aprobar
            </Button>
            <Button
              size="small"
              variant="outlined"
              color="error"
              startIcon={<HighlightOffIcon />}
              disabled={ocupado}
              onClick={onRechazar}
              aria-label={`Rechazar el justificante de ${nombre}`}
              sx={{ minHeight: { xs: 44, lg: 36 } }}
            >
              Rechazar
            </Button>
          </>
        ) : null}
        <Button
          size="small"
          color="error"
          startIcon={<DeleteOutlineIcon />}
          disabled={ocupado}
          onClick={onQuitar}
          aria-label={`Quitar el justificante de ${nombre}`}
          // 44 px: el mínimo al tacto (en tableta medía 40 y el capataz lo tachaba como objetivo-chico-movil); en escritorio
          // (≥ 1200 px) el canon del ERP pide 28–36, y con una cola de pendientes la mediana de los controles pasaba de 40.
          sx={{ minHeight: { xs: 44, lg: 36 } }}
        >
          Quitar
        </Button>
      </Stack>
    </Stack>
  );
}
