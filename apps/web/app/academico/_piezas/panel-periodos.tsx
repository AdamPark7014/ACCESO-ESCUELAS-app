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
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import BalanceIcon from '@mui/icons-material/BalanceOutlined';
import EditIcon from '@mui/icons-material/Edit';
import LockIcon from '@mui/icons-material/LockOutlined';
import LockOpenIcon from '@mui/icons-material/LockOpenOutlined';

import { Seccion, Tabla, useAviso, useConfirmar, type GridColDef } from '../../../components/ui';
import { fechaCorta, fechaEscolarDeHoy, limiteDelDiaEscolar } from '../../../lib/reloj';
import {
  MINIMO_MOTIVO_REABRIR,
  periodosDelCiclo,
  type PeriodoDelCiclo,
  type PeriodosDelCiclo,
  type VistaPreviaDePeriodos,
} from '../../../lib/api';

import { CifraDePrevia, Migrador } from './migrador';
import { explicarLaSuma, pesoLegible, pesosCuadran, repartoEquitativo, sumaDePesos } from './pesos';

/* ══════════════════════════════════════════════════════════════════════════
   LOS PERIODOS Y SUS PESOS

   Un periodo es el trimestre contra el que se captura. Su NOMBRE es la clave
   que se guarda dentro de cada calificación —no una etiqueta— y su PESO decide
   cuánto vale en la calificación final del ciclo.

   ── Las dos consecuencias que esta pantalla tiene que decir en voz alta ──

   1. **Un peso mal puesto cambia la calificación final de todo el colegio**, y
      no rompe nada visible: la boleta sale, con otro número. Por eso la suma
      se enseña SIEMPRE, mientras se teclea, y no solo después de guardar.

   2. **Cerrar un periodo bloquea la captura.** El maestro que todavía no había
      metido Química de 4.ºB deja de poder hacerlo, y para arreglarlo hace
      falta dirección. No es un clic suelto: es una decisión con fecha.

   Reabrir sí exige motivo, y no lo inventa esta pantalla: lo exige
   `ReabrirPeriodoDto` con diez caracteres mínimos. Cerrar no lo exige el
   servidor, y aquí sí se pide, por lo mismo que cobranza pide el de una
   condonación: la bitácora ya sabe quién y cuándo, y sin el porqué no sirve
   para auditar nada.
   ══════════════════════════════════════════════════════════════════════════ */

const VACIO_PERIODOS = {
  titulo: 'Este ciclo no tiene periodos',
  descripcion:
    'Sin periodos no hay clave contra la que capturar: ningún maestro puede guardar una calificación. Da de alta los trimestres o deriva los que ya viven en las boletas antiguas.',
} as const;

/** Un instante ISO a la fecha del colegio, para meterla en un `<input type="date">`. */
const aCampoFecha = (iso: string) => fechaEscolarDeHoy(new Date(iso));

