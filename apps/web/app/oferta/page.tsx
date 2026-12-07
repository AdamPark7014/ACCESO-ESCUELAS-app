'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ContentCopyIcon from '@mui/icons-material/ContentCopyOutlined';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/EditOutlined';
import EditCalendarIcon from '@mui/icons-material/EditCalendarOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';

import { Cargando, EstadoError, EstadoVacio, Pagina, Seccion, useAviso, useConfirmar, usePermisos } from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import { SinUniversidad } from '../../components/universidad/sin-universidad';
import { pesos } from '../../lib/formato';
import { fechaMedia } from '../../lib/reloj';
import {
  ESTADO_SECCION,
  faltanParaPublicar,
  horarioLegible,
  ofertaUniversidad,
  type DatosPeriodo,
  type DatosSeccion,
  type EstadoSeccion,
  type PeriodoLectivo,
  type PrecioCredito,
  type SeccionDeOferta,
  rangoDeFechas,
} from '../../lib/api-universidad';
import { DialogoCopiar, DialogoPeriodo, DialogoSeccion } from './_piezas/dialogos';
import { Etiqueta, type TonoEtiqueta } from '../../components/universidad/etiqueta';

const TONO_ESTADO: Record<EstadoSeccion, TonoEtiqueta> = {
  PROPUESTA: 'aviso',
  APROBADA: 'info',
  PUBLICADA: 'exito',
  CANCELADA: 'peligro',
};

type Filtro = 'TODAS' | EstadoSeccion;

/**
 * Oferta académica de universidad (bloque 5): los periodos lectivos y las secciones de cada uno.
 *
 * Una sección nace **propuesta**; la parte académica la **aprueba** y control escolar la **publica**: solo las
 * publicadas se ven y se inscriben. «Copiar del periodo anterior» trae la oferta como propuestas para no capturarla
 * de cero. Al cerrar la inscripción, las que no llegaron a su cupo mínimo se cierran: sus alumnos quedan de baja y
 * su póliza se rehace. El precio por crédito vive aquí porque es el que multiplica cada alta.
 */
