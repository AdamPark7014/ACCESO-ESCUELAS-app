'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Checkbox,
  Divider,
  MenuItem,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import PointOfSaleIcon from '@mui/icons-material/PointOfSaleOutlined';

import {
  Cargando,
  EstadoError,
  EstadoVacio,
  FilaKpis,
  FilasEsqueleto,
  Kpi,
  KpisEsqueleto,
  Seccion,
  useAviso,
} from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import {
  colegiaturas,
  type CargoColegioAdmin,
  type CorteDeCaja,
  type EstadoDeCuentaColegio,
  type MedioEnCaja,
} from '../../../lib/api';
import { pesos } from '../../../lib/formato';
import { cuantosCobros, type FiltrosPagos } from './caja-filtros';
import { VistaCorte } from './caja-corte';
import { ListaDePagos, VistaPagos, useAnularCobro } from './caja-pagos';
import { DialogoRecibo, MarcasCargo, fechaCorta } from './comun';

/* ══════════════════════════════════════════════════════════════════════════
   CAJA — la ventanilla del colegio, en tres vistas

     Cobrar          ← lo de todos los días (abajo)
     Pagos           ← el historial: buscar un cobro, reimprimir, anular (caja-pagos.tsx)
     Corte del día   ← lo que se entrega al cerrar, imprimible (caja-corte.tsx)

   COBRAR. La cajera tiene a alguien enfrente. Tres pasos, sin desplazarse:
     1. ¿Quién?        ← buscar al alumno entre los que deben
     2. ¿Qué paga?     ← sus cargos con el total de hoy (beca y recargo ya
                          calculados por el servidor)
     3. ¿Con qué?      ← efectivo (con cambio), transferencia o terminal
   Al registrar sale el folio y el recibo para imprimir. Sin alumno elegido,
   arriba va «cómo va el día» (cada cifra lleva a su lista) y los últimos cobros.
   ══════════════════════════════════════════════════════════════════════════ */

export type Vista = 'cobrar' | 'pagos' | 'corte';
const VISTAS: ReadonlyArray<{ id: Vista; etiqueta: string }> = [
  { id: 'cobrar', etiqueta: 'Cobrar' },
  { id: 'pagos', etiqueta: 'Pagos' },
  { id: 'corte', etiqueta: 'Corte del día' },
];
const esVista = (v: string | null): v is Vista => v === 'cobrar' || v === 'pagos' || v === 'corte';

interface Deudor {
  alumnoId: string;
  nombre: string;
  grupo: string | null;
  centavos: number;
}

