'use client';

import * as React from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Stack,
  TextField,
} from '@mui/material';

/**
 * Confirmación como promesa, y con motivo obligatorio cuando toca.
 *
 * Cobranza pedía el motivo de una condonación con `window.prompt`. Eso son
 * tres problemas de golpe: no se puede estilar, algunos navegadores lo
 * bloquean, y sobre todo `prompt` devuelve `''` si el usuario le da a aceptar
 * sin escribir — que es exactamente el caso que la ley obliga a evitar. Se
 * condonaba dinero con el motivo vacío y quedaba así en la bitácora.
 *
 * Aquí el motivo se valida antes de dejar confirmar, y el mínimo lo pone quien
 * llama porque «revisado» no explica nada y «beca por convenio 2026-A» sí.
 *
 * ```tsx
 * const confirmar = useConfirmar();
 *
 * const r = await confirmar({
 *   titulo: '¿Condonar este cargo?',
 *   descripcion: `Se cancelan $${monto} de la familia ${familia}. Queda en la bitácora.`,
 *   destructivo: true,
 *   exigeMotivo: true,
 *   minimoMotivo: 12,
 *   etiquetaMotivo: 'Motivo de la condonación',
 * });
 * if (!r.confirmado) return;
 * await api.escuela.condonar(tenantId, cargoId, r.motivo);
 * ```
 */
export interface OpcionesConfirmar {
  titulo: string;
  descripcion?: React.ReactNode;
  textoConfirmar?: string;
  textoCancelar?: string;
  /** Pinta el botón en rojo. Para lo que borra, cancela o mueve dinero. */
  destructivo?: boolean;
  /** Obliga a escribir un motivo. Lo exigen cobranza (condonar) y privacidad (ARCO). */
  exigeMotivo?: boolean;
  etiquetaMotivo?: string;
  /** Caracteres mínimos del motivo. Por omisión 10: «ok» no es un motivo. */
  minimoMotivo?: number;
  /** Aviso extra dentro del diálogo, para consecuencias legales o irreversibles. */
  advertencia?: React.ReactNode;
}

export interface ResultadoConfirmar {
  confirmado: boolean;
  /** Vacío si no se pidió motivo. */
  motivo: string;
}

type Resolver = (r: ResultadoConfirmar) => void;

const Ctx = React.createContext<((o: OpcionesConfirmar) => Promise<ResultadoConfirmar>) | null>(null);

export function useConfirmar() {
  const ctx = React.useContext(Ctx);
  if (!ctx) {
    throw new Error('useConfirmar() fuera de <ProveedorConfirmar>. Va en components/proveedores.tsx.');
  }
  return ctx;
}

export function ProveedorConfirmar({ children }: { children: React.ReactNode }) {
  const [opciones, setOpciones] = React.useState<OpcionesConfirmar | null>(null);
  const [motivo, setMotivo] = React.useState('');
  const [tocado, setTocado] = React.useState(false);
  const resolver = React.useRef<Resolver | null>(null);

  const confirmar = React.useCallback((o: OpcionesConfirmar) => {
    setOpciones(o);
    setMotivo('');
    setTocado(false);
    return new Promise<ResultadoConfirmar>((res) => {
      resolver.current = res;
    });
  }, []);

  function cerrar(confirmado: boolean) {
    // Siempre se resuelve, nunca se rechaza: un `await confirmar()` que lanza
    // obligaría a envolver en try/catch cada clic de cancelar.
    resolver.current?.({ confirmado, motivo: motivo.trim() });
    resolver.current = null;
    setOpciones(null);
  }

  const minimo = opciones?.minimoMotivo ?? 10;
  const motivoCorto = Boolean(opciones?.exigeMotivo) && motivo.trim().length < minimo;

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setTocado(true);
    if (motivoCorto) return;
    cerrar(true);
  }

  return (
    <Ctx.Provider value={confirmar}>
      {children}
      <Dialog
        open={Boolean(opciones)}
        onClose={() => cerrar(false)}
        aria-labelledby="confirmar-titulo"
        PaperProps={{ component: 'form', onSubmit: enviar }}
      >
        <DialogTitle id="confirmar-titulo">{opciones?.titulo}</DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            {opciones?.descripcion && (
              <DialogContentText component="div">{opciones.descripcion}</DialogContentText>
            )}
            {opciones?.advertencia && <Alert severity="warning">{opciones.advertencia}</Alert>}
            {opciones?.exigeMotivo && (
              <TextField
                autoFocus
                multiline
                minRows={2}
                label={opciones.etiquetaMotivo ?? 'Motivo'}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                onBlur={() => setTocado(true)}
                error={tocado && motivoCorto}
                helperText={
                  tocado && motivoCorto
                    ? `Escribe al menos ${minimo} caracteres. Esto queda en la bitácora y hay que poder entenderlo dentro de un año.`
                    : `Queda registrado con tu usuario. Mínimo ${minimo} caracteres.`
                }
              />
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => cerrar(false)}>{opciones?.textoCancelar ?? 'Cancelar'}</Button>
          <Button
            type="submit"
            variant="contained"
            color={opciones?.destructivo ? 'error' : 'primary'}
            disabled={motivoCorto && tocado}
          >
            {opciones?.textoConfirmar ?? 'Confirmar'}
          </Button>
        </DialogActions>
      </Dialog>
    </Ctx.Provider>
  );
}
