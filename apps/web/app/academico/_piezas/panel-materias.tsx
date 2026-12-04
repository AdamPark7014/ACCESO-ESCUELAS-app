'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import EditIcon from '@mui/icons-material/Edit';
import InsightsIcon from '@mui/icons-material/InsightsOutlined';
import LinkOffIcon from '@mui/icons-material/LinkOffOutlined';
import { NIVELES_ESCOLARES, type NivelEscolar } from '@escuela/dominio';

import {
  EstadoVacio,
  Seccion,
  Tabla,
  useAviso,
  useConfirmar,
  type GridColDef,
} from '../../../components/ui';
import { nivelLegible } from '../../../lib/formato';
import {
  catalogoDeMaterias,
  type CatalogoDeMaterias,
  type CursoDeLaPuestaEnMarcha,
  type MateriaDelCatalogo,
  type PromedioDeMateria,
  type VistaPreviaDeMaterias,
} from '../../../lib/api';

import { CifraDePrevia, Migrador } from './migrador';

/* ══════════════════════════════════════════════════════════════════════════
   EL CATÁLOGO DE MATERIAS

   `Curso` era «grupo + un nombre en texto libre». «Matemáticas» de 3.ºA y
   «Matemáticas» de 3.ºB eran dos cadenas sin relación: no se podía preguntar
   el promedio de matemáticas del plantel ni juntar los cinco grupos del mismo
   maestro. `Materia` arregló eso en el servidor hace meses y nadie podía
   escribir ni una fila, porque no había pantalla.

   Dos cosas de esta pantalla que no son decoración:

   · **Dar de baja no borra.** `activa: false` saca la materia del catálogo y
     deja sus cursos donde estaban. Borrarla de verdad dejaría las boletas
     antiguas hablando de una materia que ya no existe.

   · **El nombre se pliega.** El servidor compara sin acentos, sin mayúsculas y
     sin puntuación, así que «matematicas» choca con «Matemáticas» y responde
     409 diciendo con cuál. Eso se enseña tal cual: es la respuesta útil.
   ══════════════════════════════════════════════════════════════════════════ */

const VACIO_CATALOGO = {
  titulo: 'El catálogo está vacío',
  descripcion:
    'Una materia es lo que junta «Matemáticas» de 3.ºA con «Matemáticas» de 3.ºB. Puedes escribirlas a mano o derivarlas de los nombres de curso que ya existen.',
} as const;

interface Fila extends MateriaDelCatalogo {
  cursosEnlazados: number;
}

