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
  Divider,
  Link as MuiLink,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AssignmentIcon from '@mui/icons-material/AssignmentOutlined';
import AttachmentIcon from '@mui/icons-material/AttachmentOutlined';
import ClassIcon from '@mui/icons-material/ClassOutlined';
import ForumIcon from '@mui/icons-material/ForumOutlined';
import LaunchIcon from '@mui/icons-material/Launch';
import LockIcon from '@mui/icons-material/LockOutlined';
import MenuBookIcon from '@mui/icons-material/MenuBookOutlined';
import SearchIcon from '@mui/icons-material/Search';
import SendIcon from '@mui/icons-material/Send';
import type {
  ComentarioConAutor,
  CursoConTareas,
  CursoDetalle,
  GrupoConCiclo,
  HijoPortalFamilia,
} from '@escuela/dominio';

import {
  Cargando,
  EstadoError,
  EstadoVacio,
  FilaKpis,
  Kpi,
  KpisEsqueleto,
  Pagina,
  Seccion,
  useAviso,
  usePermisos,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import {
  aulaEscolar,
  docentesEscolares,
  idsDeMisCursos,
  miPapelEnCurso,
  misCursos,
  portalFamilia,
  type AlcanceDocente,
} from '../../lib/api';
import { numero } from '../../lib/formato';
import { diasDesdeHoy, fechaEscolarDeHoy, fechaMedia, hora } from '../../lib/reloj';
import { Hilo } from './_piezas/hilo';

/**
 * Aula — cursos, materiales, tareas y comentarios.
 *
 * De lo que había, esto es lo más cercano a un producto: ya tenía
 * maestro-detalle y ya tenía las cuatro cosas que un aula necesita. Lo que se
 * arregla son cuatro cosas concretas:
 *
 * 1. **Cuatro formularios compartían un solo `enviando`.** Publicar un
 *    comentario dejaba muertos a la vez el alta de curso, el alta de tarea y
 *    el alta de material, y ninguno de los cuatro botones decía cuál estaba
 *    esperando. Ahora `enviando` dice QUÉ se está mandando: el que espera se
 *    marca y los otros tres siguen funcionando.
 *
 * 2. **Los comentarios eran un hilo plano sin cara.** Ahora llevan `Iniciales`
 *    y una etiqueta de quién habla — ver `_piezas/hilo.tsx`.
 *
 * 3. **Quién da una materia lo dice `DocenteCurso`, no `Curso.docenteUsuarioId`.**
 *    (T0-DOCENTE-ALCANCE; aquí decía que `GET /cursos` devolvía el plantel
 *    entero al docente y que por eso se filtraba en el cliente por
 *    `docenteUsuarioId`.) Las dos mitades de esa frase dejaron de ser ciertas
 *    en S3-ACADEMICO:
 *
 *    - `alcanceDe()` de `aula.controller.ts` recorta al DOCENTE con
 *      `cursoIdsVigentes()`. Lo que llega ya son sus materias.
 *    - `docenteUsuarioId` es **un** titular congelado, sin papel ni vigencia.
 *      Filtrar por él le borraba la pantalla al auxiliar, al suplente y al
 *      co-titular: «Mis materias (0)», el aviso «De otro docente» sobre su
 *      propia materia, y ni tarea ni material que dar de alta en ella.
 *
 *    Ahora la pertenencia la contesta `GET /docentes/mis-cursos`, que además
 *    trae el papel: la tarjeta dice «Tu materia · Suplente» cuando toca. El
 *    selector «mías / todo el plantel» se queda, pero solo aparece cuando de
 *    verdad hay dos cosas distintas que mirar — el caso de dirección, que sí
 *    recibe el plantel entero y puede además dar clase.
 *
 * 4. **Los materiales son solo URL, y es a propósito.** No es una carencia
 *    pendiente de resolver: no se suben binarios de menores a este API
 *    (ADR-0005, y el comentario de `agregarMaterial` en `lms.service.ts`). La
 *    pantalla lo dice donde toca en vez de dejar un hueco que parece un bug.
 *
 * ── Lo que esta pantalla NO puede hacer ──
 *
 * Calificar una entrega. El campo `Entrega.calificacion` existe en el modelo y
 * viene lleno en cuatro de cada cinco entregas sembradas, pero no hay ninguna
 * ruta que lo escriba. Se enseña en modo lectura y se dice; inventarse un
 * `PATCH` aquí sería inventarse un endpoint.
 */

type Formulario = 'curso' | 'tarea' | 'material' | 'comentario' | 'entrega';
type Ambito = 'mias' | 'todas';

/*
 * Las fechas del aula salen de `lib/reloj.ts`: van en la zona del plantel y en
 * 12 h con a.m./p.m., como el resto del panel. Aquí había tres
 * `Intl.DateTimeFormat` propios sin `timeZone` —uno de ellos, `FECHA_HORA`, ni
 * siquiera se usaba— y en 24 h. Una tarea que vence «a las 15:00» vista desde
 * un portátil con la hora mal puesta decía otra cosa, y ese es el dato con el
 * que una familia organiza la tarde.
 */

export default function PantallaAula() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const tenantId = yo?.tenantId ?? null;
  const puedeDarClase = permisos.puedeDarClase;
  const puedeCrearCursos = permisos.puedeCrearCursos;

  // ── Datos ────────────────────────────────────────────────────────────────
  const [cursos, setCursos] = React.useState<CursoConTareas[] | null>(null);
  const [errorCursos, setErrorCursos] = React.useState<unknown>(null);
  const [grupos, setGrupos] = React.useState<GrupoConCiclo[]>([]);
  const [hijos, setHijos] = React.useState<HijoPortalFamilia[]>([]);

  const [cursoId, setCursoId] = React.useState<string | null>(null);
  const [detalle, setDetalle] = React.useState<CursoDetalle | null>(null);
  const [errorDetalle, setErrorDetalle] = React.useState<unknown>(null);

  const [tareaId, setTareaId] = React.useState<string | null>(null);
  const [comentarios, setComentarios] = React.useState<ComentarioConAutor[] | null>(null);

  /**
   * Qué materias da quien mira, según `DocenteCurso`. `null` = todavía no se
   * sabe (cargando, o la petición falló). Ver `elAlcanceDecide`, más abajo.
   */
  const [alcance, setAlcance] = React.useState<AlcanceDocente | null>(null);
  const [alcanceResuelto, setAlcanceResuelto] = React.useState(false);

  // ── Interfaz ─────────────────────────────────────────────────────────────
  /**
   * `null` = nadie ha tocado el selector todavía, así que manda el rol: el
   * docente aterriza en lo suyo y dirección en el plantel, que es lo que cada
   * uno viene a ver. Antes el estado arrancaba en `'mias'` para todos.
   */
  const [ambito, setAmbito] = React.useState<Ambito | null>(null);
  const [busqueda, setBusqueda] = React.useState('');

  /**
   * Qué formulario está esperando al servidor.
   *
   * Antes era un `enviando: boolean` compartido por los cuatro. Cada uno tiene
   * su propio destino y su propio fallo, así que cada uno espera por su cuenta.
   */
  const [enviando, setEnviando] = React.useState<Formulario | null>(null);

  const [nuevoCurso, setNuevoCurso] = React.useState({ nombre: '', grupoId: '' });
  const [nuevaTarea, setNuevaTarea] = React.useState({ titulo: '', descripcion: '', venceEn: '' });
  const [nuevoMaterial, setNuevoMaterial] = React.useState({ titulo: '', url: '' });
  const [nuevoComentario, setNuevoComentario] = React.useState('');
  const [alumnoEntrega, setAlumnoEntrega] = React.useState('');

  // ── Carga ────────────────────────────────────────────────────────────────
  const cargarCursos = React.useCallback(async () => {
    if (!tenantId) return;
    setErrorCursos(null);
    try {
      setCursos(await aulaEscolar.cursos(tenantId));
    } catch (e) {
      setCursos([]);
      setErrorCursos(e);
    }
  }, [tenantId]);

  React.useEffect(() => {
    void cargarCursos();
  }, [cargarCursos]);

  /**
   * Cuáles de estas materias son mías. **El TUTOR no puede preguntarlo**
   * (`DocentesController` no lo incluye: sería un 403 seguro), y tampoco le
   * hace falta: el aula ya le contesta con las de sus hijos.
   */
  React.useEffect(() => {
    if (!tenantId || !puedeDarClase) {
      setAlcanceResuelto(true);
      return;
    }
    let cancelado = false;
    setAlcanceResuelto(false);
    docentesEscolares
      .misCursos(tenantId)
      .then((a) => {
        if (!cancelado) setAlcance(a);
      })
      .catch(() => {
        // Sin alcance no se degrada a «no tienes nada»: eso es exactamente el
        // defecto que esta pantalla venía arrastrando. Se degrada a lo que ya
        // garantiza el servidor — ver `elAlcanceDecide`.
        if (!cancelado) setAlcance(null);
      })
      .finally(() => {
        if (!cancelado) setAlcanceResuelto(true);
      });
    return () => {
      cancelado = true;
    };
  }, [tenantId, puedeDarClase]);

  React.useEffect(() => {
    if (!tenantId || !puedeCrearCursos) return;
    aulaEscolar
      .grupos(tenantId)
      .then(setGrupos)
      .catch(() => setGrupos([]));
  }, [tenantId, puedeCrearCursos]);

  React.useEffect(() => {
    if (!tenantId || !permisos.esTutor) return;
    portalFamilia
      .hijos(tenantId)
      .then((h) => {
        setHijos(h);
        setAlumnoEntrega((a) => a || h[0]?.id || '');
      })
      .catch(() => setHijos([]));
  }, [tenantId, permisos.esTutor]);

  const cargarDetalle = React.useCallback(
    async (id: string) => {
      if (!tenantId) return;
      setErrorDetalle(null);
      try {
        const d = await aulaEscolar.curso(tenantId, id);
        setDetalle(d);
        setTareaId((prev) => (prev && d.tareas.some((t) => t.id === prev) ? prev : (d.tareas[0]?.id ?? null)));
      } catch (e) {
        setDetalle(null);
        setErrorDetalle(e);
      }
    },
    [tenantId],
  );

  React.useEffect(() => {
    if (!cursoId) {
      setDetalle(null);
      return;
    }
    setDetalle(null);
    void cargarDetalle(cursoId);
  }, [cursoId, cargarDetalle]);

  React.useEffect(() => {
    if (!tenantId || !tareaId) {
      setComentarios(null);
      return;
    }
    let cancelado = false;
    setComentarios(null);
    // El detalle del curso ya trae `tareas[].comentarios`, pero SIN el autor
    // resuelto: son `ComentarioTarea` pelados con un `autorUsuarioId`. El hilo
    // necesita nombres, así que se pide la ruta que los trae.
    aulaEscolar
      .comentarios(tenantId, tareaId)
      .then((c) => {
        if (!cancelado) setComentarios(c);
      })
      .catch(() => {
        if (!cancelado) setComentarios([]);
      });
    return () => {
      cancelado = true;
    };
  }, [tenantId, tareaId]);

  // ── Derivados ────────────────────────────────────────────────────────────

  const esDocentePuro = permisos.rol === 'DOCENTE' && !permisos.esSuperAdmin;

  /** Los ids de las materias que doy, tal cual los mandó `DocenteCurso`. */
  const mios = React.useMemo(() => idsDeMisCursos(alcance), [alcance]);

  /**
   * ¿Se puede confiar en `mios` para decir «esta materia no es tuya»?
   *
   * Solo cuando la respuesta llegó. Mientras carga —o si falló— un conjunto
   * vacío significa «no sé», no «ninguna», y tratarlo como «ninguna» es
   * literalmente el defecto que se vino a arreglar, con otra excusa.
   *
   * Cuando no se puede confiar, la respuesta segura NO es esconderlo todo: es
   * lo que el servidor ya garantiza por su cuenta. A un DOCENTE `GET /cursos`
   * le manda solo lo suyo, y a dirección le deja tocar el plantel entero. Así
   * que en la duda, la materia abierta se trata como propia; si aun así no lo
   * fuera, el 403 del servidor sigue estando ahí y es quien manda.
   */
  const elAlcanceDecide = alcanceResuelto && alcance != null;

  /**
   * Las materias que doy, de las que esta pantalla tiene delante.
   *
   * A un TUTOR el API ya le manda solo los cursos de los grupos de sus hijos,
   * así que para él «mías» y «todas» son lo mismo y el selector no aparece.
   * A ADMIN y DIRECTOR el plantel entero SÍ es la respuesta correcta, y ahora
   * pueden además separar sus propias materias de las del colegio: antes ese
   * corte no existía para ellos porque `docenteUsuarioId` no lo sabía decir.
   */
  const propios = React.useMemo(() => misCursos(cursos ?? [], mios), [cursos, mios]);
  const ofreceAmbito = elAlcanceDecide && mios.size > 0 && (cursos ?? []).length > propios.length;
  const ambitoActual: Ambito = ambito ?? (esDocentePuro ? 'mias' : 'todas');

  const listados = React.useMemo(() => {
    const base = ofreceAmbito && ambitoActual === 'mias' ? propios : (cursos ?? []);
    const texto = busqueda.trim().toLowerCase();
    if (!texto) return base;
    return base.filter(
      (c) =>
        c.nombre.toLowerCase().includes(texto) || c.grupo.nombre.toLowerCase().includes(texto),
    );
  }, [ofreceAmbito, ambitoActual, propios, cursos, busqueda]);

  // El primer curso de la lista, para no aterrizar en un detalle vacío.
  React.useEffect(() => {
    if (listados.length === 0) return;
    setCursoId((c) => (listados.some((x) => x.id === c) ? c : listados[0]!.id));
  }, [listados]);

  const tarea = detalle?.tareas.find((t) => t.id === tareaId) ?? null;
  /**
   * `detalle.docenteUsuarioId === yo.id` era lo que había aquí, y con eso un
   * auxiliar veía «De otro docente» encima de su propia materia y se quedaba
   * sin poder publicar una tarea en ella.
   */
  const esMiCurso = detalle != null && (elAlcanceDecide ? mios.has(detalle.id) : true);
  /** TITULAR, AUXILIAR o SUPLENTE. Solo para la etiqueta; el permiso es `esMiCurso`. */
  const miPapel = miPapelEnCurso(alcance, detalle?.id);
  /** Solo quien da el curso, o dirección, puede dar de alta dentro de él. */
  const puedeEditarCurso = puedeDarClase && (!esDocentePuro || esMiCurso);
  /** Distinguir «mía» de «del colegio» solo tiene sentido si mira alguien que da clase. */
  const distingueMisMaterias = puedeDarClase && (esDocentePuro || mios.size > 0);

  const totales = React.useMemo(() => {
    const base = ofreceAmbito && ambitoActual === 'mias' ? propios : (cursos ?? []);
    return {
      cursos: base.length,
      tareas: base.reduce((n, c) => n + c._count.tareas, 0),
      materiales: base.reduce((n, c) => n + c._count.materiales, 0),
    };
  }, [ofreceAmbito, ambitoActual, propios, cursos]);

  // ── Altas ────────────────────────────────────────────────────────────────
  async function crearCurso(e: React.FormEvent) {
    e.preventDefault();
    if (!tenantId || !nuevoCurso.nombre.trim() || !nuevoCurso.grupoId) return;
    setEnviando('curso');
    try {
      const c = await aulaEscolar.crearCurso(tenantId, {
        nombre: nuevoCurso.nombre.trim(),
        grupoId: nuevoCurso.grupoId,
        /*
         * El único `docenteUsuarioId` que queda en esta pantalla, y se queda a
         * propósito: aquí no decide un permiso, es lo que hace que el permiso
         * exista. `LmsService.crearCurso` lo usa para crear la asignación
         * TITULAR en `DocenteCurso` (`lms.service.ts:125-134`); sin él el curso
         * nace sin nadie que lo pueda dar.
         *
         * Que hoy valga siempre `undefined` es un hueco conocido, no un olvido:
         * el alta solo la ve `puedeCrearCursos` (ADMIN/DIRECTOR), y ponerle de
         * titular a quien lo crea llenaría `DocenteCurso` de direcciones que no
         * dan clase. Asignar docente es `POST /cursos/:id/docentes`, que existe
         * y todavía no tiene pantalla (va en T1). Hasta entonces el aviso de
         * abajo lo dice en voz alta en vez de dejar un curso mudo.
         */
        docenteUsuarioId: esDocentePuro ? yo?.id : undefined,
      });
      setNuevoCurso({ nombre: '', grupoId: '' });
      aviso.exito(
        esDocentePuro
          ? `Se creó «${c.nombre}»`
          : `Se creó «${c.nombre}». Todavía no tiene docente asignado: nadie la verá como suya hasta que se le asigne uno.`,
      );
      await cargarCursos();
      setCursoId(c.id);
    } catch (err) {
      aviso.desdeError(err);
    } finally {
      setEnviando(null);
    }
  }

  async function crearTarea(e: React.FormEvent) {
    e.preventDefault();
    if (!tenantId || !cursoId || !nuevaTarea.titulo.trim()) return;
    setEnviando('tarea');
    try {
      const t = await aulaEscolar.crearTarea(tenantId, cursoId, {
        titulo: nuevaTarea.titulo.trim(),
        descripcion: nuevaTarea.descripcion.trim(),
        venceEn: nuevaTarea.venceEn ? new Date(nuevaTarea.venceEn).toISOString() : undefined,
      });
      setNuevaTarea({ titulo: '', descripcion: '', venceEn: '' });
      aviso.exito(`Se creó la tarea «${t.titulo}»`);
      await cargarDetalle(cursoId);
      setTareaId(t.id);
      await cargarCursos();
    } catch (err) {
      aviso.desdeError(err);
    } finally {
      setEnviando(null);
    }
  }

  async function agregarMaterial(e: React.FormEvent) {
    e.preventDefault();
    if (!tenantId || !cursoId || !nuevoMaterial.url.trim()) return;
    setEnviando('material');
    try {
      await aulaEscolar.agregarMaterial(tenantId, cursoId, {
        titulo: nuevoMaterial.titulo.trim() || nuevoMaterial.url.trim(),
        url: nuevoMaterial.url.trim(),
      });
      setNuevoMaterial({ titulo: '', url: '' });
      aviso.exito('Se agregó el enlace al material');
      await cargarDetalle(cursoId);
    } catch (err) {
      aviso.desdeError(err);
    } finally {
      setEnviando(null);
    }
  }

  async function comentar(e: React.FormEvent) {
    e.preventDefault();
    if (!tenantId || !tareaId || !nuevoComentario.trim()) return;
    setEnviando('comentario');
    try {
      await aulaEscolar.comentar(tenantId, tareaId, nuevoComentario.trim());
      setNuevoComentario('');
      setComentarios(await aulaEscolar.comentarios(tenantId, tareaId));
    } catch (err) {
      aviso.desdeError(err);
    } finally {
      setEnviando(null);
    }
  }

  async function entregar(e: React.FormEvent) {
    e.preventDefault();
    if (!tenantId || !tareaId || !alumnoEntrega) return;
    setEnviando('entrega');
    try {
      await aulaEscolar.entregar(tenantId, tareaId, alumnoEntrega);
      const hijo = hijos.find((h) => h.id === alumnoEntrega);
      aviso.exito(`Quedó registrada la entrega de ${hijo?.persona.nombre ?? 'tu hijo'}`);
      if (cursoId) await cargarDetalle(cursoId);
    } catch (err) {
      aviso.desdeError(err);
    } finally {
      setEnviando(null);
    }
  }

  // ── Sin colegio ──────────────────────────────────────────────────────────
  if (!tenantId) {
    return (
      <Pagina titulo="Aula">
        <EstadoVacio
          titulo="Tu usuario no tiene colegio asignado"
          descripcion="El aula pertenece a un plantel. Pide a administración que te asocie a uno."
        />
      </Pagina>
    );
  }

  if (!permisos.puedeVerAula) {
    return (
      <Pagina titulo="Aula">
        <EstadoVacio
          icono={<LockIcon />}
          titulo="Tu cuenta no entra al aula"
          descripcion="Las materias, tareas y el hilo con las familias los llevan docentes y tutores. Si necesitas algo del aula, pídeselo a quien dé la clase."
        />
      </Pagina>
    );
  }

  const cargando = cursos === null;

  return (
    <Pagina
      titulo="Aula"
      descripcion={
        permisos.esTutor
          ? 'Las materias de tus hijos: material de consulta, tareas y el hilo con el docente.'
          : 'Materias, material de consulta, tareas y comentarios. Aquí se coordina la clase; el contenido vive donde ya esté.'
      }
    >
      {errorCursos != null && <EstadoError error={errorCursos} onReintentar={() => void cargarCursos()} />}

      <FilaKpis>
        {cargando ? (
          <KpisEsqueleto n={3} />
        ) : (
          <>
            <Kpi
              etiqueta="Materias"
              valor={numero(totales.cursos)}
              ayuda={
                ofreceAmbito && ambitoActual === 'mias'
                  ? `tuyas, de ${numero((cursos ?? []).length)} del plantel`
                  : permisos.esTutor
                    ? 'de los grupos de tus hijos'
                    : esDocentePuro
                      ? 'las que das ahora mismo'
                      : 'en todo el plantel'
              }
              icono={<ClassIcon />}
            />
            <Kpi
              etiqueta="Tareas"
              valor={numero(totales.tareas)}
              ayuda="publicadas en esas materias"
              icono={<AssignmentIcon />}
            />
            <Kpi
              etiqueta="Material"
              valor={numero(totales.materiales)}
              ayuda="enlaces de consulta"
              detalle="Solo enlaces. Aquí no se suben archivos y es una decisión de privacidad, no algo que falte por hacer: el material se queda donde ya está y el aula guarda el enlace."
              icono={<MenuBookIcon />}
            />
          </>
        )}
      </FilaKpis>

      <Box
        sx={{
          display: 'grid',
          gap: 2,
          gridTemplateColumns: { xs: '1fr', md: '300px minmax(0, 1fr)' },
          alignItems: 'start',
        }}
      >
        {/* ── Lista de materias ───────────────────────────────────────────── */}
        <Card component="nav" aria-label="Materias">
          <CardContent>
            <Stack spacing={1.5}>
              {ofreceAmbito && (
                <TextField
                  select
                  size="small"
                  label="Mostrar"
                  fullWidth
                  value={ambitoActual}
                  onChange={(e) => setAmbito(e.target.value as Ambito)}
                  // Solo aparece cuando hay dos cosas distintas que mirar: que
                  // quien mira dé alguna materia y además reciba más de las
                  // suyas. A un DOCENTE eso ya no le pasa —el servidor le manda
                  // solo lo suyo—, así que en la práctica es de dirección.
                  helperText={
                    ambitoActual === 'mias'
                      ? 'Las materias que das tú, según las asignaciones vigentes.'
                      : 'Todo el plantel.'
                  }
                >
                  <MenuItem value="mias">Mis materias ({propios.length})</MenuItem>
                  <MenuItem value="todas">Todo el plantel ({(cursos ?? []).length})</MenuItem>
                </TextField>
              )}

              {(cursos ?? []).length > 8 && (
                <TextField
                  size="small"
                  label="Buscar materia o grupo"
                  fullWidth
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  InputProps={{ startAdornment: <SearchIcon fontSize="small" sx={{ mr: 1 }} /> }}
                />
              )}

              {cargando ? (
                <Cargando etiqueta="Cargando materias…" alto={200} />
              ) : listados.length === 0 ? (
                <EstadoVacio
                  enTarjeta={false}
                  icono={<ClassIcon />}
                  titulo={
                    busqueda
                      ? 'Ninguna materia coincide'
                      : (ofreceAmbito && ambitoActual === 'mias') || esDocentePuro
                        ? 'No tienes materias asignadas'
                        : 'Todavía no hay materias'
                  }
                  descripcion={
                    busqueda
                      ? 'Prueba con otro trozo del nombre o con el nombre del grupo.'
                      : ofreceAmbito && ambitoActual === 'mias'
                        ? 'No das ninguna materia ahora mismo. Cambia a «Todo el plantel» para ver las del colegio.'
                        : esDocentePuro
                          ? // El servidor ya recortó: si no llegó nada, es que
                            // no tiene asignaciones vigentes en `DocenteCurso`,
                            // no que la pantalla se las esté escondiendo.
                            'Nadie te ha asignado una materia todavía, o tu asignación ya venció. Dirección lo arregla desde la ficha del curso.'
                          : 'Las materias las da de alta el docente o la dirección desde esta misma pantalla.'
                  }
                />
              ) : (
                <Stack
                  component="ul"
                  spacing={0.5}
                  className="ae-scroll-fino"
                  sx={{ listStyle: 'none', m: 0, p: 0, maxHeight: 460, overflowY: 'auto' }}
                >
                  {listados.map((c) => {
                    const activo = c.id === cursoId;
                    return (
                      <Box component="li" key={c.id}>
                        <Box
                          component="button"
                          type="button"
                          onClick={() => setCursoId(c.id)}
                          aria-current={activo ? 'true' : undefined}
                          sx={{
                            all: 'unset',
                            boxSizing: 'border-box',
                            display: 'block',
                            width: '100%',
                            px: 1.5,
                            py: 1,
                            cursor: 'pointer',
                            borderRadius: 'var(--ae-radio-md)',
                            // El activo se marca con fondo Y con una barra a la
                            // izquierda: en la lista de treinta y nueve, el
                            // fondo solo no se distingue al pasar el ratón.
                            borderLeft: `3px solid ${activo ? 'var(--ae-primario)' : 'transparent'}`,
                            bgcolor: activo ? 'var(--ae-primario-fondo)' : 'transparent',
                            '&:hover': { bgcolor: 'var(--ae-superficie-hundida)' },
                            '&:focus-visible': {
                              outline: 'var(--ae-foco-grosor) solid var(--ae-foco)',
                            },
                          }}
                        >
                          <Typography variant="body2" sx={{ fontWeight: activo ? 700 : 500 }}>
                            {c.nombre}
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                            {c.grupo.nombre} · {c._count.tareas}{' '}
                            {c._count.tareas === 1 ? 'tarea' : 'tareas'}
                          </Typography>
                        </Box>
                      </Box>
                    );
                  })}
                </Stack>
              )}
            </Stack>
          </CardContent>
        </Card>

        {/* ── Detalle ─────────────────────────────────────────────────────── */}
        <Stack spacing={2} sx={{ minWidth: 0 }}>
          {errorDetalle != null && (
            <EstadoError
              error={errorDetalle}
              onReintentar={() => cursoId && void cargarDetalle(cursoId)}
            />
          )}

          {!cargando && listados.length === 0 && puedeCrearCursos && (
            <EstadoVacio
              icono={<ClassIcon />}
              titulo="Todavía no hay materias"
              descripcion="Una materia vive en un grupo del ciclo escolar. Dala de alta aquí abajo y ya podrás colgar tareas y material."
            />
          )}

          {cursoId && detalle === null && errorDetalle == null && (
            <Cargando etiqueta="Abriendo la materia…" alto={180} />
          )}

          {detalle && (
            <>
              <Card>
                <CardContent>
                  <Stack
                    direction={{ xs: 'column', sm: 'row' }}
                    spacing={1}
                    justifyContent="space-between"
                    alignItems={{ sm: 'flex-start' }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="h4" component="h2">
                        {detalle.nombre}
                      </Typography>
                      <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                        Grupo {detalle.grupo.nombre}
                      </Typography>
                    </Box>
                    {distingueMisMaterias && (
                      <Chip
                        size="small"
                        variant="outlined"
                        color={esMiCurso ? 'primary' : 'default'}
                        // El papel sale de `DocenteCurso`. Antes esto decía «De
                        // otro docente» a un auxiliar sobre su propia materia,
                        // porque miraba el titular congelado de `Curso`.
                        label={
                          !esMiCurso
                            ? 'De otro docente'
                            : miPapel && miPapel !== 'TITULAR'
                              ? `Tu materia · ${miPapel === 'AUXILIAR' ? 'Auxiliar' : 'Suplente'}`
                              : 'Tu materia'
                        }
                      />
                    )}
                  </Stack>

                  {esDocentePuro && !esMiCurso && (
                    <Alert severity="info" sx={{ mt: 2 }}>
                      Puedes leerla, pero no dar de alta nada aquí: no figuras entre sus docentes
                      vigentes. Si deberías darla —una suplencia que empieza hoy, un curso que te
                      acaban de pasar—, dirección lo arregla asignándote al curso; no es algo que
                      se resuelva desde esta pantalla.
                    </Alert>
                  )}
                </CardContent>
              </Card>

              {/* ── Material ────────────────────────────────────────────── */}
              <Seccion
                titulo="Material de consulta"
                descripcion="Enlaces a lo que hay que leer o ver. Se abren en otra pestaña."
              >
                <Card>
                  <CardContent>
                    {detalle.materiales.length === 0 ? (
                      <EstadoVacio
                        enTarjeta={false}
                        icono={<MenuBookIcon />}
                        titulo="Sin material todavía"
                        descripcion="Aquí van los enlaces a lo que la clase tiene que leer o ver. El docente los añade desde el formulario de abajo."
                      />
                    ) : (
                      <Stack component="ul" spacing={1} sx={{ listStyle: 'none', m: 0, p: 0 }}>
                        {detalle.materiales.map((m) => (
                          <Stack
                            component="li"
                            key={m.id}
                            direction="row"
                            spacing={1}
                            alignItems="center"
                            sx={{ minWidth: 0 }}
                          >
                            <AttachmentIcon fontSize="small" sx={{ color: 'var(--ae-texto-tenue)' }} aria-hidden />
                            <MuiLink
                              href={m.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              sx={{ minWidth: 0, wordBreak: 'break-word' }}
                            >
                              {m.titulo}
                              <LaunchIcon fontSize="inherit" sx={{ ml: 0.5, verticalAlign: 'middle' }} />
                            </MuiLink>
                          </Stack>
                        ))}
                      </Stack>
                    )}

                    {puedeEditarCurso && (
                      <>
                        <Divider sx={{ my: 2 }} />
                        <Box component="form" onSubmit={(e) => void agregarMaterial(e)}>
                          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems="flex-start">
                            <TextField
                              size="small"
                              label="Cómo se llama"
                              value={nuevoMaterial.titulo}
                              onChange={(e) =>
                                setNuevoMaterial((s) => ({ ...s, titulo: e.target.value }))
                              }
                              sx={{ minWidth: 200 }}
                            />
                            <TextField
                              size="small"
                              label="Dirección del enlace"
                              type="url"
                              required
                              fullWidth
                              placeholder="https://…"
                              value={nuevoMaterial.url}
                              onChange={(e) => setNuevoMaterial((s) => ({ ...s, url: e.target.value }))}
                              // Esto no es una limitación pendiente: es la
                              // decisión. Decirlo aquí evita que cada docente
                              // que llega busque el botón de subir archivo.
                              helperText="No se suben archivos: este sistema no guarda documentos de menores, así que el material vive donde ya está (Drive, YouTube, la editorial) y aquí queda el enlace."
                            />
                            <Button
                              type="submit"
                              variant="outlined"
                              disabled={enviando === 'material' || !nuevoMaterial.url.trim()}
                              sx={{ flexShrink: 0, mt: { sm: 0.25 } }}
                            >
                              {enviando === 'material' ? 'Agregando…' : 'Agregar'}
                            </Button>
                          </Stack>
                        </Box>
                      </>
                    )}
                  </CardContent>
                </Card>
              </Seccion>

              {/* ── Tareas ──────────────────────────────────────────────── */}
              <Seccion titulo="Tareas" descripcion="Elige una para ver su hilo y sus entregas.">
                <Card>
                  <CardContent>
                    {detalle.tareas.length === 0 ? (
                      <EstadoVacio
                        enTarjeta={false}
                        icono={<AssignmentIcon />}
                        titulo="Esta materia no tiene tareas"
                        descripcion="Cuando el docente publique una, aparecerá aquí con su fecha de entrega y su hilo de comentarios."
                      />
                    ) : (
                      <Stack
                        component="ul"
                        direction="row"
                        spacing={1}
                        sx={{ listStyle: 'none', m: 0, p: 0, flexWrap: 'wrap', gap: 1 }}
                      >
                        {detalle.tareas.map((t) => (
                          <Box component="li" key={t.id}>
                            <Button
                              variant={t.id === tareaId ? 'contained' : 'outlined'}
                              size="small"
                              onClick={() => setTareaId(t.id)}
                              aria-current={t.id === tareaId ? 'true' : undefined}
                              sx={{ textTransform: 'none' }}
                            >
                              {t.titulo}
                            </Button>
                          </Box>
                        ))}
                      </Stack>
                    )}

                    {puedeEditarCurso && (
                      <>
                        <Divider sx={{ my: 2 }} />
                        <Box component="form" onSubmit={(e) => void crearTarea(e)}>
                          <Stack spacing={1.5}>
                            <Typography variant="subtitle2" component="h3">
                              Nueva tarea
                            </Typography>
                            <TextField
                              size="small"
                              label="Título"
                              required
                              fullWidth
                              value={nuevaTarea.titulo}
                              onChange={(e) => setNuevaTarea((s) => ({ ...s, titulo: e.target.value }))}
                            />
                            <TextField
                              size="small"
                              label="Qué hay que hacer"
                              multiline
                              minRows={2}
                              fullWidth
                              value={nuevaTarea.descripcion}
                              onChange={(e) =>
                                setNuevaTarea((s) => ({ ...s, descripcion: e.target.value }))
                              }
                            />
                            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems="flex-start">
                              <TextField
                                size="small"
                                label="Se entrega antes de"
                                type="datetime-local"
                                InputLabelProps={{ shrink: true }}
                                value={nuevaTarea.venceEn}
                                onChange={(e) =>
                                  setNuevaTarea((s) => ({ ...s, venceEn: e.target.value }))
                                }
                                helperText="Opcional. Sin fecha, la tarea no vence."
                              />
                              <Button
                                type="submit"
                                variant="contained"
                                disabled={enviando === 'tarea' || !nuevaTarea.titulo.trim()}
                                sx={{ mt: { sm: 0.25 } }}
                              >
                                {enviando === 'tarea' ? 'Creando…' : 'Crear tarea'}
                              </Button>
                            </Stack>
                          </Stack>
                        </Box>
                      </>
                    )}
                  </CardContent>
                </Card>
              </Seccion>

              {/* ── La tarea elegida ────────────────────────────────────── */}
              {tarea && (
                <Seccion titulo={tarea.titulo} descripcion={vencimiento(tarea.venceEn)}>
                  <Card>
                    <CardContent>
                      {tarea.descripcion && (
                        <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', mb: 2 }}>
                          {tarea.descripcion}
                        </Typography>
                      )}

                      <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                        <Chip
                          size="small"
                          variant="outlined"
                          label={`${tarea.entregas.length} ${tarea.entregas.length === 1 ? 'entrega' : 'entregas'}`}
                        />
                        <Tooltip title="Las calificaciones de las entregas se pueden consultar aquí, pero todavía no se cambian desde el panel: se capturan en Boletas.">
                          <Chip
                            size="small"
                            variant="outlined"
                            label={`${tarea.entregas.filter((e) => e.calificacion !== null).length} con calificación`}
                          />
                        </Tooltip>
                        {tarea.rubrica && (
                          <Chip
                            size="small"
                            variant="outlined"
                            label={`Rúbrica: ${tarea.rubrica.nombre} (${tarea.rubrica.criterios.length} criterios)`}
                          />
                        )}
                      </Stack>

                      {puedeEditarCurso && tarea.entregas.length > 0 && (
                        <Alert severity="info" sx={{ mt: 2 }}>
                          <AlertTitle>Las entregas todavía no se califican desde aquí</AlertTitle>
                          El sistema guarda una nota por entrega y la mayoría ya la tiene, pero no
                          hay todavía forma de escribirla desde el panel: se puede leer y no
                          cambiar. La calificación que va a la boleta sí se captura, y va en
                          Boletas.
                        </Alert>
                      )}
                    </CardContent>
                  </Card>

                  {/* ── Hilo ──────────────────────────────────────────── */}
                  <Card>
                    <CardContent>
                      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
                        <ForumIcon fontSize="small" sx={{ color: 'var(--ae-texto-tenue)' }} aria-hidden />
                        <Typography variant="subtitle1" component="h3">
                          Conversación
                        </Typography>
                      </Stack>

                      {comentarios === null ? (
                        <Cargando etiqueta="Cargando la conversación…" alto={80} />
                      ) : comentarios.length === 0 ? (
                        <EstadoVacio
                          enTarjeta={false}
                          icono={<ForumIcon />}
                          titulo="Nadie ha escrito todavía"
                          descripcion="El hilo lo ven el docente y las familias del grupo. Lo que se escriba aquí no es privado."
                        />
                      ) : (
                        <Hilo comentarios={comentarios} usuarioId={yo?.id} tutorId={yo?.tutorId} />
                      )}

                      <Divider sx={{ my: 2 }} />
                      <Box component="form" onSubmit={(e) => void comentar(e)}>
                        <Stack spacing={1} alignItems="flex-end">
                          <TextField
                            size="small"
                            label="Escribe un mensaje"
                            multiline
                            minRows={2}
                            fullWidth
                            value={nuevoComentario}
                            onChange={(e) => setNuevoComentario(e.target.value)}
                            helperText="Lo leen el docente y las familias del grupo. No es un mensaje privado."
                          />
                          <Button
                            type="submit"
                            variant="contained"
                            startIcon={<SendIcon />}
                            disabled={enviando === 'comentario' || !nuevoComentario.trim()}
                          >
                            {enviando === 'comentario' ? 'Publicando…' : 'Publicar'}
                          </Button>
                        </Stack>
                      </Box>
                    </CardContent>
                  </Card>

                  {/* ── Entrega del tutor ─────────────────────────────── */}
                  {permisos.esTutor && (
                    <Card>
                      <CardContent>
                        <Typography variant="subtitle1" component="h3">
                          Marcar como entregada
                        </Typography>
                        <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', mb: 2 }}>
                          Queda registrado que tu hijo entregó, con la fecha. No se adjunta nada:
                          el trabajo se entrega en clase o por donde diga el docente.
                        </Typography>

                        {hijos.length === 0 ? (
                          <EstadoVacio
                            enTarjeta={false}
                            titulo="No hay hijos vinculados a tu cuenta"
                            descripcion="Sin un hijo vinculado no hay por quién entregar. La vinculación la hace la administración del colegio desde el expediente de la familia."
                          />
                        ) : (
                          <Box component="form" onSubmit={(e) => void entregar(e)}>
                            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                              <TextField
                                select
                                size="small"
                                label="Alumno"
                                value={alumnoEntrega}
                                onChange={(e) => setAlumnoEntrega(e.target.value)}
                                sx={{ minWidth: 220 }}
                              >
                                {hijos.map((h) => (
                                  <MenuItem key={h.id} value={h.id}>
                                    {h.persona.nombre}
                                  </MenuItem>
                                ))}
                              </TextField>
                              <Button
                                type="submit"
                                variant="contained"
                                disabled={enviando === 'entrega' || !alumnoEntrega}
                              >
                                {enviando === 'entrega' ? 'Registrando…' : 'Marcar entregada'}
                              </Button>
                            </Stack>
                          </Box>
                        )}
                      </CardContent>
                    </Card>
                  )}
                </Seccion>
              )}
            </>
          )}

          {/* ── Alta de materia ─────────────────────────────────────────── */}
          {puedeCrearCursos && (
            <Seccion
              titulo="Nueva materia"
              descripcion="Una materia vive en un grupo de un ciclo escolar."
            >
              <Card>
                <CardContent>
                  <Box component="form" onSubmit={(e) => void crearCurso(e)}>
                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="flex-start">
                      <TextField
                        size="small"
                        label="Nombre"
                        required
                        fullWidth
                        value={nuevoCurso.nombre}
                        onChange={(e) => setNuevoCurso((s) => ({ ...s, nombre: e.target.value }))}
                      />
                      <TextField
                        select
                        size="small"
                        label="Grupo"
                        required
                        fullWidth
                        value={grupos.some((g) => g.id === nuevoCurso.grupoId) ? nuevoCurso.grupoId : ''}
                        onChange={(e) => setNuevoCurso((s) => ({ ...s, grupoId: e.target.value }))}
                        disabled={grupos.length === 0}
                        helperText={grupos.length === 0 ? 'No hay grupos dados de alta.' : ' '}
                      >
                        {grupos.map((g) => (
                          <MenuItem key={g.id} value={g.id}>
                            {g.nombre} · {g.ciclo.nombre}
                          </MenuItem>
                        ))}
                      </TextField>
                      <Button
                        type="submit"
                        variant="contained"
                        disabled={
                          enviando === 'curso' || !nuevoCurso.nombre.trim() || !nuevoCurso.grupoId
                        }
                        sx={{ flexShrink: 0, mt: { sm: 0.25 } }}
                      >
                        {enviando === 'curso' ? 'Creando…' : 'Crear'}
                      </Button>
                    </Stack>
                  </Box>
                </CardContent>
              </Card>
            </Seccion>
          )}
        </Stack>
      </Box>
    </Pagina>
  );
}

/**
 * «Vence el 12 de septiembre de 2026», o que no vence.
 *
 * Los días se cuentan **de calendario y en la zona del plantel**, no dividiendo
 * milisegundos entre 86 400 000. Con la resta a secas, una tarea que vence esta
 * noche a las once, mirada a las diez de la mañana, daba `Math.ceil(13 h)` = 1 y
 * decía «faltan 1 día»: falso, y de los que hacen que un niño entregue tarde.
 * Ahora dice «Vence hoy a las 11:00 p.m.», que es la verdad.
 *
 * Y si el día es hoy pero la hora ya pasó, se dice: antes eso también salía
 * como «Vence hoy», y no vence, ya venció.
 */
function vencimiento(venceEn: string | null): string {
  if (!venceEn) return 'Sin fecha de entrega.';
  const cuando = new Date(venceEn);
  const dias = diasDesdeHoy(fechaEscolarDeHoy(cuando));
  const fecha = fechaMedia(cuando);
  if (dias < 0) return `Venció el ${fecha}, a las ${hora(venceEn)}.`;
  if (dias === 0) {
    return cuando.getTime() < Date.now()
      ? `Venció hoy a las ${hora(venceEn)}.`
      : `Vence hoy a las ${hora(venceEn)}.`;
  }
  return `Vence el ${fecha} · faltan ${dias} ${dias === 1 ? 'día' : 'días'}.`;
}
