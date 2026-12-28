'use client';

import * as React from 'react';
import Link from 'next/link';
import { Box, Button, ButtonBase, Card, CardContent, Divider, Stack, Typography } from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import NotificationsNoneOutlinedIcon from '@mui/icons-material/NotificationsNoneOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import type { HijoPortalFamilia } from '@escuela/dominio';
import { EstadoError, IconoModulo, SoloLector } from '../../../components/ui';
import type { AvisoDelPortal } from '../../../lib/api';
import { haceCuanto, pesos } from '../../../lib/formato';
import { aspectoDeAviso } from './aspecto-aviso';
import { etiquetarAvisos } from './avisos';
import { deudaPorHijo, rutaDePago, type CargoDeuda, type DeudaDelHijo } from './cargos';
import { ALTO_AVISOS, ALTO_PAGOS, EsqueletoDeSeccion } from './esqueletos';
import type { Carga } from './fuente';

/**
 * Los bloques «Avisos» y «Pagos» de la portada.
 *
 * Cada uno resuelve sus cuatro estados —cargando (esqueleto del alto final),
 * error (con «Reintentar»), vacío (que dice algo) y con datos— y el 403 lo
 * resuelve la portada escondiéndolos. Sin «Consultando…» eterno.
 */

const COMPACTO = { p: { xs: 2, sm: 2.5 }, '&:last-child': { pb: { xs: 2, sm: 2.5 } } } as const;

/** Cuántos avisos recientes caben en la portada: el resto vive en la bandeja. */
const AVISOS_VISIBLES = 3;

/* ══ AVISOS ═══════════════════════════════════════════════════════════════ */

export function BloqueAvisos({
  carga,
  hijos,
  onReintentar,
}: {
  /** Ya recortados a los avisos de accesos (ver `avisosDeAcceso`). */
  carga: Carga<readonly AvisoDelPortal[]>;
  hijos: readonly HijoPortalFamilia[];
  onReintentar: () => void;
}) {
  if (carga.estado === 'cargando') {
    return <EsqueletoDeSeccion alto={ALTO_AVISOS} etiqueta="Cargando tus avisos" />;
  }
  if (carga.estado === 'error') return <EstadoError error={carga.error} onReintentar={onReintentar} />;
  if (carga.estado === 'sin-permiso') return null;

  const recientes = etiquetarAvisos(carga.datos.slice(0, AVISOS_VISIBLES), hijos);

  if (recientes.length === 0) {
    return (
      <Card>
        <CardContent sx={COMPACTO}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <IconoModulo modulo="avisos" tamano={36}>
              <NotificationsNoneOutlinedIcon />
            </IconoModulo>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h6" component="p">
                Sin avisos todavía
              </Typography>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                Te avisamos cuando tus hijos entren o salgan.
              </Typography>
            </Box>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <Stack divider={<Divider flexItem />}>
        {recientes.map(({ aviso, hijo }) => {
          const aspecto = aspectoDeAviso(aviso.tipo);
          const sinLeer = !aviso.leidaEn;
          return (
            <ButtonBase
              key={aviso.id}
              component={Link}
              href="/familia/avisos"
              sx={{
                display: 'flex',
                justifyContent: 'flex-start',
                alignItems: 'center',
                textAlign: 'left',
                gap: 1.5,
                px: { xs: 2, sm: 2.5 },
                py: 1.25,
                minHeight: 64,
                '&:hover': { bgcolor: 'var(--ae-superficie-hundida)' },
                '&.Mui-focusVisible': {
                  outline: 'var(--ae-foco-grosor) solid var(--ae-foco)',
                  outlineOffset: '-2px',
                },
              }}
            >
              <IconoModulo modulo={aspecto.modulo} tamano={36}>
                {aspecto.icono}
              </IconoModulo>
              <Box sx={{ minWidth: 0, flex: 1 }}>
                {sinLeer && <SoloLector>Sin leer. </SoloLector>}
                <Typography
                  variant="body2"
                  component="span"
                  sx={{ display: 'block', fontWeight: sinLeer ? 700 : 400, overflowWrap: 'anywhere' }}
                >
                  {aviso.titulo}
                </Typography>
                <Typography
                  variant="body2"
                  component="span"
                  sx={{ display: 'block', color: 'var(--ae-texto-suave)' }}
                >
                  {hijo ? `${hijo} · ` : ''}
                  {haceCuanto(aviso.creadoEn)}
                </Typography>
              </Box>
              {sinLeer && (
                <Box
                  aria-hidden
                  sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'var(--ae-primario)', flexShrink: 0 }}
                />
              )}
            </ButtonBase>
          );
        })}
        {/* Al final de la lista, donde termina de leerse: lo que sigue está en la bandeja. */}
        <ButtonBase
          component={Link}
          href="/familia/avisos"
          sx={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            px: { xs: 2, sm: 2.5 },
            minHeight: 48,
            color: 'var(--ae-enlace)',
            fontWeight: 600,
            '&:hover': { bgcolor: 'var(--ae-superficie-hundida)' },
            '&.Mui-focusVisible': {
              outline: 'var(--ae-foco-grosor) solid var(--ae-foco)',
              outlineOffset: '-2px',
            },
          }}
        >
          <Typography variant="body2" component="span" sx={{ color: 'inherit', fontWeight: 'inherit' }}>
            Ver todos los avisos
          </Typography>
          <ChevronRightIcon fontSize="small" aria-hidden />
        </ButtonBase>
      </Stack>
    </Card>
  );
}

