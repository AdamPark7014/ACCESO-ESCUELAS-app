export type TipoAviso = 'ENTRADA' | 'SALIDA' | 'TAREA' | 'COBRO' | 'CONSENTIMIENTO';

export type DestinoAviso = {
  tutorId: string;
  telefono?: string | null;
};

export type MensajeAviso = {
  titulo: string;
  cuerpo: string;
  tipo: TipoAviso;
};

export type ResultadoEnvio = {
  ok: boolean;
  skipped?: boolean;
  error?: string;
};

export interface Enviador {
  enviar(dest: DestinoAviso, msg: MensajeAviso): Promise<ResultadoEnvio>;
}
