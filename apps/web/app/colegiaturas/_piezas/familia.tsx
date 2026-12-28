'use client';

import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Divider,
  FormControlLabel,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircleOutlined';
import ReceiptIcon from '@mui/icons-material/ReceiptLongOutlined';
import StoreIcon from '@mui/icons-material/StorefrontOutlined';

import {
  Cargando,
  EstadoError,
  EstadoVacio,
  Pagina,
  Seccion,
  useAviso,
} from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import {
  colegiaturas,
  esProhibido,
  type EstadoDeCuentaColegio,
  type MedioEnLinea,
} from '../../../lib/api';
import { pesos } from '../../../lib/formato';
import { AvisoSimulado, DialogoPago } from '../../cobranza/_piezas/dialogo-pago';
import { usePagar } from '../../cobranza/_piezas/pagar';
import { textoDeRetorno, useRetornoDePago } from '../../cobranza/_piezas/retorno-pago';
import { DialogoRecibo, MarcasCargo, fechaCorta } from './comun';
import { cuotasCubiertas, cuotasPorPagar, juntarPorHijo, useCuota, type Cubierto, type Cuota } from './cuota';

/* ══════════════════════════════════════════════════════════════════════════
   LO QUE LA FAMILIA PAGA: COLEGIATURAS Y CUOTA DE ACCESO, EN UNA PANTALLA

   Tres preguntas, en este orden:
     1. ¿Cuánto debo hoy?        ← cifra grande, con lo vencido aparte
     2. ¿De qué y de qué hijo?   ← un bloque por hijo, cada cargo con su
                                    beca y su recargo a la vista
     3. ¿Cómo pago?               ← marcar lo que va y un solo botón; los
                                    montos los calcula el colegio, no esta
                                    pantalla
   Lo ya pagado va abajo, con su recibo.

   La cuota de acceso entra a otra cuenta: va en el bloque de su hijo, con su
   propio botón, y nunca se suma a los cargos marcados (`cuota.ts`).
   ══════════════════════════════════════════════════════════════════════════ */

/** Pagos que se enseñan sin tocar nada: 3 filas de 66 px y el botón miden un tercio de la pantalla de un teléfono. */
const PAGOS_A_LA_VISTA = 3;

const NOMBRE_MEDIO: Record<MedioEnLinea, string> = {
  STRIPE: 'Pagar con tarjeta',
  MERCADOPAGO: 'Pagar con Mercado Pago',
};

/** Vuelta de la pasarela: se pregunta unas veces si ya se acreditó. */
function useRetorno(tenantId: string | null, recargar: () => void) {
  const params = useSearchParams();
  const pagoId = params.get('id');
  const resultado = params.get('pago');
  const [estado, setEstado] = React.useState<'esperando' | 'pagado' | 'pendiente' | null>(null);
  // `recargar` llega nuevo en cada render: va por ref para que el efecto no se
  // vuelva a disparar con cada pintada (preguntaba sin fin; auditoría 02-12).
  const recargarRef = React.useRef(recargar);
  recargarRef.current = recargar;

  React.useEffect(() => {
    if (!tenantId || !pagoId || !resultado) return;
    if (resultado !== 'ok' && resultado !== 'pendiente') return;
    let vivo = true;
    let intentos = 0;
    setEstado('esperando');
    const preguntar = async () => {
      intentos++;
      try {
        const r = await colegiaturas.estadoDePago(tenantId, pagoId);
        if (!vivo) return;
        if (r.estado === 'PAGADO') {
          setEstado('pagado');
          recargarRef.current();
          return;
        }
      } catch {
        /* se reintenta */
      }
      if (intentos < 6 && vivo) setTimeout(preguntar, 2500);
      else if (vivo) setEstado('pendiente');
    };
    void preguntar();
    return () => {
      vivo = false;
    };
  }, [tenantId, pagoId, resultado]);

  return { estado, resultado, pagoId };
}

