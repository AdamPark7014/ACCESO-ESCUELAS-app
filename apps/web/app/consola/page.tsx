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
  DialogTitle,
  Divider,
  Drawer,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddIcon from '@mui/icons-material/AddBusinessOutlined';
import CloseIcon from '@mui/icons-material/Close';
import LockIcon from '@mui/icons-material/LockOutlined';

import {
  Cargando,
  EstadoError,
  EstadoVacio,
  FilaKpis,
  Kpi,
  Pagina,
  Seccion,
  Tabla,
  useAviso,
  useConfirmar,
  usePermisos,
  type GridColDef,
} from '../../components/ui';
import {
  colegiaturas,
  consola,
  type AltaEscuelaConsola,
  type DetalleEscuelaConsola,
  type EscuelaDeConsola,
  type PoliticaCobroPlataforma,
} from '../../lib/api';
import { numero, pesos } from '../../lib/formato';
import { TablaAdaptable } from '../colegiaturas/_piezas/tabla-adaptable';
import {
  SeVaACrear,
  SeccionPlantilla,
  cuerpoDePlantilla,
  cuerpoDeVistaPrevia,
  faltaEnPlantilla,
  plantillaInicial,
} from './_piezas/alta-plantilla';

/* ══════════════════════════════════════════════════════════════════════════
   CONSOLA DE ESCUELAS — quien opera la plataforma maneja todas las escuelas desde aquí

   Pedido de Adam (02-12-2026): vender a una escuela y darla de alta completa
   desde un solo sistema, sin integración manual, y gestionar todas las que
   ya están. Tres preguntas, en este orden:

     1. ¿Cómo va la plataforma?   ← cifras del mes arriba
     2. ¿Cómo va cada escuela?     ← una fila por escuela, ordenable
     3. ¿Qué cambio en una?        ← panel lateral: cuota, comisión, estado,
                                     marca, cuentas de cobro y administradores
   ══════════════════════════════════════════════════════════════════════════ */

const POLITICA: Record<PoliticaCobroPlataforma, string> = {
  ESCUELA: 'La escuela paga',
  FAMILIA: 'Cada familia paga',
  HIBRIDO: 'Híbrido',
};

/** En una tarjeta, un millón y medio se lee mejor como «$1.54 M» que partido en dos renglones. */
const pesosCortos = (centavos: number) =>
  centavos >= 100_000_000
    ? `$${(centavos / 100_000_000).toLocaleString('es-MX', { maximumFractionDigits: 2 })} M`
    : pesos(centavos);

const porcentajeBps = (bps: number) =>
  `${(bps / 100).toLocaleString('es-MX', { maximumFractionDigits: 2 })} %`;

function EstadoCuentas({ cuentas }: { cuentas: EscuelaDeConsola['cuentasCobro'] }) {
  if (!cuentas.length) return <Chip size="small" label="Sin cuenta de cobro" variant="outlined" />;
  return (
    <Stack direction="row" spacing={0.5}>
      {cuentas.map((c) => (
        <Chip
          key={c.proveedor}
          size="small"
          variant="outlined"
          color={c.cobrosHabilitados ? 'success' : 'warning'}
          label={`${c.proveedor === 'STRIPE' ? 'Stripe' : 'Mercado Pago'} · ${c.cobrosHabilitados ? 'cobra' : c.estado.toLowerCase()}`}
        />
      ))}
    </Stack>
  );
}

