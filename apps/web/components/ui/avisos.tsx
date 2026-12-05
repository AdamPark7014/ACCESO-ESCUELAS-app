'use client';

import * as React from 'react';
import { Alert, AlertTitle, Snackbar } from '@mui/material';
import { normalizarError } from '../../lib/api';

/**
 * Avisos efímeros. Un solo mecanismo para todo el panel.
 *
 * Antes había tres conviviendo: `Snackbar` propio en tres pantallas, `Alert`
 * en línea en trece, y un `window.prompt` en cobranza. Tres significaba que
 * «se envió la apertura» aparecía en un sitio distinto según desde dónde la
 * hubieras pedido, y que el usuario no sabía nunca dónde mirar.
 *
 * Regla de reparto, para que no vuelvan a ser tres:
 *
 * - **Aviso (esto)**: confirmación de algo que YA pasó y que el usuario
 *   provocó. «Puerta abierta», «cargo condonado». Se va solo.
 * - **`<EstadoError>` en línea**: un error que impide seguir y que hay que
 *   poder releer. No se va solo.
 * - **`useConfirmar()`**: algo que todavía no ha pasado y hay que confirmar.
 *
 * ```tsx
 * const aviso = useAviso();
 * await api.abrirPuerta([id]);
 * aviso.exito(`Se envió la apertura de ${nombre}`);
 * // y en el catch, sin pensar en el formato del error:
 * catch (e) { aviso.desdeError(e); }
 * ```
 */
export type TipoAviso = 'exito' | 'error' | 'aviso' | 'info';

interface Mensaje {
  id: number;
  tipo: TipoAviso;
  texto: string;
  titulo?: string;
}

interface Api {
  exito: (texto: string, titulo?: string) => void;
  error: (texto: string, titulo?: string) => void;
  aviso: (texto: string, titulo?: string) => void;
  info: (texto: string, titulo?: string) => void;
  /** Atajo para el `catch`: normaliza y elige el tono solo. */
  desdeError: (e: unknown) => void;
}

const Ctx = React.createContext<Api | null>(null);

export function useAviso(): Api {
  const ctx = React.useContext(Ctx);
  if (!ctx) {
    throw new Error(
      'useAviso() fuera de <ProveedorAvisos>. Va en components/proveedores.tsx, ' +
        'envolviendo toda la app.',
    );
  }
  return ctx;
}

const SEVERIDAD = { exito: 'success', error: 'error', aviso: 'warning', info: 'info' } as const;
const DURACION = { exito: 4000, info: 4000, aviso: 6000, error: 8000 } as const;

export function ProveedorAvisos({ children }: { children: React.ReactNode }) {
  // Cola, no un único mensaje: si se abren tres puertas seguidas, la tercera
  // confirmación no debe borrar las dos anteriores antes de que se lean.
  const [cola, setCola] = React.useState<Mensaje[]>([]);
  const siguienteId = React.useRef(0);
  const actual = cola[0];

  const empujar = React.useCallback((tipo: TipoAviso, texto: string, titulo?: string) => {
    setCola((c) => [...c, { id: siguienteId.current++, tipo, texto, titulo }]);
  }, []);

  const api = React.useMemo<Api>(
    () => ({
      exito: (t, ti) => empujar('exito', t, ti),
      error: (t, ti) => empujar('error', t, ti),
      aviso: (t, ti) => empujar('aviso', t, ti),
      info: (t, ti) => empujar('info', t, ti),
      desdeError: (e) => {
        const n = normalizarError(e);
        // Permiso y consentimiento no son fallos del sistema, son respuestas:
        // en rojo parecen una caída y generan un ticket que no toca.
        const tipo: TipoAviso =
          n.causa === 'permiso' || n.causa === 'consentimiento' ? 'aviso' : 'error';
        empujar(tipo, n.accion ? `${n.mensaje} ${n.accion}` : n.mensaje, n.titulo);
      },
    }),
    [empujar],
  );

  const cerrar = (_?: unknown, razon?: string) => {
    // Un clic fuera no debe tragarse un error que el usuario aún no ha leído.
    if (razon === 'clickaway') return;
    setCola((c) => c.slice(1));
  };

  return (
    <Ctx.Provider value={api}>
      {children}
      <Snackbar
        key={actual?.id}
        open={Boolean(actual)}
        autoHideDuration={actual ? DURACION[actual.tipo] : null}
        onClose={cerrar}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{
          // Por encima de la barra inferior del móvil, o el aviso se esconde
          // justo detrás de la navegación.
          bottom: { xs: 'calc(var(--ae-barra-inferior-alto) + 12px)', sm: 24 },
          zIndex: 'var(--ae-capa-aviso)',
        }}
      >
        {actual ? (
          <Alert
            onClose={() => cerrar()}
            severity={SEVERIDAD[actual.tipo]}
            // `outlined` y no `filled`: el tema pinta el fondo de toda alerta con la superficie (blanca), y con
            // `filled` la letra también era blanca: «Pago registrado» salía como un recuadro en blanco (05-12-2026).
            variant="outlined"
            // El tema pone `status` por omisión en todos los avisos, que es lo
            // correcto para «guardado» o «se envió la apertura». Un aviso de
            // error es la excepción: se va solo a los pocos segundos, así que
            // si el lector espera un hueco puede desaparecer sin haberse
            // anunciado nunca. Ese sí interrumpe.
            role={SEVERIDAD[actual.tipo] === 'error' ? 'alert' : 'status'}
            sx={{ width: '100%', maxWidth: 520, boxShadow: 'var(--ae-sombra-md)' }}
          >
            {actual.titulo && <AlertTitle>{actual.titulo}</AlertTitle>}
            {actual.texto}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Ctx.Provider>
  );
}
