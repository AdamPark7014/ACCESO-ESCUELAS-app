'use client';

/**
 * Constructor del curso por unidades (Tanda 2, 07-12-2026; boceto `plataforma-pro/bocetos-plataforma-pro.png`).
 *
 * Arrastrar y soltar con ratón, dedo (pulsación larga) y teclado (espacio para tomar, flechas, espacio para soltar).
 * Cada tarjeta trae además «Mover a…», que hace lo mismo sin arrastrar. Antes de soltar se ve lo que va a pasar:
 * si la fecha de entrega se ajusta a la unidad y si la familia la empieza a ver o deja de verla.
 * Soltar un PDF o una foto sobre una unidad crea un material en ella.
 */
import * as React from 'react';
import Link from 'next/link';
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  IconButton,
  Link as MuiLink,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Divider,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import AssignmentIcon from '@mui/icons-material/AssignmentOutlined';
import QuizIcon from '@mui/icons-material/QuizOutlined';
import DescriptionIcon from '@mui/icons-material/DescriptionOutlined';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import DriveFileMoveIcon from '@mui/icons-material/DriveFileMoveOutlined';
import UploadFileIcon from '@mui/icons-material/UploadFileOutlined';
import LayersIcon from '@mui/icons-material/LayersOutlined';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

import { Cargando, EstadoError, EstadoVacio, Pagina, useAviso, useConfirmar } from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import { clase } from '../../../lib/api';
import {
  unidadesCurso,
  type ArmadoDelCurso,
  type CamposUnidad,
  type ElementoDeUnidad,
  type PlantillaCurso,
  type UnidadDelCurso,
} from '../../../lib/api-unidades';
import { fechaCorta, fechaMedia } from '../../../lib/reloj';
import {
  SIN_UNIDAD,
  adelantoDeMover,
  columnaDe,
  columnasDe,
  llaveDe,
  moverEntreColumnas,
  sumaDePesos,
  textoDeEstado,
  tituloDeArchivo,
  type Adelanto,
  type Columnas,
} from './logica';
import { DialogoPlantilla, DialogoProgramar, DialogoUnidad } from './dialogos';
import { CalendarioDelCurso } from './calendario-curso';

const TIPOS_QUE_SE_SUELTAN =
  /^(application\/pdf|image\/(png|jpe?g|webp|heic)|application\/vnd\.openxmlformats|application\/msword|text\/plain)/;
const ANCHO_COLUMNA = 300;

const colorDeEstado = (estado: UnidadDelCurso['estado']) =>
  estado === 'PUBLICADA' ? ('success' as const) : estado === 'PROGRAMADA' ? ('info' as const) : ('default' as const);