export function PanelPeriodos({
  tenantId,
  cicloId,
  ciclos,
  periodos,
  cargando,
  puedeGestionar,
  onElegirCiclo,
  onCambio,
}: {
  tenantId: string;
  cicloId: string | null;
  ciclos: Array<{ id: string; nombre: string; vigente: boolean }>;
  periodos: PeriodosDelCiclo | null;
  cargando: boolean;
  puedeGestionar: boolean;
  onElegirCiclo: (cicloId: string) => void;
  onCambio: () => void | Promise<void>;
}) {
  const aviso = useAviso();
  const confirmar = useConfirmar();

  const [alta, setAlta] = React.useState(false);
  const [editando, setEditando] = React.useState<PeriodoDelCiclo | null>(null);
  const [guardando, setGuardando] = React.useState(false);
  const [pesoEquitativoAlMigrar, setPesoEquitativoAlMigrar] = React.useState(false);

  const lista = React.useMemo(() => periodos?.periodos ?? [], [periodos]);

  /* ── Alta y edición ─────────────────────────────────────────────────── */

  async function crear(datos: {
    nombre: string;
    orden: number;
    inicia: string;
    termina: string;
    peso: number;
  }) {
    if (!cicloId) return;
    setGuardando(true);
    try {
      const r = await periodosDelCiclo.crear(tenantId, cicloId, datos);
      // El servidor ya redacta el aviso de ponderación con las cifras reales.
      // Repetirlo aquí a mano sería tener dos frases que se pueden desincronizar.
      if (r.aviso) aviso.info(r.aviso);
      else aviso.exito(`«${r.periodo.nombre}» dado de alta.`);
      setAlta(false);
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  async function editar(
    p: PeriodoDelCiclo,
    cambios: { nombre?: string; orden?: number; inicia?: string; termina?: string; peso?: number },
  ) {
    setGuardando(true);
    try {
      const r = await periodosDelCiclo.actualizar(tenantId, p.id, cambios);
      if (r.aviso) aviso.info(r.aviso);
      else aviso.exito(`«${r.periodo.nombre}» actualizado.`);
      setEditando(null);
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  /* ── Cerrar y reabrir ───────────────────────────────────────────────── */

  async function cerrar(p: PeriodoDelCiclo) {
    const r = await confirmar({
      titulo: `¿Cerrar «${p.nombre}»?`,
      descripcion: (
        <>
          A partir de ahora <strong>ningún maestro podrá capturar ni corregir</strong> una
          calificación de este periodo. Lo capturado se conserva y las boletas ya publicadas no se
          tocan; lo que se apaga es la captura.
        </>
      ),
      advertencia:
        'Si alguien va a medias, se queda a medias. Reabrirlo después es posible, pero solo lo puede hacer dirección y queda con motivo en la bitácora.',
      exigeMotivo: true,
      etiquetaMotivo: 'Por qué se cierra',
      textoConfirmar: 'Cerrar el periodo',
      destructivo: true,
    });
    if (!r.confirmado) return;

    setGuardando(true);
    try {
      await periodosDelCiclo.cerrar(tenantId, p.id, r.motivo);
      aviso.exito(`«${p.nombre}» queda cerrado. La captura de ese periodo está bloqueada.`);
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  async function reabrir(p: PeriodoDelCiclo) {
    const r = await confirmar({
      titulo: `¿Reabrir «${p.nombre}»?`,
      descripcion: (
        <>
          Se vuelve a aceptar la captura de calificaciones de este periodo.
          {p.boletas > 0 && (
            <>
              {' '}
              Tiene <strong>{p.boletas} boletas</strong> emitidas: si alguien recaptura, habrá que
              volver a publicarlas para que las familias vean el número nuevo.
            </>
          )}
        </>
      ),
      advertencia:
        'El motivo queda en la bitácora junto a tu usuario. Escríbelo para que dentro de un año se entienda por qué se reabrió.',
      exigeMotivo: true,
      minimoMotivo: MINIMO_MOTIVO_REABRIR,
      etiquetaMotivo: 'Por qué se reabre',
      textoConfirmar: 'Reabrir',
    });
    if (!r.confirmado) return;

    setGuardando(true);
    try {
      const res = await periodosDelCiclo.reabrir(tenantId, p.id, r.motivo);
      aviso.exito(res.aviso ?? `«${p.nombre}» vuelve a aceptar calificaciones.`);
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  /* ── Columnas ───────────────────────────────────────────────────────── */

  const columnas = React.useMemo<GridColDef<PeriodoDelCiclo>[]>(
    () => [
      {
        field: 'orden',
        headerName: '#',
        width: 60,
        align: 'right',
        headerAlign: 'right',
      },
      {
        field: 'nombre',
        headerName: 'Periodo',
        flex: 1,
        minWidth: 160,
        renderCell: (p) => (
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" noWrap title={p.row.nombre}>
              {p.row.nombre}
            </Typography>
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
              {fechaCorta(p.row.inicia)} — {fechaCorta(p.row.termina)}
            </Typography>
          </Box>
        ),
      },
      {
        field: 'peso',
        headerName: 'Vale',
        width: 100,
        align: 'right',
        headerAlign: 'right',
        renderCell: (p) => (
          <Typography
            variant="body2"
            className="ae-cifras"
            sx={{ color: p.row.peso === 0 ? 'var(--ae-aviso)' : undefined }}
          >
            {pesoLegible(p.row.peso)}
          </Typography>
        ),
      },
      {
        field: 'boletas',
        headerName: 'Boletas',
        width: 90,
        align: 'right',
        headerAlign: 'right',
      },
      {
        field: 'cerradoEn',
        headerName: 'Captura',
        width: 150,
        valueGetter: (_, row) => (row.cerradoEn ? 'Cerrada' : 'Abierta'),
        renderCell: (p) =>
          p.row.cerradoEn ? (
            <Tooltip title={`Cerrado el ${fechaCorta(p.row.cerradoEn)}`}>
              <Chip size="small" variant="outlined" icon={<LockIcon />} label="Cerrada" />
            </Tooltip>
          ) : (
            <Chip size="small" color="success" variant="outlined" label="Abierta" />
          ),
      },
      {
        field: 'acciones',
        headerName: 'Gestionar',
        width: 190,
        sortable: false,
        align: 'right',
        headerAlign: 'right',
        renderCell: (p) =>
          puedeGestionar ? (
            <Stack direction="row" spacing={0.5} alignItems="center">
              <Tooltip title="Cambiar nombre, fechas, orden o peso">
                <span>
                  <Button
                    size="small"
                    startIcon={<EditIcon fontSize="small" />}
                    disabled={guardando}
                    onClick={() => setEditando(p.row)}
                  >
                    Editar
                  </Button>
                </span>
              </Tooltip>
              {p.row.cerradoEn ? (
                <Tooltip title="Volver a aceptar calificaciones. Exige motivo.">
                  <span>
                    <Button
                      size="small"
                      startIcon={<LockOpenIcon fontSize="small" />}
                      disabled={guardando}
                      onClick={() => void reabrir(p.row)}
                    >
                      Reabrir
                    </Button>
                  </span>
                </Tooltip>
              ) : (
                <Tooltip title="Deja de aceptar calificaciones de este periodo">
                  <span>
                    <Button
                      size="small"
                      color="error"
                      startIcon={<LockIcon fontSize="small" />}
                      disabled={guardando}
                      onClick={() => void cerrar(p.row)}
                    >
                      Cerrar
                    </Button>
                  </span>
                </Tooltip>
              )}
            </Stack>
          ) : null,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [puedeGestionar, guardando],
  );

  const ordenSugerido = React.useMemo(
    () => lista.reduce((mayor, p) => Math.max(mayor, p.orden), 0) + 1,
    [lista],
  );

  return (
    <Stack spacing={3}>
      {ciclos.length > 1 && (
        <TextField
          select
          size="small"
          label="Ciclo escolar"
          value={cicloId ?? ''}
          onChange={(e) => onElegirCiclo(e.target.value)}
          sx={{ maxWidth: { sm: 320 } }}
          helperText="Los periodos y sus pesos son de un ciclo concreto."
        >
          {ciclos.map((c) => (
            <MenuItem key={c.id} value={c.id}>
              {c.nombre}
              {c.vigente ? ' · vigente' : ''}
            </MenuItem>
          ))}
        </TextField>
      )}

      {cicloId === null ? (
        <Alert severity="warning">
          <AlertTitle>Este colegio todavía no tiene ciclo escolar</AlertTitle>
          Un periodo cuelga de un ciclo, así que hasta que exista uno no hay dónde crearlos. No hay
          ninguna pantalla que dé de alta ciclos: hoy se crean con el sembrado del plantel.
        </Alert>
      ) : (
        <>
          <Seccion
            titulo="Periodos del ciclo"
            descripcion="El nombre de cada uno es la clave con la que se captura. Cambiarlo cuando ya hay calificaciones dejaría esas filas huérfanas, y el servidor no lo permite."
            acciones={
              puedeGestionar ? (
                <Button variant="contained" startIcon={<AddIcon />} onClick={() => setAlta(true)}>
                  Nuevo periodo
                </Button>
              ) : undefined
            }
          >
            <Tabla
              filas={lista}
              columnas={columnas}
              cargando={cargando}
              etiqueta="Periodos de evaluación del ciclo"
              porPagina={25}
              vacio={VACIO_PERIODOS}
            />
          </Seccion>

          <EditorDePesos
            tenantId={tenantId}
            cicloId={cicloId}
            periodos={lista}
            servidor={periodos?.ponderacion ?? null}
            puedeGestionar={puedeGestionar}
            onCambio={onCambio}
          />

          {puedeGestionar && (
            <Seccion titulo="Traer los periodos que ya viven en las boletas">
              <Migrador<VistaPreviaDePeriodos>
                titulo="Crear los periodos desde las boletas antiguas"
                queHace="Las boletas y las calificaciones ya guardan una cadena de periodo («2026-T1»). Esto crea un periodo por cada cadena distinta, con ese mismo nombre, y engancha las boletas. El emparejado es exacto: no hay adivinanza."
                reversible="La cadena original de cada boleta no se toca; lo único que se escribe es a qué periodo apunta. Deshacer las desengancha y borra los periodos que queden vacíos, salvo los que alguien haya cerrado a mano."
                cargarPrevia={() => periodosDelCiclo.vistaPreviaMigracion(tenantId, cicloId)}
                opciones={
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        checked={pesoEquitativoAlMigrar}
                        onChange={(e) => setPesoEquitativoAlMigrar(e.target.checked)}
                      />
                    }
                    label={
                      <Typography variant="body2">
                        Repartir el peso a partes iguales entre los periodos que salgan
                        {pesoEquitativoAlMigrar ? '' : ' (si no, nacen valiendo 0)'}
                      </Typography>
                    }
                  />
                }
                pintarPrevia={(p) => (
                  <Stack spacing={0.5} sx={{ mt: 1 }}>
                    <CifraDePrevia etiqueta="Periodos que saldrían" valor={p.periodos.length} />
                    <CifraDePrevia
                      etiqueta="Ya existen (no se duplican)"
                      valor={p.periodos.filter((x) => x.yaExiste).length}
                    />
                    <CifraDePrevia
                      etiqueta="Boletas que quedarían sin periodo"
                      valor={p.boletasQueQuedaranSinPeriodo}
                    />
                    <Box sx={{ pt: 1 }}>
                      {p.periodos.map((x) => (
                        <Typography
                          key={x.nombre}
                          variant="caption"
                          sx={{ display: 'block', color: 'var(--ae-texto-suave)' }}
                        >
                          {x.orden}. <strong>{x.nombre}</strong> · {fechaCorta(x.inicia)} —{' '}
                          {fechaCorta(x.termina)} · {x.boletasQueEmpareja} boletas ·{' '}
                          {x.calificacionesQueCubre} calificaciones
                          {x.yaExiste ? ' · ya existe' : ''}
                        </Typography>
                      ))}
                    </Box>
                    <Alert severity="warning" sx={{ mt: 1 }}>
                      Las fechas salen de partir el ciclo en tramos iguales. Es una suposición: el
                      colegio debería corregirlas después una a una.
                    </Alert>
                  </Stack>
                )}
                confirmacionAplicar={(p) => ({
                  titulo: '¿Crear estos periodos?',
                  descripcion: (
                    <>
                      Se crearán <strong>{p.periodos.filter((x) => !x.yaExiste).length} periodos</strong>{' '}
                      y se engancharán las boletas del ciclo.{' '}
                      {pesoEquitativoAlMigrar
                        ? 'Cada uno nacerá valiendo lo mismo que los demás.'
                        : 'Cada uno nacerá valiendo 0: nadie ha dicho todavía cuánto vale cada trimestre.'}
                    </>
                  ),
                  textoConfirmar: 'Crear los periodos',
                })}
                aplicar={async () => {
                  const r = await periodosDelCiclo.migrar(
                    tenantId,
                    cicloId,
                    pesoEquitativoAlMigrar,
                  );
                  return `${r.periodosCreados} periodos creados y ${r.boletasEnlazadas} boletas enganchadas. Quedan ${r.boletasSinPeriodo} boletas sin periodo.`;
                }}
                confirmacionDeshacer={{
                  titulo: '¿Deshacer la migración de periodos?',
                  descripcion:
                    'Se desenganchan las boletas del ciclo y se borran los periodos que queden sin ninguna. Los que alguien cerró a mano se conservan: eso es trabajo humano, no residuo del migrador.',
                  advertencia:
                    'Las calificaciones no se tocan: siguen guardando su cadena de periodo, que es de donde salieron.',
                  destructivo: true,
                  textoConfirmar: 'Deshacer',
                }}
                deshacer={async () => {
                  const r = await periodosDelCiclo.deshacerMigracion(tenantId, cicloId);
                  return `Se desengancharon ${r.boletasDesenlazadas} boletas y se borraron ${r.periodosBorrados} periodos. Se conservaron ${r.periodosConservados}.`;
                }}
                onCambio={onCambio}
              />
            </Seccion>
          )}
        </>
      )}

      <DialogoPeriodo
        abierto={alta}
        ordenSugerido={ordenSugerido}
        guardando={guardando}
        onCerrar={() => setAlta(false)}
        onGuardar={(d) => void crear(d)}
      />
      <DialogoPeriodo
        abierto={editando !== null}
        periodo={editando}
        ordenSugerido={editando?.orden ?? ordenSugerido}
        guardando={guardando}
        onCerrar={() => setEditando(null)}
        onGuardar={(d) => editando && void editar(editando, d)}
      />
    </Stack>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   CUÁNTO VALE CADA PERIODO

   La suma va SIEMPRE a la vista, mientras se teclea. Enseñarla solo después de
   guardar es no enseñarla: el error se descubriría cuando ya está escrito, y
   lo que está escrito es lo que decide la calificación final de doscientos
   alumnos.
   ══════════════════════════════════════════════════════════════════════════ */

function EditorDePesos({
  tenantId,
  cicloId,
  periodos,
  servidor,
  puedeGestionar,
  onCambio,
}: {
  tenantId: string;
  cicloId: string;
  periodos: PeriodoDelCiclo[];
  servidor: PeriodosDelCiclo['ponderacion'] | null;
  puedeGestionar: boolean;
  onCambio: () => void | Promise<void>;
}) {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [borrador, setBorrador] = React.useState<Record<string, string>>({});
  const [guardando, setGuardando] = React.useState(false);

  // El borrador se rehace cuando cambia lo que hay en el servidor: lo que se
  // enseña tiene que ser lo que está guardado, no lo que se tecleó hace un rato
  // en otra pestaña.
  const clave = periodos.map((p) => `${p.id}:${p.peso}`).join('|');
  React.useEffect(() => {
    setBorrador(Object.fromEntries(periodos.map((p) => [p.id, String(p.peso)])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);

  const valores = periodos.map((p) => {
    const crudo = borrador[p.id];
    const n = crudo === undefined ? p.peso : Number(crudo.replace(',', '.'));
    return Number.isFinite(n) ? n : Number.NaN;
  });

  const hayIlegible = valores.some((v) => Number.isNaN(v));
  const limpios = valores.filter((v) => !Number.isNaN(v));
  const cambiados = periodos.filter((p, i) => !Number.isNaN(valores[i] as number) && valores[i] !== p.peso);
  const suma = sumaDePesos(limpios);
  const cuadra = !hayIlegible && pesosCuadran(limpios);

  async function guardar() {
    setGuardando(true);
    try {
      for (const p of cambiados) {
        const i = periodos.indexOf(p);
        await periodosDelCiclo.actualizar(tenantId, p.id, { peso: valores[i] as number });
      }
      aviso.exito(
        cuadra
          ? 'Pesos guardados. La calificación final del ciclo ya se puede calcular.'
          : `Pesos guardados. Siguen sumando ${pesoLegible(suma)}, así que la calificación final del ciclo todavía no se calcula.`,
      );
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  async function normalizar() {
    const reparto = repartoEquitativo(periodos.length);
    const r = await confirmar({
      titulo: '¿Repartir el peso a partes iguales?',
      descripcion: (
        <>
          Cada periodo pasará a valer lo mismo y la suma quedará en el 100 % exacto:
          <Box component="ul" sx={{ mt: 1, mb: 0, pl: 3 }}>
            {periodos.map((p, i) => (
              <li key={p.id}>
                <strong>{p.nombre}</strong>: {pesoLegible(p.peso)} → {pesoLegible(reparto[i] ?? 0)}
              </li>
            ))}
          </Box>
        </>
      ),
      advertencia:
        'Esto cambia la calificación final del ciclo de todos los alumnos. Si algún trimestre vale más que otro en el reglamento del colegio, escríbelo a mano en vez de repartir.',
      textoConfirmar: 'Repartir por igual',
    });
    if (!r.confirmado) return;

    setGuardando(true);
    try {
      const res = await periodosDelCiclo.normalizarPesos(tenantId, cicloId);
      aviso.exito(
        `Repartido: los ${res.periodos.length} periodos suman ${pesoLegible(res.ponderacion.suma)}.`,
      );
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  if (periodos.length === 0) return null;

  return (
    <Seccion
      titulo="Cuánto vale cada periodo"
      descripcion="El peso decide cuánto pesa el trimestre en la calificación final del ciclo. Mientras no sumen el 100 %, esa calificación no se calcula."
    >
      <Card>
        <CardContent>
          <Stack spacing={2}>
            {periodos.map((p, i) => (
              <Stack
                key={p.id}
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1.5}
                alignItems={{ sm: 'center' }}
              >
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                    {p.nombre}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                    {fechaCorta(p.inicia)} — {fechaCorta(p.termina)}
                  </Typography>
                </Box>
                <TextField
                  size="small"
                  label="Peso"
                  value={borrador[p.id] ?? String(p.peso)}
                  onChange={(e) => setBorrador((b) => ({ ...b, [p.id]: e.target.value }))}
                  disabled={!puedeGestionar || guardando}
                  error={Number.isNaN(valores[i])}
                  helperText={
                    Number.isNaN(valores[i])
                      ? 'No es un número'
                      : `Vale ${pesoLegible(valores[i] as number)} del ciclo`
                  }
                  inputProps={{ inputMode: 'decimal', 'aria-label': `Peso de ${p.nombre}` }}
                  sx={{ width: { xs: '100%', sm: 200 } }}
                />
              </Stack>
            ))}

            <Alert severity={cuadra ? 'success' : 'warning'} icon={<BalanceIcon />}>
              <AlertTitle>
                Suman {hayIlegible ? '—' : pesoLegible(suma)} de 100 %
              </AlertTitle>
              {hayIlegible
                ? 'Hay un peso que no es un número. Corrígelo antes de guardar.'
                : explicarLaSuma(limpios)}
              {servidor && servidor.invalidos.length > 0 && (
                <Box sx={{ mt: 1 }}>
                  Guardados fuera de rango:{' '}
                  {servidor.invalidos.map((x) => `${x.nombre} (${x.peso})`).join(', ')}. Eso no es
                  redondeo: es un dato mal capturado.
                </Box>
              )}
            </Alert>

            {puedeGestionar && (
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                <Button
                  variant="contained"
                  disabled={cambiados.length === 0 || hayIlegible || guardando}
                  onClick={() => void guardar()}
                >
                  {guardando
                    ? 'Guardando…'
                    : cambiados.length === 0
                      ? 'Sin cambios que guardar'
                      : `Guardar ${cambiados.length === 1 ? 'el peso cambiado' : `los ${cambiados.length} pesos cambiados`}`}
                </Button>
                <Tooltip title="Reparte el 100 % a partes iguales. El sobrante del redondeo va al último periodo.">
                  <span>
                    <Button
                      variant="outlined"
                      startIcon={<BalanceIcon />}
                      disabled={guardando}
                      onClick={() => void normalizar()}
                    >
                      Repartir por igual
                    </Button>
                  </span>
                </Tooltip>
              </Stack>
            )}
          </Stack>
        </CardContent>
      </Card>
    </Seccion>
  );
}

/* ── Alta y edición de un periodo ────────────────────────────────────────── */

function DialogoPeriodo({
  abierto,
  periodo,
  ordenSugerido,
  guardando,
  onCerrar,
  onGuardar,
}: {
  abierto: boolean;
  periodo?: PeriodoDelCiclo | null;
  ordenSugerido: number;
  guardando: boolean;
  onCerrar: () => void;
  onGuardar: (datos: {
    nombre: string;
    orden: number;
    inicia: string;
    termina: string;
    peso: number;
  }) => void;
}) {
  const [nombre, setNombre] = React.useState('');
  const [orden, setOrden] = React.useState('1');
  const [inicia, setInicia] = React.useState('');
  const [termina, setTermina] = React.useState('');
  const [peso, setPeso] = React.useState('0');

  React.useEffect(() => {
    if (!abierto) return;
    setNombre(periodo?.nombre ?? '');
    setOrden(String(periodo?.orden ?? ordenSugerido));
    setInicia(periodo ? aCampoFecha(periodo.inicia) : '');
    setTermina(periodo ? aCampoFecha(periodo.termina) : '');
    setPeso(String(periodo?.peso ?? 0));
  }, [abierto, periodo, ordenSugerido]);

  const pesoNumero = Number(peso.replace(',', '.'));
  const ordenNumero = Number(orden);
  const fechasAlReves = inicia !== '' && termina !== '' && termina <= inicia;
  const listo =
    nombre.trim().length > 0 &&
    Number.isInteger(ordenNumero) &&
    ordenNumero >= 1 &&
    inicia !== '' &&
    termina !== '' &&
    !fechasAlReves &&
    Number.isFinite(pesoNumero) &&
    pesoNumero >= 0 &&
    pesoNumero <= 1;

  return (
    <Dialog open={abierto} onClose={onCerrar} fullWidth maxWidth="sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!listo) return;
          onGuardar({
            nombre: nombre.trim(),
            orden: ordenNumero,
            // El día que se elige es el día del colegio: mandarlo pelado lo
            // interpretaría como medianoche UTC y en México eso recorta seis
            // horas al primer día del trimestre.
            inicia: limiteDelDiaEscolar(inicia, 'inicio'),
            termina: limiteDelDiaEscolar(termina, 'fin'),
            peso: pesoNumero,
          });
        }}
      >
        <DialogTitle>{periodo ? `Editar «${periodo.nombre}»` : 'Nuevo periodo'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            <DialogContentText component="div">
              El nombre es la clave con la que los maestros capturan y con la que se guarda cada
              calificación. Una vez que haya calificaciones dentro ya no se puede cambiar.
            </DialogContentText>

            <TextField
              label="Nombre del periodo"
              required
              autoFocus
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              helperText="Lo habitual es «2026-T1», «2026-T2»… El colegio puede usar el suyo, pero tiene que ser el mismo todo el ciclo."
              fullWidth
              disabled={Boolean(periodo && periodo.boletas > 0)}
            />
            {periodo && periodo.boletas > 0 && (
              <Alert severity="info">
                Este periodo ya tiene {periodo.boletas} boletas. El nombre se queda fijo: cambiarlo
                dejaría huérfanas las calificaciones capturadas con esa clave.
              </Alert>
            )}

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="Empieza"
                type="date"
                required
                value={inicia}
                onChange={(e) => setInicia(e.target.value)}
                InputLabelProps={{ shrink: true }}
                fullWidth
              />
              <TextField
                label="Termina"
                type="date"
                required
                value={termina}
                onChange={(e) => setTermina(e.target.value)}
                InputLabelProps={{ shrink: true }}
                error={fechasAlReves}
                helperText={fechasAlReves ? 'Termina antes de empezar.' : undefined}
                fullWidth
              />
            </Stack>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="Orden en el ciclo"
                required
                value={orden}
                onChange={(e) => setOrden(e.target.value)}
                inputProps={{ inputMode: 'numeric' }}
                helperText="1 es el primero. No se puede repetir dentro del ciclo."
                fullWidth
              />
              <TextField
                label="Peso"
                value={peso}
                onChange={(e) => setPeso(e.target.value)}
                inputProps={{ inputMode: 'decimal' }}
                helperText={
                  Number.isFinite(pesoNumero) && pesoNumero >= 0 && pesoNumero <= 1
                    ? `Vale ${pesoLegible(pesoNumero)} de la calificación final`
                    : 'De 0 a 1'
                }
                error={!(Number.isFinite(pesoNumero) && pesoNumero >= 0 && pesoNumero <= 1)}
                fullWidth
              />
            </Stack>

            <Alert severity="info">
              Puedes dejar el peso en 0 y cuadrarlo después: el sistema no te obliga a acertar con
              el primero de tres trimestres. Lo que no hará es promediar el ciclo hasta que los
              pesos sumen el 100 %.
            </Alert>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" variant="contained" disabled={!listo || guardando}>
            {guardando ? 'Guardando…' : periodo ? 'Guardar' : 'Crear periodo'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