export default function OfertaPage() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const tenantId = yo?.tenantId ?? null;

  const [periodos, setPeriodos] = React.useState<PeriodoLectivo[] | null>(null);
  const [periodoId, setPeriodoId] = React.useState<string | null>(null);
  const [secciones, setSecciones] = React.useState<SeccionDeOferta[] | null>(null);
  const [catalogo, setCatalogo] = React.useState<Awaited<ReturnType<typeof ofertaUniversidad.catalogo>> | null>(null);
  const [precio, setPrecio] = React.useState<PrecioCredito | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [guardando, setGuardando] = React.useState(false);
  const [filtro, setFiltro] = React.useState<Filtro>('TODAS');
  const [dlgPeriodo, setDlgPeriodo] = React.useState<{ periodo: PeriodoLectivo | null } | null>(null);
  const [dlgSeccion, setDlgSeccion] = React.useState<{ seccion: SeccionDeOferta | null } | null>(null);
  const [dlgCopiar, setDlgCopiar] = React.useState(false);

  const cargarPeriodos = React.useCallback(async () => {
    if (!tenantId) return;
    setError(null);
    try {
      const [p, c, pr] = await Promise.all([
        ofertaUniversidad.periodos(tenantId),
        ofertaUniversidad.catalogo(tenantId),
        ofertaUniversidad.precioCredito(tenantId),
      ]);
      setPeriodos(p);
      setCatalogo(c);
      setPrecio(pr);
      setPeriodoId((actual) => (actual && p.some((x) => x.id === actual) ? actual : (p[0]?.id ?? null)));
    } catch (e) {
      setError(e);
      setPeriodos((x) => x ?? []);
    }
  }, [tenantId]);

  const cargarSecciones = React.useCallback(async () => {
    if (!tenantId || !periodoId) {
      setSecciones(null);
      return;
    }
    try {
      setSecciones((await ofertaUniversidad.secciones(tenantId, periodoId)).secciones);
    } catch (e) {
      setError(e);
    }
  }, [tenantId, periodoId]);

  React.useEffect(() => {
    if (permisos.puedeGestionarOferta) void cargarPeriodos();
  }, [cargarPeriodos, permisos.puedeGestionarOferta]);
  React.useEffect(() => {
    void cargarSecciones();
  }, [cargarSecciones]);

  if (yo && permisos.ofertaLibre === false) return <SinUniversidad titulo="Oferta académica" />;

  if (yo && !permisos.puedeGestionarOferta) {
    return (
      <Pagina titulo="Oferta académica">
        <EstadoVacio icono={<LockIcon />} titulo="Sin acceso" descripcion="La oferta la arman la dirección académica y control escolar." />
      </Pagina>
    );
  }

  const periodo = periodos?.find((p) => p.id === periodoId) ?? null;
  const lista = secciones ?? [];
  const cuenta = (e: EstadoSeccion) => lista.filter((s) => s.estado === e).length;
  const visibles = (filtro === 'TODAS' ? lista : lista.filter((s) => s.estado === filtro))
    .slice()
    .sort(
      (a, b) =>
        (a.materia?.nombre ?? a.nombre).localeCompare(b.materia?.nombre ?? b.nombre, 'es') ||
        (a.nrc ?? '').localeCompare(b.nrc ?? '', 'es', { numeric: true }),
    );
  const bajoMinimo = lista.filter((s) => s.estado === 'PUBLICADA' && s.cupoMin != null && s.inscritos < s.cupoMin).length;
  const aprobablesSinFalta = lista.filter((s) => s.estado === 'APROBADA' && faltanParaPublicar(s).length === 0);
  const hayAccionesEnLote =
    (permisos.puedeAprobarOferta && cuenta('PROPUESTA') > 0) ||
    (permisos.puedePublicarOferta && (aprobablesSinFalta.length > 0 || bajoMinimo > 0));

  async function correr(accion: () => Promise<void>) {
    setGuardando(true);
    try {
      await accion();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  const guardarPeriodo = (d: DatosPeriodo) =>
    tenantId &&
    correr(async () => {
      const previo = dlgPeriodo?.periodo;
      if (previo) {
        await ofertaUniversidad.editarPeriodo(tenantId, previo.id, d);
        aviso.exito(`Periodo ${d.nombre} actualizado.`);
      } else {
        const nuevo = await ofertaUniversidad.crearPeriodo(tenantId, d);
        setPeriodoId(nuevo.id);
        aviso.exito(`Periodo ${nuevo.nombre} creado. Ahora arma su oferta o cópiala de otro periodo.`);
      }
      setDlgPeriodo(null);
      await cargarPeriodos();
    });

  const guardarSeccion = (d: DatosSeccion) =>
    tenantId &&
    periodoId &&
    correr(async () => {
      const previa = dlgSeccion?.seccion;
      if (previa) await ofertaUniversidad.editarSeccion(tenantId, previa.id, d);
      else await ofertaUniversidad.crearSeccion(tenantId, periodoId, d);
      aviso.exito(previa ? 'Sección actualizada.' : 'Sección creada como propuesta.');
      setDlgSeccion(null);
      await Promise.all([cargarSecciones(), cargarPeriodos()]);
    });

  async function borrar(s: SeccionDeOferta) {
    if (!tenantId) return;
    const r = await confirmar({
      titulo: `¿Borrar la sección ${s.nrc ?? s.nombre}?`,
      descripcion: 'Solo se borran propuestas sin historia. Si ya tuvo alumnos, ciérrala en lugar de borrarla.',
      textoConfirmar: 'Borrar',
      destructivo: true,
    });
    if (r.confirmado)
      await correr(async () => {
        await ofertaUniversidad.borrarSeccion(tenantId, s.id);
        aviso.exito('Sección borrada.');
        await Promise.all([cargarSecciones(), cargarPeriodos()]);
      });
  }

  async function avanzar(a: 'APROBADA' | 'PUBLICADA') {
    if (!tenantId || !periodoId) return;
    const n = a === 'APROBADA' ? cuenta('PROPUESTA') : aprobablesSinFalta.length;
    const r = await confirmar({
      titulo: a === 'APROBADA' ? `¿Aprobar ${n} propuestas?` : `¿Publicar ${n} secciones?`,
      descripcion:
        a === 'APROBADA'
          ? 'Pasan a control escolar para publicarse. Todavía no las ven los alumnos.'
          : 'Los alumnos las verán en su inscripción desde su cita. Ya no cambian de materia.',
      textoConfirmar: a === 'APROBADA' ? 'Aprobar' : 'Publicar',
      advertencia:
        a === 'PUBLICADA' && cuenta('APROBADA') > aprobablesSinFalta.length
          ? `${cuenta('APROBADA') - aprobablesSinFalta.length} aprobadas se quedan fuera: les falta NRC, horario, cupo o créditos.`
          : undefined,
    });
    if (!r.confirmado) return;
    await correr(async () => {
      const res =
        a === 'APROBADA'
          ? await ofertaUniversidad.aprobar(tenantId, periodoId)
          : await ofertaUniversidad.publicar(tenantId, periodoId, aprobablesSinFalta.map((s) => s.id));
      aviso.exito(`${res.movidas} ${res.movidas === 1 ? 'sección' : 'secciones'} ${a === 'APROBADA' ? 'aprobadas' : 'publicadas'}.`);
      await Promise.all([cargarSecciones(), cargarPeriodos()]);
    });
  }

  async function cerrarBajoMinimo() {
    if (!tenantId || !periodoId) return;
    await correr(async () => {
      const vista = await ofertaUniversidad.cerrarBajoMinimo(tenantId, periodoId, false);
      if (!vista.secciones.length) {
        aviso.info('Todas las secciones publicadas llegaron a su cupo mínimo.');
        return;
      }
      const r = await confirmar({
        titulo: `¿Cerrar ${vista.secciones.length} ${vista.secciones.length === 1 ? 'sección' : 'secciones'} bajo mínimo?`,
        descripcion: (
          <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
            {vista.secciones.map((s) => (
              <li key={s.id}>
                {s.materia?.nombre ?? s.nombre} · NRC {s.nrc} · {s.inscritos} de {s.cupoMin} mínimo
              </li>
            ))}
          </Box>
        ),
        advertencia: `${vista.alumnos} ${vista.alumnos === 1 ? 'alumno queda' : 'alumnos quedan'} de baja y su póliza se rehace. No se deshace.`,
        textoConfirmar: 'Cerrar secciones',
        destructivo: true,
      });
      if (!r.confirmado) return;
      const hecho = await ofertaUniversidad.cerrarBajoMinimo(tenantId, periodoId, true);
      aviso.exito(`${hecho.secciones.length} secciones cerradas; ${hecho.alumnos} alumnos dados de baja.`);
      await Promise.all([cargarSecciones(), cargarPeriodos()]);
    });
  }

  return (
    <Pagina
      titulo="Oferta académica"
      descripcion="Periodos lectivos y sus secciones, de propuesta a publicada."
      acciones={
        permisos.puedeGestionarOferta && (
          <Button variant="outlined" startIcon={<EditCalendarIcon />} onClick={() => setDlgPeriodo({ periodo: null })}>
            Nuevo periodo
          </Button>
        )
      }
    >
      {error != null && <EstadoError error={error} onReintentar={() => void cargarPeriodos()} />}
      {periodos === null && error == null && <Cargando etiqueta="Buscando los periodos…" alto={240} />}

      {periodos && periodos.length === 0 && (
        <EstadoVacio
          icono={<EditCalendarIcon />}
          titulo="Todavía no hay periodos lectivos"
          descripcion="Un periodo (Primavera, Otoño, Verano…) fija las fechas de clases, la ventana de inscripción, el cierre de altas y bajas y el tope de créditos."
          accion={
            <Button variant="contained" onClick={() => setDlgPeriodo({ periodo: null })}>
              Crear el primer periodo
            </Button>
          }
        />
      )}

      {periodo && (
        <>
          <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 } }}>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }}>
              <TextField size="small"
                select
                label="Periodo"
                value={periodo.id}
                onChange={(e) => {
                  setPeriodoId(e.target.value);
                  setFiltro('TODAS');
                }}
                sx={{ width: { xs: '100%', md: 280 }, flexShrink: 0 }}
              >
                {periodos!.map((p) => (
                  <MenuItem key={p.id} value={p.id}>
                    {p.nombre} ({p.clave})
                  </MenuItem>
                ))}
              </TextField>
              <Box
                component="dl"
                sx={{
                  flex: 1,
                  minWidth: 0,
                  m: 0,
                  display: 'grid',
                  gridTemplateColumns: { xs: 'auto 1fr', lg: 'auto 1fr auto 1fr' },
                  columnGap: 2,
                  rowGap: 0.5,
                  '& dt': { color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)' },
                  '& dd': { m: 0, fontSize: 'var(--ae-texto-sm)', fontWeight: 600 },
                }}
              >
                <dt>Clases</dt>
                <dd>{rangoDeFechas(periodo.inicia, periodo.termina)}</dd>
                <dt>Inscripción</dt>
                <dd>{rangoDeFechas(periodo.inscripcionAbre, periodo.inscripcionCierra)}</dd>
                <dt>Altas y bajas</dt>
                <dd>hasta el {fechaMedia(periodo.altasBajasCierra)}</dd>
                <dt>Máximo</dt>
                <dd>{periodo.creditosMax} créditos por alumno</dd>
              </Box>
              <Button startIcon={<EditIcon />} onClick={() => setDlgPeriodo({ periodo })} sx={{ alignSelf: { xs: 'flex-start', md: 'center' } }}>
                Editar fechas
              </Button>
            </Stack>
          </Paper>

          <Seccion
            titulo="Secciones"
            descripcion={`${lista.length} ${lista.length === 1 ? 'sección' : 'secciones'} en ${periodo.nombre}`}
            acciones={
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ width: { xs: '100%', sm: 'auto' } }}>
                <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDlgSeccion({ seccion: null })}>
                  Nueva sección
                </Button>
                <Button variant="outlined" startIcon={<ContentCopyIcon />} onClick={() => setDlgCopiar(true)}>
                  Copiar de otro periodo
                </Button>
              </Stack>
            }
          >
            <Paper variant="outlined" sx={{ p: 2 }}>
              <Stack direction={{ xs: 'column', xl: 'row' }} spacing={1.5} alignItems={{ xl: 'center' }}>
                <Box
                  role="group"
                  aria-label="Filtrar por estado"
                  sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, flex: 1 }}
                >
                  {(['TODAS', 'PROPUESTA', 'APROBADA', 'PUBLICADA', 'CANCELADA'] as Filtro[])
                    .filter((f) => f === 'TODAS' || f === filtro || cuenta(f) > 0)
                    .map((f) => (
                    <Chip
                      key={f}
                      clickable
                      color={filtro === f ? 'primary' : 'default'}
                      variant={filtro === f ? 'filled' : 'outlined'}
                      onClick={() => setFiltro(f)}
                      label={`${f === 'TODAS' ? 'Todas' : `${ESTADO_SECCION[f].texto}s`} · ${f === 'TODAS' ? lista.length : cuenta(f)}`}
                    />
                  ))}
                </Box>
                {hayAccionesEnLote && (
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                  {permisos.puedeAprobarOferta && cuenta('PROPUESTA') > 0 && (
                    <Button variant="outlined" disabled={guardando} onClick={() => void avanzar('APROBADA')}>
                      Aprobar propuestas ({cuenta('PROPUESTA')})
                    </Button>
                  )}
                  {permisos.puedePublicarOferta && aprobablesSinFalta.length > 0 && (
                    <Button variant="outlined" disabled={guardando} onClick={() => void avanzar('PUBLICADA')}>
                      Publicar aprobadas ({aprobablesSinFalta.length})
                    </Button>
                  )}
                  {permisos.puedePublicarOferta && bajoMinimo > 0 && (
                    <Button variant="outlined" color="error" disabled={guardando} onClick={() => void cerrarBajoMinimo()}>
                      Cerrar secciones bajo el mínimo ({bajoMinimo})
                    </Button>
                  )}
                </Stack>
                )}
              </Stack>
            </Paper>

            {secciones === null && <Cargando etiqueta="Buscando las secciones…" alto={160} />}
            {secciones && lista.length === 0 && (
              <EstadoVacio
                titulo="Este periodo no tiene secciones"
                descripcion="Créalas una por una o cópialas de un periodo anterior; entran como propuestas."
                enTarjeta
              />
            )}
            {secciones && lista.length > 0 && visibles.length === 0 && (
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                Ninguna sección está en este estado.
              </Typography>
            )}
            <Stack spacing={1.5} component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
              {visibles.map((s) => (
                <FilaSeccion key={s.id} s={s} alEditar={() => setDlgSeccion({ seccion: s })} alBorrar={() => void borrar(s)} />
              ))}
            </Stack>
          </Seccion>

          {precio && tenantId && secciones !== null && (
            <PrecioPorCredito
              precio={precio}
              guardando={guardando}
              alGuardar={(d) =>
                correr(async () => {
                  setPrecio(await ofertaUniversidad.guardarPrecioCredito(tenantId, d));
                  aviso.exito('Precio por crédito guardado. Aplica a las próximas altas y bajas.');
                })
              }
            />
          )}
        </>
      )}

      <DialogoPeriodo
        abierto={!!dlgPeriodo}
        periodo={dlgPeriodo?.periodo ?? null}
        guardando={guardando}
        alCerrar={() => setDlgPeriodo(null)}
        alGuardar={guardarPeriodo}
      />
      <DialogoSeccion
        abierto={!!dlgSeccion}
        seccion={dlgSeccion?.seccion ?? null}
        materias={catalogo?.materias ?? []}
        docentes={catalogo?.docentes ?? []}
        guardando={guardando}
        alCerrar={() => setDlgSeccion(null)}
        alGuardar={guardarSeccion}
      />
      <DialogoCopiar
        abierto={dlgCopiar}
        destino={periodo}
        periodos={periodos ?? []}
        alCerrar={() => setDlgCopiar(false)}
        alVistaPrevia={async (desde) => (tenantId && periodoId ? ofertaUniversidad.copiar(tenantId, periodoId, desde, false) : { secciones: 0, repetidas: 0 })}
        alCopiar={(desde) =>
          tenantId &&
          periodoId &&
          correr(async () => {
            const r = await ofertaUniversidad.copiar(tenantId, periodoId, desde, true);
            aviso.exito(`${r.secciones} secciones copiadas como propuestas.`);
            setDlgCopiar(false);
            setFiltro('PROPUESTA');
            await Promise.all([cargarSecciones(), cargarPeriodos()]);
          })
        }
      />
    </Pagina>
  );
}

