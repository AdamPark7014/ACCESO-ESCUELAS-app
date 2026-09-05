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
  Stack,
  Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircleOutlined';
import PaymentsIcon from '@mui/icons-material/PaymentsOutlined';
import ReceiptIcon from '@mui/icons-material/ReceiptLongOutlined';
/**
 * El cargo ensanchado con `simulado`, que la fila trae y el paquete de dominio
 * todavía no declara. `cobranzaEscolar.cargos` devuelve el tipo estrecho, así
 * que aquí se le da el nombre bueno: el papá tiene que poder ver que su cargo
 * se cerró sin cobro, y con el tipo de dominio ese campo no existiría.
 */
import type { CargoDelCobroConSimulado as CargoConAlumno } from '../../../lib/api';

import {
  Cargando,
  EstadoError,
  EstadoVacio,
  Iniciales,
  Pagina,
  Seccion,
} from '../../../components/ui';
import { cobranzaEscolar } from '../../../lib/api';
import { useUsuario } from '../../../components/sesion-guard';

import { PINTA, esSimulado, pesos, pintaDeFila } from './dinero';
import { AvisoSimulado, DialogoPago } from './dialogo-pago';
import { usePagar } from './pagar';
import { textoDeRetorno, useRetornoDePago } from './retorno-pago';

/* ══════════════════════════════════════════════════════════════════════════
   EL MISMO SITIO, PERO PARA EL QUE PAGA

   `/cobranza` es una sola ruta y el portal del papá enlaza aquí desde su
   botón «Pagar». Hasta hoy le enseñaba la pantalla del colegio: un resumen
   que la API le niega con un 403, un selector de ciclos para emitir cargos, y
   sus dos cargos como tarjetas idénticas a las del resto del plantel.

   Lo que un papá necesita de esta pantalla cabe en tres líneas:

     1. ¿Cuánto debo?          ← la cifra grande, sin desplazar
     2. ¿De qué hijo y de qué ciclo?
     3. ¿Dónde pago?           ← un botón por cargo, del tamaño de un pulgar

   Todo lo demás —lo ya pagado, lo condonado— va abajo, porque es historia y
   no decisión.

   La API ya recorta la lista a sus hijos (`listarCargos` resuelve el
   `tutorId` del token). Esta pantalla no filtra por familia: si algún día
   llegara un cargo ajeno, el bug estaría en el servidor y taparlo aquí solo
   serviría para no verlo.
   ══════════════════════════════════════════════════════════════════════════ */

/** Los cargos de un hijo, con lo que hace falta para pintar su tarjeta. */
interface Hijo {
  alumnoId: string;
  nombre: string;
  cargos: CargoConAlumno[];
}

