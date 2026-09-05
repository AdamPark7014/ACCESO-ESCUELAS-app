'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from '@mui/material';
import CreditCardIcon from '@mui/icons-material/CreditCardOutlined';
import ScienceIcon from '@mui/icons-material/ScienceOutlined';
import type { ProveedorPago } from '@escuela/dominio';

import { pesos } from './dinero';

/* ══════════════════════════════════════════════════════════════════════════
   ELEGIR CÓMO PAGAR, SIN QUE NADIE CONFUNDA UNA SIMULACIÓN CON UN COBRO

   ── El problema que resuelve ──

   `POST /cobranza/cargos/:id/checkout` acepta STRIPE, MERCADOPAGO o DEMO, y
   **cae a DEMO en silencio** cuando falta la credencial del proveedor pedido
   (`resolverProveedorEfectivo`, en `pagos.service.ts`). DEMO no cobra nada:
   marca el cargo como PAGADO y crea un intento con estado PAGADO. Es decir,
   pedir «pagar con tarjeta» en un colegio sin claves configuradas deja el
   cargo saldado en la base sin que haya entrado un peso.

   La pantalla anterior tenía un botón «Pagar DEMO» y una línea de letra
   pequeña arriba del todo. Aquí se hacen tres cosas distintas:

   1. La simulación es una opción explícita, la última, con su advertencia
      pegada y el botón de confirmar cambiando de texto según lo elegido.
      Nadie va a leer «Marcar como pagado sin cobrar» creyendo que cobra.
   2. Se avisa ANTES de que el sistema puede caer a simulación por su cuenta.
   3. Si cae, se dice DESPUÉS y en un aviso que no se va solo: `AvisoSimulado`.
   ══════════════════════════════════════════════════════════════════════════ */

/** Lo mínimo que el diálogo necesita saber del cargo que se va a pagar. */
export interface CargoAPagar {
  id: string;
  alumno: string;
  ciclo: string;
  montoCentavos: number;
}

const OPCIONES: Array<{
  valor: ProveedorPago;
  etiqueta: string;
  detalle: string;
  accion: string;
}> = [
  {
    valor: 'STRIPE',
    etiqueta: 'Tarjeta de crédito o débito',
    detalle: 'Abre el cobro de Stripe. Los datos de la tarjeta se escriben allí, nunca aquí.',
    accion: 'Ir a pagar con tarjeta',
  },
  {
    valor: 'MERCADOPAGO',
    etiqueta: 'Mercado Pago',
    detalle: 'Tarjeta, saldo, transferencia o efectivo en tienda. Abre el cobro de Mercado Pago.',
    accion: 'Ir a Mercado Pago',
  },
  {
    valor: 'DEMO',
    etiqueta: 'Simulación — no cobra nada',
    detalle: 'Marca el cargo como pagado sin mover un peso. Es para probar la plataforma.',
    accion: 'Marcar como pagado sin cobrar',
  },
];

export interface PropsDialogoPago {
  /** `null` cierra el diálogo. */
  cargo: CargoAPagar | null;
  ocupado: boolean;
  onCerrar: () => void;
  onPagar: (proveedor: ProveedorPago) => void;
}

export function DialogoPago({ cargo, ocupado, onCerrar, onPagar }: PropsDialogoPago) {
  // Por omisión, la intención normal: cobrar de verdad. Si el colegio no tiene
  // pasarela, el sistema caerá a simulación y `AvisoSimulado` lo dirá; lo que
  // no puede pasar es que la opción cómoda por omisión sea la que no cobra.
  const [proveedor, setProveedor] = React.useState<ProveedorPago>('STRIPE');
  const elegida = OPCIONES.find((o) => o.valor === proveedor) ?? OPCIONES[0]!;
  const esSimulacion = proveedor === 'DEMO';

  // Cada apertura vuelve a empezar: heredar la elección anterior es como
  // dejar el «no cobrar» puesto para el siguiente cargo.
  React.useEffect(() => {
    if (cargo) setProveedor('STRIPE');
  }, [cargo]);

  return (
    <Dialog
      open={Boolean(cargo)}
      onClose={ocupado ? undefined : onCerrar}
      fullWidth
      maxWidth="sm"
      aria-labelledby="pago-titulo"
    >
      <DialogTitle id="pago-titulo">Pagar la colegiatura de la plataforma</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Box>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              {cargo?.alumno} · ciclo {cargo?.ciclo}
            </Typography>
            <Typography variant="h3" component="p" className="ae-cifras" sx={{ lineHeight: 1.2 }}>
              {cargo ? pesos(cargo.montoCentavos) : ''}
            </Typography>
          </Box>

          <RadioGroup
            aria-label="Forma de pago"
            value={proveedor}
            onChange={(e) => setProveedor(e.target.value as ProveedorPago)}
          >
            {OPCIONES.map((o) => (
              <FormControlLabel
                key={o.valor}
                value={o.valor}
                control={<Radio />}
                disabled={ocupado}
                sx={{ alignItems: 'flex-start', mb: 1, mr: 0 }}
                label={
                  <Box sx={{ pt: 0.5 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {o.etiqueta}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                      {o.detalle}
                    </Typography>
                  </Box>
                }
              />
            ))}
          </RadioGroup>

          {esSimulacion ? (
            <Alert severity="warning" icon={<ScienceIcon />}>
              <AlertTitle>Esto no es un cobro</AlertTitle>
              El cargo quedará como pagado en el sistema y desaparecerá del adeudo de la familia,
              pero no se le cobra nada a nadie. Solo tiene sentido mientras se prueba la
              plataforma.
            </Alert>
          ) : (
            <Alert severity="info">
              Si el colegio todavía no ha conectado esta pasarela, el sistema no falla: hace una
              simulación y da el cargo por pagado sin cobrar. Si ocurre, esta pantalla te lo dirá
              en cuanto vuelvas.
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar} disabled={ocupado}>
          Cancelar
        </Button>
        <Button
          variant="contained"
          color={esSimulacion ? 'warning' : 'primary'}
          startIcon={esSimulacion ? <ScienceIcon /> : <CreditCardIcon />}
          disabled={ocupado || !cargo}
          onClick={() => onPagar(proveedor)}
        >
          {ocupado ? 'Un momento…' : elegida.accion}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/**
 * Lo que se pidió y lo que de verdad pasó, cuando no coinciden.
 *
 * Va como aviso en la propia pantalla y no como notificación efímera a
 * propósito: quien acaba de creer que pagó con tarjeta tiene que poder releer
 * esto, y quien lo lea después tiene que entender por qué ese cargo figura
 * pagado sin que haya entrado dinero.
 */
export function AvisoSimulado({
  alumno,
  proveedorPedido,
  esTutor,
  onCerrar,
}: {
  alumno: string;
  proveedorPedido: ProveedorPago;
  esTutor: boolean;
  onCerrar: () => void;
}) {
  const nombre = proveedorPedido === 'STRIPE' ? 'la pasarela de tarjeta' : 'Mercado Pago';
  return (
    <Alert severity="warning" onClose={onCerrar}>
      <AlertTitle>No se cobró nada: fue una simulación</AlertTitle>
      El cargo de {alumno} quedó marcado como pagado, pero {nombre} no llegó a intervenir porque el
      colegio todavía no tiene configuradas sus credenciales.{' '}
      {esTutor
        ? 'No revises tu estado de cuenta bancario: no hay ningún cobro. Avisa al colegio antes de darlo por saldado.'
        : 'El cargo figura como pagado sin que haya entrado dinero. Hay que conectar la pasarela y revisar los cargos que se hayan saldado así.'}
    </Alert>
  );
}
