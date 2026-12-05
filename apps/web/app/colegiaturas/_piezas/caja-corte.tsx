'use client';

import * as React from 'react';
import {
  Box,
  Button,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
  Alert,
} from '@mui/material';
import PrintIcon from '@mui/icons-material/PrintOutlined';
import PointOfSaleIcon from '@mui/icons-material/PointOfSaleOutlined';

import {
  EstadoError,
  EstadoVacio,
  FilaKpis,
  FilasEsqueleto,
  Kpi,
  KpisEsqueleto,
  Seccion,
} from '../../../components/ui';
import { ImpresionSolo, VARIABLES_DE_PAPEL } from '../../../components/ui/impresion';
import { useUsuario } from '../../../components/sesion-guard';
import { colegiaturas, type CorteDeCaja } from '../../../lib/api';
import { pesos } from '../../../lib/formato';
import { fechaEscolarDeHoy, fechaLarga as diaLargo } from '../../../lib/reloj';
import { cuantosCobros, resumenDeAlumnos } from './caja-filtros';
import { ListaDePagos, useAnularCobro } from './caja-pagos';
import { ETIQUETA_MEDIO, MEDIOS_DE_CAJA, fechaYHoraCorta, horaCorta } from './etiquetas';
import { DialogoRecibo } from './recibo';

/* ══════════════════════════════════════════════════════════════════════════
   CAJA · CORTE DEL DÍA

   Lo que la cajera entrega al cerrar: cuánto entró por cada medio (el efectivo
   que debe haber en el cajón), quién lo cobró, lo anulado aparte y la lista de
   cobros. Se imprime tal cual (solo el corte, no la pantalla). Un cobro
   anulado después sigue contando el día en que entró: el corte de un día no
   cambia con el tiempo.
   ══════════════════════════════════════════════════════════════════════════ */

const sinMovimiento = (c: CorteDeCaja) =>
  c.totales.pagos === 0 && c.totales.anulados.pagos === 0;

