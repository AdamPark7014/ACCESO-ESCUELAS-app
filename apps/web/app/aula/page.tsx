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
  Chip,
  Divider,
  Link as MuiLink,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import AssignmentIcon from '@mui/icons-material/AssignmentOutlined';
import AttachmentIcon from '@mui/icons-material/AttachmentOutlined';
import ClassIcon from '@mui/icons-material/ClassOutlined';
import ForumIcon from '@mui/icons-material/ForumOutlined';
import LaunchIcon from '@mui/icons-material/Launch';
import LockIcon from '@mui/icons-material/LockOutlined';
import MenuBookIcon from '@mui/icons-material/MenuBookOutlined';
import ViewWeekIcon from '@mui/icons-material/ViewWeekOutlined';
import SearchIcon from '@mui/icons-material/Search';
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
  Pagina,
  Seccion,
  useAviso,
  usePermisos,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import {
  aulaEscolar,
  clase,
  cursoSinDocenteVigente,
  docentesEscolares,
  docentesVigentesDelCurso,
  idsDeMisCursos,
  miPapelEnCurso,
  misCursos,
  portalFamilia,
  type AlcanceDocente,
  type ReglasDeTarea,
} from '../../lib/api';
import { numero, tamanoLegible } from '../../lib/formato';
import { diasDesdeHoy, fechaEscolarDeHoy, fechaMedia, hora } from '../../lib/reloj';
import { Entregas } from './_piezas/entregas';
import { DialogoConstructorCuestionario } from './_piezas/constructor-cuestionario';
import { Hilo } from './_piezas/hilo';
import { HiloPrivado } from './_piezas/hilo-privado';
import { MiEntrega } from './_piezas/mi-entrega';
import { DialogoReglasTarea } from './_piezas/reglas-tarea';
import { Rubricas } from './_piezas/rubricas';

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
 * 4. **Material: liga o archivo.** Desde el 03-12-2026 el maestro también sube
 *    archivos (PDF, Office, imagen…), con el mismo filtro de tipo, antivirus y
 *    cifrado que las entregas (`ClaseService`). Se bajan con la sesión, nunca
 *    con un enlace público.
 *
 * 5. **Calificar ya es una acción, no un dato de fondo.** (T1-CALIFICAR; aquí
 *    decía que no había ruta que escribiera `Entrega.calificacion` y que por
 *    eso se enseñaba en modo lectura.) Ahora existe
 *    `PATCH /tareas/:tareaId/entregas/:entregaId` y la tarea abre la lista
 *    nominal del grupo —quién entregó, quién no, y con qué nota— en
 *    `_piezas/entregas.tsx`. Y las rúbricas, que llevaban cuatro endpoints y
 *    un tipo en el cliente esperando pantalla, están en `_piezas/rubricas.tsx`.
 *
 *    Dos cosas que no hay que confundir al tocar esto:
 *
 *    - La **conversación** de la tarea es pública del grupo. La
 *      **retroalimentación** de una entrega es de ese alumno y su familia.
 *      Son dos campos en dos tablas y no deben acabar en la misma caja.
 *    - La lista de entregas **no** la ve un TUTOR: es el expediente de treinta
 *      menores. Al padre le llega lo suyo por el portal de familia.
 *
 * ── Lo que esta pantalla NO puede hacer ──
 *
 * Asignarle un docente a una materia que nació sin él. Hay endpoint
 * (`POST /cursos/:id/docentes`) pero su pantalla es de Académico, y
 * duplicarla aquí sería tener dos sitios donde se cambia lo mismo. Lo que sí
 * hace es **no callárselo**: una materia sin maestro vigente no aparece en el
 * aula de nadie, y eso se dice donde se ve.
 */

type Formulario = 'curso' | 'tarea' | 'material' | 'archivo' | 'comentario' | 'entrega';
type Ambito = 'mias' | 'todas';