function CobrarEnCaja({
  irA,
}: {
  irA: (v: Vista, filtros?: Partial<FiltrosPagos>) => void;
}) {
  const yo = useUsuario();
  const aviso = useAviso();
  const tenantId = yo?.tenantId ?? null;
  const [deudores, setDeudores] = React.useState<Deudor[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [alumno, setAlumno] = React.useState<Deudor | null>(null);
  const [cuenta, setCuenta] = React.useState<EstadoDeCuentaColegio | null>(null);
  const [elegidos, setElegidos] = React.useState<Set<string>>(new Set());
  const [medio, setMedio] = React.useState<MedioEnCaja>('EFECTIVO');
  const [referencia, setReferencia] = React.useState('');
  const [recibido, setRecibido] = React.useState('');
  const [registrando, setRegistrando] = React.useState(false);
  const [recibo, setRecibo] = React.useState<string | null>(null);
  const [busqueda, setBusqueda] = React.useState('');
  // «Cómo va el día»: el corte de hoy, para las cifras y los últimos recibos.
  const [dia, setDia] = React.useState<CorteDeCaja | null>(null);
  const [errorDia, setErrorDia] = React.useState<unknown>(null);
  const [verRecibo, setVerRecibo] = React.useState<string | null>(null);

  const cargarDia = React.useCallback(async () => {
    if (!tenantId) return;
    setErrorDia(null);
    try {
      setDia(await colegiaturas.corte(tenantId, { cajeroId: yo?.rol === 'CAJA' ? yo.id : undefined }));
    } catch (e) {
      setErrorDia(e);
    }
  }, [tenantId, yo?.rol, yo?.id]);
  React.useEffect(() => {
    void cargarDia();
  }, [cargarDia]);
  const anular = useAnularCobro(tenantId, () => {
    void cargarDia();
    void cargarDeudores();
  });

  const cargarDeudores = React.useCallback(async () => {
    if (!tenantId) return;
    setError(null);
    try {
      const cargos: CargoColegioAdmin[] = await colegiaturas.cargos(tenantId, {
        estado: 'PENDIENTE',
      });
      const mapa = new Map<string, Deudor>();
      for (const c of cargos) {
        const d = mapa.get(c.alumnoId) ?? {
          alumnoId: c.alumnoId,
          nombre: c.alumnoNombre ?? 'Alumno',
          grupo: c.grupo,
          centavos: 0,
        };
        d.centavos += c.desglose?.totalCentavos ?? c.montoCentavos - c.descuentoCentavos;
        mapa.set(c.alumnoId, d);
      }
      setDeudores([...mapa.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX')));
    } catch (e) {
      setError(e);
    }
  }, [tenantId]);
  React.useEffect(() => {
    void cargarDeudores();
  }, [cargarDeudores]);

  const cargarCuenta = React.useCallback(
    async (alumnoId: string) => {
      if (!tenantId) return;
      setCuenta(null);
      try {
        const c = await colegiaturas.estadoDeCuenta(tenantId, alumnoId);
        setCuenta(c);
        setElegidos(
          new Set(c.hijos.flatMap((h) => h.pendientes.filter((p) => p.vencido).map((p) => p.id))),
        );
      } catch (e) {
        aviso.desdeError(e);
      }
    },
    [tenantId, aviso],
  );

  const pendientes = cuenta?.hijos.flatMap((h) => h.pendientes) ?? [];
  const sinAcentos = (t: string) =>
    t
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  // Sin escribir nada: los diez que más deben. Escribiendo: por nombre o grupo.
  const coincidencias = (() => {
    const lista = deudores ?? [];
    const q = sinAcentos(busqueda.trim());
    if (!q) return [...lista].sort((a, b) => b.centavos - a.centavos).slice(0, 10);
    return lista.filter((d) => sinAcentos(`${d.nombre} ${d.grupo ?? ''}`).includes(q)).slice(0, 20);
  })();
  const total = pendientes
    .filter((p) => elegidos.has(p.id))
    .reduce((s, p) => s + p.totalCentavos, 0);
  const recibidoCentavos = Math.round(Number(recibido || 0) * 100);
  const cambio = medio === 'EFECTIVO' && recibido ? recibidoCentavos - total : 0;
  const listo =
    elegidos.size > 0 &&
    (medio === 'EFECTIVO' ? !recibido || recibidoCentavos >= total : referencia.trim().length > 0);

  const registrar = async () => {
    if (!tenantId || !alumno) return;
    setRegistrando(true);
    try {
      const r = await colegiaturas.caja(tenantId, {
        cargoIds: [...elegidos],
        medio,
        referencia: referencia.trim() || undefined,
        recibidoCentavos: medio === 'EFECTIVO' && recibido ? recibidoCentavos : undefined,
      });
      aviso.exito(
        r.cambioCentavos > 0
          ? `Folio ${r.folio}. Cambio: ${pesos(r.cambioCentavos)}.`
          : `Folio ${r.folio}.`,
        'Pago registrado',
      );
      setRecibo(r.pagoId);
      setReferencia('');
      setRecibido('');
      await Promise.all([cargarCuenta(alumno.alumnoId), cargarDeudores(), cargarDia()]);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setRegistrando(false);
    }
  };

  const adeudoTotal = (deudores ?? []).reduce((s, d) => s + d.centavos, 0);
  const efectivo = dia?.porMedio.find((m) => m.medio === 'EFECTIVO');
  const cobrosDeCaja = dia ? dia.porMedio.filter((m) => m.medio !== 'STRIPE' && m.medio !== 'MERCADOPAGO') : [];
  const recientes = dia ? [...dia.pagos].reverse().slice(0, 5) : [];

  return (
    // `gap` y no `spacing`: en el teléfono las cifras del día bajan DEBAJO del buscador (`order`) y el
    // espaciado por hermanos del Stack no sigue el orden visual.
    <Stack sx={{ gap: 3 }}>
      {error != null && <EstadoError error={error} onReintentar={() => void cargarDeudores()} />}
      {errorDia != null && <EstadoError error={errorDia} onReintentar={() => void cargarDia()} />}
      {/* Cómo va el día: cada cifra lleva a su lista (pagos, corte, adeudos). Sin alumno elegido. */}
      {!alumno && errorDia == null && (
        // En el teléfono lo primero es buscar a quién cobrar: las cifras van después de la lista.
        <Box sx={{ order: { xs: 5, lg: 0 } }}>
        <FilaKpis>
          {dia === null || deudores === null ? (
            <KpisEsqueleto n={4} />
          ) : (
            <>
              <Kpi
                etiqueta="Cobrado hoy"
                valor={pesos(dia.totales.enCajaCentavos)}
                ayuda={`${cuantosCobros(cobrosDeCaja.reduce((n, m) => n + m.pagos, 0))} en caja`}
                alPulsar={() => irA('pagos', { estado: 'PAGADO' })}
                etiquetaEnlace="Ver los cobros de hoy"
              />
              <Kpi
                etiqueta="Efectivo en caja"
                valor={pesos(efectivo?.netoCentavos ?? 0)}
                ayuda="lo que debe haber en el cajón"
                alPulsar={() => irA('corte')}
                etiquetaEnlace="Abrir el corte del día"
              />
              <Kpi
                etiqueta="Adeudo total"
                valor={pesos(adeudoTotal)}
                ayuda={`${deudores.length} ${deudores.length === 1 ? 'alumno debe' : 'alumnos deben'}`}
                tono={adeudoTotal ? 'aviso' : 'neutro'}
                href="#alumnos-con-adeudo"
                etiquetaEnlace="Buscar a quién cobrar"
              />
              <Kpi
                etiqueta="Anulados hoy"
                valor={dia.totales.anulados.pagos}
                ayuda={dia.totales.anulados.pagos ? `${pesos(dia.totales.anulados.centavos)} que no cuentan` : 'ninguno'}
                alPulsar={() => irA('pagos', { estado: 'ANULADO' })}
                etiquetaEnlace="Ver los cobros anulados"
              />
            </>
          )}
        </FilaKpis>
        </Box>
      )}
      {/* Buscador propio y no Autocomplete: el botón «abrir» de MUI quedaba
          encima del campo (capataz) y la cajera ve de un vistazo quién debe. */}
      {alumno ? (
        <Stack direction="row" spacing={1.5} alignItems="center" justifyContent="space-between">
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" fontWeight={600}>
              {alumno.nombre}
            </Typography>
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
              {alumno.grupo ?? 'Sin grupo'}
            </Typography>
          </Box>
          <Button
            onClick={() => {
              setAlumno(null);
              setCuenta(null);
            }}
          >
            Cambiar de alumno
          </Button>
        </Stack>
      ) : (
        <Stack id="alumnos-con-adeudo" spacing={3}>
          {/* Etiqueta encima y no flotando: la flotante se enciman con el campo (capataz). */}
          <Box>
            <Typography
              component="label"
              htmlFor="caja-buscar"
              variant="body2"
              fontWeight={600}
              sx={{ display: 'block', mb: 0.75 }}
            >
              Alumno que viene a pagar
            </Typography>
            <TextField
              id="caja-buscar"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              autoComplete="off"
              placeholder="Nombre o grupo"
              sx={{
                '& .MuiInputBase-root': {
                  minHeight: 36,
                  '@media (pointer: coarse)': { minHeight: 44 },
                },
              }}
            />
          </Box>
          {/* Diez renglones del alto de los reales: las cifras y los últimos cobros que van debajo no brincan al llegar (capataz: CLS). */}
          {deudores === null && !error && <FilasEsqueleto n={10} alto={56} />}
          {coincidencias.length > 0 && (
            <Paper variant="outlined" component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
              {coincidencias.map((o, i) => (
                /* El botón mide 52 px (con dos renglones al tacto) y el `li` 56: el botón se parece a los demás de la
                   app (el capataz tacha 59 contra 44), la fila de lista sigue llevando sus 56 px de aire, y entre un botón y el
                   siguiente quedan 8 px (2 + 1 + 3 + 2: con 7 el capataz tachaba `objetivos-pegados`). */
                <li key={o.alumnoId} style={{ paddingBlock: 2 }}>
                  {i > 0 && <Divider component="div" sx={{ mb: '3px' }} />}
                  <ButtonBase
                    onClick={() => {
                      setAlumno(o);
                      setBusqueda('');
                      void cargarCuenta(o.alumnoId);
                    }}
                    sx={{
                      width: '100%',
                      minHeight: 36,
                      '@media (pointer: coarse)': { minHeight: 52, py: 0.5 },
                      px: 2,
                      py: 0.5,
                      '&:hover': { bgcolor: 'var(--ae-superficie-hundida)' },
                      justifyContent: 'space-between',
                      textAlign: 'left',
                    }}
                  >
                    {/* En escritorio, una sola línea (fila de 36 px); en el teléfono, dos. */}
                    <Box
                      sx={{
                        minWidth: 0,
                        display: 'flex',
                        flexDirection: { xs: 'column', sm: 'row' },
                        gap: { sm: 1 },
                        alignItems: { sm: 'baseline' },
                      }}
                    >
                      <Typography variant="body2">{o.nombre}</Typography>
                      {/* 14 px y no `caption` (12): el grupo era el texto más abundante de la pantalla y el capataz exige 13–14 de cuerpo. */}
                      <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                        {o.grupo ?? 'Sin grupo'}
                      </Typography>
                    </Box>
                    <Typography variant="body2" className="ae-cifras">
                      {pesos(o.centavos)}
                    </Typography>
                  </ButtonBase>
                </li>
              ))}
            </Paper>
          )}
          {busqueda.trim() && deudores?.length !== 0 && coincidencias.length === 0 && (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              Nadie con adeudo se llama así.
            </Typography>
          )}
        </Stack>
      )}

      {!alumno && deudores?.length === 0 && (
        <EstadoVacio
          icono={<PointOfSaleIcon />}
          titulo="No hay cargos pendientes"
          descripcion="Cuando dirección genere las colegiaturas del mes, los alumnos con adeudo aparecerán aquí."
        />
      )}

      {alumno && !cuenta && <Cargando etiqueta="Cargando sus cargos…" alto={160} />}

      {alumno && cuenta && (
        <>
          <Seccion titulo={`Cargos de ${alumno.nombre}`}>
            {pendientes.length === 0 ? (
              <Alert severity="success">Está al corriente.</Alert>
            ) : (
              <Paper variant="outlined">
                {pendientes.map((p, i) => (
                  <React.Fragment key={p.id}>
                    {i > 0 && <Divider />}
                    <Stack
                      direction="row"
                      alignItems="center"
                      spacing={1.5}
                      sx={{ px: 1.5, py: 1 }}
                    >
                      <Checkbox
                        checked={elegidos.has(p.id)}
                        onChange={() =>
                          setElegidos((s) => {
                            const n = new Set(s);
                            if (n.has(p.id)) n.delete(p.id);
                            else n.add(p.id);
                            return n;
                          })
                        }
                        inputProps={{ 'aria-label': `Cobrar ${p.descripcion}` }}
                      />
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="body2" fontWeight={600}>
                          {p.descripcion}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                          Vence {fechaCorta(p.venceEn)}
                        </Typography>
                        <MarcasCargo
                          vencido={p.vencido}
                          recargoCentavos={p.recargoCentavos}
                          descuentoCentavos={p.descuentoCentavos}
                        />
                      </Box>
                      <Typography variant="body2" className="ae-cifras">
                        {pesos(p.totalCentavos)}
                      </Typography>
                    </Stack>
                  </React.Fragment>
                ))}
              </Paper>
            )}
          </Seccion>

          {pendientes.length > 0 && (
            <Paper variant="outlined" sx={{ p: 2, borderRadius: '14px' }}>
              <Stack spacing={2}>
                <Stack direction="row" justifyContent="space-between" alignItems="baseline">
                  <Typography variant="body2" fontWeight={600}>
                    Total a cobrar
                  </Typography>
                  <Typography variant="h5" component="p" className="ae-cifras">
                    {pesos(total)}
                  </Typography>
                </Stack>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <TextField
                    select
                    label="Cómo paga"
                    value={medio}
                    onChange={(e) => setMedio(e.target.value as MedioEnCaja)}
                    sx={{ minWidth: 200 }}
                  >
                    <MenuItem value="EFECTIVO">Efectivo</MenuItem>
                    <MenuItem value="TRANSFERENCIA">Transferencia</MenuItem>
                    <MenuItem value="TERMINAL">Terminal (tarjeta)</MenuItem>
                  </TextField>
                  {medio === 'EFECTIVO' ? (
                    <TextField
                      label="Recibido ($)"
                      type="number"
                      value={recibido}
                      onChange={(e) => setRecibido(e.target.value)}
                      helperText={
                        recibido
                          ? cambio >= 0
                            ? `Cambio: ${pesos(cambio)}`
                            : `Faltan ${pesos(-cambio)}`
                          : 'Opcional: para calcular el cambio'
                      }
                      error={Boolean(recibido) && cambio < 0}
                      inputProps={{ min: 0, step: 0.5, inputMode: 'decimal' }}
                    />
                  ) : (
                    <TextField
                      label={
                        medio === 'TRANSFERENCIA' ? 'Clave de rastreo' : 'Número de autorización'
                      }
                      value={referencia}
                      onChange={(e) => setReferencia(e.target.value)}
                      required
                      fullWidth
                    />
                  )}
                </Stack>
                <Box>
                  <Button
                    variant="contained"
                    onClick={() => void registrar()}
                    disabled={!listo || registrando}
                    sx={{ minHeight: 36, '@media (pointer: coarse)': { minHeight: 44 } }}
                  >
                    {registrando ? 'Registrando…' : `Registrar pago de ${pesos(total)}`}
                  </Button>
                </Box>
              </Stack>
            </Paper>
          )}
        </>
      )}

      {/* Lo último que se cobró: reimprimir un recibo sin buscarlo. */}
      {!alumno && dia && recientes.length > 0 && (
        <Box sx={{ order: { xs: 6, lg: 0 } }}>
          <Seccion
            titulo="Últimos cobros de hoy"
            acciones={
              <Button onClick={() => irA('pagos')} aria-label="Ver todos los cobros en el historial">
                Ver todos
              </Button>
            }
          >
            <ListaDePagos
              pagos={recientes}
              etiqueta="Últimos cobros de hoy"
              onRecibo={(p) => setVerRecibo(p.id)}
              onAnular={(p) => void anular(p)}
            />
          </Seccion>
        </Box>
      )}

      {recibo && tenantId && (
        <DialogoRecibo tenantId={tenantId} pagoId={recibo} onCerrar={() => setRecibo(null)} />
      )}
      {verRecibo && tenantId && (
        <DialogoRecibo tenantId={tenantId} pagoId={verRecibo} onCerrar={() => setVerRecibo(null)} />
      )}
    </Stack>
  );
}

/**
 * La caja: tres vistas. La que se abre sale de `?vista=` (así un enlace o el capataz llegan directo),
 * y las cifras de «Cobrar» llevan a «Pagos» con el filtro puesto.
 */
export function VistaCaja({
  vista: vistaDeFuera,
  alCambiar,
  conPestanas,
}: {
  /** En teléfono administración sí deja aquí las tres pestañas: arriba solo caben cinco. */
  conPestanas?: boolean;
  /** Con las dos, las pestañas las pone quien la monta (administración) y aquí no se repiten debajo. */
  vista?: Vista;
  alCambiar?: (v: Vista) => void;
} = {}) {
  const [vistaPropia, setVista] = React.useState<Vista>('cobrar');
  const vista = vistaDeFuera ?? vistaPropia;
  const [filtros, setFiltros] = React.useState<Partial<FiltrosPagos> | undefined>(undefined);
  // `?vista=` solo se lee al abrir: no se usa `useSearchParams` porque la caja también va
  // dentro de las pestañas de administración, que no están en la dirección.
  React.useEffect(() => {
    const v = new URLSearchParams(window.location.search).get('vista');
    if (esVista(v)) {
      setVista(v);
      alCambiar?.(v);
    }
    // Solo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const irA = React.useCallback(
    (v: Vista, f?: Partial<FiltrosPagos>) => {
      setFiltros(f);
      setVista(v);
      alCambiar?.(v);
    },
    [alCambiar],
  );

  return (
    <Stack spacing={3}>
{(!vistaDeFuera || conPestanas) && (
        <Tabs
          value={vista}
          onChange={(_e, v: Vista) => irA(v)}
          aria-label="Vistas de la caja"
          variant="scrollable"
          allowScrollButtonsMobile
          data-scroll-x
        >
          {VISTAS.map((v) => (
            <Tab key={v.id} value={v.id} label={v.etiqueta} id={`caja-vista-${v.id}`} />
          ))}
        </Tabs>
      )}
      <Box role="tabpanel" aria-labelledby={vistaDeFuera && !conPestanas ? undefined : `caja-vista-${vista}`}>
        {vista === 'cobrar' && <CobrarEnCaja irA={irA} />}
        {/* `key`: un filtro que llega de una cifra reinicia la lista con ese filtro. */}
        {vista === 'pagos' && <VistaPagos key={JSON.stringify(filtros ?? {})} inicial={filtros} />}
        {vista === 'corte' && <VistaCorte />}
      </Box>
    </Stack>
  );
}
