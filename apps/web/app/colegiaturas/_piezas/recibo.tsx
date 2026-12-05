'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import PrintIcon from '@mui/icons-material/PrintOutlined';

import { Cargando, EstadoError } from '../../../components/ui';
import { ImpresionSolo, VARIABLES_DE_PAPEL } from '../../../components/ui/impresion';
import { colegiaturas, type ReciboColegio } from '../../../lib/api';
import { pesos } from '../../../lib/formato';
import { ETIQUETA_MEDIO, fechaLarga, fechaYHoraCorta, horaCorta } from './etiquetas';

/* ══════════════════════════════════════════════════════════════════════════
   EL RECIBO

   Un solo componente para la pantalla y para el papel: lo que se ve en el
   diálogo es lo que sale impreso (con colores de papel: negro sobre blanco
   aunque la pantalla esté en tema oscuro). Lleva el colegio, el folio, quién
   cobró, lo recibido y el cambio, y —si se anuló— su sello con el motivo.
   ══════════════════════════════════════════════════════════════════════════ */

export function ReciboContenido({
  r,
  modo,
}: {
  r: ReciboColegio;
  modo: 'pantalla' | 'papel';
}) {
  const papel = modo === 'papel';
  const anulado = r.estado === 'ANULADO';
  const alumnos = [...new Set(r.lineas.map((l) => l.alumno).filter(Boolean))] as string[];
  return (
    <Box
      className={papel ? 'ae-recibo-papel' : undefined}
      sx={{
        ...(papel ? { ...VARIABLES_DE_PAPEL, maxWidth: 480, mx: 'auto', p: 0 } : null),
      }}
    >
      <Stack spacing={1.5}>
        <Box>
          <Typography
            component="p"
            fontWeight={700}
            sx={{ fontSize: papel ? '1.25rem' : 'var(--ae-texto-base)' }}
          >
            {r.colegio}
          </Typography>
          {papel && (
            <Typography component="p" fontWeight={700} sx={{ fontSize: '1rem' }}>
              Recibo de pago · folio {r.folio}
            </Typography>
          )}
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', mt: papel ? 0.5 : 0 }}>
            {r.pagadoEn ? `${fechaLarga(r.pagadoEn)}, ${horaCorta(r.pagadoEn)}` : '—'} ·{' '}
            {ETIQUETA_MEDIO[r.medio]}
            {r.referencia ? ` · ref. ${r.referencia}` : ''}
          </Typography>
          {r.cajero && (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              Cobró: {r.cajero}
            </Typography>
          )}
          {papel && alumnos.length > 0 && (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              Alumno{alumnos.length > 1 ? 's' : ''}: {alumnos.join(', ')}
            </Typography>
          )}
        </Box>

        {anulado && (
          <Box
            role="status"
            sx={{
              border: '2px solid var(--ae-peligro)',
              borderRadius: '8px',
              px: 1.5,
              py: 1,
              color: 'var(--ae-peligro)',
            }}
          >
            <Typography component="p" fontWeight={800} sx={{ letterSpacing: '0.08em' }}>
              ANULADO
            </Typography>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto)' }}>
              {r.anulacion?.en ? `El ${fechaYHoraCorta(r.anulacion.en)}` : 'Anulado'}
              {r.anulacion?.por ? ` por ${r.anulacion.por}` : ''}.
              {r.anulacion?.motivo ? ` Motivo: ${r.anulacion.motivo}` : ''}
            </Typography>
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
              Este recibo ya no es válido: el dinero no se tomó en cuenta.
            </Typography>
          </Box>
        )}

        <Divider sx={{ borderColor: 'var(--ae-borde)' }} />
        {r.lineas.map((l, i) => (
          <Stack key={i} direction="row" justifyContent="space-between" spacing={2}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2">{l.descripcion}</Typography>
              <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                {papel ? '' : (l.alumno ?? '')}
                {l.descuentoCentavos ? `${papel ? '' : ' · '}beca −${pesos(l.descuentoCentavos)}` : ''}
                {l.recargoCentavos
                  ? `${papel && !l.descuentoCentavos ? '' : ' · '}recargo ${pesos(l.recargoCentavos)}`
                  : ''}
              </Typography>
            </Box>
            <Typography
              variant="body2"
              className="ae-cifras"
              sx={{ textDecoration: anulado ? 'line-through' : undefined }}
            >
              {pesos(l.totalCentavos)}
            </Typography>
          </Stack>
        ))}
        <Divider sx={{ borderColor: 'var(--ae-borde)' }} />
        <Stack direction="row" justifyContent="space-between">
          <Typography variant="subtitle2">{anulado ? 'Total anulado' : 'Total pagado'}</Typography>
          <Typography variant="subtitle2" className="ae-cifras">
            {pesos(r.totalCentavos)}
          </Typography>
        </Stack>
        {r.recibidoCentavos !== null && (
          <Stack spacing={0.25}>
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                Recibido
              </Typography>
              <Typography variant="body2" className="ae-cifras">
                {pesos(r.recibidoCentavos)}
              </Typography>
            </Stack>
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                Cambio
              </Typography>
              <Typography variant="body2" className="ae-cifras">
                {pesos(r.cambioCentavos ?? 0)}
              </Typography>
            </Stack>
          </Stack>
        )}
        <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
          {r.leyenda}
        </Typography>
      </Stack>
    </Box>
  );
}

/** El recibo de un pago: se ve, se reimprime y (si se anuló) lleva su sello. */
export function DialogoRecibo({
  tenantId,
  pagoId,
  onCerrar,
}: {
  tenantId: string;
  pagoId: string;
  onCerrar: () => void;
}) {
  const [r, setR] = React.useState<ReciboColegio | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [disparo, setDisparo] = React.useState(0);
  const cargar = React.useCallback(() => {
    setError(null);
    colegiaturas.recibo(tenantId, pagoId).then(setR).catch(setError);
  }, [tenantId, pagoId]);
  React.useEffect(() => {
    cargar();
  }, [cargar]);

  return (
    <Dialog open onClose={onCerrar} maxWidth="xs" fullWidth aria-labelledby="recibo-titulo">
      <DialogTitle id="recibo-titulo">Recibo {r?.folio ?? ''}</DialogTitle>
      <DialogContent>
        {error != null && <EstadoError error={error} onReintentar={cargar} />}
        {!r && !error && <Cargando etiqueta="Cargando el recibo…" alto={160} />}
        {r && <ReciboContenido r={r} modo="pantalla" />}
      </DialogContent>
      <DialogActions>
        {r && (
          <Button startIcon={<PrintIcon />} onClick={() => setDisparo((n) => n + 1)}>
            Imprimir
          </Button>
        )}
        <Button onClick={onCerrar}>Cerrar</Button>
      </DialogActions>
      {/* Lo que sale en papel: solo el recibo, no el menú ni la pantalla de caja (B-22). */}
      {r && (
        <ImpresionSolo disparo={disparo}>
          <ReciboContenido r={r} modo="papel" />
        </ImpresionSolo>
      )}
    </Dialog>
  );
}
