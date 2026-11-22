'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import DoorIcon from '@mui/icons-material/SensorDoorOutlined';
import PeopleIcon from '@mui/icons-material/PeopleAltOutlined';
import PaymentsIcon from '@mui/icons-material/PaymentsOutlined';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import { cumple, FONDO_PAGINA_REFERENCIA, paletaDeMarca, ratioContraste } from '@escuela/diseno';
import {
  Cargando,
  EstadoError,
  EstadoVacio,
  EtiquetaAcceso,
  FilaKpis,
  FilasEsqueleto,
  Iniciales,
  Kpi,
  KpisEsqueleto,
  Pagina,
  Seccion,
  Tabla,
  useAviso,
  useConfirmar,
  useDensidad,
  usePermisos,
  type GridColDef,
} from '../../components/ui';
import { ErrorApi, normalizarError } from '../../lib/api';
import type { Densidad } from '../../components/tema';

/**
 * LA GUÍA VIVA.
 *
 * No es documentación: es la aplicación de verdad, con los componentes de
 * verdad, sobre el tema de verdad. Si algo se ve mal aquí, se ve mal en el
 * panel. Si cambias el tema y esta página sigue bien, el cambio está bien.
 *
 * Para los agentes que construyan pantallas: copiad de aquí. Todos los
 * primitivos salen de `components/ui`, todos los colores salen de variables
 * `--ae-*` o de la paleta del tema, y ninguna pantalla debería necesitar un
 * hex literal. Si te encuentras escribiendo `#`, párate y busca el token.
 */

/* ── Utilidades solo de esta página ─────────────────────────────────────── */

function Muestra({
  nombre,
  token,
  nota,
}: {
  nombre: string;
  token: string;
  nota?: string;
}) {
  return (
    <Stack spacing={0.75} sx={{ minWidth: 0 }}>
      <Box
        sx={{
          height: 56,
          borderRadius: 'var(--ae-radio-md)',
          bgcolor: `var(${token})`,
          border: '1px solid var(--ae-borde)',
        }}
      />
      <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
        {nombre}
      </Typography>
      <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)', fontFamily: 'var(--ae-fuente-mono)' }} noWrap>
        {token}
      </Typography>
      {nota && (
        <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
          {nota}
        </Typography>
      )}
    </Stack>
  );
}