/** El corte tal como sale en papel: negro sobre blanco, tablas compactas, renglones para firmar. */
function CorteContenido({ c, modo }: { c: CorteDeCaja; modo: 'pantalla' | 'papel' }) {
  const papel = modo === 'papel';
  const hayDevuelto = c.totales.devueltoCentavos > 0;
  const quien = c.cajeroId ? (c.cajeros.find((x) => x.id === c.cajeroId)?.nombre ?? 'Una cajera') : 'Todas las cajas';
  const celda = { fontSize: papel ? '0.8125rem' : 'var(--ae-texto-sm)', py: papel ? 0.5 : undefined } as const;
  return (
    <Box sx={papel ? { ...VARIABLES_DE_PAPEL, p: 0 } : undefined}>
      <Stack spacing={papel ? 2 : 3}>
        {papel && (
          <Box>
            <Typography component="p" fontWeight={700} sx={{ fontSize: '1.25rem' }}>
              {c.colegio}
            </Typography>
            <Typography component="p" fontWeight={700} sx={{ fontSize: '1rem' }}>
              Corte de caja · {diaLargo(c.dia)}
            </Typography>
            <Typography sx={{ fontSize: '0.875rem', color: 'var(--ae-texto-suave)' }}>
              {quien} · generado el {fechaYHoraCorta(c.generadoEn)}
              {c.generadoPor.nombre ? ` por ${c.generadoPor.nombre}` : ''}
            </Typography>
          </Box>
        )}

        <TableContainer sx={papel ? undefined : { border: '1px solid var(--ae-borde)', borderRadius: '8px' }}>
          <Table size="small" aria-label="Cobrado por medio de pago">
            <TableHead>
              <TableRow sx={{ bgcolor: 'var(--ae-superficie-hundida)' }}>
                <TableCell sx={celda}>Medio de pago</TableCell>
                <TableCell align="right" sx={celda}>
                  Cobrado
                </TableCell>
                {hayDevuelto && (
                  <>
                    <TableCell align="right" sx={celda}>
                      Devuelto
                    </TableCell>
                    <TableCell align="right" sx={celda}>
                      Neto
                    </TableCell>
                  </>
                )}
              </TableRow>
            </TableHead>
            <TableBody>
              {c.porMedio.map((m) => (
                <TableRow key={m.medio}>
                  <TableCell sx={celda}>
                    {ETIQUETA_MEDIO[m.medio]}
                    <Typography component="span" sx={{ color: 'var(--ae-texto-suave)', fontSize: 'inherit' }}>
                      {' '}
                      · {cuantosCobros(m.pagos)}
                    </Typography>
                  </TableCell>
                  <TableCell align="right" className="ae-cifras" sx={celda}>
                    {pesos(m.centavos)}
                  </TableCell>
                  {hayDevuelto && (
                    <>
                      <TableCell align="right" className="ae-cifras" sx={celda}>
                        {m.devueltoCentavos ? `−${pesos(m.devueltoCentavos)}` : '—'}
                      </TableCell>
                      <TableCell align="right" className="ae-cifras" sx={{ ...celda, fontWeight: 600 }}>
                        {pesos(m.netoCentavos)}
                      </TableCell>
                    </>
                  )}
                </TableRow>
              ))}
              <TableRow sx={{ bgcolor: 'var(--ae-superficie-hundida)' }}>
                <TableCell sx={{ ...celda, fontWeight: 700 }}>Total en caja</TableCell>
                <TableCell align="right" className="ae-cifras" sx={{ ...celda, fontWeight: 700 }}>
                  {pesos(c.totales.enCajaCentavos)}
                </TableCell>
                {hayDevuelto && (
                  <>
                    <TableCell align="right" className="ae-cifras" sx={{ ...celda, fontWeight: 700 }}>
                      −{pesos(c.totales.devueltoCentavos)}
                    </TableCell>
                    <TableCell align="right" className="ae-cifras" sx={{ ...celda, fontWeight: 700 }}>
                      {pesos(c.totales.netoCajaCentavos)}
                    </TableCell>
                  </>
                )}
              </TableRow>
            </TableBody>
          </Table>
        </TableContainer>
        {c.totales.enLineaCentavos > 0 && (
          <Typography sx={{ color: 'var(--ae-texto-suave)', fontSize: papel ? '0.8125rem' : 'var(--ae-texto-sm)' }}>
            Los pagos en línea ({pesos(c.totales.enLineaCentavos)}) entraron por la pasarela: no pasaron por la
            caja y no suman al total en caja.
          </Typography>
        )}

        {c.porCajero.length > 1 && (
          <TableContainer sx={papel ? undefined : { border: '1px solid var(--ae-borde)', borderRadius: '8px' }}>
            <Table size="small" aria-label="Cobrado por cajera">
              <TableHead>
                <TableRow sx={{ bgcolor: 'var(--ae-superficie-hundida)' }}>
                  <TableCell sx={celda}>Cobró</TableCell>
                  <TableCell align="right" sx={celda}>
                    Cobros
                  </TableCell>
                  <TableCell align="right" sx={celda}>
                    Efectivo
                  </TableCell>
                  <TableCell align="right" sx={celda}>
                    Total
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {c.porCajero.map((x) => (
                  <TableRow key={x.cajeroId ?? 'sin'}>
                    <TableCell sx={celda}>{x.nombre}</TableCell>
                    <TableCell align="right" className="ae-cifras" sx={celda}>
                      {x.pagos}
                    </TableCell>
                    <TableCell align="right" className="ae-cifras" sx={celda}>
                      {pesos(x.efectivoCentavos)}
                    </TableCell>
                    <TableCell align="right" className="ae-cifras" sx={celda}>
                      {pesos(x.centavos)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}

        {papel && c.pagos.length > 0 && (
          <Box>
            <Typography component="p" fontWeight={700} sx={{ fontSize: '0.9375rem', mb: 0.5 }}>
              Cobros del día ({c.pagos.length})
            </Typography>
            <Table size="small" aria-label="Cobros del día">
              <TableHead>
                <TableRow>
                  <TableCell sx={celda}>Folio</TableCell>
                  <TableCell sx={celda}>Hora</TableCell>
                  <TableCell sx={celda}>Alumno</TableCell>
                  <TableCell sx={celda}>Medio</TableCell>
                  <TableCell sx={celda}>Cobró</TableCell>
                  <TableCell align="right" sx={celda}>
                    Importe
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {c.pagos.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell sx={celda}>{p.folio}</TableCell>
                    <TableCell sx={celda}>{horaCorta(p.pagadoEn)}</TableCell>
                    <TableCell sx={celda}>{resumenDeAlumnos(p.alumnos)}</TableCell>
                    <TableCell sx={celda}>{ETIQUETA_MEDIO[p.medio]}</TableCell>
                    <TableCell sx={celda}>{p.cajero?.nombre ?? 'En línea'}</TableCell>
                    <TableCell align="right" className="ae-cifras" sx={celda}>
                      {pesos(p.montoCentavos)}
                      {p.anuladoDespues ? ' *' : ''}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {c.pagos.some((p) => p.anuladoDespues) && (
              <Typography sx={{ fontSize: '0.75rem', color: 'var(--ae-texto-suave)', mt: 0.5 }}>
                * Se anuló después de este día; ese día sí entró.
              </Typography>
            )}
          </Box>
        )}

        {papel && c.anulados.length > 0 && (
          <Box>
            <Typography component="p" fontWeight={700} sx={{ fontSize: '0.9375rem', mb: 0.5 }}>
              Anulados hoy ({c.anulados.length}) · {pesos(c.totales.anulados.centavos)}
            </Typography>
            <Table size="small" aria-label="Anulados">
              <TableHead>
                <TableRow>
                  <TableCell sx={celda}>Folio</TableCell>
                  <TableCell sx={celda}>Alumno</TableCell>
                  <TableCell sx={celda}>Anuló</TableCell>
                  <TableCell sx={celda}>Motivo</TableCell>
                  <TableCell align="right" sx={celda}>
                    Importe
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {c.anulados.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell sx={celda}>{p.folio}</TableCell>
                    <TableCell sx={celda}>{resumenDeAlumnos(p.alumnos)}</TableCell>
                    <TableCell sx={celda}>{p.anulacion?.por?.nombre ?? '—'}</TableCell>
                    <TableCell sx={celda}>
                      {p.anulacion?.motivo ?? '—'}
                      {p.deOtroDia ? ' (cobro de otro día)' : ''}
                    </TableCell>
                    <TableCell align="right" className="ae-cifras" sx={celda}>
                      {pesos(p.montoCentavos)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
        )}

        {papel && (
          <Stack direction="row" spacing={6} sx={{ pt: 5 }}>
            {['Entrega', 'Recibe'].map((rol) => (
              <Box key={rol} sx={{ flex: 1, borderTop: '1px solid #111', pt: 0.5 }}>
                <Typography sx={{ fontSize: '0.8125rem' }}>{rol}: nombre y firma</Typography>
              </Box>
            ))}
          </Stack>
        )}
        {papel && c.truncado && (
          <Typography sx={{ fontSize: '0.75rem' }}>
            Este día tiene más de 2,000 cobros: la lista llega a los primeros 2,000. Los totales de arriba
            solo cuentan los que se listan.
          </Typography>
        )}
      </Stack>
    </Box>
  );
}

export function VistaCorte() {
  const yo = useUsuario();
  const tenantId = yo?.tenantId ?? null;
  const hoy = React.useMemo(() => fechaEscolarDeHoy(), []);
  const [dia, setDia] = React.useState(hoy);
  // La cajera hace SU corte; administración y dirección ven el de todas y eligen.
  const [cajeroId, setCajeroId] = React.useState(yo?.rol === 'CAJA' ? yo.id : '');
  const [c, setC] = React.useState<CorteDeCaja | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [cargando, setCargando] = React.useState(true);
  const [recibo, setRecibo] = React.useState<string | null>(null);
  const [disparo, setDisparo] = React.useState(0);
  const pedido = React.useRef(0);

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    const mio = ++pedido.current;
    setCargando(true);
    setError(null);
    try {
      const r = await colegiaturas.corte(tenantId, { dia, cajeroId: cajeroId || undefined });
      if (mio === pedido.current) setC(r);
    } catch (e) {
      if (mio === pedido.current) setError(e);
    } finally {
      if (mio === pedido.current) setCargando(false);
    }
  }, [tenantId, dia, cajeroId]);
  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const anular = useAnularCobro(tenantId, () => void cargar());
  const efectivo = c?.porMedio.find((m) => m.medio === 'EFECTIVO');
  const cobrosEnCaja = (c?.porMedio ?? [])
    .filter((m) => MEDIOS_DE_CAJA.includes(m.medio))
    .reduce((n, m) => n + m.pagos, 0);

  return (
    <Stack spacing={3}>
      {/* Los controles van en su panel, como los filtros de «Pagos»: así la etiqueta flotante de un campo (que
          sale 3 px a la izquierda del texto de las tarjetas) no queda «casi alineada» con ellas (capataz). */}
      <Paper variant="outlined" sx={{ p: 2 }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={2}
          alignItems={{ sm: 'center' }}
          justifyContent="space-between"
        >
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 300px))' },
              flex: 1,
            }}
          >
            <TextField
              label="Día del corte"
              type="date"
              value={dia}
              onChange={(e) => e.target.value && setDia(e.target.value)}
              InputLabelProps={{ shrink: true }}
              inputProps={{ max: hoy }}
            />
            <TextField
              select
              label="Cobró"
              value={cajeroId}
              onChange={(e) => setCajeroId(e.target.value)}
              SelectProps={{ displayEmpty: true }}
              InputLabelProps={{ shrink: true }}
            >
              <MenuItem value="">Todas las cajas</MenuItem>
              {(c?.cajeros ?? []).map((x) => (
                <MenuItem key={x.id} value={x.id}>
                  {x.id === yo?.id ? `${x.nombre} (yo)` : x.nombre}
                </MenuItem>
              ))}
              {cajeroId && !(c?.cajeros ?? []).some((x) => x.id === cajeroId) && (
                <MenuItem value={cajeroId}>Mis cobros</MenuItem>
              )}
            </TextField>
          </Box>
          <Button
            variant="contained"
            startIcon={<PrintIcon />}
            disabled={!c}
            onClick={() => setDisparo((n) => n + 1)}
            sx={{ alignSelf: { xs: 'stretch', sm: 'center' } }}
          >
            Imprimir corte
          </Button>
        </Stack>
      </Paper>

      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}

      {c === null && !error && (
        <>
          {/* Lo mismo que se pinta con datos (el renglón del día y las cifras), para que nada brinque al llegar. */}
          <Typography aria-hidden sx={{ fontSize: 'var(--ae-texto-sm)', minHeight: '3em' }}>
            {' '}
          </Typography>
          <FilaKpis>
            <KpisEsqueleto n={3} />
          </FilaKpis>
          <FilasEsqueleto n={4} alto={48} />
        </>
      )}

      {c && (
        <Box aria-busy={cargando} sx={{ opacity: cargando ? 0.6 : 1, transition: 'opacity 120ms' }}>
          <Stack spacing={3}>
            <Typography sx={{ color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)' }}>
              {diaLargo(c.dia)} ·{' '}
              {c.cajeroId
                ? `solo los cobros de ${c.cajeros.find((x) => x.id === c.cajeroId)?.nombre ?? 'la caja elegida'}`
                : 'todas las cajas'}
              . Del día completo, en la hora del colegio.
            </Typography>

            {c.truncado && (
              <Alert severity="warning">
                Este día tiene más de 2,000 cobros: el corte llega a los primeros 2,000. Usa el historial con
                filtros para ver el resto.
              </Alert>
            )}

            <FilaKpis>
              <Kpi
                etiqueta="Cobrado en caja"
                valor={pesos(c.totales.enCajaCentavos)}
                ayuda={`${cuantosCobros(cobrosEnCaja)} entre efectivo, terminal y transferencia`}
                href="#corte-por-medio"
                etiquetaEnlace="Ver cuánto entró por cada medio"
              />
              <Kpi
                etiqueta="Efectivo que debe haber"
                valor={pesos(efectivo?.netoCentavos ?? 0)}
                ayuda={
                  efectivo?.devueltoCentavos
                    ? `cobrado menos ${pesos(efectivo.devueltoCentavos)} devueltos hoy`
                    : 'lo cobrado en efectivo, ya sin cambio'
                }
                href="#corte-por-medio"
                etiquetaEnlace="Ver el detalle del efectivo"
              />
              <Kpi
                etiqueta="Anulados"
                valor={c.totales.anulados.pagos}
                ayuda={
                  c.totales.anulados.pagos
                    ? `${pesos(c.totales.anulados.centavos)} que no cuentan`
                    : 'ningún cobro anulado ese día'
                }
                tono={c.totales.anulados.pagos ? 'aviso' : 'neutro'}
                href="#corte-anulados"
                etiquetaEnlace="Ver los cobros anulados"
              />
            </FilaKpis>

            {sinMovimiento(c) ? (
              <EstadoVacio
                icono={<PointOfSaleIcon />}
                titulo="No hubo cobros ese día"
                descripcion="Elige otro día o «Todas las cajas». El corte se llena solo con lo que se cobra."
              />
            ) : (
              <>
                <Seccion id="corte-por-medio" titulo="Por medio de pago">
                  <CorteContenido c={{ ...c, pagos: [], anulados: [] }} modo="pantalla" />
                </Seccion>

                <Seccion
                  id="corte-cobros"
                  titulo="Cobros del día"
                  descripcion={`${cuantosCobros(c.pagos.length)}, del primero al último.`}
                >
                  {c.pagos.length > 0 ? (
                    <ListaDePagos
                      pagos={c.pagos}
                      etiqueta="Cobros del día"
                      onRecibo={(p) => setRecibo(p.id)}
                      onAnular={(p) => void anular(p)}
                    />
                  ) : (
                    <Typography sx={{ color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)' }}>
                      Ese día no hubo cobros vigentes.
                    </Typography>
                  )}
                </Seccion>

                <Seccion
                  id="corte-anulados"
                  titulo="Anulados"
                  descripcion="Cobros anulados ese día: no suman al total, y los de otro día se descuentan del neto."
                >
                  {c.anulados.length > 0 ? (
                    <ListaDePagos
                      pagos={c.anulados.map((p) => ({ ...p }))}
                      etiqueta="Cobros anulados del día"
                      onRecibo={(p) => setRecibo(p.id)}
                      onAnular={(p) => void anular(p)}
                    />
                  ) : (
                    <Typography sx={{ color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)' }}>
                      Ningún cobro se anuló ese día.
                    </Typography>
                  )}
                </Seccion>
              </>
            )}
          </Stack>
        </Box>
      )}

      {recibo && tenantId && (
        <DialogoRecibo tenantId={tenantId} pagoId={recibo} onCerrar={() => setRecibo(null)} />
      )}
      {/* Lo que sale en papel: solo el corte (B-22). */}
      {c && (
        <ImpresionSolo disparo={disparo}>
          <CorteContenido c={c} modo="papel" />
        </ImpresionSolo>
      )}
    </Stack>
  );
}