function agruparPorHijo(cargos: readonly CargoConAlumno[]): Hijo[] {
  const mapa = new Map<string, Hijo>();
  for (const c of cargos) {
    const nombre = c.alumno?.persona?.nombre ?? 'Tu hijo';
    let hijo = mapa.get(c.alumnoId);
    if (!hijo) {
      hijo = { alumnoId: c.alumnoId, nombre, cargos: [] };
      mapa.set(c.alumnoId, hijo);
    }
    hijo.cargos.push(c);
  }
  return [...mapa.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX'));
}

export function EstadoDeCuenta() {
  const yo = useUsuario();
  const retorno = useRetornoDePago();
  const tenantId = yo?.tenantId ?? null;

  const [cargos, setCargos] = React.useState<CargoConAlumno[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [cargando, setCargando] = React.useState(true);

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setCargando(true);
    setError(null);
    try {
      setCargos(await cobranzaEscolar.cargos(tenantId));
    } catch (e) {
      setCargos(null);
      setError(e);
    } finally {
      setCargando(false);
    }
  }, [tenantId]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const pago = usePagar(tenantId, cargar);

  const abiertos = React.useMemo(
    () => (cargos ?? []).filter((c) => c.estado === 'PENDIENTE' || c.estado === 'VENCIDO'),
    [cargos],
  );
  const cubiertos = React.useMemo(
    () => (cargos ?? []).filter((c) => c.estado === 'PAGADO' || c.estado === 'CONDONADO'),
    [cargos],
  );
  const debeCentavos = abiertos.reduce((s, c) => s + c.montoCentavos, 0);
  /** Lo que puede pagar él: el resto lo cubre el colegio y no es adeudo suyo. */
  const suyoCentavos = abiertos
    .filter((c) => c.quienPaga === 'FAMILIA')
    .reduce((s, c) => s + c.montoCentavos, 0);
  const hijosConDeuda = React.useMemo(() => agruparPorHijo(abiertos), [abiertos]);

  const cargoDelRetorno = React.useMemo(
    () => (retorno.cargoId ? (cargos ?? []).find((c) => c.id === retorno.cargoId) : undefined),
    [retorno.cargoId, cargos],
  );

  return (
    <Pagina
      titulo="Estado de cuenta"
      descripcion="Lo que el colegio te cobra por la plataforma de acceso: un cargo por hijo y por ciclo escolar. El cobro lo hace la pasarela del colegio; aquí no se guardan los datos de tu tarjeta."
    >
      {retorno.resultado &&
        (() => {
          const t = textoDeRetorno(retorno.resultado, cargoDelRetorno?.estado === 'PAGADO');
          return (
            <Alert severity={t.tono} onClose={retorno.descartar}>
              <AlertTitle>{t.titulo}</AlertTitle>
              {cargoDelRetorno
                ? `${cargoDelRetorno.alumno?.persona?.nombre ?? 'Tu hijo'} · ${pesos(cargoDelRetorno.montoCentavos)}. `
                : ''}
              {t.cuerpo}
            </Alert>
          );
        })()}

      {pago.simulacion && (
        <AvisoSimulado
          alumno={pago.simulacion.alumno}
          proveedorPedido={pago.simulacion.proveedorPedido}
          esTutor
          onCerrar={pago.olvidarSimulacion}
        />
      )}

      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}

      {cargando ? (
        <Cargando etiqueta="Consultando tu estado de cuenta…" alto={200} />
      ) : (cargos?.length ?? 0) === 0 && !error ? (
        <EstadoVacio
          icono={<ReceiptIcon />}
          titulo="No tienes ningún cargo"
          descripcion="El colegio todavía no ha emitido los cargos del ciclo. Cuando lo haga aparecerán aquí y te llegará un aviso."
        />
      ) : (
        <>
          {/* ── La cifra ─────────────────────────────────────────────── */}
          <Card>
            <CardContent>
              {debeCentavos === 0 ? (
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <CheckCircleIcon sx={{ color: 'var(--ae-exito)' }} aria-hidden />
                  <Box>
                    <Typography variant="h5" component="p">
                      Estás al corriente
                    </Typography>
                    <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                      No debes nada al colegio por la plataforma.
                    </Typography>
                  </Box>
                </Stack>
              ) : (
                <Stack spacing={0.5}>
                  <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
                    Por pagar
                  </Typography>
                  <Typography
                    variant="h2"
                    component="p"
                    className="ae-cifras"
                    sx={{ color: 'var(--ae-aviso)', lineHeight: 1.1 }}
                  >
                    {pesos(suyoCentavos)}
                  </Typography>
                  <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                    {abiertos.length === 1
                      ? 'Un cargo abierto'
                      : `${abiertos.length} cargos abiertos`}
                    {suyoCentavos !== debeCentavos &&
                      ` · ${pesos(debeCentavos - suyoCentavos)} los cubre el colegio, no tú`}
                  </Typography>
                </Stack>
              )}
            </CardContent>
          </Card>

          {/* ── Un bloque por hijo ───────────────────────────────────── */}
          {hijosConDeuda.map((hijo) => (
            <Card key={hijo.alumnoId}>
              <CardContent>
                <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1.5 }}>
                  <Iniciales nombre={hijo.nombre} tamano={36} />
                  <Typography variant="h6" component="h2">
                    {hijo.nombre}
                  </Typography>
                </Stack>

                <Stack spacing={1.5} divider={<Divider flexItem />}>
                  {hijo.cargos.map((c) => {
                    const pinta = PINTA[c.estado];
                    const loPagaElColegio = c.quienPaga === 'ESCUELA';
                    const cobrable = c.estado === 'PENDIENTE' && !loPagaElColegio;
                    return (
                      <Stack
                        key={c.id}
                        direction={{ xs: 'column', sm: 'row' }}
                        spacing={1.5}
                        justifyContent="space-between"
                        alignItems={{ sm: 'center' }}
                      >
                        <Box sx={{ minWidth: 0 }}>
                          <Stack direction="row" spacing={1} alignItems="baseline">
                            <Typography
                              variant="h6"
                              component="p"
                              className="ae-cifras"
                              sx={{ color: pinta.variable }}
                            >
                              {pesos(c.montoCentavos)}
                            </Typography>
                            <Chip size="small" variant="outlined" color={pinta.color} label={pinta.texto} />
                          </Stack>
                          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                            Ciclo {c.ciclo?.nombre ?? '—'}
                            {loPagaElColegio && ' · lo cubre el colegio, no tienes que pagarlo'}
                          </Typography>
                        </Box>

                        {cobrable ? (
                          <Button
                            variant="contained"
                            startIcon={<PaymentsIcon />}
                            disabled={pago.ocupado}
                            sx={{ flexShrink: 0, width: { xs: '100%', sm: 'auto' } }}
                            onClick={() =>
                              pago.abrir({
                                id: c.id,
                                alumno: hijo.nombre,
                                ciclo: c.ciclo?.nombre ?? '—',
                                montoCentavos: c.montoCentavos,
                              })
                            }
                          >
                            Pagar
                          </Button>
                        ) : c.estado === 'VENCIDO' ? (
                          // El servidor rechaza el checkout de un cargo que no
                          // esté PENDIENTE, así que ofrecer el botón sería
                          // mandar al papá contra un error. Se dice qué hacer.
                          <Typography
                            variant="caption"
                            sx={{ color: 'var(--ae-peligro)', maxWidth: '32ch' }}
                          >
                            Está fuera de plazo y no se puede pagar en línea. Habla con la
                            administración del colegio.
                          </Typography>
                        ) : null}
                      </Stack>
                    );
                  })}
                </Stack>
              </CardContent>
            </Card>
          ))}

          {/* ── Historia ─────────────────────────────────────────────── */}
          {cubiertos.length > 0 && (
            <Seccion
              titulo="Ya cubiertos"
              descripcion="Cargos que no tienes que volver a pagar."
            >
              <Card>
                <CardContent>
                  <Stack spacing={1.25} divider={<Divider flexItem />}>
                    {cubiertos.map((c) => {
                      /*
                       * El papá también tiene derecho a saber que su cargo se
                       * dio por pagado sin que él pagara nada. Para él la
                       * consecuencia es la contraria que para el colegio —no
                       * debe nada— pero la frase «pagado» a secas le hace
                       * creer que hubo un cobro suyo, y el día que el colegio
                       * revise esas filas la conversación empieza de cero.
                       *
                       * Lo que NO se le enseña es `motivoPago`: es una nota
                       * interna que escribe dirección sobre su familia, y no
                       * está escrita para que la lea él.
                       */
                      const simulado = esSimulado(c);
                      const pinta = pintaDeFila({ estado: c.estado, simulado });
                      return (
                        <Stack
                          key={c.id}
                          direction="row"
                          spacing={1.5}
                          justifyContent="space-between"
                          alignItems="baseline"
                        >
                          <Box sx={{ minWidth: 0 }}>
                            <Typography variant="body2">
                              {c.alumno?.persona?.nombre ?? 'Tu hijo'}
                            </Typography>
                            <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                              Ciclo {c.ciclo?.nombre ?? '—'} ·{' '}
                              {c.estado === 'CONDONADO'
                                ? `condonado por el colegio${c.motivoCondonacion ? `: ${c.motivoCondonacion}` : ''}`
                                : simulado
                                  ? 'el colegio lo dio por pagado sin cobro'
                                  : 'pagado'}
                            </Typography>
                            {simulado && (
                              <Typography
                                variant="caption"
                                component="p"
                                sx={{ color: 'var(--ae-aviso)', maxWidth: '46ch' }}
                              >
                                No se te cobró nada por este cargo y no tienes que pagarlo. Si
                                esperabas un cobro en tu tarjeta, no lo busques: no existe.
                              </Typography>
                            )}
                          </Box>
                          <Typography
                            variant="body2"
                            className="ae-cifras"
                            sx={{ color: pinta.variable, fontWeight: 600, flexShrink: 0 }}
                          >
                            {pesos(c.montoCentavos)}
                          </Typography>
                        </Stack>
                      );
                    })}
                  </Stack>
                </CardContent>
              </Card>
            </Seccion>
          )}
        </>
      )}

      <DialogoPago
        cargo={pago.cargo}
        ocupado={pago.ocupado}
        onCerrar={pago.cerrar}
        onPagar={(p, motivo) => void pago.pagar(p, motivo)}
      />
    </Pagina>
  );
}
