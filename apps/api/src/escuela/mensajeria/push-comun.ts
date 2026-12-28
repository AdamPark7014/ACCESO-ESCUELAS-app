import type { TipoAviso } from './puerto';

/** Lo que se le dice al teléfono, ya saneado. */
export type ContenidoPush = {
  titulo: string;
  cuerpo: string;
  tipo: TipoAviso;
  avisoId?: string;
  caducaEn?: Date;
};

/** `muerto` = el proveedor dice que ese teléfono ya no existe: se retira. */
export type ResultadoPorTelefono =
  | { estado: 'entregado' }
  | { estado: 'muerto' }
  | { estado: 'temporal' | 'permanente'; error: string };

export const TOPE_DE_ESPERA_MS = 15_000;
