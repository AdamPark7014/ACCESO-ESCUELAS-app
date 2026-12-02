'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Chip,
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
import {
  colegiaturas,
  type MedioColegio,
  type ReciboColegio,
  type TipoConceptoCobro,
} from '../../../lib/api';
import { pesos } from '../../../lib/formato';

export const ETIQUETA_TIPO: Record<TipoConceptoCobro, string> = {
  COLEGIATURA: 'Colegiatura',
  INSCRIPCION: 'Inscripción',
  REINSCRIPCION: 'Reinscripción',
  MATERIALES: 'Materiales',
  UNIFORME: 'Uniforme',
  TRANSPORTE: 'Transporte',
  EXAMEN: 'Examen',
  OTRO: 'Otro',
};

export const ETIQUETA_MEDIO: Record<MedioColegio, string> = {
  STRIPE: 'Tarjeta en línea',
  MERCADOPAGO: 'Mercado Pago',
  EFECTIVO: 'Efectivo en caja',
  TRANSFERENCIA: 'Transferencia',
  TERMINAL: 'Terminal en caja',
};

const FECHA = new Intl.DateTimeFormat('es-MX', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'America/Mexico_City',
});
const FECHA_CORTA = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'America/Mexico_City',
});

/** «miércoles 10 de septiembre». */
export const fechaLarga = (iso: string | null) => (iso ? FECHA.format(new Date(iso)) : '—');
export const fechaCorta = (iso: string | null) => (iso ? FECHA_CORTA.format(new Date(iso)) : '—');

/** Lo que pesa en un cargo: vencido, recargo, beca. Palabra + punto, nunca solo color. */
export function MarcasCargo({
  vencido,
  recargoCentavos,
  descuentoCentavos,
}: {
  vencido: boolean;
  recargoCentavos: number;
  descuentoCentavos: number;
}) {
  // Una línea de texto y no tres píldoras: en el teléfono las píldoras se
  // apilaban y cada cargo ocupaba media pantalla (revisión a ojo, 02-12-2026).
  const partes: React.ReactNode[] = [];
  if (vencido) {
    partes.push(
      <Box
        key="v"
        component="span"
        sx={{ color: 'var(--ae-aviso)', fontWeight: 600, whiteSpace: 'nowrap' }}
      >
        Vencido
      </Box>,
    );
  }
  if (recargoCentavos > 0) {
    partes.push(
      <Box key="r" component="span" sx={{ whiteSpace: 'nowrap' }}>
        recargo {pesos(recargoCentavos)}
      </Box>,
    );
  }
  if (descuentoCentavos > 0) {
    partes.push(
      <Box key="b" component="span" sx={{ color: 'var(--ae-exito)', whiteSpace: 'nowrap' }}>
        beca −{pesos(descuentoCentavos)}
      </Box>,
    );
  }
  if (!partes.length) return null;
  return (
    <Typography variant="caption" component="p" sx={{ color: 'var(--ae-texto-suave)' }}>
      {partes.flatMap((p, i) => (i ? [' · ', p] : [p]))}
    </Typography>
  );
}

/** El recibo de un pago, listo para imprimir o guardar como PDF desde el navegador. */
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
  React.useEffect(() => {
    colegiaturas.recibo(tenantId, pagoId).then(setR).catch(setError);
  }, [tenantId, pagoId]);

  return (
    <Dialog open onClose={onCerrar} maxWidth="xs" fullWidth>
      <DialogTitle>Recibo {r?.folio ?? ''}</DialogTitle>
      <DialogContent>
        {error != null && <EstadoError error={error} />}
        {!r && !error && <Cargando etiqueta="Cargando el recibo…" alto={160} />}
        {r && (
          <Stack spacing={1.5}>
            <Box>
              <Typography variant="body2" fontWeight={600}>
                {r.colegio}
              </Typography>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                {fechaLarga(r.pagadoEn)} · {ETIQUETA_MEDIO[r.medio]}
                {r.referencia ? ` · ref. ${r.referencia}` : ''}
              </Typography>
            </Box>
            <Divider />
            {r.lineas.map((l, i) => (
              <Stack key={i} direction="row" justifyContent="space-between" spacing={2}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="body2">{l.descripcion}</Typography>
                  <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                    {l.alumno ?? ''}
                    {l.descuentoCentavos ? ` · beca −${pesos(l.descuentoCentavos)}` : ''}
                    {l.recargoCentavos ? ` · recargo ${pesos(l.recargoCentavos)}` : ''}
                  </Typography>
                </Box>
                <Typography variant="body2" className="ae-cifras">
                  {pesos(l.totalCentavos)}
                </Typography>
              </Stack>
            ))}
            <Divider />
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="subtitle2">Total pagado</Typography>
              <Typography variant="subtitle2" className="ae-cifras">
                {pesos(r.totalCentavos)}
              </Typography>
            </Stack>
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
              {r.leyenda}
            </Typography>
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        {r && (
          <Button startIcon={<PrintIcon />} onClick={() => window.print()}>
            Imprimir
          </Button>
        )}
        <Button onClick={onCerrar}>Cerrar</Button>
      </DialogActions>
    </Dialog>
  );
}