export default function ConsolaPage() {
  const permisos = usePermisos();
  const aviso = useAviso();
  const [escuelas, setEscuelas] = React.useState<EscuelaDeConsola[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [abierta, setAbierta] = React.useState<string | null>(null);
  const [alta, setAlta] = React.useState(false);
  // Cada cifra de arriba abre la lista de escuelas ya filtrada u ordenada por ella (capataz: «número → lista»).
  const [vista, setVista] = React.useState<VistaEscuelas>('todas');

  const cargar = React.useCallback(async () => {
    setError(null);
    try {
      setEscuelas(await consola.escuelas());
    } catch (e) {
      setError(e);
    }
  }, []);

  React.useEffect(() => {
    if (permisos.puedeOperarPlataforma) void cargar();
  }, [cargar, permisos.puedeOperarPlataforma]);

  if (!permisos.puedeOperarPlataforma) {
    return (
      <Pagina titulo="Consola de escuelas">
        <EstadoVacio
          icono={<LockIcon />}
          titulo="Esta consola es del equipo de la plataforma"
          descripcion="Aquí se dan de alta y se administran todas las escuelas de la plataforma. Tu cuenta es de un plantel: lo tuyo está en el menú."
        />
      </Pagina>
    );
  }

  const totales = (escuelas ?? []).reduce(
    (t, e) => ({
      alumnos: t.alumnos + e.alumnosActivos,
      cobrado: t.cobrado + e.mes.cobradoCentavos,
      comision: t.comision + e.mes.comisionCentavos,
      activas: t.activas + (e.activo ? 1 : 0),
      sinCobro: t.sinCobro + (e.cuentasCobro.some((c) => c.cobrosHabilitados) ? 0 : 1),
    }),
    { alumnos: 0, cobrado: 0, comision: 0, activas: 0, sinCobro: 0 },
  );

  const filas = filasDeVista(escuelas ?? [], vista);
  const verEnLista = (v: VistaEscuelas) => {
    setVista(v);
    document.getElementById('lista-escuelas')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const columnas: GridColDef<EscuelaDeConsola>[] = [
    {
      field: 'nombre',
      headerName: 'Escuela',
      flex: 1.6,
      minWidth: 200,
      renderCell: ({ row }) => (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
          <Box
            aria-hidden
            sx={{
              width: 10,
              height: 10,
              borderRadius: '50%',
              flexShrink: 0,
              bgcolor: row.marcaColorPrimario ?? 'var(--ae-borde)',
            }}
          />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" fontWeight={600} noWrap title={row.nombre}>
              {row.nombre}
            </Typography>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }} noWrap>
              {row.slug} · {row.cicloVigente ?? 'sin ciclo vigente'}
            </Typography>
          </Box>
        </Stack>
      ),
    },
    {
      field: 'alumnosActivos',
      headerName: 'Alumnos',
      type: 'number',
      width: 132,
      // Bloque 4: si los activos rebasan lo contratado, se avisa aquí; no se bloquea nada.
      renderCell: ({ row }) =>
        row.excedeContratados ? (
          <Box
            component="span"
            title={`Rebasa los ${numero(row.alumnosContratados ?? 0)} alumnos contratados`}
            sx={{ color: 'warning.dark', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}
          >
            {numero(row.alumnosActivos)} de {numero(row.alumnosContratados ?? 0)}
          </Box>
        ) : (
          numero(row.alumnosActivos)
        ),
    },
    {
      field: 'cobrado',
      headerName: 'Cobrado este mes',
      type: 'number',
      width: 160,
      valueGetter: (_v, row) => row.mes.cobradoCentavos,
      valueFormatter: (v: number) => pesos(v),
    },
    {
      field: 'comision',
      headerName: 'Comisión del mes',
      type: 'number',
      width: 150,
      valueGetter: (_v, row) => row.mes.comisionCentavos,
      valueFormatter: (v: number) => pesos(v),
    },
    {
      field: 'cuentasCobro',
      headerName: 'Cobro en línea',
      flex: 1.2,
      minWidth: 200,
      sortable: false,
      renderCell: ({ row }) => <EstadoCuentas cuentas={row.cuentasCobro} />,
    },
    {
      field: 'activo',
      headerName: 'Estado',
      width: 110,
      renderCell: ({ row }) =>
        row.activo ? (
          <Chip size="small" label="Activa" color="success" variant="outlined" />
        ) : (
          <Chip size="small" label="Suspendida" variant="outlined" />
        ),
    },
  ];

  return (
    <Pagina
      titulo="Consola de escuelas"
      descripcion="Todas las escuelas de la plataforma: da de alta una nueva completa en un paso y ajusta cuota, comisión, cobro en línea y administradores de cada una."
      acciones={
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setAlta(true)}>
          Dar de alta escuela
        </Button>
      }
    >
      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}
      {/* Con error no se pintan ceros ni «no hay escuelas»: sería mentir. */}
      {/* Las tarjetas se pintan desde el principio (en modo «cargando») para que
          la página no salte al llegar los datos. */}
      {error != null ? null : (
        <FilaKpis>
          <Kpi
            cargando={escuelas === null}
            etiqueta="Escuelas activas"
            alPulsar={() => verEnLista('activas')}
            etiquetaEnlace="Ver las activas"
            valor={numero(totales.activas)}
            ayuda={`de ${numero(escuelas?.length ?? 0)} ${(escuelas?.length ?? 0) === 1 ? 'dada' : 'dadas'} de alta`}
          />
          <Kpi
            cargando={escuelas === null}
            etiqueta="Alumnos"
            alPulsar={() => verEnLista('alumnos')}
            etiquetaEnlace="Por alumnos"
            valor={numero(totales.alumnos)}
            ayuda="activos en todas las escuelas"
          />
          <Kpi
            cargando={escuelas === null}
            etiqueta="Cobrado este mes"
            alPulsar={() => verEnLista('cobrado')}
            etiquetaEnlace="Por lo cobrado"
            valor={pesosCortos(totales.cobrado)}
            ayuda="colegiaturas en línea y en caja"
          />
          <Kpi
            cargando={escuelas === null}
            etiqueta="Comisión del mes"
            alPulsar={() => verEnLista('comision')}
            etiquetaEnlace="Por comisión"
            valor={pesosCortos(totales.comision)}
            ayuda="lo que se queda la plataforma"
            tono="exito"
          />
          <Kpi
            cargando={escuelas === null}
            etiqueta="Sin cobro en línea"
            alPulsar={() => verEnLista('sinCobro')}
            etiquetaEnlace="Ver cuáles"
            valor={numero(totales.sinCobro)}
            ayuda={
              totales.sinCobro === 1
                ? 'escuela que aún no conecta Stripe ni Mercado Pago'
                : 'escuelas que aún no conectan Stripe ni Mercado Pago'
            }
            tono={totales.sinCobro ? 'aviso' : undefined}
          />
        </FilaKpis>
      )}

      {error == null && (
        <Seccion titulo="Escuelas">
          <Box id="lista-escuelas" sx={{ scrollMarginTop: 80 }} />
          {vista !== 'todas' && (
            <Box sx={{ mb: 1.5 }}>
              <Chip
                label={VISTAS[vista]}
                onDelete={() => setVista('todas')}
                deleteIcon={<CloseIcon aria-label="Quitar el filtro" />}
                variant="outlined"
              />
            </Box>
          )}
          <TablaAdaptable
            listaHasta="lg"
            movil={(f) => ({
              titulo: f.nombre,
              detalle: (
                <>
                  {f.excedeContratados ? (
                    // Bloque 4: el exceso se ve en ámbar, igual que en la columna de escritorio; no bloquea nada.
                    <Box component="span" sx={{ color: 'warning.dark', fontWeight: 600 }}>
                      {numero(f.alumnosActivos)} de {numero(f.alumnosContratados ?? 0)} alumnos contratados
                    </Box>
                  ) : (
                    `${numero(f.alumnosActivos)} alumnos`
                  )}
                  {` · comisión ${porcentajeBps(f.comisionBps)} · ${f.activo ? 'activa' : 'suspendida'}`}
                </>
              ),
              cifra: pesos(f.mes.cobradoCentavos),
            })}
            filas={filas}
            columnas={columnas}
            cargando={escuelas === null && !error}
            etiqueta="Escuelas de la plataforma"
            buscar="Buscar escuela o clave…"
            // Dos renglones por escuela (nombre y clave): la fila compacta de 36 px los encimaba.
            // La densidad compacta multiplica por 0.7: 80 → 56 px.
            extra={{ rowHeight: 80 }}
            // Con filas de 56 px el alto automático (pensado para 36) cortaba la última.
            alto={Math.min(760, 180 + Math.max(1, escuelas?.length ?? 4) * 56)}
            exportar="escuelas"
            onClicFila={(f) => setAbierta(f.id)}
            vacio={{
              titulo: 'Todavía no hay escuelas',
              descripcion:
                'Da de alta la primera: escuela, ciclo, cuota, comisión y su administrador en un solo paso.',
              accion: (
                <Button variant="contained" onClick={() => setAlta(true)}>
                  Dar de alta escuela
                </Button>
              ),
            }}
          />
        </Seccion>
      )}

      {abierta && (
        <PanelEscuela
          id={abierta}
          onCerrar={() => setAbierta(null)}
          onCambio={() => void cargar()}
        />
      )}
      {alta && (
        <DialogoAlta
          onCerrar={() => setAlta(false)}
          onCreada={(id, enviado) => {
            setAlta(false);
            if (enviado) {
              aviso.exito(
                'Se envió la invitación al administrador para elegir su contraseña.',
                'Escuela dada de alta',
              );
            } else {
              aviso.aviso(
                'La escuela quedó dada de alta, pero la invitación no salió por correo: reenvíala desde su panel.',
                'Falta la invitación',
              );
            }
            void cargar();
            setAbierta(id);
          }}
        />
      )}
    </Pagina>
  );
}