/** «vencido», «todos vencidos» o «2 vencidos»: cuántos de los cargos de un hijo ya pasaron su fecha. */
function textoDeVencidos(d: DeudaDelHijo): string {
  // Con cargos recortados (`ocultos`) no se puede contar; se dice sin número.
  if (d.ocultos > 0) return 'con vencidos';
  const n = d.visibles.filter((v) => v.vencido).length;
  if (n === d.cuantos) return d.cuantos === 1 ? 'vencido' : 'todos vencidos';
  return `${n} ${n === 1 ? 'vencido' : 'vencidos'}`;
}

/* ══ PAGOS ════════════════════════════════════════════════════════════════ */

export function BloquePagos({
  carga,
  hijos,
  onReintentar,
}: {
  carga: Carga<readonly CargoDeuda[]>;
  hijos: readonly HijoPortalFamilia[];
  onReintentar: () => void;
}) {
  if (carga.estado === 'cargando') {
    return <EsqueletoDeSeccion alto={ALTO_PAGOS} etiqueta="Cargando tus pagos" />;
  }
  if (carga.estado === 'error') return <EstadoError error={carga.error} onReintentar={onReintentar} />;
  if (carga.estado === 'sin-permiso') return null;

  const deuda = deudaPorHijo(carga.datos, hijos);

  if (deuda.cuantos === 0) {
    return (
      <Card>
        <CardContent sx={COMPACTO}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <IconoModulo modulo="dinero" tamano={36}>
              <CheckCircleOutlineIcon />
            </IconoModulo>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h6" component="p">
                Estás al corriente
              </Typography>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                No debes nada al colegio.
              </Typography>
            </Box>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  const hayVencido = deuda.porHijo.some((d) => d.hayVencido);
  const ruta = rutaDePago(carga.datos);
  // Debe de las dos: la cuota de acceso se paga en su propia pantalla.
  const cuotaAparte =
    ruta === '/colegiaturas' &&
    carga.datos.some((c) => c.esCuota && (c.estado === 'PENDIENTE' || c.estado === 'VENCIDO'));
  return (
    <Card>
      <CardContent sx={COMPACTO}>
        <Stack spacing={2}>
          <Box>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              Por pagar
            </Typography>
            <Typography
              variant="h4"
              component="p"
              className="ae-cifras"
              sx={{ color: hayVencido ? 'var(--ae-peligro)' : 'var(--ae-texto)', lineHeight: 'var(--ae-interlinea-apretada)' }}
            >
              {pesos(deuda.totalCentavos)}
            </Typography>
          </Box>

          <Stack spacing={1.25} divider={<Divider flexItem />}>
            {deuda.porHijo.map((d) => (
              <Stack
                key={d.hijoId ?? 'sin-hijo'}
                direction="row"
                spacing={1.5}
                justifyContent="space-between"
                alignItems="baseline"
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="h6" component="p" sx={{ overflowWrap: 'anywhere' }}>
                    {d.hijo}
                  </Typography>
                  <Typography variant="body2" sx={{ color: d.hayVencido ? 'var(--ae-peligro)' : 'var(--ae-texto-suave)' }}>
                    {d.cuantos} {d.cuantos === 1 ? 'cargo' : 'cargos'}
                    {d.hayVencido ? ` · ${textoDeVencidos(d)}` : ''}
                  </Typography>
                </Box>
                <Typography variant="h6" component="p" className="ae-cifras" sx={{ flexShrink: 0 }}>
                  {pesos(d.totalCentavos)}
                </Typography>
              </Stack>
            ))}
          </Stack>

          <Button
            component={Link}
            href={ruta}
            variant="contained"
            startIcon={<PaymentsOutlinedIcon />}
            endIcon={<ChevronRightIcon />}
            fullWidth
          >
            {ruta === '/cobranza' ? 'Pagar cuota de acceso' : 'Ver mis pagos'}
          </Button>
          {cuotaAparte && (
            <Button component={Link} href="/cobranza" variant="outlined" endIcon={<ChevronRightIcon />} fullWidth>
              Pagar cuota de acceso
            </Button>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