function FilaSeccion({ s, alEditar, alBorrar }: { s: SeccionDeOferta; alEditar: () => void; alBorrar: () => void }) {
  const faltan = s.estado === 'CANCELADA' ? [] : faltanParaPublicar(s);
  const bajo = s.estado === 'PUBLICADA' && s.cupoMin != null && s.inscritos < s.cupoMin;
  const estado = ESTADO_SECCION[s.estado];
  const llena = s.estado !== 'CANCELADA' && s.cupoMax != null && s.inscritos >= s.cupoMax;
  return (
    <Paper component="li" variant="outlined" sx={{ px: 2, py: 1.5 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 2 }} alignItems={{ sm: 'center' }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
            <Typography
              variant="body1"
              sx={{ fontWeight: 700, overflowWrap: 'anywhere', color: s.estado === 'CANCELADA' ? 'var(--ae-texto-suave)' : undefined }}
            >
              {s.materia?.nombre ?? s.nombre}
            </Typography>
            <Etiqueta tono={TONO_ESTADO[s.estado]}>{estado.texto}</Etiqueta>
            {llena && <Etiqueta>Llena</Etiqueta>}
          </Stack>
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', overflowWrap: 'anywhere' }}>
            {[
              s.nrc ? `NRC ${s.nrc}` : 'Sin NRC',
              s.creditos != null ? `${s.creditos} créditos` : null,
              horarioLegible(s.horario),
              s.docente?.nombre ?? 'Maestro por asignar',
            ]
              .filter(Boolean)
              .join(' · ')}
          </Typography>
          {faltan.length > 0 && (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto)', fontWeight: 500 }}>
              Para publicarse le falta: {faltan.join(', ')}.
            </Typography>
          )}
        </Box>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ justifyContent: { xs: 'space-between', sm: 'flex-end' } }}>
          <Box
            sx={{
              textAlign: { sm: 'right' },
              minWidth: 96,
              display: { xs: 'flex', sm: 'block' },
              alignItems: 'baseline',
              gap: 0.75,
              flexWrap: 'wrap',
            }}
          >
            <Typography variant="body1" className="ae-cifras" sx={{ fontWeight: 700, color: bajo ? 'var(--ae-peligro)' : undefined }}>
              {s.inscritos}
              {s.cupoMax != null ? ` de ${s.cupoMax}` : ''}
            </Typography>
            <Typography variant="body2" sx={{ color: bajo ? 'var(--ae-peligro)' : 'var(--ae-texto-suave)' }}>
              {bajo ? `bajo el mínimo (${s.cupoMin})` : s.cupoMin != null ? `inscritos · mínimo ${s.cupoMin}` : 'inscritos'}
            </Typography>
          </Box>
          <Stack direction="row">
            <Tooltip title="Editar">
              <IconButton aria-label={`Editar la sección ${s.nrc ?? s.nombre}`} onClick={alEditar}>
                <EditIcon />
              </IconButton>
            </Tooltip>
            {s.estado === 'PROPUESTA' && s.inscritos === 0 && (
              <Tooltip title="Borrar">
                <IconButton aria-label={`Borrar la sección ${s.nrc ?? s.nombre}`} onClick={alBorrar}>
                  <DeleteIcon />
                </IconButton>
              </Tooltip>
            )}
          </Stack>
        </Stack>
      </Stack>
    </Paper>
  );
}