function textoAdelanto(a: Adelanto | null): string | null {
  if (!a) return null;
  const partes: string[] = [];
  if (a.nuevaFecha) partes.push(`La entrega pasa al ${fechaMedia(a.nuevaFecha)}`);
  if (a.visibilidad === 'SE_MUESTRA') partes.push('la familia empieza a verla y recibe aviso');
  if (a.visibilidad === 'SE_OCULTA') partes.push('deja de verse hasta que publiques la unidad');
  if (partes.length === 0) return 'Sin cambios de fecha ni de quién la ve';
  const t = partes.join('; ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export default function ConstructorDeCursoPage() {
  const yo = useUsuario();
  const tenantId = yo?.tenantId ?? null;
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const esDireccion = yo?.rol === 'ADMIN' || yo?.rol === 'DIRECTOR' || yo?.rol === 'SUPER_ADMIN';

  const [cursoId, setCursoId] = React.useState<string | null | undefined>(undefined);
  const [armado, setArmado] = React.useState<ArmadoDelCurso | null>(null);
  const [columnas, setColumnas] = React.useState<Columnas>({});
  const [error, setError] = React.useState<unknown>(null);
  const [activo, setActivo] = React.useState<string | null>(null);
  const [colSobre, setColSobre] = React.useState<string | null>(null);
  const antesDeArrastrar = React.useRef<{
    columnas: Columnas;
    origen: string;
  } | null>(null);

  const [editando, setEditando] = React.useState<UnidadDelCurso | null | 'nueva'>(null);
  const [programando, setProgramando] = React.useState<UnidadDelCurso | null>(null);
  const [plantillasAbierto, setPlantillasAbierto] = React.useState(false);
  const [plantillas, setPlantillas] = React.useState<PlantillaCurso[] | null>(null);
  const [subiendoEn, setSubiendoEn] = React.useState<string | null>(null);
  const [vista, setVista] = React.useState<'unidades' | 'calendario'>('unidades');

  React.useEffect(() => {
    setCursoId(new URLSearchParams(window.location.search).get('id'));
  }, []);

  const cargar = React.useCallback(async () => {
    if (!tenantId || !cursoId) return;
    setError(null);
    try {
      const a = await unidadesCurso.armado(tenantId, cursoId);
      setArmado(a);
      setColumnas(columnasDe(a.unidades, a.sinUnidad));
    } catch (e) {
      setError(e);
    }
  }, [tenantId, cursoId]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const unidadPorId = React.useMemo(() => new Map((armado?.unidades ?? []).map((u) => [u.id, u])), [armado]);
  const nombreDeColumna = React.useCallback(
    (col: string) => (col === SIN_UNIDAD ? 'Sin unidad' : (unidadPorId.get(col)?.titulo ?? 'la unidad')),
    [unidadPorId],
  );
  const elementoPorLlave = React.useCallback(
    (llave: string) => {
      for (const lista of Object.values(columnas)) {
        const e = lista.find((x) => llaveDe(x) === llave);
        if (e) return e;
      }
      return null;
    },
    [columnas],
  );

  /* ── Mover (arrastrando o con el menú) ───────────────────────────────────── */

  const persistirMovida = React.useCallback(
    async (elemento: ElementoDeUnidad, destino: string, indice: number, respaldo: Columnas) => {
      if (!tenantId || !cursoId) return;
      try {
        const r = await unidadesCurso.mover(tenantId, cursoId, {
          tipo: elemento.tipo,
          id: elemento.id,
          unidadId: destino === SIN_UNIDAD ? null : destino,
          indice,
          ajustarFecha: true,
        });
        const extra: string[] = [];
        if (r.nuevaFecha) extra.push(`nueva fecha de entrega: ${fechaMedia(r.nuevaFecha)}`);
        if (r.visibilidad === 'SE_MUESTRA')
          extra.push(r.avisados > 0 ? `se avisó a ${r.avisados} familias y alumnos` : 'ya la ven alumnos y familias');
        if (r.visibilidad === 'SE_OCULTA') extra.push('queda oculta hasta publicar la unidad');
        aviso.exito(`«${r.titulo}» quedó en ${nombreDeColumna(destino)}${extra.length ? `; ${extra.join('; ')}` : ''}.`);
        await cargar();
      } catch (e) {
        setColumnas(respaldo);
        aviso.desdeError(e);
      }
    },
    [tenantId, cursoId, aviso, nombreDeColumna, cargar],
  );

  const moverConMenu = (elemento: ElementoDeUnidad, destino: string, indice: number) => {
    const respaldo = columnas;
    const llave = llaveDe(elemento);
    setColumnas((c) => moverEntreColumnas(c, llave, destino, indice));
    void persistirMovida(elemento, destino, indice, respaldo);
  };

  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // En el teléfono: pulsación larga, así deslizar la pantalla no arrastra tarjetas sin querer.
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const alEmpezar = (ev: DragStartEvent) => {
    const llave = String(ev.active.id);
    const origen = columnaDe(columnas, llave);
    if (!origen) return;
    antesDeArrastrar.current = { columnas, origen };
    setActivo(llave);
    setColSobre(origen);
  };

  const alPasar = (ev: DragOverEvent) => {
    if (!ev.over) return;
    const llave = String(ev.active.id);
    const sobre = String(ev.over.id);
    const desde = columnaDe(columnas, llave);
    const hacia = columnaDe(columnas, sobre);
    if (!desde || !hacia) return;
    setColSobre(hacia);
    if (desde === hacia) return;
    const lista = columnas[hacia];
    const i =
      sobre === hacia
        ? lista.length
        : Math.max(
            0,
            lista.findIndex((e) => llaveDe(e) === sobre),
          );
    setColumnas((c) => moverEntreColumnas(c, llave, hacia, i));
  };

  const alSoltar = (ev: DragEndEvent) => {
    const llave = String(ev.active.id);
    const previo = antesDeArrastrar.current;
    antesDeArrastrar.current = null;
    setActivo(null);
    setColSobre(null);
    if (!previo) return;
    if (!ev.over) {
      setColumnas(previo.columnas);
      return;
    }
    const sobre = String(ev.over.id);
    const hacia = columnaDe(columnas, sobre) ?? previo.origen;
    const lista = columnas[hacia] ?? [];
    const iActual = lista.findIndex((e) => llaveDe(e) === llave);
    const iSobre = sobre === hacia ? lista.length - 1 : lista.findIndex((e) => llaveDe(e) === sobre);
    const indice = iSobre >= 0 ? iSobre : Math.max(0, iActual);
    const nuevas = moverEntreColumnas(columnas, llave, hacia, indice);
    const elemento = elementoPorLlave(llave);
    const antesIdx = previo.columnas[previo.origen].findIndex((e) => llaveDe(e) === llave);
    if (!elemento || (hacia === previo.origen && antesIdx === indice)) {
      setColumnas(previo.columnas);
      return;
    }
    setColumnas(nuevas);
    void persistirMovida(elemento, hacia, indice, previo.columnas);
  };

  const elementoActivo = activo ? elementoPorLlave(activo) : null;
  const adelantoActivo =
    elementoActivo && colSobre && antesDeArrastrar.current
      ? adelantoDeMover(
          elementoActivo,
          antesDeArrastrar.current.origen === SIN_UNIDAD ? null : (unidadPorId.get(antesDeArrastrar.current.origen) ?? null),
          colSobre === SIN_UNIDAD ? null : (unidadPorId.get(colSobre) ?? null),
          armado?.zona ?? 'America/Mexico_City',
        )
      : null;

  const anuncios: Announcements = {
    onDragStart: ({ active }) =>
      `Tomaste «${elementoPorLlave(String(active.id))?.titulo ?? 'el elemento'}». Usa las flechas para moverlo y espacio para soltarlo.`,
    onDragOver: ({ active, over }) =>
      over
        ? `«${elementoPorLlave(String(active.id))?.titulo ?? ''}» está sobre ${nombreDeColumna(columnaDe(columnas, String(over.id)) ?? '')}.`
        : 'Fuera de las unidades.',
    onDragEnd: ({ active, over }) =>
      over
        ? `Soltaste «${elementoPorLlave(String(active.id))?.titulo ?? ''}» en ${nombreDeColumna(columnaDe(columnas, String(over.id)) ?? '')}.`
        : 'Se canceló el movimiento.',
    onDragCancel: () => 'Se canceló el movimiento.',
  };

  /* ── Unidades ────────────────────────────────────────────────────────────── */

  const guardarUnidad = async (campos: CamposUnidad) => {
    if (!tenantId || !cursoId) return;
    try {
      if (editando === 'nueva') await unidadesCurso.crear(tenantId, cursoId, campos);
      else if (editando) await unidadesCurso.editar(tenantId, editando.id, campos);
      setEditando(null);
      aviso.exito('Unidad guardada.');
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    }
  };

  const publicarAhora = async (u: UnidadDelCurso) => {
    if (!tenantId) return;
    const n = u.elementos.filter((e) => e.tipo === 'TAREA').length;
    const r = await confirmar({
      titulo: `¿Publicar «${u.titulo}»?`,
      descripcion: `Alumnos y familias verán sus ${u.elementos.length} elementos${n ? ` y recibirán aviso de ${n} tareas` : ''}.`,
      textoConfirmar: 'Publicar',
    });
    if (!r.confirmado) return;
    try {
      const res = await unidadesCurso.publicar(tenantId, u.id, null);
      aviso.exito(
        `«${u.titulo}» ya está publicada para ${res.alumnos} alumnos${res.avisos ? `; ${res.avisos} avisos en camino` : ''}.`,
      );
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    }
  };

  const programar = async (cuando: string) => {
    if (!tenantId || !programando) return;
    try {
      const res = await unidadesCurso.publicar(tenantId, programando.id, cuando);
      aviso.exito(res.unidad.estado === 'PUBLICADA' ? 'Unidad publicada.' : `Se publicará el ${fechaMedia(cuando)}.`);
      setProgramando(null);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    }
  };

  const aBorrador = async (u: UnidadDelCurso) => {
    if (!tenantId) return;
    const r = await confirmar({
      titulo: `¿Regresar «${u.titulo}» a borrador?`,
      descripcion: 'Alumnos y familias dejan de ver sus tareas y materiales. Las entregas que ya hicieron no se borran.',
      textoConfirmar: 'Regresar a borrador',
    });
    if (!r.confirmado) return;
    try {
      await unidadesCurso.despublicar(tenantId, u.id);
      aviso.exito('La unidad volvió a borrador.');
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    }
  };

  const borrar = async (u: UnidadDelCurso) => {
    if (!tenantId) return;
    const r = await confirmar({
      titulo: `¿Quitar «${u.titulo}»?`,
      descripcion: u.elementos.length
        ? `Sus ${u.elementos.length} elementos pasan a «Sin unidad». No se borra ninguna tarea ni material.`
        : 'La unidad está vacía.',
      textoConfirmar: 'Quitar unidad',
      destructivo: true,
    });
    if (!r.confirmado) return;
    try {
      await unidadesCurso.borrar(tenantId, u.id);
      aviso.exito('Unidad quitada.');
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    }
  };

  const correrUnidad = async (u: UnidadDelCurso, paso: -1 | 1) => {
    if (!tenantId || !cursoId || !armado) return;
    const ids = armado.unidades.map((x) => x.id);
    const i = ids.indexOf(u.id);
    const j = i + paso;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    try {
      await unidadesCurso.ordenar(tenantId, cursoId, ids);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    }
  };

  /* ── Archivos soltados sobre una unidad ──────────────────────────────────── */

  const subirArchivos = async (col: string, archivos: File[]) => {
    if (!tenantId || !cursoId || archivos.length === 0) return;
    const validos = archivos.filter(
      (f) => TIPOS_QUE_SE_SUELTAN.test(f.type) || /\.(pdf|docx?|jpe?g|png|webp|heic|txt)$/i.test(f.name),
    );
    if (validos.length < archivos.length) aviso.aviso('Solo se aceptan PDF, Word, imágenes y texto; el resto no se subió.');
    setSubiendoEn(col);
    let hechos = 0;
    try {
      for (const archivo of validos) {
        const m = await clase.subirMaterial(tenantId, cursoId, {
          titulo: tituloDeArchivo(archivo.name),
          archivo,
        });
        if (col !== SIN_UNIDAD) {
          await unidadesCurso.mover(tenantId, cursoId, {
            tipo: 'MATERIAL',
            id: m.id,
            unidadId: col,
            indice: 9999,
          });
        }
        hechos += 1;
      }
      if (hechos)
        aviso.exito(`${hechos === 1 ? 'Se agregó 1 material' : `Se agregaron ${hechos} materiales`} a ${nombreDeColumna(col)}.`);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setSubiendoEn(null);
      await cargar();
    }
  };

  /* ── Plantillas ──────────────────────────────────────────────────────────── */

  const abrirPlantillas = async () => {
    if (!tenantId) return;
    setPlantillasAbierto(true);
    setPlantillas(null);
    try {
      setPlantillas(await unidadesCurso.plantillas(tenantId, armado?.curso.materia?.id));
    } catch (e) {
      setPlantillas([]);
      aviso.desdeError(e);
    }
  };

  const aplicarPlantilla = async (p: PlantillaCurso) => {
    if (!tenantId || !cursoId) return;
    try {
      const r = await unidadesCurso.aplicarPlantilla(tenantId, cursoId, p.id);
      aviso.exito(`Plantilla aplicada: ${r.actualizadas} unidades renombradas y ${r.creadas} nuevas.`);
      setPlantillasAbierto(false);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    }
  };

  const guardarPlantilla = async (nombre: string) => {
    if (!tenantId || !cursoId) return;
    try {
      await unidadesCurso.guardarComoPlantilla(tenantId, cursoId, nombre);
      aviso.exito(`Se guardó la plantilla «${nombre}».`);
      setPlantillas(await unidadesCurso.plantillas(tenantId, armado?.curso.materia?.id));
    } catch (e) {
      aviso.desdeError(e);
    }
  };

  /* ── Pantalla ────────────────────────────────────────────────────────────── */

  const migas = (
    <MuiLink
      component={Link}
      href="/aula"
      underline="hover"
      color="inherit"
      sx={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, minWidth: 44, px: 1, mx: -1 }}
    >
      Aula
    </MuiLink>
  );

  if (cursoId === undefined || (!armado && !error && cursoId)) {
    return (
      <Pagina titulo="Unidades del curso" migas={migas}>
        <Cargando etiqueta="Abriendo el curso…" />
      </Pagina>
    );
  }
  if (!cursoId) {
    return (
      <Pagina titulo="Unidades del curso" migas={migas}>
        <EstadoVacio
          titulo="Elige un curso"
          descripcion="Abre un curso desde el Aula y entra a «Unidades»."
          accion={
            <Button component={Link} href="/aula" variant="contained">
              Ir al Aula
            </Button>
          }
        />
      </Pagina>
    );
  }
  if (error || !armado) {
    return (
      <Pagina titulo="Unidades del curso" migas={migas}>
        <EstadoError error={error} onReintentar={cargar} />
      </Pagina>
    );
  }

  const suma = sumaDePesos(armado.unidades);
  const ordenCols = [SIN_UNIDAD, ...armado.unidades.map((u) => u.id)];
  const titulo = armado.curso.materia?.nombre ?? armado.curso.nombre;

  return (
    <Pagina
      titulo={`Unidades · ${titulo}`}
      migas={migas}
      descripcion={
        <>
          {armado.curso.grupo?.nombre ? `${armado.curso.grupo.nombre} · ` : ''}
          {armado.alumnos} alumnos. Arrastra tareas y materiales entre unidades, o usa <strong>Mover a…</strong> en cada tarjeta.
          En el teléfono, mantén presionada la tarjeta para arrastrarla.
        </>
      }
      acciones={
        <Stack direction="row" spacing={1}>
          <Button startIcon={<LayersIcon />} onClick={abrirPlantillas}>
            Plantillas
          </Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditando('nueva')}>
            Unidad
          </Button>
        </Stack>
      }
    >
      {suma > 100 && (
        <Alert severity="warning">Los pesos de las unidades suman {suma} %. Ajusta alguno para que no pase de 100 %.</Alert>
      )}
      <ToggleButtonGroup
        exclusive
        size="small"
        value={vista}
        onChange={(_e, v) => v && setVista(v)}
        aria-label="Vista del curso"
        sx={{ alignSelf: 'flex-start' }}
      >
        <ToggleButton value="unidades">Unidades</ToggleButton>
        <ToggleButton value="calendario">Calendario</ToggleButton>
      </ToggleButtonGroup>
      {vista === 'calendario' && tenantId && (
        <CalendarioDelCurso
          tenantId={tenantId}
          zona={armado.zona}
          tareas={Object.values(columnas)
            .flat()
            .filter((e) => e.tipo === 'TAREA')}
          onCambio={cargar}
        />
      )}
      {vista === 'unidades' && armado.unidades.length === 0 && (
        <Alert severity="info" action={<Button onClick={abrirPlantillas}>Usar plantilla</Button>}>
          Este curso todavía no tiene unidades. Crea la primera con <strong>Unidad</strong> o aplica la plantilla de la
          coordinación.
        </Alert>
      )}

      {vista === 'unidades' && (
        <DndContext
          sensors={sensores}
          collisionDetection={closestCorners}
          onDragStart={alEmpezar}
          onDragOver={alPasar}
          onDragEnd={alSoltar}
          onDragCancel={() => {
            if (antesDeArrastrar.current) setColumnas(antesDeArrastrar.current.columnas);
            antesDeArrastrar.current = null;
            setActivo(null);
            setColSobre(null);
          }}
          accessibility={{
            announcements: anuncios,
            screenReaderInstructions: {
              draggable:
                'Para mover esta tarjeta, presiona espacio. Con las flechas la llevas a otra unidad o posición. Espacio otra vez para soltar, Escape para cancelar.',
            },
          }}
        >
          <Box
            className="ae-scroll-discreto"
            data-scroll-x="tablero de unidades: se recorre de lado como un tablero de columnas"
            sx={{
              display: 'grid',
              gridAutoFlow: { xs: 'row', md: 'column' },
              gridAutoColumns: {
                md: `minmax(${ANCHO_COLUMNA}px, 1fr)`,
              },
              gap: 2,
              overflowX: { md: 'auto' },
              pb: 1,
              alignItems: 'stretch',
            }}
          >
            {ordenCols.map((col, i) => (
              <Columna
                key={col}
                col={col}
                unidad={col === SIN_UNIDAD ? null : (unidadPorId.get(col) ?? null)}
                elementos={columnas[col] ?? []}
                ordenCols={ordenCols}
                nombreDeColumna={nombreDeColumna}
                esPrimera={i <= 1}
                esUltima={i === ordenCols.length - 1}
                subiendo={subiendoEn === col}
                resaltada={!!activo && colSobre === col}
                onMover={moverConMenu}
                onEditar={(u) => setEditando(u)}
                onPublicar={publicarAhora}
                onProgramar={(u) => setProgramando(u)}
                onBorrador={aBorrador}
                onBorrar={borrar}
                onCorrer={correrUnidad}
                onArchivos={(fs) => subirArchivos(col, fs)}
              />
            ))}
          </Box>
          <DragOverlay dropAnimation={null}>
            {elementoActivo && (
              <Box sx={{ width: ANCHO_COLUMNA - 24 }}>
                <TarjetaElemento elemento={elementoActivo} levantada />
                {textoAdelanto(adelantoActivo) && (
                  <Typography
                    role="status"
                    variant="caption"
                    sx={{
                      display: 'block',
                      mt: 0.75,
                      px: 1,
                      py: 0.5,
                      borderRadius: 1,
                      bgcolor: 'var(--ae-texto)',
                      color: 'var(--ae-fondo)',
                    }}
                  >
                    {textoAdelanto(adelantoActivo)}
                  </Typography>
                )}
              </Box>
            )}
          </DragOverlay>
        </DndContext>
      )}

      <DialogoUnidad
        abierto={editando !== null}
        unidad={editando === 'nueva' ? null : editando}
        onCerrar={() => setEditando(null)}
        onGuardar={guardarUnidad}
      />
      <DialogoProgramar unidad={programando} onCerrar={() => setProgramando(null)} onProgramar={programar} />
      <DialogoPlantilla
        abierto={plantillasAbierto}
        plantillas={plantillas}
        puedeGuardar={esDireccion}
        nombreSugerido={titulo}
        onCerrar={() => setPlantillasAbierto(false)}
        onAplicar={aplicarPlantilla}
        onGuardar={guardarPlantilla}
      />
    </Pagina>
  );
}