function Rejilla({ children, min = 150 }: { children: React.ReactNode; min?: number }) {
  return (
    <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))` }}>
      {children}
    </Box>
  );
}

/** Fila de la demostración de contraste. */
function ParContraste({ texto, fondo, etiqueta }: { texto: string; fondo: string; etiqueta: string }) {
  const ratio = ratioContraste(texto, fondo);
  const ok = cumple(texto, fondo, 'AA');
  return (
    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ flexWrap: 'wrap', gap: 1 }}>
      <Box
        sx={{
          px: 2,
          py: 1,
          minWidth: 150,
          bgcolor: fondo,
          color: texto,
          border: '1px solid var(--ae-borde)',
          borderRadius: 'var(--ae-radio-sm)',
          fontWeight: 700,
        }}
      >
        {etiqueta}
      </Box>
      <Chip
        size="small"
        className="ae-cifras"
        color={ok ? 'success' : 'error'}
        variant={ok ? 'outlined' : 'filled'}
        label={`${ratio.toFixed(2)}:1 · ${ok ? 'cumple AA' : 'NO cumple AA'}`}
      />
      <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)', fontFamily: 'var(--ae-fuente-mono)' }}>
        {texto} sobre {fondo}
      </Typography>
    </Stack>
  );
}

/* ── La página ──────────────────────────────────────────────────────────── */

const ALUMNOS_DEMO = [
  { id: '1', nombre: 'Ana Sofía Ramírez Cortés', nivel: 'PRIMARIA', grupo: '4°B', estado: 'permitido' as const, hora: '07:42' },
  { id: '2', nombre: 'Diego Hernández Luna', nivel: 'SECUNDARIA', grupo: '2°A', estado: 'retardo' as const, hora: '08:14' },
  { id: '3', nombre: 'Valeria Ortiz Mendoza', nivel: 'PREESCOLAR', grupo: 'K3', estado: 'denegado' as const, hora: '07:55' },
  { id: '4', nombre: 'Mateo Guzmán Ríos', nivel: 'PREPARATORIA', grupo: '5°C', estado: 'permitido' as const, hora: '06:58' },
];

const DENSIDADES: Array<{ v: Densidad; etiqueta: string; para: string }> = [
  { v: 'comoda', etiqueta: 'Cómoda', para: 'Caseta. De pie, a metro y medio del monitor.' },
  { v: 'media', etiqueta: 'Media', para: 'Escritorio de dirección. Tablas largas.' },
  { v: 'tactil', etiqueta: 'Táctil', para: 'Móvil del papá. Objetivos de 44 px.' },
];

export default function GuiaDeEstilo() {
  const tema = useTheme();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const permisos = usePermisos();
  const { densidad, cambiar } = useDensidad();
  const [marcaPrueba, setMarcaPrueba] = React.useState('#ffe100');

  const columnas: GridColDef<(typeof ALUMNOS_DEMO)[number]>[] = [
    {
      field: 'nombre',
      headerName: 'Alumno',
      flex: 1,
      minWidth: 220,
      renderCell: (p) => (
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ height: '100%' }}>
          <Iniciales nombre={p.row.nombre} tamano={28} />
          <span>{p.row.nombre}</span>
        </Stack>
      ),
    },
    { field: 'nivel', headerName: 'Nivel', width: 140 },
    { field: 'grupo', headerName: 'Grupo', width: 90 },
    { field: 'hora', headerName: 'Entrada', width: 100 },
    {
      field: 'estado',
      headerName: 'Acceso',
      width: 160,
      renderCell: (p) => (
        <Box sx={{ display: 'flex', alignItems: 'center', height: '100%' }}>
          <EtiquetaAcceso estado={p.row.estado} />
        </Box>
      ),
    },
  ];

  const paleta = React.useMemo(() => {
    try {
      return paletaDeMarca(marcaPrueba);
    } catch {
      return null;
    }
  }, [marcaPrueba]);

  async function demoConfirmar(destructivo: boolean) {
    const r = await confirmar(
      destructivo
        ? {
            titulo: '¿Condonar este cargo?',
            descripcion:
              'Se cancelan $4,850.00 de la familia Ramírez Cortés. El cargo no se puede volver a emitir para este periodo.',
            advertencia: 'Queda registrado en la bitácora con tu usuario y la hora.',
            destructivo: true,
            exigeMotivo: true,
            minimoMotivo: 12,
            etiquetaMotivo: 'Motivo de la condonación',
            textoConfirmar: 'Condonar',
          }
        : {
            titulo: '¿Abrir la puerta principal?',
            descripcion: 'Se envía la apertura remota. Queda en la bitácora.',
            textoConfirmar: 'Abrir',
          },
    );
    if (!r.confirmado) {
      aviso.info('Cancelado. No se hizo nada.');
      return;
    }
    aviso.exito(r.motivo ? `Hecho. Motivo: «${r.motivo}»` : 'Hecho.');
  }

  return (
    <Pagina
      titulo="Guía de estilo"
      descripcion="Todos los primitivos del panel, sobre el tema real. Si algo se ve mal aquí, se ve mal en producción. Los agentes de pantalla copian de esta página."
      acciones={<Chip label={`Densidad: ${densidad}`} color="primary" variant="outlined" />}
    >
      {/* ══ DENSIDADES ══════════════════════════════════════════════════ */}
      <Seccion
        titulo="Las tres densidades"
        descripcion="No son tres gustos: son tres personas mirando tres pantallas. Cámbiala aquí y mira cómo responde el resto de la página."
      >
        <Card>
          <CardContent>
            <Stack spacing={2}>
              <ToggleButtonGroup
                value={densidad}
                exclusive
                onChange={(_, v) => v && cambiar(v as Densidad)}
                aria-label="Densidad de la interfaz"
              >
                {DENSIDADES.map((d) => (
                  <ToggleButton key={d.v} value={d.v}>
                    {d.etiqueta}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
              <Stack spacing={0.5}>
                {DENSIDADES.map((d) => (
                  <Typography
                    key={d.v}
                    variant="body2"
                    sx={{ color: d.v === densidad ? 'var(--ae-texto)' : 'var(--ae-texto-tenue)' }}
                  >
                    <strong>{d.etiqueta}</strong> — {d.para}
                  </Typography>
                ))}
              </Stack>
              <Divider />
              <Stack direction="row" spacing={1.5} alignItems="center" sx={{ flexWrap: 'wrap', gap: 1.5 }}>
                <Button variant="contained">Botón</Button>
                <Button variant="outlined">Secundario</Button>
                <TextField label="Campo" sx={{ maxWidth: 220 }} />
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                  altura mínima {tema.densidad === 'comoda' ? 56 : tema.densidad === 'tactil' ? 44 : 40} px
                </Typography>
              </Stack>
            </Stack>
          </CardContent>
        </Card>
      </Seccion>

      {/* ══ COLOR ═══════════════════════════════════════════════════════ */}
      <Seccion
        titulo="Color"
        descripcion="Tres capas: la marca del colegio (cambia), el semáforo de acceso (no cambia nunca) y los roles semánticos que las consumen."
      >
        <Card>
          <CardContent>
            <Stack spacing={3}>
              <Box>
                <Typography variant="h6" component="h3" gutterBottom>
                  Marca
                </Typography>
                <Rejilla>
                  <Muestra nombre="Primario" token="--ae-primario" nota="Relleno de botón" />
                  <Muestra nombre="Primario tinta" token="--ae-primario-texto" nota="Texto y bordes" />
                  <Muestra nombre="Primario fondo" token="--ae-primario-fondo" nota="Selección" />
                  <Muestra nombre="Secundario" token="--ae-secundario" />
                </Rejilla>
              </Box>

              <Box>
                <Typography variant="h6" component="h3" gutterBottom>
                  Semáforo de acceso
                </Typography>
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', mb: 1.5, maxWidth: '62ch' }}>
                  Vocabulario del negocio, no decoración. Aunque el colegio contrate su identidad
                  en rojo, «permitido» sigue siendo verde: si el operador de caseta deja de
                  confiar en el color, deja de mirar la pantalla. Usa <code>&lt;EtiquetaAcceso&gt;</code>,
                  nunca <code>&lt;Chip color=&quot;success&quot;&gt;</code>.
                </Typography>
                <Rejilla>
                  <Muestra nombre="Permitido" token="--ae-acceso-permitido" />
                  <Muestra nombre="Denegado" token="--ae-acceso-denegado" />
                  <Muestra nombre="Retardo" token="--ae-acceso-retardo" />
                  <Muestra nombre="Silencioso" token="--ae-acceso-silencioso" nota="El lector lleva horas mudo" />
                </Rejilla>
                <Stack direction="row" spacing={1} sx={{ mt: 2, flexWrap: 'wrap', gap: 1 }}>
                  <EtiquetaAcceso estado="permitido" />
                  <EtiquetaAcceso estado="retardo" texto="Retardo · 8:14" />
                  <EtiquetaAcceso estado="denegado" texto="Sin consentimiento" />
                  <EtiquetaAcceso estado="silencioso" />
                </Stack>
                <Box sx={{ mt: 2 }}>
                  <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                    Tamaño de caseta:
                  </Typography>
                  <Box sx={{ mt: 1 }}>
                    <EtiquetaAcceso estado="permitido" tamano="grande" texto="Puede pasar" />
                  </Box>
                </Box>
              </Box>

              <Box>
                <Typography variant="h6" component="h3" gutterBottom>
                  Superficies y texto
                </Typography>
                <Rejilla>
                  <Muestra nombre="Fondo de página" token="--ae-fondo" />
                  <Muestra nombre="Superficie" token="--ae-superficie" nota="Tarjetas" />
                  <Muestra nombre="Hundida" token="--ae-superficie-hundida" nota="Cabecera de tabla" />
                  <Muestra nombre="Borde" token="--ae-borde" />
                </Rejilla>
              </Box>

              <Box>
                <Typography variant="h6" component="h3" gutterBottom>
                  Estado
                </Typography>
                <Rejilla>
                  <Muestra nombre="Éxito" token="--ae-exito" />
                  <Muestra nombre="Aviso" token="--ae-aviso" />
                  <Muestra nombre="Peligro" token="--ae-peligro" />
                  <Muestra nombre="Info" token="--ae-info" />
                </Rejilla>
              </Box>
            </Stack>
          </CardContent>
        </Card>
      </Seccion>

      {/* ══ CONTRASTE ═══════════════════════════════════════════════════ */}
      <Seccion
        titulo="Contraste: qué pasa cuando el colegio elige amarillo"
        descripcion="Escribe el color institucional de un colegio y mira qué hace el sistema con él. La corrección es la misma función que usa el tema al arrancar."
      >
        <Card>
          <CardContent>
            <Stack spacing={2.5}>
              <Stack direction="row" spacing={2} alignItems="center" sx={{ flexWrap: 'wrap', gap: 2 }}>
                <TextField
                  label="Color de marca"
                  value={marcaPrueba}
                  onChange={(e) => setMarcaPrueba(e.target.value)}
                  sx={{ maxWidth: 180 }}
                  inputProps={{ 'aria-label': 'Color de marca en hexadecimal' }}
                />
                <Stack direction="row" spacing={1}>
                  {['#ffe100', '#0f5c9c', '#00e5ff', '#b91c1c', '#7c3aed'].map((c) => (
                    <Box
                      key={c}
                      component="button"
                      type="button"
                      onClick={() => setMarcaPrueba(c)}
                      aria-label={`Probar ${c}`}
                      sx={{
                        width: 36,
                        height: 36,
                        borderRadius: 'var(--ae-radio-sm)',
                        bgcolor: c,
                        border: '1px solid var(--ae-borde-fuerte)',
                        cursor: 'pointer',
                      }}
                    />
                  ))}
                </Stack>
              </Stack>

              {!paleta && <Alert severity="warning">Eso no es un color hexadecimal.</Alert>}

              {paleta && (
                <>
                  <Alert severity={paleta.ajustado ? 'info' : 'success'}>
                    {paleta.ajustado
                      ? `El color se conserva como relleno, pero como texto no se leía (${ratioContraste(paleta.relleno, FONDO_PAGINA_REFERENCIA).toFixed(2)}:1) y se ha oscurecido hasta ${paleta.tinta}. El colegio sigue reconociendo su color; la interfaz se lee.`
                      : 'Este color se lee tal cual: relleno y tinta pueden ser el mismo.'}
                  </Alert>

                  <Stack spacing={1.5}>
                    <ParContraste texto={paleta.relleno} fondo={FONDO_PAGINA_REFERENCIA} etiqueta="Marca cruda como texto" />
                    <ParContraste texto={paleta.tinta} fondo={FONDO_PAGINA_REFERENCIA} etiqueta="Marca corregida como texto" />
                    <ParContraste texto={paleta.contraste} fondo={paleta.relleno} etiqueta="Texto sobre el relleno" />
                  </Stack>

                  <Stack direction="row" spacing={1.5} sx={{ flexWrap: 'wrap', gap: 1.5 }}>
                    <Box
                      sx={{
                        px: 2.5,
                        py: 1.25,
                        borderRadius: 'var(--ae-radio-md)',
                        bgcolor: paleta.relleno,
                        color: paleta.contraste,
                        fontWeight: 700,
                      }}
                    >
                      Botón con esa marca
                    </Box>
                    <Box sx={{ px: 2.5, py: 1.25, color: paleta.tinta, fontWeight: 700 }}>
                      Enlace con esa marca
                    </Box>
                  </Stack>
                </>
              )}
            </Stack>
          </CardContent>
        </Card>
      </Seccion>

      {/* ══ TIPOGRAFÍA ══════════════════════════════════════════════════ */}
      <Seccion titulo="Tipografía" descripcion="Inter, subconjunto latino, servida desde el propio dominio.">
        <Card>
          <CardContent>
            <Stack spacing={1.5}>
              {/* `component="p"` en las tres: son MUESTRAS de escala, no
                  encabezados. Si se dejan como h1/h2 reales, esta página
                  acaba con dos h1 y el índice de encabezados miente. */}
              <Typography variant="h1" component="p">
                Título de nivel 1
              </Typography>
              <Typography variant="h2" component="p">
                Título de pantalla (h2, el que usa Pagina)
              </Typography>
              <Typography variant="h4" component="p">
                Título de sección
              </Typography>
              <Typography variant="body1">
                Texto corrido. Los papás leen esto en el móvil a las siete y media de la
                mañana, así que las frases van cortas y sin jerga.
              </Typography>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                Texto secundario, para explicar de cuándo son los datos o qué falta.
              </Typography>
              <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
                Etiqueta de columna
              </Typography>
              <Divider sx={{ my: 1 }} />
              <Box>
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                  Cifras tabulares (clase <code>ae-cifras</code>) — sin esto una columna de
                  importes no se puede comparar en diagonal y el reloj de la caseta baila:
                </Typography>
                <Stack sx={{ mt: 1 }}>
                  <Typography className="ae-cifras" variant="h5" component="p">$ 1,118.00</Typography>
                  <Typography className="ae-cifras" variant="h5" component="p">$ 4,850.50</Typography>
                  <Typography className="ae-cifras" variant="h5" component="p">$ 11,900.00</Typography>
                </Stack>
              </Box>
            </Stack>
          </CardContent>
        </Card>
      </Seccion>

      {/* ══ INDICADORES ═════════════════════════════════════════════════ */}
      <Seccion
        titulo="Indicadores"
        descripcion="Un número sin unidad, sin denominador y sin corte temporal no informa: decora. Por eso `ayuda` no es opcional en la práctica. Con `href`, la tarjeta entera lleva a la lista que explica el número."
      >
        <FilaKpis>
          <Kpi
            etiqueta="Alumnos"
            valor={412}
            ayuda="de 430 inscritos en el ciclo"
            icono={<PeopleIcon />}
            href="/alumnos"
            etiquetaEnlace="Ver el padrón"
          />
          <Kpi
            etiqueta="Entradas hoy"
            valor={387}
            ayuda="hasta las 08:30"
            tono="permitido"
            icono={<DoorIcon />}
          />
          <Kpi
            etiqueta="Retardos"
            valor={23}
            ayuda="entradas después de las 08:00"
            tono="retardo"
            detalle="La jornada la define el ciclo escolar activo. Un retardo no es una falta: cuenta como asistencia."
          />
          <Kpi
            etiqueta="Cargos pendientes"
            valor={38}
            ayuda="de 412 emitidos este mes"
            tono="aviso"
            icono={<PaymentsIcon />}
          />
        </FilaKpis>
      </Seccion>

      {/* ══ TABLA ═══════════════════════════════════════════════════════ */}
      <Seccion
        titulo="Tabla"
        descripcion="Catorce de dieciséis pantallas apilaban tarjetas en su lugar. Con cuatrocientos alumnos eso es una lista infinita que no se puede ordenar ni comparar. En móvil se desplaza dentro de su tarjeta, no tuerce la página. Con `buscar` lleva buscador rápido y con `exportar` un botón de CSV que Excel abre con acentos."
      >
        <Tabla
          filas={ALUMNOS_DEMO}
          columnas={columnas}
          etiqueta="Alumnos de ejemplo"
          porPagina={10}
          buscar="Buscar alumno o grupo…"
          exportar="alumnos-ejemplo"
          vacio={{ titulo: 'Sin alumnos', descripcion: 'Todavía no se ha dado de alta a nadie.' }}
        />
      </Seccion>

      {/* ══ ESTADOS ═════════════════════════════════════════════════════ */}
      <Seccion
        titulo="Los tres estados que toda pantalla necesita"
        descripcion="Cargando, vacío y error son cosas distintas y se ven distintas. Once de dieciséis pantallas no distinguían la primera de la segunda: la página salía vacía y el usuario concluía, razonablemente, que no había datos."
      >
        <Stack spacing={2}>
          <Box>
            <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
              Cargando
            </Typography>
            <Stack spacing={2} sx={{ mt: 1 }}>
              <FilaKpis>
                <KpisEsqueleto n={4} />
              </FilaKpis>
              <FilasEsqueleto n={4} />
              <Cargando />
            </Stack>
          </Box>

          <Box>
            <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
              Vacío
            </Typography>
            <Box sx={{ mt: 1 }}>
              <EstadoVacio
                titulo="Sin sitios sincronizados"
                descripcion="El inventario de puertas se copia desde Hik-Connect. Hasta que se espeje, no hay nada que abrir."
                accion={<Button variant="contained">Espejar inventario</Button>}
              />
            </Box>
          </Box>

          <Box>
            <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
              Error — las cuatro formas que de verdad devuelve esta API
            </Typography>
            <Stack spacing={2} sx={{ mt: 1 }}>
              <EstadoError
                error={new ErrorApi(403, 'Tu rol (DOCENTE) no puede hacer esto. Se requiere: ADMIN, DIRECTOR')}
              />
              <EstadoError
                error={{
                  statusCode: 403,
                  error: 'consentimiento_requerido',
                  motivo: 'SIN_CONSENTIMIENTO',
                  message: 'No se enrola el rostro del menor: SIN_CONSENTIMIENTO',
                }}
              />
              <EstadoError
                error={new ErrorApi(503, 'Sin HCT_APP_KEY / HCT_SECRET_KEY')}
                onReintentar={() => aviso.info('No aparece botón de reintentar: reintentar no arregla un .env.')}
              />
              <EstadoError
                error={{ statusCode: 502, error: 'Gateway timeout', errorCode: 'EVZ0012', subsistema: 'hccgw' }}
                onReintentar={() => aviso.info('Reintentando…')}
              />
            </Stack>
          </Box>
        </Stack>
      </Seccion>

      {/* ══ AVISOS Y CONFIRMACIÓN ═══════════════════════════════════════ */}
      <Seccion
        titulo="Avisos y confirmación"
        descripcion="Un solo mecanismo cada uno. Antes convivían Snackbar en tres pantallas, Alert en línea en trece y un window.prompt en cobranza."
      >
        <Card>
          <CardContent>
            <Stack spacing={2}>
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                <Button variant="outlined" onClick={() => aviso.exito('Se envió la apertura de Puerta principal')}>
                  Aviso de éxito
                </Button>
                <Button variant="outlined" onClick={() => aviso.aviso('El lector de la puerta trasera lleva 4 horas sin reportar')}>
                  Aviso
                </Button>
                <Button
                  variant="outlined"
                  onClick={() => aviso.desdeError(new ErrorApi(502, 'Hik-Connect no respondió'))}
                >
                  Desde un error
                </Button>
              </Stack>
              <Divider />
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                <Button variant="contained" onClick={() => demoConfirmar(false)}>
                  Confirmar sencillo
                </Button>
                <Button
                  variant="contained"
                  color="error"
                  startIcon={<DeleteIcon />}
                  onClick={() => demoConfirmar(true)}
                >
                  Destructivo con motivo obligatorio
                </Button>
              </Stack>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                El motivo se valida antes de dejar confirmar. Con <code>window.prompt</code> se
                podía aceptar con el motivo vacío, y así quedaba en la bitácora la condonación
                de un cargo.
              </Typography>
            </Stack>
          </CardContent>
        </Card>
      </Seccion>

      {/* ══ IDENTIDAD ═══════════════════════════════════════════════════ */}
      <Seccion
        titulo="Personas"
        descripcion="Iniciales sobre un color derivado del nombre. Estable entre visitas y siempre legible."
      >
        <Card>
          <CardContent>
            <Stack spacing={2}>
              <Stack direction="row" spacing={2} sx={{ flexWrap: 'wrap', gap: 2 }}>
                {ALUMNOS_DEMO.map((a) => (
                  <Stack key={a.id} spacing={0.5} alignItems="center" sx={{ width: 120 }}>
                    <Iniciales nombre={a.nombre} tamano={56} />
                    <Typography variant="caption" align="center" sx={{ color: 'var(--ae-texto-suave)' }}>
                      {a.nombre}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
              <Alert severity="info">
                <strong>Nunca hay fotos aquí.</strong> La plataforma no guarda fotografías de
                menores: la plantilla facial vive en Hik-Connect y en la base solo queda el
                identificador y la fecha de enrolamiento. El componente no tiene por dónde
                recibir una imagen, y es a propósito.
              </Alert>
            </Stack>
          </CardContent>
        </Card>
      </Seccion>

      {/* ══ PERMISOS ════════════════════════════════════════════════════ */}
      <Seccion
        titulo="Permisos"
        descripcion="La matriz completa vive en components/ui/permisos.ts y es un espejo de los @Roles de la API. Estas son TUS capacidades ahora mismo."
      >
        <Card>
          <CardContent>
            <Stack spacing={2}>
              <Typography variant="body2">
                Sesión actual: <strong>{permisos.rol ?? 'sin rol'}</strong>
              </Typography>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                {(Object.entries(permisos) as Array<[string, unknown]>)
                  .filter(([k, v]) => typeof v === 'boolean' && k.startsWith('puede'))
                  .map(([k, v]) => (
                    <Chip
                      key={k}
                      size="small"
                      label={k}
                      color={v ? 'success' : 'default'}
                      variant={v ? 'filled' : 'outlined'}
                      sx={{ opacity: v ? 1 : 0.55 }}
                    />
                  ))}
              </Box>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                Úsalas por nombre —<code>p.puedeCobrar</code>— y no comparando strings de rol
                en el JSX. Recuerda que esto solo evita ofrecer botones que van a rebotar: la
                autoridad sigue siendo el guard del servidor.
              </Typography>
            </Stack>
          </CardContent>
        </Card>
      </Seccion>

      {/* ══ NORMALIZADOR ════════════════════════════════════════════════ */}
      <Seccion
        titulo="Cómo se leen los errores de esta API"
        descripcion="normalizarError() en lib/api.ts. Nunca enseñes e.message a pelo."
      >
        <Card>
          <CardContent>
            <Stack spacing={1.5}>
              {(
                [
                  [new ErrorApi(401, 'no autenticado'), 'Sesión caducada'],
                  [new ErrorApi(403, 'Tu rol (RECEPCION) no puede hacer esto. Se requiere: ADMIN, DIRECTOR'), '403 de rol'],
                  [new ErrorApi(503, 'Sin credenciales'), '503: falta configurar lo nuestro'],
                  [{ statusCode: 502, error: 'timeout', errorCode: 'EVZ0012', subsistema: 'hccgw' }, '502: falló el proveedor'],
                ] as Array<[unknown, string]>
              ).map(([e, etiqueta], i) => {
                const n = normalizarError(e);
                return (
                  <Box key={i} sx={{ p: 1.5, borderRadius: 'var(--ae-radio-md)', bgcolor: 'var(--ae-superficie-hundida)' }}>
                    <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                      {etiqueta} → causa <code>{n.causa}</code>
                      {n.reintentable ? ' · reintentable' : ' · no reintentable'}
                      {n.rolesPermitidos?.length ? ` · roles: ${n.rolesPermitidos.join(', ')}` : ''}
                    </Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {n.titulo}
                    </Typography>
                    <Typography variant="body2">{n.mensaje}</Typography>
                    {n.accion && (
                      <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                        {n.accion}
                      </Typography>
                    )}
                  </Box>
                );
              })}
            </Stack>
          </CardContent>
        </Card>
      </Seccion>

      {/* ══ NAVEGACIÓN ══════════════════════════════════════════════════ */}
      <Seccion
        titulo="Navegación y atajos"
        descripcion="Un destino nuevo es una línea en components/destinos.tsx: el menú lateral, la barra del móvil y la paleta de comandos lo toman de ahí, filtrado por permisos. Su espejo para la app móvil vive en packages/dominio/src/acceso.ts."
      >
        <Card>
          <CardContent>
            <Stack component="dl" spacing={1.5} sx={{ m: 0 }}>
              {[
                ['Ctrl K · ⌘ K · /', 'Abre la paleta de comandos: busca pantallas por nombre o sinónimo («faltas», «pagos») y acciones como cambiar el tamaño de la interfaz.'],
                ['↑ ↓ · Inicio · Fin', 'Se mueve por los resultados de la paleta. ↵ abre, Esc cierra.'],
                ['Tab al cargar', 'El primer foco es «Saltar al contenido», para no recorrer el menú en cada pantalla.'],
              ].map(([tecla, que]) => (
                <Stack key={tecla} direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 0.5, sm: 2 }}>
                  <Typography
                    component="dt"
                    variant="body2"
                    sx={{ fontFamily: 'var(--ae-fuente-mono)', fontWeight: 600, minWidth: 180 }}
                  >
                    {tecla}
                  </Typography>
                  <Typography component="dd" variant="body2" sx={{ m: 0, color: 'var(--ae-texto-suave)' }}>
                    {que}
                  </Typography>
                </Stack>
              ))}
            </Stack>
          </CardContent>
        </Card>
      </Seccion>

      {/* ══ REGLAS ══════════════════════════════════════════════════════ */}
      <Seccion titulo="Las siete reglas de una pantalla nueva">
        <Card>
          <CardContent>
            <Stack component="ol" spacing={1.5} sx={{ pl: 3, m: 0 }}>
              {[
                'Empieza con <Pagina titulo descripcion acciones>. El h1 sale de ahí.',
                'Distingue cargando, vacío y error. Son tres estados, no uno.',
                'Errores con <EstadoError>, nunca e.message a pelo ni un Alert propio.',
                'Confirmaciones con useConfirmar(). Si mueve dinero o borra, exige motivo.',
                'Permisos con usePermisos(), por capacidad, no comparando strings de rol.',
                'Listas homogéneas de más de diez filas van en <Tabla>, no en tarjetas apiladas.',
                'Cero hexes. Si escribes «#», el token que buscas ya existe en --ae-*.',
              ].map((r) => (
                <Typography key={r} component="li" variant="body2">
                  {r}
                </Typography>
              ))}
            </Stack>
          </CardContent>
        </Card>
      </Seccion>
    </Pagina>
  );
}