function PrecioPorCredito({
  precio,
  guardando,
  alGuardar,
}: {
  precio: PrecioCredito;
  guardando: boolean;
  alGuardar: (d: { precioCreditoCentavos?: number; carreras?: Array<{ id: string; precioCreditoCentavos: number | null }> }) => void;
}) {
  const aPesos = (c: number | null) => (c == null ? '' : String(c / 100));
  const [general, setGeneral] = React.useState(aPesos(precio.precioCreditoCentavos));
  const [carreras, setCarreras] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    setGeneral(aPesos(precio.precioCreditoCentavos));
    setCarreras(Object.fromEntries(precio.carreras.map((c) => [c.id, aPesos(c.precioCreditoCentavos)])));
  }, [precio]);
  const centavos = (v: string): number | null => (v.trim() === '' ? null : Math.round(Number(v) * 100));
  const valido = (v: string) => v.trim() === '' || (Number.isFinite(Number(v)) && Number(v) >= 0);
  const todoValido = valido(general) && Object.values(carreras).every(valido);
  const cambio =
    centavos(general) !== precio.precioCreditoCentavos ||
    precio.carreras.some((c) => centavos(carreras[c.id] ?? '') !== c.precioCreditoCentavos);

  return (
    <Seccion
      titulo="Precio por crédito"
      descripcion={`Lo que se cobra por cada crédito inscrito${precio.ciclo ? ` en el ciclo ${precio.ciclo.nombre}` : ''}. Una carrera sin precio propio usa el general.`}
    >
      <Paper variant="outlined" sx={{ p: 2 }}>
        {!precio.ciclo && <Alert severity="warning">No hay ciclo vigente: créalo en «Ciclos y grupos».</Alert>}
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
          <TextField size="small"
            label="General"
            value={general}
            onChange={(e) => setGeneral(e.target.value)}
            error={!valido(general)}
            helperText={precio.precioCreditoCentavos ? `Hoy: ${pesos(precio.precioCreditoCentavos)}` : 'Sin precio, la póliza sale en $0'}
            InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }}
            inputProps={{ inputMode: 'decimal' }}
          />
          {precio.carreras.map((c) => (
            <TextField size="small"
              key={c.id}
              label={c.nombre}
              value={carreras[c.id] ?? ''}
              onChange={(e) => setCarreras((x) => ({ ...x, [c.id]: e.target.value }))}
              error={!valido(carreras[c.id] ?? '')}
              helperText={c.precioCreditoCentavos != null ? `Hoy: ${pesos(c.precioCreditoCentavos)}` : 'Hoy: usa el general'}
              InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }}
              inputProps={{ inputMode: 'decimal' }}
            />
          ))}
        </Box>
        <Box sx={{ mt: 2, display: 'flex', justifyContent: 'flex-end' }}>
          <Button
            variant="contained"
            disabled={!precio.ciclo || !todoValido || !cambio || guardando}
            onClick={() =>
              alGuardar({
                precioCreditoCentavos: centavos(general) ?? 0,
                carreras: precio.carreras.map((c) => ({ id: c.id, precioCreditoCentavos: centavos(carreras[c.id] ?? '') })),
              })
            }
            sx={{ width: { xs: '100%', sm: 'auto' } }}
          >
            Guardar precios
          </Button>
        </Box>
      </Paper>
    </Seccion>
  );
}