/* ── Columna (una unidad o «Sin unidad») ─────────────────────────────────── */

function Columna({
  col,
  unidad,
  elementos,
  ordenCols,
  nombreDeColumna,
  esPrimera,
  esUltima,
  subiendo,
  resaltada,
  onMover,
  onEditar,
  onPublicar,
  onProgramar,
  onBorrador,
  onBorrar,
  onCorrer,
  onArchivos,
}: {
  col: string;
  unidad: UnidadDelCurso | null;
  elementos: ElementoDeUnidad[];
  ordenCols: string[];
  nombreDeColumna: (col: string) => string;
  esPrimera: boolean;
  esUltima: boolean;
  subiendo: boolean;
  resaltada: boolean;
  onMover: (e: ElementoDeUnidad, destino: string, indice: number) => void;
  onEditar: (u: UnidadDelCurso) => void;
  onPublicar: (u: UnidadDelCurso) => void;
  onProgramar: (u: UnidadDelCurso) => void;
  onBorrador: (u: UnidadDelCurso) => void;
  onBorrar: (u: UnidadDelCurso) => void;
  onCorrer: (u: UnidadDelCurso, paso: -1 | 1) => void;
  onArchivos: (archivos: File[]) => void;
}) {
  const { setNodeRef } = useDroppable({ id: col });
  const [menu, setMenu] = React.useState<HTMLElement | null>(null);
  const [archivoEncima, setArchivoEncima] = React.useState(false);
  const entrada = React.useRef<HTMLInputElement>(null);
  const llaves = elementos.map(llaveDe);
  const fechas =
    unidad && (unidad.iniciaEn || unidad.terminaEn)
      ? [unidad.iniciaEn && fechaCorta(unidad.iniciaEn), unidad.terminaEn && fechaCorta(unidad.terminaEn)]
          .filter(Boolean)
          .join(' – ')
      : null;

  const conArchivos = (e: React.DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

  return (
    <Card
      variant="outlined"
      component="section"
      aria-label={nombreDeColumna(col)}
      onDragOver={(e) => {
        if (!conArchivos(e)) return;
        e.preventDefault();
        setArchivoEncima(true);
      }}
      onDragLeave={() => setArchivoEncima(false)}
      onDrop={(e) => {
        if (!conArchivos(e)) return;
        e.preventDefault();
        setArchivoEncima(false);
        onArchivos(Array.from(e.dataTransfer.files));
      }}
      sx={{
        p: 1.5,
        bgcolor: col === SIN_UNIDAD ? 'transparent' : 'var(--ae-superficie)',
        borderStyle: col === SIN_UNIDAD ? 'dashed' : 'solid',
        borderColor: resaltada || archivoEncima ? 'primary.main' : undefined,
        outline: archivoEncima ? '2px dashed' : 'none',
        outlineColor: 'primary.main',
        transition: 'border-color 120ms',
      }}
    >
      <Stack direction="row" alignItems="flex-start" spacing={1} sx={{ mb: 1 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="subtitle1" component="h2" fontWeight={600} sx={{ overflowWrap: 'anywhere', lineHeight: 1.35, m: 0 }}>
            {nombreDeColumna(col)}
          </Typography>
          {unidad ? (
            <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 0.5 }}>
              <Chip
                size="small"
                color={colorDeEstado(unidad.estado)}
                variant={unidad.estado === 'BORRADOR' ? 'outlined' : 'filled'}
                label={textoDeEstado(unidad, fechaCorta)}
              />
              {unidad.pesoPct != null && <Chip size="small" variant="outlined" label={`${unidad.pesoPct} %`} />}
              {fechas && (
                <Typography variant="caption" color="text.secondary">
                  {fechas}
                </Typography>
              )}
            </Stack>
          ) : (
            <Typography variant="caption" color="text.secondary">
              Siempre visible para alumnos y familias
            </Typography>
          )}
        </Box>
        <Tooltip title="Subir archivo a esta unidad">
          <IconButton
            size="small"
            onClick={() => entrada.current?.click()}
            aria-label={`Subir archivo a ${nombreDeColumna(col)}`}
          >
            <UploadFileIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <input
          ref={entrada}
          type="file"
          hidden
          multiple
          accept=".pdf,.doc,.docx,.txt,image/*"
          onChange={(e) => {
            onArchivos(Array.from(e.target.files ?? []));
            e.target.value = '';
          }}
        />
        {unidad && (
          <>
            <IconButton size="small" onClick={(e) => setMenu(e.currentTarget)} aria-label={`Opciones de ${unidad.titulo}`}>
              <MoreVertIcon fontSize="small" />
            </IconButton>
            <Menu anchorEl={menu} open={!!menu} onClose={() => setMenu(null)}>
              <MenuItem onClick={() => (setMenu(null), onEditar(unidad))}>Editar nombre, fechas y %</MenuItem>
              {unidad.estado !== 'PUBLICADA' && (
                <MenuItem onClick={() => (setMenu(null), onPublicar(unidad))}>Publicar ahora</MenuItem>
              )}
              <MenuItem onClick={() => (setMenu(null), onProgramar(unidad))}>
                {unidad.estado === 'PROGRAMADA' ? 'Cambiar fecha de publicación' : 'Programar publicación'}
              </MenuItem>
              {unidad.estado !== 'BORRADOR' && (
                <MenuItem onClick={() => (setMenu(null), onBorrador(unidad))}>Regresar a borrador</MenuItem>
              )}
              <Divider />
              <MenuItem disabled={esPrimera} onClick={() => (setMenu(null), onCorrer(unidad, -1))}>
                Mover unidad a la izquierda
              </MenuItem>
              <MenuItem disabled={esUltima} onClick={() => (setMenu(null), onCorrer(unidad, 1))}>
                Mover unidad a la derecha
              </MenuItem>
              <Divider />
              <MenuItem onClick={() => (setMenu(null), onBorrar(unidad))} sx={{ color: 'error.main' }}>
                Quitar unidad
              </MenuItem>
            </Menu>
          </>
        )}
      </Stack>

      <SortableContext id={col} items={llaves} strategy={verticalListSortingStrategy}>
        <Stack ref={setNodeRef} spacing={1} sx={{ minHeight: 64 }}>
          {elementos.map((e, i) => (
            <ElementoArrastrable
              key={llaveDe(e)}
              elemento={e}
              col={col}
              indice={i}
              total={elementos.length}
              ordenCols={ordenCols}
              nombreDeColumna={nombreDeColumna}
              onMover={onMover}
            />
          ))}
          {elementos.length === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 2, px: 1 }}>
              {subiendo ? 'Subiendo…' : 'Suelta aquí tareas, materiales o un archivo'}
            </Typography>
          )}
          {subiendo && elementos.length > 0 && (
            <Typography variant="caption" color="text.secondary">
              Subiendo…
            </Typography>
          )}
        </Stack>
      </SortableContext>
    </Card>
  );
}

