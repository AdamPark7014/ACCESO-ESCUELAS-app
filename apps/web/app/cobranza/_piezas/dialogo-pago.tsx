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

import { useConfirmar, usePermisos } from '../../../components/ui';
import { MINIMO_MOTIVO_PAGO_SIMULADO } from '../../../lib/api';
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
   4. Y si se pide a sabiendas, se exige un motivo escrito. Avisar no basta:
      dar un cargo por pagado sin cobrarlo es un cambio de estado financiero
      que no tiene vuelta atrás —no hay ruta que devuelva un cargo a PENDIENTE—
      y hasta ahora la única huella era «alguien pidió DEMO». Es el mismo trato
      que ya recibe la condonación, que también perdona dinero y también exige
      motivo. Dónde acaba ese texto y qué le falta a la API para que acabe en
      un sitio mejor está escrito en el bloque `B3-RELOJ` de `lib/api.ts`.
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
  /** `motivo` solo viene con la simulación, que es la única que lo exige. */
  onPagar: (proveedor: ProveedorPago, motivo?: string) => void;
}

export function DialogoPago({ cargo, ocupado, onCerrar, onPagar }: PropsDialogoPago) {
  const confirmar = useConfirmar();
  const permisos = usePermisos();

  /**
   * Quién puede simular. Desde el endurecimiento del cobro, el servidor solo
   * se lo consiente a ADMIN y DIRECTOR (`ROLES_QUE_CANCELAN_DEUDA`), así que a
   * un OPERADOR la opción le salía en la lista y le contestaba 403.
   *
   * `usePermisos` no tiene una capacidad para «simular» y `components/ui` no
   * es de este turno, así que se deriva de la que ya existe y significa lo
   * mismo: quien puede condonar. No es un parecido casual —condonar y dar por
   * pagado sin cobrar cancelan deuda de la misma forma— y es exactamente el
   * mismo conjunto de roles.
   */
  const puedeSimular = permisos.puedeCondonar;
  const opciones = React.useMemo(
    () => OPCIONES.filter((o) => o.valor !== 'DEMO' || puedeSimular),
    [puedeSimular],
  );
  // Por omisión, la intención normal: cobrar de verdad. Si el colegio no tiene
  // pasarela, el sistema caerá a simulación y `AvisoSimulado` lo dirá; lo que
  // no puede pasar es que la opción cómoda por omisión sea la que no cobra.
  const [proveedor, setProveedor] = React.useState<ProveedorPago>('STRIPE');
  const elegida = opciones.find((o) => o.valor === proveedor) ?? opciones[0]!;
  const esSimulacion = proveedor === 'DEMO';

  // Cada apertura vuelve a empezar: heredar la elección anterior es como
  // dejar el «no cobrar» puesto para el siguiente cargo.
  React.useEffect(() => {
    if (cargo) setProveedor('STRIPE');
  }, [cargo]);

  /**
   * Cobrar de verdad sale directo; simular pasa por el diálogo del motivo.
   *
   * La confirmación va aquí y no en el botón de la tabla porque hasta este
   * punto no se sabe qué eligió el usuario: quien abre el diálogo abre «pagar
   * la colegiatura», y solo al elegir la última opción se convierte en «dar
   * esto por pagado sin cobrarlo».
   */
  async function confirmarYPagar() {
    if (!cargo) return;
    if (!esSimulacion) {
      onPagar(proveedor);
      return;
    }

    const r = await confirmar({
      titulo: '¿Dar este cargo por pagado sin cobrar nada?',
      descripcion: `${cargo.alumno} · ciclo ${cargo.ciclo} · ${pesos(cargo.montoCentavos)}. El cargo pasará a PAGADO y desaparecerá del adeudo de la familia, pero no entrará ni un peso en caja.`,
      advertencia:
        'No hay forma de deshacerlo desde el panel: ninguna ruta devuelve un cargo a pendiente. El motivo que escribas queda en la bitácora junto a tu usuario y la hora, y es lo que se enseña si dentro de un año alguien pregunta por qué este cargo figura pagado.',
      destructivo: true,
      exigeMotivo: true,
      minimoMotivo: MINIMO_MOTIVO_PAGO_SIMULADO,
      etiquetaMotivo: 'Por qué se marca como pagado sin cobrar',
      textoConfirmar: 'Marcar como pagado sin cobrar',
    });
    if (!r.confirmado) return;
    onPagar(proveedor, r.motivo);
  }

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
            {opciones.map((o) => (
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

          {/* El aviso de la rama «no simulación» decía: «si el colegio todavía no
              ha conectado esta pasarela, el sistema no falla: hace una simulación
              y da el cargo por pagado sin cobrar». Era verdad y era el agujero.
              Desde el endurecimiento del cobro (5-sep-2026) pedir una pasarela sin
              credenciales responde 503 y el cargo se queda pendiente A PROPÓSITO,
              así que la advertencia que toca dar ya no es esa. */}
          {esSimulacion ? (
            <Alert severity="warning" icon={<ScienceIcon />}>
              <AlertTitle>Esto no es un cobro</AlertTitle>
              El cargo quedará como pagado en el sistema y desaparecerá del adeudo de la familia,
              pero no se le cobra nada a nadie. Solo tiene sentido mientras se prueba la
              plataforma. Hay que explicar por qué, y queda registrado a tu nombre.
            </Alert>
          ) : (
            <Alert severity="info">
              Si el colegio todavía no ha conectado esta pasarela, el cobro no se hace y el cargo
              se queda pendiente. No se marca nada como pagado: para eso hay que pedirlo aparte y
              explicando por qué.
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
          onClick={() => void confirmarYPagar()}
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