/*
 * Las fechas del aula salen de `lib/reloj.ts`: van en la zona del plantel y en
 * 12 h con a.m./p.m., como el resto del panel. Aquí había tres
 * `Intl.DateTimeFormat` propios sin `timeZone` —uno de ellos, `FECHA_HORA`, ni
 * siquiera se usaba— y en 24 h. Una tarea que vence «a las 15:00» vista desde
 * un portátil con la hora mal puesta decía otra cosa, y ese es el dato con el
 * que una familia organiza la tarde.
 */

/** Un parámetro de la URL, o `null` en el servidor o si no viene. */
function deLaUrl(nombre: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return new URLSearchParams(window.location.search).get(nombre) || null;
  } catch {
    return null;
  }
}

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
  const [hijoPrivado, setHijoPrivado] = React.useState('');
  const entradaArchivo = React.useRef<HTMLInputElement>(null);

  // Enlace directo desde «Mi jornada»: /aula?curso=…&tarea=… aterriza en la
  // tarea por calificar. Se lee de `location` y no con `useSearchParams` para
  // no obligar a envolver la pantalla en <Suspense>. Si el curso no está en el
  // alcance de quien mira, el efecto de abajo cae al primero de su lista.
  const [cursoId, setCursoId] = React.useState<string | null>(null);
  const [detalle, setDetalle] = React.useState<CursoDetalle | null>(null);
  // Bajo 900 px la lista de materias y el detalle van en una sola columna: ahí la lista es un selector (el del
  // sistema en el teléfono), no una caja de 460 px con treinta y nueve botones por los que desplazarse.
  const compacto = useMediaQuery(useTheme().breakpoints.down('md'), { noSsr: true });
  // El detalle de la PRIMERA materia es lo que decide la forma de la pantalla; las siguientes cambian solo su bloque.
  const [detalleVistoUnaVez, setDetalleVistoUnaVez] = React.useState(false);
  React.useEffect(() => {
    if (detalle !== null) setDetalleVistoUnaVez(true);
  }, [detalle]);
  const [errorDetalle, setErrorDetalle] = React.useState<unknown>(null);

  const [tareaId, setTareaId] = React.useState<string | null>(null);
  /** Tarea cuyo cuestionario se está armando. */
  const [armando, setArmando] = React.useState<{ id: string; titulo: string } | null>(null);
  /** Tarea con el diálogo de reglas abierto (fechas, intentos, notas en borrador). */
  const [reglas, setReglas] = React.useState<(ReglasDeTarea & { id: string; titulo: string }) | null>(null);
  React.useEffect(() => {
    // En un efecto y no en el valor inicial: el servidor no tiene URL y el
    // primer render tiene que coincidir con el suyo.
    const c = deLaUrl('curso');
    const t = deLaUrl('tarea');
    if (c) setCursoId(c);
    if (t) setTareaId(t);
  }, []);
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
    // Los comentarios públicos de la tarea ya no los ve la familia ni el alumno (decisión de Adam,
    // 05-12-2026, d): solo el personal lee los que ya existían. La API les contesta 403, así que ni
    // se piden.
    if (!tenantId || !tareaId || !puedeDarClase) {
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
  }, [tenantId, tareaId, puedeDarClase]);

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
  /**
   * T1-CALIFICAR — la lista nominal de entregas es de staff, nunca del TUTOR:
   * son treinta menores con sus notas. Lo suyo le llega por el portal.
   */
  const puedeVerEntregas = puedeDarClase;
  /** A-03: el alumno con cuenta propia ve SU entrega, su nota y su rúbrica; no la lista del grupo. */
  const esAlumno = permisos.rol === 'ALUMNO';
  /**
   * Una materia sin nadie asignado HOY no aparece en el aula de ningún
   * maestro, porque el alcance del docente se resuelve contra `DocenteCurso`.
   * Es lo que le pasa a todo curso que crea dirección, y hasta ahora nadie lo
   * decía en pantalla.
   */
  const sinMaestro = cursoSinDocenteVigente(detalle);
  const susDocentes = docentesVigentesDelCurso(detalle);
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
         * TITULAR en `DocenteCurso`; sin él el curso nace sin nadie que lo
         * pueda dar.
         *
         * Que valga `undefined` cuando quien crea no da clase no es un olvido:
         * el alta solo la ve `puedeCrearCursos` (ADMIN/DIRECTOR), y ponerle de
         * titular a quien la creó llenaría `DocenteCurso` de direcciones que no
         * pisan un salón. Asignar docente es de Académico, que es donde se
         * puede elegir persona, papel y vigencia — y donde otro turno está
         * construyendo esa pantalla; duplicar aquí un selector a medias sería
         * tener dos sitios donde se cambia lo mismo.
         *
         * T1-CALIFICAR — lo que sí cambia es que el agujero deja de ser mudo:
         * el aviso de abajo lleva a donde se arregla, y la materia queda
         * marcada en su propia ficha mientras siga sin nadie.
         */
        docenteUsuarioId: esDocentePuro ? yo?.id : undefined,
      });
      setNuevoCurso({ nombre: '', grupoId: '' });
      aviso.exito(
        esDocentePuro
          ? `Se creó «${c.nombre}»`
          : `Se creó «${c.nombre}», todavía sin maestro: no le aparece a ningún docente hasta que se le asigne uno en Académico.`,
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

  async function subirMaterial(archivo: File) {
    if (!tenantId || !cursoId) return;
    setEnviando('archivo');
    try {
      await clase.subirMaterial(tenantId, cursoId, {
        titulo: nuevoMaterial.titulo.trim() || archivo.name,
        archivo,
      });
      setNuevoMaterial({ titulo: '', url: '' });
      aviso.exito(`Se subió «${archivo.name}» al material.`);
      await cargarDetalle(cursoId);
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
          : 'Materias, material de consulta, tareas y comentarios: aquí se coordina la clase.'
      }
      acciones={
        puedeDarClase ? (
          // Exámenes (07-12-2026): los bancos de preguntas para sortear exámenes distintos por alumno.
          <Button component={Link} href="/aula/banco" variant="outlined">
            Banco de preguntas
          </Button>
        ) : undefined
      }
    >
      {errorCursos != null && <EstadoError error={errorCursos} onReintentar={() => void cargarCursos()} />}

      {/* Las mismas tarjetas en modo «cargando» (etiqueta e icono reales, cifra en esqueleto):
          con un esqueleto genérico la fila crecía 24 px al llegar los datos (CLS en el teléfono). */}
      <FilaKpis>
        <Kpi
          cargando={cargando}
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
          href="#materias"
          etiquetaEnlace="Ver las materias"
          icono={<ClassIcon />}
        />
        <Kpi
          cargando={cargando}
          etiqueta="Tareas"
          valor={numero(totales.tareas)}
          ayuda="publicadas en esas materias"
          href="#tareas"
          etiquetaEnlace="Ver las tareas"
          icono={<AssignmentIcon />}
        />
        <Kpi
          cargando={cargando}
          etiqueta="Material"
          valor={numero(totales.materiales)}
          ayuda="ligas y archivos de consulta"
          href="#material"
          etiquetaEnlace="Ver el material"
          detalle="Ligas a Drive, YouTube o la editorial, y archivos que sube el maestro (se revisan con antivirus y se guardan cifrados)."
          icono={<MenuBookIcon />}
        />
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
        <Card
          component="nav"
          aria-label="Materias"
          id="materias"
          sx={{ scrollMarginTop: 'calc(var(--ae-barra-alto, 64px) + 16px)' }}
        >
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

              {!compacto && (cursos ?? []).length > 8 && (
                <TextField
                  size="small"
                  label="Buscar materia o grupo"
                  fullWidth
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  InputProps={{ startAdornment: <SearchIcon fontSize="small" sx={{ mr: 1 }} /> }}
                />
              )}

              {cargando && compacto ? (
                // Mismo alto que el selector ya cargado (campo y renglón de ayuda): al llegar las materias nada se mueve.
                <TextField select size="small" label="Materia" value="" disabled SelectProps={{ native: true }} InputLabelProps={{ shrink: true }} helperText=" ">
                  <option value="" />
                </TextField>
              ) : cargando ? (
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
              ) : compacto ? (
                <TextField
                  select
                  size="small"
                  label="Materia"
                  value={cursoId ?? ''}
                  onChange={(e) => setCursoId(e.target.value)}
                  SelectProps={{ native: true }}
                  InputLabelProps={{ shrink: true }}
                  helperText={`${listados.length} ${listados.length === 1 ? 'materia' : 'materias'}`}
                >
                  {cursoId === null && (
                    <option value="" disabled>
                      Elige una materia
                    </option>
                  )}
                  {listados.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} · {c.grupo.nombre}
                    </option>
                  ))}
                </TextField>
              ) : (
                <Stack
                  spacing={1.5}
                  className="ae-scroll-fino"
                  sx={{ m: 0, p: 0, maxHeight: 460, overflowY: 'auto' }}
                >
                  {/* Las materias por grupo: un renglón por materia (nombre y cuántas tareas) en vez de dos líneas
                      con el grupo repetido en cada una. Con tres hijos son nueve materias, y a 60 px cada una eran los
                      controles más altos de la pantalla (canon de escritorio: 28–40). */}
                  {Array.from(
                    listados.reduce(
                      (m, c) => m.set(c.grupo.nombre, [...(m.get(c.grupo.nombre) ?? []), c]),
                      new Map<string, typeof listados>(),
                    ),
                  ).map(([grupoNombre, cursosDelGrupo]) => (
                    <Box key={grupoNombre} component="section" aria-label={`Materias de ${grupoNombre}`}>
                      <Typography
                        variant="caption"
                        component="p"
                        sx={{ px: 1.5, pb: 0.5, fontWeight: 700, color: 'var(--ae-texto-suave)' }}
                      >
                        {grupoNombre}
                      </Typography>
                      {/* 8 px entre renglones: a 4 el dedo toca el de al lado (capataz, «objetivos-pegados» en iPad). */}
                      <Stack component="ul" spacing={1} sx={{ listStyle: 'none', m: 0, p: 0 }}>
                        {cursosDelGrupo.map((c) => {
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
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 1,
                                  width: '100%',
                                  minHeight: 36,
                                  '@media (pointer: coarse)': { minHeight: 44 },
                                  // Barra de 2 + 12 = 14: el nombre cae en la misma columna que el texto
                                  // de los campos de arriba (antes 3 + 12 dejaba 1 px de diferencia, capataz).
                                  px: 1.5,
                                  py: 0.5,
                                  cursor: 'pointer',
                                  borderRadius: 'var(--ae-radio-md)',
                                  // El activo se marca con fondo Y con una barra a la
                                  // izquierda: en la lista de treinta y nueve, el
                                  // fondo solo no se distingue al pasar el ratón.
                                  borderLeft: `2px solid ${activo ? 'var(--ae-primario)' : 'transparent'}`,
                                  bgcolor: activo ? 'var(--ae-primario-fondo)' : 'transparent',
                                  '&:hover': { bgcolor: 'var(--ae-superficie-hundida)' },
                                  '&:active': { bgcolor: 'var(--ae-superficie-hundida)' },
                                  '&:focus-visible': {
                                    outline: 'var(--ae-foco-grosor) solid var(--ae-foco)',
                                  },
                                }}
                              >
                                <Typography
                                  variant="body2"
                                  sx={{ fontWeight: activo ? 700 : 500, minWidth: 0, overflowWrap: 'anywhere' }}
                                >
                                  {c.nombre}
                                </Typography>
                                <Typography
                                  variant="caption"
                                  sx={{ color: 'var(--ae-texto-suave)', whiteSpace: 'nowrap', flexShrink: 0 }}
                                >
                                  {c._count.tareas} {c._count.tareas === 1 ? 'tarea' : 'tareas'}
                                </Typography>
                              </Box>
                            </Box>
                          );
                        })}
                      </Stack>
                    </Box>
                  ))}
                </Stack>
              )}
            </Stack>
          </CardContent>
        </Card>

        {/* ── Detalle ─────────────────────────────────────────────────────── */}
        <Stack spacing={2} sx={{ minWidth: 0 }}>
          {/* El detalle de la primera materia decide la forma de esta columna (el aviso, los bloques, el alta de materia):
              mientras llega, UN bloque que se quita al llegar (nodos nuevos). Antes el esqueleto «Abriendo la materia» y el
              alta de materia se movían 280 px al llegar el detalle (CLS 0.2). */}
          {cargando || (!detalleVistoUnaVez && cursoId !== null && detalle === null && errorDetalle == null) ? (
            <Cargando etiqueta="Abriendo la materia…" alto={420} />
          ) : (
            <>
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
                          {susDocentes.length > 0 && (
                            <>
                              {' · '}
                              {susDocentes
                                .map((d) => d.usuario?.nombre ?? d.usuario?.email ?? 'Sin nombre')
                                .join(', ')}
                            </>
                          )}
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
                      {(esMiCurso || puedeCrearCursos) && puedeDarClase && (
                        <Button
                          component={Link}
                          href={`/aula/libro?curso=${encodeURIComponent(detalle.id)}`}
                          variant="outlined"
                          startIcon={<MenuBookIcon />}
                          sx={{ alignSelf: { xs: 'flex-start', sm: 'center' }, flexShrink: 0 }}
                        >
                          Libro de calificaciones
                        </Button>
                      )}
                      {(esMiCurso || puedeCrearCursos) && puedeDarClase && (
                        // Tanda 2: constructor del curso por unidades, con arrastrar y soltar.
                        <Button
                          component={Link}
                          href={`/aula/curso?id=${encodeURIComponent(detalle.id)}`}
                          variant="outlined"
                          startIcon={<ViewWeekIcon />}
                          sx={{ alignSelf: { xs: 'flex-start', sm: 'center' }, flexShrink: 0 }}
                        >
                          Unidades
                        </Button>
                      )}
                    </Stack>

                    {/*
                     * T1-CALIFICAR — una materia sin nadie asignado hoy no sale
                     * en el aula de ningún maestro: no la ve, no le puede colgar
                     * una tarea y no puede calificar nada de ella. Es lo que le
                     * pasa a toda materia que crea dirección, y hasta ahora se
                     * quedaba callado. Asignar docente es de Académico y no se
                     * duplica aquí; lo que sí se hace es no esconderlo.
                     */}
                    {sinMaestro && puedeDarClase && (
                      <Alert severity="warning" sx={{ mt: 2 }}>
                        <AlertTitle>Esta materia no tiene maestro</AlertTitle>
                        Nadie la tiene asignada ahora mismo, así que no le aparece a ningún docente
                        en su aula: no se le pueden colgar tareas ni calificar entregas hasta que se
                        le asigne uno.{' '}
                        {puedeCrearCursos ? (
                          <>
                            Se arregla en{' '}
                            <MuiLink href="/academico" underline="always">Académico → docentes del curso</MuiLink>.
                          </>
                        ) : (
                          'Dirección lo arregla asignando a alguien al curso.'
                        )}
                      </Alert>
                    )}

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
                  id="material"
                  titulo="Material de consulta"
                  descripcion="Ligas y archivos de lo que hay que leer o ver."
                >
                  <Card>
                    <CardContent>
                      {detalle.materiales.length === 0 ? (
                        <EstadoVacio
                          enTarjeta={false}
                          icono={<MenuBookIcon />}
                          titulo="Sin material todavía"
                          descripcion="Aquí van las ligas y archivos que la clase tiene que leer o ver. El maestro los agrega desde abajo."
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
                              {m.nombreArchivo ? (
                                <MuiLink
                                  component="button"
                                  type="button"
                                  onClick={() => void clase.descargarMaterial(tenantId, m).catch((e) => aviso.desdeError(e))}
                                  sx={{ minWidth: 0, wordBreak: 'break-word', textAlign: 'left', minHeight: 32, '@media (pointer: coarse)': { minHeight: 44 } }}
                                >
                                  {m.titulo}
                                  <Typography component="span" variant="caption" sx={{ ml: 1, color: 'var(--ae-texto-suave)' }}>
                                    {m.nombreArchivo} · {tamanoLegible(m.bytes ?? 0)}
                                  </Typography>
                                </MuiLink>
                              ) : (
                                <MuiLink
                                  href={m.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  sx={{ minWidth: 0, wordBreak: 'break-word' }}
                                >
                                  {m.titulo}
                                  <LaunchIcon fontSize="inherit" sx={{ ml: 0.5, verticalAlign: 'middle' }} />
                                </MuiLink>
                              )}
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
                                helperText="Una liga a Drive, YouTube o la editorial. Para subir un PDF o una presentación, usa «Subir archivo»."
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
                          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }} sx={{ mt: 1.5 }}>
                            <Button variant="outlined" startIcon={<AttachmentIcon />} disabled={enviando === 'archivo'} onClick={() => entradaArchivo.current?.click()} sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
                              {enviando === 'archivo' ? 'Subiendo…' : 'Subir archivo'}
                            </Button>
                            <input
                                ref={entradaArchivo}
                                hidden
                                type="file"
                                accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,image/*,audio/*,video/*"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = '';
                                  if (f) void subirMaterial(f);
                                }}
                              />
                            <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                              PDF, Office, imagen, audio o video de hasta 25 MB. Se revisa con antivirus y se guarda cifrado.
                            </Typography>
                          </Stack>
                        </>
                      )}
                    </CardContent>
                  </Card>
                </Seccion>

                {/* ── Tareas ──────────────────────────────────────────────── */}
                <Seccion
                  id="tareas"
                  titulo="Tareas"
                  descripcion={
                    esAlumno
                      ? 'Elige una para ver tu entrega, tu calificación y lo que te escribió tu maestro.'
                      : 'Elige una para ver su hilo y sus entregas.'
                  }
                >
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
                          sx={{ listStyle: 'none', m: 0, p: 0, flexWrap: 'wrap', gap: 1 }}
                        >
                          {detalle.tareas.map((t) => (
                            <Box component="li" key={t.id}>
                              {/* La tarea elegida va marcada con tono y borde grueso, no con el relleno del botón
                                  primario: ese es de la acción de la pantalla (entregar, guardar) y es uno solo. Sin
                                  `spacing` en el Stack: con `gap` ya basta y el margen sangraba el 2.º renglón. */}
                              <Button
                                variant="outlined"
                                size="small"
                                onClick={() => setTareaId(t.id)}
                                aria-current={t.id === tareaId ? 'true' : undefined}
                                sx={{
                                  textTransform: 'none',
                                  ...(t.id === tareaId && {
                                    fontWeight: 700,
                                    bgcolor: 'var(--ae-superficie-hundida)',
                                    borderColor: 'var(--ae-primario)',
                                    boxShadow: 'inset 0 0 0 1px var(--ae-primario)',
                                  }),
                                }}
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
                                  sx={{ mt: { sm: 0.25 }, whiteSpace: 'nowrap', flexShrink: 0, width: { xs: '100%', sm: 'auto' } }}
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
                          {/* Los conteos son del grupo: al alumno su propia entrega le dice más (abajo). */}
                          {!esAlumno && (
                            <Chip
                              size="small"
                              variant="outlined"
                              label={`${tarea.entregas.length} ${tarea.entregas.length === 1 ? 'entrega' : 'entregas'}`}
                            />
                          )}
                          {!esAlumno && (
                            <Tooltip title="La calificación de una entrega es de esa tarea. La que va a la boleta se captura en Boletas, por materia y periodo.">
                              <Chip
                                size="small"
                                variant="outlined"
                                label={`${tarea.entregas.filter((e) => e.calificacion !== null).length} con calificación`}
                              />
                            </Tooltip>
                          )}
                          {tarea.rubrica && (
                            <Chip
                              size="small"
                              variant="outlined"
                              label={`Rúbrica: ${tarea.rubrica.nombre} (${tarea.rubrica.criterios.length} criterios)`}
                            />
                          )}
                        </Stack>
                        {puedeEditarCurso && (
                          // En el teléfono, uno debajo del otro y a todo lo ancho (capataz: anchos desparejos).
                          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 2 }}>
                            <Button
                              variant="outlined"
                              startIcon={<AssignmentIcon />}
                              onClick={() => setArmando({ id: tarea.id, titulo: tarea.titulo })}
                            >
                              Cuestionario en línea
                            </Button>
                            <Button variant="outlined" onClick={() => setReglas(tarea as never)}>
                              {(tarea as { notasEnBorrador?: boolean }).notasEnBorrador ? 'Reglas y publicar notas' : 'Reglas de la tarea'}
                            </Button>
                          </Stack>
                        )}
                      </CardContent>
                    </Card>

                    {/* ── Mi entrega, mi nota y mi rúbrica (alumno) ───────── */}
                    {esAlumno && tenantId && (
                      <MiEntrega
                        tenantId={tenantId}
                        tarea={{
                          id: tarea.id,
                          titulo: tarea.titulo,
                          tipoEntrega: (tarea as { tipoEntrega?: string }).tipoEntrega ?? 'AMBOS',
                          puntos: (tarea as { puntos?: number | null }).puntos ?? null,
                          rubrica: tarea.rubrica,
                        }}
                        entrega={tarea.entregas[0] ?? null}
                      />
                    )}

                    {/* ── Mensajes con el maestro (alumno) ───────────────── */}
                    {esAlumno && tenantId && (
                      <Seccion
                        titulo="Mensajes con tu maestro"
                        descripcion="Solo los ven tu maestro, tú y tu familia. El resto del grupo no."
                      >
                        <Card>
                          <CardContent>
                            <HiloPrivado tenantId={tenantId} tareaId={tarea.id} conQuien="tu maestro y tu familia" />
                          </CardContent>
                        </Card>
                      </Seccion>
                    )}

                    {/* ── Quién entregó, y qué se le contestó ────────────── */}
                    {puedeVerEntregas && (
                      <Seccion
                        titulo="Entregas del grupo"
                        descripcion="Quién entregó, quién no, y la nota de cada uno. Lo que escribas para un alumno solo lo lee su familia."
                      >
                        <Entregas
                          tenantId={tenantId}
                          tareaId={tarea.id}
                          puedeCalificar={puedeEditarCurso}
                          alGuardar={() => {
                            if (cursoId) void cargarDetalle(cursoId);
                          }}
                        />
                      </Seccion>
                    )}

                    {/* ── Rúbrica ───────────────────────────────────────── */}
                    {puedeVerEntregas && (
                      <Seccion
                        titulo="Rúbrica"
                        descripcion="Qué se va a mirar y cuánto vale cada cosa. El alumno la puede leer antes de entregar."
                      >
                        <Rubricas
                          tenantId={tenantId}
                          cursoId={detalle.id}
                          tareaId={tarea.id}
                          rubricaDeLaTarea={tarea.rubrica}
                          puedeEditar={puedeEditarCurso}
                          alCambiar={() => {
                            if (cursoId) void cargarDetalle(cursoId);
                          }}
                        />
                      </Seccion>
                    )}

                    {/* ── Comentarios anteriores (solo personal) ────────── */}
                    {/* Desde el 05-12-2026 (decisión de Adam, d) la conversación de una tarea es
                        privada entre el maestro, cada alumno y su familia: no hay hilo para el
                        grupo. Lo que se escribió antes se conserva y lo lee solo el personal. */}
                    {puedeVerEntregas && comentarios !== null && comentarios.length > 0 && (
                      <Card>
                        <CardContent>
                          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                            <ForumIcon fontSize="small" sx={{ color: 'var(--ae-texto-tenue)' }} aria-hidden />
                            <Typography variant="subtitle1" component="h3">
                              Comentarios anteriores
                            </Typography>
                          </Stack>
                          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', mb: 2 }}>
                            Eran públicos para el grupo. Ahora la conversación de la tarea es privada
                            entre el maestro, cada alumno y su familia; estos solo los ve el personal
                            y ya no se puede escribir aquí.
                          </Typography>
                          <Hilo comentarios={comentarios} usuarioId={yo?.id} tutorId={yo?.tutorId} />
                        </CardContent>
                      </Card>
                    )}

                    {/* ── Mensajes privados con el maestro (familia) ─────── */}
                    {permisos.esTutor && hijos.length > 0 && tarea && (
                      <Card>
                        <CardContent>
                          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} justifyContent="space-between" alignItems={{ sm: 'center' }} sx={{ mb: 1.5 }}>
                            <Typography variant="subtitle1" component="h3">
                              Mensaje privado al maestro
                            </Typography>
                            {hijos.length > 1 && (
                              <TextField select size="small" label="Sobre" value={hijoPrivado || hijos[0].id} onChange={(e) => setHijoPrivado(e.target.value)} sx={{ minWidth: 200 }}>
                                {hijos.map((h) => (
                                  <MenuItem key={h.id} value={h.id}>
                                    {h.persona.nombre}
                                  </MenuItem>
                                ))}
                              </TextField>
                            )}
                          </Stack>
                          <HiloPrivado tenantId={tenantId} tareaId={tarea.id} alumnoId={hijoPrivado || hijos[0].id} conQuien="el maestro, tu hijo y su familia" />
                        </CardContent>
                      </Card>
                    )}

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
                    {!esDocentePuro && (
                      <Alert severity="info" sx={{ mb: 2 }}>
                        La materia nace sin maestro y así no la ve ningún docente. En cuanto la
                        crees, asígnale uno en{' '}
                        <MuiLink href="/academico" underline="always">Académico → docentes del curso</MuiLink>: ahí se
                        elige quién la da, con qué papel y desde cuándo.
                      </Alert>
                    )}
                    <Box component="form" onSubmit={(e) => void crearCurso(e)}>
                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="flex-start">
                        <TextField
                          size="small"
                          label="Nombre"
                          required
                          fullWidth
                          autoComplete="off"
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
            </>
          )}
        </Stack>
      </Box>
      {reglas && tenantId && (
        <DialogoReglasTarea
          tenantId={tenantId}
          tarea={reglas}
          onCerrar={(cambio) => {
            setReglas(null);
            if (cambio && cursoId) void cargarDetalle(cursoId);
          }}
        />
      )}
      {armando && tenantId && (
        <DialogoConstructorCuestionario
          tenantId={tenantId}
          tarea={armando}
          onCerrar={(cambio) => {
            setArmando(null);
            if (cambio && cursoId) void cargarDetalle(cursoId);
          }}
        />
      )}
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
  // `hora()` ya termina en punto («1:30 a.m.»): sin él salía «a.m..».
  const h = hora(venceEn).replace(/\.$/, '');
  if (dias < 0) return `Venció el ${fecha}, a las ${h}.`;
  if (dias === 0) {
    return cuando.getTime() < Date.now()
      ? `Venció hoy a las ${h}.`
      : `Vence hoy a las ${h}.`;
  }
  return `Vence el ${fecha} · faltan ${dias} ${dias === 1 ? 'día' : 'días'}.`;
}