/* ── Alta en un paso ───────────────────────────────────────────────────── */

function slugDe(nombre: string) {
  return nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '');
}

/**
 * El diálogo de alta junta 20 campos: con el relleno del tema (6.5 y 14 px) la mitad de sus espacios caía fuera de la
 * rejilla de 4 (capataz, 07-12-2026). Aquí el campo mide lo mismo (36 en escritorio, 44 al tacto) con 6 + 24 + 6 y
 * 12 px a los lados, y la casilla 8 / 12 px.
 */
const ALTA_EN_REJILLA = {
  '& .MuiOutlinedInput-input': { paddingLeft: '12px', paddingRight: '12px' },
  '@media not (pointer: coarse)': {
    '& .MuiInputBase-inputSizeSmall:not(textarea)': {
      paddingTop: '6px',
      paddingBottom: '6px',
      height: '24px',
    },
    '& .MuiCheckbox-root': { padding: '8px' },
  },
  '@media (pointer: coarse)': { '& .MuiCheckbox-root': { padding: '12px' } },
  '& .MuiFormHelperText-root': { marginTop: '4px', marginLeft: '12px', marginRight: '12px' },
  // Etiqueta, texto del campo, ayuda y tarjetas en la misma columna (12 px desde el borde), no 14 como trae MUI.
  '& .MuiInputLabel-outlined': { transform: 'translate(12px, 16px) scale(1)' },
  '& .MuiInputLabel-outlined.MuiInputLabel-sizeSmall': { transform: 'translate(12px, 9px) scale(1)' },
  '& .MuiInputLabel-outlined.MuiInputLabel-shrink': { transform: 'translate(12px, -9px) scale(0.75)' },
} as const;