/* ── Tarjeta arrastrable con su menú «Mover a…» ───────────────────────────── */

function ElementoArrastrable({
  elemento,
  col,
  indice,
  total,
  ordenCols,
  nombreDeColumna,
  onMover,
}: {
  elemento: ElementoDeUnidad;
  col: string;
  indice: number;
  total: number;
  ordenCols: string[];
  nombreDeColumna: (col: string) => string;
  onMover: (e: ElementoDeUnidad, destino: string, indice: number) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: llaveDe(elemento),
  });
  const [menu, setMenu] = React.useState<HTMLElement | null>(null);
  const elegir = (destino: string, i: number) => {
    setMenu(null);
    onMover(elemento, destino, i);
  };

  return (
    <Box
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      sx={{ opacity: isDragging ? 0.35 : 1 }}
    >
      <TarjetaElemento
        elemento={elemento}
        asa={
          <IconButton
            ref={setActivatorNodeRef}
            size="small"
            aria-label={`Arrastrar «${elemento.titulo}»`}
            sx={{ cursor: 'grab', touchAction: 'none', ml: -0.5 }}
            {...attributes}
            {...listeners}
          >
            <DragIndicatorIcon fontSize="small" />
          </IconButton>
        }
        acciones={
          <>
            <Tooltip title="Mover a…">
              <IconButton size="small" aria-label={`Mover «${elemento.titulo}» a…`} onClick={(e) => setMenu(e.currentTarget)}>
                <DriveFileMoveIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Menu anchorEl={menu} open={!!menu} onClose={() => setMenu(null)}>
              <MenuItem disabled={indice === 0} onClick={() => elegir(col, indice - 1)}>
                Subir
              </MenuItem>
              <MenuItem disabled={indice >= total - 1} onClick={() => elegir(col, indice + 1)}>
                Bajar
              </MenuItem>
              <Divider />
              {ordenCols
                .filter((c) => c !== col)
                .map((c) => (
                  <MenuItem key={c} onClick={() => elegir(c, 9999)}>
                    <ListItemIcon>
                      <DriveFileMoveIcon fontSize="small" />
                    </ListItemIcon>
                    <ListItemText primary={nombreDeColumna(c)} />
                  </MenuItem>
                ))}
            </Menu>
          </>
        }
      />
    </Box>
  );
}