/** La cuota de acceso de un hijo: un renglón como los demás, pero con su propio botón y sin casilla. */
function TarjetaCuota({ cuota, ocupado, onPagar }: { cuota: Cuota; ocupado: boolean; onPagar: () => void }) {
  const laCubreElColegio = cuota.quienPaga === 'ESCUELA';
  // El servidor solo cobra en línea lo PENDIENTE: ofrecer el botón en lo vencido llevaría a un error.
  const fueraDePlazo = !laCubreElColegio && cuota.estado === 'VENCIDO';
  return (
    <Paper variant="outlined">
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1.5}
        alignItems={{ sm: 'center' }}
        sx={{ px: 2, py: 1.25, minHeight: 56 }}
      >
        <Stack direction="row" spacing={1.5} justifyContent="space-between" alignItems="center" sx={{ flex: 1, minWidth: 0 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" fontWeight={600}>
              Cuota de acceso {cuota.ciclo?.nombre ?? ''}
            </Typography>
            <Typography variant="caption" component="p" sx={{ color: fueraDePlazo ? 'var(--ae-peligro)' : 'var(--ae-texto-suave)' }}>
              {laCubreElColegio
                ? 'La cubre el colegio, no tienes que pagarla'
                : fueraDePlazo
                  ? 'Venció y ya no se paga en línea. Habla con la administración.'
                  : 'Se paga aparte de lo demás'}
            </Typography>
          </Box>
          <Typography variant="body2" className="ae-cifras" sx={{ whiteSpace: 'nowrap' }}>
            {pesos(cuota.montoCentavos)}
          </Typography>
        </Stack>
        {!laCubreElColegio && !fueraDePlazo && (
          <Button variant="outlined" disabled={ocupado} onClick={onPagar} sx={{ flexShrink: 0 }}>
            Pagar cuota
          </Button>
        )}
      </Stack>
    </Paper>
  );
}

export function VistaFamilia() {
  const yo = useUsuario();
  const aviso = useAviso();
  const tenantId = yo?.tenantId ?? null;
  const [datos, setDatos] = React.useState<EstadoDeCuentaColegio | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [elegidos, setElegidos] = React.useState<Set<string>>(new Set());
  const [pagando, setPagando] = React.useState<MedioEnLinea | null>(null);
  const [recibo, setRecibo] = React.useState<string | null>(null);
  // El historial de pagos crece cada mes: se enseñan los más recientes y el resto se abre con un toque.
  const [verTodosLosPagos, setVerTodosLosPagos] = React.useState(false);

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setError(null);
    try {
      const d = await colegiaturas.estadoDeCuenta(tenantId);
      setDatos(d);
      // Por omisión va todo lo vencido: es lo que la familia vino a pagar.
      setElegidos(
        new Set(d.hijos.flatMap((h) => h.pendientes.filter((p) => p.vencido).map((p) => p.id))),
      );
    } catch (e) {
      setError(e);
    }
  }, [tenantId]);
  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const retorno = useRetorno(tenantId, () => void cargar());

  const esTutor = yo?.rol === 'TUTOR';
  const cuota = useCuota(tenantId, esTutor);
  const pagoCuota = usePagar(tenantId, cuota.cargar);
  const retornoCuota = useRetornoDePago();
  const cuotaDelRetorno = retornoCuota.cargoId
    ? cuota.cargos.find((c) => c.id === retornoCuota.cargoId)
    : undefined;
  const cuotasAbiertas = cuotasPorPagar(cuota.cargos);
  const debeCuotaCentavos = cuotasAbiertas.reduce((t, c) => t + c.montoCentavos, 0);
  const cuotaVencidaCentavos = cuotasAbiertas
    .filter((c) => c.estado === 'VENCIDO')
    .reduce((t, c) => t + c.montoCentavos, 0);
  const porPagarCentavos = (datos?.totalHoyCentavos ?? 0) + debeCuotaCentavos;
  const vencidoCentavos = (datos?.vencidoCentavos ?? 0) + cuotaVencidaCentavos;
  const cubiertos: Cubierto[] = [
    ...(datos?.hijos ?? []).flatMap((h) => h.pagados.map((p) => ({ ...p, hijo: h.nombre, nota: null }))),
    ...cuotasCubiertas(cuota.cargos),
  ].sort((a, b) => (b.pagadoEn ?? '').localeCompare(a.pagadoEn ?? ''));
  const hijos = juntarPorHijo(datos?.hijos ?? [], cuota.cargos);

  const pendientes = React.useMemo(() => datos?.hijos.flatMap((h) => h.pendientes) ?? [], [datos]);
  // Sin pasarela no hay nada que elegir: no se enseñan casillas ni un «total elegido» que no lleva a ningún pago.
  const puedePagarEnLinea = (datos?.mediosEnLinea.length ?? 0) > 0;
  const totalElegido = pendientes
    .filter((p) => elegidos.has(p.id))
    .reduce((s, p) => s + p.totalCentavos, 0);

  const alternar = (id: string) =>
    setElegidos((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const pagar = async (medio: MedioEnLinea) => {
    if (!tenantId || elegidos.size === 0) return;
    setPagando(medio);
    try {
      const r = await colegiaturas.pagar(tenantId, [...elegidos], medio);
      window.location.assign(r.checkoutUrl);
    } catch (e) {
      aviso.desdeError(e);
      setPagando(null);
    }
  };

  // Las dos cuentas ya respondieron. Con una sola, el contenido salía debajo del esqueleto y luego saltaba (capataz).
  const consultado = (datos != null || error != null) && cuota.listo;

  if (error && esProhibido(error) && !esTutor) {
    return (
      <Pagina titulo="Colegiaturas">
        <EstadoVacio
          icono={<ReceiptIcon />}
          titulo="Los pagos los ve tu familia"
          descripcion="Las colegiaturas e inscripciones las paga tu mamá, tu papá o tu tutor desde su cuenta. Si eres universitario y no ves tus pagos, pregunta en control escolar."
        />
      </Pagina>
    );
  }

  return (
    <Pagina
      titulo={esTutor ? 'Pagos' : 'Colegiaturas'}
      descripcion={
        esTutor
          ? 'Lo que debes de cada hijo y lo que ya pagaste. Aquí no se guardan los datos de tu tarjeta.'
          : datos && datos.mediosEnLinea.length === 0
          ? 'Colegiaturas, inscripciones y demás cobros del colegio. Este colegio cobra en la caja.'
          : 'Colegiaturas, inscripciones y demás cobros del colegio. El pago se hace en la pasarela del colegio: aquí no se guardan los datos de tu tarjeta.'
      }
    >
      {retorno.estado === 'esperando' && (
        <Alert severity="info">Confirmando tu pago con el banco…</Alert>
      )}
      {retorno.estado === 'pagado' && (
        <Alert
          severity="success"
          action={
            retorno.pagoId ? (
              <Button color="inherit" size="small" onClick={() => setRecibo(retorno.pagoId)}>
                Ver recibo
              </Button>
            ) : undefined
          }
        >
          Pago recibido. Ya quedó en tu estado de cuenta.
        </Alert>
      )}
      {retorno.estado === 'pendiente' && (
        <Alert severity="warning">
          Tu pago todavía no se acredita. Si pagaste en efectivo (OXXO) puede tardar hasta un día;
          si pagaste con tarjeta, revisa en unos minutos.
        </Alert>
      )}
      {retorno.resultado === 'cancelado' && (
        <Alert severity="info">Cancelaste el pago. No se cobró nada.</Alert>
      )}
      {retorno.resultado === 'fallo' && (
        <Alert severity="error">
          La pasarela rechazó el pago. No se cobró nada; puedes intentar con otra tarjeta.
        </Alert>
      )}

      {retornoCuota.resultado &&
        retornoCuota.cargoId &&
        (() => {
          const t = textoDeRetorno(retornoCuota.resultado, cuotaDelRetorno?.estado === 'PAGADO');
          return (
            <Alert severity={t.tono} onClose={retornoCuota.descartar}>
              <AlertTitle>{t.titulo}</AlertTitle>
              {cuotaDelRetorno
                ? `Cuota de acceso de ${cuotaDelRetorno.alumno?.persona?.nombre ?? 'tu hijo'}, ${pesos(cuotaDelRetorno.montoCentavos)}. `
                : ''}
              {t.cuerpo}
            </Alert>
          );
        })()}
      {pagoCuota.simulacion && (
        <AvisoSimulado
          alumno={pagoCuota.simulacion.alumno}
          proveedorPedido={pagoCuota.simulacion.proveedorPedido}
          esTutor
          onCerrar={pagoCuota.olvidarSimulacion}
        />
      )}

      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}
      {cuota.error != null && <EstadoError error={cuota.error} onReintentar={() => void cuota.cargar()} />}
      {!consultado && <Cargando etiqueta="Consultando tu estado de cuenta…" alto={240} />}

      {consultado && (datos || cuota.cargos.length > 0) && (
        <>
          {/* Si una de las dos cuentas no cargó, no hay total ni «al corriente» que sea cierto. */}
          {error == null && cuota.error == null && (
          <Card>
            <CardContent>
              {porPagarCentavos === 0 ? (
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <CheckCircleIcon sx={{ color: 'var(--ae-exito)' }} aria-hidden />
                  <Box>
                    <Typography variant="h4" component="p">
                      Estás al corriente
                    </Typography>
                    <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                      No tienes cargos pendientes con el colegio.
                    </Typography>
                  </Box>
                </Stack>
              ) : (
                <Stack spacing={0.5}>
                  <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                    Por pagar
                  </Typography>
                  <Typography variant="h4" component="p" className="ae-cifras">
                    {pesos(porPagarCentavos)}
                  </Typography>
                  {vencidoCentavos > 0 && (
                    <Typography variant="body2" sx={{ color: 'var(--ae-aviso)' }}>
                      {pesos(vencidoCentavos)} ya vencieron
                      {datos?.regla.recargo && cuotaVencidaCentavos === 0 ? ' y llevan recargo' : ''}.
                    </Typography>
                  )}
                  {/* La cifra abre su lista: cada cargo, por hijo, justo debajo. */}
                  <Button component="a" href="#cargos" size="small" sx={{ alignSelf: 'flex-start', ml: -1 }}>
                    Ver qué cargos son
                  </Button>
                </Stack>
              )}
            </CardContent>
          </Card>
          )}

          {hijos.map((h, i) => (
            <Seccion
              key={h.alumnoId}
              id={i === 0 ? 'cargos' : undefined}
              titulo={h.nombre}
              descripcion={h.grupo ?? undefined}
            >
              {h.pendientes.length === 0 && h.cuotas.length === 0 ? (
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                  Sin pendientes.
                </Typography>
              ) : (
                // Una tarjeta por cargo: una sola caja con todos ocupaba casi
                // toda la pantalla del teléfono (capataz).
                <Stack spacing={1}>
                  {h.cuotas.map((c) => (
                    <TarjetaCuota
                      key={c.id}
                      cuota={c}
                      ocupado={pagoCuota.ocupado}
                      onPagar={() =>
                        pagoCuota.abrir({
                          id: c.id,
                          alumno: h.nombre,
                          ciclo: c.ciclo?.nombre ?? '—',
                          montoCentavos: c.montoCentavos,
                        })
                      }
                    />
                  ))}
                  {h.pendientes.map((p) => (
                    <Paper key={p.id} variant="outlined">
                      <Stack
                        direction="row"
                        alignItems="center"
                        spacing={1.5}
                        sx={{ px: 1.5, py: 1, minHeight: 56 }}
                      >
                        <FormControlLabel
                          sx={{ m: 0, flex: 1, minWidth: 0, alignItems: 'flex-start', ...(puedePagarEnLinea ? {} : { ml: 0.5 }) }}
                          control={
                            puedePagarEnLinea ? (
                              <Checkbox
                                checked={elegidos.has(p.id)}
                                onChange={() => alternar(p.id)}
                                sx={{ mt: -0.5 }}
                              />
                            ) : (
                              <Box component="span" sx={{ display: 'none' }} />
                            )
                          }
                          label={
                            <Box sx={{ minWidth: 0 }}>
                              <Typography variant="body2" fontWeight={600}>
                                {p.descripcion}
                              </Typography>
                              <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                                Vence {fechaCorta(p.venceEn)}
                              </Typography>
                              <Box sx={{ mt: 0.5 }}>
                                <MarcasCargo
                                  vencido={p.vencido}
                                  recargoCentavos={p.recargoCentavos}
                                  descuentoCentavos={p.descuentoCentavos}
                                />
                              </Box>
                            </Box>
                          }
                        />
                        <Typography
                          variant="body2"
                          className="ae-cifras"
                          sx={{ whiteSpace: 'nowrap' }}
                        >
                          {pesos(p.totalCentavos)}
                        </Typography>
                      </Stack>
                    </Paper>
                  ))}
                </Stack>
              )}
            </Seccion>
          ))}

          {pendientes.length > 0 && !puedePagarEnLinea && (
            <Paper variant="outlined" sx={{ p: 2, borderRadius: '14px' }}>
              <Stack direction="row" spacing={1} alignItems="center">
                <StoreIcon sx={{ color: 'var(--ae-texto-suave)' }} aria-hidden />
                <Typography variant="body2">
                  El colegio aún no recibe pagos en línea: paga en la caja.
                </Typography>
              </Stack>
            </Paper>
          )}

          {datos && pendientes.length > 0 && puedePagarEnLinea && (
            // En el flujo y no flotando: una barra pegada tapaba los cargos en
            // el teléfono (capataz, ronda 1). Va justo después de la lista.
            <Paper variant="outlined" sx={{ p: 2, borderRadius: '14px' }}>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1.5}
                alignItems={{ sm: 'center' }}
                justifyContent="space-between"
              >
                <Box>
                  <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                    {elegidos.size === 1 ? '1 cargo elegido' : `${elegidos.size} cargos elegidos`}
                  </Typography>
                  <Typography variant="h4" component="p" className="ae-cifras">
                    {pesos(totalElegido)}
                  </Typography>
                  <Button component="a" href="#cargos" size="small" sx={{ ml: -1 }}>
                    Cambiar lo elegido
                  </Button>
                  {cuotasAbiertas.length > 0 && (
                    <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                      La cuota de acceso se paga aparte, con su botón.
                    </Typography>
                  )}
                </Box>
                {datos.mediosEnLinea.length ? (
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                    {datos.mediosEnLinea.map((m, i) => (
                      <Button
                        key={m}
                        variant={i === 0 ? 'contained' : 'outlined'}
                        disabled={elegidos.size === 0 || pagando !== null}
                        onClick={() => void pagar(m)}
                        sx={{ minHeight: 36, '@media (pointer: coarse)': { minHeight: 44 } }}
                      >
                        {pagando === m ? 'Abriendo la pasarela…' : NOMBRE_MEDIO[m]}
                      </Button>
                    ))}
                  </Stack>
                ) : (
                  <Stack direction="row" spacing={1} alignItems="center">
                    <StoreIcon sx={{ color: 'var(--ae-texto-suave)' }} aria-hidden />
                    <Typography variant="body2">
                      El colegio aún no recibe pagos en línea: paga en la caja.
                    </Typography>
                  </Stack>
                )}
              </Stack>
            </Paper>
          )}

          {cubiertos.length > 0 && (
            <Seccion titulo="Pagado">
              <Paper variant="outlined">
                {(() => {
                  /* Lo más reciente primero, de todos los hijos juntos (antes iba por hijo y el último pago de
                     Rafael quedaba al final de una lista de 15). Tres a la vista: una sola tarjeta con todo el
                     historial medía más de una pantalla de teléfono (capataz, «tarjeta-gigante»). */
                  const todos = cubiertos;
                  const visibles = verTodosLosPagos ? todos : todos.slice(0, PAGOS_A_LA_VISTA);
                  return (
                    <>
                      {visibles.map((p, i) => (
                        <React.Fragment key={p.id}>
                          {i > 0 && <Divider />}
                          <Stack
                            direction="row"
                            alignItems="center"
                            spacing={1.5}
                            sx={{ px: 2, py: 1.25 }}
                          >
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              <Typography variant="body2">{p.descripcion}</Typography>
                              <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                                {pesos(p.montoCentavos)}
                                {p.pagadoEn ? ` · ${fechaCorta(p.pagadoEn)}` : ''}
                                {hijos.length > 1 && p.hijo ? ` · ${p.hijo.split(' ')[0]}` : ''}
                              </Typography>
                              {p.nota && (
                                <Typography variant="caption" component="p" sx={{ color: 'var(--ae-texto-suave)' }}>
                                  {p.nota}
                                </Typography>
                              )}
                            </Box>
                            {p.pagoId && (
                              <Button
                                size="small"
                                onClick={() => setRecibo(p.pagoId)}
                                aria-label={`Recibo de ${p.descripcion}`}
                              >
                                Recibo
                              </Button>
                            )}
                          </Stack>
                        </React.Fragment>
                      ))}
                      {todos.length > PAGOS_A_LA_VISTA && (
                        <>
                          <Divider />
                          <Box sx={{ px: 1, py: 0.5 }}>
                            <Button
                              size="small"
                              fullWidth
                              onClick={() => setVerTodosLosPagos((v) => !v)}
                              aria-expanded={verTodosLosPagos}
                            >
                              {verTodosLosPagos
                                ? 'Ver solo los más recientes'
                                : `Ver los ${todos.length - PAGOS_A_LA_VISTA} anteriores`}
                            </Button>
                          </Box>
                        </>
                      )}
                    </>
                  );
                })()}
              </Paper>
            </Seccion>
          )}
        </>
      )}

      <DialogoPago
        cargo={pagoCuota.cargo}
        ocupado={pagoCuota.ocupado}
        onCerrar={pagoCuota.cerrar}
        onPagar={(p, motivo) => void pagoCuota.pagar(p, motivo)}
      />
      {recibo && tenantId && (
        <DialogoRecibo tenantId={tenantId} pagoId={recibo} onCerrar={() => setRecibo(null)} />
      )}
    </Pagina>
  );
}