function DialogoAlta({
  onCerrar,
  onCreada,
}: {
  onCerrar: () => void;
  onCreada: (id: string, invitacionEnviada: boolean) => void;
}) {
  const aviso = useAviso();
  const anio = new Date().getFullYear();
  const [f, setF] = React.useState({
    nombre: '',
    slug: '',
    slugTocado: false,
    nombreCorto: '',
    colorPrimario: '#0f5c9c',
    politicaCobro: 'HIBRIDO' as PoliticaCobroPlataforma,
    cuota: '300',
    comision: '1',
    cicloNombre: `${anio}-${anio + 1}`,
    inicia: `${anio}-08-24`,
    termina: `${anio + 1}-07-09`,
    adminNombre: '',
    adminEmail: '',
  });
  const [plantilla, setPlantilla] = React.useState(() => plantillaInicial());
  // En el teléfono el alta ocupa toda la pantalla: es un formulario largo.
  const telefono = useMediaQuery(useTheme().breakpoints.down('sm'));
  const [enviando, setEnviando] = React.useState(false);
  const deLaPlantilla = cuerpoDePlantilla(plantilla);
  const falta = faltaEnPlantilla(plantilla);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF((x) => ({
      ...x,
      [k]: e.target.value,
      ...(k === 'nombre' && !x.slugTocado ? { slug: slugDe(e.target.value) } : {}),
      ...(k === 'slug' ? { slugTocado: true } : {}),
    }));

  const guardar = async () => {
    setEnviando(true);
    try {
      const cuerpo: AltaEscuelaConsola = {
        nombre: f.nombre.trim(),
        slug: f.slug.trim(),
        nombreCorto: f.nombreCorto.trim() || undefined,
        colorPrimario: f.colorPrimario || undefined,
        politicaCobro: f.politicaCobro,
        montoAnualCentavos: Math.round(Number(f.cuota) * 100),
        comisionBps: Math.round(Number(f.comision) * 100),
        ciclo: { nombre: f.cicloNombre.trim(), inicia: f.inicia, termina: f.termina },
        admin: { nombre: f.adminNombre.trim(), email: f.adminEmail.trim() },
        ...deLaPlantilla,
      };
      const r = await consola.alta(cuerpo);
      onCreada(r.tenantId, r.invitacion.enviado);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onCerrar}
      maxWidth="md"
      fullWidth
      fullScreen={telefono}
      sx={ALTA_EN_REJILLA}
    >
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1, pr: 1.5 }}>
        <Box component="span" sx={{ flex: 1 }}>
          Dar de alta una escuela
        </Box>
        <IconButton aria-label="Cerrar sin dar de alta" onClick={onCerrar} sx={{ width: 44, height: 44 }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      {/* Con divisores: se ve dónde corre el contenido y que hay más abajo del pie. */}
      <DialogContent dividers>
        <Stack spacing={2.5} sx={{ pt: 1 }}>
          <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>
            La escuela
          </Typography>
          <TextField
            label="Nombre"
            value={f.nombre}
            onChange={set('nombre')}
            required
            autoFocus
            autoComplete="organization"
          />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label="Clave"
              value={f.slug}
              onChange={set('slug')}
              autoComplete="off"
              helperText="Minúsculas y guiones; no se cambia después."
              fullWidth
            />
            <TextField
              label="Nombre corto"
              value={f.nombreCorto}
              onChange={set('nombreCorto')}
              autoComplete="off"
              fullWidth
            />
            <TextField
              label="Color"
              type="color"
              value={f.colorPrimario}
              onChange={set('colorPrimario')}
              sx={{ width: { sm: 120 }, flexShrink: 0 }}
            />
          </Stack>

          <SeccionPlantilla
            valor={plantilla}
            onCambio={setPlantilla}
            resumen={
              <SeVaACrear
                cuerpo={{
                  ...cuerpoDeVistaPrevia(plantilla),
                  admin: { nombre: f.adminNombre.trim(), email: '' },
                }}
                cicloNombre={f.cicloNombre}
              />
            }
          />
          {falta && <Alert severity="warning">{falta}</Alert>}

          <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>
            Lo que cobra la plataforma
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              select
              label="Quién paga la cuota"
              value={f.politicaCobro}
              onChange={set('politicaCobro')}
              fullWidth
            >
              {(Object.keys(POLITICA) as PoliticaCobroPlataforma[]).map((p) => (
                <MenuItem key={p} value={p}>
                  {POLITICA[p]}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Cuota anual por alumno ($)"
              type="number"
              value={f.cuota}
              onChange={set('cuota')}
              inputProps={{ min: 0, step: 1 }}
              fullWidth
            />
            <TextField
              label="Comisión por cobro (%)"
              type="number"
              value={f.comision}
              onChange={set('comision')}
              inputProps={{ min: 0, max: 10, step: 0.1 }}
              fullWidth
            />
          </Stack>

          <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>
            Ciclo escolar vigente
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label="Nombre"
              value={f.cicloNombre}
              onChange={set('cicloNombre')}
              autoComplete="off"
              fullWidth
            />
            <TextField
              label="Inicia"
              type="date"
              value={f.inicia}
              onChange={set('inicia')}
              InputLabelProps={{ shrink: true }}
              fullWidth
            />
            <TextField
              label="Termina"
              type="date"
              value={f.termina}
              onChange={set('termina')}
              InputLabelProps={{ shrink: true }}
              fullWidth
            />
          </Stack>

          <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>
            Su primer administrador
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label="Nombre"
              value={f.adminNombre}
              onChange={set('adminNombre')}
              autoComplete="name"
              fullWidth
            />
            <TextField
              label="Correo"
              type="email"
              value={f.adminEmail}
              onChange={set('adminEmail')}
              autoComplete="email"
              fullWidth
            />
          </Stack>
          <Alert severity="info">
            Le llega un enlace para elegir su contraseña. Desde su cuenta da de alta al resto del
            personal; tú conectas aquí su cobro en línea.
          </Alert>

        </Stack>
      </DialogContent>
      {/* Mismo margen que el contenido del diálogo (24 px): el botón principal no se pega al borde en el teléfono. */}
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onCerrar}>Cancelar</Button>
        <Button
          variant="contained"
          onClick={() => void guardar()}
          disabled={enviando || !!falta || !f.nombre.trim() || !f.slug || !f.adminEmail.trim()}
        >
          {enviando ? 'Dando de alta…' : 'Dar de alta'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/* ── Cifras que filtran la lista ──────────────────────────────────────── */

type VistaEscuelas = 'todas' | 'activas' | 'alumnos' | 'cobrado' | 'comision' | 'sinCobro';

const VISTAS: Record<VistaEscuelas, string> = {
  todas: 'Todas',
  activas: 'Solo activas',
  alumnos: 'Ordenadas por alumnos',
  cobrado: 'Ordenadas por lo cobrado este mes',
  comision: 'Ordenadas por comisión del mes',
  sinCobro: 'Sin cobro en línea',
};

function filasDeVista(escuelas: EscuelaDeConsola[], vista: VistaEscuelas): EscuelaDeConsola[] {
  switch (vista) {
    case 'activas':
      return escuelas.filter((e) => e.activo);
    case 'sinCobro':
      return escuelas.filter((e) => !e.cuentasCobro.some((c) => c.cobrosHabilitados));
    case 'alumnos':
      return [...escuelas].sort((a, b) => b.alumnosActivos - a.alumnosActivos);
    case 'cobrado':
      return [...escuelas].sort((a, b) => b.mes.cobradoCentavos - a.mes.cobradoCentavos);
    case 'comision':
      return [...escuelas].sort((a, b) => b.mes.comisionCentavos - a.mes.comisionCentavos);
    default:
      return escuelas;
  }
}

/* ── Panel de una escuela ──────────────────────────────────────────────── */

function PanelEscuela({
  id,
  onCerrar,
  onCambio,
}: {
  id: string;
  onCerrar: () => void;
  onCambio: () => void;
}) {
  const aviso = useAviso();
  const [d, setD] = React.useState<DetalleEscuelaConsola | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [form, setForm] = React.useState({
    cuota: '',
    comision: '',
    minimo: '',
    politica: 'HIBRIDO' as PoliticaCobroPlataforma,
    activo: true,
  });
  const [guardando, setGuardando] = React.useState(false);
  const [ocupado, setOcupado] = React.useState<string | null>(null);
  const confirmar = useConfirmar();

  const cargar = React.useCallback(async () => {
    try {
      const x = await consola.escuela(id);
      setD(x);
      setForm({
        cuota: String(x.montoAnualCentavos / 100),
        comision: String((x.configCobro?.comisionBps ?? 100) / 100),
        minimo: String((x.configCobro?.comisionMinCentavos ?? 0) / 100),
        politica: x.politicaCobro,
        activo: x.activo,
      });
    } catch (e) {
      setError(e);
    }
  }, [id]);
  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const guardar = async () => {
    const numeros = [form.cuota, form.comision, form.minimo].map((v) =>
      v.trim() === '' ? NaN : Number(v),
    );
    if (numeros.some((n) => !Number.isFinite(n) || n < 0)) {
      aviso.error('Llena cuota, comisión y mínimo con números (pueden ser 0).');
      return;
    }
    if (d?.activo && !form.activo) {
      const r = await confirmar({
        titulo: `¿Suspender ${d.nombre}?`,
        descripcion:
          'Su personal y sus familias dejan de entrar en su siguiente clic y no salen avisos. Se reactiva aquí mismo.',
        textoConfirmar: 'Suspender',
        destructivo: true,
      });
      if (!r.confirmado) return;
    }
    setGuardando(true);
    try {
      await consola.editar(id, {
        montoAnualCentavos: Math.round(numeros[0] * 100),
        comisionBps: Math.round(numeros[1] * 100),
        comisionMinCentavos: Math.round(numeros[2] * 100),
        politicaCobro: form.politica,
        activo: form.activo,
      });
      aviso.exito('Cambios guardados.');
      onCambio();
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  };

  const conectar = async (proveedor: 'STRIPE' | 'MERCADOPAGO') => {
    // La pestaña se abre antes de esperar al servidor: después el navegador la bloquea.
    const pestana = window.open('', '_blank');
    setOcupado(proveedor);
    try {
      const r =
        proveedor === 'STRIPE'
          ? await colegiaturas.conectarStripe(id)
          : await colegiaturas.autorizarMercadoPago(id);
      if (pestana) pestana.location.href = r.url;
      else window.location.assign(r.url);
    } catch (e) {
      pestana?.close();
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
    }
  };

  return (
    <Drawer
      anchor="right"
      open
      onClose={onCerrar}
      PaperProps={{ sx: { width: { xs: '100%', sm: 480 } } }}
    >
      <Stack spacing={3} sx={{ p: 3 }}>
        <Stack direction="row" alignItems="flex-start" justifyContent="space-between">
          <Box>
            <Typography variant="h6" component="h2">
              {d?.nombre ?? 'Escuela'}
            </Typography>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              {d
                ? `${d.slug} · ${d.ciclos.find((c) => c.vigente)?.nombre ?? 'sin ciclo vigente'}`
                : ''}
            </Typography>
          </Box>
          <IconButton onClick={onCerrar} aria-label="Cerrar panel">
            <CloseIcon />
          </IconButton>
        </Stack>
        {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}
        {!d && error == null && <Cargando etiqueta="Cargando la escuela…" alto={240} />}
        {d && (
          <>
            <Stack spacing={2}>
              <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>
            Lo que cobra la plataforma
          </Typography>
              <TextField
                select
                label="Quién paga la cuota"
                value={form.politica}
                onChange={(e) =>
                  setForm({ ...form, politica: e.target.value as PoliticaCobroPlataforma })
                }
              >
                {(Object.keys(POLITICA) as PoliticaCobroPlataforma[]).map((p) => (
                  <MenuItem key={p} value={p}>
                    {POLITICA[p]}
                  </MenuItem>
                ))}
              </TextField>
              <Stack direction="row" spacing={2}>
                <TextField
                  label="Cuota anual ($)"
                  type="number"
                  value={form.cuota}
                  onChange={(e) => setForm({ ...form, cuota: e.target.value })}
                  fullWidth
                />
                <TextField
                  label="Comisión (%)"
                  type="number"
                  value={form.comision}
                  onChange={(e) => setForm({ ...form, comision: e.target.value })}
                  inputProps={{ step: 0.1 }}
                  fullWidth
                />
                <TextField
                  label="Mínimo ($)"
                  type="number"
                  value={form.minimo}
                  onChange={(e) => setForm({ ...form, minimo: e.target.value })}
                  fullWidth
                />
              </Stack>
              <FormControlLabel
                control={
                  <Switch
                    checked={form.activo}
                    onChange={(e) => setForm({ ...form, activo: e.target.checked })}
                  />
                }
                label={form.activo ? 'Escuela activa' : 'Escuela suspendida'}
              />
              <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                La cuota nueva aplica a los cargos que se emitan desde hoy; los ya emitidos no
                cambian.
              </Typography>
              <Box>
                <Button variant="contained" onClick={() => void guardar()} disabled={guardando}>
                  {guardando ? 'Guardando…' : 'Guardar cambios'}
                </Button>
              </Box>
            </Stack>
            <Divider />
            <Stack spacing={1.5}>
              <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>
                Cobro en línea de colegiaturas
              </Typography>
              <EstadoCuentas cuentas={d.cuentasCobro} />
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                El dinero cae en la cuenta del colegio; la comisión llega sola a la plataforma. El
                enlace abre el alta en la pasarela: complétalo con el colegio (RFC y cuenta
                bancaria).
              </Typography>
              <Stack direction="row" spacing={1}>
                <Button
                  variant="outlined"
                  disabled={ocupado !== null}
                  onClick={() => void conectar('STRIPE')}
                >
                  {ocupado === 'STRIPE' ? 'Abriendo…' : 'Conectar Stripe'}
                </Button>
                <Button
                  variant="outlined"
                  disabled={ocupado !== null}
                  onClick={() => void conectar('MERCADOPAGO')}
                >
                  {ocupado === 'MERCADOPAGO' ? 'Abriendo…' : 'Conectar Mercado Pago'}
                </Button>
              </Stack>
            </Stack>
            <Divider />
            <Stack spacing={1}>
              <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>
                Dirección y administración
              </Typography>
              {d.usuarios.length === 0 && (
                <Typography variant="body2">
                  Sin administradores. Da de alta uno desde Usuarios.
                </Typography>
              )}
              {d.usuarios.map((u) => (
                <Stack
                  key={u.id}
                  direction="row"
                  alignItems="center"
                  justifyContent="space-between"
                  spacing={1}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" fontWeight={600} noWrap>
                      {u.nombre}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }} noWrap>
                      {u.email} · {u.ultimoAcceso ? 'ya entró' : 'no ha entrado'}
                    </Typography>
                  </Box>
                  {!u.ultimoAcceso && (
                    <Button
                      size="small"
                      disabled={ocupado === u.id}
                      onClick={async () => {
                        setOcupado(u.id);
                        try {
                          const r = await consola.reinvitar(id, u.id);
                          if (r.enviado) aviso.exito(`Invitación reenviada a ${u.email}.`);
                          else aviso.aviso(`No salió el correo: ${r.motivo ?? 'sin detalle'}.`);
                        } catch (e) {
                          aviso.desdeError(e);
                        } finally {
                          setOcupado(null);
                        }
                      }}
                    >
                      {ocupado === u.id ? 'Enviando…' : 'Reenviar invitación'}
                    </Button>
                  )}
                </Stack>
              ))}
            </Stack>
            <Divider />
            <Stack spacing={0.5}>
              <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>
                Acceso físico
              </Typography>
              <Typography variant="body2">
                {d.sitios.length
                  ? `${d.sitios.length} sitio(s) de Hikvision: ${d.sitios.map((s) => s.nombre).join(', ')}.`
                  : 'Sin sitios de Hikvision todavía. Se ligan desde Acceso al dar de alta el equipo.'}
              </Typography>
            </Stack>
          </>
        )}
      </Stack>
    </Drawer>
  );
}