function TarjetaElemento({
  elemento,
  asa,
  acciones,
  levantada = false,
}: {
  elemento: ElementoDeUnidad;
  asa?: React.ReactNode;
  acciones?: React.ReactNode;
  levantada?: boolean;
}) {
  const Icono = elemento.clase === 'CUESTIONARIO' ? QuizIcon : elemento.clase === 'MATERIAL' ? DescriptionIcon : AssignmentIcon;
  const detalle =
    elemento.tipo === 'TAREA'
      ? [
          elemento.clase === 'CUESTIONARIO'
            ? `Cuestionario${elemento.preguntas ? ` · ${elemento.preguntas} preguntas` : ''}`
            : 'Tarea',
          elemento.venceEn ? `entrega ${fechaCorta(elemento.venceEn)}` : 'sin fecha',
        ].join(' · ')
      : `Material${elemento.formato ? ` · ${elemento.formato}` : ''}`;
  return (
    <Card
      variant="outlined"
      sx={{
        px: 1,
        py: 0.75,
        display: 'flex',
        alignItems: 'center',
        gap: 0.75,
        bgcolor: 'background.paper',
        boxShadow: levantada ? 6 : 0,
        userSelect: 'none',
        cursor: levantada ? 'grabbing' : undefined,
      }}
    >
      {asa ?? (
        <Box sx={{ width: 28, display: 'grid', placeItems: 'center' }}>
          <DragIndicatorIcon fontSize="small" />
        </Box>
      )}
      <Icono fontSize="small" sx={{ color: 'primary.main', flexShrink: 0 }} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" fontWeight={500} sx={{ overflowWrap: 'anywhere' }}>
          {elemento.titulo}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {detalle}
        </Typography>
      </Box>
      {acciones}
    </Card>
  );
}