export function PanelMaterias({
  tenantId,
  catalogo,
  cursos,
  periodos,
  cargando,
  puedeGestionar,
  onCambio,
}: {
  tenantId: string;
  catalogo: CatalogoDeMaterias | null;
  cursos: CursoDeLaPuestaEnMarcha[] | null;
  /** Nombres de periodo, para poder acotar el promedio del plantel. */
  periodos: string[];
  cargando: boolean;
  puedeGestionar: boolean;
  onCambio: () => void | Promise<void>;
}) {
  const aviso = useAviso();
  const confirmar = useConfirmar();

  const [alta, setAlta] = React.useState(false);
  const [editando, setEditando] = React.useState<MateriaDelCatalogo | null>(null);
  const [guardando, setGuardando] = React.useState(false);
  const [viendoPromedio, setViendoPromedio] = React.useState<MateriaDelCatalogo | null>(null);

  const materias = catalogo?.materias ?? [];

  const filas = React.useMemo<Fila[]>(
    () =>
      materias.map((m) => ({
        ...m,
        cursosEnlazados: m._count?.cursos ?? m.cursos?.length ?? 0,
      })),
    [materias],
  );

  const sinMateria = React.useMemo(
    () => (cursos ?? []).filter((c) => c.materiaId === null),
    [cursos],
  );

  async function crear(datos: { nombre: string; clave?: string; nivel?: NivelEscolar }) {
    setGuardando(true);
    try {
      const m = await catalogoDeMaterias.crear(tenantId, datos);
      aviso.exito(`«${m.nombre}» ya está en el catálogo. Ahora enlázale sus cursos.`);
      setAlta(false);
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  async function editar(
    m: MateriaDelCatalogo,
    cambios: { nombre?: string; clave?: string; nivel?: NivelEscolar },
  ) {
    setGuardando(true);
    try {
      await catalogoDeMaterias.actualizar(tenantId, m.id, cambios);
      aviso.exito('Materia actualizada.');
      setEditando(null);
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  async function cambiarAlta(m: Fila, activa: boolean) {
    if (!activa) {
      const r = await confirmar({
        titulo: `¿Dar de baja «${m.nombre}»?`,
        descripcion: (
          <>
            Sale del catálogo y deja de ofrecerse al enlazar cursos.{' '}
            <strong>No se borra ni suelta a sus {m.cursosEnlazados} cursos</strong>: las boletas
            antiguas siguen sabiendo de qué materia hablan, y se puede reactivar desde aquí.
          </>
        ),
        textoConfirmar: 'Dar de baja',
      });
      if (!r.confirmado) return;
    }

    setGuardando(true);
    try {
      await catalogoDeMaterias.actualizar(tenantId, m.id, { activa });
      aviso.exito(activa ? `«${m.nombre}» vuelve al catálogo.` : `«${m.nombre}» queda de baja.`);
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  async function enlazar(curso: CursoDeLaPuestaEnMarcha, materiaId: string) {
    setGuardando(true);
    try {
      await catalogoDeMaterias.enlazarCurso(tenantId, curso.id, materiaId);
      aviso.exito(`«${curso.nombre}» ya cuenta para el promedio de su materia.`);
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  async function desenlazar(m: Fila) {
    const r = await confirmar({
      titulo: `¿Soltar los ${m.cursosEnlazados} cursos de «${m.nombre}»?`,
      descripcion:
        'Cada curso conserva su nombre y sus calificaciones; lo que se pierde es que cuenten para el promedio de la materia en el plantel. Se puede volver a enlazar uno a uno.',
      destructivo: true,
      textoConfirmar: 'Soltar los cursos',
    });
    if (!r.confirmado) return;

    setGuardando(true);
    try {
      const suyos = (cursos ?? []).filter((c) => c.materiaId === m.id);
      for (const c of suyos) await catalogoDeMaterias.enlazarCurso(tenantId, c.id, null);
      aviso.exito(`«${m.nombre}» se quedó sin cursos enlazados.`);
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  const columnas = React.useMemo<GridColDef<Fila>[]>(
    () => [
      {
        field: 'nombre',
        headerName: 'Materia',
        flex: 1,
        minWidth: 200,
        renderCell: (p) => (
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" noWrap title={p.row.nombre}>
              {p.row.nombre}
            </Typography>
            {p.row.clave && (
              <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                Clave del colegio: {p.row.clave}
              </Typography>
            )}
          </Box>
        ),
      },
      {
        field: 'nivel',
        headerName: 'Nivel',
        width: 130,
        valueGetter: (_, row) => (row.nivel ? nivelLegible(row.nivel) : 'Todos'),
        renderCell: (p) =>
          p.row.nivel ? (
            <Chip size="small" variant="outlined" label={nivelLegible(p.row.nivel)} />
          ) : (
            <Tooltip title="La misma materia existe en varios niveles. Marcarla de uno la escondería del otro.">
              <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                Todos
              </Typography>
            </Tooltip>
          ),
      },
      {
        field: 'cursosEnlazados',
        headerName: 'Cursos',
        width: 100,
        align: 'right',
        headerAlign: 'right',
      },
      {
        field: 'activa',
        headerName: 'En el catálogo',
        width: 140,
        valueGetter: (_, row) => (row.activa ? 'Sí' : 'De baja'),
        renderCell: (p) =>
          p.row.activa ? (
            <Chip size="small" color="success" variant="outlined" label="Activa" />
          ) : (
            <Chip size="small" variant="outlined" label="De baja" />
          ),
      },
      {
        field: 'acciones',
        headerName: 'Gestionar',
        // Cuatro acciones (tres iconos de 44 px al tacto y «Baja») con 8 px entre ellas, más el relleno de la celda.
        width: 272,
        sortable: false,
        align: 'right',
        headerAlign: 'right',
        renderCell: (p) => (
          // 8 px entre acciones (a 4 el dedo toca «Baja» en vez de «Soltar los cursos»); en el teléfono, que pasen a otro renglón.
          <Stack direction="row" useFlexGap sx={{ gap: 1, flexWrap: 'wrap' }}>
            <Tooltip title="Promedio de esta materia en todo el plantel">
              <IconButton
                size="small"
                onClick={() => setViendoPromedio(p.row)}
                aria-label={`Promedio de ${p.row.nombre}`}
              >
                <InsightsIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            {puedeGestionar && (
              <>
                <Tooltip title="Cambiar el nombre, la clave o el nivel">
                  <IconButton
                    size="small"
                    onClick={() => setEditando(p.row)}
                    aria-label={`Editar ${p.row.nombre}`}
                  >
                    <EditIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip
                  title={
                    p.row.cursosEnlazados > 0
                      ? 'Soltar sus cursos'
                      : 'No tiene ningún curso enlazado'
                  }
                >
                  <span>
                    <IconButton
                      size="small"
                      disabled={p.row.cursosEnlazados === 0 || guardando}
                      onClick={() => void desenlazar(p.row)}
                      aria-label={`Soltar los cursos de ${p.row.nombre}`}
                    >
                      <LinkOffIcon fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
                <Tooltip title={p.row.activa ? 'Dar de baja del catálogo' : 'Devolver al catálogo'}>
                  <span>
                    <Button
                      size="small"
                      disabled={guardando}
                      onClick={() => void cambiarAlta(p.row, !p.row.activa)}
                    >
                      {p.row.activa ? 'Baja' : 'Alta'}
                    </Button>
                  </span>
                </Tooltip>
              </>
            )}
          </Stack>
        ),
      },
    ],
    // `cursos` entra porque `desenlazar` lo lee; sin él soltaría una lista vieja.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [puedeGestionar, guardando, cursos],
  );

  return (
    <Stack spacing={3}>
      <Seccion
        titulo="Catálogo de materias"
        descripcion="Lo que junta la misma materia entre grupos. Sin él, cada curso es un texto suelto."
        acciones={
          puedeGestionar ? (
            <Button variant="outlined" startIcon={<AddIcon />} onClick={() => setAlta(true)}>
              Nueva materia
            </Button>
          ) : undefined
        }
      >
        <Tabla
          filas={filas}
          columnas={columnas}
          cargando={cargando}
          etiqueta="Materias del plantel"
          // Si no cabe en la tarjeta (tableta), primero se esconde el recuento de cursos y luego el nivel.
          secundarias={['cursosEnlazados', 'nivel']}
          porPagina={25}
          vacio={VACIO_CATALOGO}
        />
      </Seccion>

      {puedeGestionar && (
        <Seccion
          titulo="Cursos sin materia"
          descripcion="Mientras un curso no tenga materia, no entra en el promedio de esa materia en el plantel."
        >
          {cursos === null ? (
            <Alert severity="warning">
              No se pudieron leer los cursos del plantel, así que no se sabe cuáles están sin
              materia. Eso no es lo mismo que decir que no hay ninguno.
            </Alert>
          ) : sinMateria.length === 0 ? (
            <EstadoVacio
              titulo="Todos los cursos tienen materia"
              descripcion="Cada uno de los cursos del plantel cuelga de una materia del catálogo."
            />
          ) : (
            <Stack spacing={1}>
              {sinMateria.map((c) => (
                <FilaCursoSinMateria
                  key={c.id}
                  curso={c}
                  materias={materias}
                  guardando={guardando}
                  onEnlazar={(materiaId) => void enlazar(c, materiaId)}
                />
              ))}
            </Stack>
          )}
        </Seccion>
      )}

      {puedeGestionar && (
        <Seccion titulo="Derivar el catálogo de los nombres que ya existen">
          <Migrador<VistaPreviaDeMaterias>
            titulo="Sacar las materias de los nombres de curso"
            queHace="Lee los nombres de los cursos, los agrupa plegando mayúsculas, acentos y espacios, crea una materia por cada grupo y enlaza los cursos. Los numerales NO se pliegan: «Matemáticas II» sigue siendo otra materia."
            reversible="El nombre de cada curso no se toca; lo único que se escribe es a qué materia pertenece. Deshacer suelta los cursos y borra las materias que queden sin uso."
            cargarPrevia={() => catalogoDeMaterias.vistaPreviaDerivacion(tenantId)}
            pintarPrevia={(p) => (
              <Stack spacing={0.5} sx={{ mt: 1 }}>
                <CifraDePrevia etiqueta="Cursos leídos" valor={p.cursosLeidos} />
                <CifraDePrevia etiqueta="Materias que saldrían" valor={p.materiasQueSaldrian} />
                <CifraDePrevia
                  etiqueta="Ya en el catálogo (se reutilizan)"
                  valor={p.materias.filter((m) => m.yaExiste).length}
                />
                {p.cursosSinNombre > 0 && (
                  <CifraDePrevia etiqueta="Cursos sin nombre legible" valor={p.cursosSinNombre} />
                )}
                <Box sx={{ pt: 1 }}>
                  <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                    Saldrían:{' '}
                    {p.materias
                      .slice(0, 12)
                      .map((m) => `${m.nombre} (${m.cursos})`)
                      .join(' · ')}
                    {p.materias.length > 12 ? ` y ${p.materias.length - 12} más` : ''}
                  </Typography>
                </Box>
                {p.sospechosas.length > 0 && (
                  <Alert severity="warning" sx={{ mt: 1 }}>
                    Hay {p.sospechosas.length}{' '}
                    {p.sospechosas.length === 1 ? 'pareja' : 'parejas'} que podrían ser la misma
                    materia escrita de dos formas. <strong>No se fusionan solas</strong>: eso lo
                    decide el colegio, revisando el catálogo después.
                  </Alert>
                )}
              </Stack>
            )}
            confirmacionAplicar={(p) => ({
              titulo: '¿Crear el catálogo desde los nombres de curso?',
              descripcion: (
                <>
                  Se crearán hasta <strong>{p.materiasQueSaldrian} materias</strong> y se enlazarán
                  los cursos que hoy no tienen ninguna. El nombre de cada curso se queda como
                  está.
                </>
              ),
              textoConfirmar: 'Crear y enlazar',
            })}
            aplicar={async () => {
              const r = await catalogoDeMaterias.derivar(tenantId);
              return `${r.materiasCreadas} materias nuevas, ${r.materiasReutilizadas} reutilizadas y ${r.cursosEnlazados} cursos enlazados. Quedan ${r.cursosSinMateria} sin materia.`;
            }}
            confirmacionDeshacer={{
              titulo: '¿Deshacer la derivación?',
              descripcion:
                'Se sueltan TODOS los cursos del plantel de su materia y se borran las materias que queden sin cursos. Los nombres de los cursos y sus calificaciones no se tocan.',
              advertencia:
                'Esto no distingue lo que enlazó el migrador de lo que enlazaste a mano después: suelta los dos.',
              destructivo: true,
              textoConfirmar: 'Deshacer',
            }}
            deshacer={async () => {
              const r = await catalogoDeMaterias.deshacerDerivacion(tenantId);
              return `Se soltaron ${r.cursosDesenlazados} cursos y se borraron ${r.materiasBorradas} materias que quedaron sin uso.`;
            }}
            onCambio={onCambio}
          />
        </Seccion>
      )}

      <DialogoMateria
        abierto={alta}
        guardando={guardando}
        onCerrar={() => setAlta(false)}
        onGuardar={(d) => void crear(d)}
      />
      <DialogoMateria
        abierto={editando !== null}
        materia={editando}
        guardando={guardando}
        onCerrar={() => setEditando(null)}
        onGuardar={(d) => editando && void editar(editando, d)}
      />
      <DialogoPromedio
        tenantId={tenantId}
        materia={viendoPromedio}
        periodos={periodos}
        onCerrar={() => setViendoPromedio(null)}
      />
    </Stack>
  );
}

/* ── Una fila de curso huérfano ──────────────────────────────────────────── */

function FilaCursoSinMateria({
  curso,
  materias,
  guardando,
  onEnlazar,
}: {
  curso: CursoDeLaPuestaEnMarcha;
  materias: MateriaDelCatalogo[];
  guardando: boolean;
  onEnlazar: (materiaId: string) => void;
}) {
  const [elegida, setElegida] = React.useState('');
  const activas = materias.filter((m) => m.activa);

  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      spacing={1.5}
      alignItems={{ sm: 'center' }}
      sx={{
        p: 1.5,
        border: '1px solid var(--ae-borde)',
        borderRadius: 'var(--ae-radio-md)',
      }}
    >
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
          {curso.nombre}
        </Typography>
        <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
          {curso.grupo ? `${curso.grupo.nombre} · ${nivelLegible(curso.grupo.nivel)}` : 'Sin grupo'}
        </Typography>
      </Box>
      <TextField
        select
        size="small"
        label="Materia"
        value={elegida}
        onChange={(e) => setElegida(e.target.value)}
        sx={{ minWidth: { xs: '100%', sm: 220 } }}
        disabled={activas.length === 0}
        helperText={activas.length === 0 ? 'El catálogo todavía está vacío' : undefined}
      >
        {activas.map((m) => (
          <MenuItem key={m.id} value={m.id}>
            {m.nombre}
          </MenuItem>
        ))}
      </TextField>
      <Button
        variant="outlined"
        size="small"
        disabled={elegida === '' || guardando}
        onClick={() => onEnlazar(elegida)}
      >
        Enlazar
      </Button>
    </Stack>
  );
}

/* ── Alta y edición ─────────────────────────────────────────────────────── */

function DialogoMateria({
  abierto,
  materia,
  guardando,
  onCerrar,
  onGuardar,
}: {
  abierto: boolean;
  materia?: MateriaDelCatalogo | null;
  guardando: boolean;
  onCerrar: () => void;
  onGuardar: (datos: { nombre: string; clave?: string; nivel?: NivelEscolar }) => void;
}) {
  const [nombre, setNombre] = React.useState('');
  const [clave, setClave] = React.useState('');
  const [nivel, setNivel] = React.useState<NivelEscolar | ''>('');

  React.useEffect(() => {
    if (!abierto) return;
    setNombre(materia?.nombre ?? '');
    setClave(materia?.clave ?? '');
    setNivel(materia?.nivel ?? '');
  }, [abierto, materia]);

  const listo = nombre.trim().length > 0;

  return (
    <Dialog open={abierto} onClose={onCerrar} fullWidth maxWidth="sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!listo) return;
          onGuardar({
            nombre: nombre.trim(),
            clave: clave.trim() === '' ? undefined : clave.trim(),
            nivel: nivel === '' ? undefined : nivel,
          });
        }}
      >
        <DialogTitle>{materia ? `Editar «${materia.nombre}»` : 'Nueva materia'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            <DialogContentText component="div">
              El nombre es el que verán las familias en la boleta. Se compara sin acentos ni
              mayúsculas, así que «matematicas» y «Matemáticas» son la misma y el sistema no dejará
              tener las dos.
            </DialogContentText>
            <TextField
              label="Nombre"
              required
              autoFocus
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              fullWidth
            />
            <TextField
              label="Clave del colegio"
              value={clave}
              onChange={(e) => setClave(e.target.value)}
              helperText="Opcional. La que el colegio usa en sus papeles: MAT, ESP…"
              fullWidth
            />
            <TextField
              select
              label="Nivel"
              value={nivel}
              onChange={(e) => setNivel(e.target.value as NivelEscolar | '')}
              helperText="Déjalo en «Todos» si la materia existe en más de un nivel: marcarla de uno la esconde del otro."
              fullWidth
            >
              <MenuItem value="">Todos los niveles</MenuItem>
              {NIVELES_ESCOLARES.map((n) => (
                <MenuItem key={n} value={n}>
                  {nivelLegible(n)}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" variant="contained" disabled={!listo || guardando}>
            {guardando ? 'Guardando…' : materia ? 'Guardar' : 'Crear materia'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

/* ── El promedio del plantel ─────────────────────────────────────────────── */

function DialogoPromedio({
  tenantId,
  materia,
  periodos,
  onCerrar,
}: {
  tenantId: string;
  materia: MateriaDelCatalogo | null;
  periodos: string[];
  onCerrar: () => void;
}) {
  const aviso = useAviso();
  const [periodo, setPeriodo] = React.useState('');
  const [datos, setDatos] = React.useState<PromedioDeMateria | null>(null);
  const [cargando, setCargando] = React.useState(false);

  const materiaId = materia?.id ?? null;

  React.useEffect(() => {
    if (materiaId === null) {
      setDatos(null);
      setPeriodo('');
      return;
    }
    let vivo = true;
    setCargando(true);
    catalogoDeMaterias
      .promedio(tenantId, materiaId, periodo === '' ? undefined : periodo)
      .then((r) => {
        if (vivo) setDatos(r);
      })
      .catch((e) => {
        if (vivo) {
          setDatos(null);
          aviso.desdeError(e);
        }
      })
      .finally(() => {
        if (vivo) setCargando(false);
      });
    return () => {
      vivo = false;
    };
    // `aviso` es estable por contrato del proveedor; incluirlo repetiría la consulta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, materiaId, periodo]);

  return (
    <Dialog open={materia !== null} onClose={onCerrar} fullWidth maxWidth="sm">
      <DialogTitle>Promedio de «{materia?.nombre}» en el plantel</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <DialogContentText component="div">
            La pregunta que el texto libre no dejaba hacer: cómo va esta materia en todos los
            grupos a la vez.
          </DialogContentText>
          <TextField
            select
            size="small"
            label="Periodo"
            value={periodo}
            onChange={(e) => setPeriodo(e.target.value)}
            fullWidth
          >
            <MenuItem value="">Todo el ciclo</MenuItem>
            {periodos.map((p) => (
              <MenuItem key={p} value={p}>
                {p}
              </MenuItem>
            ))}
          </TextField>

          {cargando ? (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              Contando…
            </Typography>
          ) : datos === null ? (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              No se pudo leer el promedio.
            </Typography>
          ) : datos.calificaciones === 0 ? (
            <Alert severity="info">
              Todavía no hay ninguna calificación capturada en esta materia
              {periodo === '' ? '' : ` para ${periodo}`}. Un promedio sin datos no es un cero.
            </Alert>
          ) : (
            <>
              <Box>
                <Typography variant="h2" component="p" className="ae-cifras">
                  {datos.promedio ?? '—'}
                </Typography>
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                  sobre {datos.calificaciones} calificaciones en {datos.cursos}{' '}
                  {datos.cursos === 1 ? 'curso' : 'cursos'}
                </Typography>
              </Box>
              <Stack spacing={0.5}>
                {datos.porGrupo.map((g) => (
                  <CifraDePrevia
                    key={g.cursoId}
                    etiqueta={`${g.grupo ?? 'Sin grupo'} · ${g.cursoNombre}`}
                    valor={g.promedio ?? 'sin capturar'}
                  />
                ))}
              </Stack>
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar}>Cerrar</Button>
      </DialogActions>
    </Dialog>
  );
}
